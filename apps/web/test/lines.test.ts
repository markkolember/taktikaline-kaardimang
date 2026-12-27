import { describe, expect, it } from 'vitest';
import { lineTime } from '@tkm/engine';
import { graphicToGeoJSON } from '../src/geometry';
import type { GraphicFeature, LngLat } from '../src/plan';
import { timelineHtml } from '../src/timeline';
import { timeLines } from '../src/timelines';

/** Markko parandused 2026-12-27: piir pidev must joon, kiri joone otstes samasuunaliselt, ajajoon katkendlik ja ajagraafikus. */
const g = (gtype: GraphicFeature['gtype'], coords: LngLat[], more: Partial<GraphicFeature> = {}): GraphicFeature =>
  ({ id: 'a', kind: 'graphic', layer: 'l', gtype, color: 'b', label: 'Vastutusala 1', up: true, coords, ...more });
const props = (f: GraphicFeature) => graphicToGeoJSON(f).map((x) => x.properties!);
// pikim külg on põhja-lõuna suunas veidi kaldu: kiri peab olema sama kaldega
const AREA: LngLat[] = [[25, 58.5], [25.01, 58.5], [25.02, 58.53], [25, 58.52]];

describe('vastutusala piir', () => {
  it.each(['area', 'boundary'] as const)('%s on pidev must joon', (k) => {
    const lines = props(g(k, AREA)).filter((p) => p.role === 'line');
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatchObject({ dash: 0, color: '#111111' });
  });

  it('kiri on joone mõlemas otsas, joonega samas suunas ja mitte tagurpidi', () => {
    // 45° kirdesse (meetrites): ekraanil pöördub tekst 45° vastupäeva
    const k = Math.cos((58.5 * Math.PI) / 180) * 111320 / 110540;
    const ends = props(g('boundary', [[25, 58.5], [25.01, 58.5 + 0.01 * k]], { label: 'PIIR' })).filter((p) => p.role === 'endlabel');
    expect(ends.map((e) => e.anchor)).toEqual(['right', 'left']);
    for (const e of ends) expect(e.rot).toBeCloseTo(-45, 0);
  });

  it('alal on nimi ja vastutaja pikima külje otstes, mitte keskel', () => {
    const p = props(g('area', AREA, { resp: '1. kompanii' }));
    expect(p.filter((x) => x.role === 'label')).toHaveLength(0);
    const ends = p.filter((x) => x.role === 'endlabel');
    expect(ends.map((e) => e.text)).toEqual(['Vastutusala 1 · 1. kompanii', 'Vastutusala 1 · 1. kompanii']);
    for (const e of ends) expect(Math.abs(e.rot as number)).toBeLessThanOrEqual(90);
  });
});

describe('ajajoon', () => {
  const line = g('phase', [[25, 58.5], [25.02, 58.5]], { label: '', when: 'D+3' });

  it('on katkendlik must joon, mille otstes on aeg', () => {
    const p = props(line);
    expect(p.find((x) => x.role === 'line')).toMatchObject({ dash: 1, color: '#111111' });
    expect(p.filter((x) => x.role === 'endlabel').map((x) => x.text)).toEqual(['D+3', 'D+3']);
  });

  it('loeb D+, H+ ja kellaaja', () => {
    expect(lineTime('D+3', 600)).toBe(3 * 1440 + 600);
    expect(lineTime('d+1 04:30', 600)).toBe(1440 + 270);
    expect(lineTime('H+2 h', 600)).toBe(720);
    expect(lineTime('14:00', 600)).toBe(840);
    expect(lineTime('homme', 600)).toBeNull();
  });

  it('jõuab ajagraafikusse katkendlikuna ainult oma poolele', () => {
    const lines = timeLines([line, g('phase', AREA, { color: 'r', when: 'H+10' })], 600);
    expect(lines.map((l) => l.side)).toEqual(['b', 'r']);
    const html = timelineHtml({ sc: { startMin: 600, month: 6, bbox: [25, 58, 26, 59] }, durationMin: 30, sides: ['b'], open: true, width: 800, briefs: {}, lines, unitName: () => '' });
    expect(html).toMatch(/class="bar far line"[^>]*>[^<]*D\+3/);
    expect(html).not.toContain('H+10');
  });
});

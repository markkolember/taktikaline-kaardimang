import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { timeLines } from '../src/timelines';
import { describe, expect, it } from 'vitest';
import { lineTime, whenText } from '@tkm/engine';
import { graphicToGeoJSON } from '../src/geometry';
import type { GraphicFeature, LngLat } from '../src/plan';
import { gameTypeOf } from '../src/session';
import { timelineHtml } from '../src/timeline';
import { timeLines } from '../src/timelines';

/** Markko parandused 2026-12-27: piir pidev must joon, kiri joone otstes samasuunaliselt, ajajoon katkendlik ja Timeline’is. */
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

  it('alal on nimi pikima külje otstes, mitte keskel', () => {
    const p = props(g('area', AREA, { resp: '1. kompanii' }));
    expect(p.filter((x) => x.role === 'label')).toHaveLength(0);
    const ends = p.filter((x) => x.role === 'endlabel');
    expect(ends.map((e) => e.text)).toEqual(['Vastutusala 1', 'Vastutusala 1']);
    for (const e of ends) expect(Math.abs(e.rot as number)).toBeLessThanOrEqual(90);
  });
});

describe('vastutaja piki piiri', () => {
  const at = (more: Partial<GraphicFeature>, coords: LngLat[], k: GraphicFeature['gtype']) => graphicToGeoJSON(g(k, coords, more)).filter((x) => x.properties!.role === 'along');
  /** Kummal pool lõiku kiri on: põhja poole nihutatud (1) või lõuna poole (-1); lõik kulgeb läänest itta. */
  const north = (x: ReturnType<typeof at>[number]) => -x.properties!.off;
  const SQUARE: LngLat[] = [[25, 58.5], [25.02, 58.5], [25.02, 58.51], [25, 58.51]];

  it('ala vastutaja on iga külje kõrval sees ja naaber väljas, kiri pole tagurpidi', () => {
    const list = at({ resp: 'SEES', outer: 'VÄLJAS' }, SQUARE, 'area');
    expect(list).toHaveLength(8);
    for (const x of list) {
      const [a, b] = (x.geometry as { coordinates: LngLat[] }).coordinates;
      expect(b[0]).toBeGreaterThanOrEqual(a[0] - 1e-9);
    }
    const lower = list.filter((x) => (x.geometry as { coordinates: LngLat[] }).coordinates.every((p) => Math.abs(p[1] - 58.5) < 1e-6));
    expect(lower.map((x) => [x.properties!.text, north(x)])).toEqual([['SEES', 1], ['VÄLJAS', -1]]);
  });

  it('piirjoonel on kummalgi pool oma nimi, joonistamise suunast sõltumata', () => {
    for (const coords of [[[25, 58.5], [25.02, 58.5]], [[25.02, 58.5], [25, 58.5]]] as LngLat[][])
      expect(at({ resp: 'PÕHI', outer: 'LÕUNA' }, coords, 'boundary').map((x) => [x.properties!.text, north(x)])).toEqual([['PÕHI', 1], ['LÕUNA', -1]]);
  });
});

describe('kontrollalad (B4)', () => {
  const RING: LngLat[] = [[25, 58.5], [25.02, 58.5], [25.02, 58.51], [25, 58.51]];
  it('TAI, NAI, koordineerimisala ja hävitusala on nimega musta pideva piiriga alad', () => {
    for (const k of ['tai', 'nai', 'coord', 'killzone'] as const) {
      const out = graphicToGeoJSON(g(k, RING, { up: true, label: 'NIMI' }));
      expect(out.find((x) => x.properties!.role === 'label')!.properties!.text).toBe('NIMI');
      expect(out.filter((x) => x.properties!.role === 'line').every((x) => x.properties!.dash === 0 && x.properties!.color === '#111111')).toBe(true);
    }
    expect(graphicToGeoJSON(g('tai', RING, { label: '' })).find((x) => x.properties!.role === 'label')!.properties!.text).toBe('TAI');
  });

  it('viirutatud on ainult hävitusala ja viirud jäävad ala sisse', () => {
    const lines = (k: 'nai' | 'killzone') => graphicToGeoJSON(g(k, RING)).filter((x) => x.geometry.type === 'MultiLineString');
    expect(lines('nai')).toHaveLength(0);
    const all = (lines('killzone')[0].geometry as { coordinates: LngLat[][] }).coordinates.flat();
    expect(all.length).toBeGreaterThan(10);
    for (const [x, y] of all) expect(x >= 25 - 1e-6 && x <= 25.02 + 1e-6 && y >= 58.5 - 1e-6 && y <= 58.51 + 1e-6).toBe(true);
  });
});

describe('vastutusala etapp ja ajad', () => {
  const SQUARE: LngLat[] = [[25, 58.5], [25.02, 58.5], [25.02, 58.51], [25, 58.51]];
  const pl = g('phase', [[25, 58.5], [25.02, 58.5]], { id: 'pl', label: 'KASK', when: 'D+3 271500DET26', up: true });
  const area = g('area', SQUARE, { id: 'a', up: true, resp: '1. kompanii', sched: { stage: '1. etapp', from: 'D+1', line: 'pl', next: '2. kompanii' } });
  const ctx = { start: 600, date: '2026-12-24', lines: [pl, area] };

  it('ajarühm ja D+n arvutatakse teineteisest, kui kuupäev on teada', () => {
    expect(lineTime('271500DET26', 600, '2026-12-24')).toBe(3 * 1440 + 900);
    expect(whenText('271500DET26', 600, '2026-12-24')).toBe('D+3 271500DET26');
    expect(whenText('D+3', 600, '2026-12-24')).toBe('D+3 271000DET26');
    expect(whenText('D+3', 600)).toBe('D+3');
    expect(lineTime('D+3 271500DET26', 600)).toBe(3 * 1440 + 900);
    expect(lineTime('320000DET26', 600)).toBeNull();
  });

  it('ala keskel on etapp, vastutaja, ajad etapijoonelt ja ülevõtja', () => {
    const note = graphicToGeoJSON(area, false, ctx).find((x) => x.properties!.role === 'label')!.properties!.text;
    expect(note).toBe('1. etapp · 1. kompanii\nD+1 251000DET26 – D+3 271500DET26 (PL KASK)\n→ 2. kompanii');
    const line = graphicToGeoJSON(pl, false, ctx).filter((x) => x.properties!.role === 'endlabel');
    expect(line[0].properties!.text).toBe('PL KASK D+3 271500DET26');
  });

  it('samad ajad lähevad Timeline’i', () => {
    expect(timeLines([pl, area], 600, '2026-12-24').map((x) => [x.start, x.text])).toEqual([
      [3 * 1440 + 900, 'D+3 271500DET26 PL KASK'],
      [1440 + 600, 'D+1 251000DET26 1. etapp Vastutusala 1: 1. kompanii'],
      [3 * 1440 + 900, 'D+3 271500DET26 1. etapp Vastutusala 1: 1. kompanii → 2. kompanii'],
    ]);
  });
});

describe('Timeline nimi', () => {
  it('kasutajaliideses ei ole enam vana nime', () => {
    const src = resolve(import.meta.dirname, '../src');
    for (const f of [...readdirSync(src).map((x) => join(src, x)), resolve(src, '../index.html')])
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/ajagraafi/i);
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

  it('jõuab Timeline’i katkendlikuna ainult oma poolele', () => {
    const lines = timeLines([line, g('phase', AREA, { color: 'r', when: 'H+10' })], 600);
    expect(lines.map((l) => l.side)).toEqual(['b', 'r']);
    const html = timelineHtml({ sc: { startMin: 600, month: 6, bbox: [25, 58, 26, 59] }, durationMin: 30, sides: ['b'], open: true, width: 800, briefs: {}, lines, unitName: () => '' });
    expect(html).toMatch(/class="bar line"[^>]*>[^<]*D\+3/);
    expect(html).not.toContain('H+10');
  });
});

describe('mitme päeva Timeline', () => {
  const sc = { startMin: 600, month: 12, bbox: [25, 58, 26, 59] as [number, number, number, number] };
  const html = (whens: string[]) => timelineHtml({ sc, durationMin: 30, sides: ['b'], open: true, width: 800, briefs: {}, unitName: () => '',
    lines: timeLines(whens.map((when, i) => g('phase', [[25, 58.5], [25.02, 58.5]], { id: `l${i}`, label: `J${i}`, when })), 600, '2026-12-24') });
  const lefts = (h: string) => [...h.matchAll(/class="tl-line" style="left:([\d.]+)%"/g)].map((x) => +x[1]);

  it('näitab päevi ja paneb sündmused õigele päevale, mitte serva', () => {
    const h = html(['D+1', 'D+3 271500DET26']);
    for (const d of ['D+0', 'D+1', 'D+2', 'D+3']) expect(h).toContain(`>${d}</span>`);
    expect(h).not.toContain('bar far');
    // neli päeva: D+1 kell 10 ja D+3 kell 15
    expect(lefts(h)[0]).toBeCloseTo(((1440 + 600) / 5760) * 100, 1);
    expect(lefts(h)[1]).toBeCloseTo(((3 * 1440 + 900) / 5760) * 100, 1);
  });

  it('D-päevast varasem aeg jääb D-päevast ette', () => {
    expect(html(['D-1'])).toContain('>D-1</span>');
  });

  it('ühe päeva vaade on endine', () => {
    const h = html(['10:15']);
    expect(h).not.toContain('tick day');
    expect(h).toContain('>10:15</span>');
  });
});

describe('oletatav vastase üksus', () => {
  it('ei ole mängus päris üksus', () => {
    const u = { id: 'u', kind: 'symbol', layer: 'l', key: 'inf', aff: 'H', echelon: 'D', hq: false, pos: [25, 58.5], designation: '', higher: '', info: '', roster: [], route: [], roe: 'free' } as const;
    expect(gameTypeOf({ ...u, pos: [25, 58.5], roster: [], route: [] })).not.toBeNull();
    expect(gameTypeOf({ ...u, pos: [25, 58.5], roster: [], route: [], est: 'b', game: 'inf' })).toBeNull();
  });
});

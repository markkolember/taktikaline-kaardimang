// Markko 2026-12-29: seal, kus midagi toimub, on punane ring märkega; sisse suumides on iga mees oma ikooniga.
import { describe, expect, it } from 'vitest';
import type { SideView } from '@tkm/engine';
import { Linger, actionFeatures, actionText, ringRadius, actionsOf, groupActions } from '../src/actionmarks';
import { DEFAULT_SETTINGS, manSize, parseSettings, splitUnit } from '../src/settings';

const unit = (id: string, side: 'b' | 'r', x: number, o: object = {}) => ({ id, side, type: 'inf', name: id, x, y: 0, hp: 100, strength: 8, firing: false, ...o });
const view = (o: object) => ({ t: 10, side: 'b', units: [], shots: [], blasts: [], sounds: [], ...o }) as unknown as SideView;

describe('punased ringid', () => {
  it('laskja, sihtmärk, plahvatus ja kuuldud laskmine', () => {
    const v = view({ units: [unit('a', 'b', 0, { firing: true }), unit('e', 'r', 300)], shots: [{ from: 'a', to: 'e' }], blasts: [{ x: 900, y: 0, eta: 0 }, { x: 950, y: 0, eta: 9 }], sounds: [{ kind: 'fire', x: 1500, y: 100 }, { kind: 'steps', x: 1, y: 1 }] });
    expect(actionsOf(v).map((a) => [a.kind, a.x])).toEqual([['shoot', 0], ['hit', 300], ['blast', 900], ['heardFire', 1500]]);
    expect(actionsOf(v, false).some((a) => a.kind === 'heardFire')).toBe(false);
  });
  it('nägemata tulistaja kohta ringi ei tule, oma tule all olev üksus saab', () => {
    expect(actionsOf(view({ units: [unit('a', 'b', 0, { hit: true })] })).map((a) => a.key)).toEqual(['ha']);
  });
  it('lähestikku toimuv on üks ring mitme märkega, kuuldu jääb eraldi', () => {
    const m = groupActions([{ key: '1', kind: 'shoot', x: 0, y: 0 }, { key: '2', kind: 'hit', x: 20, y: 0 }, { key: '3', kind: 'heardFire', x: 10, y: 0 }], 50);
    expect(m.map((x) => actionText(x.kinds))).toEqual(['Tule all · laskmine', 'Kuuldud laskmine']);
  });
  it('igal ringil on märge ja see on väljaspool ringi, et mees selle ette ei jääks', () => {
    for (const z of [12, 15, 17, 17.5, 19]) for (const f of actionFeatures([{ x: 0, y: 0, kinds: ['shoot'], heard: false }], (x, y) => [x, y], () => [], z)) {
      expect(f.properties!.text).toBe('Laskmine');
      expect(f.properties!.off * 13).toBeGreaterThan(ringRadius(z));
    }
  });
  it('ring püsib hetke, pausil jääb seisma ja uues mängus algab tühjalt', () => {
    const l = new Linger(1000), a = [{ key: 'a', kind: 'shoot' as const, x: 0, y: 0 }];
    expect(l.add(a, 5, 0, false)).toHaveLength(1);
    expect(l.add([], 6, 900, false)).toHaveLength(1);
    expect(l.add([], 6, 5000, true)).toHaveLength(1);
    expect(l.add([], 7, 5100, false)).toHaveLength(0);
    l.add(a, 8, 5200, false);
    expect(l.add([], 1, 5300, false)).toHaveLength(0);
  });
});

describe('mehed ikoonidega', () => {
  const u = { key: 'inf', aff: 'F' as const, echelon: 'B', hq: false, pos: [25, 58.5] as [number, number], designation: '1', roster: Array(8).fill('rifle') };
  it('suumil 17 on ekraani keskel olev jagu mees haaval oma kohtadel', () => {
    const list = splitUnit(u, 17, structuredClone(DEFAULT_SETTINGS));
    expect(list).toHaveLength(8);
    expect(list.every((d) => d.role)).toBe(true);
    expect(manSize(DEFAULT_SETTINGS, 58.5, 17)).toBeLessThan(DEFAULT_SETTINGS.symbolSize);
  });
  it('kontole salvestatud vana vaikesuum 18 asendub, enda valitud suum jääb', () => {
    const old = structuredClone(DEFAULT_SETTINGS) as any; delete old.levelsNews;
    old.levels.forEach((l: any) => { l.minZoom = ({ ind: 18, pair: 17.3, team: 15.1, half: 16.2, group: 15.8 } as any)[l.key]; });
    const s = parseSettings(old);
    expect(s.levels.map((l) => l.minZoom)).toEqual([17, 16.807, 15.1, 16, 15.807]);
    s.levels[0].minZoom = 18;
    expect(parseSettings(JSON.parse(JSON.stringify(s))).levels[0].minZoom).toBe(18);
  });
});

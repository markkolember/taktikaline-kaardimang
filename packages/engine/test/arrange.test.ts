import { describe, expect, it } from 'vitest';
import { ARRANGE_RULES, Terrain, arrange, arrangeRules, edgeStart, newTactic, roomAt, createGame, parseScenario, serializeScenario, type ArrangeUnit, type Pt, type TerrainGrid } from '../src/index.js';

const W = 4000, H = 3000, cell = 25;
const grid = (f: (x: number, y: number) => number): TerrainGrid => ({ w: W / cell, h: H / cell, cell, data: Uint8Array.from({ length: (W / cell) * (H / cell) }, (_, i) => f((i % (W / cell)) * cell, Math.floor(i / (W / cell)) * cell)) });
const field = (terrain: TerrainGrid) => ({ width: W, height: H, terrain }), open = field(grid(() => Terrain.open));
/** 200 m lai lagendik metsa vahel, ida-lääne suunas. */
const glade = field(grid((_, y) => (y >= 1400 && y < 1600 ? Terrain.open : Terrain.forest)));
const company = (type: 'mtlb' | 'cv90'): ArrangeUnit[] => [1, 2, 3].flatMap((p) => [1, 2, 3].flatMap((s) => (['inf', type] as const).map((k) => ({ id: `${k}${p}${s}`, type: k, org: `r.1.${p}.${s}` }))));
const platoon = company('cv90').filter((u) => u.org!.startsWith('r.1.1'));
const at: Pt = [2000, 1500], R = ARRANGE_RULES;
const span = (m: Map<string, Pt>, i: 0 | 1) => { const v = [...m.values()].map((p) => p[i]); return Math.max(...v) - Math.min(...v); };

describe('lahingrivistus', () => {
  it('laius sõltub üksuse suurusest ja taktikast', () => {
    expect(arrange(open, company('cv90'), 'line', at, 0, R.general)).toMatchObject({ level: 'coy', width: 600, rows: 1 });
    expect(arrange(open, platoon, 'line', at, 0, R.general)).toMatchObject({ level: 'plt', width: 200, rows: 1 });
    // motolaskurkompanii: kaks rühma ees, kolmas teises ešelonis
    const m = arrange(open, company('mtlb'), 'line', at, 0, R.motor);
    expect(m).toMatchObject({ width: 500, rows: 2, depth: 400 });
    expect(m.spots.get('inf31')![0]).toBeLessThan(m.spots.get('inf11')![0] - 300);
  });
  it('200 m laial lagendikul ei hargne kompanii lõpuni', () => {
    const a = arrange(glade, company('cv90'), 'line', at, 0, R.general);
    expect(a.width).toBeLessThanOrEqual(200);
    expect(a.want).toBe(600);
    expect(a.rows).toBeGreaterThan(1);
    for (const [, y] of a.spots.values()) { expect(y).toBeGreaterThanOrEqual(1400); expect(y).toBeLessThan(1600); }
    expect(roomAt(glade.terrain, 'cv90', at, 0, 600).reduce((n, v) => n + v)).toBeLessThanOrEqual(200);
  });
  it('kehtib ka poole enda taktikaleht', () => {
    const t = newTactic('x', '1'); t.battle.width = 300;
    expect(arrange(open, company('cv90'), 'line', at, 0, arrangeRules('custom', t)).width).toBe(300);
  });
  it('sinine läheb vasakusse ja punane paremasse serva, kõik mängualal', () => {
    const b = edgeStart(open, company('cv90'), 'b', R.general), r = edgeStart(open, company('mtlb'), 'r', R.motor);
    for (const [x] of b.spots.values()) expect(x).toBeLessThan(W * 0.25);
    for (const [x] of r.spots.values()) expect(x).toBeGreaterThan(W * 0.75);
  });
});

describe('taktikaline rännak', () => {
  it('pikkus sõltub suurusest ja taktikast', () => {
    const c = arrange(open, company('cv90'), 'march', at, 0, R.general), p = arrange(open, platoon, 'march', at, 0, R.general);
    expect(p.depth).toBe(100);
    expect(c.depth).toBe(600);
    expect(arrange(open, company('mtlb'), 'march', at, 0, R.motor).depth).toBe(700);
    expect(span(c.spots, 0)).toBeGreaterThan(550);
    expect(span(c.spots, 1)).toBeLessThan(80);
  });
  it('kaardi servas läheb pea ettepoole, et kolonn ära mahuks', () => {
    expect(arrange(open, company('cv90'), 'march', [60, 1500], 0, R.general)).toMatchObject({ rows: 1, depth: 600 });
  });
  it('kui pikkuseks ruumi pole, minnakse kõrvuti kolonnides', () => {
    const small = { width: 500, height: 500, terrain: { w: 20, h: 20, cell, data: new Uint8Array(400) } as TerrainGrid };
    const a = arrange(small, company('mtlb'), 'march', [250, 250], 0, R.motor);
    expect(a.rows).toBeGreaterThan(1);
    expect(a.width).toBeGreaterThan(0);
    for (const [x, y] of a.spots.values()) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(500); expect(y).toBeLessThanOrEqual(500); }
  });
});

it('plaanis antud suunad jõuavad mängu', () => {
  const u = (id: string, side: 'b' | 'r', x: number, more = {}) => ({ id, side, type: 'cv90' as const, name: id, x, y: 500, route: [], ...more });
  const sc = parseScenario(JSON.parse(JSON.stringify(serializeScenario({ id: 's', name: 's', bbox: [25, 59, 25.07, 59.027], width: W, height: H, terrain: open.terrain, units: [u('a', 'b', 500, { front: 1600 }), u('c', 'r', 3000, { front: 4800, watch: 0 })], objectives: [], durationMin: 30, seed: 1 } as any))));
  const g = createGame(sc), [a, c] = g.units;
  expect([a.watch, c.watch]).toEqual([1600, 0]);
  expect(a.face).toBeCloseTo(0);
  expect(Math.cos(c.face!)).toBeCloseTo(-1);
});

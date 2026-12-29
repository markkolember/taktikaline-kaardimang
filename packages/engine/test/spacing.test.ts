import { describe, expect, it } from 'vitest';
import {
  SPACING, Terrain, applyOrder, createGame, findPath, flatTerrain, footCost, step, terrainAt,
  type GameState, type Pt, type Scenario, type Side, type TerrainGrid, type UnitPlan,
} from '../src/index.js';

/** Markko 29.12.2026: „üksused üksteisel seljas, jalavägi ei lähe pigem metsast“. */
const u = (id: string, side: Side, type: UnitPlan['type'], x: number, y: number, extra: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...extra });
const far = u('kaugel', 'r', 'sisu', 3950, 3950, { roe: 'hold' });
const scenario = (units: UnitPlan[], terrain: TerrainGrid = flatTerrain(4000, 4000, 25)): Scenario => ({
  id: 's', name: 'Vahed', bbox: [24, 59, 24.07, 59.036], width: 4000, height: 4000, terrain, durationMin: 60, seed: 3, startMin: 720, month: 6, objectives: [], units: [...units, far],
});
const row = (n: number, extra: Partial<UnitPlan> = {}) => Array.from({ length: n }, (_, i) => u(`b${i}`, 'b', i % 2 ? 'cv90' : 'inf', 500 + (i % 3) * 100, 1500 + Math.floor(i / 3) * 100, extra));
const run = (g: GameState, s: number, each?: () => void) => { for (let i = 0; i < s * 2; i++) { step(g); each?.(); } };
const blue = (g: GameState) => g.units.filter((x) => x.side === 'b');
const closest = (g: GameState, keep = (_: GameState['units'][number]) => true) => {
  const l = blue(g).filter(keep);
  return Math.min(...l.flatMap((a, i) => l.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
};
const goal: Pt = [2500, 2000];

describe('oma üksuste vahed', () => {
  it.each([
    ['liikumiskäsk ükshaaval samasse punkti', {}, (g: GameState) => { for (const x of blue(g)) applyOrder(g, 'b', { kind: 'move', unitId: x.id, to: goal }); }],
    ['missioon samasse punkti', {}, (g: GameState) => { for (const x of blue(g)) applyOrder(g, 'b', { kind: 'mission', mission: 'seize', unitId: x.id, to: goal }); }],
    ['plaani marsruudid samasse punkti', { route: [[1500, 1800], goal] as Pt[] }, () => {}],
  ])('%s: lõpus on igal üksusel oma koht sihtkoha juures', (_n, extra, order) => {
    const g = createGame(scenario(row(10, extra)));
    order(g);
    run(g, 2400);
    expect(blue(g).every((x) => !x.path.length)).toBe(true);
    expect(closest(g)).toBeGreaterThanOrEqual(SPACING * 0.75 - 1);
    expect(Math.max(...blue(g).map((x) => Math.hypot(x.x - goal[0], x.y - goal[1])))).toBeLessThan(200);
  });

  it('kui sihtkoht on masinale läbimatus metsas, ei kogune masinad ühte metsaserva punkti', () => {
    const t = flatTerrain(4000, 4000, 25);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (Math.hypot(x * 25 - goal[0], y * 25 - goal[1]) < 300) t.data[y * t.w + x] = Terrain.forest;
    const g = createGame(scenario(Array.from({ length: 5 }, (_, i) => u(`b${i}`, 'b', 'cv90', 500, 1500 + i * 100)), t));
    for (const x of blue(g)) applyOrder(g, 'b', { kind: 'move', unitId: x.id, to: goal });
    run(g, 1200);
    expect(closest(g)).toBeGreaterThanOrEqual(SPACING * 0.75 - 1);
  });

  it('teel ei kõnni üksused teineteise seljas ja peatatud kolonn hargneb', () => {
    const g = createGame(scenario(Array.from({ length: 6 }, (_, i) => u(`b${i}`, 'b', 'inf', 500 + i * 6, 1500))));
    for (const x of blue(g)) applyOrder(g, 'b', { kind: 'move', unitId: x.id, to: goal });
    run(g, 600);
    expect(closest(g)).toBeGreaterThan(15);
    for (const x of blue(g)) applyOrder(g, 'b', { kind: 'stop', unitId: x.id });
    run(g, 120);
    expect(closest(g)).toBeGreaterThanOrEqual(SPACING * 0.6);
  });

  it('samas punktis alustanud üksused lähevad lahku, kaevunud üksus ja mängija enda tihe paigutus jäävad paigale', () => {
    const g = createGame(scenario([u('a', 'b', 'inf', 1000, 1000, { dig: 2, dugIn: true }), u('b', 'b', 'cv90', 1000, 1000), u('c', 'b', 'inf', 2000, 1000), u('d', 'b', 'inf', 2010, 1000)]));
    run(g, 120);
    const at = (id: string) => { const x = g.units.find((k) => k.id === id)!; return [x.x, x.y]; };
    expect(at('a')).toEqual([1000, 1000]);
    expect(Math.hypot(at('b')[0] - 1000, at('b')[1] - 1000)).toBeGreaterThanOrEqual(SPACING - 1);
    expect([at('c'), at('d')]).toEqual([[2000, 1000], [2010, 1000]]);
  });

  it('koos liikuv rivi hoiab oma kohad: vaba sihtkohta ei nihutata', () => {
    const g = createGame(scenario(Array.from({ length: 5 }, (_, i) => u(`b${i}`, 'b', 'inf', 1000 + i * 40, 1500))));
    // iga üksuse sihtkoht on koht, kus teine praegu seisab
    for (const x of blue(g)) applyOrder(g, 'b', { kind: 'move', unitId: x.id, to: [x.x + 40, x.y] });
    run(g, 200);
    expect(blue(g).map((x) => Math.round(x.x))).toEqual([1040, 1080, 1120, 1160, 1200]);
  });
});

describe('jalaväe teevalik', () => {
  /** Lagendik otse teel, mets sellest `south` meetrit lõunas. */
  const field = (south: number) => {
    const t = flatTerrain(4000, 4000, 25, Terrain.forest);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (x * 25 >= 800 && x * 25 < 2400 && y * 25 < 1500 + south) t.data[y * t.w + x] = Terrain.open;
    return t;
  };
  const openShare = (t: TerrainGrid, path: Pt[], from: Pt) => {
    let n = 0, open = 0, p = from;
    for (const q of path) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let s = 0; s < d; s += 5) { n++; if (terrainAt(t, p[0] + ((q[0] - p[0]) * s) / d, p[1] + ((q[1] - p[1]) * s) / d) === Terrain.open) open++; } p = q; }
    return open / n;
  };
  const walk = (t: TerrainGrid, pace: 'normal' | 'fast' = 'normal') => {
    const g = createGame(scenario([u('jagu', 'b', 'inf', 700, 1500)], t));
    g.units[0].pace = pace;
    applyOrder(g, 'b', { kind: 'move', unitId: 'jagu', to: [2500, 1500] });
    return openShare(t, g.units[0].path, [700, 1500]);
  };

  it('jagu läheb lagendikust metsa kaudu mööda, kuigi otse üle välja oleks kiirem', () => {
    const t = field(300);
    expect(openShare(t, findPath(t, 'inf', [700, 1500], [2500, 1500])!, [700, 1500])).toBeGreaterThan(0.8);
    expect(walk(t)).toBeLessThan(0.05);
  });
  it('väga pikka ringi ei tehta ja kiirel liikumisel minnakse otsemalt', () => {
    expect(walk(field(2300))).toBeGreaterThan(0.5);
    expect(walk(field(600), 'fast')).toBeGreaterThan(0.5);
    expect(walk(field(600))).toBeLessThan(0.05);
  });
  it('soomuki teevalik ei muutu ja lisakulu ei ole kunagi alla ühe', () => {
    const t = field(300);
    expect(Math.min(...footCost(t, false), ...footCost(t, true))).toBe(1);
    const g = createGame(scenario([u('cv', 'b', 'cv90', 900, 1500)], t));
    applyOrder(g, 'b', { kind: 'move', unitId: 'cv', to: [2300, 1500] });
    expect(openShare(t, g.units[0].path, [900, 1500])).toBe(1);
  });
});

describe('laskemoona kulu', () => {
  it('kulu loetakse kokku ka pärast täiendamist', () => {
    const g = createGame(scenario([u('mp', 'b', 'mor81', 500, 500)]));
    const mp = g.units[0];
    applyOrder(g, 'b', { kind: 'fire', unitId: 'mp', to: [2500, 500], shell: 'he', rounds: 10 });
    run(g, 60);
    expect(mp.used).toBeCloseTo(20, 5);
    run(g, 600);
    expect(mp.ammo).toBe(100);
    expect(mp.used).toBeCloseTo(20, 5);
    expect(mp.dos).toBeCloseTo(2.8, 5);
  });
  it('jao meeskondade ühinemisel jääb kulu ja päevavaru keskmiselt alles', () => {
    const g = createGame(scenario([u('jagu', 'b', 'inf', 500, 500)]));
    applyOrder(g, 'b', { kind: 'split', unitId: 'jagu' });
    const [a, b] = blue(g);
    Object.assign(a, { used: 40, dos: 2 }); Object.assign(b, { used: 20 });
    applyOrder(g, 'b', { kind: 'merge', unitId: a.id });
    expect(blue(g).map((x) => [x.used, x.dos])).toEqual([[30, 2.5]]);
  });
});

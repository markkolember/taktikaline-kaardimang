import { describe, expect, it } from 'vitest';
import {
  Terrain, UNITS, allUnits, columnDepth, createGame, dist, findPath, flatTerrain, frontWidth, layColumn, newTactic, parseGame, parseScenario, parseTactic, routeCost, scenarioForSide,
  serializeGame, serializeScenario, step, type Pt, type Scenario, type Tactic, type TacticStyle,
} from '../src/index.js';

// Väljamõeldud koosseis, mitte päris struktuur
const tactic = (style: TacticStyle = 'book'): Tactic => {
  const t = newTactic('Proov', 'Ees'), e = t.march[0];
  return { ...t, style, march: [
    { ...e, units: [{ type: 'mtlb', n: 2 }, { type: 'inf', n: 2, men: 7 }] },
    { ...e, id: 'e2', name: 'Põhi', units: [{ type: 'mtlb', n: 2 }, { type: 'inf', n: 2, men: 7 }, { type: 'tank', n: 1 }], gap: [600, 900], task: 'join' },
    { ...e, id: 'e3', name: 'Taga', units: [{ type: 'mtlb', n: 1 }, { type: 'mor81', n: 1 }], gap: [800, 1200], task: 'support' },
  ] };
};
function scenario(t: Tactic, terrain = flatTerrain(8000, 4000)): Scenario {
  const laid = layColumn({ width: 8000, height: 4000, terrain }, t, [4000, 2000], [7500, 2000]);
  return {
    id: 's', name: 's', bbox: [25, 58, 25.1, 58.05], width: 8000, height: 4000, terrain, durationMin: 240, seed: 3, doctrine: { r: 'custom' }, tactics: { r: t },
    objectives: [{ id: 'o', name: 'Küla', x: 7500, y: 2000, value: 10 }],
    units: [...laid.units.map((u, i) => ({ id: `r${i}`, side: 'r' as const, type: u.type, name: u.des, x: u.x, y: u.y, route: [], el: u.el, strength: u.men })),
      { id: 'b', side: 'b', type: 'inf', name: 'b', x: 7500, y: 3900, route: [], roe: 'hold' }],
  };
}
const gapOf = (g: ReturnType<typeof createGame>, a: string, b: string) => Math.min(...g.units.filter((x) => x.el === a).flatMap((x) => g.units.filter((y) => y.el === b).map((y) => dist(x, y))));

describe('taktikaleht', () => {
  it('kontrollib ja parandab saadetud lehe', () => {
    const t = parseTactic({ ...tactic(), style: 'x', march: [{ units: [{ type: 'mtlb', n: 99 }, { type: 'jama', n: 1 }], gap: [900, 100] }, { id: 'e1' }], battle: { lines: ['tank'] } });
    expect(t.style).toBe('book');
    expect(t.march[0].units).toEqual([{ type: 'mtlb', n: 30 }]);
    expect(t.march[0].gap).toEqual([900, 900]);
    expect(new Set(t.march.map((e) => e.id)).size).toBe(2);
    expect(t.battle.lines).toEqual(['tank', 'inf', 'light']);
    expect(() => parseTactic({ march: [] })).toThrow();
    expect(() => parseTactic({ march: Array(6).fill({ units: [{ type: 'mtlb', n: 30 }] }) })).toThrow('bigTactic');
  });
  it('leht ja elemendid jäävad mängu salvestusse, aga poolele ei saadeta', () => {
    const sc = parseScenario(JSON.parse(JSON.stringify(serializeScenario(scenario(tactic())))));
    expect(sc.tactics?.r?.march.length).toBe(3);
    expect(sc.units[0].el).toBe('e1');
    expect(scenarioForSide(sc, 'r').tactics).toBeUndefined();
    expect(scenarioForSide(sc, 'b').tactics).toBeUndefined();
  });
  it('kolonn paigutub teele õigete vahedega ja väikesel alal surutakse vahed kokku', () => {
    const t = tactic(), at: Pt = [6000, 2000], goal: Pt = [7500, 2000], r = layColumn({ width: 8000, height: 4000, terrain: null }, t, at, goal);
    expect(r.fit).toBe(1);
    expect(r.units).toHaveLength(11);
    const x = (el: string) => r.units.filter((u) => u.el === el).map((u) => u.x);
    expect(Math.max(...x('e1'))).toBeCloseTo(6000, 0);
    expect(Math.min(...x('e1')) - Math.max(...x('e2'))).toBeCloseTo(750, 0);
    expect(columnDepth(t).at(-1)!.to).toBe(750 + 1000 + 50 + 100);
    const small = layColumn({ width: 2000, height: 2000, terrain: null }, t, [1500, 1000], [1900, 1000]);
    expect(small.fit).toBeLessThan(1);
    expect(small.units.every((u) => u.x >= 60 && u.x <= 1940)).toBe(true);
  });
  it('teede eelistus ja varjatus muudavad teed', () => {
    const g = flatTerrain(3000, 1500);
    // ülemine tee on lagedal suur tee, alumine on metsarada metsas
    for (let x = 0; x < g.w; x++) for (let y = 0; y < g.h; y++) {
      if (y > 30) g.data[y * g.w + x] = Terrain.forest;
      if (y === 10) g.data[y * g.w + x] = Terrain.road;
      if (y === 40 || ((x === 2 || x === g.w - 3) && y > 10 && y < 40)) g.data[y * g.w + x] = Terrain.track;
    }
    const from: Pt = [62, 260], to: Pt = [2940, 260], low = (p: Pt[] | null) => Math.max(...p!.map((q) => q[1]));
    const open = findPath(g, 'mtlb', from, to, 1e6, routeCost(g, { hide: 0, roads: { large: 2, small: 1, gravel: 1, track: 0 } }));
    const hid = findPath(g, 'mtlb', from, to, 1e6, routeCost(g, { hide: 100, roads: { large: 0, small: 1, gravel: 1, track: 2 } }));
    expect(low(open)).toBeLessThan(500);
    expect(low(hid)).toBeGreaterThan(900);
    expect(UNITS.mtlb.terrainSpeed[Terrain.track]).toBeLessThan(UNITS.mtlb.terrainSpeed[Terrain.road]);
  });
  it('lahtise maa laius mõõdetakse risti suunaga', () => {
    const g = flatTerrain(4000, 4000);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (y < 60 || y > 99) g.data[y * g.w + x] = Terrain.forest;
    const s = createGame({ ...scenario(tactic(), g), width: 4000, height: 4000 });
    expect(frontWidth(s, [1000, 2000], 0, 'mtlb', 1500)).toBeGreaterThan(900);
    expect(frontWidth(s, [1000, 2000], 0, 'mtlb', 1500)).toBeLessThan(1100);
  });
  it('kui ees algab lahing, sulgeb järgmine ründav element vahe ega jää maha', () => {
    const t = tactic(), g = createGame(scenario({ ...t, march: t.march.map((e) => (e.id === 'e2' ? { ...e, task: 'attack' as const } : e)) }), ['r']);
    while (g.t < 5400 && g.columns?.r?.els.e2?.mode !== 'battle') step(g);
    expect(g.columns?.r?.els.e1.mode).toBe('battle');
    expect(g.columns?.r?.els.e2.mode).toBe('battle');
  });
  for (const style of ['book', 'free'] as const) it(`rännak hoiab vahet, hargneb rivvi ja võtab eesmärgi (${style})`, () => {
    let g = createGame(scenario(tactic(style)), ['r']);
    const run = (until: number) => { while (g.t < until && !g.over) step(g); };
    run(90);
    // jalavägi sõidab masina peal
    expect(allUnits(g).filter((u) => u.type === 'inf' && u.side === 'r').every((u) => !g.units.includes(u))).toBe(true);
    let lo = Infinity, sawLine = false;
    while (g.t < 5400 && g.control.o !== 'r') {
      step(g);
      const e1 = g.columns?.r?.els.e1;
      if (e1?.mode === 'march' && g.columns?.r?.els.e2?.mode === 'march') lo = Math.min(lo, gapOf(g, 'e1', 'e2'));
      if (e1?.mode === 'battle' && (e1.adv ?? 0) > 400 && !sawLine) {
        sawLine = true;
        const inf = g.units.filter((u) => u.el === 'e1' && u.type === 'inf'), car = g.units.filter((u) => u.el === 'e1' && u.type === 'mtlb');
        expect(inf).toHaveLength(2);
        const goal = { x: 7500, y: 2000 }, far = (l: typeof inf) => l.reduce((n, u) => n + dist(u, goal), 0) / l.length;
        expect(far(inf)).toBeLessThan(far(car));
      }
      // seis peab elama üle serveri taaskäivituse
      if (Math.round(g.t) === 600 && g.t % 1 === 0) g = parseGame(JSON.parse(JSON.stringify(serializeGame(g))));
    }
    expect(sawLine).toBe(true);
    expect(lo).toBeGreaterThan(400);
    expect(g.control.o).toBe('r');
  });
});

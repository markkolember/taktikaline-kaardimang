import { describe, expect, it } from 'vitest';
import {
  Terrain, applyOrder, canEnter, createGame, edgeStart, arrangeRules, encodeTerrain, distToLine, findPath, fixUnit, flatTerrain, inArea, layColumn, newTactic, lineOfSight, mergeSide, parseRing, parseScenario, serializeScenario,
  emptyBrief, step, terrainAt, withRing, within, type Pt, type Scenario, type UnitPlan,
} from '../src/index';

// „C“ kujuga ala 4 x 4 km: idast lõikab keskele kiil, mille tipp on punktis (1000, 2000)
const RING: Pt[] = [[0, 0], [4000, 0], [1000, 2000], [4000, 4000], [0, 4000]];
const unit = (id: string, side: 'b' | 'r', x: number, y: number, more: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type: 'inf', name: id, x, y, route: [], ...more });
function make(units: UnitPlan[], more: Partial<Scenario> = {}): Scenario {
  return { id: 's', name: 's', bbox: [25, 58.5, 25.07, 58.536], width: 4000, height: 4000, ring: RING, terrain: withRing(flatTerrain(4000, 4000), RING), units, objectives: [{ id: 'o', name: 'O', x: 3400, y: 3700, value: 10 }], durationMin: 60, seed: 1, ...more };
}

// liikumine käib 25 m ruutude kaupa: kaldus servast võib tee minna üle kõige rohkem poole ruudu diagonaali jagu
const near = (sc: Scenario, x: number, y: number) => inArea(sc, x, y) || distToLine(x, y, [...RING, RING[0]]) <= 18;

describe('mänguala kuju', () => {
  it('väljaspool kuju ei pääse keegi, maastik selle all jääb alles', () => {
    const g = withRing(flatTerrain(4000, 4000, 25, Terrain.forest), RING);
    expect(terrainAt(g, 3000, 2000)).toBe(Terrain.outside); expect(canEnter('inf', Terrain.outside)).toBe(false); expect(canEnter('boat', Terrain.outside)).toBe(false);
    expect(lineOfSight(g, 3600, 100, 3600, 3900)).toBe(false);
    expect(encodeTerrain(g)).toEqual(encodeTerrain(flatTerrain(4000, 4000, 25, Terrain.forest)));
  });
  it('tee läheb ümber välja lõigatud osa ja üksus ei käi kordagi alalt väljas', () => {
    const sc = make([unit('a', 'b', 3400, 250), unit('v', 'r', 100, 3900)]), g = createGame(sc, []);
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'a', to: [3400, 3750] })).toBe(true);
    const u = g.units.find((x) => x.id === 'a')!;
    expect(Math.min(...u.path.map((p) => p[0]))).toBeLessThan(1100);
    let off = 0;
    for (let i = 0; i < 9000 && u.path.length; i++) { step(g, 1); if (!near(sc, u.x, u.y)) off++; }
    expect(off).toBe(0); expect(Math.hypot(u.x - 3400, u.y - 3750)).toBeLessThan(60);
    // ilma kujuta läheks tee otse
    expect(Math.min(...findPath(flatTerrain(4000, 4000), 'inf', [3400, 250], [3400, 3750])!.map((p) => p[0]))).toBeGreaterThan(3300);
  });
  it('alast välja antud käsk, marsruut ja mängu juhi parandus tuuakse alale', () => {
    const sc = make([unit('a', 'b', 300, 2000), unit('m', 'b', 300, 1500, { route: [[3900, 2000]] }), unit('v', 'r', 100, 3900)]), g = createGame(sc, []);
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'a', to: [3900, 2000] })).toBe(true);
    for (const id of ['a']) { const end = g.units.find((x) => x.id === id)!.path.at(-1)!; expect(inArea(sc, ...end)).toBe(true); }
    const m = g.units.find((x) => x.id === 'm')!;
    for (let i = 0; i < 5; i++) step(g, 1);
    expect(inArea(sc, ...m.path.at(-1)!)).toBe(true);
    fixUnit(g, { unitId: 'v', to: [3000, 2000] } as any);
    const v = g.units.find((x) => x.id === 'v')!; expect(inArea(sc, v.x, v.y)).toBe(true);
    const merged = mergeSide(make([unit('a', 'b', 300, 2000)]), 'b', { units: [unit('a', 'b', 3000, 2000, { route: [[3900, 2000]] })], graphics: [], brief: emptyBrief() }).units[0];
    expect(inArea(sc, merged.x, merged.y)).toBe(true); expect(inArea(sc, ...merged.route[0])).toBe(true);
  });
  it('arvuti juhitud pooled püsivad alal', () => {
    const sc = make([...[0, 1, 2].map((i) => unit(`r${i}`, 'r', 3300 + i * 80, 200)), ...[0, 1].map((i) => unit(`b${i}`, 'b', 3200 + i * 90, 3800))], { aiLevel: 'hard' }), g = createGame(sc, ['r', 'b']);
    let off = 0, moved = 0;
    for (let i = 0; i < 2400; i++) { step(g, 1); for (const u of g.units) { if (!near(sc, u.x, u.y)) off++; if (u.path.length) moved++; } }
    expect(moved).toBeGreaterThan(100); expect(off).toBe(0);
  });
  it('struktuuri ja kolonni paigutus jääb alale', () => {
    const sc = make([]), squads = Array.from({ length: 9 }, (_, i) => ({ id: `u${i}`, type: 'inf' as const, org: `r.1.${Math.floor(i / 3) + 1}.${(i % 3) + 1}` }));
    for (const side of ['b', 'r'] as const) { const a = edgeStart(sc, squads, side, arrangeRules(undefined)); expect(a.spots.size).toBe(9); for (const p of a.spots.values()) expect(inArea(sc, ...p)).toBe(true); }
    for (const at of [[3800, 2000], [200, 2000], [3500, 200]] as Pt[]) for (const u of layColumn(sc, newTactic('t', 'e'), at, [3400, 3700]).units) expect(inArea(sc, u.x, u.y)).toBe(true);
  });
  it('fail: kuju jääb alles, ristkülikuga vana fail töötab ja vigast kuju vastu ei võeta', () => {
    const file = JSON.parse(JSON.stringify(serializeScenario(make([unit('a', 'b', 300, 300)]))));
    const back = parseScenario(file);
    expect(back.ring).toEqual(RING); expect(terrainAt(back.terrain, 3000, 2000)).toBe(Terrain.outside);
    const { ring: _r, ...old } = file, plain = parseScenario(old);
    expect(plain.ring).toBeUndefined(); expect(plain.terrain.ring).toBeUndefined(); expect(terrainAt(plain.terrain, 3000, 2000)).toBe(Terrain.open);
    for (const ring of [[[0, 0], [1, 1]], [[0, 0], [4000, 4000], [4000, 0], [0, 4000]], [[0, 0], [9000, 0], [0, 4000]], 5]) expect(() => parseScenario({ ...file, ring })).toThrow('Vigane mänguala');
    expect(parseRing([[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 1, 1])).toHaveLength(4);
  });
  it('ristkülikul on koha toomine alale sama mis varem', () => {
    const f = { width: 1000, height: 500, terrain: flatTerrain(1000, 500) };
    expect(within(f, [-5, 700])).toEqual([0, 500]); expect(within(f, [-5, 700], 30)).toEqual([30, 470]); expect(within(f, [400, 200], 30)).toEqual([400, 200]);
  });
});

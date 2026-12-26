import { describe, expect, it } from 'vitest';
import { POST_RADIUS, applyOrder, createGame, flatTerrain, formation, milsTo, parseGame, serializeGame, soldiers, step, viewFor, type Scenario } from '../src/index.js';

const scenario = (): Scenario => ({
  id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 120, seed: 1, objectives: [],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [], strength: 8 },
    { id: 'r1', side: 'r', type: 'inf', name: 'VA', x: 800, y: 500, route: [], strength: 8 },
  ],
});
const all = [0, 1, 2, 3, 4, 5, 6, 7];

describe('jao rivi ja vaatlussuunad', () => {
  it('suunad on tuhandikes põhjast päripäeva ja rivi kohad ei kattu', () => {
    expect([milsTo(0, -1), milsTo(1, 0), milsTo(0, 1), milsTo(-1, 0)]).toEqual([0, 1600, 3200, 4800]);
    for (const moving of [true, false]) {
      const f = formation(all, 1600, moving);
      for (const a of f) for (const b of f) if (a.slot < b.slot) expect(Math.hypot(a.dx - b.dx, a.dy - b.dy)).toBeGreaterThan(4);
    }
    // kiilu esimene on liikumise suunas kõige ees
    const wedge = formation(all, 1600, true);
    expect(Math.max(...wedge.map((s) => s.dx))).toBe(wedge[0].dx);
  });

  it('võitleja läheb oma kohale, teised jäävad paigale', () => {
    const g = createGame(scenario()), before = soldiers(g.units[0], all);
    expect(applyOrder(g, 'b', { kind: 'post', unitId: 'b1', slot: 3, to: [530, 520] })).toBe(true);
    expect(applyOrder(g, 'b', { kind: 'look', unitId: 'b1', slot: 3, to: [530, 0] })).toBe(true);
    for (let i = 0; i < 120; i++) step(g);
    const now = soldiers(g.units[0], all);
    expect([now[3].dx, now[3].dy]).toEqual([30, 20]);
    expect(now[2].dx).toBeCloseTo(before[2].dx);
    expect(applyOrder(g, 'b', { kind: 'post', unitId: 'b1', slot: 3, to: [500 + POST_RADIUS + 5, 500] })).toBe(false);
    expect(applyOrder(g, 'b', { kind: 'post', unitId: 'b1', slot: 99, to: [510, 500] })).toBe(false);
  });

  it('jao liikumisel tekib rivi uuesti ja vaatlussuund pöördub liikumise suunda', () => {
    const g = createGame({ ...scenario(), units: [scenario().units[0], { ...scenario().units[1], x: 4900, y: 2900 }] }), u = g.units[0];
    applyOrder(g, 'b', { kind: 'post', unitId: 'b1', slot: 3, to: [530, 520] });
    applyOrder(g, 'b', { kind: 'look', unitId: 'b1', to: [500, 0] });
    expect(u.watch).toBe(0);
    applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [500, 700] });
    for (let i = 0; i < 60; i++) step(g);
    expect(u.posts).toBeUndefined();
    expect(Math.abs(u.watch! - 3200)).toBeLessThan(200);
  });

  it('vastane ei saa rivi ega vaatlussuunda teada ja seis säilib salvestamisel', () => {
    const g = createGame(scenario());
    applyOrder(g, 'r', { kind: 'post', unitId: 'r1', slot: 1, to: [805, 505] });
    step(g);
    const seen = viewFor(g, 'b').units.find((u) => u.id === 'r1')!, own = viewFor(g, 'r').units.find((u) => u.id === 'r1')!;
    expect(seen).toBeTruthy();
    for (const k of ['watch', 'posts', 'looks'] as const) expect(seen[k]).toBeUndefined();
    expect(own.posts).toBeTruthy();
    expect(parseGame(serializeGame(g))!.units.find((u) => u.id === 'r1')!.posts).toBeTruthy();
  });
});

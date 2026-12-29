import { describe, expect, it } from 'vitest';
import { createGame, flatTerrain, heardBy, viewFor, Terrain, type Scenario, type UnitPlan } from '../src/index.js';

const game = (type: UnitPlan['type'], x: number, extra: Partial<UnitPlan> = {}) => {
  const sc: Scenario = {
    id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25, Terrain.forest), durationMin: 60, seed: 1, objectives: [], vision: 'live',
    units: [
      { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [], strength: 8 },
      { id: 'r1', side: 'r', type, name: 'VA salajane', x, y: 500, route: [], ...extra },
    ],
  };
  const g = createGame(sc), u = g.units[1];
  g.weather = { ...g.weather, wind: 0, intensity: 0 };
  u.path = [[x + 100, 500]];
  return { g, u };
};

describe('kuulmine', () => {
  it('sammud kostavad lähedalt, roomikud kaugemalt kui rattad', () => {
    expect(heardBy(game('inf', 570).g, 'b')).toMatchObject([{ kind: 'steps', x: 575 }]);
    expect(heardBy(game('inf', 700).g, 'b')).toEqual([]);
    expect(heardBy(game('bmd2', 1500).g, 'b')).toMatchObject([{ kind: 'tracks' }]);
    expect(heardBy(game('brdm', 1500).g, 'b')).toEqual([]);
    expect(heardBy(game('brdm', 1200).g, 'b')).toMatchObject([{ kind: 'engine' }]);
  });
  it('hiilijat ja seisjat ei kuule', () => {
    const a = game('inf', 570);
    a.u.pace = 'stealth';
    expect(heardBy(a.g, 'b')).toEqual([]);
    const b = game('bmd2', 900);
    b.u.path = [];
    expect(heardBy(b.g, 'b')).toEqual([]);
  });
  it('mängijale läheb ainult heli liik ja ligikaudne koht', () => {
    const v = viewFor(game('bmd2', 1530).g, 'b');
    expect(v.sounds).toEqual([{ kind: 'tracks', x: 1500, y: 500 }]);
    expect(JSON.stringify(v)).not.toMatch(/salajane|r1/);
  });

  // Punased ringid kaardil (Markko 2026-12-29) ei tohi anda teada rohkem, kui pool nägi või kuulis.
  it('vastase plahvatuse täpne koht on teada ainult nägijale, muidu on see ligikaudne', () => {
    const { g } = game('inf', 3000), shell = (x: number, side: 'b' | 'r') => ({ x, y: 510, at: g.t, side, from: 'x', shell: 'he' }) as never;
    g.rounds = [shell(2030, 'r'), shell(560, 'r'), shell(2230, 'b')];
    expect(viewFor(g, 'b').blasts).toEqual([{ x: 2100, y: 500, eta: 0, heard: true }, { x: 560, y: 510, eta: 0 }, { x: 2230, y: 510, eta: 0 }]);
    expect(viewFor(g, 'b', 0, 'seen').blasts.map((b) => b.x)).toEqual([560, 2230]);
    expect(viewFor(g, 'b', 0, 'all').blasts.some((b) => b.heard)).toBe(false);
  });
  it('oma üksus teab, et on tule all, vastase kohta seda ei öelda', () => {
    const { g } = game('inf', 540);
    for (const u of g.units) u.hitAt = g.t;
    const v = viewFor(g, 'b');
    expect(v.units.map((u) => [u.id, u.hit])).toEqual([['b1', true], ['r1', undefined]]);
    g.t += 10;
    expect(viewFor(g, 'b').units[0].hit).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { applyOrder, createGame, flatTerrain, jump, viewAll, viewFor, type Scenario } from '../src/index.js';

const scenario = (): Scenario => ({
  id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 120, seed: 1, objectives: [],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [], strength: 8 },
    { id: 'r1', side: 'r', type: 'inf', name: 'VA', x: 3500, y: 500, route: [], strength: 8 },
  ],
});

describe('kaotuste arvestus ja ajahüpe', () => {
  it('pool saab ainult oma arvud, admin mõlemad', () => {
    const g = createGame(scenario());
    g.units.find((u) => u.id === 'r1')!.hp = 50;
    expect(Object.keys(viewFor(g, 'b').tally!)).toEqual(['b']);
    expect(viewFor(g, 'b').tally!.b).toMatchObject({ men: 8, menLost: 0, units: 1, unitsLost: 0 });
    expect(viewAll(g).tally!.r!.menLost).toBeGreaterThan(0);
  });
  it('hüpe peatub kontakti peale, väljalülitatult läheb sihtajani', () => {
    const run = (stop: boolean) => {
      const g = createGame(scenario());
      applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [3300, 500] });
      while (!jump(g, 3000, ['b'], 50, undefined, stop));
      return g;
    };
    expect(run(true).t).toBeLessThan(3000);
    const g = run(false);
    expect(g.over ? 3000 : g.t).toBeGreaterThanOrEqual(3000);
  });
});

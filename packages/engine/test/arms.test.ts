import { describe, expect, it } from 'vitest';
import { Terrain, UNITS, applyOrder, armsOf, createGame, defaultArms, flatTerrain, parseArms, parseScenario, serializeScenario, step, type Scenario, type UnitPlan } from '../src/index.js';

const u = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, extra: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...extra });
const scenario = (extra: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 'Relvad', bbox: [24, 59, 24.2, 59.1], width: 9000, height: 9000, terrain: flatTerrain(9000, 9000, 25), durationMin: 600, seed: 3,
  startMin: 720, month: 6, objectives: [], units: [u('mp', 'b', 'mor81', 500, 500), u('va', 'r', 'mtlb', 8500, 8500, { roe: 'hold' })], ...extra,
});

describe('relvastuse seaded', () => {
  it('jätab alles ainult muudetud ja piirides väärtused ning säilib failis', () => {
    expect(parseArms({ mor81: { range: 4500, dos: 3 }, olematu: { range: 1 }, mtlb: { trees: 900 } })).toEqual({ mor81: { range: 4500 }, mtlb: { trees: 100 } });
    expect(parseArms({ mor81: defaultArms('mor81') })).toBeUndefined();
    expect(parseScenario(serializeScenario(scenario({ arms: { mor81: { range: 4500 } } }))).arms).toEqual({ mor81: { range: 4500 } });
  });

  it('muudetud laskekaugus kehtib käsule', () => {
    const fire = (arms?: Scenario['arms']) => applyOrder(createGame(scenario({ arms })), 'b', { kind: 'fire', unitId: 'mp', to: [4900, 500], shell: 'he' });
    expect(fire()).toBe(true);
    expect(fire({ mor81: { range: 4000 } })).toBe(false);
  });

  it('laskemoon täieneb relva ajaga ja ainult päevavarust', () => {
    const g = createGame(scenario({ arms: { mor81: { refill: 20, dos: 1 } } })), mp = g.units[0];
    const wait = (min: number) => { for (let i = 0; i < min * 120; i++) step(g); };
    mp.ammo = 0;
    wait(10);
    expect(mp.ammo).toBeCloseTo(50, 0);
    wait(12);
    expect(mp.ammo).toBe(100);
    expect(mp.dos).toBeCloseTo(0, 5);
    mp.ammo = 0;
    wait(5);
    expect(mp.ammo).toBeLessThan(0.01);
  });

  it('puud vähendavad mõju relva seade järgi', () => {
    const lost = (trees: number) => {
      const s = scenario({ arms: { mtlb: { trees } }, units: [u('jagu', 'b', 'inf', 1200, 1000, { roe: 'hold' }), u('va', 'r', 'mtlb', 1000, 1000)] });
      s.terrain.data[Math.floor(1000 / 25) * s.terrain.w + Math.floor(1200 / 25)] = Terrain.forest;
      const g = createGame(s);
      for (let i = 0; i < 40; i++) step(g);
      return 100 - (g.units.find((x) => x.id === 'jagu')?.hp ?? 0);
    };
    expect(lost(20)).toBeGreaterThan(0);
    expect(lost(80)).toBeGreaterThan(lost(20) * 2);
    expect(armsOf({}, 'inf').trees).toBe(55);
    expect(UNITS.mtlb.range).toBe(1900);
  });
});

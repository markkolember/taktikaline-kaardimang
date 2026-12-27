import { describe, expect, it } from 'vitest';
import { Terrain, UNITS, parseShell, protection, applyOrder, armsOf, createGame, defaultArms, flatTerrain, parseArms, parseScenario, serializeScenario, step, type Arms, type Scenario, type Shell, type UnitPlan } from '../src/index.js';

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

  /** Miinipilduja laseb 20 lasku jao pihta: jao kaotused (%) ja suurim mahasurutus. */
  const barrage = (shell: Shell, dug: number, arms: Partial<Arms> = {}) => {
    const g = createGame(scenario({ digMin: 60_000, arms: { mor81: arms }, units: [u('mp', 'b', 'mor81', 500, 500), u('va', 'r', 'inf', 1500, 500, { roe: 'hold' })] }));
    const foe = g.units[1];
    foe.dug = dug; foe.digTo = 3;
    applyOrder(g, 'b', { kind: 'fire', unitId: 'mp', to: [1500, 500], shell, rounds: 20 });
    let supp = 0;
    for (let i = 0; i < 400; i++) { step(g); supp = Math.max(supp, foe.supp); }
    return { lost: 100 - foe.hp, supp };
  };

  it('õhus lõhkev moon mõjub kaevikusse rohkem kui maapinnal lõhkev, aga vähem kui kaevumata jaole', () => {
    const ground = barrage('he', 2).lost, air = barrage('air', 2).lost, open = barrage('he', 0).lost;
    expect(ground).toBeGreaterThan(0);
    expect(air).toBeGreaterThan(ground * 1.5);
    expect(open).toBeGreaterThan(air * 1.3);
    // kaetud varjend kaitseb mõlema eest ühtemoodi
    expect(protection(3, 'indirect', 0.5)).toBeCloseTo(protection(3, 'indirect', 0.25), 6);
  });

  it('kaevunule jääv mõju, efektiivne ja häiriv mõju on relva kaupa muudetavad', () => {
    expect(protection(2, 'direct')).toBe(protection(2, 'direct', 0.35));
    expect(protection(1, 'indirect')).toBeCloseTo(protection(1, 'indirect', 0.25), 6);
    expect(barrage('he', 2, { dug: 60 }).lost).toBeGreaterThan(barrage('he', 2).lost * 1.5);
    expect(barrage('he', 0, { effect: 0 }).lost).toBe(0);
    expect(barrage('he', 0, { effect: 0 }).supp).toBeGreaterThan(0);
    expect(barrage('he', 0, { harass: 0 }).supp).toBe(0);
  });

  it('väiksem päevanorm kulutab varu kiiremini', () => {
    const g = createGame(scenario({ arms: { mor81: { norm: 25, dos: 1, refill: 1 } } })), mp = g.units[0];
    mp.ammo = 0;
    for (let i = 0; i < 600; i++) step(g);
    // täis varu on 50 lasku, 1 DOS on 25: poole täidab ja siis on otsas
    expect(mp.ammo).toBeCloseTo(50, 0);
    expect(mp.dos).toBeCloseTo(0, 5);
  });

  it('automaatgranaadiheitja laseb otse 700 m ja kaartult ebatäpselt 1700 m', () => {
    const sc = scenario({ units: [u('agm', 'r', 'ags', 1000, 1000, { roe: 'free' }), u('jagu', 'b', 'inf', 1690, 1000, { roe: 'hold' })] });
    const g = createGame(sc), fire = (x: number, shell: Shell = 'he') => applyOrder(createGame(sc), 'r', { kind: 'fire', unitId: 'agm', to: [x, 1000], shell });
    for (let i = 0; i < 10; i++) step(g);
    expect(g.shots.some((s) => s.from === 'agm')).toBe(true);
    expect(fire(2650)).toBe(true);
    expect(fire(2750)).toBe(false);
    expect(fire(2000, 'air')).toBe(false);
    expect(fire(2000, 'smoke')).toBe(false);
    const far = createGame(scenario({ units: [u('agm', 'r', 'ags', 1000, 1000, { roe: 'free' }), u('jagu', 'b', 'inf', 1800, 1000, { roe: 'hold' })] }));
    for (let i = 0; i < 10; i++) step(far);
    expect(far.shots).toEqual([]);
  });

  it('tundmatu moon loetakse tavaliseks', () => {
    expect([parseShell('air'), parseShell('smoke'), parseShell('x')]).toEqual(['air', 'smoke', 'he']);
  });
});

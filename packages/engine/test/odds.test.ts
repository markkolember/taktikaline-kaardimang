import { describe, expect, it } from 'vitest';
import { ODDS_DEFAULTS, createGame, flatTerrain, oddsFactor, parseOdds, parseScenario, ratioAt, serializeScenario, step, type Odds, type Scenario, type UnitPlan } from '../src/index.js';

/** Lage maa: `a` punast jagu ründab 650 m kauguselt `d` sinist jagu, kes on kaevikutes. */
function battle(a: number, d: number, odds?: Odds, seed = 1) {
  const row = (n: number, gap: number, i: number) => 1500 + (i - (n - 1) / 2) * gap;
  const units: UnitPlan[] = [
    ...Array.from({ length: d }, (_, i): UnitPlan => ({ id: `b${i}`, side: 'b', type: 'inf', name: 'K', x: 1000, y: row(d, 100, i), route: [], dig: 2, dugIn: true })),
    ...Array.from({ length: a }, (_, i): UnitPlan => ({ id: `r${i}`, side: 'r', type: 'inf', name: 'R', x: 1650, y: row(a, 70, i), route: [[1000, row(a, 30, i)]] })),
  ];
  const sc: Scenario = { id: 's', name: 'Test', bbox: [24, 59, 24.05, 59.027], width: 3000, height: 3000, terrain: flatTerrain(3000, 3000, 25), durationMin: 60, seed, objectives: [], units, ...(odds ? { odds } : {}) };
  return createGame(sc);
}
/** Lahing lõpuni: kui suur osa jõust on kummalgi poolel alles. */
function fight(a: number, d: number, odds?: Odds, seed = 1) {
  const g = battle(a, d, odds, seed), left = (s: string) => g.units.filter((u) => u.side === s).reduce((n, u) => n + u.hp / 100, 0);
  for (let i = 0; i < 7200 && !g.over && left('b') && left('r'); i++) step(g);
  return { a: left('r') / a, d: left('b') / d };
}

describe('jõudude suhe', () => {
  it('jagu rühma vastu kaotab, rühm saab kaevunud jaost jagu, kahest jaost ei piisa', () => {
    for (const seed of [1, 2, 3]) {
      const one = fight(1, 3, undefined, seed), two = fight(2, 1, undefined, seed), three = fight(3, 1, undefined, seed);
      expect(one.a).toBeLessThan(0.35);
      expect(one.d).toBeGreaterThan(0.95);
      expect(two.d).toBeGreaterThan(0.5);
      expect(three.d).toBe(0);
    }
  });

  it('seadistus muudab tulemust: vaja 2 korda või 4 korda', () => {
    expect(fight(2, 1, { need: 2, effect: 100 }).d).toBe(0);
    expect(fight(3, 1, { need: 4, effect: 100 }).d).toBeGreaterThan(0.5);
  });

  it('kordaja kehtib ainult ründaja ja kaevunud kaitsja vahel', () => {
    const g = battle(1, 1), [b, r] = g.units;
    r.path = [[1000, 1500]];
    r.x = 1500;
    expect(ratioAt(g, b)).toBeCloseTo(1);
    expect(oddsFactor(g, r, b)).toBeLessThan(1);
    expect(oddsFactor(g, b, r)).toBeGreaterThan(1);
    // 1500 m kauguselt tulistaja loetakse samuti ründajaks
    const far = battle(3, 1), [d, ...rs] = far.units;
    for (const x of rs) x.x = 2500;
    expect(oddsFactor(far, d, rs[0])).toBeCloseTo(1);
    g.scenario.odds = { need: 3, effect: 0 };
    expect(oddsFactor(g, r, b)).toBe(1);
    g.scenario.odds = ODDS_DEFAULTS;
    b.dug = 0;
    expect(oddsFactor(g, r, b)).toBe(1);
  });

  it('seaded jõuavad salvestusse ja vigased väärtused parandatakse', () => {
    expect(parseOdds(undefined)).toEqual(ODDS_DEFAULTS);
    expect(parseOdds({ need: 99, effect: -5 })).toEqual({ need: 10, effect: 0 });
    const sc = battle(1, 1, { need: 4, effect: 50 }).scenario;
    expect(parseScenario(JSON.parse(JSON.stringify(serializeScenario(sc)))).odds).toEqual({ need: 4, effect: 50 });
  });
});

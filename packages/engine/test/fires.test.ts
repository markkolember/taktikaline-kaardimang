import { describe, expect, it } from 'vitest';
import { CALL_DELAY, CALL_PAUSE, createGame, flatTerrain, parseBriefs, step, type GameState, type Scenario, type UnitPlan } from '../src/index.js';

/** Lage 6 x 6 km ala: miinipilduja, vaatleja ja vastane, keda vaatleja näeb. */
const u = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, extra: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...extra });
function scenario(extra: Partial<Scenario> = {}): Scenario {
  return {
    id: 's', name: 'Tuli', bbox: [24, 59, 24.1, 59.05], width: 6000, height: 6000, terrain: flatTerrain(6000, 6000, 25), durationMin: 60, seed: 5,
    startMin: 720, month: 6, objectives: [],
    units: [u('mp', 'b', 'mor', 1000, 3000), u('vaatleja', 'b', 'rec', 2000, 3000, { roe: 'hold' }), u('va', 'r', 'inf', 3000, 3000, { roe: 'hold' })],
    ...extra,
  };
}
const run = (g: GameState, s: number, each?: () => void) => { for (let i = 0; i < s * 2; i++) { step(g); each?.(); } };
const missions = (g: GameState) => g.events.filter((e) => e.code === 'fireMission').length;
const plan = (r: number, x = 3000) => parseBriefs({ b: { text: {}, tasks: [], timeline: [], fires: [{ id: 'f1', name: 'T1', unit: 'mp', to: [x, 3000], shell: 'he', rounds: 3, trigger: { kind: 'enemy', r }, what: '', why: '', end: '' }] } });

describe('kaudtule juhtimine', () => {
  it('mängija miinipilduja ei lase vaba tulega omal algatusel, ka siis, kui teda juhib arvuti', () => {
    for (const auto of [[], ['mp']]) for (const mode of ['manual', 'attack', 'defend'] as const) {
      const g = createGame(scenario({ defaultMode: mode }));
      g.auto = auto;
      let fired = false;
      run(g, 300, () => { fired ||= g.rounds.length > 0 || !!g.units.find((x) => x.id === 'mp')?.fire; });
      expect(g.contacts.b.length).toBe(1);
      expect(fired).toBe(false);
    }
  });

  it('tuleplaani päästik avab tule ainult siis, kui vastane on sihtmärgi raadiuses', () => {
    const near = createGame(scenario({ briefs: plan(150) })), far = createGame(scenario({ briefs: plan(150, 3400) }));
    run(near, 60); run(far, 60);
    expect(near.fired).toEqual(['f1']);
    expect(far.fired).toEqual([]);
  });

  it('arvutivastane tellib tule nähtava sihtmärgi pihta ja peab vahet', () => {
    const g = createGame(scenario(), ['b']), calls: number[] = [];
    let n = 0;
    run(g, 600, () => { const m = missions(g); if (m > n) { calls.push(g.t); n = m; } });
    expect(calls.length).toBeGreaterThan(0);
    for (let i = 1; i < calls.length; i++) expect(calls[i] - calls[i - 1]).toBeGreaterThanOrEqual(CALL_PAUSE);
  });

  it('arvutivastane tellib tule alles pärast raskusastme viivitust', () => {
    for (const aiLevel of ['easy', 'normal', 'hard'] as const) {
      const g = createGame(scenario({ aiLevel }), ['b']);
      let first = 0;
      run(g, 400, () => { if (!first && missions(g)) first = g.t; });
      expect(first).toBeGreaterThanOrEqual(CALL_DELAY[aiLevel]);
      expect(first).toBeLessThan(CALL_DELAY[aiLevel] + 30);
    }
  });

  it('pikemalt kadunud sihtmärgi puhul algab viivitus uuesti', () => {
    const g = createGame(scenario(), ['b']), va = g.units.find((x) => x.id === 'va')!;
    for (const x of g.units) x.manualUntil = x.id === 'mp' ? 0 : 1e9;
    run(g, CALL_DELAY.normal - 20);
    va.x = 5900; run(g, 200); va.x = 3000;
    const back = g.t;
    run(g, CALL_DELAY.normal - 20);
    expect(missions(g)).toBe(0);
    run(g, 60);
    expect(missions(g)).toBe(1);
    expect(g.contacts.b[0].since).toBeGreaterThanOrEqual(back);
  });

  it('arvutivastane ei lase sihtmärki, mis ei ohusta tema üksusi ega eesmärke', () => {
    const g = createGame(scenario({ units: [u('mp', 'b', 'mor', 1000, 3000), u('vaatleja', 'b', 'rec', 1700, 3000, { roe: 'hold' }), u('va', 'r', 'inf', 3000, 3000, { roe: 'hold' })] }), ['b']);
    g.units.find((x) => x.id === 'vaatleja')!.manualUntil = 1e9;
    run(g, 200);
    expect(g.contacts.b.length).toBe(1);
    expect(missions(g)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { COURSES, createGame, endGame, elevSize, flankPoint, flatTerrain, parseGame, ruleCommand, serializeGame, step, viewFor, type AiLevel, type Scenario, type UnitPlan } from '../src/index.js';

// --- Olukord: punane jagude salk ründab ida poolt lääne pool olevat eesmärki ---
const unit = (id: string, side: 'b' | 'r', x: number, y: number, type: UnitPlan['type'] = 'inf'): UnitPlan => ({ id, side, type, name: id, x, y, route: [] });
const scenario = (extra: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 's', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 30, seed: 1,
  objectives: [{ id: 'o', name: 'O', x: 1000, y: 1500, value: 10 }],
  units: [unit('b1', 'b', 900, 1500), unit('b2', 'b', 900, 1700), unit('r1', 'r', 4000, 1400), unit('r2', 'r', 4000, 1500), unit('r3', 'r', 4000, 1600), unit('r4', 'r', 4000, 1700)],
  ...extra,
});
const run = (g: ReturnType<typeof createGame>, sec: number) => { for (let t = 0; t < sec; t++) step(g, 1); };
const red = (g: ReturnType<typeof createGame>) => g.units.filter((u) => u.side === 'r');

describe('arvuti juhitava poole ülem ja raskusaste', () => {
  it('tiivapunkt on liikumissuunas vaadates õigel pool', () => {
    const sc = scenario(), from = { x: 4000, y: 1500 }, to = { x: 1000, y: 1500 };
    // läände liikudes on parem käsi põhjas (väiksem y)
    expect(flankPoint(sc, from, to, 1)![1]).toBeLessThan(1500);
    expect(flankPoint(sc, from, to, -1)![1]).toBeGreaterThan(1500);
    expect(flankPoint(sc, { x: 1500, y: 1500 }, to, 1)).toBeNull();
  });

  it('reeglid: kerge ründab otse, eesmärki hoidev pool kaitseb', () => {
    expect(ruleCommand(scenario({ aiLevel: 'easy' }), 'r')).toMatchObject({ coa: 'attack', by: 'rules', level: 'easy' });
    const held = scenario({ units: [unit('r1', 'r', 1100, 1500), unit('b1', 'b', 4000, 1500)] });
    expect(ruleCommand(held, 'r').coa).toBe('defend');
    for (const aiLevel of ['easy', 'normal', 'hard'] as AiLevel[]) expect(COURSES).toContain(ruleCommand(scenario({ aiLevel }), 'r').coa);
  });

  it('raske tase valib tiiva, mis jääb künka taha varju', () => {
    const ter = flatTerrain(5000, 3000, 25), { ew, eh } = elevSize(ter);
    // seljandik ida-lääne suunas eesmärgist lõuna pool
    ter.elev = new Float32Array(ew * eh);
    for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) if (j * 50 >= 1650 && j * 50 <= 1700) ter.elev[j * ew + i] = 40;
    // läände liikudes on lõunakülg vasakul
    expect(ruleCommand(scenario({ aiLevel: 'hard', terrain: ter }), 'r').coa).toBe('flank_left');
  });

  it('haarang viib punase kõrvale, otserünnak mitte', () => {
    const spread = (coa: 'attack' | 'flank_right' | 'flank_left') => {
      const g = createGame(scenario(), ['r']);
      g.command = { r: { coa, why: '', by: 'rules', level: 'normal' } };
      run(g, 900);
      return red(g).reduce((n, u) => n + u.y, 0) / red(g).length;
    };
    expect(spread('flank_right')).toBeLessThan(spread('attack') - 200);
    expect(spread('flank_left')).toBeGreaterThan(spread('attack') + 200);
  });

  it('kaitses jääb punane eesmärgi juurde ega lähe vastasele vastu', () => {
    const g = createGame(scenario({ units: [unit('r1', 'r', 1200, 1500), unit('r2', 'r', 1200, 1600), unit('b1', 'b', 2500, 1500)] }), ['r']);
    g.command = { r: { coa: 'defend', why: '', by: 'rules', level: 'hard' } };
    run(g, 600);
    for (const u of red(g)) expect(Math.hypot(u.x - 1000, u.y - 1500)).toBeLessThan(600);
  });

  it('raske tase reageerib kiiremini kui keskmine ja kerge', () => {
    const wait = (aiLevel: AiLevel) => { const g = createGame(scenario({ aiLevel }), ['r']); step(g, 1); return g.aiTimer; };
    expect(wait('hard')).toBeLessThan(wait('normal'));
    expect(wait('normal')).toBeLessThan(wait('easy'));
  });

  it('plaan jääb salvestusse, aga mängija vaates seda pole; kõik tasemed mängivad lõpuni', () => {
    for (const aiLevel of ['easy', 'normal', 'hard'] as AiLevel[]) {
      const g = createGame(scenario({ aiLevel }), ['r']);
      g.command = { r: { ...ruleCommand(g.scenario, 'r'), why: 'SALAJANE' } };
      run(g, 120);
      expect(parseGame(JSON.parse(JSON.stringify(serializeGame(g)))).command).toEqual(g.command);
      expect(JSON.stringify(viewFor(g, 'b'))).not.toContain('SALAJANE');
      run(g, 30 * 60);
      endGame(g);
      expect(g.over).not.toBeNull();
    }
  });
});

// --- Kaudtuli: raskusaste ei muuda reeglit, et arvuti tellib tule ainult nähtud sihtmärgile ---
describe('kaudtuli eri raskusastmetel', () => {
  it('nägemata (ainult mäletatud) vastasele ei tulistata, nähtavale küll', () => {
    for (const aiLevel of ['easy', 'normal', 'hard'] as AiLevel[]) {
      const mortarShots = (blueX: number) => {
        const g = createGame(scenario({ aiLevel, objectives: [], units: [unit('r1', 'r', 4000, 1500), unit('rm', 'r', 4600, 1500, 'mor'), unit('b1', 'b', blueX, 1500)] }), ['r']);
        g.units.find((u) => u.id === 'b1')!.roe = 'hold';
        g.contacts.r = [{ id: 'b1', type: 'inf', x: 3400, y: 1500, t: 0 }];
        let fired = false;
        for (let t = 0; t < 60; t++) { step(g, 1); fired ||= !!g.units.find((u) => u.id === 'rm')?.fire; }
        return fired;
      };
      expect(mortarShots(300), aiLevel).toBe(false);
      expect(mortarShots(3600), aiLevel).toBe(true);
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  antiTank, createGame, crewOf, dealKit, defaultEnemy, flatTerrain, forceOf, forceOrg, giveKit, gunFactor, gunReach, kitDef, parseGuns, parseScenario, serializeScenario, squadGuns, step,
  type OrgNode, type Scenario, type SquadGuns, type UnitPlan,
} from '../src/index.js';

const SQ = { b: 'b.1.1.1', r: 'r.1.1.1' }, tree = (side: 'b' | 'r') => dealKit(forceOrg(forceOf(side === 'b' ? 'own' : 'motor')!, side, side === 'b' ? undefined : defaultEnemy('motor')), SQ[side]);
/** Jao võitleja `i` relvad asendatakse. */
const arm = (org: OrgNode[], side: 'b' | 'r', i: number, ...keys: string[]) => { const id = crewOf(org, SQ[side])[i].id; return keys.reduce((o, k) => giveKit(o, id, kitDef(k)!), org.map((n) => (n.id === id ? { ...n, kit: undefined } : n))); };
const u = (guns: SquadGuns | undefined, hp = 100, slots?: number[]) => ({ guns, hp, type: 'inf' as const, ...(slots ? { part: { of: 'x', name: 'x', letter: 'A', slots, whole: guns!.men.length } } : {}) });
const unit = (id: string, side: 'b' | 'r', x: number, ch: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type: 'inf', name: id, x, y: 1000, route: [], ...ch });
const armed = (g: SquadGuns) => ({ guns: g, strength: g.men.length, roster: g.men.map(() => 'rifle') });
/** Mitu protsenti kaotab sihtmärk 20 sekundiga. */
const loss = (ch: Partial<UnitPlan>, d: number, type: UnitPlan['type'] = 'inf', hp = 100) => {
  const sc: Scenario = { id: 's', name: 's', bbox: [25, 59, 25.1, 59.05], width: 6000, height: 4000, terrain: flatTerrain(6000, 4000), objectives: [], durationMin: 60, seed: 7,
    units: [unit('s', 'b', 1000, ch), unit('t', 'r', 1000 + d, { type, roe: 'hold' }), unit('silm', 'b', 1000, { type: 'rec', y: 1040, roe: 'hold' })] };
  const g = createGame(parseScenario(serializeScenario(sc)));
  g.units[0].hp = hp;
  for (let i = 0; i < 40; i++) step(g);
  return 100 - g.units.find((x) => x.id === 't')!.hp;
};

describe('jao tuli võitlejate relvade järgi', () => {
  it('tavalise relvastusega jagu on mõlemal poolel 100% ja laseb nagu varem', () => {
    for (const side of ['b', 'r'] as const) {
      const g = squadGuns(tree(side), SQ[side])!;
      expect([gunFactor(u(g)), antiTank(u(g), 200)!.power >= 1]).toEqual([1, true]);
      // sama suur tavaline jagu
      expect(loss(armed(g), 300)).toBeCloseTo(loss({ strength: g.men.length }, 300), 6);
    }
    expect(squadGuns(forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor')), SQ.r)).toBeUndefined();
  });
  it('kuulipilduja lisab tuld ja kaob koos mehega', () => {
    const org = tree('r'), plus = squadGuns(arm(org, 'r', 8, 'pkm'), SQ.r)!, std = squadGuns(org, SQ.r)!;
    expect(gunFactor(u(plus))).toBeCloseTo((11.5 + 4) / 12.5, 5);
    expect(loss(armed(plus), 300)).toBeGreaterThan(loss(armed(std), 300) * 1.15);
    // viimane mees langeb esimesena: tema kuulipilduja ei loe enam
    expect(gunFactor(u(plus, 88))).toBeCloseTo(gunFactor(u(std, 88)), 6);
    // kuulipilduriga meeskond on tugevam kui laskurite oma
    expect(gunFactor(u(std, 100, [0, 1]))).toBeGreaterThan(gunFactor(u(std, 100, [2, 3])) * 2);
    // relvata jäetud mees loetakse tavalise relvaga, pealegi ainult jaoülemale antud automaat tuld ei vähenda
    const bare = forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor'));
    expect(gunFactor(u(squadGuns(arm(bare, 'r', 0, 'ak74'), SQ.r)))).toBe(1);
  });
  it('kaugele ulatuv relv laseb tavalisest kaugusest kaugemale ainult enda osaga', () => {
    const g = squadGuns(tree('b'), SQ.b)!;
    expect(gunReach(u(g), 450)).toBe(600);
    expect(gunFactor(u(g), 550, 450)).toBeLessThan(0.5);
    expect(loss({ strength: 8 }, 550)).toBe(0);
    expect(loss(armed(g), 550)).toBeGreaterThan(0);
  });
  it('tankitõrje tuleb relvast: rakett ulatub kaugele, ilma relvata on mõju väike', () => {
    const org = tree('b').map((n) => (n.id === SQ.b ? { ...n, kit: undefined } : n)), std = squadGuns(org, SQ.b)!, at = crewOf(org, SQ.b).findIndex((n) => n.name === 'Granaadiheitja');
    const jav = squadGuns(arm(org, 'b', at, 'jav'), SQ.b)!, none = squadGuns(arm(org, 'b', at, 'rahe'), SQ.b)!;
    expect([antiTank(u(std))!.reach, antiTank(u(jav))!.reach, antiTank(u(none))!.reach]).toEqual([300, 2500, 0]);
    expect(loss(armed(std), 1500, 'bmd2')).toBe(0);
    expect(loss(armed(jav), 1500, 'bmd2')).toBeGreaterThan(0);
    expect(loss(armed(none), 200, 'bmd2')).toBeLessThan(loss(armed(std), 200, 'bmd2') / 4);
    // rakettmees on langenud: kauge tuli lõpeb
    expect(loss(armed(jav), 1500, 'bmd2', 20)).toBe(0);
  });
  // Markko 2027-01-01: „lisa relvastusse püstol“
  it('püstol lisarelvana tuld ei muuda, ainsa relvana on väike osa ja loeb ainult kuni 50 m', () => {
    for (const side of ['b', 'r'] as const) {
      const org = tree(side), std = squadGuns(org, SQ[side])!, id = crewOf(org, SQ[side])[0].id;
      expect(squadGuns(giveKit(org, id, kitDef('pistol')!), SQ[side])).toEqual(std);
      const one = squadGuns(arm(org, side, 0, 'pistol'), SQ[side])!, norm = std.men.reduce((n, m) => n + m.norm, 0);
      expect(gunFactor(u(std)) - gunFactor(u(one))).toBeCloseTo(0.8 / norm, 5);
      expect(gunFactor(u(std), 51, 450) - gunFactor(u(one), 51, 450)).toBeCloseTo(1 / norm, 5);
      expect(parseGuns(one, one.men.length)).toEqual(one);
    }
    let all = tree('b');
    for (let i = 0; i < 8; i++) all = arm(all, 'b', i, 'pistol');
    const g = { men: squadGuns(all, SQ.b)!.men };
    expect([gunReach(u(g), 450), antiTank(u(g))!.reach]).toEqual([50, 0]);
    expect(loss(armed(g), 100)).toBe(0);
    expect(loss(armed(g), 40)).toBeGreaterThan(0);
    // püstoliga mees saab jao ühisest varustusest ikka automaadi
    const bare = forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor')), id = crewOf(bare, SQ.r)[0].id;
    expect(crewOf(dealKit(giveKit(bare, id, kitDef('pistol')!), SQ.r), SQ.r)[0].kit!.wpn.map((i) => i.key)).toEqual(['pistol', 'ak74']);
  });
  it('vigane kirje jääb ära ja üksus laseb tavaliselt', () => {
    const g = squadGuns(tree('b'), SQ.b)!;
    expect(parseGuns(g, g.men.length)).toEqual(g);
    expect([parseGuns(g, 3), parseGuns({ men: 'x' }, 8), parseGuns(undefined, 8)]).toEqual([undefined, undefined, undefined]);
    expect(parseGuns({ men: [{ fire: 1e9, norm: 0, reach: NaN, anti: -5 }] }, 1)).toEqual({ men: [{ fire: 10, norm: 0.5, reach: 0, anti: 0 }] });
  });
});

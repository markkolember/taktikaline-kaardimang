import { describe, expect, it } from 'vitest';
import {
  AMBUSH, PART_ORDERS, attachUnit, commandSets, defaultOrg, Terrain, allUnits, applyOrder, createGame, dist, findPath, flatTerrain, men, parseGame, parseScenario, serializeGame, serializeScenario, step, trackMove, viewFor,
  type GameEvent, type GameState, type Scenario, type UnitPlan,
} from '../src/index.js';

// --- Abivahendid: tühi lage ala, jagu oma autoga ja mängu kerimine ---

const scenario = (units: UnitPlan[], ch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 's', bbox: [25, 59, 25.1, 59.05], width: 6000, height: 4000, terrain: flatTerrain(6000, 4000), units, objectives: [], durationMin: 120, seed: 7, ...ch,
});
const unit = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, ch: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...ch });
const ROSTER = ['sl', 'asl', 'driver', 'mg', 'at', 'rifle', 'rifle', 'medic', 'rifle'];
/** Üheksa meest, kellest üks on juht, ja nende auto samas struktuurijaos. */
const squad = (x = 500, y = 500, car: UnitPlan['type'] = 'man', ch: Partial<UnitPlan> = {}) => [
  unit('jagu', 'b', 'inf', x, y, { org: 'j1', roster: ROSTER, strength: ROSTER.length }), unit('auto', 'b', car, x + 30, y, { org: 'j1', ...ch }),
];
const far = unit('kauge', 'r', 'inf', 5900, 3900, { roe: 'hold' });
const run = (g: GameState, sec: number, until?: () => boolean) => { for (let i = 0; i < sec * 2 && !g.over && !until?.(); i++) step(g); };
const get = (g: GameState, id: string) => allUnits(g).find((u) => u.id === id)!;
const events = (g: GameState, code: GameEvent['code']) => g.events.filter((e) => e.code === code);

describe('juht ja kohad', () => {
  it('juht on masinas: jaos teda ei ole ja mehi ei loeta topelt', () => {
    const g = createGame(scenario([...squad(), far])), v = viewFor(g, 'b');
    expect(v.units.find((u) => u.id === 'jagu')).toMatchObject({ strength: 8, drivers: [2] });
    expect(allUnits(g).filter((u) => u.side === 'b').reduce((n, u) => n + men(u), 0)).toBe(9);
    // juhile eraldi ülesannet anda ei saa
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'jagu', slots: [2], to: [900, 900] })).toBe(false);
    expect(g.units.filter((u) => u.side === 'b')).toHaveLength(2);
  });

  it('ilma oma masinata jaos jääb juht jaoga', () => {
    const g = createGame(scenario([squad()[0], far]));
    expect([get(g, 'jagu').strength, get(g, 'jagu').drivers]).toEqual([9, undefined]);
  });

  it('MAN-i peale mahub terve jagu, üle kohtade arvu ei pääse, osa jaost mahub', () => {
    const g = createGame(scenario([...squad(), unit('teine', 'b', 'inf', 520, 520), far]));
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu', on: 'auto' })).toBe(true);
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'teine', on: 'auto' })).toBe(false);
    expect(PART_ORDERS).toContain('mount');
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'teine', on: 'auto', slots: [0, 1, 2, 3] })).toBe(true);
    expect(get(g, 'auto').cargo!.map(men)).toEqual([8, 4]);
    expect(men(get(g, 'teine'))).toBe(4);
  });

  it('kaugemalt minnakse enne jalgsi masina juurde', () => {
    const g = createGame(scenario([unit('jagu', 'b', 'inf', 500, 500), unit('auto', 'b', 'man', 800, 500), far]));
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu', on: 'auto' })).toBe(true);
    expect(get(g, 'auto').cargo).toBeUndefined();
    run(g, 600, () => !!get(g, 'auto').cargo?.length);
    expect(get(g, 'auto').cargo!.map((c) => c.id)).toEqual(['jagu']);
    // peal olija kohta käske anda ei saa
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'jagu', to: [900, 900] })).toBe(false);
  });

  it('„sõida siia ja jalastu“ paneb sihtkohas maha, tavaline käsk jätab peale', () => {
    for (const drop of [true, false]) {
      const g = createGame(scenario([...squad(), far]));
      applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
      applyOrder(g, 'b', { kind: 'move', unitId: 'auto', to: [1800, 500], ...(drop ? { drop } : {}) });
      run(g, 1500, () => !get(g, 'auto').path.length);
      run(g, 5);
      expect(dist(get(g, 'auto'), { x: 1800, y: 500 })).toBeLessThan(5);
      expect(!!get(g, 'auto').cargo?.length).toBe(!drop);
      if (drop) expect(dist(get(g, 'jagu'), get(g, 'auto'))).toBeLessThan(60);
    }
  });

  it('jalgsi jagu liigub jala kiirusega, autoga mööda teed palju kiiremini', () => {
    const road = flatTerrain(6000, 4000);
    for (let x = 0; x < road.w; x++) road.data[Math.floor(500 / road.cell) * road.w + x] = Terrain.road;
    const time = (ride: boolean) => {
      const g = createGame(scenario([...squad(), far], { terrain: road }));
      if (ride) applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
      applyOrder(g, 'b', { kind: 'move', unitId: ride ? 'auto' : 'jagu', to: [2500, 500] });
      run(g, 4000, () => !get(g, ride ? 'auto' : 'jagu').path.length);
      return g.t;
    };
    const foot = time(false), car = time(true);
    expect(2000 / foot).toBeLessThan(2);
    expect(foot / car).toBeGreaterThan(5);
  });
});

// Markko 2027-01-01: autod on kompanii all ja masinate jaotuse otsustab kompanii veebel.
describe('kompanii auto', () => {
  const org = defaultOrg(), role = (node: string) => ({ kind: 'side' as const, side: 'b' as const, node });
  const start = () => createGame(scenario([
    unit('a', 'b', 'inf', 500, 500, { org: 'b.1.1.1' }), unit('b', 'b', 'inf', 500, 540, { org: 'b.1.1.2' }), unit('c', 'b', 'inf', 500, 460, { org: 'b.1.2.1', strength: 4 }), unit('auto', 'b', 'man', 530, 500, { org: 'b.1' }), far,
  ]));
  it('veab mitme rühma mehi ja teeb mitu sõitu', () => {
    const g = start(), go = (x: number, drop = false) => { expect(applyOrder(g, 'b', { kind: 'move', unitId: 'auto', to: [x, 500], ...(drop ? { drop } : {}) })).toBe(true); run(g, 1500, () => !get(g, 'auto').path.length); run(g, 2); };
    for (const id of ['a', 'c']) expect(applyOrder(g, 'b', { kind: 'mount', unitId: id, on: 'auto' })).toBe(true);
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'b', on: 'auto' })).toBe(false);
    go(1100, true); go(530);
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'b', on: 'auto' })).toBe(true);
    go(1100, true);
    for (const id of ['a', 'b', 'c']) expect(Math.abs(get(g, id).x - 1100)).toBeLessThan(90);
  });
  it('antakse ühelt rühmalt teisele: siis käsutab autot see rühm', () => {
    const g = start(), can = (node: string) => commandSets(org, [role(node)], g.units)[0].includes('auto');
    expect([can('b.1'), can('b.1.1'), can('b.1.2')]).toEqual([true, false, false]);
    attachUnit(g, org, 'b', { unitId: 'auto', to: 'b.1.1' });
    expect([can('b.1'), can('b.1.1'), can('b.1.2')]).toEqual([true, true, false]);
    attachUnit(g, org, 'b', { unitId: 'auto', to: 'b.1.2' });
    expect([can('b.1.1'), can('b.1.2')]).toEqual([false, true]);
  });
});

describe('MAN maastikul', () => {
  const strip = (cls: number) => { const t = flatTerrain(3000, 1000); for (let y = 0; y < t.h; y++) for (let x = 50; x < 60; x++) t.data[y * t.w + x] = cls; return t; };
  it('mets, soo ja vesi on läbimatud; lagedal pääseb väga aeglaselt', () => {
    expect([Terrain.forest, Terrain.swamp, Terrain.water].map((c) => !!findPath(strip(c), 'man', [200, 500], [2800, 500]))).toEqual([false, false, false]);
    expect(!!findPath(flatTerrain(3000, 1000), 'man', [200, 500], [2800, 500])).toBe(true);
  });
  it('metsatee on kuiva ilmaga sõidetav ja vihmaga väga aeglane, Sisu ei muutu', () => {
    const w = (precip: 'none' | 'rain') => ({ ...createGame(scenario([far])).weather, precip, intensity: precip === 'rain' ? 1 : 0 }) as GameState['weather'];
    expect([trackMove(w('none'), 'man'), trackMove(w('rain'), 'man'), trackMove(w('rain'), 'sisu')]).toEqual([1, 0.15, 1]);
  });
});

describe('kontakt sõidu ajal', () => {
  /** Auto sõidab itta, vastane on tee peal ees; 1100 m juures on mets. */
  const meet = (drive: 'b' | 'r', ai: ('b' | 'r')[] = []) => {
    const ter = flatTerrain(6000, 4000), s = drive, o = s === 'b' ? 'r' : 'b';
    for (let y = 30; y < 45; y++) for (let x = 50; x < 56; x++) ter.data[y * ter.w + x] = Terrain.forest;
    const g = createGame(scenario([unit('jagu', s, 'inf', 500, 500), unit('auto', s, 'sisu', 530, 500), unit('vastane', o, 'inf', 1700, 500)], { terrain: ter }), ai);
    applyOrder(g, s, { kind: 'mount', unitId: 'jagu' });
    applyOrder(g, s, { kind: 'move', unitId: 'auto', to: [2500, 500] });
    return g;
  };
  it('mõlemal poolel tuleb jagu ise maha, võtab ringkaitse, laseb vastu ja mängija saab kohe teada', () => {
    for (const s of ['b', 'r'] as const) {
      const g = meet(s);
      run(g, 900, () => events(g, 'drill').length > 0);
      const e = events(g, 'drill')[0], j = get(g, 'jagu');
      expect([e.to, e.p.who, ['fire', 'seen'].includes(String(e.p.why))]).toEqual([s, 'jagu', true]);
      expect(get(g, 'auto').cargo).toBeUndefined();
      expect([j.ring, j.roe]).toEqual([true, 'free']);
      const ammo = j.ammo;
      run(g, 120);
      // jagu on alles või langes lahingus, aga vastu lasti
      expect(get(g, 'jagu') ? get(g, 'jagu').ammo < ammo : true).toBe(true);
      expect(dist(get(g, 'auto') ?? j, { x: 2500, y: 500 })).toBeGreaterThan(300);
    }
  });
  it('ka arvuti juhitud punane tuleb autost maha', () => {
    const g = meet('r', ['r']);
    run(g, 900, () => events(g, 'drill').length > 0);
    expect(events(g, 'drill')).toHaveLength(1);
  });
  it('mängija käsk jääb peale: auto sõidab kontakti ajal edasi', () => {
    const g = meet('b');
    get(g, 'vastane').roe = 'hold';
    run(g, 900, () => events(g, 'drill').length > 0);
    applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu', on: 'auto' });
    run(g, 180, () => !!get(g, 'auto').cargo?.length);
    applyOrder(g, 'b', { kind: 'move', unitId: 'auto', to: [500, 900] });
    run(g, 20);
    expect(get(g, 'auto').cargo).toHaveLength(1);
    expect(events(g, 'drill')).toHaveLength(1);
  });
});

describe('varitsus', () => {
  /** Jagu sõidab kolmemehelise varitsuse ette. Tagastab kaotuste osa kohe ja 2 minuti pärast. */
  const trap = (seed: number, ch: { bags?: true; car?: UnitPlan['type']; men?: number; foot?: boolean } = {}) => {
    // varitsus on teest 150 m kaugusel metsaservas peidus
    const ter = flatTerrain(6000, 4000);
    for (let x = 0; x < ter.w; x++) { ter.data[Math.floor(500 / ter.cell) * ter.w + x] = Terrain.road; for (let y = Math.ceil(620 / ter.cell); y * ter.cell < 800; y++) ter.data[y * ter.w + x] = Terrain.forest; }
    const g = createGame(scenario([unit('jagu', 'b', 'inf', 500, 500), unit('auto', 'b', ch.car ?? 'man', 530, 500, ch.bags ? { bags: true } : {}), unit('varitsus', 'r', 'inf', 1200, 650, { strength: ch.men ?? 3 })], { seed, terrain: ter }));
    if (!ch.foot) applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
    applyOrder(g, 'b', { kind: 'move', unitId: ch.foot ? 'jagu' : 'auto', to: [1900, 500] });
    const whole = men(get(g, 'jagu'));
    run(g, 1500, () => events(g, ch.foot ? 'underFire' : 'ambush').length > 0);
    const e = events(g, 'ambush')[0];
    run(g, 120);
    return { g, now: e ? Number(e.p.lost) / Number(e.p.of) : 0, later: 1 - (get(g, 'jagu') ? men(get(g, 'jagu')) : 0) / whole, hit: !!e };
  };
  const mean = (ch: Parameters<typeof trap>[1], n = 60) => { const r = Array.from({ length: n }, (_, i) => trap(i + 1, ch)); return { now: r.reduce((a, x) => a + x.now, 0) / n, later: r.reduce((a, x) => a + x.later, 0) / n, hit: r.filter((x) => x.hit).length }; };

  it('keskmised kaotused on ilma liivakottideta umbes 75% ja nendega umbes 25%', () => {
    const bare = mean({}), bags = mean({ bags: true }), big = mean({ bags: true, men: 8 }), foot = mean({ foot: true });
    expect([bare.hit, bags.hit, foot.hit]).toEqual([60, 60, 0]);
    expect(Math.abs(bare.now - AMBUSH.bare)).toBeLessThan(0.08);
    expect(Math.abs(bags.now - AMBUSH.bags)).toBeLessThan(0.08);
    expect(big.now).toBeGreaterThan(bags.now + 0.1);
  });

  it('kaotused on kokkuvõttes ja kahjude loendis ühesugused ning mehi ei kao ega teki', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { g } = trap(seed);
      run(g, 30);
      const sum = viewFor(g, 'b').tally!.b!, noted = g.damage.filter((d) => d.side === 'b').reduce((n, d) => n + d.lost, 0) + g.hurting.filter((d) => d.side === 'b').reduce((n, d) => n + d.lost, 0);
      const alive = allUnits(g).filter((u) => u.side === 'b').reduce((n, u) => n + men(u), 0);
      expect(alive + sum.menLost).toBe(9);
      expect(noted).toBe(sum.menLost);
    }
  });

  it('soomuk ei ole auto: varitsuse reegel seal ei kehti', () => expect(trap(3, { car: 'pasi' }).hit).toBe(false));
});

describe('juht pärast masina hävimist', () => {
  it('ellujäänud juht jätkab jalgsi ega hoia mängu kinni', () => {
    let out = 0, over = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = createGame(scenario([unit('auto', 'b', 'man', 500, 500), far], { seed }));
      get(g, 'auto').hp = 0;
      step(g);
      const d = g.units.find((u) => u.part?.crew);
      if (d) { out++; expect([d.type, d.strength, d.name]).toEqual(['inf', 1, 'auto (juht)']); expect(g.dead.find((x) => x.id === 'auto')!.strength).toBe(0); }
      if (g.over) over++;
    }
    expect(out).toBeGreaterThan(8); expect(out).toBeLessThan(32);
    expect(over).toBe(40);
  });
});

describe('salvestused', () => {
  it('sõit, liivakotid ja poolik pealeminek säilivad ning vana salvestus avaneb', () => {
    const g = createGame(scenario([...squad(500, 500, 'man', { bags: true }), unit('teine', 'b', 'inf', 900, 500, { strength: 3 }), far]));
    applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
    applyOrder(g, 'b', { kind: 'mount', unitId: 'teine', on: 'auto' });
    const back = parseGame(serializeGame(g))!;
    expect(get(back, 'auto')).toMatchObject({ bags: true }); expect(get(back, 'jagu').drivers).toEqual([2]);
    run(back, 600, () => get(back, 'auto').cargo!.length === 2);
    expect(get(back, 'auto').cargo).toHaveLength(2);
    expect(parseScenario(serializeScenario(g.scenario)).units.find((u) => u.id === 'auto')!.bags).toBe(true);
    // enne seda muudatust tehtud salvestus: jagu on terve ja juhi koht jaos alles
    for (const u of allUnits(g)) { delete u.drivers; if (u.id === 'jagu') u.strength = 9; }
    const old = parseGame(serializeGame(g))!;
    run(old, 30);
    expect(men(get(old, 'jagu'))).toBe(9);
  });
});

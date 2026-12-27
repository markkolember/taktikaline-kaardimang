import { describe, expect, it } from 'vitest';
import {
  heardBy, noteOrder, notePlan, planActs, planAt, replayOrders, sunTimes, viewAll, type PlanStep, type SidePart,
  applyOrder, clampMove, coverReplay, gameAt, frameGap, endGame, serializeGame, parseGame, damageOf, createGame, emptyBrief, fireOutcome, flatTerrain, frameAt, limitPart, newRecorder, parseTom, planOutcome, record, replayView, step, trails, viewFor,
  type GameState, type Recorder, type Replay, type Scenario,
} from '../src/index.js';

// --- Väike lahing: sinisel on marsruut, punane ootab nägemisulatusest väljas ---
const scenario = (ch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 'T', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 30, seed: 3,
  objectives: [{ id: 'o', name: 'O', x: 1500, y: 1500, value: 10 }],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 1500, route: [[1500, 1500]] },
    { id: 'm', side: 'b', type: 'mor', name: 'MP', x: 300, y: 1500, route: [], roe: 'hold' },
    { id: 'r1', side: 'r', type: 'inf', name: 'Punane jagu', x: 1900, y: 1500, route: [], roe: 'hold' },
  ],
  briefs: { b: { ...emptyBrief(), fires: [{ id: 'f', name: 'T1', unit: 'm', to: [2100, 1500], shell: 'he', rounds: 2, trigger: { kind: 'time', at: 5 }, what: '', why: '', end: '' }] } },
  ...ch,
});
function play(g: GameState, sec: number, rec: Recorder) { record(rec, g); for (let i = 0; i < sec * 2; i++) { step(g); record(rec, g); } }
const replay = (g: GameState, rec: Recorder): Replay => JSON.parse(JSON.stringify({ scenario: { ...g.scenario, weather: g.weather, terrain: null }, ai: [], frames: rec.frames, over: g.over }));

describe('järelarutelu salvestis', () => {
  // peidetud plaan: poole enda vaade jääb samaks, aga nägemata vastast ei ole salvestises üldse
  it('peidetud plaaniga salvestis näitab ainult seda, mida pool ise nägi', () => {
    const g = createGame(scenario()), rec = newRecorder();
    play(g, 1200, rec);
    const r = replay(g, rec), c = { ...r, ...coverReplay(r, 'r') };
    expect(r.frames.some((f) => f.sb.includes('r1'))).toBe(true);
    r.frames.forEach((f, i) => {
      const brief = (x: Replay, who: 'b' | 'all') => replayView(x, i, who).units.map((u) => [u.id, u.x, u.y, u.name]);
      expect(brief(c, 'b')).toEqual(brief(r, 'b'));
      expect(c.frames[i].u.some((u) => u[0] === 'r1')).toBe(f.sb.includes('r1'));
    });
    expect(JSON.stringify(c)).not.toContain('Punane jagu');
    expect(c.scenario.units.map((u) => u.id)).toEqual(['b1', 'm']);
    expect(planOutcome(c, 'b')).toEqual(planOutcome(r, 'b'));
  });
  it('kummagi poole vaade on sama, mida pool mängu ajal nägi', () => {
    const g = createGame(scenario()), rec = newRecorder();
    const live: Record<number, { b: string[]; r: string[] }> = {};
    record(rec, g);
    for (let i = 0; i < 2400; i++) {
      step(g);
      if (record(rec, g)) { const ids = (s: 'b' | 'r') => viewFor(g, s).units.map((u) => u.id).sort(); if (!g.over) live[rec.frames.at(-1)!.t] = { b: ids('b'), r: ids('r') }; }
    }
    const r = replay(g, rec);
    expect(Object.keys(live).length).toBeGreaterThan(50);
    for (const [t, v] of Object.entries(live)) {
      const i = frameAt(r, +t);
      expect(replayView(r, i, 'b').units.map((u) => u.id).sort()).toEqual(v.b);
      expect(replayView(r, i, 'r').units.map((u) => u.id).sort()).toEqual(v.r);
    }
    // alguses vastast ei näe ja mõlema poole vaade näitab kõiki
    expect(replayView(r, 0, 'b').units.map((u) => u.id)).not.toContain('r1');
    expect(replayView(r, 0, 'all').units).toHaveLength(3);
    // nähtud vastase nime ja täpset seisu pool ei tea
    const seen = r.frames.findIndex((f) => f.sb.length);
    expect(replayView(r, seen, 'b').units.find((u) => u.id === 'r1')).toMatchObject({ name: '' });
    // teise poole ettekandeid vaade ei näita
    expect(replayView(r, r.frames.length - 1, 'r').events.some((e) => e.to === 'b')).toBe(false);
  });

  it('kahjud ja droonid: loend on täielik ja vastase drooni näeb ainult lähedalt', () => {
    const g = createGame(scenario()), rec = newRecorder();
    record(rec, g);
    const hit = (side: 'b' | 'r', unit: string, src: string) => g.damage.push({ n: g.damage.length + 1, t: g.t, side, unit, name: unit, cause: 'fpv', lost: 1, hp: 90, dug: 0, x: 0, y: 0, src });
    const fly = (id: string, x: number) => g.drones.push({ id, side: 'r', kind: 'isr', from: 'r1', x, y: 1500, to: [100, 100], back: false, until: 9999, drops: 2 });
    hit('b', 'b1', 'r1'); fly('d1', 4000); fly('d2', 700);
    g.t = 20; record(rec, g);
    hit('r', 'r1', 'b1'); g.t = 40; record(rec, g);
    const r = replay(g, rec), v = replayView(r, 1, 'b').drones;
    expect(rec.frames.map((f) => f.d?.length ?? 0)).toEqual([0, 1, 1]);
    expect(damageOf(r, ['b']).map((d) => d.n)).toEqual([1, 2]);
    expect(v.map((d) => d.id)).toEqual(['d2']);
    expect(v[0].to).toBeUndefined();
    expect(replayView(r, 1, 'all').drones).toHaveLength(2);
  });

  it('võrdleb plaani ja tegelikku käiku', () => {
    const g = createGame(scenario()), rec = newRecorder();
    play(g, 30, rec);
    applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [800, 2200] });
    play(g, 600, rec);
    const r = replay(g, rec), [b1, m] = planOutcome(r, 'b');
    expect(b1).toMatchObject({ planned: true, arrived: null, lostAt: null });
    expect(b1.off).toBeGreaterThan(600);
    expect(b1.closest).toBeGreaterThan(500);
    expect(m).toMatchObject({ planned: false, off: 0 });
    expect(fireOutcome(r, 'b')).toMatchObject([{ name: 'T1', plannedAt: 300, ok: true }]);
    expect(Math.abs(fireOutcome(r, 'b')[0].firedAt! - 300)).toBeLessThan(2);
    expect(trails(r, r.frames.length - 1).get('b1')!.length).toBeGreaterThan(20);
    // plaani järgi liikudes jõuab kohale
    const g2 = createGame(scenario()), rec2 = newRecorder();
    play(g2, 900, rec2);
    const ok = planOutcome(replay(g2, rec2), 'b')[0];
    expect(ok.off).toBeLessThan(50); // teeotsing ümardab ruudustikule
    expect(ok.arrived).toBeGreaterThan(600);
  });

  it('jagunenud jagu loetakse üheks üksuseks ja pika mängu kaadrid on hõredamad', () => {
    const g = createGame(scenario()), rec = newRecorder();
    applyOrder(g, 'b', { kind: 'split', unitId: 'b1' });
    play(g, 60, rec);
    expect(planOutcome(replay(g, rec), 'b')[0]).toMatchObject({ men: 8, of: 8, lostAt: null });
    expect([0, 1800, 3600, 86400].map(frameGap)).toEqual([10, 10, 10, 240]);
  });

  it('viimane kaader tehakse mängu lõpus üks kord', () => {
    const g = createGame(scenario({ durationMin: 1 })), rec = newRecorder();
    play(g, 90, rec);
    // planeeritud kestus on läbi, aga mäng kestab, kuni juht selle lõpetab
    expect(g.over).toBeNull();
    endGame(g);
    play(g, 1, rec);
    expect(g.over).not.toBeNull();
    expect(rec.done).toBe(true);
    expect(rec.frames.filter((f) => f.e.some((e) => e.code === 'over'))).toHaveLength(1);
  });
});

describe('TOM-i seaded', () => {
  it('vaikimisi 15 ja 30 minutit, vigased väärtused parandatakse', () => {
    expect(parseTom(undefined)).toEqual({ on: false, thinkMin: 15, planMin: 30, moveM: 300, weather: 'plan', clock: 'plan' });
    expect(parseTom({ on: true, thinkMin: 0, planMin: 1e9, moveM: 'x', weather: 'torm', clock: 5 } as any)).toEqual({ on: true, thinkMin: 1, planMin: 600, moveM: 300, weather: 'plan', clock: 'plan' });
  });
  it('üksust ei saa algkohast lubatust kaugemale panna', () => {
    expect(clampMove([0, 0], [600, 800], 500)).toEqual([300, 400]);
    const sc = scenario(), part = { units: [{ ...sc.units[0], x: 1500 }, { ...sc.units[1], x: 350 }], graphics: [], brief: emptyBrief() };
    expect(limitPart(sc, 'b', part, 300).units.map((u) => u.x)).toEqual([800, 350]);
  });
});

describe('nähtavus ja kuulmine', () => {
  const far = (vision: Scenario['vision']) => scenario({ vision, objectives: [], units: [
    { id: 'b1', side: 'b', type: 'inf', name: 'B', x: 500, y: 1500, route: [], roe: 'hold' },
    { id: 'r1', side: 'r', type: 'tank', name: 'R', x: 1250, y: 1500, route: [], roe: 'hold' },
  ] });
  it('silmist kadunud vastane kaob kaardilt või jääb viimati nähtud kohta admini valiku järgi', () => {
    for (const vision of ['live', 'memory', 'all'] as const) {
      const g = createGame(far(vision)), r1 = g.units[1];
      r1.x = 700; step(g);
      expect(viewFor(g, 'b').units.map((u) => u.id)).toContain('r1');
      r1.x = 4500; step(g);
      const v = viewFor(g, 'b');
      expect(v.units.some((u) => u.id === 'r1')).toBe(vision === 'all');
      expect(v.contacts).toHaveLength(vision === 'memory' ? 1 : 0);
      expect(g.units).toHaveLength(2); // vastane tegutseb edasi
      expect(viewAll(g).units).toHaveLength(2);
    }
  });
  it('mootorit kuuleb ainult ligikaudu ja ainult siis, kui masin sõidab', () => {
    const g = createGame(far('live')), r1 = g.units[1];
    g.weather = { ...g.weather, wind: 0, visibility: 100 };
    expect(heardBy(g, 'b')).toEqual([]);
    r1.path = [[1300, 1500]];
    expect(viewFor(g, 'b')).toMatchObject({ sounds: [{ kind: 'tracks', x: 1300, y: 1500 }] });
    expect(JSON.stringify(viewFor(g, 'b').sounds)).not.toMatch(/r1/);
    r1.x = 2500;
    expect(heardBy(g, 'b')).toEqual([]);
    r1.firing = true;
    expect(heardBy(g, 'b')).toMatchObject([{ kind: 'fire' }]);
  });
});

describe('oma tegevuse analüüs', () => {
  it('käsud jäävad salvestisse ja pool näeb ainult enda omi, lahingu saab enne aega lõpetada', () => {
    const g = createGame(scenario({ vision: 'live' })), rec = newRecorder();
    record(rec, g);
    noteOrder(rec, g, 'ann', { kind: 'move', unitId: 'b1', to: [900, 900] });
    noteOrder(rec, g, 'rob', { kind: 'stop', unitId: 'r1' });
    for (let i = 0; i < 60; i++) { step(g); record(rec, g); }
    endGame(g); record(rec, g);
    const r = replay(g, rec);
    expect(replayOrders(r, 'b')).toMatchObject([{ t: 0, by: 'ann', name: '1. jagu', o: { kind: 'move', to: [900, 900] } }]);
    expect(replayOrders(r, 'all')).toHaveLength(2);
    expect(r.over).toMatchObject({ reason: 'ended' });
    expect(r.frames.at(-1)!.t).toBe(30);
    expect(r.frames[0].v).toBe('live');
  });
  it('planeerimise sammud ütlevad, mis muutus, ja lühikese aja muudatused on üks samm', () => {
    const sc = scenario(), log: PlanStep[] = [], b1 = sc.units[0], at = (t: number) => ({ t, phase: 'plan' as const, side: 'b' as const, by: 'ann' });
    const part = (x: number, order: string): SidePart => ({ units: [{ ...b1, x }], graphics: [], brief: { ...emptyBrief(), text: { order } } });
    notePlan(log, sc, { ...at(0), by: '' }, [{ k: 'start' }]);
    const p1 = part(600, 'A'), p2 = part(700, 'A B'), p3 = part(700, 'A B C');
    notePlan(log, sc, at(5), planActs(sc, 'b', undefined, p1), p1);
    notePlan(log, sc, at(9), planActs(sc, 'b', p1, p2), p2);
    notePlan(log, sc, at(90), planActs(sc, 'b', p2, p3), p3);
    notePlan(log, sc, at(95), planActs(sc, 'b', p3, p3), p3);
    expect(log.map((x) => x.t)).toEqual([0, 5, 90]);
    expect(log[1].acts).toEqual([{ k: 'move', name: '1. jagu', m: 200 }, { k: 'text', f: 'order', text: 'A B' }]);
    expect(planAt(log, 0).find((u) => u[0] === 'b1')![1]).toBe(500);
    expect(planAt(log, 2).find((u) => u[0] === 'b1')![1]).toBe(700);
  });
  it('päikese ajad Kesk-Eestis on almanahhiga paari minuti täpsusega samad', () => {
    const s = (month: number) => sunTimes({ month, bbox: [25.5, 58.3, 25.7, 58.4] });
    // 15. jaanuar umbes 8.50 ja 16.00; 15. juuni umbes 4.10 ja 22.30
    expect(Math.abs(s(1).rise! - 530)).toBeLessThan(12); expect(Math.abs(s(1).set! - 960)).toBeLessThan(12);
    expect(Math.abs(s(6).rise! - 247)).toBeLessThan(12); expect(Math.abs(s(6).set! - 1348)).toBeLessThan(12);
    expect(s(12).dawn!).toBeLessThan(s(12).rise!);
  });

  it('salvestise hetkest saab uuesti mängida: kohad, tugevus ja punktid on samad ning läbitud marsruuti ei korrata', () => {
    const g = createGame(scenario()), rec = newRecorder();
    play(g, 600, rec);
    const r = { ...replay(g, rec), scenario: g.scenario }, f = r.frames[frameAt(r, 400)], again = gameAt(r, 400, ['r']);
    expect(again.t).toBe(f.t);
    expect(again.ai).toEqual(['r']);
    expect(again.units.map((u) => [u.id, u.x, u.y, u.hp, u.ammo])).toEqual(f.u.map((u) => [u[0], u[1], u[2], u[3], u[5]]));
    expect(again.units.find((u) => u.id === 'b1')!.route).toEqual([[1500, 1500]]);
    expect([again.score.b, again.score.r]).toEqual(f.p);
    // jaguneb, mängib edasi ja elab üle salvestamise
    const copy = parseGame(JSON.parse(JSON.stringify(serializeGame(again))));
    for (let i = 0; i < 200; i++) step(copy);
    expect(copy.t).toBeGreaterThan(f.t);
    // kohale jõudnud üksus uuesti teele ei lähe
    const late: Replay = { ...r, frames: [...r.frames, { ...r.frames.at(-1)!, t: 700, u: f.u.map((u) => (u[0] === 'b1' ? [u[0], 1490, 1500, 60, 0, 40, 0, 0] : u)) as typeof f.u }] };
    const b1 = gameAt(late, 700, []).units.find((u) => u.id === 'b1')!;
    expect([b1.route, b1.hp, b1.ammo]).toEqual([[], 60, 40]);
    // hävinud üksus on kaotuste seas
    const lost = gameAt({ ...late, frames: late.frames.map((x) => (x.t === 700 ? { ...x, u: x.u.filter((u) => u[0] !== 'r1') } : x)) }, 700, []);
    expect([lost.units.some((u) => u.id === 'r1'), lost.dead.map((d) => d.id)]).toEqual([false, ['r1']]);
  });
});

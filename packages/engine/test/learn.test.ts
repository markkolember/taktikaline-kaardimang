import { describe, expect, it } from 'vitest';
import {
  applyOrder, courseValues, createGame, flatTerrain, learnedCommand, lessonFrom, newRecorder, noteOrder, parseLesson, parseScenario, record, ruleCommand, scenarioForSide, serializeScenario, sheetCommand, step, withAiMode,
  type CourseId, type Lesson, type LessonSide, type Pt, type Replay, type Scenario, type UnitPlan,
} from '../src/index.js';

// --- Olukord: sinine läänest, punane idast, eesmärk keskel ---
const unit = (id: string, side: 'b' | 'r', x: number, y: number): UnitPlan => ({ id, side, type: 'inf', name: id, x, y, route: [] });
const scenario = (ch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 's', bbox: [24, 59, 24.09, 59.045], width: 5000, height: 5000, terrain: flatTerrain(5000, 5000, 25), durationMin: 60, seed: 1, aiLevel: 'hard',
  objectives: [{ id: 'o', name: 'O', x: 3000, y: 2500, value: 10 }],
  units: [unit('b1', 'b', 800, 2400), unit('b2', 'b', 800, 2600), unit('r1', 'r', 3100, 2500), unit('r2', 'r', 3100, 2650)],
  ...ch,
});
/** Mängib lahingu: sinine saab antud teekonna, punast juhib arvuti. */
function play(route: Pt[], min = 60, sc = scenario()): Replay {
  const g = createGame(sc, ['r']), rec = newRecorder();
  g.command = { r: ruleCommand(sc, 'r') };
  for (const id of ['b1', 'b2']) route.forEach((to, i) => { const o = { kind: 'move' as const, unitId: id, to: [to[0], to[1] + (id === 'b2' ? 150 : 0)] as Pt, append: i > 0 }; noteOrder(rec, g, 'mängija', o); applyOrder(g, 'b', o); });
  record(rec, g);
  for (let i = 0; i < min * 60 && !g.over; i++) { step(g, 1); record(rec, g); }
  return { scenario: g.scenario, ai: ['r'], command: g.command, frames: rec.frames, over: g.over };
}

describe('õppetund lõpetatud mängust', () => {
  it('tunneb ära mängija otserünnaku ja haarangu ning arvuti enda variandi', () => {
    const of = (route: Pt[]) => lessonFrom(play(route), ['b'])!;
    // itta liikudes on parem käsi lõunas (suurem y)
    const direct = of([[3000, 2400]]), right = of([[2600, 3500], [3000, 2600]]), left = of([[2600, 1400], [3000, 2400]]);
    const blue = (l: Lesson) => l.sides.find((s) => s.side === 'b')!;
    expect(blue(direct)).toMatchObject({ who: 'player', posture: 'take', course: 'attack' });
    expect(blue(right).course).toBe('flank_right');
    expect(blue(left).course).toBe('flank_left');
    expect(direct.sides.find((s) => s.side === 'r')).toMatchObject({ who: 'ai', posture: 'hold' });
    // poolte tulemused on vastandlikud
    expect(direct.sides[0].result).toBeCloseTo(-direct.sides[1].result, 1);
    expect(JSON.stringify(direct)).not.toMatch(/mängija|b1|3000/);
    expect(parseLesson(JSON.parse(JSON.stringify(direct)))).toEqual(direct);
  }, 60_000);

  it('lühikesest, inimeseta ja kontaktita mängust ei õpita', () => {
    const r = play([[3000, 2400]], 20);
    expect(lessonFrom(r, [])).toBeNull();
    expect(lessonFrom({ ...r, frames: r.frames.filter((f) => f.t < 120) }, ['b'])).toBeNull();
    const calm = { ...r.frames[0], t: 1200 };
    expect(lessonFrom({ ...r, frames: [r.frames[0], calm] }, ['b'])).toBeNull();
  }, 60_000);

  it('vigane õppetund lükatakse tagasi', () => {
    expect(parseLesson({ minutes: 10, level: 'hard', sides: [{ side: 'b', who: 'player', posture: 'take', course: 'nuke', ratio: 1, result: 0 }] })).toBeNull();
    expect(parseLesson({ minutes: 10, level: 'hard', sides: [] })).toBeNull();
    expect(parseLesson(null)).toBeNull();
  });
});

// --- Kasutamine: punane peab eesmärgi võtma ---
const attack = (ch: Partial<Scenario> = {}) => scenario({ units: [unit('r1', 'r', 4800, 2500), unit('r2', 'r', 4800, 2600), unit('b1', 'b', 2900, 2500)], ...ch });
const side = (s: 'b' | 'r', who: 'ai' | 'player', posture: 'take' | 'hold', course: CourseId, result: number, ratio = 1): LessonSide => ({ side: s, who, posture, course, result, ratio });
const games = (n: number, course: CourseId, result: number, foe: CourseId = 'defend'): Lesson[] => Array.from({ length: n }, () => ({ minutes: 60, level: 'hard', sides: [side('r', 'ai', 'take', course, result), side('b', 'player', 'hold', foe, -result)] }));

describe('õpitu arvutivastase valikus', () => {
  const sc = attack(), rule = ruleCommand(sc, 'r');
  it('valib variandi, mis on varem õnnestunud, ja jätab halvasti läinud variandi kõrvale', () => {
    expect(rule.coa).toBe('attack');
    const c = learnedCommand(sc, 'r', rule, [...games(4, 'flank_left', 0.6), ...games(4, 'attack', -0.5)]);
    expect(c).toMatchObject({ coa: 'flank_left', by: 'learned', level: 'hard' });
    // proovimata variant on parem kui korduv kaotus
    expect(learnedCommand(sc, 'r', rule, games(5, 'attack', -0.6)).coa).not.toBe('attack');
    expect(learnedCommand(sc, 'r', rule, games(5, 'attack', 0.6))).toMatchObject({ coa: 'attack', by: 'rules' });
  });
  it('õpib mängija edust: mängija võidukas haarang on arvutile eeskujuks', () => {
    const l: Lesson[] = Array.from({ length: 4 }, () => ({ minutes: 60, level: 'normal', sides: [side('b', 'player', 'take', 'flank_right', 0.8), side('r', 'ai', 'hold', 'defend', -0.8)] }));
    expect(learnedCommand(sc, 'r', rule, l).coa).toBe('flank_right');
  });
  it('arvestab, mida mängijad tavaliselt vastu panevad', () => {
    const l = [...games(6, 'flank_left', 0.7, 'defend'), ...games(6, 'flank_left', -0.7, 'delay'), ...games(6, 'flank_right', -0.7, 'defend'), ...games(6, 'flank_right', 0.7, 'delay')];
    expect(learnedCommand(sc, 'r', rule, [...games(20, 'attack', -0.5, 'delay'), ...l]).coa).toBe('flank_right');
    expect(learnedCommand(sc, 'r', rule, [...games(20, 'attack', -0.5, 'defend'), ...l]).coa).toBe('flank_left');
  });
  it('suure ülekaaluga võit loeb vähem kui võit võrdse jõuga', () => {
    const v = (ratio: number) => courseValues([{ minutes: 60, level: 'hard', sides: [side('r', 'ai', 'take', 'attack', 0.6, ratio)] }], 'take').values[0].value;
    expect(v(4)).toBeLessThan(v(1));
  });
  it('kerge tase, sinine pool, vähesed mängud ja teistsugune olukord jätavad reeglite valiku alles', () => {
    const good = games(6, 'flank_left', 0.9), easy = attack({ aiLevel: 'easy' });
    expect(learnedCommand(easy, 'r', ruleCommand(easy, 'r'), good)).toEqual(ruleCommand(easy, 'r'));
    expect(learnedCommand(sc, 'b', ruleCommand(sc, 'b'), good)).toEqual(ruleCommand(sc, 'b'));
    expect(learnedCommand(sc, 'r', rule, good.slice(0, 2))).toEqual(rule);
    const held = scenario();
    expect(learnedCommand(held, 'r', ruleCommand(held, 'r'), good)).toMatchObject({ coa: ruleCommand(held, 'r').coa, by: 'rules' });
  });
  it('otsus ei sõltu käimasoleva mängu vastasest', () => {
    const l = games(4, 'flank_left', 0.6), other = attack({ units: [unit('r1', 'r', 4800, 2500), unit('r2', 'r', 4800, 2600), unit('b9', 'b', 200, 4000), unit('b8', 'b', 3900, 3600)] });
    expect(learnedCommand(other, 'r', ruleCommand(other, 'r'), l)).toEqual(learnedCommand(sc, 'r', rule, l));
  });
});

// Markko 2027-01-01: punast juhivad AI, tüüpskeemid või mõlemad koos
describe('mille järgi arvuti tegutseb', () => {
  const sheet = (ch: Partial<Scenario> = {}) => attack({ aiMode: 'sheet', doctrine: { r: 'motor', b: 'motor' }, ...ch });
  it('ainult AI jätab tüüptaktika kõrvale ainult arvuti poolel, mõlemad koos jätab selle alles', () => {
    expect(withAiMode(sheet({ aiMode: 'ai' }), ['r']).doctrine).toEqual({ b: 'motor' });
    expect(withAiMode(sheet({ aiMode: 'both' }), ['r']).doctrine).toEqual({ b: 'motor', r: 'motor' });
    expect(parseScenario(JSON.parse(JSON.stringify(serializeScenario(sheet())))).aiMode).toBe('sheet');
    expect(scenarioForSide(sheet(), 'b').aiMode).toBeUndefined();
  });
  it('ainult tüüptaktika: ründab, hoiab võetud eesmärki või jääb skeemi järgi kohale', () => {
    expect(sheetCommand(sheet(), 'r')).toMatchObject({ coa: 'attack', by: 'rules' });
    expect(sheetCommand(scenario(), 'r')).toMatchObject({ coa: 'defend' });
    const mark = (color: 'b' | 'r', est?: 'b') => sheet({ graphics: [{ id: 'g', gtype: 't_ambush', color, label: '', pts: [[4700, 2500], [4600, 2500]], ...(est ? { est } : {}) }] });
    expect(sheetCommand(mark('r'), 'r')).toMatchObject({ coa: 'defend', stay: true });
    // teise poole skeem või oletus vastase kohta punast ei juhi
    expect(sheetCommand(mark('b'), 'r').stay).toBeUndefined();
    expect(sheetCommand(mark('r', 'b'), 'r').stay).toBeUndefined();
    const moved = (sc: Scenario) => { const g = createGame(sc, ['r']); g.command = { r: sheetCommand(sc, 'r') }; for (let i = 0; i < 900; i++) step(g, 1); return Math.max(...g.units.filter((u) => u.side === 'r').map((u) => Math.hypot(u.x - u.home[0], u.y - u.home[1]))); };
    expect(moved(mark('r'))).toBeLessThan(50);
    expect(moved(sheet())).toBeGreaterThan(300);
  }, 30_000);

  it('viivituse skeem: üksus hoiab joont ja läheb järgmisele alles vastase survel, masin koos jaoga', () => {
    const back: Pt = [4600, 2500], delay = (blue: number, ch: Partial<Scenario> = {}) => sheet({
      units: [{ ...unit('r1', 'r', 3800, 2500), org: 'r.1.1.1', route: [back] }, { ...unit('rv', 'r', 3850, 2520), type: 'mtlb', org: 'r.1.1.1', route: [[4650, 2520]] }, { ...unit('b1', 'b', blue, 2500), roe: 'hold' }, unit('b2', 'b', 200, 4800)],
      graphics: [{ id: 'g', gtype: 't_delay', color: 'r', label: '', pts: [[3800, 2500], [4500, 2500]] }], ...ch });
    const run = (sc: Scenario, sec: number, coa?: CourseId) => { const g = createGame(sc, ['r']); g.command = { r: coa ? { coa, why: '', by: 'rules', level: 'hard' } : sheetCommand(sc, 'r') }; for (let i = 0; i < sec; i++) step(g, 1); return g; };
    const at = (g: ReturnType<typeof run>, id: string) => g.units.find((u) => u.id === id)!;
    expect(sheetCommand(delay(300), 'r')).toMatchObject({ coa: 'delay', stay: true });
    const calm = run(delay(300), 900);
    for (const id of ['r1', 'rv']) expect(Math.hypot(at(calm, id).x - at(calm, id).home[0], at(calm, id).y - at(calm, id).home[1]), id).toBeLessThan(50);
    const push = run(delay(3600), 900);
    for (const id of ['r1', 'rv']) if (at(push, id)) expect(at(push, id).x, id).toBeGreaterThan(4400);
    expect(at(push, 'rv') ?? at(push, 'r1')).toBeDefined();
    // edasi viivat marsruuti ootele ei panda ja mängija poolel jääb kõik endiseks
    const g0 = createGame(delay(300, { units: [{ ...unit('r1', 'r', 3800, 2500), route: [[3000, 2500]] }, unit('b1', 'b', 300, 2500)] }), ['r']);
    expect(g0.units[0].route).toHaveLength(1);
    expect(createGame(delay(300), []).units[0].route).toHaveLength(1);
    // kui AI valib rünnaku, siis skeemi tagasitee ei kehti
    expect(at(run(delay(300), 600, 'attack'), 'r1').x).toBeLessThan(3800);
  }, 30_000);
});

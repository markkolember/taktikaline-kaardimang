/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi, võrku ega ekraani).
 * Õppimine lõpetatud mängudest. Iga mängu kohta jääb alles üks õppetund: kas pool ründas või hoidis eesmärki, mis variandi ta
 * valis, kui tugev ta vastasega võrreldes oli ja kuidas läks. Nimesid, kohti ega plaane õppetunnis ei ole.
 * Järgmises mängus võrdleb arvuti nende järgi oma variante (learnedCommand). Käimasolevast mängust ta siin midagi ei kasuta ja admini
 * taktikalehti (enemy.ts, tactics.ts) õpitu ei muuda. Õppetunde hoiab server (apps/server/src/lessons.ts).
 */
import { AI_LEVELS, COURSES, otherSide, type AiLevel, type Command, type CourseId, type Objective, type Scenario, type Side } from './types.js';
import { UNITS } from './units.js';
import { COURSE_TEXT, HOLDING_M, flankPoint, situation } from './commander.js';
import { isAuto, type Replay, type UnitMeta } from './replay.js';
import { rootOf } from './teams.js';

// --- Õppetunni kuju ja kontroll ---

/** Lähteolukord: kas pool peab eesmärgi võtma või on see juba tema käes. */
export type Posture = 'take' | 'hold';
export interface LessonSide {
  side: Side;
  who: 'player' | 'ai';
  posture: Posture;
  course: CourseId;
  /** Oma jõu suhe vastase jõusse alguses. */
  ratio: number;
  /** Tulemus −1 (kaotus) kuni 1 (võit): punktid ja kaotused pooleks. */
  result: number;
}
export interface Lesson { minutes: number; level: AiLevel; sides: LessonSide[] }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round = (v: number) => Math.round(v * 100) / 100;

/** Õppetund failist või andmebaasist; vigane annab null. Tundmatud väljad jäävad välja. */
export function parseLesson(raw: unknown): Lesson | null {
  const r = raw as any, fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!r || !fin(r.minutes) || !AI_LEVELS.includes(r.level) || !Array.isArray(r.sides) || !r.sides.length || r.sides.length > 2) return null;
  const sides: LessonSide[] = [];
  for (const s of r.sides) {
    if (!s || !['b', 'r'].includes(s.side) || !['player', 'ai'].includes(s.who) || !['take', 'hold'].includes(s.posture) || !COURSES.includes(s.course) || !fin(s.ratio) || !fin(s.result)) return null;
    sides.push({ side: s.side, who: s.who, posture: s.posture, course: s.course, ratio: clamp(s.ratio, 0.05, 20), result: clamp(s.result, -1, 1) });
  }
  return sides.length === 2 && sides[0].side === sides[1].side ? null : { minutes: clamp(Math.round(r.minutes), 0, 1e5), level: r.level, sides };
}

// --- Mängust õppetund ---

/** Lühemast mängust ei õpita: see on enamasti proov. */
export const LEARN_MINUTES = 5;
/** Nii palju peab üksus kohalt liikuma, et see oleks otsus, mitte kohendamine. */
const MOVED_M = 300;

interface Track { side: Side; power: number; auto: number; n: number; ground: boolean; pts: [number, number][] }
const powerOf = (m: UnitMeta) => UNITS[m.type].firepower * (UNITS[m.type].dismounted ? m.strength : UNITS[m.type].armored ? 12 : 4);
const gap = (p: [number, number], o: { x: number; y: number }) => Math.hypot(p[0] - o.x, p[1] - o.y);
const middle = (list: Track[]) => ({ x: list.reduce((n, t) => n + t.pts[0][0], 0) / list.length, y: list.reduce((n, t) => n + t.pts[0][1], 0) / list.length });

/** Üksuste teekonnad; jagunenud jao osad loetakse oma jao juurde. */
function tracks(r: Replay): Track[] {
  const meta = new Map<string, UnitMeta>(), out = new Map<string, Track>();
  for (const f of r.frames) {
    for (const m of f.m ?? []) meta.set(m.id, m);
    for (const [id, x, y, , , , , flags] of f.u) {
      const m = meta.get(id);
      if (!m) continue;
      const key = rootOf({ id, part: m.part });
      let t = out.get(key);
      if (!t) out.set(key, (t = { side: m.side, power: powerOf(m), auto: 0, n: 0, ground: ['inf', 'afv', 'truck'].includes(UNITS[m.type].role), pts: [] }));
      t.n++; if (isAuto(flags)) t.auto++;
      t.pts.push([x, y]);
    }
  }
  return [...out.values()];
}

const share = (list: Track[], f: (t: Track) => boolean) => { const all = list.reduce((n, t) => n + t.power, 0); return all ? list.reduce((n, t) => n + (f(t) ? t.power : 0), 0) / all : 0; };

/** Mis varianti pool tegelikult mängis, tema üksuste teekondade järgi. */
function playedCourse(sc: Scenario, own: Track[], foe: { x: number; y: number } | null, goal: Objective, posture: Posture): CourseId {
  if (posture === 'hold') {
    const left = (t: Track) => gap(t.pts.at(-1)!, { x: t.pts[0][0], y: t.pts[0][1] }) > MOVED_M && gap(t.pts.at(-1)!, goal) > HOLDING_M;
    if (share(own, left) <= 0.5) return 'defend';
    return foe && share(own, (t) => left(t) && gap(t.pts.at(-1)!, foe) < gap(t.pts[0], foe)) > 0.25 ? 'attack' : 'delay';
  }
  // eesmärk, millele pool kõige lähemale läks
  const near = (t: Track, o: Objective) => t.pts.reduce((m, p) => Math.min(m, gap(p, o)), Infinity);
  const sum = (o: Objective) => own.reduce((n, t) => n + near(t, o) * t.power, 0);
  const to = sc.objectives.slice().sort((a, b) => sum(a) - sum(b))[0];
  const went = own.filter((t) => near(t, to) < gap(t.pts[0], to) / 2);
  if (share(own, (t) => went.includes(t)) < 1 / 3) return share(own, (t) => gap(t.pts.at(-1)!, to) > gap(t.pts[0], to) + MOVED_M) > 0.5 ? 'delay' : 'defend';
  /** Kummale poole otseteest üksus kõige rohkem kaldus: 1 paremale, −1 vasakule, 0 läks otse. */
  const wing = (t: Track) => {
    const [x, y] = t.pts[0], d = gap(t.pts[0], to), w = Math.min(800, d / 2);
    const lat = t.pts.map((p) => ((p[1] - y) * (to.x - x) - (p[0] - x) * (to.y - y)) / (d || 1)).reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    return Math.abs(lat) < w / 2 ? 0 : Math.sign(lat);
  };
  const right = share(went, (t) => wing(t) > 0), left = share(went, (t) => wing(t) < 0);
  // osa jõust jääb haarangu ajal sageli otse vastase ette
  return Math.max(left, right) < 0.4 ? 'attack' : left > right ? 'flank_left' : 'flank_right';
}

/**
 * Õppetund mängu salvestisest. `players` on pooled, kus mängis inimene. Null, kui mängust ei ole midagi õppida: see oli lühike,
 * inimest ei olnud, eesmärke ei olnud või pooled ei kohtunud.
 */
export function lessonFrom(r: Replay, players: Side[]): Lesson | null {
  const first = r.frames[0], last = r.frames.at(-1), sc = r.scenario;
  if (!first || !last || !sc.objectives.length || !players.length || last.t - first.t < LEARN_MINUTES * 60) return null;
  const all = tracks(r), meta = new Map(r.frames.flatMap((f) => (f.m ?? []).map((m) => [m.id, m] as const)));
  const force = (f: typeof first, s: Side) => f.u.reduce((n, u) => { const m = meta.get(u[0]); return m?.side === s ? n + (powerOf(m) * u[3]) / 100 : n; }, 0);
  const was = { b: force(first, 'b'), r: force(first, 'r') }, lost = { b: 1 - force(last, 'b') / (was.b || 1), r: 1 - force(last, 'r') / (was.r || 1) };
  const pts = { b: last.p[0] - first.p[0], r: last.p[1] - first.p[1] };
  if (!was.b || !was.r || (lost.b <= 0 && lost.r <= 0 && !pts.b && !pts.r)) return null;
  const sides: LessonSide[] = [];
  for (const side of ['b', 'r'] as Side[]) {
    const ai = r.ai.includes(side), foe = otherSide(side), ground = all.filter((t) => t.side === side && t.ground);
    // mängija taktika näitavad üksused, mida ta ise juhtis
    const own = ai ? ground : ground.filter((t) => t.auto < t.n / 2), foes = all.filter((t) => t.side === foe);
    if (!own.length || (!ai && !players.includes(side))) continue;
    const from = middle(own), goal = sc.objectives.slice().sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
    const posture: Posture = Math.hypot(goal.x - from.x, goal.y - from.y) <= HOLDING_M ? 'hold' : 'take';
    const course = ai ? r.command?.[side]?.coa : playedCourse(sc, own, foes.length ? middle(foes) : null, goal, posture);
    // admini taktikalehe järgi liikunud arvutil varianti ei ole
    if (!course) continue;
    const score = (pts[side] - pts[foe]) / (Math.abs(pts.b) + Math.abs(pts.r) || 1);
    sides.push({ side, who: ai ? 'ai' : 'player', posture, course, ratio: round(clamp(was[side] / was[foe], 0.05, 20)), result: round(clamp(score / 2 + (lost[foe] - lost[side]) / 2, -1, 1)) });
  }
  return sides.some((s) => s.who === 'player') ? { minutes: Math.round((last.t - first.t) / 60), level: sc.aiLevel ?? 'normal', sides } : null;
}

// --- Õpitu kasutamine ---

/** Pooled, mille arvutiülem õpitut kasutab. Sinise taktika jäeti esialgu välja (Markko, 2027-01-01); õppetunnid kogunevad mõlemalt poolelt. */
export const LEARNED_SIDES: Side[] = ['r'];
/** Nii mitu sarnast mängu peab enne olema. */
export const LEARN_MIN = 3;
/** Vanem mäng loeb vähem, mängija näide loeb arvuti enda kogemusest vähem ja üksik mäng ei otsusta üksi. */
const AGE = 0.98, EXAMPLE = 0.7, DOUBT = 2;
/** Nii palju peab õpitu reeglite valikust parem olema. Keskmisel tasemel rohkem, et va oleks vähem etteaimatav. */
const MARGIN: Record<AiLevel, number> = { easy: Infinity, normal: 0.25, hard: 0.1 };
const OPTIONS: Record<Posture, CourseId[]> = { take: ['attack', 'flank_left', 'flank_right'], hold: ['defend', 'delay'] };

/** Tulemus ilma jõudude vahest tuleva osata: kolmekordse ülekaaluga võit ei näita veel head taktikat. */
const merit = (s: LessonSide) => s.result - clamp(0.3 * Math.log2(s.ratio), -0.6, 0.6);

export interface CourseValue { course: CourseId; games: number; value: number }
/** Kui hästi on iga variant antud olukorras läinud ja mida mängijad on sellisele olukorrale vastu pannud. `lessons`: uuem ees. */
export function courseValues(lessons: Lesson[], posture: Posture): { games: number; values: CourseValue[]; players: { course: CourseId; share: number }[] } {
  const seen: { course: CourseId; foe?: CourseId; r: number; w: number }[] = [], foes = new Map<CourseId, number>();
  let games = 0;
  lessons.forEach((l, i) => {
    const age = AGE ** i;
    let used = false;
    for (const s of l.sides) {
      if (s.posture !== posture) continue;
      const foe = l.sides.find((x) => x.side !== s.side);
      if (foe?.who === 'player') foes.set(foe.course, (foes.get(foe.course) ?? 0) + age);
      if (!OPTIONS[posture].includes(s.course)) continue;
      used = true;
      seen.push({ course: s.course, foe: foe?.course, r: merit(s), w: age * (s.who === 'ai' ? 1 : EXAMPLE) });
    }
    if (used) games++;
  });
  const total = [...foes.values()].reduce((n, v) => n + v, 0), players = [...foes].map(([course, w]) => ({ course, share: w / total })).sort((a, b) => b.share - a.share);
  const mean = (list: typeof seen, prior: number) => (list.reduce((n, x) => n + x.r * x.w, 0) + prior * DOUBT) / (list.reduce((n, x) => n + x.w, 0) + DOUBT);
  const values = OPTIONS[posture].map((course) => {
    const own = seen.filter((x) => x.course === course), base = mean(own, 0);
    // sama variant võib ühe vastutegevuse vastu toimida ja teise vastu mitte
    return { course, games: own.length, value: players.length ? players.reduce((n, p) => n + p.share * mean(own.filter((x) => x.foe === p.course), base), 0) : base };
  });
  return { games, values, players };
}

/**
 * Reeglite valik, mida õpitu võib muuta. Arvuti teab siin ainult oma lähteolukorda ja varasemaid lõpetatud mänge.
 * Kerge tase õpitut ei kasuta. Proovimata variandi väärtus on 0, nii et halvasti läinud variandi asemel proovitakse uut.
 */
export function learnedCommand(sc: Scenario, side: Side, rule: Command, lessons: Lesson[]): Command {
  const s = situation(sc, side), goal = s.goal;
  if (!LEARNED_SIDES.includes(side) || rule.level === 'easy' || !goal) return rule;
  const posture: Posture = s.holding ? 'hold' : 'take', { games, values, players } = courseValues(lessons, posture);
  if (games < LEARN_MIN) return rule;
  const can = values.filter((v) => !v.course.startsWith('flank') || flankPoint(sc, s.from, goal, v.course === 'flank_left' ? -1 : 1));
  const best = can.slice().sort((a, b) => b.value - a.value)[0], now = can.find((v) => v.course === rule.coa)?.value ?? 0;
  if (best.course === rule.coa || best.value < now + MARGIN[rule.level]) return { ...rule, why: `${rule.why} Õpitu (sarnaseid mänge ${games}) valikut ei muutnud.` };
  const why = best.games ? 'on sellises olukorras andnud parema tulemuse' : 'on veel proovimata ja teised variandid on läinud halvasti';
  return { ...rule, coa: best.course, by: 'learned', why: `Õpitud varasematest mängudest (sarnaseid ${games}): ${COURSE_TEXT[best.course].name} ${why}.${players[0] ? ` Mängijad on siin kõige sagedamini valinud: ${COURSE_TEXT[players[0].course].name}.` : ''}` };
}

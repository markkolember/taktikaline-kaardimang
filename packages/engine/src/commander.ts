import type { AiLevel, Command, CourseId, GameState, Objective, Pt, Scenario, Side, Unit, UnitPlan } from './types.js';
import { UNITS } from './units.js';
import { CONCEAL, terrainAt } from './terrain.js';
import { lineOfSight } from './sight.js';

/**
 * Arvuti juhitava poole ülem: valib enne lahingut tegevusvariandi. Valiku teevad reeglid siin või serveris
 * kohalik keelemudel (apps/server/src/ollama.ts). Üksusi juhivad mõlemal juhul reeglid (ai.ts).
 * Kõik arvutused kasutavad ainult seda, mida see pool teab: maastik, eesmärgid ja oma üksused.
 */

// --- Variandid: eestikeelne nimi ja kirjeldus järelarutelu ning mudeli jaoks ---

export const COURSE_TEXT: Record<CourseId, { name: string; text: string }> = {
  attack: { name: 'rünnak otse', text: 'Põhijõud liiguvad kõige lühemat teed eesmärgile.' },
  flank_left: { name: 'haarang vasakult', text: 'Põhijõud lähevad eesmärgile vasakult tiivalt.' },
  flank_right: { name: 'haarang paremalt', text: 'Põhijõud lähevad eesmärgile paremalt tiivalt.' },
  delay: { name: 'viivitus', text: 'Tulistatakse kaugelt ja tõmbutakse tagasi, kui vastane tuleb lähedale.' },
  defend: { name: 'kaitse', text: 'Hoitakse lähimat eesmärki, kaevutakse ja vastasele vastu ei minda.' },
};

/** Kui lähedalt eesmärki alustavad üksused loetakse selle kaitsjaks. */
export const HOLDING_M = 500;
/** Tiivalt mineku laius ja lühim maa, millelt veel tiivale minnakse. */
const FLANK_M = 800, FLANK_MIN = 900;

const mean = (list: { x: number; y: number }[]) => ({ x: list.reduce((n, p) => n + p.x, 0) / list.length, y: list.reduce((n, p) => n + p.y, 0) / list.length });
const near = <T extends { x: number; y: number }>(p: { x: number; y: number }, list: T[]) =>
  list.reduce<T | undefined>((b, o) => (!b || Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? o : b), undefined);
const groundOf = <T extends UnitPlan>(list: T[], side: Side) => list.filter((u) => u.side === side && ['inf', 'afv', 'truck'].includes(UNITS[u.type].role));

/** Eesmärk, mida pool kaitseb või millele viivitab: lähim oma üksuste algkohale. */
export function holdPoint(sc: Scenario, side: Side): Objective | undefined {
  const own = sc.units.filter((u) => u.side === side);
  return own.length ? near(mean(own), sc.objectives) : undefined;
}

/** Tiivalt mineku vahepunkt eesmärgi kõrval (`dir` 1 paremale, -1 vasakule liikumissuunas vaadates). Null, kui ollakse juba lähedal. */
export function flankPoint(sc: Scenario, from: { x: number; y: number }, to: { x: number; y: number }, dir: 1 | -1): Pt | null {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if (d < FLANK_MIN) return null;
  const w = Math.min(FLANK_M, d / 2) * dir, inside = (v: number, max: number) => Math.max(50, Math.min(max - 50, v));
  return [inside(to.x - ((to.y - from.y) / d) * w, sc.width), inside(to.y + ((to.x - from.x) / d) * w, sc.height)];
}

/** Kui suur osa teest (0–1) on varjatud: varjet andval maastikul või kohas, mida punktist `from` (eesmärgilt) ei näe. */
export function coverAlong(sc: Scenario, line: Pt[], from?: { x: number; y: number }): number {
  let n = 0, hit = 0;
  for (let i = 1; i < line.length; i++) for (let k = 0; k < 20; k++) {
    const x = line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / 20, y = line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / 20;
    n++;
    if ((CONCEAL[terrainAt(sc.terrain, x, y)] ?? 1) < 1 || (from && !lineOfSight(sc.terrain, from.x, from.y, x, y))) hit++;
  }
  return n ? hit / n : 0;
}

/** Poole lähteolukord: kas ta juba hoiab eesmärki, kui kaugel see on ja kui varjatud on kolm lähenemisteed. */
export function situation(sc: Scenario, side: Side) {
  const own = sc.units.filter((u) => u.side === side), ground = groundOf(sc.units, side);
  const from = ground.length ? mean(ground) : own.length ? mean(own) : { x: 0, y: 0 };
  const goal = near(from, sc.objectives);
  const dist = goal ? Math.hypot(goal.x - from.x, goal.y - from.y) : 0;
  const cover = (dir: 0 | 1 | -1) => {
    if (!goal) return 0;
    const mid = dir ? flankPoint(sc, from, goal, dir) : null;
    return coverAlong(sc, [[from.x, from.y], ...(mid ? [mid] : []), [goal.x, goal.y]], goal);
  };
  return { ground: ground.length, from, goal, dist, holding: !!goal && dist <= HOLDING_M, cover: { attack: cover(0), flank_left: cover(-1), flank_right: cover(1) } };
}

// --- Reeglite valik: kasutatakse alati, kui keelemudel pole sisse lülitatud või ei vasta ---

export function ruleCommand(sc: Scenario, side: Side): Command {
  const level: AiLevel = sc.aiLevel ?? 'normal', s = situation(sc, side);
  const pick = (coa: CourseId, why: string): Command => ({ coa, why, by: 'rules', level });
  if (level === 'easy') return pick('attack', 'Kerge tase: otse eesmärgile ilma manöövrita.');
  if (!s.goal) return pick('attack', 'Eesmärke pole, liigutakse vastu.');
  if (s.holding) return level === 'hard' && s.ground <= 2 ? pick('delay', 'Eesmärk on käes, aga jõudu on vähe: viivitatakse.') : pick('defend', 'Eesmärk on juba käes: seda hoitakse.');
  if (level === 'normal') return pick((['attack', 'flank_left', 'flank_right'] as CourseId[])[sc.seed % 3], 'Variant on valitud juhuslikult.');
  const coa = s.cover.flank_left >= s.cover.flank_right ? 'flank_left' : 'flank_right';
  return s.cover[coa] > s.cover.attack + 0.25 ? pick(coa, 'Sellelt tiivalt on lähenemistee kõige varjatum.') : pick('attack', 'Otsetee on sama varjatud kui tiivad ja lühem.');
}

// --- Mille järgi arvuti tegutseb: tüüptaktika, oma valik või mõlemad ---

/** Arvuti juhitavate poolte taktika valitud viisi järgi. Teise poole seadeid see ei muuda. */
export function withAiMode(sc: Scenario, sides: Side[]): Scenario {
  if (!sides.length || (sc.aiMode !== 'ai' && sc.aiMode !== 'sheet')) return sc;
  if (sc.aiMode === 'ai') return { ...sc, doctrine: Object.fromEntries(Object.entries(sc.doctrine ?? {}).filter(([s]) => !sides.includes(s as Side))) };
  // ainult tüüptaktika: ka taktikalehest ei kalduta kõrvale
  return { ...sc, tactics: sc.tactics && Object.fromEntries(Object.entries(sc.tactics).map(([s, t]) => [s, sides.includes(s as Side) ? { ...t, style: 'book' as const } : t])) };
}

/** Tüüpskeemid, mille järgi jäädakse kohale (schemes.ts): varitsus, varjestus ja kaitse kaevikutes. */
const STAY_MARKS = ['t_ambush', 't_screen', 't_guard', 't_block', 'trench'];
/** Viivituse skeemi nool, mille suunas üksus oma marsruudil taganeb. */
const delayMarks = (sc: Scenario, side: Side) => (sc.graphics ?? []).filter((g) => g.gtype === 't_delay' && !g.est && g.color === side && g.pts.length > 1);
/** Viivituse skeemiga üksused ei lähe taha kohe mängu algul: nende marsruut jääb ootele, kuni vastane peale surub (ai.ts). */
export function holdRoutes(g: Pick<GameState, 'scenario' | 'ai' | 'units'>) {
  for (const side of g.ai) {
    const marks = delayMarks(g.scenario, side);
    if (marks.length) for (const u of g.units) {
      const end = u.route.at(-1);
      if (u.side !== side || !end) continue;
      const x = end[0] - u.x, y = end[1] - u.y;
      // ainult tagasitee: edasi või kõrvale viiv marsruut täidetakse nagu ikka
      if (!marks.some(({ pts: [a, b] }) => { const ax = b[0] - a[0], ay = b[1] - a[1]; return x * ax + y * ay > 0.7 * Math.hypot(x, y) * Math.hypot(ax, ay); })) continue;
      u.fallTo = u.route; u.route = [];
    }
  }
}
/** Ainult tüüptaktika: ülem ei vali midagi, tegevus tuleb kaardile pandud skeemist või sellest, kas eesmärk on juba käes. */
export function sheetCommand(sc: Scenario, side: Side): Command {
  const level = sc.aiLevel ?? 'normal', inf = sc.units.filter((u) => u.side === side && UNITS[u.type].role === 'inf');
  if (delayMarks(sc, side).length) return { coa: 'delay', why: 'Ainult tüüptaktika: viivituse skeem, järgmisele joonele minnakse vastase survel.', by: 'rules', level, stay: true };
  const dug = inf.filter((u) => u.dugIn || (u.dig ?? 0) >= 2).length * 2 > inf.length;
  if (dug || sc.graphics?.some((g) => !g.est && g.color === side && STAY_MARKS.includes(g.gtype))) return { coa: 'defend', why: 'Ainult tüüptaktika: üksused jäävad kaardile pandud skeemi järgi kohale.', by: 'rules', level, stay: true };
  return situation(sc, side).holding ? { coa: 'defend', why: 'Ainult tüüptaktika: eesmärk on käes, seda hoitakse.', by: 'rules', level } : { coa: 'attack', why: 'Ainult tüüptaktika: rünnak eesmärgile tüüptaktika järgi.', by: 'rules', level };
}

/** Mängu käimasolev variant, ainult arvuti juhitaval poolel. */
export const courseOf = (g: GameState, side: Side): CourseId | undefined => (g.ai.includes(side) ? g.command?.[side]?.coa : undefined);

/** Kas üksus on samal eesmärgil liikuvatest kaaslastest liiga ette läinud (raske tase hoiab jõu koos). */
export function ahead(u: Unit, goal: { x: number; y: number }, peers: Unit[], lead = 500): boolean {
  const moving = peers.filter((x) => x.id !== u.id && (x.path.length || x.route.length));
  if (!moving.length) return false;
  const d = (x: Unit) => Math.hypot(goal.x - x.x, goal.y - x.y);
  return d(u) < moving.reduce((n, x) => n + d(x), 0) / moving.length - lead;
}

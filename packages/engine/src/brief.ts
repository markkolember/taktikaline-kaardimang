import { DRONE_FIELDS, parseShell } from './types.js';
import type { Brief, BriefTier, DroneTask, FireTask, Graphic, Pt, Scenario, Side, TimelineItem, UnitPlan } from './types.js';

// --- Kaks plaanikihti: admini algplaan kummalegi poolele (ab, ar) ja poole enda plaan (b, r) ---

export const BRIEF_TIERS: BriefTier[] = ['ab', 'ar', 'b', 'r'];
/** Käsud, mida antud pool näeb: admini oma ja enda oma. */
export const tiersOf = (s: Side): BriefTier[] => (s === 'b' ? ['ab', 'b'] : ['ar', 'r']);
export const tierSide = (k: BriefTier): Side => (k === 'ab' || k === 'b' ? 'b' : 'r');

// --- Käsu väljad: kõrgema üksuse lahinguplaan punktide 0–6 järgi ja mängija lahenduskäik ---

/** Kõrgema üksuse lahinguplaani punktid. `tasks`, `timeline` ja `fires` näitavad, millised loendid punkti juurde kuuluvad. */
export const ORDER_POINTS = [
  { id: 'env', no: '0', texts: ['pEnv', 'terrain', 'choke', 'weather', 'restrict', 'civil'] },
  { id: 'sit', no: '1', texts: ['pSit', 'enemy', 'enemyCoa', 'enemyDng', 'own', 'attach'] },
  { id: 'up', no: '2', texts: ['pUp', 'upAim', 'upKey', 'upEnd', 'mission', 'limits'] },
  { id: 'bat', no: '3', texts: ['pBat', 'intent', 'concept', 'reserve', 'posPlan', 'info'], tasks: true },
  { id: 'time', no: '3.1', texts: [], timeline: true },
  { id: 'fire', no: '3.2', texts: ['firePlan', 'dronePlan'], fires: true },
  { id: 'sup', no: '4', texts: ['pSup', 'support', 'medic'] },
  { id: 'sig', no: '5', texts: ['pSig', 'signal', 'command'] },
  { id: 'coo', no: '6', texts: ['coord'] },
] as const;
/** Punkti tekst ühe väljana: kõrgema ülema käsus (menüüd B0–B5) on igal punktil üks tekstiväli. Täpsemad väljad on samas punktis selle järel. */
export const POINT_TEXT = { env: 'pEnv', sit: 'pSit', up: 'pUp', bat: 'pBat', sup: 'pSup', sig: 'pSig' } as const;
export type MainPoint = keyof typeof POINT_TEXT;
export type PointId = (typeof ORDER_POINTS)[number]['id'];

/** Lahenduskäik: KOOSTA (sina teed plaani) ja KIRJELDA (viis olulisimat järeldust, sihtmärgid HVT ja HPT ning droonide ISR ja FPV kasutus). Ülesanded jagudele on käsu loendis `tasks`. */
export const SOLVE_MAKE = ['sEnemy', 'sKeyFoe', 'sKeyOwn', 'sPos', 'sHeavy', 'sKill', 'sEng', 'sFire', 'sNeeds'] as const;
export const SOLVE_TELL = ['sC1', 'sC2', 'sC3', 'sC4', 'sC5', 'sHvt', 'sHpt', 'sIsr', 'sFpv'] as const;

export type BriefText = 'order' | (typeof ORDER_POINTS)[number]['texts'][number] | (typeof SOLVE_MAKE)[number] | (typeof SOLVE_TELL)[number];
/** Kõik käsu tekstiväljad: vabatekst, punktid 0–6 ja lahenduskäik. */
export const BRIEF_TEXTS: readonly BriefText[] = ['order', ...ORDER_POINTS.flatMap((x) => [...x.texts]), ...SOLVE_MAKE, ...SOLVE_TELL];
const LONG: readonly string[] = ['order', ...Object.values(POINT_TEXT)];
/** Vaba tekstina kirjutatud terve käsk ('order') või terve punkt võib olla pikem kui üks täpsem väli. */
export const briefMax = (k: BriefText) => (LONG.includes(k) ? 12_000 : 4000);

export const emptyBrief = (): Brief => ({ text: {}, tasks: [], fires: [], timeline: [] });
export const briefEmpty = (b: Brief | undefined) => !b || (!Object.values(b.text).some(Boolean) && !b.tasks.length && !b.fires.length && !b.timeline.length && !b.drones?.length && !b.up);

/** Kõrgema ülema käsk, mille järgi pool tegutseb: mängu juhi antud või selle puudumisel mängija enda kirjutatud. `self` on siis ülema märge. */
export function higherBrief(briefs: Scenario['briefs'], s: Side): { brief?: Brief; self?: string } {
  const [adm, own] = tiersOf(s).map((k) => briefs?.[k]);
  if (briefEmpty(adm) && own?.up) return { brief: { ...emptyBrief(), text: own.up.text }, self: own.up.by };
  return { brief: adm, ...(adm?.by !== undefined ? { self: adm.by } : {}) };
}

// --- Kontroll: käsk tuleb brauserist või failist, seega piiratakse kõigi väljade pikkust ja arvu ---

const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const list = (v: unknown, n: number): any[] => (Array.isArray(v) ? v.slice(0, n).filter((x) => x && typeof x === 'object') : []);

export function parseBrief(raw: unknown): Brief {
  const b = (raw && typeof raw === 'object' ? raw : {}) as any;
  const texts = (raw: any) => {
    const out: Brief['text'] = {};
    for (const k of BRIEF_TEXTS) if (typeof raw?.[k] === 'string' && raw[k]) out[k] = raw[k].slice(0, briefMax(k));
    return out;
  };
  const text = texts(b.text), up = texts(b.up?.text);
  const emu = b.emu && typeof b.emu === 'object' ? Object.fromEntries(Object.entries(b.emu).slice(0, 600).map(([k, v]) => [k.slice(0, 80), str(v, 12)])) : {};
  const drones = list(b.drones, 60).map((x) => ({ id: str(x.id, 64), kind: x.kind === 'isr' ? 'isr' : 'fpv', ...Object.fromEntries(DRONE_FIELDS.map((k) => [k, str(x[k], 300)])) }) as DroneTask);
  return {
    text, ...(drones.length ? { drones } : {}), ...(typeof b.by === 'string' ? { by: b.by.slice(0, 40) } : {}), ...(Object.keys(up).length ? { up: { by: str(b.up.by, 40), text: up } } : {}), ...(Object.keys(emu).length ? { emu } : {}),
    tasks: list(b.tasks, 200).map((x) => ({ unit: str(x.unit, 64), what: str(x.what, 500), why: str(x.why, 500), end: str(x.end, 500), with: str(x.with, 300) })),
    fires: list(b.fires, 60).filter((x) => Array.isArray(x.to) && Number.isFinite(x.to[0]) && Number.isFinite(x.to[1])).map((x): FireTask => ({
      id: str(x.id, 64), name: str(x.name, 40), unit: str(x.unit, 64), to: [x.to[0], x.to[1]], shell: parseShell(x.shell),
      rounds: Math.round(num(x.rounds, 1, 20, 6)), ...(x.on ? { on: str(x.on, 300) } : {}), what: str(x.what, 300), why: str(x.why, 300), end: str(x.end, 300),
      trigger: x.trigger?.kind === 'time' ? { kind: 'time', at: Math.round(num(x.trigger.at, 0, 1440, 0)) }
        : x.trigger?.kind === 'enemy' ? { kind: 'enemy', r: Math.round(num(x.trigger.r, 25, 2000, 150)) } : { kind: 'manual' },
      ...(x.of ? { of: str(x.of, 64) } : {}),
    })),
    timeline: list(b.timeline, 200).map((x): TimelineItem => {
      const start = Math.round(num(x.start, 0, 2880, 0));
      return { id: str(x.id, 64), start, end: Math.round(num(x.end, start, 4320, start)), text: str(x.text, 200), who: str(x.who, 80), indirect: !!x.indirect };
    }),
  };
}

export function parseBriefs(raw: unknown): Scenario['briefs'] {
  const out: NonNullable<Scenario['briefs']> = {};
  for (const k of BRIEF_TIERS) {
    const v = (raw as any)?.[k];
    if (v && typeof v === 'object') { const b = parseBrief(v); if (!briefEmpty(b)) out[k] = b; }
  }
  return out;
}

/** Poole tuletoetuse plaan: admini ja poole enda ülesanded koos. Oma plaani kopeeritud ülesanne asendab algse. */
export function firesOf(sc: Pick<Scenario, 'briefs'>, s: Side): FireTask[] {
  const all = tiersOf(s).flatMap((k) => sc.briefs?.[k]?.fires ?? []), copied = new Set(all.map((f) => f.of));
  return all.filter((f) => !copied.has(f.id));
}

// --- Mida pool tohib näha: vastase üksused, joonised ja käsk jäetakse välja ---

/** Joonised, millel on alati oma pool: vastutusala, piirjoon ja kontrollalad. Vastaspool neid ei näe üheski vaates. */
const SIDE_MARKS = ['area', 'boundary', 'tai', 'nai', 'coord', 'killzone'];
export const isSideMark = (gtype: string) => SIDE_MARKS.includes(gtype);
type Mark = { gtype: string; color: string; est?: Side; up?: boolean };
/** Kas pool tohib joonist näha: enda oma, enda hinnang või ühine must. Must vastutusala on ilma pooleta (vana plaan) ja seda näeb ainult mängu juht. */
export const seesMark = (g: Mark, side: Side) => (g.est ?? g.color) === side || (g.color === 'k' && !isSideMark(g.gtype));
/** Teise poole vastutusala või kõrgema ülema antud märk: peidus ka seal, kus muud vastase joonised on näha (jagatud kiht, enda plaan, järelarutelu). */
export const foreignMark = (g: Mark, side: Side) => !seesMark(g, side) && (isSideMark(g.gtype) || !!g.up);

export function scenarioForSide(sc: Scenario, side: Side): Scenario {
  const mine = tiersOf(side);
  return {
    ...sc, tactics: undefined, aiMode: undefined, doctrine: sc.doctrine?.[side] ? { [side]: sc.doctrine[side] } : undefined, enemy: sc.enemy?.[side] ? { [side]: sc.enemy[side] } : undefined,
    units: sc.units.filter((u) => u.side === side), ...(sc.reserve ? { reserve: sc.reserve.filter((u) => u.side === side) } : {}), graphics: sc.graphics?.filter((w) => seesMark(w, side)),
    briefs: Object.fromEntries(Object.entries(sc.briefs ?? {}).filter(([k]) => mine.includes(k as BriefTier))),
  };
}

/** Osa, mille pool oma plaanist mängu annab: üksuste asukohad ja marsruudid, joonised ning käsk. */
export interface SidePart { units: UnitPlan[]; graphics: Graphic[]; brief: Brief; /** Üksused, mille pool pani enne mängu reservi. */ reserve?: string[] }

/**
 * Paneb poole plaani admini plaani peale. Üksuste koosseisu määrab admin: pool saab muuta ainult nende
 * asukohta, marsruuti, tulereegleid kaevumise taset, ajutist allutust ja seda, kas üksus on kaardil või reservis. Kui admin poolele üksusi ei andnud, tulevad kõik poole plaanist.
 */
export function mergeSide(sc: Scenario, side: Side, part: SidePart): Scenario {
  const placed = sc.units.filter((u) => u.side === side), spare = (sc.reserve ?? []).filter((u) => u.side === side), given = [...placed, ...spare];
  const by = new Map(part.units.filter((u) => u.side === side).map((u) => [u.id, u]));
  const inside = (p: Pt): Pt => [Math.max(0, Math.min(sc.width, p[0])), Math.max(0, Math.min(sc.height, p[1]))];
  // reservi pandud üksus mängus ei osale; reservist tuleb kaardile see, mille pool on paigutanud. Päris tühjaks poolt jätta ei saa
  const kept = new Set(part.reserve ?? []), off = (u: UnitPlan) => kept.has(u.id) || (spare.includes(u) && !by.has(u.id));
  const empty = given.length > 0 && given.every(off);
  const all = given.length
    ? given.map((u) => {
      const p = by.get(u.id);
      if (!p) return u;
      const [x, y] = inside([p.x, p.y]);
      return { ...u, x, y, route: p.route.map(inside), roe: p.roe, dig: p.dig, task: p.task, att: p.att, watch: p.watch, front: p.front };
    })
    : [...by.values()];
  const out = (u: UnitPlan) => { const g = given.find((x) => x.id === u.id); return !!g && (empty ? spare.includes(g) : off(g)); }, own = all.filter((u) => !out(u));
  const reserve = [...(sc.reserve ?? []).filter((u) => u.side !== side), ...all.filter(out)];
  const others = sc.units.filter((u) => u.side !== side), taken = new Set(others.map((u) => u.id));
  const ids = new Set((sc.graphics ?? []).map((g) => g.id));
  return {
    ...sc,
    units: [...others, ...own.filter((u) => !taken.has(u.id))], reserve: reserve.length ? reserve : undefined,
    graphics: [...(sc.graphics ?? []), ...part.graphics.filter((g) => !ids.has(g.id) && (g.est ?? g.color) === side)],
    briefs: { ...sc.briefs, [side]: part.brief },
  };
}

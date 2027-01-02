import type { Command, Contact, DamageEntry, Drone, EventCode, GameEvent, GameState, Order, Pt, Scenario, Side, TeamPart, UnitType, Vision } from './types.js';
import { otherSide } from './types.js';
import { CONTACT_TTL, createGame, heardBy, ownDamage, totalScore, visibleTo, type SideView, type Sound, type UnitView } from './sim.js';
import { UNITS } from './units.js';
import { firesOf, scenarioForSide } from './brief.js';
import { distToLine, isWork, shelterAt } from './works.js';
import { holdRoutes } from './commander.js';
import { rootOf } from './teams.js';
import { allUnits } from './transport.js';
import { DRONE_HEARD } from './drones.js';
import type { PlanStep } from './planlog.js';

/**
 * Järelarutelu salvestis: mängu seis iga mõne sekundi järel koos sellega, mida kumbki pool nägi.
 * Salvestatakse seis, mitte käsud, et vana mäng oleks vaadatav ka pärast mängumootori muutmist.
 */

// --- Salvestise kuju: lühikesed massiivid, sest kaadreid on sadu ---

/** Üksuse püsiandmed. Lisatakse kaadrisse siis, kui üksus ilmub või tema nimi muutub (jao jagunemine). */
export interface UnitMeta { id: string; side: Side; type: UnitType; name: string; strength: number; part?: TeamPart; drivers?: number[] }
const FIRING = 1, SHELTER = 2, AUTO = 4, RIDING = 8;
/** Kas üksust juhtis kaadri ajal arvuti. */
export const isAuto = (flags: number) => !!(flags & AUTO);
/** Mängija antud käsk: millal, kes, millisele üksusele ja mida. Arvuti käske siin ei ole. */
export interface OrderEntry { t: number; side: Side; by: string; name: string; o: Order }
export interface Frame {
  t: number;
  /** Uued või muutunud üksused. */
  m?: UnitMeta[];
  /** [id, x, y, tugevus, mahasurumine, laskemoon, kaevumine %, tunnused] */
  u: [string, number, number, number, number, number, number, number][];
  /** Mida sinine ja punane vastasest näevad. */
  sb: string[];
  sr: string[];
  c: Record<string, Side | null>;
  /** Punktid: sinine, punane. */
  p: [number, number];
  /** Suitsud ja mürsud: [x, y, r] ning [x, y, maandumise aeg, pool]. */
  k: [number, number, number][];
  b: [number, number, number, Side][];
  /** Kes keda tulistas. */
  s: [string, string][];
  /** Ettekanded pärast eelmist kaadrit. */
  e: GameEvent[];
  /** Käivitunud tuleülesanded ja leitud vastase rajatised. */
  f: string[];
  wb: string[];
  wr: string[];
  /** Kahjud pärast eelmist kaadrit ja õhus olevad droonid: [id, pool, liik, x, y, sihtkoha x, y]. */
  d?: DamageEntry[];
  a?: [string, Side, Drone['kind'], number, number, number, number][];
  /** Mängijate käsud pärast eelmist kaadrit. */
  o?: OrderEntry[];
  /** Kuuldud, aga nägemata vastane: [kes kuulis, liik, x, y]. */
  h?: [Side, Sound['kind'], number, number][];
  /** Admini valitud nähtavus, kui see polnud tavaline ('memory'). */
  v?: Vision;
}
export interface Replay { scenario: Scenario; ai: Side[]; command?: Partial<Record<Side, Command>>; frames: Frame[]; over: GameState['over']; /** TOM-i planeerimise käik (vt planlog.ts). */ plan?: PlanStep[]; /** Pooled, mida juhtis arvuti inimese salvestatud plaani järgi: mängijale näidatakse neist ainult seda, mida ta lahingus nägi. */ hide?: Side[] }

// --- Salvestaja: serveris kutsutakse iga simulatsiooni sammu järel, kaader tehakse harva ---

/** Vahe kahe kaadri vahel: esimesel tunnil 10 s, edasi kasvab koos mängu kestusega, et piiramata pikkusega mängu salvestis ei paisuks (ööpäev on umbes 1500 kaadrit). */
export const frameGap = (t: number) => Math.max(10, Math.ceil(t / 360));
export interface Recorder {
  next: number;
  eventN: number;
  damageN: number;
  /** Üksuste viimati salvestatud nimi ja koosseis. */
  names: Record<string, string>;
  /** Mitu jupti on juba hoidlasse kirjutatud. */
  chunks: number;
  /** Kaadrid, mis pole veel hoidlas. */
  frames: Frame[];
  /** Käsud, mis pole veel kaadris. */
  orders?: OrderEntry[];
  /** Viimane kaader on tehtud. */
  done: boolean;
}
export const newRecorder = (): Recorder =>
  ({ next: 0, eventN: 0, damageN: 0, names: {}, chunks: 0, frames: [], done: false });

/** Jätab mängija käsu meelde; see läheb järgmisesse kaadrisse. */
export function noteOrder(rec: Recorder, g: GameState, by: string, o: Order) {
  const u = allUnits(g).find((x) => x.id === o.unitId);
  if (u && !rec.done) (rec.orders ??= []).push({ t: Math.round(g.t), side: u.side, by, name: u.name, o });
}

/** Teeb kaadri, kui eelmisest on piisavalt aega möödas või mäng sai läbi. Tagastab, kas kaader tehti. */
export function record(rec: Recorder, g: GameState): boolean {
  if (rec.done || (g.t < rec.next && !g.over)) return false;
  const m: UnitMeta[] = [];
  for (const u of allUnits(g)) {
    const key = `${u.name}|${u.strength}|${u.part?.letter ?? ''}`;
    if (rec.names[u.id] === key) continue;
    rec.names[u.id] = key;
    m.push({ id: u.id, side: u.side, type: u.type, name: u.name, strength: u.strength!, ...(u.part ? { part: u.part } : {}), ...(u.drivers ? { drivers: u.drivers } : {}) });
  }
  // masina peal olija on kaadris masina asukohas, aga kaardil teda eraldi ei näidata
  const rides = new Map(g.units.flatMap((v) => (v.cargo ?? []).map((c) => [c.id, v] as const)));
  const r = Math.round, hurt = g.damage.filter((d) => d.n > rec.damageN);
  const seen = { b: visibleTo(g, 'b'), r: visibleTo(g, 'r') };
  const heard = (['b', 'r'] as Side[]).flatMap((s) => heardBy(g, s).filter((x) => !seen[s].has(x.id)).map((x): NonNullable<Frame['h']>[number] => [s, x.kind, x.x, x.y]));
  rec.frames.push({
    t: r(g.t), ...(m.length ? { m } : {}),
    u: allUnits(g).map((u) => [u.id, r((rides.get(u.id) ?? u).x), r((rides.get(u.id) ?? u).y), r(u.hp), r(u.supp), r(u.ammo), r(u.dug * 100),
      (u.firing ? FIRING : 0) | (shelterAt(g, u) < 1 ? SHELTER : 0) | (u.manualUntil <= g.t && (g.ai.includes(u.side) || g.auto.includes(u.id)) ? AUTO : 0) | (rides.has(u.id) ? RIDING : 0)]),
    sb: [...seen.b], sr: [...seen.r],
    c: { ...g.control }, p: [totalScore(g, 'b'), totalScore(g, 'r')],
    k: g.smokes.map((s) => [r(s.x), r(s.y), s.r]),
    b: g.rounds.filter((s) => s.shell !== 'smoke').map((s) => [r(s.x), r(s.y), r(s.at), s.side]),
    s: g.shots.map((s) => [s.from, s.to]),
    e: g.events.filter((e) => e.n > rec.eventN),
    f: [...g.fired], wb: [...g.found.b], wr: [...g.found.r],
    ...(hurt.length ? { d: hurt } : {}), ...(rec.orders?.length ? { o: rec.orders } : {}), ...(heard.length ? { h: heard } : {}),
    ...(g.vision && g.vision !== 'memory' ? { v: g.vision } : {}),
    ...(g.drones.length ? { a: g.drones.map((d): NonNullable<Frame['a']>[number] => [d.id, d.side, d.kind, r(d.x), r(d.y), r(d.to[0]), r(d.to[1])]) } : {}),
  });
  rec.orders = [];
  rec.eventN = g.eventN;
  rec.damageN = hurt.at(-1)?.n ?? rec.damageN;
  rec.next = g.t + frameGap(g.t);
  rec.done = !!g.over;
  return true;
}

// --- Kaadrist vaade: sama kuju mis mängu ajal, nii et kaart joonistatakse sama koodiga ---

/** Viimane kaader, mis on ajahetkel `t` juba käes. */
export function frameAt(r: Replay, t: number): number {
  let lo = 0, hi = r.frames.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  return Math.max(0, lo);
}

/** Üksuse andmed kaadri ajal (nimi võib jagunemisel muutuda). */
function metaAt(r: Replay, i: number): Map<string, UnitMeta> {
  const out = new Map<string, UnitMeta>();
  for (let k = 0; k <= i; k++) for (const m of r.frames[k].m ?? []) out.set(m.id, m);
  return out;
}

/** Mida nägi pool `who` kaadri `i` ajal; 'all' näitab mõlemat poolt korraga. */
export function replayView(r: Replay, i: number, who: Side | 'all'): SideView {
  const f = r.frames[i], sc = r.scenario, all = who === 'all', side: Side = all ? 'b' : who, meta = metaAt(r, i);
  const seen = new Set(side === 'b' ? f.sb : f.sr);
  const units: UnitView[] = [];
  for (const [id, x, y, hp, supp, ammo, dug, flags] of f.u) {
    const m = meta.get(id);
    if (!m || flags & RIDING) continue;
    const firing = !!(flags & FIRING);
    if (all || m.side === side) units.push({ ...m, x, y, hp, supp, ammo, dug, firing, shelter: !!(flags & SHELTER), auto: !!(flags & AUTO), path: [], route: [] });
    else if (seen.has(id) || f.v === 'all') units.push({ id, side: m.side, type: m.type, name: '', x, y, hp: Math.ceil(hp / 25) * 25, firing, strength: UNITS[m.type].strength });
  }
  const shown = new Set(units.map((u) => u.id));
  const contacts = new Map<string, Contact>();
  if (!all && f.v !== 'live' && f.v !== 'seen') {
    for (let k = i; k >= 0 && f.t - r.frames[k].t < CONTACT_TTL; k--) {
      for (const id of side === 'b' ? r.frames[k].sb : r.frames[k].sr) {
        const u = r.frames[k].u.find((x) => x[0] === id), type = meta.get(id)?.type;
        if (u && type && !shown.has(id) && !contacts.has(id)) contacts.set(id, { id, type, x: u[1], y: u[2], t: r.frames[k].t });
      }
    }
    // hävitamise ettekanne eemaldab ka viimati nähtud koha
    const alive = new Set(f.u.map((u) => u[0]));
    for (const c of [...contacts.values()]) if (!alive.has(c.id) && killedSeen(r, i, side, c)) contacts.delete(c.id);
  }
  // mürsk on salvestatud juba lennu ajal, seega leiab eelmisest kaadrist ka vahepeal maandunud
  const before = r.frames[Math.max(0, i - 1)], blasts = new Map<string, SideView['blasts'][number]>();
  for (const [x, y, at, s] of [...before.b, ...f.b]) if (at > Math.min(before.t, f.t - 4) && (all || s === side || at <= f.t)) blasts.set(`${x},${y},${at}`, { x, y, eta: Math.max(0, at - f.t) });
  const found = side === 'b' ? f.wb : f.wr;
  return {
    t: f.t, side, weather: sc.weather!,
    fired: all ? f.f : f.f.filter((id) => firesOf(sc, side).some((x) => x.id === id)),
    units, contacts: [...contacts.values()], smokes: f.k.map(([x, y, rad]) => ({ x, y, r: rad })),
    // vastase drooni kuuleb pool ainult oma üksuse lähedal ja selle sihtkohta ta ei tea
    drones: (f.a ?? []).flatMap(([id, s, kind, x, y, tx, ty]) => (all || s === side ? [{ id, side: s, kind, x, y, to: [tx, ty] as Pt }]
      : units.some((u) => u.side === side && Math.hypot(u.x - x, u.y - y) <= DRONE_HEARD) ? [{ id, side: s, kind, x, y }] : [])),
    sounds: all || f.v === 'all' || f.v === 'seen' ? [] : (f.h ?? []).filter((x) => x[0] === side).map(([, kind, x, y]) => ({ kind, x, y })), vision: f.v ?? 'memory',
    works: (sc.graphics ?? []).filter((w) => !w.est && isWork(w.gtype) && w.color === otherSide(side) && (all || f.v === 'all' || found.includes(w.id))),
    blasts: [...blasts.values()], control: f.c, score: { b: f.p[0], r: f.p[1] },
    shots: f.s.filter(([a, b]) => shown.has(a) && shown.has(b)).map(([from, to]) => ({ from, to })),
    events: replayEvents(r, who).filter((e) => e.t <= f.t), over: null, ...(all ? { all: true } : {}),
  };
}
const killedSeen = (r: Replay, i: number, side: Side, c: Contact) =>
  r.frames.slice(0, i + 1).some((f) => f.e.some((e) => e.code === 'killed' && e.to === side && e.at && e.t >= c.t && Math.hypot(e.at[0] - c.x, e.at[1] - c.y) < 200));

/** Kõik ettekanded, mida pool sai (või mõlema poole omad). */
export const replayEvents = (r: Replay, who: Side | 'all'): GameEvent[] => r.frames.flatMap((f) => f.e.filter((e) => who === 'all' || !e.to || e.to === who));

/** Mängijate käsud ajas; pool näeb ainult enda omi. */
export const replayOrders = (r: Replay, who: Side | 'all'): OrderEntry[] => r.frames.flatMap((f) => (f.o ?? []).filter((x) => who === 'all' || x.side === who));

/** Pöördepunktid ajajoonele. */
const KEY: EventCode[] = ['contact', 'lost', 'captured', 'firePlan', 'firePlanFail', 'mines', 'over'];
export const keyEvents = (r: Replay, who: Side | 'all') => replayEvents(r, who).filter((e) => KEY.includes(e.code));

// --- Uuesti mängimine: salvestise hetkest tehakse uus pooleli mäng ---

/**
 * Mängu seis salvestise hetkel `t` (sekundites). Üksuste kohad, kaotused, laskemoon, kaevumine, punktid ja eesmärgid on nagu tol hetkel;
 * plaanitud marsruudist jääb alles läbimata osa. Salvestises ei ole õhus olevaid mürske, droone ega vaadeldud vastase kohti: need algavad
 * tühjalt. Masina peal olijad seisavad masina kõrval. `ai` on pooled, mida uues mängus juhib arvuti.
 */
export function gameAt(r: Replay, t: number, ai: Side[]): GameState {
  const i = frameAt(r, t), f = r.frames[i], g = createGame(r.scenario, ai), meta = metaAt(r, i), plan = new Map(g.units.map((u) => [u.id, u]));
  const gone = new Set(plan.keys());
  g.t = f.t;
  g.units = f.u.flatMap(([id, x, y, hp, supp, ammo, dug]) => {
    const m = meta.get(id), root = m && plan.get(rootOf({ id, part: m.part }));
    if (!m || !root) return [];
    gone.delete(root.id);
    const { fallTo: _fallTo, drivers, ...base } = root;
    const passed = r.frames.slice(0, i + 1).flatMap((k) => k.u.filter((u) => u[0] === id)), p = r.scenario.units.find((u) => u.id === root.id)!;
    const next = p.route.reduce((n, q, k) => (k === n && passed.some((u) => Math.hypot(u[1] - q[0], u[2] - q[1]) <= REACHED_M) ? n + 1 : n), 0);
    return [{ ...structuredClone(base), id, name: m.name, strength: m.strength, ...(m.part ? { part: m.part } : {}), ...(drivers && m.drivers ? { drivers } : {}), x, y, hp, supp, ammo, dug: dug / 100, route: structuredClone(p.route.slice(next)) }];
  });
  holdRoutes(g);
  g.dead = [...gone].map((id) => plan.get(id)!).map((u) => ({ id: u.id, side: u.side, type: u.type, name: u.name, t: f.t, strength: u.strength! }));
  g.control = { ...g.control, ...f.c };
  g.score = { b: f.p[0], r: f.p[1] };
  g.fired = [...f.f];
  g.found = { b: [...f.wb], r: [...f.wr] };
  g.smokes = f.k.map(([x, y, rad]) => ({ x, y, r: rad, until: f.t + 60 }));
  if (f.v) g.vision = f.v;
  return g;
}

// --- Peidetud plaan: teise inimese salvestatud plaani ei tohi näha saada mängu lihtsalt lõpetades ---

/**
 * Salvestis ilma poole `foe` plaanita. Alles jääb ainult see, mida vastaspool lahingu ajal ise nägi, kuulis või tabas:
 * algpaigutus, marsruudid, käsk, joonised, tegevusvariant ja nägemata liikumine jäävad välja.
 */
export function coverReplay(r: Pick<Replay, 'scenario' | 'command' | 'plan' | 'frames'>, foe: Side): Pick<Replay, 'scenario' | 'command' | 'plan' | 'frames'> {
  const mine = otherSide(foe), seenIn = (f: Frame) => (mine === 'b' ? f.sb : f.sr), side = new Map(r.frames.flatMap((f) => (f.m ?? []).map((m) => [m.id, m.side] as const)));
  const own = (id: string) => side.get(id) === mine, ever = new Set(r.frames.flatMap((f) => (f.v === 'all' ? f.u.map((u) => u[0]) : seenIn(f))));
  const found = new Set(r.frames.flatMap((f) => (mine === 'b' ? f.wb : f.wr))), fires = new Set(firesOf(r.scenario, mine).map((x) => x.id));
  const sc = scenarioForSide(r.scenario, mine);
  return {
    scenario: { ...sc, graphics: [...(sc.graphics ?? []), ...(r.scenario.graphics ?? []).filter((w) => !w.est && isWork(w.gtype) && w.color === foe && found.has(w.id))] },
    command: r.command?.[mine] ? { [mine]: r.command[mine] } : undefined,
    plan: r.plan?.filter((p) => p.side === mine),
    frames: r.frames.map((f) => {
      const seen = new Set(seenIn(f)), units = f.u.filter((u) => own(u[0]));
      const u = f.u.filter((x) => own(x[0]) || seen.has(x[0]) || f.v === 'all').map((x): Frame['u'][number] => (own(x[0]) ? x : [x[0], x[1], x[2], Math.ceil(x[3] / 25) * 25, 0, 0, 0, x[7] & (FIRING | RIDING)]));
      const shown = new Set(u.map((x) => x[0]));
      return {
        ...f, u, ...(f.m ? { m: f.m.filter((m) => own(m.id) || ever.has(m.id)).map((m) => (own(m.id) ? m : { ...m, name: '', strength: UNITS[m.type].strength })) } : {}),
        sb: mine === 'b' ? f.sb : [], sr: mine === 'r' ? f.sr : [], wb: mine === 'b' ? f.wb : [], wr: mine === 'r' ? f.wr : [],
        s: f.s.filter(([a, b]) => shown.has(a) && shown.has(b)), e: f.e.filter((e) => e.to !== foe), f: f.f.filter((id) => fires.has(id)),
        b: f.b.filter((x) => x[3] === mine || x[2] <= f.t),
        ...(f.d ? { d: ownDamage(f.d, mine, own) } : {}), ...(f.o ? { o: f.o.filter((o) => o.side === mine) } : {}), ...(f.h ? { h: f.h.filter((h) => h[0] === mine) } : {}),
        ...(f.a ? { a: f.a.filter((a) => a[1] === mine || units.some((x) => Math.hypot(x[1] - a[3], x[2] - a[4]) <= DRONE_HEARD)).map((a): NonNullable<Frame['a']>[number] => (a[1] === mine ? a : [a[0], a[1], a[2], a[3], a[4], a[3], a[4]])) } : {}),
      };
    }),
  };
}

// --- Plaan ja tegelik käik ---

/** Üksuse tegelik teekond kuni kaadrini `i`. Jagunenud jao meeskonnad on eraldi teekonnad. */
export function trails(r: Replay, i: number): Map<string, Pt[]> {
  const out = new Map<string, Pt[]>();
  for (let k = 0; k <= i; k++) for (const [id, x, y] of r.frames[k].u) {
    const l = out.get(id) ?? out.set(id, []).get(id)!, p = l.at(-1);
    if (!p || p[0] !== x || p[1] !== y) l.push([x, y]);
  }
  return out;
}

/** Nii lähedal on planeeritud punkt käes. */
export const REACHED_M = 100;
export interface UnitOutcome {
  id: string; name: string; side: Side; type: UnitType;
  /** Kas plaanis oli marsruut. Ilma selleta kõrvalekallet ei hinnata. */
  planned: boolean;
  /** Suurim kaugus planeeritud marsruudist ja millal see oli. */
  off: number; offAt: number;
  /** Millal jõudis marsruudi lõppu (null = ei jõudnud) ja kui lähedale jäi. */
  arrived: number | null; closest: number;
  /** Mitu meest jäi alles ja millal üksus hävis. */
  men: number; of: number; lostAt: number | null;
}
export function planOutcome(r: Replay, side: Side): UnitOutcome[] {
  const last = r.frames.at(-1), meta = metaAt(r, r.frames.length - 1);
  if (!last) return [];
  return r.scenario.units.filter((u) => u.side === side).map((u) => {
    const line: Pt[] = [[u.x, u.y], ...u.route], end = line.at(-1)!;
    const mine = (id: string) => rootOf({ id, part: meta.get(id)?.part }) === u.id;
    let off = 0, offAt = 0, arrived: number | null = null, closest = Infinity, lostAt: number | null = null;
    for (const f of r.frames) {
      const own = f.u.filter((x) => mine(x[0]));
      if (!own.length) { lostAt ??= f.t; continue; }
      for (const [, x, y] of own) {
        const d = distToLine(x, y, line), e = Math.hypot(x - end[0], y - end[1]);
        if (d > off) { off = d; offAt = f.t; }
        if (e < closest) closest = e;
        if (arrived === null && e <= REACHED_M) arrived = f.t;
      }
    }
    const men = last.u.filter((x) => mine(x[0])).reduce((n, x) => n + Math.ceil(((meta.get(x[0])?.strength ?? 0) * x[3]) / 100), 0);
    return {
      id: u.id, name: u.name, side, type: u.type, planned: u.route.length > 0, off: Math.round(off), offAt, arrived, closest: Math.round(closest),
      men, of: (u.strength ?? UNITS[u.type].strength) - (meta.get(u.id)?.drivers?.length ?? 0), lostAt,
    };
  });
}

export interface FireOutcome { id: string; name: string; unit: string; plannedAt: number | null; firedAt: number | null; ok: boolean }
/** Tuletoetuse ülesanded: millal pidi algama ja millal algas. */
export function fireOutcome(r: Replay, side: Side): FireOutcome[] {
  const ev = replayEvents(r, side);
  return firesOf(r.scenario, side).map((f) => {
    // samanimelisi ülesandeid eristab sihtkoht
    const e = ev.find((x) => (x.code === 'firePlan' || x.code === 'firePlanFail') && x.p.name === f.name && x.at?.[0] === f.to[0] && x.at[1] === f.to[1]);
    return { id: f.id, name: f.name, unit: f.unit, plannedAt: f.trigger.kind === 'time' ? f.trigger.at * 60 : null, firedAt: e?.t ?? null, ok: e?.code === 'firePlan' };
  });
}

/** Kogu mängu kahjud, mida pool sai või tekitas. Järelarutelus on need mõlemale poolele avatud. */
export function damageOf(r: Replay, sides: Side[]): DamageEntry[] {
  const from = new Map(r.frames.flatMap((f) => (f.m ?? []).map((m) => [m.id, m.side] as const)));
  return r.frames.flatMap((f) => f.d ?? []).filter((d) => sides.includes(d.side) || (d.src !== undefined && sides.includes(from.get(d.src)!)));
}

/** Millal kumbki pool nägi vastast esimest korda (sekundites). */
export function firstSeen(r: Replay): Record<Side, number | null> {
  return { b: r.frames.find((f) => f.sb.length)?.t ?? null, r: r.frames.find((f) => f.sr.length)?.t ?? null };
}

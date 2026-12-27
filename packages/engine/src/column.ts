/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Taktikalehe (tactics.ts) järgi tegutsemine. Iga element on kas rännakul või lahingus:
 *  - rännakul hoiab ta lehel antud vahet eelmise elemendiga ja sõidab mööda oma eelistatud teid;
 *  - kui eesmärk või teadaolev vastane on lähedal ja maad on piisavalt laialt, hargneb ta rünnakusuunaga risti rivvi:
 *    jalavägi ees, siis kerged soomukid, siis tankid (järjekord on lehel muudetav), ja liigub varje tagant varje taha.
 * Stiil 'book' järgib lehte täpselt. Stiil 'free' kaalub ise: mitu teed, vahed ohu järgi, ründesuund ja reservi aeg.
 * Kõik on reeglid ja sama algseis annab sama tulemuse; ühtegi välist teenust ei kasutata.
 */
import type { Contact, GameState, Objective, Order, Pt, Side, Unit, UnitType } from './types.js';
import { UNITS } from './units.js';
import { specOf } from './arms.js';
import { cellAt, Terrain } from './terrain.js';
import { findPath } from './path.js';
import { dist, men } from './sim.js';
import { MOUNT_RADIUS, allUnits, freeSeats } from './transport.js';
import { alongLine, exposure, lineLength, lineOf, pathType, routeCost, type RoutePref, type Tactic, type TacticElement } from './tactics.js';

/** Ühe elemendi seis mängus. */
export interface ElementState {
  goal: string;
  mode: 'march' | 'battle';
  route?: Pt[];
  /** Lahingurivi: alguspunkt, suund (rad), kasutatav laius, nihe kõrvale, kui kaugele on jõutud ja millal viimati edasi mindi. */
  o?: Pt; dir?: number; width?: number; lat?: number; adv?: number; at?: number;
}
export interface ColumnState { goal?: string; /** Mitu lahinguüksust oli esimestes elementides alguses. */ size: Record<string, number>; els: Record<string, ElementState> }

/** Vastane või eesmärk nii lähedal: hargnetakse ka siis, kui ruumi on vähem kui lehel. */
const MUST_DEPLOY = 500;
/** Juhtimine ja muu toetus ei lähe eesmärgile lähemale. */
const SUPPORT_STAND = 1500;
/** Nii kaua oodatakse mahajääjaid enne järgmist hüpet (s). */
const BOUND_WAIT = 180;

const middle = (list: { x: number; y: number }[]): Pt => [list.reduce((n, u) => n + u.x, 0) / list.length, list.reduce((n, u) => n + u.y, 0) / list.length];
const nearest = (list: { x: number; y: number }[], to: { x: number; y: number }[]) => list.reduce((m, a) => to.reduce((n, b) => Math.min(n, dist(a, b)), m), Infinity);

/** Läbitava maa laius risti suunaga punktis ja veidi eespool. Kraavi või tee laiune katkestus ei loe. */
export function frontWidth(g: GameState, at: Pt, dir: number, type: UnitType, max: number): number {
  const ter = g.scenario.terrain, spd = UNITS[type].terrainSpeed;
  const side = (x: number, y: number, k: 1 | -1) => {
    let last = 0;
    for (let d = 0; d <= max; d += 25) {
      const c = cellAt(ter, x - Math.sin(dir) * d * k, y + Math.cos(dir) * d * k);
      if (c >= 0 && spd[ter.data[c]] > 0) last = d; else if (d - last > 50) break;
    }
    return last;
  };
  return Math.min(...[100, 300].map((f) => { const x = at[0] + Math.cos(dir) * f, y = at[1] + Math.sin(dir) * f; return side(x, y, 1) + side(x, y, -1); }));
}

/** Varjuline koht rivikoha lähedal: jalavägi metsaservas sees, masin metsaserva ääres. */
export function edgeSpot(g: GameState, type: UnitType, at: Pt, r = 120): Pt {
  const ter = g.scenario.terrain, spd = UNITS[type].terrainSpeed, foot = UNITS[type].dismounted, n = Math.ceil(r / ter.cell);
  const cx = Math.floor(at[0] / ter.cell), cy = Math.floor(at[1] / ter.cell);
  const cls = (x: number, y: number) => (x < 0 || y < 0 || x >= ter.w || y >= ter.h ? -1 : ter.data[y * ter.w + x]);
  let best = at, score = -Infinity;
  for (let y = cy - n; y <= cy + n; y++) for (let x = cx - n; x <= cx + n; x++) {
    const c = cls(x, y), d = Math.hypot(x - cx, y - cy);
    if (c < 0 || !(spd[c] > 0) || d > n) continue;
    const around = [cls(x + 1, y), cls(x - 1, y), cls(x, y + 1), cls(x, y - 1)], wood = around.filter((k) => k === Terrain.forest || k === Terrain.town).length, inWood = c === Terrain.forest || c === Terrain.town;
    const s = (foot ? (inWood ? (wood < 4 ? 3 : 2) : wood ? 1 : 0) : inWood || wood ? 2 : 0) - (d / n) * 1.5;
    if (s > score) { score = s; best = d < 1 ? at : [(x + 0.5) * ter.cell, (y + 0.5) * ter.cell]; }
  }
  return best;
}

/** Kui kaugel üksus marsruudil on. Alguse taga olija saab miinusmärgiga kauguse, et järjekord oleks õige. */
function progress(route: Pt[], u: { x: number; y: number }): { s: number; off: number } {
  let best = { s: 0, off: Infinity }, at = 0;
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1], dx = route[i][0] - ax, dy = route[i][1] - ay, d = Math.hypot(dx, dy);
    const k = Math.max(0, Math.min(1, ((u.x - ax) * dx + (u.y - ay) * dy) / (d * d || 1))), off = Math.hypot(ax + dx * k - u.x, ay + dy * k - u.y);
    if (off < best.off) best = { s: at + d * k, off };
    at += d;
  }
  return best.s < 1 ? { s: -best.off, off: best.off } : best;
}

const halt = (u: Unit) => { u.path = []; u.route = []; };

/** Sõidab mööda elemendi ühist teed; sellelt kõrval olija läheb enne tee peale. */
function follow(g: GameState, u: Unit, route: Pt[]) {
  const p = progress(route, u), rest: Pt[] = [];
  let at = 0;
  for (let i = 1; i < route.length; i++) { at += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]); if (at > p.s + 5) rest.push(route[i]); }
  if (!rest.length) return halt(u);
  const join = p.off > 30 ? findPath(g.scenario.terrain, u.type, [u.x, u.y], alongLine(route, Math.max(0, p.s) + 30).p, 60_000) ?? [] : [];
  u.route = []; u.fire = null;
  u.path = [...join, ...rest].map((x): Pt => [x[0], x[1]]);
}

/** Elemendi tee eesmärgini. Vabas stiilis võrreldakse lehe valikut kõige kiirema ja kõige varjatuma teega. */
function planRoute(g: GameState, e: TacticElement, t: Tactic, from: Pt, to: Pt, types: UnitType[], threat: boolean): Pt[] {
  const ter = g.scenario.terrain, type = pathType(types), ex = exposure(ter), spd = UNITS[type].terrainSpeed;
  const options: RoutePref[] = [e];
  if (t.style === 'free') options.push({ roads: { large: 2, small: 2, gravel: 2, track: 1 }, hide: 0 }, { roads: { large: 0, small: 1, gravel: 2, track: 2 }, hide: 100 });
  const found = options.flatMap((o) => { const p = findPath(ter, type, from, to, 1_000_000, routeCost(ter, o)); return p ? [[from, ...p] as Pt[]] : []; });
  if (found.length < 2) return found[0] ?? [];
  const rated = found.map((p) => {
    const len = lineLength(p);
    let time = 0, seen = 0, n = 0;
    for (let s = 0; s < len; s += 50) { const c = cellAt(ter, ...alongLine(p, s).p); if (c < 0) continue; time += 50 / Math.max(0.05, spd[ter.data[c]]); seen += ex[c]; n++; }
    return { p, time, seen: seen / Math.max(1, n) };
  });
  const quick = Math.min(...rated.map((r) => r.time)) || 1, w = threat ? 2.5 : 1;
  return rated.sort((a, b) => a.time / quick + a.seen * w - (b.time / quick + b.seen * w))[0].p;
}

/** Ründesuund: lehe järgi otse eesmärgile, vabas stiilis kõige varjatum ja vabam suund kuni 60 kraadi kõrvalt. */
function axis(g: GameState, t: Tactic, c: Pt, o: Objective, known: Contact[], type: UnitType): { o: Pt; dir: number; width: number } {
  const ter = g.scenario.terrain, ex = exposure(ter), d = Math.hypot(o.x - c[0], o.y - c[1]) || 1, base = Math.atan2(c[1] - o.y, c[0] - o.x);
  const at = (a: number) => { const p: Pt = a ? [o.x + Math.cos(base + a) * d, o.y + Math.sin(base + a) * d] : c, dir = base + a + Math.PI; return { o: p, dir, width: frontWidth(g, p, dir, type, 1500) }; };
  if (t.style === 'book') return at(0);
  let best = at(0), cost = Infinity;
  for (const a of [0, -0.5, 0.5, -1.05, 1.05]) {
    const x = at(a), [px, py] = x.o;
    if (px < 60 || py < 60 || px > g.scenario.width - 60 || py > g.scenario.height - 60) continue;
    let seen = 0;
    for (let i = 0; i < 20; i++) { const k = cellAt(ter, px + ((o.x - px) * i) / 20, py + ((o.y - py) * i) / 20); seen += k < 0 ? 1 : ex[k]; }
    const v = seen / 20 + (x.width < t.battle.width ? 0.5 : 0) + 0.2 * known.filter((k) => dist(k, { x: px, y: py }) < d * 0.6).length + Math.abs(a) * 0.25;
    if (v < cost) { cost = v; best = x; }
  }
  return best;
}

/**
 * Annab käsud taktikalehe elementide üksustele. Tagastab need, kellega siin on tegeldud; ülejäänud (näiteks tuld andvad
 * miinipildujad ja kõik pärast viimase eesmärgi võtmist) otsustavad tavaliste reeglite järgi (ai.ts).
 */
export function runColumns(g: GameState, side: Side, units: Unit[], known: Contact[], seen: Contact[], order: (o: Order) => boolean): Set<string> {
  const done = new Set<string>(), t = g.scenario.doctrine?.[side] === 'custom' ? g.scenario.tactics?.[side] : undefined;
  if (!t) return done;
  const all = allUnits(g).filter((u) => u.side === side && u.el);
  const st = ((g.columns ??= {})[side] ??= { els: {}, size: Object.fromEntries(t.march.map((e) => [e.id, all.filter((u) => u.el === e.id).length])) });
  // nõrgaks jäänud või laskemoonata üksus taandub tavaliste reeglite järgi
  const fit = units.filter((u) => u.hp >= 30 && u.ammo >= 8), els = t.march.map((e) => ({ e, own: fit.filter((u) => u.el === e.id) })).filter((x) => x.own.length);
  if (!els.length) return done;

  const wanted = g.scenario.objectives.filter((o) => g.control[o.id] !== side), front = middle(els[0].own);
  const goal = wanted.find((o) => o.id === st.goal) ?? wanted.sort((a, b) => dist(a, { x: front[0], y: front[1] }) - dist(b, { x: front[0], y: front[1] }))[0];
  st.goal = goal?.id;
  if (!goal) return done;

  const state = (e: TacticElement) => { const s = st.els[e.id]; return s && s.goal === goal.id ? s : (st.els[e.id] = { goal: goal.id, mode: 'march' }); };
  const fighting = () => t.march.filter((e) => st.els[e.id]?.mode === 'battle' && st.els[e.id].goal === goal.id);
  const committed = () => {
    const f = fighting(), size = f.reduce((n, e) => n + (st.size[e.id] ?? 0), 0);
    if (!size) return false;
    const left = all.filter((u) => f.some((e) => e.id === u.el)).reduce((n, u) => n + u.hp, 0) / (size * 100);
    // vaba stiil saadab reservi juba siis, kui teadaolevaid vastaseid on pool nii palju kui ees olijaid
    return left <= 1 - t.battle.commitLoss / 100 || g.t > g.scenario.durationMin * 60 * 0.6 || (t.style === 'free' && known.length * 2 >= size * left);
  };
  const engaged = (u: Unit) => !UNITS[u.type].indirect && seen.some((c) => dist(c, u) <= specOf(g.scenario, u.type).range * 0.9);

  let prev: Unit[] = [];
  for (const { e, own } of els) {
    const s = state(e), enemy = nearest(own, known), toGoal = nearest(own, [goal]), hit = own.some((u) => g.t - u.hitAt < 30);
    const called = e.task === 'attack' || (e.task === 'join' && (fighting().length > 0 || toGoal < t.battle.deployAt)) || (e.task === 'hold' && committed());
    if (s.mode === 'march' && (called || (hit && e.task !== 'support')) && (hit || Math.min(enemy, toGoal) < t.battle.deployAt)) {
      const cars = own.filter((u) => !UNITS[u.type].dismounted).map((u) => u.type), a = axis(g, t, middle(own), goal, known, pathType(cars.length ? cars : own.map((u) => u.type)));
      if (a.width >= t.battle.width || hit || Math.min(enemy, toGoal) < MUST_DEPLOY) {
        // teised lahingus olevad elemendid on juba keskel: järgmine läheb vaheldumisi ühele ja teisele poole
        const k = fighting().length, step = Math.min(t.battle.width, Math.max(...els.map((x) => x.own.length)) * t.battle.spacing) * 0.75;
        Object.assign(s, { mode: 'battle', o: a.o, dir: a.dir, width: Math.max(100, Math.min(a.width, t.battle.width)), lat: k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step : 0, adv: 0, at: g.t });
      }
    }
    if (s.mode === 'battle') battle(own, s);
    else march(e, own, s, called, enemy, toGoal);
    prev = own;
  }
  return done;

  // --- Rännak ---
  function march(e: TacticElement, own: Unit[], s: ElementState, called: boolean, enemy: number, toGoal: number) {
    const cars = own.filter((u) => UNITS[u.type].seats > 0), riders = (v: Unit) => v.cargo ?? [];
    // miinipildujad tulevad maha ja kaudtuli jääb tavaliste reeglite hooleks, kui sihtmärk või eesmärk on laskekauguses
    const ready = (u: Unit) => UNITS[u.type].indirect && (toGoal <= specOf(g.scenario, u.type).range * 0.5 || known.some((c) => dist(c, u) <= specOf(g.scenario, u.type).range * 0.9 && dist(c, u) >= UNITS[u.type].minRange));
    const waiting = new Set<string>();
    for (const v of cars) if (riders(v).some((c) => ready({ ...c, x: v.x, y: v.y }))) { order({ kind: 'dismount', unitId: v.id }); done.add(v.id); waiting.add(v.id); }
    const move: Unit[] = [], far = toGoal > t!.battle.deployAt && enemy > MUST_DEPLOY;
    for (const u of own) {
      if (done.has(u.id)) continue;
      if (u.fire || ready(u)) continue; // tuld juhib ai.ts
      done.add(u.id);
      if (UNITS[u.type].dismounted && far) {
        const car = cars.filter((v) => freeSeats(v) >= men(u) && !waiting.has(v.id) && dist(v, u) < 600).sort((a, b) => dist(a, u) - dist(b, u))[0];
        if (car) {
          waiting.add(car.id); halt(car);
          if (dist(car, u) <= MOUNT_RADIUS) order({ kind: 'mount', unitId: u.id });
          else if (!u.path.length) order({ kind: 'move', unitId: u.id, to: [car.x, car.y] });
          continue;
        }
      }
      if (!waiting.has(u.id)) move.push(u);
    }
    const go = move.filter((u) => !waiting.has(u.id));
    if (!go.length) return;
    if (!s.route?.length) {
      const head = go.slice().sort((a, b) => dist(a, goal!) - dist(b, goal!))[0];
      s.route = planRoute(g, e, t!, [head.x, head.y], [goal!.x, goal!.y], go.map((u) => u.type), known.length > 0);
      if (!s.route.length) { for (const u of go) done.delete(u.id); return; }
    }
    const route = s.route, at = new Map(go.map((u) => [u.id, progress(route, u).s])), line = go.sort((a, b) => at.get(b.id)! - at.get(a.id)!);
    // vaba stiil: rahulikult väikseim vahe, teadaoleva vastase korral suurim
    const [lo, hi] = t!.style === 'free' ? (known.length ? [e.gap[1] * 0.9, e.gap[1]] : [e.gap[0], e.gap[0] * 1.1]) : e.gap;
    const gap = prev.length ? nearest([line[0]], prev) : Infinity, close = called && (e.task !== 'attack' || fighting().length > 0);
    const stop = (prev.length > 0 && !close && gap < lo) || (e.task === 'support' && toGoal < SUPPORT_STAND);
    line.forEach((u, i) => {
      const wait = i ? at.get(line[i - 1].id)! - at.get(u.id)! < e.spacing * 0.7 : stop;
      if (wait) return halt(u);
      const pace = (i ? at.get(line[i - 1].id)! - at.get(u.id)! > e.spacing * 2 : prev.length > 0 && (close || gap > hi)) ? 'fast' : 'normal';
      if (u.pace !== pace) order({ kind: 'pace', unitId: u.id, pace });
      if (!u.path.length) follow(g, u, route);
    });
  }

  // --- Lahingurivi ---
  function battle(own: Unit[], s: ElementState) {
    const b = t!.battle, dir = s.dir!, [ox, oy] = s.o!, fx = Math.cos(dir), fy = Math.sin(dir), total = Math.hypot(goal!.x - ox, goal!.y - oy);
    for (const v of own) if (v.cargo?.length) order({ kind: 'dismount', unitId: v.id });
    const rows = b.lines.map((k) => own.filter((u) => lineOf(u.type) === k)).filter((r) => r.length);
    let moving = 0, there = 0, busy = false;
    rows.forEach((row, r) => {
      const gapIn = Math.min(b.spacing, s.width! / row.length), across = (u: Unit) => -fy * (u.x - ox) + fx * (u.y - oy);
      row.sort((x, y) => across(x) - across(y) || (x.id < y.id ? -1 : 1)).forEach((u, i) => {
        done.add(u.id);
        if (engaged(u)) { halt(u); busy = true; return; }
        // eesmärgi juures tõmbub rivi kokku, et see päriselt kätte saada
        const last = s.adv! >= total - 1, lat = ((i - (row.length - 1) / 2) * gapIn + s.lat!) * (last ? 0.3 : 1), fwd = Math.min(s.adv!, total) - r * b.gap;
        const slot: Pt = [Math.max(30, Math.min(g.scenario.width - 30, ox + fx * fwd - fy * lat)), Math.max(30, Math.min(g.scenario.height - 30, oy + fy * fwd + fx * lat))];
        const to = b.edge && !last ? edgeSpot(g, u.type, slot) : slot, d = Math.hypot(to[0] - u.x, to[1] - u.y);
        // tagasi ei minda: kes on oma kohast eespool, ootab
        const ahead = (u.x - ox) * fx + (u.y - oy) * fy - fwd;
        if (r === 0) { moving++; if (d < 50 || ahead > 0) there++; }
        if (d < 50 || (r > 0 && ahead > 0)) { if (d < 50 || r > 0) halt(u); return; }
        const end = u.route.at(-1) ?? u.path.at(-1);
        if (end && Math.hypot(end[0] - to[0], end[1] - to[1]) < 60) return;
        const p = findPath(g.scenario.terrain, u.type, [u.x, u.y], to, 30_000);
        if (u.pace !== 'normal') order({ kind: 'pace', unitId: u.id, pace: 'normal' });
        if (p) { u.route = []; u.path = p; }
      });
    });
    if (s.adv! < total && (there >= moving * 0.7 || (!busy && g.t - s.at! > BOUND_WAIT))) { s.adv = Math.min(total, s.adv! + b.bound); s.at = g.t; }
    // veokid ja kaudtuli rivis ei ole: kaudtuld juhib ai.ts, veok ootab
    for (const u of own) if (!done.has(u.id) && UNITS[u.type].role === 'truck') { halt(u); done.add(u.id); }
  }
}

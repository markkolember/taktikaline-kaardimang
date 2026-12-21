import type { GameState, Order, Pt, Scenario, Side, Unit } from './types.js';
import { otherSide } from './types.js';
import { CONCEAL, COVER, terrainAt } from './terrain.js';
import { UNITS, canEnter } from './units.js';
import { findPath } from './path.js';
import { runAI } from './ai.js';

/** Simulatsiooni samm sekundites. Mäng on deterministlik: sama algseis ja samad käsud annavad sama tulemuse. */
export const TICK = 0.5;
/** Eesmärgi kontrollimise raadius meetrites. */
export const CONTROL_RADIUS = 150;
/** Punktid ühe hävitatud vastase üksuse eest. */
export const KILL_POINTS = 30;
export const SMOKE_RADIUS = 90;
export const SMOKE_TIME = 150;

/** Kas lõik a-b läbib suitsu, või on kumbki ots suitsu sees. */
function throughSmoke(g: GameState, ax: number, ay: number, bx: number, by: number): boolean {
  for (const s of g.smokes) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / l2));
    if (Math.hypot(ax + dx * k - s.x, ay + dy * k - s.y) < s.r) return true;
  }
  return false;
}

export function createGame(scenario: Scenario, ai: Side[] = []): GameState {
  return {
    scenario,
    t: 0,
    units: scenario.units.map((u) => ({
      ...u,
      route: u.route.map((p) => [p[0], p[1]] as Pt),
      hp: 100,
      roe: u.roe ?? 'free',
      path: [],
      firing: false,
      attackedBy: [],
      home: [u.x, u.y],
      smoke: u.type === 'boat' ? 0 : 2,
      strength: u.strength ?? UNITS[u.type].strength,
    })),
    control: Object.fromEntries(scenario.objectives.map((o) => [o.id, null])),
    score: { b: 0, r: 0 },
    kills: { b: 0, r: 0 },
    shots: [],
    events: [],
    over: null,
    rng: scenario.seed >>> 0 || 1,
    ai,
    aiTimer: 0,
    smokes: [],
    spotted: { b: [], r: [] },
  };
}

export function random(g: GameState): number {
  // mulberry32, olek mängu sees, et kordus annaks sama tulemuse
  let a = (g.rng = (g.rng + 0x6d2b79f5) >>> 0);
  a = Math.imul(a ^ (a >>> 15), 1 | a);
  a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}

export function log(g: GameState, text: string, to?: Side) {
  g.events.push(to ? { t: g.t, text, to } : { t: g.t, text });
  if (g.events.length > 200) g.events.splice(0, g.events.length - 200);
}

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Rakendab mängija või arvutivastase käsu. Vale poole üksusele antud käsk jäetakse vahele. */
export function applyOrder(g: GameState, side: Side, o: Order): boolean {
  const u = g.units.find((x) => x.id === o.unitId);
  if (!u || u.side !== side || g.over) return false;
  if (o.kind === 'stop') { u.route = []; u.path = []; return true; }
  if (o.kind === 'roe') { u.roe = o.roe; return true; }
  if (o.kind === 'smoke') {
    if (u.smoke <= 0) return false;
    u.smoke--;
    g.smokes.push({ x: u.x, y: u.y, r: SMOKE_RADIUS, until: g.t + SMOKE_TIME });
    log(g, `${u.name}: suits üles`, u.side);
    return true;
  }
  const to: Pt = [clamp(o.to[0], 0, g.scenario.width), clamp(o.to[1], 0, g.scenario.height)];
  if (o.append && (u.path.length || u.route.length)) { u.route.push(to); return true; }
  u.route = [];
  return setPath(g, u, to);
}

function setPath(g: GameState, u: Unit, to: Pt): boolean {
  const p = findPath(g.scenario.terrain, u.type, [u.x, u.y], to);
  if (!p) { u.path = []; return false; }
  u.path = p;
  return true;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Milliseid vastase üksusi antud pool praegu näeb. */
export function visibleTo(g: GameState, side: Side): Set<string> {
  const seen = new Set<string>();
  const ter = g.scenario.terrain;
  const mine = g.units.filter((u) => u.side === side);
  for (const e of g.units) {
    if (e.side === side) continue;
    let k = CONCEAL[terrainAt(ter, e.x, e.y)] ?? 1;
    if (e.firing) k = Math.max(k, 0.9) * 1.6;
    else if (e.path.length) k *= 1.2;
    for (const u of mine) {
      if (dist(u, e) > UNITS[u.type].vision * k) continue;
      if (g.smokes.length && throughSmoke(g, u.x, u.y, e.x, e.y)) continue;
      seen.add(e.id);
      break;
    }
  }
  return seen;
}

/** Üks simulatsiooni samm. */
export function step(g: GameState, dt = TICK) {
  if (g.over) return;
  g.t += dt;
  const sc = g.scenario, ter = sc.terrain;

  // 1. liikumine
  for (const u of g.units) {
    if (!u.path.length && u.route.length) setPath(g, u, u.route.shift()!);
    if (!u.path.length) continue;
    const spec = UNITS[u.type];
    let left = spec.speed * dt * (u.hp < 40 ? 0.7 : 1);
    while (left > 0 && u.path.length) {
      const [tx, ty] = u.path[0];
      const here = terrainAt(ter, u.x, u.y);
      const mul = Math.max(0.05, spec.terrainSpeed[here] || 0.05);
      const d = Math.hypot(tx - u.x, ty - u.y);
      const can = left * mul;
      if (d <= can) {
        u.x = tx; u.y = ty; u.path.shift(); left -= d / mul;
      } else {
        const nx = u.x + ((tx - u.x) / d) * can, ny = u.y + ((ty - u.y) / d) * can;
        if (canEnter(u.type, terrainAt(ter, nx, ny))) { u.x = nx; u.y = ny; }
        else { u.path = []; }
        left = 0;
      }
    }
  }

  // 2. nähtavus ja kontaktiettekanded
  g.smokes = g.smokes.filter((s) => s.until > g.t);
  const vis = { b: visibleTo(g, 'b'), r: visibleTo(g, 'r') };
  for (const side of ['b', 'r'] as Side[]) {
    for (const id of vis[side]) {
      if (g.spotted[side].includes(id)) continue;
      g.spotted[side].push(id);
      const e = g.units.find((x) => x.id === id)!;
      const own = g.units.filter((x) => x.side === side).sort((a, b) => dist(a, e) - dist(b, e))[0];
      log(g, `Kontakt: ${UNITS[e.type].name.toLowerCase()}, ${Math.round(dist(own, e) / 10) * 10} m ${bearing(own, e)} (${own.name})`, side);
    }
  }

  // 3. tuli
  const dmg = new Map<string, number>();
  const shooters = new Map<string, string>();
  g.shots = [];
  for (const u of g.units) u.firing = false;
  for (const u of g.units) {
    if (u.roe === 'hold') continue;
    const spec = UNITS[u.type];
    let best: Unit | null = null, bd = Infinity;
    for (const e of g.units) {
      if (e.side === u.side || !vis[u.side].has(e.id)) continue;
      if (u.roe === 'return' && !u.attackedBy.includes(e.id)) continue;
      const d = dist(u, e);
      if (d <= spec.range && d >= spec.minRange && d < bd) { bd = d; best = e; }
    }
    if (!best) continue;
    const t = best;
    u.firing = true;
    g.shots.push({ from: u.id, to: t.id });
    shooters.set(t.id + ':' + u.id, u.id);
    let k = COVER[terrainAt(ter, t.x, t.y)] ?? 1;
    if (UNITS[t.type].armored && (u.type === 'inf' || u.type === 'rec')) k *= 0.35;
    // kaugusest langeb täpsus
    k *= 1 - 0.5 * (bd / spec.range);
    const v = spec.firepower * dt * k * (0.4 + 0.6 * (u.hp / 100)) * (0.75 + 0.5 * random(g));
    dmg.set(t.id, (dmg.get(t.id) ?? 0) + v);
  }
  for (const u of g.units) {
    u.attackedBy = [];
    const d = dmg.get(u.id);
    if (d) u.hp -= d;
  }
  for (const key of shooters.keys()) {
    const [tid, sid] = key.split(':');
    const t = g.units.find((x) => x.id === tid);
    if (t) t.attackedBy.push(sid);
  }
  for (const u of g.units) {
    if (u.hp > 0) continue;
    g.kills[otherSide(u.side)]++;
    log(g, `${u.side === 'b' ? 'Sinine' : 'Punane'} ${u.name} hävitati`);
  }
  g.units = g.units.filter((u) => u.hp > 0);

  // 4. eesmärgid
  for (const o of sc.objectives) {
    const near = (s: Side) => g.units.some((u) => u.side === s && u.type !== 'boat' && dist(u, o) <= CONTROL_RADIUS);
    const b = near('b'), r = near('r');
    const prev = g.control[o.id];
    if (b && !r) g.control[o.id] = 'b';
    else if (r && !b) g.control[o.id] = 'r';
    const now = g.control[o.id];
    if (now && now !== prev) log(g, `${now === 'b' ? 'Sinine' : 'Punane'} vallutas eesmärgi ${o.name}`);
    if (now) g.score[now] += (o.value / 60) * dt;
  }

  // 5. arvutivastane
  if (g.ai.length) {
    g.aiTimer -= dt;
    if (g.aiTimer <= 0) {
      g.aiTimer = 5;
      for (const s of g.ai) runAI(g, s, vis[s]);
    }
  }

  // 6. lõpp
  const nb = g.units.some((u) => u.side === 'b'), nr = g.units.some((u) => u.side === 'r');
  if (!nb || !nr) {
    g.over = { winner: nb ? 'b' : nr ? 'r' : null, reason: 'Vastase üksused on hävitatud' };
  } else if (g.t >= sc.durationMin * 60) {
    const b = totalScore(g, 'b'), r = totalScore(g, 'r');
    g.over = { winner: b > r ? 'b' : r > b ? 'r' : null, reason: `Aeg sai läbi. Punktid: sinine ${b}, punane ${r}` };
  }
  if (g.over) log(g, 'Mäng läbi. ' + g.over.reason);
}

const DIRS = ['põhjas', 'kirdes', 'idas', 'kagus', 'lõunas', 'edelas', 'läänes', 'loodes'];
function bearing(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return DIRS[Math.round(((deg + 360) % 360) / 45) % 8];
}

export function totalScore(g: GameState, s: Side): number {
  return Math.round(g.score[s] + g.kills[s] * KILL_POINTS);
}

/**
 * Mängu seis ühe poole vaatest: oma üksused täielikult, vastase omad ainult siis, kui neid nähakse,
 * ja ilma nende käskudeta. Server saadab mängijale ainult selle, nii et udu ei saa petta.
 */
export interface SideView {
  t: number;
  duration: number;
  side: Side;
  units: { id: string; side: Side; type: Unit['type']; name: string; x: number; y: number; hp: number; roe?: Unit['roe']; path?: Pt[]; route?: Pt[]; smoke?: number; firing?: boolean; strength: number }[];
  smokes: { x: number; y: number; r: number }[];
  control: Record<string, Side | null>;
  score: Record<Side, number>;
  shots: { from: string; to: string }[];
  events: { t: number; text: string }[];
  over: GameState['over'];
  /** Admini vaade: kõik üksused on nähtavad täies detailis, udu pole. */
  all?: boolean;
}

export function viewFor(g: GameState, side: Side, eventsFrom = 0): SideView {
  const seen = visibleTo(g, side);
  const units = g.units
    .filter((u) => u.side === side || seen.has(u.id))
    .map((u) => u.side === side
      ? { id: u.id, side: u.side, type: u.type, name: u.name, x: u.x, y: u.y, hp: u.hp, roe: u.roe, path: u.path, route: u.route, smoke: u.smoke, firing: u.firing, strength: u.strength! }
      : { id: u.id, side: u.side, type: u.type, name: UNITS[u.type].name, x: u.x, y: u.y, hp: u.hp, firing: u.firing, strength: u.strength! });
  const ids = new Set(units.map((u) => u.id));
  return {
    t: g.t,
    duration: g.scenario.durationMin * 60,
    side,
    units,
    control: { ...g.control },
    score: { b: totalScore(g, 'b'), r: totalScore(g, 'r') },
    shots: g.shots.filter((s) => ids.has(s.from) && ids.has(s.to)),
    smokes: g.smokes.map((s) => ({ x: s.x, y: s.y, r: s.r })),
    // avalikud sündmused ja ainult oma poole ettekanded
    events: g.events.filter((e) => e.t >= eventsFrom && (!e.to || e.to === side)).slice(-40).map((e) => ({ t: e.t, text: e.text })),
    over: g.over,
  };
}

/** Admini vaade: mõlema poole kõik üksused ja kõik sündmused. */
export function viewAll(g: GameState): SideView {
  const v = viewFor(g, 'b');
  return {
    ...v,
    all: true,
    units: g.units.map((u) => ({ id: u.id, side: u.side, type: u.type, name: u.name, x: u.x, y: u.y, hp: u.hp, roe: u.roe, path: u.path, route: u.route, smoke: u.smoke, firing: u.firing, strength: u.strength! })),
    shots: g.shots.map((s) => ({ from: s.from, to: s.to })),
    events: g.events.slice(-40).map((e) => ({ t: e.t, text: e.to ? `[${e.to === 'b' ? 'S' : 'P'}] ${e.text}` : e.text })),
  };
}

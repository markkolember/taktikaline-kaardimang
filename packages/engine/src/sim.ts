import type { UnitType, Contact, DamageEntry, DigLevel, Drone, DroneKit, EventCode, FireTask, GameEvent, GameState, Graphic, Mission, Mode, Order, Pt, Scenario, Side, TeamPart, Unit, Vision, Weather } from './types.js';
import { firstLook, lookAt, milsRad, postSoldier, stepFormation, type Post } from './formation.js';
import { otherSide } from './types.js';
import { CONCEAL, COVER, Terrain, isRoad, terrainAt } from './terrain.js';
import { UNITS, canEnter, speedsOn } from './units.js';
import { armsOf, canShell, fireRange, loadOf, specOf } from './arms.js';
import { findPath, footCost, wetTrackCost } from './path.js';
import { betterEnd, followPace, onFoot, stepAside } from './spacing.js';
import { routeOf } from './doctrine.js';
import { holdRoutes } from './commander.js';
import { lightAt } from './light.js';
import { visionFactor } from './light.js';
import { seeRange, smokeDrift, smokeFactor, startWeather, trackMove, weatherMove, windSpread } from './weather.js';
import { firesOf } from './brief.js';
import { lineOfSight, spotRange, throughSmoke } from './sight.js';
import { antiTank, gunFactor, gunReach } from './guns.js';
import { ODDS_DEFAULTS, oddsFactor, strengthOf } from './odds.js';
import { discover, isWork, knows, obstacleAt, onMines, shelterAt } from './works.js';
import { trackFights } from './advisor.js';
import { heightAt } from './elevation.js';
import { runAI, thinkInterval } from './ai.js';
import { assessDamage, digIn, hitTotal, hurt, noteBlast, noteDamage, protection, type Hits } from './damage.js';
import { DRONE_HEARD, ISR_SEE, flyDrones, launch, orderDrop } from './drones.js';
import { markLeft } from './startpoints.js';
import { MOUNT_RADIUS, allUnits, bailOut, dismount, driverOut, mount, rideFor, shareCargoDamage } from './transport.js';
import { drilling, inContact, liesInWait, runRides } from './drill.js';
import { runMissions, startMission } from './mission.js';
import { mergeTeams, resolvePart, rootOf, shareOf, splitUnit } from './teams.js';

/** Simulatsiooni samm sekundites. Mäng on deterministlik: sama algseis ja samad käsud annavad sama tulemuse. */
export const TICK = 0.5;
/** Eesmärgi kontrollimise raadius meetrites. */
export const CONTROL_RADIUS = 150;
/** Kui kaua (s) peab ülekaal eesmärgil kestma, et see omanikku vahetaks, kuigi vastane on veel kohal. */
export const CAPTURE_TIME = 180;
/** Punktid ühe hävitatud vastase üksuse eest. */
export const KILL_POINTS = 30;
export const SMOKE_RADIUS = 90;
export const SMOKE_TIME = 150;
/** Alates sellest mahasurumisest on üksus maas ega liigu. */
export const PINNED = 80;
/** Kui kaua jääb nähtud vastane kaardile viimati nähtud kohta (sekundites). */
export const CONTACT_TTL = 15 * 60;
/** Kauem kadunud olnud vastane on uus kontakt: sellest kantakse uuesti ette ja jälgimine algab algusest (s). */
const TRACK_GAP = 180;
/** Algkohast nii kaugel saab üksus laskemoona juurde. */
export const RESUPPLY_RADIUS = 150;

// kaudtuli
// (relva omadused on units.ts väljal gun; need on miinipilduja väärtused ja vaikimisi vanade salvestuste mürskudele)
export const FIRE_ROUNDS = 6;
export const FIRE_INTERVAL = 6;
export const FLIGHT_TIME = 20;
export const BLAST_RADIUS = 70;
const BLAST_DAMAGE = 9;
/** Plahvatust näidatakse kaardil nii mitu sekundit. */
const BLAST_SHOW = 4;
/** Omadele nii lähedale arvuti miinipildujaga tuld ei telli. */
export const DANGER_CLOSE = 150;

// --- Soomuk otsetule all: esikülg on tugevaim ja lähedal metsas või asulas on ta ilma oma jalaväeta haavatav ---

/** Jalaväe tankitõrjerelvad (granaadiheitja) mõjuvad soomukile nii lähedalt. */
export const CLOSE_AT = 250;
/** Tankitõrjerelvata jao mõju soomukile. */
const NO_AT = 0.1;
/** Nii lähedal olev oma jalavägi kaitseb soomukit lähiründe eest. */
export const ESCORT_RADIUS = 150;
const isArmor = (u: Unit) => UNITS[u.type].armored && u.type !== 'boat';
const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function armorFactor(g: GameState, from: Unit, t: Unit, d: number): number {
  const spec = UNITS[from.type], foe = UNITS[t.type];
  if (!foe.armored) return 1;
  let k = spec.anti * foe.tough;
  if (!isArmor(t)) return k;
  const at = antiTank(from, d);
  // võitlejate relvadega jagu: kas mõni tankitõrjerelv ulatub; ilma nendeta teevad käsirelvad soomukile väga vähe
  if (at && !at.power) k = foe.tough * (at.reach ? spec.anti : NO_AT);
  if (spec.role === 'inf' && (at ? at.power > 0 : d <= CLOSE_AT)) {
    const cls = terrainAt(g.scenario.terrain, from.x, from.y);
    const alone = !t.cargo?.length && !g.units.some((x) => x.side === t.side && UNITS[x.type].dismounted && dist(x, t) <= ESCORT_RADIUS);
    k = foe.tough * (d <= CLOSE_AT && alone && (cls === Terrain.forest || cls === Terrain.town) ? 1.5 : 1);
  }
  if (t.face !== undefined) {
    const off = Math.abs(norm(Math.atan2(from.y - t.y, from.x - t.x) - t.face));
    k *= off < 0.9 ? 0.7 : off < 2.2 ? 1.15 : 1.4;
  }
  return k;
}

const PACE = {
  fast: { speed: 1.35, conceal: 1.35, hurt: 1.25 },
  normal: { speed: 1, conceal: 1.2, hurt: 1 },
  stealth: { speed: 0.5, conceal: 0.8, hurt: 0.9 },
} as const;

/** Uute üksuste (ja vanade salvestuste puuduvate väljade) algväärtused. */
export const UNIT_DEFAULTS = {
  pace: 'normal' as const, mode: 'manual' as Mode, supp: 0, ammo: 100, dug: 0, digTo: 1 as const, isrReady: 0, hitAt: -9999, fire: null, manualUntil: 0,
};

export function createGame(scenario: Scenario, ai: Side[] = []): GameState {
  const g: GameState = {
    scenario,
    weather: startWeather(scenario),
    vision: scenario.vision ?? 'memory',
    fired: [],
    t: 0,
    units: scenario.units.map((u) => ({
      ...UNIT_DEFAULTS,
      mode: scenario.defaultMode ?? 'manual',
      ...u,
      route: u.route.map((p) => [p[0], p[1]] as Pt),
      hp: 100,
      roe: u.roe ?? 'free',
      path: [],
      firing: false,
      attackedBy: [],
      home: [u.x, u.y],
      // plaanis antud suunad: vaatlussuund, selle puudumisel kaitsesuund; soomuk pöörab tugevama esikülje kaitsesuunda
      watch: u.watch ?? u.front ?? firstLook(u, scenario.objectives, scenario.width, scenario.height),
      ...(u.front !== undefined && UNITS[u.type].armored ? { face: milsRad(u.front) - Math.PI / 2 } : {}),
      digTo: u.dig ?? 1,
      dug: u.dugIn && UNITS[u.type].dismounted ? u.dig ?? 1 : 0,
      ...(u.drones ? { drones: { ...u.drones } } : {}),
      smoke: maxSmoke(u.type),
      strength: u.strength ?? UNITS[u.type].strength,
      said: {},
    })),
    control: Object.fromEntries(scenario.objectives.map((o) => [o.id, null])),
    score: { b: 0, r: 0 },
    kills: { b: 0, r: 0 },
    shots: [],
    events: [],
    eventN: 0,
    over: null,
    rng: scenario.seed >>> 0 || 1,
    ai,
    aiTimer: 0,
    auto: [],
    smokes: [],
    rounds: [],
    contacts: { b: [], r: [] },
    drones: [],
    droneN: 0,
    damage: [],
    hurting: [],
    salvos: [],
    dead: [],
    found: { b: [], r: [] },
  };
  holdRoutes(g);
  // jaol on kaardil oma masin: juht on masina meeskonnas, mitte jalgsi jaoga (iga masina kohta üks)
  for (const u of g.units) {
    if (!u.org || !u.roster || u.roster.length !== u.strength || !UNITS[u.type].dismounted || UNITS[u.type].indirect) continue;
    const cars = g.units.filter((v) => v.side === u.side && v.org === u.org && UNITS[v.type].seats > 0).length;
    const at = u.roster.flatMap((r, i) => (r === 'driver' ? [i] : [])).slice(0, cars);
    if (at.length && at.length < u.strength!) { u.drivers = at; u.strength! -= at.length; }
  }
  // plaanis antud missioonid; arvuti juhitud pool otsustab ise
  for (const u of g.units) if (u.task && u.route.length && !ai.includes(u.side)) startMission(u, u.task, u.route.at(-1)!);
  return g;
}

/** Suitsugranaate terve üksuse kohta, meeskonnal vastavalt suurusele vähem. */
const maxSmoke = (type: Unit['type'], share = 1) => (type === 'boat' ? 0 : Math.max(1, Math.round(2 * share)));

export function random(g: GameState): number {
  // mulberry32, olek mängu sees, et kordus annaks sama tulemuse
  let a = (g.rng = (g.rng + 0x6d2b79f5) >>> 0);
  a = Math.imul(a ^ (a >>> 15), 1 | a);
  a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}

export function report(g: GameState, code: EventCode, p: GameEvent['p'], to?: Side, at?: { x: number; y: number }) {
  g.events.push({ n: ++g.eventN, t: g.t, code, p, ...(to ? { to } : {}), ...(at ? { at: [at.x, at.y] as Pt } : {}) });
  if (g.events.length > 300) g.events.splice(0, g.events.length - 300);
}

/** Üksuse ettekanne oma poolele. Sama liiki ettekannet ei korrata enne `gap` sekundit. */
export function say(g: GameState, u: Unit, code: EventCode, gap = 0, p: GameEvent['p'] = {}) {
  if (gap && g.t - (u.said[code] ?? -Infinity) < gap) return;
  u.said[code] = g.t;
  report(g, code, { unit: u.name, ...p }, u.side, u);
}

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Rakendab mängija või arvutivastase käsu. Vale poole üksusele antud käsk jäetakse vahele.
 * `byAi` eristab arvuti enda käske: mängija käsk peatab arvuti juhtimise selle üksuse üle 5 minutiks.
 */
export function applyOrder(g: GameState, side: Side, order: Order, byAi = false): boolean {
  // osa jaost: enne eraldamist peab selge olema, et need mehed mahuvad
  if (order.kind === 'mount' && order.slots && !g.over) {
    const u = g.units.find((x) => x.id === order.unitId && x.side === side), n = u ? men({ hp: u.hp, strength: new Set(order.slots).size }) : 0;
    if (!u || u.supp >= PINNED || !rideFor(g, u, order.on, n)) { if (u) say(g, u, 'mountNone', 10); return false; }
  }
  const o = g.over ? null : resolvePart(g, side, order);
  if (!o) return false;
  const u = g.units.find((x) => x.id === o.unitId);
  if (!u || u.side !== side || g.over) return false;
  if (!byAi) u.manualUntil = g.t + 300;
  // uus liikumise või käitumise käsk lõpetab missiooni; tempo ja tulereegleid saab missiooni ajal muuta
  // (täidetud missioon jääb kehtima, kui üksus tegutseb kohal ise edasi)
  if (!(byAi && u.mission?.done) && (o.kind === 'mode' || o.kind === 'stop' || o.kind === 'move' || o.kind === 'mount' || o.kind === 'fire')) delete u.mission;
  if (o.kind === 'move' || o.kind === 'mission' || o.kind === 'stop' || o.kind === 'mount' || o.kind === 'fire') {
    delete u.boardTo; delete u.ring;
    if (o.kind !== 'move' || !o.append) delete u.drop;
    if (!byAi) {
      // mängija võtab käsu üle: kontakti ajal antud käsu peale masin mõnda aega ise ei reageeri
      delete u.drillAt;
      const v = o.kind === 'mount' ? rideFor(g, u, o.on) : u.cargo?.length ? u : undefined;
      if (v && inContact(g, v, visibleTo(g, side))) v.calm = g.t + 180;
    }
  }
  switch (o.kind) {
    case 'mission': {
      const to: Pt = [clamp(o.to[0], 0, g.scenario.width), clamp(o.to[1], 0, g.scenario.height)];
      u.route = [];
      if (!setPath(g, u, to)) { say(g, u, 'noRoute'); return false; }
      startMission(u, o.mission, to);
      return true;
    }
    case 'mode':
      u.mode = o.mode;
      u.manualUntil = 0;
      return true;
    // peatumiskäsk lõpetab ka ise tegutsemise
    case 'stop': u.mode = byAi ? u.mode : 'manual'; u.route = []; u.path = []; u.fire = null; return true;
    // kaevumine: liikuv üksus jääb seisma ja hakkab kaevama
    case 'dig':
      if (!UNITS[u.type].dismounted) return false;
      u.digTo = o.level; u.route = []; u.path = [];
      return true;
    // droonid
    case 'fpv': case 'isr':
      return launch(g, u, o.kind, [clamp(o.to[0], 0, g.scenario.width), clamp(o.to[1], 0, g.scenario.height)], () => visibleTo(g, side));
    case 'drop': return orderDrop(g, u, () => visibleTo(g, side));
    // jagunemine ja ühinemine
    case 'split': {
      const name = u.name, other = splitUnit(g, u);
      if (other) say(g, u, 'split', 0, { unit: name, a: u.name, b: other.name });
      return !!other;
    }
    // masina peale ja maha
    case 'mount': {
      const v = o.on && u.supp < PINNED ? rideFor(g, u, o.on) : undefined;
      if (!v || (!v.path.length && dist(u, v) <= MOUNT_RADIUS)) return mount(g, u, o.on);
      // kaugemalt minnakse enne masina juurde (drill.ts runRides)
      u.route = []; u.fire = null;
      if (dist(u, v) > MOUNT_RADIUS && !setPath(g, u, [v.x, v.y])) { say(g, u, 'noRoute'); return false; }
      u.boardTo = v.id;
      return true;
    }
    case 'dismount': return dismount(g, u);
    case 'merge': {
      const whole = mergeTeams(g, u);
      say(g, whole ?? u, whole ? 'merge' : 'mergeFar');
      return !!whole;
    }
    case 'post': return postSoldier(g, u, o.slot, o.to);
    case 'look': return lookAt(u, o.to, o.slot);
    case 'roe': u.roe = o.roe; return true;
    case 'pace': u.pace = o.pace; return true;
    case 'smoke':
      if (u.smoke <= 0) return false;
      u.smoke--;
      g.smokes.push({ x: u.x, y: u.y, r: SMOKE_RADIUS, until: g.t + SMOKE_TIME * smokeFactor(g.weather) });
      say(g, u, 'smoke');
      return true;
    case 'fire': {
      const d = dist(u, { x: o.to[0], y: o.to[1] }), spec = UNITS[u.type], reach = fireRange(g.scenario, u.type);
      if (!reach || !canShell(u.type, o.shell) || d < reach[0] || d > reach[1] || u.ammo <= 0) return false;
      u.route = []; u.path = [];
      u.fire = { x: o.to[0], y: o.to[1], shell: o.shell, rounds: Math.max(1, Math.min(20, o.rounds ?? spec.gun!.rounds)), next: g.t + 10 };
      say(g, u, 'fireMission', 0, { shell: o.shell, dist: Math.round(d / 10) * 10 });
      return true;
    }
    case 'fireTask': {
      const f = firesOf(g.scenario, side).find((x) => x.id === o.task && x.unit === u.id);
      return !!f && !g.fired.includes(f.id) && startFireTask(g, side, f);
    }
    case 'move': {
      const to: Pt = [clamp(o.to[0], 0, g.scenario.width), clamp(o.to[1], 0, g.scenario.height)];
      u.fire = null;
      if (o.append && (u.path.length || u.route.length)) { u.route.push(to); if (o.drop && u.cargo?.length) u.drop = true; return true; }
      u.route = [];
      const ok = setPath(g, u, to);
      if (!ok && !byAi) say(g, u, 'noRoute');
      if (ok && o.drop && u.cargo?.length) u.drop = true;
      return ok;
    }
  }
}

// --- Tuletoetuse plaan: ülesanne käivitub kellaaja, sihtkohas nähtud vastase või mängija käsu peale ---

/** Annab miinipildujale plaanitud tuleülesande. Kui see pole võimalik (kaugus, laskemoon), kantakse sellest ette. */
function startFireTask(g: GameState, side: Side, f: FireTask): boolean {
  g.fired.push(f.id);
  const u = g.units.find((x) => x.id === f.unit);
  const ok = applyOrder(g, side, { kind: 'fire', unitId: f.unit, to: f.to, shell: f.shell, rounds: f.rounds }, true);
  report(g, ok ? 'firePlan' : 'firePlanFail', { name: f.name, unit: u?.name ?? '' }, side, { x: f.to[0], y: f.to[1] });
  return ok;
}

function firePlans(g: GameState, vis: Record<Side, Set<string>>) {
  for (const side of ['b', 'r'] as Side[]) {
    for (const f of firesOf(g.scenario, side)) {
      const { trigger } = f;
      if (trigger.kind === 'manual' || g.fired.includes(f.id)) continue;
      const due = trigger.kind === 'time' ? g.t >= trigger.at * 60
        : g.units.some((e) => vis[side].has(e.id) && Math.hypot(e.x - f.to[0], e.y - f.to[1]) <= trigger.r);
      // pooleli tuleülesannet ei katkestata
      if (due && !g.units.some((u) => u.id === f.unit && u.fire && !u.fire.auto)) startFireTask(g, side, f);
    }
  }
}

export function setPath(g: GameState, u: Unit, to: Pt): boolean {
  // arvuti juhitav vastane valib tee oma lehe järgi: mis teid ja maastikku ta eelistab või väldib (doctrine.ts)
  // jalavägi eelistab metsa ja muud varju lagedale (path.ts footCost)
  const own = routeOf(g, u), ter = g.scenario.terrain, cost = onFoot(u) ? footCost(ter, u.pace === 'fast', own) : trackMove(g.weather, u.type) < 1 ? wetTrackCost(ter, own) : own;
  const p = (cost && findPath(ter, u.type, [u.x, u.y], to, 1_000_000, cost)) || findPath(ter, u.type, [u.x, u.y], to);
  if (!p) { u.path = []; return false; }
  u.path = p;
  return true;
}

/** Milliseid vastase üksusi antud pool praegu näeb. */
export function visibleTo(g: GameState, side: Side): Set<string> {
  const seen = new Set<string>();
  const ter = g.scenario.terrain;
  const light = lightAt(g.scenario, g.t), vf = visionFactor(light);
  const mine = g.units.filter((u) => u.side === side);
  for (const e of g.units) {
    if (e.side === side) continue;
    let k = CONCEAL[terrainAt(ter, e.x, e.y)] ?? 1;
    // suuliek ja laskmise heli paljastavad ka pimedas
    if (e.firing) k = Math.max(k, 0.9 * Math.max(1, 0.6 / vf)) * 1.6;
    else if (e.path.length) k *= PACE[e.pace].conceal;
    else k *= 1 - 0.3 * Math.min(1, e.dug) - 0.1 * Math.max(0, e.dug - 1);
    // luuredroon näeb ülalt, maastik seda ei takista, puud ja suits aga küll
    if (g.drones.some((d) => d.side === side && d.kind === 'isr' && dist(d, e) <= ISR_SEE * Math.min(1.2, k) * (0.6 + 0.4 * light))
      && !g.smokes.some((s) => dist(s, e) < s.r)) { seen.add(e.id); continue; }
    for (const u of mine) {
      if (dist(u, e) > spotRange(UNITS[u.type].vision, light, g.weather, k)) continue;
      if (g.smokes.length && throughSmoke(g.smokes, u.x, u.y, e.x, e.y)) continue;
      if (!lineOfSight(ter, u.x, u.y, e.x, e.y)) continue;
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
  move(g, dt);
  markLeft(g);
  // tuul viib suitsu edasi
  const [sx, sy] = smokeDrift(g.weather);
  g.smokes = g.smokes.filter((s) => s.until > g.t);
  for (const s of g.smokes) { s.x += sx * dt; s.y += sy * dt; }
  const vis = { b: visibleTo(g, 'b'), r: visibleTo(g, 'r') };
  updateContacts(g, vis);
  runMissions(g, vis);
  runRides(g, vis);
  firePlans(g, vis);
  for (const s of ['b', 'r'] as Side[]) discover(g, s);
  const dmg: Hits = new Map();
  flyDrones(g, dt, vis, dmg);
  minefields(g, dt, dmg);
  directFire(g, dt, vis, dmg);
  indirectFire(g, dmg);
  applyDamage(g, dt, dmg, vis);
  assessDamage(g);
  trackFights(g);
  holdObjectives(g, dt);

  if (g.ai.length || g.auto.length || g.units.some((u) => u.mode !== 'manual')) {
    // vastase tase määrab ainult arvuti juhitava poole mõtlemise sageduse; mängija poole üksused mõtlevad keskmise sammuga
    g.aiTimer -= dt;
    g.ownTimer = (g.ownTimer ?? 0) - dt;
    const enemyTurn = g.aiTimer <= 0, ownTurn = g.ownTimer <= 0;
    if (enemyTurn) g.aiTimer = thinkInterval(g.scenario.aiLevel);
    if (ownTurn) g.ownTimer = thinkInterval('normal');
    if (enemyTurn || ownTurn) {
      for (const s of ['b', 'r'] as Side[]) {
        if (!(g.ai.includes(s) ? enemyTurn : ownTurn)) continue;
        const all = g.ai.includes(s);
        // määratud käitumisega üksus täidab enne mängija viimase käsu ja jätkab siis ise
        const units = g.units.filter((u) => u.side === s && !drilling(g, u) && (all || g.auto.includes(u.id) ? u.manualUntil <= g.t
          : (!u.mission || u.mission.done) && u.mode !== 'manual' && !u.fire && (u.manualUntil <= g.t || (!u.path.length && !u.route.length))));
        if (units.length) runAI(g, s, units, vis[s]);
      }
    }
  }
  checkOver(g);
}

// --- Ajakiirus ja ajahüpe ---

/** Mängu kiirused: 1 on reaalaeg. */
export const SPEEDS = [1, 1.5, 2, 3, 5, 10, 30];
export const JUMP_MINUTES = [15, 60, 120, 180];
/** Ettekanded, mille peale ajahüpe peatub, et mängija saaks reageerida. */
const STOP_JUMP: EventCode[] = ['contact', 'underFire', 'losses', 'vehicleHit', 'damage', 'drill', 'ambush', 'lost', 'captured', 'mines', 'fallBack', 'firePlan', 'firePlanFail', 'noRoute', 'over'];
/** Need peatavad hüppe iga kord. */
const STOP_ALWAYS: EventCode[] = ['lost', 'captured', 'over'];
/** Sama liiki uudis samalt poolelt ei peata hüpet uuesti nii kaua (s), ükskõik millise üksuse kohta see on. */
export const HALT_GAP = 300;

/** Uudise liik: tule alla sattumine ja kaotusteta tabamus on üks liik, langenud või viga saanud masin teine. Iga vastase tüüp on omaette uudis. */
function newsKey(e: GameEvent): string {
  const kind = e.code === 'underFire' || (e.code === 'damage' && !e.p.lost) ? 'fire' : e.code === 'losses' || e.code === 'vehicleHit' || e.code === 'damage' ? 'loss' : e.code;
  const what = kind === 'fire' || kind === 'loss' ? '' : kind === 'contact' ? e.p.type : `${e.p.unit ?? ''}/${e.p.name ?? ''}`;
  return [e.to ?? '', kind, what].join('|');
}

/** Kas sündmuste `after` järel tulnud ettekannete seas on midagi, mille peale hüpe peatub. Jätab peatumise põhjused meelde. */
function halts(g: GameState, after: number, sides: Side[]): boolean {
  const news = g.events.filter((e) => e.n > after && STOP_JUMP.includes(e.code) && (!e.to || sides.includes(e.to)));
  const fresh = news.filter((e) => STOP_ALWAYS.includes(e.code) || g.t - (g.halted?.[newsKey(e)] ?? -Infinity) >= HALT_GAP);
  // kestev tuli ja juba nähtud liiki vastane on uus uudis alles pärast vaikset vahet; kaotused peatavad iga HALT_GAP järel
  for (const e of news) if (g.halted && !fresh.includes(e) && !newsKey(e).includes('|loss|')) g.halted[newsKey(e)] = g.t;
  if (!fresh.length) return false;
  g.halted = Object.fromEntries(Object.entries(g.halted ?? {}).filter(([, t]) => g.t - t < HALT_GAP));
  for (const e of fresh) g.halted[newsKey(e)] = g.t;
  return true;
}

/**
 * Arvutab mängu edasi ajani `until`, kõige rohkem `budgetMs` millisekundit korraga, et server jõuaks ka teisi mänge teenindada.
 * Peatub olulise uue sündmuse peale, mida mõni antud pooltest näeb (sama uudis ei peata kohe uuesti). Tagastab true, kui hüpe on lõppenud.
 * `stop` = false: sündmused hüpet ei peata (mängija lülitas peatumise välja), ainult mängu lõpp.
 * `onStep` kutsutakse iga sammu järel (järelarutelu salvestamiseks).
 */
export function jump(g: GameState, until: number, sides: Side[], budgetMs = 50, onStep?: () => void, stop = true): boolean {
  const end = Date.now() + budgetMs;
  do {
    if (g.over || g.t >= until) return true;
    const n = g.eventN;
    step(g);
    onStep?.();
    if (stop && g.eventN > n && halts(g, n, sides)) return true;
  } while (Date.now() < end);
  return false;
}

function move(g: GameState, dt: number) {
  const ter = g.scenario.terrain;
  // sama punkti sattunud üksused lähevad ise lahku; kohalejõudmise ettekannet sellest ei tehta
  const tidy = Math.floor(g.t / 5) !== Math.floor((g.t - dt) / 5);
  for (const u of g.units) {
    const aside = tidy && u.supp < PINNED ? stepAside(g, u) : null;
    if (aside && setPath(g, u, aside)) u.said.arrived = g.t + 60;
    const moving = u.path.length > 0 || u.route.length > 0;
    if (!u.path.length && u.route.length) setPath(g, u, u.route.shift()!);
    // teekonna lõpus seisab juba oma üksus: minnakse tema kõrvale
    const other = betterEnd(g, u);
    if (other) setPath(g, u, other);
    stepFormation(u, dt);
    if (!u.path.length) {
      if (digIn(g, u, dt)) say(g, u, 'dugIn', 0, { dug: Math.floor(u.dug) });
      continue;
    }
    if (u.supp >= PINNED) continue;
    u.dug = 0;
    if (isArmor(u)) u.face = Math.atan2(u.path[0][1] - u.y, u.path[0][0] - u.x);
    const spec = UNITS[u.type];
    let left = spec.speed * dt * PACE[u.pace].speed * (u.hp < 40 ? 0.7 : 1) * (1 - 0.7 * (u.supp / 100)) * obstacleAt(g, u) * followPace(g, u)
      * (u.type === 'boat' ? 1 : weatherMove(g.weather, isRoad(terrainAt(ter, u.x, u.y)) && terrainAt(ter, u.x, u.y) !== Terrain.track));
    while (left > 0 && u.path.length) {
      const [tx, ty] = u.path[0];
      const here = terrainAt(ter, u.x, u.y);
      const mul = Math.max(0.05, speedsOn(ter, u.type)[here] || 0.05);
      const d = Math.hypot(tx - u.x, ty - u.y);
      const can = left * mul * climb(ter, u, tx, ty, d) * (here === Terrain.track ? trackMove(g.weather, u.type) : 1);
      if (d <= can) {
        u.x = tx; u.y = ty; u.path.shift(); left -= d / (can / left);
      } else {
        const nx = u.x + ((tx - u.x) / d) * can, ny = u.y + ((ty - u.y) / d) * can;
        // metsa paigutatud sõiduk saab sealt aeglaselt välja, aga mujalt metsa ei sõida
        if (canEnter(u.type, terrainAt(ter, nx, ny), ter) || !canEnter(u.type, here, ter)) { u.x = nx; u.y = ny; }
        else { u.path = []; }
        left = 0;
      }
    }
    if (moving && !u.path.length && !u.route.length) say(g, u, 'arrived', 30);
  }
}

/** Ülesmäge minnakse aeglasemalt: 10% tõusul umbes veerandi võrra. Tõus loetakse järgmise 50 meetri pealt. */
function climb(ter: Scenario['terrain'], u: Unit, tx: number, ty: number, d: number): number {
  if (!ter.elev || d < 5 || u.type === 'boat') return 1;
  const k = Math.min(1, 50 / d), up = heightAt(ter, u.x + (tx - u.x) * k, u.y + (ty - u.y) * k) - heightAt(ter, u.x, u.y);
  return Math.max(0.4, 1 - 2.5 * Math.max(0, up / (d * k)));
}

function updateContacts(g: GameState, vis: Record<Side, Set<string>>) {
  for (const side of ['b', 'r'] as Side[]) {
    const list = g.contacts[side];
    for (const id of vis[side]) {
      const e = g.units.find((x) => x.id === id)!;
      const old = list.find((c) => c.id === id);
      if (!old || g.t - old.t > TRACK_GAP) {
        const own = g.units.filter((x) => x.side === side).sort((a, b) => dist(a, e) - dist(b, e))[0];
        report(g, 'contact', { unit: own.name, type: e.type, dist: Math.round(dist(own, e) / 10) * 10, dir: bearing(own, e) }, side, e);
      }
      if (old) { if (g.t - old.t > TRACK_GAP) old.since = g.t; old.x = e.x; old.y = e.y; old.t = g.t; }
      else list.push({ id, type: e.type, x: e.x, y: e.y, t: g.t, since: g.t });
    }
    g.contacts[side] = list.filter((c) => g.t - c.t < CONTACT_TTL);
  }
}

/** Nii suur osa kaotustest jääb alles, kui lastakse efektiivsest kaugusest kaugemale (häiriv tuli). */
const FAR_HURT = 0.1;

function directFire(g: GameState, dt: number, vis: Record<Side, Set<string>>, dmg: Hits) {
  const ter = g.scenario.terrain;
  const aim = 0.5 + 0.5 * lightAt(g.scenario, g.t);
  const attackers = new Map<string, string[]>();
  g.shots = [];
  for (const u of g.units) u.firing = false;
  for (const u of g.units) {
    const spec = specOf(g.scenario, u.type), reach = gunReach(u, Math.max(spec.range, spec.far ?? 0)), anti = antiTank(u)?.reach ?? 0;
    // kaartult laskmise ajal see relv otse ei lase
    if (spec.indirect || u.fire || u.roe === 'hold' || u.ammo <= 0) continue;
    let best: Unit | null = null, bd = Infinity;
    for (const e of g.units) {
      if (e.side === u.side || !vis[u.side].has(e.id)) continue;
      const d = dist(u, e);
      if (d > (isArmor(e) ? Math.max(reach, anti) : reach) || d < spec.minRange || d >= bd) continue;
      // enesekaitse: ainult ründaja või vahetus läheduses olev vastane
      if (u.roe === 'return' && d > 100 && !u.attackedBy.includes(e.id)) continue;
      if (throughSmoke(g.smokes, u.x, u.y, e.x, e.y) || !lineOfSight(ter, u.x, u.y, e.x, e.y)) continue;
      bd = d; best = e;
    }
    if (!best || liesInWait(g, u, best, vis)) continue;
    const t = best;
    u.firing = true;
    g.shots.push({ from: u.id, to: t.id });
    attackers.set(t.id, [...(attackers.get(t.id) ?? []), u.id]);
    useAmmo(g, u, dt);
    const arms = armsOf(g.scenario, u.type);
    let k = aim * coverAt(ter, t, arms.trees / 100) * Math.min(protection(t.dug, 'direct', arms.dug / 100), shelterAt(g, t)) * PACE[t.path.length ? t.pace : 'normal'].hurt;
    k *= armorFactor(g, u, t, bd) * oddsFactor(g, u, t);
    // paigal olev soomuk pöörab esikülje sihtmärgi poole, umbes 10 kraadi sekundis
    if (isArmor(u) && !u.path.length) {
      const want = Math.atan2(t.y - u.y, t.x - u.x), turn = norm(want - (u.face ?? want));
      u.face = norm((u.face ?? want) + clamp(turn, -0.17 * dt, 0.17 * dt));
    }
    // kaugusest langeb täpsus
    const at = isArmor(t) ? antiTank(u, bd) : null, hard = !!at?.power, far = hard ? Math.max(spec.range, anti) : gunReach(u, spec.range);
    k *= 1 - 0.5 * Math.min(1, bd / (hard ? far : spec.range));
    // soomuki vastu loeb tankitõrjerelvade arv, muidu elus meeste relvad, mis nii kaugele ulatuvad
    const power = shareOf(u) * (hard ? at!.power : bd > far ? gunFactor(u) : gunFactor(u, bd, spec.range)) * spec.firepower * (0.4 + 0.6 * (u.hp / 100)) * (1 - 0.7 * (u.supp / 100));
    // sama tuli teeb väiksemale meeskonnale protsentides suurema kahju (sama palju mehi)
    hurt(dmg, t, 'direct', ((bd > far ? FAR_HURT : 1) * power * (arms.effect / 100) * dt * k * (0.75 + 0.5 * random(g))) / shareOf(t));
    suppress(g, t, power * dt * k * 9 * (arms.harass / 100));
  }
  for (const u of g.units) u.attackedBy = attackers.get(u.id) ?? [];
}

/** Võõral miiniväljal liikuja võib igal hetkel miinile astuda. */
function minefields(g: GameState, dt: number, dmg: Hits) {
  for (const u of g.units) {
    if (!u.path.length || !onMines(g, u) || random(g) > 0.06 * dt) continue;
    hurt(dmg, u, 'mine', 14 / shareOf(u));
    suppress(g, u, 30);
    say(g, u, 'mines', 60);
  }
}

/** Kui palju kahjust sihtmärgini jõuab: metsas relva enda väärtus, mujal maastiku oma. */
function coverAt(ter: Scenario['terrain'], t: Unit, trees = COVER[Terrain.forest] as number): number {
  const cls = terrainAt(ter, t.x, t.y);
  return cls === Terrain.forest ? trees : COVER[cls] ?? 1;
}

function useAmmo(g: GameState, u: Unit, seconds: number) {
  const before = u.ammo;
  u.ammo = Math.max(0, u.ammo - (100 * seconds) / UNITS[u.type].ammoTime);
  u.used = (u.used ?? 0) + before - u.ammo;
  if (before > 0 && u.ammo <= 0) say(g, u, 'ammoOut', 300);
  else if (before > 25 && u.ammo <= 25) say(g, u, 'ammoLow', 300);
}

export function suppress(g: GameState, u: Unit, amount: number) {
  const before = u.supp;
  u.supp = Math.min(100, u.supp + amount * (UNITS[u.type].armored ? 0.3 : 1));
  if (g.t - u.hitAt > 60) say(g, u, 'underFire', 120);
  u.hitAt = g.t;
  if (before < PINNED && u.supp >= PINNED) say(g, u, 'pinned', 90);
}

/** Kaudtuli algab ainult käsu, tuleplaani või arvuti ülema tulekutse peale (fires.ts), mitte vaba tule reegli järgi.
 * Miinipildujad: lasud, lendavad mürsud ja plahvatused. Mürsk teeb kahju kõigile, ka omadele. */
function indirectFire(g: GameState, dmg: Hits) {
  const ter = g.scenario.terrain;
  for (const u of g.units) {
    const gun = UNITS[u.type].gun;
    if (!gun) continue;
    const f = u.fire;
    if (!f || f.next > g.t || u.supp >= PINNED) continue;
    u.firing = true;
    // kui keegi omadest näeb sihtkohta, on tuli korrigeeritud ja täpsem
    const spotted = g.units.some((x) => x.side === u.side && x.id !== u.id
      && Math.hypot(x.x - f.x, x.y - f.y) < seeRange(UNITS[x.type].vision, lightAt(g.scenario, g.t), g.weather)
      && lineOfSight(ter, x.x, x.y, f.x, f.y));
    const spread = gun.spread * (spotted ? 1 : 2.3) * windSpread(g.weather);
    const a = random(g) * Math.PI * 2, r = spread * Math.sqrt(random(g)) * 1.4;
    const arms = armsOf(g.scenario, u.type);
    g.rounds.push({ x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, at: g.t + gun.flight, side: u.side, from: u.id, shell: f.shell, r: arms.area, dmg: (gun.dmg * arms.effect) / 100,
      trees: arms.trees / 100, dug: (f.shell === 'air' ? arms.air : arms.dug) / 100, harass: arms.harass / 100 });
    useAmmo(g, u, gun.interval);
    f.rounds--;
    f.next = g.t + gun.interval;
    if (f.rounds <= 0 || u.ammo <= 0) { u.fire = null; if (!f.auto) say(g, u, 'fireDone'); }
  }
  for (const s of g.rounds) {
    if (s.at > g.t || s.at <= g.t - TICK) continue;
    if (s.shell === 'smoke') { g.smokes.push({ x: s.x, y: s.y, r: SMOKE_RADIUS, until: g.t + SMOKE_TIME * smokeFactor(g.weather) }); continue; }
    noteBlast(g, s.side, s.x, s.y);
    const blast = s.r ?? BLAST_RADIUS;
    for (const u of g.units) {
      const d = dist(u, s);
      if (d > blast * 1.5) continue;
      const near = Math.max(0, 1 - d / blast);
      const k = coverAt(ter, u, s.trees) * Math.min(protection(u.dug, 'indirect', s.dug), shelterAt(g, u)) * (UNITS[u.type].armored ? 0.4 : 1);
      if (near > 0) hurt(dmg, u, 'indirect', (s.dmg ?? BLAST_DAMAGE) * near * k, s.from);
      // sügavamal kaevikus surub tuli vähem maha
      suppress(g, u, (12 + 25 * near) * (1 - 0.2 * Math.max(0, u.dug - 1)) * (s.harass ?? 1));
    }
  }
  g.rounds = g.rounds.filter((s) => s.at > g.t - BLAST_SHOW);
}

function applyDamage(g: GameState, dt: number, dmg: Hits, vis: Record<Side, Set<string>>) {
  for (const u of g.units) {
    const before = u.hp, menBefore = men(u);
    u.hp -= hitTotal(dmg, u.id);
    shareCargoDamage(g, u, hitTotal(dmg, u.id), dmg);
    noteDamage(g, u, dmg, menBefore, vis[otherSide(u.side)].has(u.id));
    const quiet = g.t - u.hitAt;
    if (quiet > 3) u.supp = Math.max(0, u.supp - (quiet > 10 ? 3 : 1) * dt);
    const crossed = [75, 50, 25].filter((lim) => before > lim && u.hp <= lim);
    if (crossed.length && u.hp > 0) {
      // kas eelmise piiriga võrreldes on mehi vähem; kui ei ole, sai viga ainult masin
      if (men(u) < men({ hp: crossed[0] + 25, strength: u.strength })) say(g, u, 'losses', 0, { left: men(u), of: u.strength! });
      else if (!UNITS[u.type].dismounted) say(g, u, 'vehicleHit', 0, { hp: Math.round(u.hp) });
    }
    // laskemoona saab juurde algkohas, kui on rahulik
    if ((u.ammo < 100 || u.smoke < maxSmoke(u.type, shareOf(u))) && !u.path.length && quiet > 60 && !u.firing
      && Math.hypot(u.x - u.home[0], u.y - u.home[1]) <= RESUPPLY_RADIUS) {
      // täiendamise kiirus ja varu sõltuvad relvastusest; ilma varuta laskemoona juurde ei tule
      const arms = armsOf(g.scenario, u.type), left = u.dos ?? arms.dos;
      // mitu päevanormi (DOS) läheb ühe täis laskemoonavaru täitmiseks
      const cost = loadOf(u.type) / arms.norm;
      const add = Math.min(100 - u.ammo, (left / cost) * 100, (100 * dt) / (60 * arms.refill));
      u.ammo = 100 - (u.ammo + add) < 1e-6 ? 100 : u.ammo + add;
      u.dos = Math.max(0, left - (add / 100) * cost);
      if (u.ammo >= 100) { u.smoke = maxSmoke(u.type, shareOf(u)); say(g, u, 'resupplied'); }
    }
  }
  const drivers: Unit[] = [];
  for (const u of g.units) {
    if (u.hp > 0) continue;
    const foe = otherSide(u.side), driver = driverOut(g, u);
    if (driver) drivers.push(driver);
    // pääsenud juhi eest punkte ei saa: masin on juba arvestatud
    if (!u.part?.crew) g.kills[foe] += shareOf(u);
    g.dead.push({ id: u.id, side: u.side, type: u.type, name: u.name, t: g.t, strength: u.strength! - (driver ? 1 : 0), ...(u.part ? { part: u.part } : {}) });
    report(g, 'lost', { unit: u.name }, u.side, u);
    // vastane saab teada ainult siis, kui ta seda näeb
    if (vis[foe].has(u.id)) {
      report(g, 'killed', { type: u.type }, foe, u);
      g.contacts[foe] = g.contacts[foe].filter((c) => c.id !== u.id);
    }
  }
  // hävinud masinast pääsevad ellujäänud välja
  const out = g.units.flatMap((u) => (u.hp <= 0 && u.cargo?.length ? bailOut(g, u, dmg) : []));
  g.units = [...g.units.filter((u) => u.hp > 0), ...out, ...drivers];
}

/** Mitu meest on üksusest alles. */
export const men = (u: { hp: number; strength?: number }) => Math.max(0, Math.ceil(((u.strength ?? 0) * u.hp) / 100));

/**
 * Eesmärk on selle poole käes, kes on seal üksi. Kui kohal on mõlemad, läheb see üle poolele, kelle ülekaal on kestnud CAPTURE_TIME:
 * vaja on sama ülekaalu mis kaitstud positsiooni ründamisel (odds.ts), aga vähemalt kahekordset, et eesmärk edasi-tagasi ei käiks.
 */
function holdObjectives(g: GameState, dt: number) {
  const need = Math.max(2, (g.scenario.odds ?? ODDS_DEFAULTS).need);
  for (const o of g.scenario.objectives) {
    const at = g.units.filter((u) => u.type !== 'boat' && !u.part?.crew && dist(u, o) <= CONTROL_RADIUS);
    const b = at.some((u) => u.side === 'b'), r = at.some((u) => u.side === 'r');
    const prev = g.control[o.id];
    if (b && !r) g.control[o.id] = 'b';
    else if (r && !b) g.control[o.id] = 'r';
    const force = (s: Side) => at.reduce((n, u) => n + (u.side === s ? strengthOf(u) : 0), 0), fb = b && r ? force('b') : 0, fr = b && r ? force('r') : 0;
    const top: Side | null = fb > 0 && fb >= fr * need ? 'b' : fr > 0 && fr >= fb * need ? 'r' : null;
    if (!top || top === prev) delete g.press?.[o.id];
    else {
      const p = g.press?.[o.id], t = (p?.side === top ? p.t : 0) + dt;
      (g.press ??= {})[o.id] = { side: top, t };
      if (t >= CAPTURE_TIME) { g.control[o.id] = top; delete g.press[o.id]; }
    }
    const now = g.control[o.id];
    if (now && now !== prev) report(g, 'captured', { side: now, name: o.name }, undefined, o);
    if (now) g.score[now] += (o.value / 60) * dt;
  }
}

/** Ajapiirangut ei ole: mäng kestab, kuni ühe poole üksused on hävitatud või mängu juht selle lõpetab (endGame). */
function checkOver(g: GameState) {
  const nb = g.units.some((u) => u.side === 'b' && !u.part?.crew), nr = g.units.some((u) => u.side === 'r' && !u.part?.crew);
  if (!nb || !nr) {
    g.over = { winner: nb ? 'b' : nr ? 'r' : null, reason: 'destroyed' };
    report(g, 'over', { b: totalScore(g, 'b'), r: totalScore(g, 'r'), reason: g.over.reason });
  }
}

// --- Admini korrektuurid: mäng on pausil ja admin parandab ühe üksuse asukohta, seisu või võtab selle mängust välja ---

export interface Fix { unitId: string; to?: Pt; /** Elujõud ja laskemoon protsentides. */ hp?: number; ammo?: number; /** Üksus võetakse mängust välja (kaotuseks ega punktideks ei loeta). */ out?: boolean }
/** Tagastab, kas midagi muutus. Üksuse enda pool saab muudatuse kohta ettekande. */
export function fixUnit(g: GameState, f: Fix): boolean {
  const u = g.units.find((x) => x.id === f.unitId);
  if (!u || g.over) return false;
  if (f.out) {
    if (g.units.filter((x) => x.side === u.side).length < 2) return false;
    g.units = g.units.filter((x) => x !== u);
    for (const s of ['b', 'r'] as Side[]) g.contacts[s] = g.contacts[s].filter((c) => c.id !== u.id);
    report(g, 'fixedOut', { unit: u.name }, u.side, u);
    return true;
  }
  if (f.to) {
    const x = Math.max(0, Math.min(g.scenario.width, f.to[0])), y = Math.max(0, Math.min(g.scenario.height, f.to[1]));
    // uues kohas algab kõik puhtalt lehelt: vana teekond, tuleülesanne ja kaevik jäävad maha
    if (dist(u, { x, y }) > 1) Object.assign(u, { x, y, path: [], route: [], fire: null, dug: 0 }), delete u.mission, delete u.fight, delete u.boardTo, delete u.drop, delete u.ring;
  }
  if (f.hp !== undefined) u.hp = Math.max(1, Math.min(100, f.hp));
  if (f.ammo !== undefined) u.ammo = Math.max(0, Math.min(100, f.ammo));
  report(g, 'fixed', { unit: u.name }, u.side, u);
  return true;
}

/** Lõpetab lahingu (mängu juhi otsus): võidab see, kellel on praegu rohkem punkte. */
export function endGame(g: GameState) {
  if (g.over) return;
  const b = totalScore(g, 'b'), r = totalScore(g, 'r');
  g.over = { winner: b > r ? 'b' : r > b ? 'r' : null, reason: 'ended' };
  report(g, 'over', { b, r, reason: 'ended' });
}

/** Ilmakaar 0–7 (põhi, kirre, ida ...). */
function bearing(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return Math.round(((deg + 360) % 360) / 45) % 8;
}

export function totalScore(g: GameState, s: Side): number {
  return Math.round(g.score[s] + g.kills[s] * KILL_POINTS);
}

/** Üks üksus mängija vaates. Käske ja seisundi üksikasju näeb ainult oma poole üksustel. */
export interface UnitView {
  /** Ainult oma üksusel: vaatlussuund (tuhandikes) ja võitlejate kohad. Vastasele seda ei saadeta. */
  watch?: number;
  posts?: Record<number, Post>;
  looks?: Record<number, number>;
  id: string;
  side: Side;
  type: Unit['type'];
  name: string;
  x: number;
  y: number;
  hp: number;
  strength: number;
  firing?: boolean;
  roe?: Unit['roe'];
  pace?: Unit['pace'];
  mode?: Mode;
  path?: Pt[];
  route?: Pt[];
  smoke?: number;
  supp?: number;
  ammo?: number;
  /** Järelejäänud päevavarud kümnendiku täpsusega, korrutatud kümnega (server saadab täisarve). */
  dos10?: number;
  /** Mängu algusest kulutatud laskemoon protsentides ühest täis varust. */
  used?: number;
  /** Kaevumine 0–300: iga täis sada on üks tase. */
  dug?: number;
  digTo?: DigLevel;
  drones?: DroneKit;
  /** Mitme sekundi pärast on luuredrooni aku laetud. */
  isrIn?: number;
  fire?: { x: number; y: number; shell: string; rounds: number } | null;
  /** Üksus on kaeviku, punkri või tugipunkti varjes. */
  shelter?: boolean;
  /** Oma üksus sai viimaste sekunditega tuld, ka siis, kui tulistajat ei näe. */
  hit?: boolean;
  /** Seda üksust juhib praegu arvuti. */
  auto?: boolean;
  /** Jagunenud jao meeskond. */
  part?: TeamPart;
  mission?: Pick<Mission, 'kind' | 'to' | 'done'>;
  /** Kelle alla üksus on ajutiselt antud (struktuurisõlm). */
  att?: string;
  /** Kes on masina peal (ainult oma üksusel). */
  cargo?: { id: string; name: string; men: number }[];
  /** Jao masinat juhtivad võitlejad: nad on masinas. */
  drivers?: number[];
  /** Masin, mille peale üksus on teel; kas peal olijad tulevad sihtkohas ise maha; kas jagu on ringkaitses. */
  boardTo?: string;
  drop?: true;
  ring?: true;
  /** Autol on liivakotid. */
  bags?: true;
}

export interface SideSummary { units: number; unitsLost: number; men: number; menLost: number; score: number }

/**
 * Mängu seis ühe poole vaatest: oma üksused täielikult, vastase omad ainult siis, kui neid nähakse,
 * ja ilma nende käskudeta. Server saadab mängijale ainult selle, nii et udu ei saa petta.
 */
export interface SideView {
  t: number;
  side: Side;
  weather: Weather;
  /** Juba käivitunud oma tuletoetuse ülesanded. */
  fired: string[];
  units: UnitView[];
  /** Vastase üksused, mida praegu ei näe, viimati nähtud kohas. */
  contacts: Contact[];
  smokes: { x: number; y: number; r: number }[];
  /** Oma droonid ja lähedal kuuldud vastase droonid. */
  drones: { id: string; side: Side; kind: Drone['kind']; from?: string; x: number; y: number; to?: Pt; back?: boolean; left?: number; drops?: number }[];
  /** Mõlema poole kahjude loend, ainult pärast mängu lõppu. */
  damage?: DamageEntry[];
  /** Kuuldud, aga nägemata vastane: ainult ligikaudne koht. */
  sounds: Sound[];
  vision: Vision;
  /** Vastase kaitserajatised, mille oma pool on leidnud. */
  works: Graphic[];
  /** Plahvatused, mis on praegu näha või kuulda, ja oma lendavad mürsud (`eta` sekundit maandumiseni). `heard`: ainult kuuldud, koht on ligikaudne. */
  blasts: { x: number; y: number; eta: number; heard?: boolean }[];
  control: Record<string, Side | null>;
  score: Record<Side, number>;
  /** Jooksev kaotuste arvestus: oma pool täpselt, vastast siin ei ole (admin näeb mõlemat). */
  tally?: Partial<Record<Side, SideSummary>>;
  shots: { from: string; to: string }[];
  /** Ettekanded pärast `eventsAfter` numbrit. */
  events: GameEvent[];
  over: GameState['over'];
  /** Mõlema poole kokkuvõte, ainult pärast mängu lõppu. */
  summary?: Record<Side, SideSummary>;
  /** Admin on udu välja lülitanud: vastase asukohad on näha, aga mitte tema käsud. */
  noFog?: boolean;
  /** Kõik üksused on nähtavad täies detailis, udu pole (admini vaade ja lõppenud mäng). */
  all?: boolean;
}

// --- Kuulmine: mootor ja tulistamine on kuulda ka siis, kui vastast ei näe ---

/** Ratasmasin, roomikmasin, jalaväe sammud või tulistamine. */
export type SoundKind = 'engine' | 'tracks' | 'steps' | 'fire';
export interface Sound { kind: SoundKind; x: number; y: number }
/** Kui kaugele kostab heli vaikse ilmaga (meetrites). */
export const HEAR: Record<SoundKind, number> = { engine: 800, tracks: 1200, steps: 90, fire: 2000 };
/** Jalavägi: joostes kostab kaugemale, hiilides peaaegu mitte. Hiilival masinal on kuulda pool kaugust. */
const STEP_PACE: Record<Unit['pace'], number> = { fast: 1.6, normal: 1, stealth: 0.3 };
const TRACKED: UnitType[] = ['cv90', 'mtlb', 'bmd2', 'tank', 'nona', 'spg'];
/** Kuuldud koha täpsus: ruudu keskpunkt, sest kõrvaga täpset kohta ei määra. Samme kuuleb lähedalt, seega täpsemalt. */
const hearGrid = (k: SoundKind) => (k === 'steps' ? 50 : 200);

/** Vastase üksused, mida pool praegu kuuleb. `id` on ainult mootori jaoks, mängijale seda ei saadeta. */
export function heardBy(g: GameState, side: Side): (Sound & { id: string })[] {
  // tuul ja tugev sadu summutavad heli
  const k = Math.max(0.4, 1 - g.weather.wind / 40 - g.weather.intensity * 0.08), own = g.units.filter((u) => u.side === side);
  const mid = (v: number, grid: number) => (Math.floor(v / grid) + 0.5) * grid;
  return g.units.flatMap((u) => {
    if (u.side === side) return [];
    const spec = UNITS[u.type], foot = spec.dismounted || (spec.indirect && spec.speed < 4), moving = u.path.length > 0 && u.supp < PINNED;
    const kind: SoundKind | null = u.firing ? 'fire' : !moving ? null : foot ? 'steps' : TRACKED.includes(u.type) ? 'tracks' : 'engine';
    if (!kind) return [];
    const range = HEAR[kind] * k * (kind === 'steps' ? STEP_PACE[u.pace] : kind !== 'fire' && u.pace === 'stealth' ? 0.5 : 1), grid = hearGrid(kind);
    return own.some((o) => dist(o, u) <= range) ? [{ id: u.id, kind, x: mid(u.x, grid), y: mid(u.y, grid) }] : [];
  });
}

/** Kui kaugele kostab plahvatus vaikse ilmaga (meetrites). */
const HEAR_BLAST = 6000;
/** Enda mürsud on teada täpselt. Vastase plahvatuse täpset kohta teab pool ainult siis, kui keegi seda näeb või on selle mõju all, muidu on see kuulda ligikaudses kohas. */
function blastsFor(g: GameState, side: Side, all: boolean, hear: boolean): SideView['blasts'] {
  const live = g.rounds.filter((s) => s.shell !== 'smoke' && (s.at <= g.t || all || s.side === side)), own = g.units.filter((u) => u.side === side);
  const light = lightAt(g.scenario, g.t), reach = HEAR_BLAST * Math.max(0.4, 1 - g.weather.wind / 40 - g.weather.intensity * 0.08), mid = (v: number) => (Math.floor(v / 200) + 0.5) * 200;
  return live.flatMap((s): SideView['blasts'] => {
    const eta = Math.max(0, Math.ceil(s.at - g.t));
    if (all || s.side === side || own.some((u) => { const d = dist(u, s); return d <= (s.r ?? BLAST_RADIUS) * 1.5 || (d <= seeRange(UNITS[u.type].vision, light, g.weather) && lineOfSight(g.scenario.terrain, u.x, u.y, s.x, s.y)); })) return [{ x: s.x, y: s.y, eta }];
    return hear && own.some((u) => dist(u, s) <= reach) ? [{ x: mid(s.x), y: mid(s.y), eta, heard: true }] : [];
  });
}

function ownView(g: GameState, u: Unit): UnitView {
  return {
    id: u.id, side: u.side, type: u.type, name: u.name, x: u.x, y: u.y, hp: u.hp, strength: u.strength!, firing: u.firing,
    roe: u.roe, pace: u.pace, mode: u.mode, path: u.path, route: u.route, smoke: u.smoke, supp: Math.round(u.supp), ammo: Math.round(u.ammo), used: Math.round(u.used ?? 0), dos10: Math.round((u.dos ?? armsOf(g.scenario, u.type).dos) * 10),
    dug: Math.round(u.dug * 100), digTo: u.digTo,
    ...(u.drones ? { drones: u.drones, isrIn: Math.max(0, Math.ceil(u.isrReady - g.t)) } : {}),
    fire: u.fire ? { x: u.fire.x, y: u.fire.y, shell: u.fire.shell, rounds: u.fire.rounds } : null,
    shelter: shelterAt(g, u) < 1,
    ...(g.t - u.hitAt < BLAST_SHOW ? { hit: true } : {}),
    auto: u.manualUntil <= g.t && (g.ai.includes(u.side) || g.auto.includes(u.id)),
    ...(u.watch !== undefined ? { watch: u.watch } : {}), ...(u.posts ? { posts: u.posts } : {}), ...(u.looks ? { looks: u.looks } : {}),
    ...(u.part ? { part: u.part } : {}), ...(u.att ? { att: u.att } : {}),
    ...(u.mission ? { mission: { kind: u.mission.kind, to: u.mission.to, ...(u.mission.done ? { done: true } : {}) } } : {}),
    ...(u.cargo?.length ? { cargo: u.cargo.map((c) => ({ id: c.id, name: c.name, men: men(c) })) } : {}),
    ...(u.drivers ? { drivers: u.drivers } : {}), ...(u.boardTo ? { boardTo: u.boardTo } : {}), ...(u.drop ? { drop: true as const } : {}), ...(u.ring ? { ring: true as const } : {}), ...(u.bags ? { bags: true as const } : {}),
  };
}

function summary(g: GameState, s: Side): SideSummary {
  const alive = allUnits(g).filter((u) => u.side === s), dead = g.dead.filter((d) => d.side === s);
  // meeskonnad loetakse kokku üheks üksuseks; see on kaotatud, kui ükski meeskond pole alles
  const live = new Set(alive.filter((u) => !u.part?.crew).map(rootOf)), gone = new Set(dead.flatMap((d) => (d.id && !d.part?.crew && !live.has(rootOf({ id: d.id, part: d.part })) ? [rootOf({ id: d.id, part: d.part })] : [])));
  // vanemates salvestustes pole hävitatud üksuse id-d
  const old = dead.filter((d) => !d.id).length;
  const lostMen = dead.reduce((n, d) => n + d.strength, 0) + alive.reduce((n, u) => n + u.strength! - men(u), 0);
  const total = [...alive, ...dead].reduce((n, u) => n + u.strength!, 0);
  return { units: live.size + gone.size + old, unitsLost: gone.size + old, men: total, menLost: lostMen, score: totalScore(g, s) };
}

/** `vision` on nähtavus, mille järgi see vaade tehakse: tavaliselt mängu oma, adminil tema enda valitud. */
function build(g: GameState, side: Side, eventsAfter: number, all: boolean, vision: Vision = g.vision ?? 'memory'): SideView {
  const seen = all ? null : visibleTo(g, side);
  const units = g.units
    .filter((u) => !seen || vision === 'all' || u.side === side || seen.has(u.id))
    .map((u): UnitView => (!seen || u.side === side ? ownView(g, u) : {
      // nime asemel ainult tüüp ja tugevus on ligikaudne, sest vaatleja täpset seisu ei tea
      id: u.id, side: u.side, type: u.type, name: '', x: u.x, y: u.y, hp: Math.ceil(u.hp / 25) * 25, firing: u.firing, strength: UNITS[u.type].strength,
    }));
  const ids = new Set(units.map((u) => u.id));
  return {
    t: g.t,
    side,
    weather: g.weather,
    fired: all ? g.fired : g.fired.filter((id) => firesOf(g.scenario, side).some((f) => f.id === id)),
    units,
    contacts: all || vision === 'live' || vision === 'seen' ? [] : g.contacts[side].filter((c) => !ids.has(c.id)),
    drones: g.drones.filter((d) => all || d.side === side || g.units.some((u) => u.side === side && dist(u, d) <= DRONE_HEARD)).map((d) => (all || d.side === side
      ? { id: d.id, side: d.side, kind: d.kind, from: d.from, x: d.x, y: d.y, to: d.to, back: d.back, left: Math.max(0, Math.ceil((d.until - g.t) / 60)), drops: d.drops }
      : { id: d.id, side: d.side, kind: d.kind, x: d.x, y: d.y })),
    sounds: all || vision === 'all' || vision === 'seen' ? [] : heardBy(g, side).filter((x) => !ids.has(x.id)).map(({ kind, x, y }) => ({ kind, x, y })),
    vision: g.vision ?? 'memory',
    works: (g.scenario.graphics ?? []).filter((w) => !w.est && isWork(w.gtype) && w.color === otherSide(side) && (all || vision === 'all' || knows(g, side, w))),
    control: { ...g.control },
    // vastase üksuste kaotust võib mängija punktide järgi aimata, täpset seisu mitte
    score: { b: totalScore(g, 'b'), r: totalScore(g, 'r') },
    tally: all ? { b: summary(g, 'b'), r: summary(g, 'r') } : { [side]: summary(g, side) },
    shots: g.shots.filter((s) => ids.has(s.from) && ids.has(s.to)),
    smokes: g.smokes.map((s) => ({ x: s.x, y: s.y, r: s.r })),
    blasts: blastsFor(g, side, all || vision === 'all', vision !== 'seen'),
    events: g.events.filter((e) => e.n > eventsAfter && (all || !e.to || e.to === side)),
    over: g.over,
    ...(all ? { all: true } : {}),
    ...(vision === 'all' ? { noFog: true } : {}),
    ...(g.over ? { damage: all ? g.damage : ownDamage(g.damage, side, (id) => g.units.some((u) => u.id === id && u.side === side) || g.dead.some((d) => d.id === id && d.side === side)) } : {}),
    ...(g.over ? { summary: { b: summary(g, 'b'), r: summary(g, 'r') } } : {}),
  };
}

/** Kahjud, mida pool ise sai või tekitas; vastase üksuse nime ja kaevumist ei näidata. */
export const ownDamage = (list: DamageEntry[], side: Side, mine: (id: string) => boolean): DamageEntry[] =>
  list.filter((d) => d.side === side || (d.src !== undefined && mine(d.src))).map((d) => (d.side === side ? d : { ...d, name: '', dug: 0 }));

/** Poole vaade. Pärast mängu lõppu näevad mõlemad kogu kaarti, et lahingut arutada; `covered` jätab vastase ka siis udusse. */
export function viewFor(g: GameState, side: Side, eventsAfter = 0, vision?: Vision, covered = false): SideView {
  return build(g, side, eventsAfter, !!g.over && !covered, vision);
}

/** Admini vaade: mõlema poole kõik üksused ja kõik sündmused. `side` on pool, mida admin ise juhib. */
export function viewAll(g: GameState, eventsAfter = 0, side: Side = 'b'): SideView {
  return build(g, side, eventsAfter, true);
}

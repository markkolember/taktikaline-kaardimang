import type { Drone, DroneKit, GameState, Pt, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { Terrain, terrainAt } from './terrain.js';
import { lightAt } from './light.js';
import { PINNED, dist, random, report, say, suppress } from './sim.js';
import { shareOf } from './teams.js';
import { shelterAt } from './works.js';
import { hurt, protection, type Hits } from './damage.js';

// --- Droonid: FPV on ühekordne rünnak, luuredroon (ISR) vaatleb ja võib heita lõhkekeha ---
// Reeglid on mängulised ja lihtsustatud: tõenäosus sõltub ilmast, valgusest, maastikust ja kaevumisest.

export const DRONE_RANGE = { fpv: 5000, isr: 4000 };
const SPEED = { fpv: 22, isr: 12 };
/** Kui kaugelt näeb luuredroon enda all vastast. */
export const ISR_SEE = 350;
/** Nii lähedalt on vastase drooni kuulda ja näha. */
export const DRONE_HEARD = 500;
const ISR_FLIGHT = 20 * 60, ISR_RECHARGE = 5 * 60, ISR_DROPS = 2, DROP_REACH = 150;
/** FPV leiab sihtkoha ümbert vastase nii kaugelt. */
const FPV_SEEK = 150;
const HIT = { fpv: 0.7, drop: 0.6 };
const POWER = { fpv: 22, drop: 13 };
/** Üksused tulistavad drooni pihta nii kaugelt ja alla tulistamise tõenäosus sekundis. */
const SHOOT_RANGE = 250, SHOOT = { fpv: 0.008, isr: 0.004 };

export const MAX_DRONES = 20;
export const parseDrones = (raw: unknown): DroneKit | undefined => {
  const r = raw as DroneKit, n = (v: unknown) => Math.max(0, Math.min(MAX_DRONES, Math.round(Number(v)) || 0));
  const k = { fpv: n(r?.fpv), isr: n(r?.isr) };
  return k.fpv || k.isr ? k : undefined;
};

/** Kas ilm lubab lennata: tugev tuul, tihe sadu ja paks udu hoiavad droonid maas. */
export const canFly = (g: GameState) => g.weather.wind <= 12 && !(g.weather.precip !== 'none' && g.weather.intensity >= 3) && g.weather.visibility >= 300;

const airborne = (g: GameState, u: Unit, kind: Drone['kind']) => g.drones.find((d) => d.from === u.id && d.kind === kind);

/** Saadab drooni teele. Üks üksus juhib korraga ühte kumbagi liiki drooni. */
export function launch(g: GameState, u: Unit, kind: Drone['kind'], to: Pt, vis: () => Set<string>): boolean {
  const flying = airborne(g, u, kind);
  if (kind === 'isr' && flying && !flying.back) {
    if (dist(u, { x: to[0], y: to[1] }) > DRONE_RANGE.isr) return false;
    flying.to = to;
    return true;
  }
  if (flying || !u.drones?.[kind] || u.supp >= PINNED || (kind === 'isr' && u.isrReady > g.t)) return false;
  if (dist(u, { x: to[0], y: to[1] }) > DRONE_RANGE[kind]) return false;
  if (!canFly(g)) { say(g, u, 'noFly', 30); return false; }
  let target: string | undefined;
  if (kind === 'fpv') {
    const seen = vis(), at = { x: to[0], y: to[1] };
    target = g.units.filter((e) => seen.has(e.id) && dist(e, at) <= FPV_SEEK).sort((a, b) => dist(a, at) - dist(b, at))[0]?.id;
    u.drones = { ...u.drones, fpv: u.drones.fpv - 1 };
  }
  g.drones.push({
    id: `d${++g.droneN}`, side: u.side, kind, from: u.id, x: u.x, y: u.y, to, ...(target ? { target } : {}), back: false,
    until: g.t + (kind === 'isr' ? ISR_FLIGHT : (DRONE_RANGE.fpv * 1.3) / SPEED.fpv), drops: kind === 'isr' ? ISR_DROPS : 0,
  });
  say(g, u, 'droneUp', 0, { drone: kind });
  return true;
}

/** Luuredroon heidab lõhkekeha lähimale nähtavale vastasele enda all. Tulemus arvutatakse järgmisel sammul. */
export function orderDrop(g: GameState, u: Unit, vis: () => Set<string>): boolean {
  const d = airborne(g, u, 'isr');
  if (!d || d.back || d.drops <= 0) return false;
  const seen = vis();
  const e = g.units.filter((x) => x.side !== u.side && seen.has(x.id) && dist(x, d) <= DROP_REACH).sort((a, b) => dist(a, d) - dist(b, d))[0];
  if (!e) { say(g, u, 'dropNone'); return false; }
  d.target = e.id;
  return true;
}

/** Tabamise tõenäosus ilma, valguse, maastiku ja liikumise järgi. */
function hitChance(g: GameState, e: Unit, kind: 'fpv' | 'drop'): number {
  const ter = terrainAt(g.scenario.terrain, e.x, e.y);
  const cover = ter === Terrain.forest ? 0.5 : ter === Terrain.town ? 0.75 : 1;
  return HIT[kind] * (1 - g.weather.wind / 30) * (0.6 + 0.4 * lightAt(g.scenario, g.t)) * cover * (e.path.length ? 0.8 : 1);
}

/** Rünnak üksuse pihta. Tagastab, kas see tabas. */
function strike(g: GameState, d: Drone, e: Unit, kind: 'fpv' | 'drop', hits: Hits): boolean {
  if (random(g) >= hitChance(g, e, kind)) { suppress(g, e, 15); return false; }
  const armored = UNITS[e.type].armored ? (kind === 'fpv' ? 1.6 : 0.5) : 1;
  // kaevik ja punker aitavad ülalt tuleva vastu vähem kui kaudtule vastu
  const cover = Math.min(protection(e.dug, kind), Math.min(1, shelterAt(g, e) + 0.2));
  hurt(hits, e, kind, (POWER[kind] * armored * cover * (0.7 + 0.6 * random(g))) / shareOf(e), d.from);
  suppress(g, e, 40);
  return true;
}

/** Liigutab droone, laseb neid alla ja viib rünnakud lõpule. */
export function flyDrones(g: GameState, dt: number, vis: Record<Side, Set<string>>, hits: Hits) {
  const gone = new Set<string>();
  for (const d of g.drones) {
    const u = g.units.find((x) => x.id === d.from);
    // juhita jäänud droon on kadunud
    if (!u) { gone.add(d.id); report(g, 'droneLost', { drone: d.kind }, d.side, d); continue; }
    if (d.kind === 'isr' && !d.back && (d.until - g.t <= dist(d, u) / SPEED.isr + 10 || !canFly(g))) d.back = true;
    const prey = d.target ? g.units.find((e) => e.id === d.target) : undefined;
    if (d.kind === 'fpv' && prey) d.to = [prey.x, prey.y];
    const [tx, ty] = d.back ? [u.x, u.y] : d.to;
    const far = Math.hypot(tx - d.x, ty - d.y), go = SPEED[d.kind] * dt;
    if (far > go) { d.x += ((tx - d.x) / far) * go; d.y += ((ty - d.y) / far) * go; } else { d.x = tx; d.y = ty; }

    // käsirelvatuli drooni pihta
    const foes = g.units.filter((e) => e.side !== d.side && e.roe !== 'hold' && e.ammo > 0 && e.supp < PINNED && dist(e, d) <= SHOOT_RANGE).length;
    if (foes && random(g) < SHOOT[d.kind] * Math.min(3, foes) * dt) {
      gone.add(d.id);
      if (d.kind === 'isr') u.drones = { fpv: u.drones?.fpv ?? 0, isr: Math.max(0, (u.drones?.isr ?? 1) - 1) };
      report(g, 'droneLost', { drone: d.kind }, d.side, d);
      report(g, 'droneDown', { drone: d.kind }, d.side === 'b' ? 'r' : 'b', d);
      continue;
    }

    if (d.kind === 'fpv') {
      if (far > go && g.t < d.until) continue;
      gone.add(d.id);
      const e = prey ?? g.units.filter((x) => x.side !== d.side && dist(x, d) <= 60).sort((a, b) => dist(a, d) - dist(b, d))[0];
      // operaator näeb tabamust kaamerast, seega saab ta alati hinnangu
      if (e && dist(e, d) <= 60 && strike(g, d, e, 'fpv', hits)) vis[d.side].add(e.id);
      else report(g, 'fpvMiss', { unit: u.name }, d.side, d);
    } else if (d.back && far <= go) {
      gone.add(d.id);
      u.isrReady = g.t + ISR_RECHARGE;
      say(g, u, 'droneBack');
    } else if (d.target && !d.back) {
      delete d.target;
      if (!prey || dist(prey, d) > DROP_REACH) continue;
      d.drops--;
      if (strike(g, d, prey, 'drop', hits)) vis[d.side].add(prey.id);
      else report(g, 'dropMiss', { unit: u.name }, d.side, d);
    }
  }
  if (gone.size) g.drones = g.drones.filter((d) => !gone.has(d.id));
}

/** Arvuti juhitud üksuse droonid: luuredroon eesmärgi või kontakti kohale, heide ja FPV nähtava vastase pihta. */
export function droneAI(g: GameState, u: Unit, goal: { x: number; y: number } | undefined, seen: { x: number; y: number }[], order: {
  (o: { kind: 'isr' | 'fpv'; unitId: string; to: Pt } | { kind: 'drop'; unitId: string }): boolean;
}) {
  if (!u.drones || u.roe === 'hold' || !canFly(g)) return;
  const inReach = (r: number) => seen.filter((c) => dist(u, c) <= r).sort((a, b) => dist(u, a) - dist(u, b))[0];
  const isr = airborne(g, u, 'isr');
  if (isr) { if (isr.drops > 0 && !isr.back && seen.some((c) => dist(c, isr) <= DROP_REACH)) order({ kind: 'drop', unitId: u.id }); }
  else if (u.drones.isr && u.isrReady <= g.t) {
    const at = inReach(DRONE_RANGE.isr) ?? goal;
    if (at && dist(u, at) <= DRONE_RANGE.isr) order({ kind: 'isr', unitId: u.id, to: [at.x, at.y] });
  }
  const prey = u.drones.fpv && !airborne(g, u, 'fpv') ? inReach(DRONE_RANGE.fpv) : undefined;
  if (prey) order({ kind: 'fpv', unitId: u.id, to: [prey.x, prey.y] });
}

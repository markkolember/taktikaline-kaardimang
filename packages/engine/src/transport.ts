import type { GameState, Unit } from './types.js';
import { UNITS } from './units.js';
import { PINNED, UNIT_DEFAULTS, dist, men, random, report, say } from './sim.js';
import { Terrain, terrainAt } from './terrain.js';
import { beside, shareOf } from './teams.js';
import { noteDamage, type Hits } from './damage.js';

// --- Jalavägi masina peal: peale- ja mahaminek ning kaotused, kui masinat tabatakse ---

/** Nii lähedal peab masin olema, et peale minna. */
export const MOUNT_RADIUS = 75;
/** Kui suur osa masina saadud kahjust jõuab peal olijateni. */
const CARGO_SHARE = 0.6;
/** Kahju, mille peal olijad saavad masina hävimisel. */
const BAIL_DAMAGE = 25;
/** Kui tihti pääseb juht hävinud masinast eluga. */
const DRIVER_OUT = 0.5;

/** Kõik üksused, ka need, kes on parajasti masina peal. */
export const allUnits = (g: Pick<GameState, 'units'>): Unit[] => g.units.flatMap((u) => (u.cargo?.length ? [u, ...u.cargo] : [u]));

/** Vabad kohad masinas. */
export const freeSeats = (v: Pick<Unit, 'type' | 'cargo'>) => UNITS[v.type].seats - (v.cargo ?? []).reduce((n, c) => n + men(c), 0);

/** Lähim oma masin, kuhu üksus (või `n` meest temast) peale mahub. Masin peab seisma. `on` piirab valiku ühe masinaga. */
export function carrierFor(g: GameState, u: Unit, on?: string, n = men(u)): Unit | undefined {
  if (!UNITS[u.type].dismounted) return undefined;
  return g.units.filter((v) => (!on || v.id === on) && v.side === u.side && !v.path.length && dist(v, u) <= MOUNT_RADIUS && freeSeats(v) >= n)
    .sort((a, b) => dist(a, u) - dist(b, u))[0];
}

/** Masin, mille peale üksus (või `n` meest temast) kohe läheb või mille juurde ta jalgsi läheb. Kaugemale minnakse ainult kindla masina juurde. */
export function rideFor(g: GameState, u: Unit, on?: string, n = men(u)): Unit | undefined {
  const near = carrierFor(g, u, on, n);
  return near ?? (on && UNITS[u.type].dismounted ? g.units.find((v) => v.id === on && v.side === u.side && freeSeats(v) >= n) : undefined);
}

/** Üksus läheb masina peale. Maha surutud üksus tule all ei liigu. */
export function mount(g: GameState, u: Unit, on?: string): boolean {
  const v = u.supp < PINNED ? carrierFor(g, u, on) : undefined;
  if (!v) { if (UNITS[u.type].dismounted) say(g, u, 'mountNone', 10); return false; }
  Object.assign(u, { path: [], route: [], fire: null, firing: false, attackedBy: [], dug: 0 });
  for (const k of ['boardTo', 'ring', 'posts', 'looks', 'mission'] as const) delete u[k];
  g.units = g.units.filter((x) => x !== u);
  (v.cargo ??= []).push(u);
  say(g, u, 'mount', 0, { on: v.name });
  return true;
}

/** Paneb peal olijad masina kõrvale maha. */
export function unload(g: GameState, v: Unit): Unit[] {
  const list = v.cargo ?? [];
  delete v.cargo;
  list.forEach((c, i) => {
    // iga järgmine üksus läheb eelmise kõrvale, et nad poleks ühes punktis
    const [x, y] = beside(g, i ? { ...c, x: list[i - 1].x, y: list[i - 1].y } : { ...c, x: v.x, y: v.y });
    Object.assign(c, { x, y, supp: v.supp, hitAt: v.hitAt, dug: 0 });
  });
  return list;
}

/** Kõik tulevad maha ja masin peatub. Vee peal maha ei saa. */
export function dismount(g: GameState, v: Unit): boolean {
  if (!v.cargo?.length || terrainAt(g.scenario.terrain, v.x, v.y) === Terrain.water) return false;
  v.path = []; v.route = []; delete v.drop;
  const list = unload(g, v);
  g.units.push(...list);
  say(g, v, 'dismount', 0, { who: list.map((c) => c.name).join(', ') });
  return true;
}

/** Masina tabamus vigastab ka peal olijaid. Lõplikult hävivad nad alles koos masinaga. */
export function shareCargoDamage(g: GameState, v: Unit, dmg: number, hits: Hits) {
  for (const c of v.cargo ?? []) {
    const before = men(c);
    c.hp = Math.max(1, c.hp - dmg * CARGO_SHARE);
    if (men(c) < before) noteDamage(g, c, hits, before, false, v);
  }
}

/** Masin hävis, aga juht võib eluga pääseda: ta jätkab jalgsi üksikvõitlejana. Jagu ta ei asenda ning eesmärki ega mängu kinni ei hoia. */
export function driverOut(g: GameState, v: Unit): Unit | null {
  if (UNITS[v.type].dismounted || v.type === 'boat' || terrainAt(g.scenario.terrain, v.x, v.y) === Terrain.water || random(g) >= DRIVER_OUT) return null;
  const name = `${v.name} (juht)`.slice(0, 70), id = `${v.id}~juht`;
  const u: Unit = {
    ...UNIT_DEFAULTS, id, side: v.side, type: 'inf', name, x: v.x, y: v.y, route: [], path: [], roe: 'return', hp: 100, strength: 1, smoke: 0, firing: false, attackedBy: [],
    home: [v.home[0], v.home[1]], mode: v.mode, supp: v.supp, hitAt: v.hitAt, manualUntil: v.manualUntil, said: {}, ...(v.org ? { org: v.org } : {}), ...(v.att ? { att: v.att } : {}), ...(v.watch !== undefined ? { watch: v.watch } : {}),
    part: { of: id, name, letter: 'A', slots: [0], whole: UNITS.inf.strength, crew: true },
  };
  if (g.auto.includes(v.id)) g.auto.push(id);
  // masina viimase tabamuse kaotustes ei ole ta langenu
  const p = g.hurting.filter((x) => x.unit === v.id).at(-1);
  if (p && p.lost > 0) { p.lost--; p.left = 1; }
  say(g, u, 'bailOut', 0, { on: v.name, left: 1, of: 1 });
  return u;
}

/** Masin hävis: ellujäänud tulevad välja, ülejäänud loetakse kaotuseks. Vee peal ei pääse keegi. */
export function bailOut(g: GameState, v: Unit, hits: Hits = new Map()): Unit[] {
  const wet = terrainAt(g.scenario.terrain, v.x, v.y) === Terrain.water;
  const list = unload(g, v), alive: Unit[] = [];
  for (const c of list) {
    const before = men(c);
    c.hp = wet ? 0 : c.hp - BAIL_DAMAGE;
    noteDamage(g, c, hits, before, false, v);
    if (c.hp > 0) alive.push(c);
  }
  for (const c of list) {
    if (alive.includes(c)) { say(g, c, 'bailOut', 0, { on: v.name, left: men(c), of: c.strength! }); continue; }
    g.kills[c.side === 'b' ? 'r' : 'b'] += shareOf(c);
    g.dead.push({ id: c.id, side: c.side, type: c.type, name: c.name, t: g.t, strength: c.strength!, ...(c.part ? { part: c.part } : {}) });
    report(g, 'lost', { unit: c.name }, c.side, v);
  }
  return alive;
}

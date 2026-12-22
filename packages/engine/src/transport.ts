import type { GameState, Unit } from './types.js';
import { UNITS } from './units.js';
import { PINNED, dist, men, report, say } from './sim.js';
import { Terrain, terrainAt } from './terrain.js';
import { beside, shareOf } from './teams.js';

// --- Jalavägi masina peal: peale- ja mahaminek ning kaotused, kui masinat tabatakse ---

/** Nii lähedal peab masin olema, et peale minna. */
export const MOUNT_RADIUS = 75;
/** Kui suur osa masina saadud kahjust jõuab peal olijateni. */
const CARGO_SHARE = 0.6;
/** Kahju, mille peal olijad saavad masina hävimisel. */
const BAIL_DAMAGE = 25;

/** Kõik üksused, ka need, kes on parajasti masina peal. */
export const allUnits = (g: Pick<GameState, 'units'>): Unit[] => g.units.flatMap((u) => (u.cargo?.length ? [u, ...u.cargo] : [u]));

/** Vabad kohad masinas. */
export const freeSeats = (v: Pick<Unit, 'type' | 'cargo'>) => UNITS[v.type].seats - (v.cargo ?? []).reduce((n, c) => n + men(c), 0);

/** Lähim oma masin, kuhu üksus peale mahub. Masin peab seisma. */
export function carrierFor(g: GameState, u: Unit): Unit | undefined {
  if (!UNITS[u.type].dismounted) return undefined;
  return g.units.filter((v) => v.side === u.side && !v.path.length && dist(v, u) <= MOUNT_RADIUS && freeSeats(v) >= men(u))
    .sort((a, b) => dist(a, u) - dist(b, u))[0];
}

/** Üksus läheb masina peale. Maha surutud üksus tule all ei liigu. */
export function mount(g: GameState, u: Unit): boolean {
  const v = u.supp < PINNED ? carrierFor(g, u) : undefined;
  if (!v) { if (UNITS[u.type].dismounted) say(g, u, 'mountNone', 10); return false; }
  Object.assign(u, { path: [], route: [], fire: null, firing: false, attackedBy: [], dug: 0 });
  g.units = g.units.filter((x) => x !== u);
  (v.cargo ??= []).push(u);
  say(g, u, 'mount', 0, { on: v.name });
  return true;
}

/** Paneb peal olijad masina kõrvale maha. */
function unload(g: GameState, v: Unit): Unit[] {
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
  v.path = []; v.route = [];
  const list = unload(g, v);
  g.units.push(...list);
  say(g, v, 'dismount', 0, { who: list.map((c) => c.name).join(', ') });
  return true;
}

/** Masina tabamus vigastab ka peal olijaid. Lõplikult hävivad nad alles koos masinaga. */
export function shareCargoDamage(v: Unit, dmg: number) {
  for (const c of v.cargo ?? []) c.hp = Math.max(1, c.hp - dmg * CARGO_SHARE);
}

/** Masin hävis: ellujäänud tulevad välja, ülejäänud loetakse kaotuseks. Vee peal ei pääse keegi. */
export function bailOut(g: GameState, v: Unit): Unit[] {
  const wet = terrainAt(g.scenario.terrain, v.x, v.y) === Terrain.water;
  const list = unload(g, v), alive = wet ? [] : list.filter((c) => (c.hp -= BAIL_DAMAGE) > 0);
  for (const c of list) {
    if (alive.includes(c)) { say(g, c, 'bailOut', 0, { on: v.name, left: men(c), of: c.strength! }); continue; }
    g.kills[c.side === 'b' ? 'r' : 'b'] += shareOf(c);
    g.dead.push({ id: c.id, side: c.side, type: c.type, name: c.name, t: g.t, strength: c.strength!, ...(c.part ? { part: c.part } : {}) });
    report(g, 'lost', { unit: c.name }, c.side, v);
  }
  return alive;
}

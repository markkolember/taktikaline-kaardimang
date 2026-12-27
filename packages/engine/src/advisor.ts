/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Abiline: jälgib oma poole olukorda ja tuletab ülemale meelde, mida ta ei pruugi märgata (vaba droon, liiga kaua samas kohas
 * tulevahetuses, soomuk ilma jalaväeta …). Reeglid, mitte väline teenus. Abiline kasutab AINULT seda, mida pool ise teab:
 * oma üksused ja nähtud vastased (contacts). Kui ohtu pole nähtud, ütleb ta, et see on oletus.
 */
import type { Contact, GameState, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { specOf } from './arms.js';
import { Terrain, terrainAt } from './terrain.js';
import { dist } from './sim.js';
import { DRONE_RANGE, canFly } from './drones.js';

export type AdviceCode = 'pullBack' | 'gunsKnown' | 'gunsMaybe' | 'armorAlone' | 'openGround' | 'ammoLow' | 'ownFires' | 'droneFpv' | 'droneIsr' | 'holdFire' | 'timeLow';
export interface Advice {
  /** Sama olukorra vihje id ei muutu, nii saab mängija selle ära peita. */
  id: string;
  code: AdviceCode;
  warn: boolean;
  /** Üksus, kelle kohta vihje käib. */
  unit?: string;
  p: Record<string, string | number>;
}

/** Nii kaua (s) samas kohas tulevahetuses: vastane on jõudnud kaudtule tellida. */
export const LONG_FIGHT = 240;
/** Sama koht: nii kaugele liikunud üksus on positsiooni vahetanud (m). */
const SAME_PLACE = 150;
/** Tulevahetus loetakse lõppenuks pärast nii pikka vaikust (s). */
const QUIET = 90;
const MAX_ADVICE = 5;

/** Peab arvet, kui kaua iga üksus on samas kohas tulevahetuses olnud. Kutsutakse igal mängu sammul. */
export function trackFights(g: GameState) {
  for (const u of g.units) {
    const hot = u.firing || g.t - u.hitAt < 1;
    if (hot && (!u.fight || Math.hypot(u.x - u.fight.x, u.y - u.fight.y) > SAME_PLACE)) u.fight = { x: u.x, y: u.y, from: g.t, last: g.t };
    else if (hot) u.fight!.last = g.t;
    else if (u.fight && g.t - u.fight.last > QUIET) delete u.fight;
  }
}

const compass = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.round((((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360) / 45) % 8;
const near = (u: Unit, list: Contact[]) => list.map((c) => ({ c, d: dist(u, c) })).sort((a, b) => a.d - b.d)[0];
const round = (d: number) => Math.round(d / 100) * 100;

/** Vihjed ühele mängijale: `mine` on üksused, keda ta käsutab. Tähtsamad on eespool. */
export function advise(g: GameState, side: Side, mine: Set<string>): Advice[] {
  if (g.over || g.t < 30) return [];
  const out: Advice[] = [], add = (code: AdviceCode, warn: boolean, u: Unit | null, p: Advice['p'] = {}) =>
    out.push({ id: `${code}:${u?.id ?? ''}`, code, warn, ...(u ? { unit: u.id } : {}), p: { ...(u ? { unit: u.name } : {}), ...p } });
  const own = g.units.filter((u) => u.side === side && mine.has(u.id)), all = g.units.filter((u) => u.side === side), known = g.contacts[side];
  const fresh = known.filter((c) => g.t - c.t < 300), guns = known.filter((c) => UNITS[c.type].indirect), ter = g.scenario.terrain;

  for (const u of own) {
    const spec = specOf(g.scenario, u.type), foe = near(u, fresh), mins = u.fight ? Math.floor((g.t - u.fight.from) / 60) : 0, still = !u.path.length && !u.route.length;
    if (u.hp < 40 && u.fight && still) add('pullBack', true, u, { hp: Math.round(u.hp) });
    if (u.fight && g.t - u.fight.from >= LONG_FIGHT && !spec.indirect) {
      const gun = guns.map((c) => ({ c, d: dist(u, c) })).filter((x) => x.d <= specOf(g.scenario, x.c.type).range * 1.3).sort((a, b) => a.d - b.d)[0];
      if (gun) add('gunsKnown', true, u, { min: mins, type: gun.c.type, dist: round(gun.d), dir: compass(u, gun.c), ago: Math.round((g.t - gun.c.t) / 60) });
      else add('gunsMaybe', true, u, { min: mins });
    }
    const cls = terrainAt(ter, u.x, u.y);
    if (spec.armored && !spec.indirect && !u.cargo?.length && foe && foe.d < 800 && (cls === Terrain.forest || cls === Terrain.track || cls === Terrain.town)
      && !all.some((x) => UNITS[x.type].role === 'inf' && dist(x, u) < 200)) add('armorAlone', true, u, { type: foe.c.type, dist: round(foe.d) });
    if (spec.dismounted && still && u.dug < 1 && foe && foe.d < 1500 && cls === Terrain.open) add('openGround', false, u, { dist: round(foe.d) });
    if (u.ammo < 30) add('ammoLow', false, u, { ammo: Math.round(u.ammo) });
    if (u.roe === 'hold' && foe && foe.d < Math.min(600, spec.range)) add('holdFire', true, u, { type: foe.c.type, dist: round(foe.d) });
    if (spec.indirect && !u.fire && still && u.ammo > 20 && u.roe !== 'hold') {
      const target = near(u, known.filter((c) => { const d = dist(u, c); return g.t - c.t < 60 && d <= spec.range && d >= spec.minRange && !all.some((x) => dist(x, c) < spec.gun!.safe); }));
      if (target) add('ownFires', false, u, { type: target.c.type, dist: round(target.d) });
    }
    if (u.drones && canFly(g)) {
      const up = (kind: string) => g.drones.some((d) => d.from === u.id && d.kind === kind);
      if (u.drones.fpv && !up('fpv') && foe && g.t - foe.c.t < 60 && foe.d <= DRONE_RANGE.fpv) add('droneFpv', false, u, { type: foe.c.type, dist: round(foe.d), n: u.drones.fpv });
      if (u.drones.isr && !up('isr') && u.isrReady <= g.t && !g.drones.some((d) => d.side === side && d.kind === 'isr')) add('droneIsr', false, u);
    }
  }
  const left = g.scenario.durationMin * 60 - g.t, open = g.scenario.objectives.filter((o) => g.control[o.id] !== side);
  if (own.length && open.length && left < g.scenario.durationMin * 60 * 0.2) add('timeLow', false, null, { min: Math.ceil(left / 60), n: open.length });
  // üht liiki vihjet ei korrata iga üksuse kohta: jääb kõige olulisem ja arv
  const kinds = new Map<AdviceCode, Advice>();
  for (const a of out) { const x = kinds.get(a.code); if (!x) kinds.set(a.code, { ...a, p: { ...a.p, more: 0 } }); else x.p.more = +x.p.more + 1; }
  const rank: AdviceCode[] = ['pullBack', 'holdFire', 'gunsKnown', 'armorAlone', 'gunsMaybe', 'droneFpv', 'ownFires', 'droneIsr', 'ammoLow', 'openGround', 'timeLow'];
  return [...kinds.values()].sort((a, b) => rank.indexOf(a.code) - rank.indexOf(b.code)).slice(0, MAX_ADVICE);
}

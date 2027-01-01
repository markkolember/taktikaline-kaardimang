import type { DamageCause, DamageGrade, GameState, Side, Unit } from './types.js';
import { otherSide } from './types.js';
import { UNITS } from './units.js';
import { lightAt } from './light.js';
import { lineOfSight } from './sight.js';
import { seeRange } from './weather.js';
import { men, random, report } from './sim.js';
import { ISR_SEE } from './drones.js';
import { Terrain, terrainAt } from './terrain.js';
import { allUnits } from './transport.js';

// --- Kaevumine: kui kaua see kestab ja kui palju kaitseb ---

/** Kaeviku valmimise aeg minutites, kui mängus pole teisiti määratud: tunniga ei jõua, 3 tunniga jõuab. */
export const DEFAULT_DIG_MIN = 180;
export const parseDigMin = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(10, Math.min(720, Math.round(v))) : DEFAULT_DIG_MIN);

/** Mitu minutit kulub tühjast kohast taseme 1, 2 ja 3 valmimiseni. */
export const digMinutes = (digMin = DEFAULT_DIG_MIN): [number, number, number] => [digMin / 3, digMin, digMin * 2];

/** Mitu minutit kulub veel praegusest seisust taseme `to` valmimiseni (täis koosseisu ja rahuliku olukorra korral). */
export function digLeft(dug: number, to: number, digMin?: number): number {
  const at = [0, ...digMinutes(digMin)], i = Math.min(2, Math.floor(dug));
  return dug >= to ? 0 : at[to] - (at[i] + (at[i + 1] - at[i]) * (dug - i));
}

/** Kahju kordaja kaevumise taseme 0–3 järgi. Lahtine kaevik ülalt tuleva vastu eriti ei aita, katvari aitab. */
const PROTECTION: Record<DamageCause, [number, number, number, number]> = {
  direct: [1, 0.8, 0.35, 0.25],
  indirect: [1, 0.75, 0.25, 0.1],
  fpv: [1, 0.9, 0.5, 0.3],
  drop: [1, 0.95, 0.6, 0.2],
  mine: [1, 1, 1, 1],
};

/** Sama tabel relva enda väärtusega kaeviku (tase 2) kohta. Madalam tase muutub samas suhtes, katvari ei kaitse kaevikust halvemini. */
function scaled(p: number[], trench: number): number[] {
  return [1, Math.min(1, 1 - ((1 - p[1]) * (1 - trench)) / (1 - p[2])), trench, Math.min(p[3], trench)];
}

/** Kui suur osa kahjust kaevunud üksuseni jõuab. Pooleli tase loeb osaliselt; `trench` on relva enda väärtus kaeviku kohta (arms.ts). */
export function protection(dug: number, cause: DamageCause, trench?: number): number {
  const p = trench === undefined ? PROTECTION[cause] : scaled(PROTECTION[cause], trench), d = Math.max(0, Math.min(3, dug)), i = Math.min(2, Math.floor(d));
  return p[i] + (p[i + 1] - p[i]) * (d - i);
}

/** Kaevab positsiooni edasi. Tule all ja tulistades töö seisab, soos sügavamale ei saa, vähem mehi kaevab aeglasemalt. */
export function digIn(g: GameState, u: Unit, dt: number): boolean {
  // soomuk ei kaevu, aga leiab paigal olles 2 minutiga varjatud tulepositsiooni (paistab ainult torn)
  if (!UNITS[u.type].dismounted) {
    if (UNITS[u.type].armored && u.type !== 'boat' && terrainAt(g.scenario.terrain, u.x, u.y) !== Terrain.water) u.dug = Math.min(1, u.dug + dt / 120);
    return false;
  }
  const max = terrainAt(g.scenario.terrain, u.x, u.y) === Terrain.swamp ? 1 : u.digTo;
  if (u.dug >= max) return false;
  if (u.dug >= 1 && (u.firing || g.t - u.hitAt < 20)) return false;
  const at = [0, ...digMinutes(g.scenario.digMin)], before = Math.floor(u.dug), pace = u.dug >= 1 ? Math.max(0.3, u.hp / 100) : 1;
  u.dug = Math.min(max, u.dug + (dt * pace) / (60 * (at[before + 1] - at[before])));
  if (max - u.dug < 1e-6) u.dug = max;
  return Math.floor(u.dug) > before && u.dug >= 2;
}

// --- Kahju ühe sammu jooksul, põhjuste kaupa ---

export type Hits = Map<string, { by: Partial<Record<DamageCause, number>>; src?: string }>;

export function hurt(hits: Hits, u: Unit, cause: DamageCause, amount: number, src?: string) {
  const h = hits.get(u.id) ?? { by: {} };
  h.by[cause] = (h.by[cause] ?? 0) + amount;
  if (src) h.src = src;
  hits.set(u.id, h);
}

export const hitTotal = (hits: Hits, id: string) => Object.values(hits.get(id)?.by ?? {}).reduce((n, v) => n + v, 0);

// --- Kahjude hindamine ---

/** Pärast nii pikka vaikust loetakse tulelöök lõppenuks (sekundites). */
const SETTLE = 30;
/** Pikast tulevahetusest kantakse ette vähemalt nii tihti. */
const LONGEST = 120;
const SALVO_RADIUS = 250;
const KEEP = 1000;

/** Lisab üksuse sellel sammul saadud kahju kogunevasse hinnangusse. `before` on meeste arv enne sammu. Masina peal olija saab kahju masina (`on`) tabamusest. */
export function noteDamage(g: GameState, u: Unit, hits: Hits, before: number, seen: boolean, on: Unit = u) {
  const h = hits.get(on.id);
  if (!h) return;
  // kaotatud mehed kantakse selle sammu suurima kahju põhjuse alla
  const cause = (Object.entries(h.by) as [DamageCause, number][]).sort((a, b) => b[1] - a[1])[0][0];
  const lost = before - men(u);
  let p = g.hurting.find((x) => x.unit === u.id && x.cause === cause);
  if (!p) {
    p = { t: g.t, since: g.t, side: u.side, unit: u.id, name: u.name, cause, lost: 0, hp: u.hp, dug: u.dug, x: on.x, y: on.y, left: before, of: u.strength!, seen: false };
    g.hurting.push(p);
  }
  p.t = g.t; p.lost += lost; p.hp = Math.max(0, u.hp); p.left = men(u); p.x = on.x; p.y = on.y; p.seen ||= seen;
  if (h.src) p.src = h.src;
}

/** Mürsk maandus: pärast tulelöögi lõppu annab laskja pool tulemuse kohta hinnangu. */
export function noteBlast(g: GameState, side: Side, x: number, y: number) {
  const s = g.salvos.find((v) => v.side === side && Math.hypot(v.x - x, v.y - y) < SALVO_RADIUS);
  if (s) s.t = g.t; else g.salvos.push({ side, x, y, t: g.t });
}

/** Kas pool näeb antud kohta: mõni üksus otse või luuredroon selle kohal. */
export function observes(g: GameState, side: Side, x: number, y: number): boolean {
  const light = lightAt(g.scenario, g.t);
  return g.units.some((u) => u.side === side && Math.hypot(u.x - x, u.y - y) < seeRange(UNITS[u.type].vision, light, g.weather)
      && lineOfSight(g.scenario.terrain, u.x, u.y, x, y))
    || g.drones.some((d) => d.side === side && d.kind === 'isr' && Math.hypot(d.x - x, d.y - y) < ISR_SEE);
}

/** Vaatleja hinnang on ligikaudne: ta näeb mõju, mitte täpset meeste arvu. */
function grade(g: GameState, lost: number, of: number, left: number): DamageGrade {
  if (left <= 0) return 'destroyed';
  const k = (lost / of) * (0.6 + 0.8 * random(g));
  return lost <= 0 ? 'none' : k < 0.25 ? 'light' : 'heavy';
}

/** Lõpetab vaibunud tabamused: oma pool saab täpse ettekande, vastane ainult hinnangu selle kohta, mida ta nägi. */
export function assessDamage(g: GameState) {
  const alive = new Set(allUnits(g).map((u) => u.id));
  const once = (c: DamageCause) => c === 'fpv' || c === 'drop' || c === 'mine';
  const done = g.hurting.filter((p) => once(p.cause) || !alive.has(p.unit) || g.t - p.t >= SETTLE || g.t - p.since >= LONGEST);
  if (done.length) g.hurting = g.hurting.filter((p) => !done.includes(p));
  for (const p of done) {
    const at = { x: p.x, y: p.y }, foe = otherSide(p.side);
    // väike otsetuli ilma kaotusteta ei vääri ettekannet
    if (p.lost > 0 || p.cause !== 'direct') {
      const { since: _s, left: _l, of: _o, seen: _v, ...rest } = p;
      g.damage.push({ n: (g.damage.at(-1)?.n ?? 0) + 1, ...rest });
      if (g.damage.length > KEEP) g.damage.splice(0, g.damage.length - KEEP);
      report(g, 'damage', { unit: p.name, cause: p.cause, lost: p.lost, left: p.left, of: p.of, dug: Math.floor(p.dug) }, p.side, at);
    }
    if (p.cause === 'direct' || p.cause === 'mine' || !p.seen) continue;
    const type = g.units.find((u) => u.id === p.unit)?.type ?? g.dead.find((d) => d.id === p.unit)?.type ?? 'inf';
    report(g, 'bda', { type, cause: p.cause, grade: grade(g, p.lost, p.of, p.left) }, foe, at);
  }
  // kaudtuli, mille mõju ei nähtud või mis kedagi ei tabanud
  const over = g.salvos.filter((s) => g.t - s.t >= SETTLE);
  if (!over.length) return;
  g.salvos = g.salvos.filter((s) => !over.includes(s));
  for (const s of over) {
    const told = g.events.some((e) => e.code === 'bda' && e.to === s.side && e.p.cause === 'indirect' && g.t - e.t <= SETTLE * 2 && Math.hypot(e.at![0] - s.x, e.at![1] - s.y) < SALVO_RADIUS * 1.5);
    if (told) continue;
    report(g, observes(g, s.side, s.x, s.y) ? 'bdaNone' : 'bdaUnknown', {}, s.side, s);
  }
}

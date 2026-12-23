import type { AiLevel, Contact, GameState, Objective, Order, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { CONTROL_RADIUS, PINNED, applyOrder, dist, random } from './sim.js';
import { droneAI } from './drones.js';
import { runColumns } from './column.js';
import { commitSecond, followPoint, ride, staffFor, wingPoint } from './doctrine.js';
import { CONCEAL, Terrain, terrainAt } from './terrain.js';

/**
 * Mängusisene arvuti: juhib vastast ja neid oma poole üksusi, mida ükski mängija ei juhi.
 * Puhtalt reeglitel põhinev ja deterministlik, ei kasuta ühtegi välist teenust. Arvuti teab vastasest
 * ainult seda, mida tema poole üksused näevad või on näinud (contacts).
 *
 * Iga otsustamise ajal:
 *  1. Pool jagab üksused eesmärkide vahel (valve juba hoitavale, põhijõud ühele rünnaku eesmärgile).
 *  2. Nõrk või laskemoonata üksus taandub algkohta, vajadusel suitsu varjus.
 *  3. Planeeritud marsruut tehakse lõpuni, kui vastane ei sega.
 *  4. Miinipilduja annab tuld teadaoleva vastase pihta, omadest ohutus kauguses.
 *  5. Droonidega üksus saadab luuredrooni eesmärgi kohale ja FPV nähtava vastase pihta.
 *  6. Jalavägi sõidab pikema maa masina peal ja tuleb enne eesmärki maha. Valitud taktika (motolaskurid, õhudessant)
 *     lisab tuleettevalmistuse, teise ešeloni ja tiivalt mineku (doctrine.ts).
 *  7. Lahinguüksus läheb nähtava vastase suhtes tuleulatusse, eelistades varjet, muidu oma eesmärgile.
 */
const LEVEL: Record<AiLevel, { think: number; memory: number; mass: boolean; smoke: boolean }> = {
  /** Mõtleb harva, ründab laiali ja unustab vastase kohe, kui teda enam ei näe. */
  easy: { think: 12, memory: 0, mass: false, smoke: false },
  normal: { think: 5, memory: 60, mass: true, smoke: true },
  hard: { think: 3, memory: 240, mass: true, smoke: true },
};
const levelOf = (l?: AiLevel) => LEVEL[l ?? 'normal'];
export const thinkInterval = (l?: AiLevel) => levelOf(l).think;

export function runAI(g: GameState, side: Side, units: Unit[], visible: Set<string>) {
  const lv = levelOf(g.scenario.aiLevel);
  const order = (o: Order) => applyOrder(g, side, o, true);
  const known = g.contacts[side].filter((c) => visible.has(c.id) || g.t - c.t <= lv.memory);
  const seen = known.filter((c) => visible.has(c.id));
  // arvuti täielikult juhitud üksused ründavad (luureüksus luurab), mängija üksused järgivad määratud käitumist
  const modeOf = (u: Unit) => (g.ai.includes(side) || g.auto.includes(u.id) || u.mode === 'manual' ? (UNITS[u.type].role === 'rec' ? 'recon' : 'attack') : u.mode);
  const goals = assignGoals(g, side, units.filter((u) => modeOf(u) !== 'defend'), known, lv.mass);
  const led = (u: Unit) => g.ai.includes(side) || g.auto.includes(u.id);
  const staff = staffFor(g, side);
  if (staff) commitSecond(g, side, staff);

  // admini taktikalehe järgi liikuvad üksused; tagasi tuleb nende nimekiri, kellele käsk on juba antud
  const column = runColumns(g, side, units.filter(led), known, seen, order);

  for (const u of units) {
    const spec = UNITS[u.type];
    const busy = u.path.length > 0 || u.route.length > 0;
    const home = { x: u.home[0], y: u.home[1] };
    const recentFire = g.t - u.hitAt < 15;
    // ootele jäetud üksus (tuli keelatud) hakkab end kaitsma, kui teda tabatakse
    if (u.roe === 'hold' && recentFire) order({ kind: 'roe', unitId: u.id, roe: 'free' });

    if (u.hp < 30 || u.ammo < (spec.gun?.interval === 1 ? 80 : 8)) {
      if (lv.smoke && recentFire && u.smoke > 0 && u.supp > 40) order({ kind: 'smoke', unitId: u.id });
      if (dist(u, home) > 100 && (!busy || !headingTo(u, home))) {
        order({ kind: 'pace', unitId: u.id, pace: 'normal' });
        order({ kind: 'move', unitId: u.id, to: u.home });
      }
      continue;
    }
    // maha surutud üksus ei liigu: suits annab võimaluse eemale saada
    if (u.supp >= PINNED) {
      if (lv.smoke && u.smoke > 1 && u.type !== 'mor') order({ kind: 'smoke', unitId: u.id });
      continue;
    }

    if (column.has(u.id)) continue;
    if (led(u) && ride(g, u, goals, units, known, order)) continue;
    // tühi veok lahingusse ei lähe
    if (spec.role === 'truck' && !u.cargo?.length) continue;

    droneAI(g, u, goals.get(u.id), seen, order);
    if (spec.indirect) {
      if (u.fire) continue;
      // iseliikuv relv vahetab pärast tuleülesannet positsiooni, et vastutuli teda ei tabaks
      if (staff?.shot.includes(u.id) && !busy) {
        staff.shot = staff.shot.filter((id) => id !== u.id);
        const a = random(g) * Math.PI * 2;
        if (order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + Math.cos(a) * 300, u.y + Math.sin(a) * 300, 100) })) continue;
      }
      const target = u.roe === 'hold' ? null : fireTarget(g, side, u, known);
      if (target) {
        if (order({ kind: 'fire', unitId: u.id, to: [target.x, target.y], shell: 'he' }) && staff && !spec.dismounted) staff.shot.push(u.id);
        continue;
      }
      // tuleettevalmistus eesmärgile, mis pole veel oma käes
      const aim = goals.get(u.id);
      if (staff && g.t < staff.prep && aim && g.control[aim.id] !== side && !busy && u.roe !== 'hold') {
        const to = { x: aim.x + (random(g) - 0.5) * 200, y: aim.y + (random(g) - 0.5) * 200 }, d = dist(u, to);
        if (d <= spec.range && d >= spec.minRange && !g.units.some((f) => f.side === side && dist(f, to) < spec.gun!.safe)
          && order({ kind: 'fire', unitId: u.id, to: [to.x, to.y], shell: 'he' })) { if (!spec.dismounted) staff.shot.push(u.id); continue; }
      }
    }

    const foe = nearest(u, seen), fd = foe ? dist(u, foe) : Infinity;
    const mode = modeOf(u), scout = mode === 'recon' && !spec.indirect && u.type !== 'boat';
    const combat = !scout && !spec.indirect && spec.role !== 'truck';
    if (mode === 'defend') continue; // hoiab kohta, tuld juhivad tulereeglid
    if (scout && fd < spec.range * 1.2) {
      // luure ei lasku lahingusse, vaid jääb varju vaatlema
      if (busy) order({ kind: 'stop', unitId: u.id });
      continue;
    }
    // põhijõud ootavad tuleettevalmistuse lõppu, teine ešelon järgneb esimese taga
    if (staff && combat && !(foe && fd < spec.range)) {
      if (g.t < staff.prep) continue;
      if (!staff.committed && staff.second.includes(u.id)) {
        const to = busy ? null : followPoint(g, u, staff);
        if (to) order({ kind: 'move', unitId: u.id, to: coverNear(g, u, to[0], to[1], 150) });
        continue;
      }
    }
    if (busy && !(combat && fd < spec.range)) { setPace(g, u, scout, known, order); continue; }

    if (foe && combat && fd < spec.vision * 1.5) {
      if (fd <= spec.range * 0.9) {
        if (u.path.length) order({ kind: 'stop', unitId: u.id });
        continue;
      }
      const k = (fd - spec.range * 0.75) / fd;
      order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + (foe.x - u.x) * k, u.y + (foe.y - u.y) * k, 150) });
      continue;
    }

    const o = goals.get(u.id);
    // võetud eesmärk kaevatakse kohe kaitseks
    if (staff && o && spec.role === 'inf' && g.control[o.id] === side && dist(u, o) <= CONTROL_RADIUS) {
      if (u.digTo < 2) order({ kind: 'dig', unitId: u.id, level: 2 });
      continue;
    }
    if (!o || dist(u, o) < 60) continue;
    // tühi soomuk toetab jalaväge tulega tagantpoolt, mitte ei sõida ees eesmärgile
    if (led(u) && spec.role === 'afv' && spec.seats && !u.cargo?.length && g.control[o.id] !== side && dist(u, o) < 450
      && g.units.some((x) => x.side === side && UNITS[x.type].role === 'inf' && dist(x, u) < 800)) continue;
    if (u.type === 'boat') {
      if (dist(u, o) > spec.range * 0.7) order({ kind: 'move', unitId: u.id, to: [o.x + (random(g) - 0.5) * 800, o.y + (random(g) - 0.5) * 800] });
    } else if (spec.indirect || scout) {
      // miinipilduja jääb tahapoole, luure võtab vaatluskoha eesmärgi lähedal
      const stand = spec.indirect ? spec.range * 0.5 : spec.vision * 0.4;
      const d = dist(u, o);
      if (d <= stand * 1.3) continue;
      const k = (d - stand) / d;
      order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + (o.x - u.x) * k, u.y + (o.y - u.y) * k, 200) });
    } else if (dist(u, o) > CONTROL_RADIUS * 0.8) {
      const wing = staff && wingPoint(g, u, o, staff);
      if (wing && order({ kind: 'move', unitId: u.id, to: coverNear(g, u, wing[0], wing[1], 200) })) {
        order({ kind: 'move', unitId: u.id, to: [o.x, o.y], append: true });
        setPace(g, u, scout, known, order);
        continue;
      }
      order({ kind: 'move', unitId: u.id, to: coverNear(g, u, o.x, o.y, CONTROL_RADIUS * 0.6) });
    }
    setPace(g, u, scout, known, order);
  }
}

/** Kiirelt, kui vastast pole lähedal teada; luure läheb kontakti lähedal varjatult. */
function setPace(g: GameState, u: Unit, scout: boolean, known: Contact[], order: (o: Order) => boolean) {
  const n = nearest(u, known), d = n ? dist(u, n) : Infinity;
  const pace = scout && d < 1500 ? 'stealth' : d > 1500 && g.t - u.hitAt > 120 ? 'fast' : 'normal';
  if (u.pace !== pace) order({ kind: 'pace', unitId: u.id, pace });
}

function headingTo(u: Unit, p: { x: number; y: number }): boolean {
  const end = u.route.at(-1) ?? u.path.at(-1);
  return !!end && Math.hypot(end[0] - p.x, end[1] - p.y) < 100;
}

/** Millist eesmärki iga üksus taotleb. */
function assignGoals(g: GameState, side: Side, units: Unit[], known: Contact[], mass: boolean): Map<string, Objective> {
  const out = new Map<string, Objective>();
  const objs = g.scenario.objectives;
  if (!objs.length) return out;
  const ground = units.filter((u) => { const r = UNITS[u.type].role; return r === 'inf' || r === 'afv' || (r === 'truck' && !!u.cargo?.length); });
  const free = new Set(ground);
  const wanted = objs.filter((o) => g.control[o.id] !== side);

  // valve: üks lähim üksus igale hoitavale eesmärgile, kui põhijõududele jääb piisavalt alles
  for (const o of objs) {
    if (g.control[o.id] !== side || (wanted.length && free.size < 2)) continue;
    const u = nearest(o, [...free]);
    if (u) { out.set(u.id, o); free.delete(u); }
  }
  // rünnak: normaal- ja raskel tasemel kõik koos ühele eesmärgile, mis on lähedal ja nõrgalt kaitstud
  if (wanted.length && free.size) {
    const cx = avg([...free], 'x'), cy = avg([...free], 'y');
    const cost = (o: Objective) => dist(o, { x: cx, y: cy }) + 400 * known.filter((c) => dist(c, o) < 500).length;
    const main = wanted.slice().sort((a, b) => cost(a) - cost(b))[0];
    for (const u of free) out.set(u.id, mass ? main : nearest(u, wanted)!);
  } else {
    for (const u of free) out.set(u.id, nearest(u, objs)!);
  }
  for (const u of units) {
    if (out.has(u.id)) continue;
    // luure vaatab ette järgmist eesmärki, toetus järgneb lähimale
    const pool = (wanted.length ? wanted : objs).slice().sort((a, b) => dist(u, a) - dist(u, b));
    out.set(u.id, UNITS[u.type].role === 'rec' && pool.length > 1 ? pool[1] : pool[0]);
  }
  return out;
}

/** Kaudtule siht: kõige rohkem teadaolevaid vastaseid koos, aga mitte omade lähedal. */
function fireTarget(g: GameState, side: Side, u: Unit, known: Contact[]): Contact | null {
  const spec = UNITS[u.type];
  let best: Contact | null = null, score = 0;
  for (const c of known) {
    const d = dist(u, c);
    if (d > spec.range || d < spec.minRange) continue;
    if (g.units.some((f) => f.side === side && dist(f, c) < spec.gun!.safe)) continue;
    const s = known.filter((x) => dist(x, c) < 100).length * (UNITS[c.type].armored ? 0.5 : 1) - (g.t - c.t) / 300;
    if (s > score) { score = s; best = c; }
  }
  return best;
}

const avg = (list: Unit[], k: 'x' | 'y') => list.reduce((n, u) => n + u[k], 0) / list.length;

function nearest<T extends { x: number; y: number }>(u: { x: number; y: number }, list: T[]): T | undefined {
  let b: T | undefined, bd = Infinity;
  for (const o of list) { const d = dist(u, o); if (d < bd) { bd = d; b = o; } }
  return b;
}

/** Otsib antud punkti lähedalt kõige parema varjega maastiku (mets või asula), kuhu üksus pääseb. */
function coverNear(g: GameState, u: Unit, x: number, y: number, r: number): [number, number] {
  const ter = g.scenario.terrain, spd = UNITS[u.type].terrainSpeed;
  let best: [number, number] = [x, y], bc = CONCEAL[terrainAt(ter, x, y)] ?? 1;
  for (let i = 0; i < 12; i++) {
    const a = random(g) * Math.PI * 2, d = random(g) * r;
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    const cls = terrainAt(ter, px, py), c = CONCEAL[cls] ?? 1;
    if (c < bc && cls !== Terrain.water && spd[cls] > 0) { bc = c; best = [px, py]; }
  }
  return best;
}

import type { Contact, GameState, Objective, Order, Pt, Side, Staff, Unit } from './types.js';
import { UNITS } from './units.js';
import { dist, men, random } from './sim.js';
import { allUnits, carrierFor, freeSeats } from './transport.js';

/**
 * Arvutivastase taktika avalike allikate järgi, mängu jaoks lihtsustatud (allikad ja vahemaad: docs/vastane.md).
 *  - Motolaskurid: tuleettevalmistus, kaks ešeloni, jalavägi tuleb maha umbes 400 m enne eesmärki, soomukid toetavad tulega.
 *  - Õhudessant: lühike tuli, osa jõududest läheb eesmärgile tiivalt, võetud eesmärk kaevatakse kohe kaitseks.
 * Üksikute käskude andmine on failis ai.ts; siin on ainult see, mida staap meeles peab ja otsustab.
 */

/** Tuleettevalmistuse pikkus sekundites. Päriselt kuni 40–50 minutit, mängus lühem, et ootamine ei veniks. */
const PREP: Record<'motor' | 'airborne', number> = { motor: 300, airborne: 90 };
/** Teine ešelon hoiab esimesest nii kaugele taha. */
const ECHELON_GAP = 1500;
/** Nii suurte kaotuste korral läheb teine ešelon lahingusse. */
const COMMIT_LOSS = 0.3;
/** Kui kaugelt eesmärgi kõrvalt tiivalt tulija pöörab. */
const FLANK_WIDTH = 800;
/** Mahamineku kaugus eesmärgist ja teadaolevast vastasest: soomukil ja soomuseta veokil. */
const DISMOUNT = { armor: 400, truck: 900 };
/** Lühema maa läheb jalavägi jala. */
const RIDE_MIN = 1200;

// --- Staabi plaan: tehakse üks kord, kui arvuti hakkab poolt juhtima ---

/** Rühm, kuhu üksus kuulub: struktuuri esimesed tasemed, ilma struktuurita kuus järjestikust üksust koos. */
const groupOf = (u: Unit, i: number) => (u.org ? u.org.split('.').slice(0, 3).join('.') : `~${Math.floor(i / 6)}`);

export function staffFor(g: GameState, side: Side): Staff | undefined {
  const kind = g.scenario.doctrine?.[side];
  if ((kind !== 'motor' && kind !== 'airborne') || !g.ai.includes(side)) return undefined;
  g.staff ??= {};
  const old = g.staff[side];
  if (old) return old;
  const own = allUnits(g).filter((u) => u.side === side);
  const main = own.filter((u) => ['inf', 'afv', 'truck'].includes(UNITS[u.type].role));
  const groups = new Map<string, string[]>();
  main.forEach((u, i) => { const k = groupOf(u, i); groups.set(k, [...(groups.get(k) ?? []), u.id]); });
  const list = [...groups.keys()].sort().map((k) => groups.get(k)!);
  const second = kind === 'motor' ? list.slice(list.length - Math.floor(list.length / 3)).flat() : [];
  // üksik rühm läheb tervenisti tiivalt, suuremast jõust iga teine rühm
  const wing = kind === 'airborne' ? list.filter((_, i) => list.length === 1 || i % 2 === 1).flat() : [];
  return (g.staff[side] = {
    prep: own.some((u) => UNITS[u.type].gun) ? g.t + PREP[kind] : g.t,
    second, committed: !second.length, wing, flank: random(g) < 0.5 ? 1 : -1,
    first: main.map((u) => u.id).filter((id) => !second.includes(id)), shot: [],
  });
}

/** Teine ešelon läheb lahingusse, kui esimene on eesmärgi võtnud, kandnud suuri kaotusi või aega on vähe. */
export function commitSecond(g: GameState, side: Side, staff: Staff) {
  if (staff.committed) return;
  const left = allUnits(g).filter((u) => staff.first.includes(u.id)).reduce((n, u) => n + u.hp, 0);
  staff.committed = left < 100 * staff.first.length * (1 - COMMIT_LOSS) || Object.values(g.control).includes(side) || g.t > g.scenario.durationMin * 60 * 0.6;
}

/** Kuhu teine ešelon järgneb: esimese taha. Null, kui ta on juba sobivas kauguses. */
export function followPoint(g: GameState, u: Unit, staff: Staff): Pt | null {
  const lead = g.units.filter((x) => staff.first.includes(x.id));
  if (!lead.length) return null;
  const c = { x: lead.reduce((n, x) => n + x.x, 0) / lead.length, y: lead.reduce((n, x) => n + x.y, 0) / lead.length }, d = dist(u, c);
  if (d <= ECHELON_GAP * 1.15) return null;
  const k = (d - ECHELON_GAP) / d;
  return [u.x + (c.x - u.x) * k, u.y + (c.y - u.y) * k];
}

/** Tiivalt tulija vahepunkt eesmärgi kõrval. Null, kui üksus läheb otse või on juba lähedal. */
export function wingPoint(g: GameState, u: Unit, o: { x: number; y: number }, staff: Staff): Pt | null {
  const d = dist(u, o);
  if (!staff.wing.includes(u.id) || d < RIDE_MIN) return null;
  const px = (-(o.y - u.y) / d) * staff.flank * FLANK_WIDTH, py = ((o.x - u.x) / d) * staff.flank * FLANK_WIDTH;
  const inside = (v: number, max: number) => Math.max(50, Math.min(max - 50, v));
  return [inside(o.x + px, g.scenario.width), inside(o.y + py, g.scenario.height)];
}

// --- Jalaväe peale- ja mahaminek arvuti juhtimisel (iga taktika puhul) ---

const nearestDist = (u: Unit, list: { x: number; y: number }[]) => list.reduce((m, c) => Math.min(m, dist(u, c)), Infinity);

/** Annab peale- või mahamineku käsu. Tagastab true, kui üksus sellel otsustamise korral midagi muud ei tee. */
export function ride(g: GameState, u: Unit, goals: Map<string, Objective>, units: Unit[], known: Contact[], order: (o: Order) => boolean): boolean {
  const spec = UNITS[u.type], goal = goals.get(u.id);
  const far = (x: Unit) => { const o = goals.get(x.id); return !!o && dist(x, o) > RIDE_MIN && nearestDist(x, known) > RIDE_MIN; };
  const idle = (x: Unit) => !x.path.length && !x.route.length;
  if (u.cargo?.length) {
    const limit = spec.armored ? DISMOUNT.armor : DISMOUNT.truck;
    if (g.t - u.hitAt < 10 || nearestDist(u, known) < limit || (goal && dist(u, goal) < limit)) return order({ kind: 'dismount', unitId: u.id });
  }
  // masin, mida mängija ise juhib, võib jääda seisma, seepärast minnakse ainult kaasa liikuva peale
  const car = spec.dismounted && !spec.indirect && idle(u) && far(u) ? carrierFor(g, u) : undefined;
  if (car && units.includes(car)) return order({ kind: 'mount', unitId: u.id });
  // masin ootab, kuni kõrval olev jalavägi peale jõuab
  return spec.seats > 0 && idle(u) && far(u)
    && units.some((x) => UNITS[x.type].dismounted && !UNITS[x.type].indirect && x.hp >= 30 && x.supp < 40 && idle(x) && far(x) && men(x) <= freeSeats(u) && carrierFor(g, x) === u);
}

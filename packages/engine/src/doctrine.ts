import type { Contact, GameState, Objective, Order, Pt, Side, Staff, Unit } from './types.js';
import { UNITS } from './units.js';
import { dist, men, random } from './sim.js';
import { allUnits, carrierFor, freeSeats } from './transport.js';
import { phaseCost, sheetOf, widthFor, type AttackRules } from './enemy.js';

/**
 * Arvutivastase taktika avalike allikate järgi, mängu jaoks lihtsustatud (allikad ja vahemaad: docs/vastane.md).
 *  - Motolaskurid: tuleettevalmistus, kaks ešeloni, jalavägi tuleb maha umbes 400 m enne eesmärki, soomukid toetavad tulega.
 *  - Õhudessant: lühike tuli, osa jõududest läheb eesmärgile tiivalt, võetud eesmärk kaevatakse kohe kaitseks.
 * Kui mängus on vastase lehe koopia (enemy.ts), tulevad arvud sealt; ilma leheta (vanemad mängud) kehtivad siinsed.
 * Üksikute käskude andmine on failis ai.ts; siin on ainult see, mida staap meeles peab ja otsustab.
 */

/** Tuleettevalmistuse pikkus sekundites. Päriselt kuni 40–50 minutit, mängus lühem, et ootamine ei veniks. */
const PREP: Record<'motor' | 'airborne' | 'own', number> = { motor: 300, airborne: 90, own: 0 };
/** Teine ešelon hoiab esimesest nii kaugele taha. */
const ECHELON_GAP = 1500;
/** Nii suurte kaotuste korral läheb teine ešelon lahingusse. */
const COMMIT_LOSS = 0.3;
/** Kui kaugelt eesmärgi kõrvalt tiivalt tulija pöörab. */
const FLANK_WIDTH = 800;
/** Kolonni keskmine kiirus (m/s): selle järgi arvutatakse, millal järgmine masin teele läheb, et vahe jääks lehe järgi õigeks. */
const COLUMN_SPEED = 6;
/** Mahamineku kaugus eesmärgist ja teadaolevast vastasest: soomukil ja soomuseta veokil. */
const DISMOUNT = { armor: 400, truck: 900 };
/** Lühema maa läheb jalavägi jala. */
const RIDE_MIN = 1200;

// --- Staabi plaan: tehakse üks kord, kui arvuti hakkab poolt juhtima ---

/** Rühm, kuhu üksus kuulub: struktuuri esimesed tasemed, ilma struktuurita kuus järjestikust üksust koos. */
const groupOf = (u: Unit, i: number) => (u.org ? u.org.split('.').slice(0, 3).join('.') : `~${Math.floor(i / 6)}`);

export function staffFor(g: GameState, side: Side): Staff | undefined {
  const kind = g.scenario.doctrine?.[side];
  // omade taktika on ainult lehel: ilma leheta mängib arvuti üldiste reeglitega
  if ((kind !== 'motor' && kind !== 'airborne' && (kind !== 'own' || !sheetOf(g.scenario, side))) || !g.ai.includes(side)) return undefined;
  g.staff ??= {};
  const old = g.staff[side];
  if (old) return old;
  const own = allUnits(g).filter((u) => u.side === side), sheet = sheetOf(g.scenario, side);
  // lehe järgi jäävad juhtimismasinad (jagu peal ei ole) lahingrivist taha
  const rear = sheet ? own.filter((u) => u.org && UNITS[u.type].seats > 0 && !own.some((x) => x.org === u.org && UNITS[x.type].role === 'inf')).map((u) => u.id) : [];
  const main = own.filter((u) => ['inf', 'afv', 'truck'].includes(UNITS[u.type].role) && !rear.includes(u.id));
  const groups = new Map<string, string[]>();
  main.forEach((u, i) => { const k = groupOf(u, i); groups.set(k, [...(groups.get(k) ?? []), u.id]); });
  const all = [...groups.keys()].sort().map((k) => groups.get(k)!);
  // lehe järgi lähevad tankid alati esimeses ešelonis otse
  const tank = new Set(sheet ? main.filter((u) => u.type === 'tank').map((u) => u.id) : []), list = all.filter((ids) => !ids.every((id) => tank.has(id)));
  const second = (sheet ? sheet.attack.echelons === 2 : kind === 'motor') ? list.slice(list.length - Math.floor(list.length / 3)).flat() : [];
  // üksik rühm läheb tervenisti tiivalt, suuremast jõust iga teine rühm
  const wing = (sheet ? sheet.attack.flank > 0 : kind === 'airborne') ? list.filter((_, i) => list.length === 1 || i % 2 === 1).flat() : [];
  const prep = own.some((u) => UNITS[u.type].indirect) ? g.t + (sheet ? sheet.attack.prep * 60 : PREP[kind]) : g.t;
  return (g.staff[side] = {
    prep, ...(sheet ? { ...lineUp(g, main, second, prep, sheet, own.some((u) => UNITS[u.type].role === 'rec')), rear } : {}),
    second, committed: !second.length, wing, flank: random(g) < 0.5 ? 1 : -1,
    first: main.map((u) => u.id).filter((id) => !second.includes(id)), shot: [],
  });
}

/** Üksused vasakult paremale suunas (fx, fy) vaadates ja nende jaod samas järjekorras. */
const sideways = (list: Unit[], fx: number, fy: number) => list.slice().sort((a, b) => fx * (a.y - b.y) - fy * (a.x - b.x) || (a.id < b.id ? -1 : 1));
const across = (list: Unit[], fx: number, fy: number) => [...new Set(sideways(list, fx, fy).map((u) => u.org ?? u.id))];

/** Kohad lahingrivis ja kolonnis lehe järgi: jaod on rivis kõrvuti, tankid nende vahel; kolonnis hoiavad masinad lehe vahet. */
function lineUp(g: GameState, main: Unit[], second: string[], prep: number, sheet: NonNullable<ReturnType<typeof sheetOf>>, scouts: boolean): Pick<Staff, 'slot' | 'start' | 'squads'> {
  const slot: Record<string, number> = {}, start: Record<string, number> = {}, m = sheet.march;
  // rivis on järjekord sama, mis alguses kaardil, et jaod teel üksteise eest läbi ei läheks
  const mid = { x: main.reduce((n, u) => n + u.x, 0) / (main.length || 1), y: main.reduce((n, u) => n + u.y, 0) / (main.length || 1) }, o = g.scenario.objectives.slice().sort((a, b) => dist(a, mid) - dist(b, mid))[0] ?? mid;
  const keyOf = (u: Unit) => u.org ?? u.id, squadsOf = (list: Unit[]) => across(list.filter((u) => u.type !== 'tank'), o.x - mid.x, o.y - mid.y);
  const at = (i: number, n: number) => (n > 1 ? i / (n - 1) - 0.5 : 0);
  for (const wave of [main.filter((u) => !second.includes(u.id)), main.filter((u) => second.includes(u.id))]) {
    const squads = squadsOf(wave), tanks = sideways(wave.filter((u) => u.type === 'tank'), o.x - mid.x, o.y - mid.y);
    for (const u of wave) slot[u.id] = u.type === 'tank' ? at(tanks.indexOf(u), tanks.length) * 0.8 : at(squads.indexOf(keyOf(u)), squads.length);
  }
  let s = scouts ? m.scout : 0, plt = '';
  main.filter((u) => !UNITS[u.type].dismounted).forEach((u, i) => {
    const p = (u.org ?? '').split('.').slice(0, 3).join('.');
    if (i && i % m.files === 0) s += p === plt ? m.spacing : m.pltGap;
    plt = p;
    start[u.id] = prep + s / COLUMN_SPEED;
  });
  return { slot, start, squads: squadsOf(main).length };
}

/** Teine ešelon läheb lahingusse, kui esimene on eesmärgi võtnud, kandnud suuri kaotusi või aega on vähe. */
export function commitSecond(g: GameState, side: Side, staff: Staff) {
  if (staff.committed) return;
  const left = allUnits(g).filter((u) => staff.first.includes(u.id)).reduce((n, u) => n + u.hp, 0);
  const loss = (sheetOf(g.scenario, side)?.attack.commitLoss ?? COMMIT_LOSS * 100) / 100;
  staff.committed = left < 100 * staff.first.length * (1 - loss) || Object.values(g.control).includes(side) || g.t > g.scenario.durationMin * 60 * 0.6;
}

/** Kuhu teine ešelon järgneb: esimese taha. Null, kui ta on juba sobivas kauguses. */
export function followPoint(g: GameState, u: Unit, staff: Staff): Pt | null {
  const lead = g.units.filter((x) => staff.first.includes(x.id));
  if (!lead.length) return null;
  const c = { x: lead.reduce((n, x) => n + x.x, 0) / lead.length, y: lead.reduce((n, x) => n + x.y, 0) / lead.length }, d = dist(u, c);
  const gap = sheetOf(g.scenario, u.side)?.attack.depth ?? ECHELON_GAP;
  if (d <= gap * 1.15) return null;
  const k = (d - gap) / d;
  return [u.x + (c.x - u.x) * k, u.y + (c.y - u.y) * k];
}

/** Tiivalt tulija vahepunkt eesmärgi kõrval. Null, kui üksus läheb otse või on juba lähedal. */
export function wingPoint(g: GameState, u: Unit, o: { x: number; y: number }, staff: Staff): Pt | null {
  const d = dist(u, o);
  if (!staff.wing.includes(u.id) || d < RIDE_MIN) return null;
  const w = staff.flank * (sheetOf(g.scenario, u.side)?.attack.flank ?? FLANK_WIDTH), px = (-(o.y - u.y) / d) * w, py = ((o.x - u.x) / d) * w;
  return [inside(o.x + px, g.scenario.width), inside(o.y + py, g.scenario.height)];
}

// --- Vastase lehe laiused, sügavus ja teede valik ---

/** Rünnaku lahingrivi: vahepunkt hargnemise joonel ja koht eesmärgil. Rivi on risti joonega oma algkohast eesmärgini. */
export function linePoint(g: GameState, u: Unit, o: { x: number; y: number }, staff: Staff, a: AttackRules, near: number): { line: Pt | null; goal: Pt } {
  const own = allUnits(g).filter((x) => x.side === u.side && staff.slot?.[x.id] !== undefined), slot = staff.slot?.[u.id];
  if (!own.length || slot === undefined) return { line: null, goal: [o.x, o.y] };
  const hx = own.reduce((n, x) => n + x.home[0], 0) / own.length, hy = own.reduce((n, x) => n + x.home[1], 0) / own.length, d = Math.hypot(o.x - hx, o.y - hy) || 1;
  const fx = (o.x - hx) / d, fy = (o.y - hy) / d, n = staff.squads ?? 1, w = Math.min(widthFor(a.width, n), Math.max(0, n - 1) * a.gap);
  const at = (back: number, lat: number): Pt => [inside(o.x - fx * back - fy * lat, g.scenario.width), inside(o.y - fy * back + fx * lat, g.scenario.height)];
  return { line: dist(u, o) > a.deployAt + 150 ? at(a.deployAt, slot * w) : null, goal: at(0, slot * Math.min(w, near)) };
}

/**
 * Kaitsepositsioonid lehe järgi: jaod eesmärgi ees laiali, teine rivi `depth` meetrit taga, masin jao taga. Kui poolele on
 * positsioonid juba valmis plaanitud (kaevikud), jäävad kõik sinna. Rivi vaatab teadaoleva vastase, muidu vastase kaardiserva poole.
 */
export function holdPosts(g: GameState, side: Side, o: Objective, known: { x: number; y: number }[]): Record<string, Pt> | undefined {
  const sheet = sheetOf(g.scenario, side);
  if (!sheet || g.scenario.units.some((u) => u.side === side && (u.dugIn || u.dig))) return undefined;
  const old = g.posts?.[side];
  if (old?.goal === o.id) return old.at;
  const main = allUnits(g).filter((u) => u.side === side && ['inf', 'afv'].includes(UNITS[u.type].role)), dep = sheet.defend;
  const squads = [...new Set(main.filter((u) => UNITS[u.type].role === 'inf' && u.type !== 'ags').map((u) => u.org ?? u.id))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const c = known.length ? { x: known.reduce((n, k) => n + k.x, 0) / known.length, y: known.reduce((n, k) => n + k.y, 0) / known.length } : { x: side === 'r' ? 0 : g.scenario.width, y: o.y };
  const d = Math.hypot(c.x - o.x, c.y - o.y) || 1, fx = (c.x - o.x) / d, fy = (c.y - o.y) / d, w = widthFor(dep.width, squads.length), at: Record<string, Pt> = {};
  const byPlace = (list: string[]) => across(main.filter((u) => list.includes(u.org ?? u.id)), fx, fy);
  const rows = (dep.echelons === 2 && squads.length > 2 ? [squads.slice(0, Math.ceil((squads.length * 2) / 3)), squads.slice(Math.ceil((squads.length * 2) / 3))] : [squads]).map(byPlace);
  const put = (u: Unit, back: number, k: number) => { const lat = k * w; at[u.id] = [inside(o.x - fx * back - fy * lat, g.scenario.width), inside(o.y - fy * back + fx * lat, g.scenario.height)]; };
  const spread = (i: number, n: number) => (n > 1 ? i / (n - 1) - 0.5 : 0), tanks = sideways(main.filter((u) => u.type === 'tank'), fx, fy), rest: Unit[] = [];
  for (const u of main) {
    if (u.type === 'tank') { put(u, dep.depth / 2, spread(tanks.indexOf(u), tanks.length) * 0.7); continue; }
    const r = rows.findIndex((x) => x.includes(u.org ?? u.id));
    if (r < 0) rest.push(u); else put(u, r * dep.depth + (UNITS[u.type].dismounted ? 0 : 60), spread(rows[r].indexOf(u.org ?? u.id), rows[r].length));
  }
  // rühma relvad (AGM) ja juhtimismasinad rivi taha
  rest.forEach((u, i) => put(u, (UNITS[u.type].dismounted ? 80 : dep.depth + 100), spread(i, rest.length) * 0.6));
  (g.posts ??= {})[side] = { goal: o.id, at };
  return at;
}
const inside = (v: number, max: number) => Math.max(50, Math.min(max - 50, v));

/** Teeotsingu lisakulu lehe järgi: rännakul, vastase või eesmärgi lähedal ja kaitses on oma eelistused. Ainult arvuti juhitaval poolel. */
export function routeOf(g: GameState, u: Unit): Float32Array | undefined {
  const sheet = g.ai.includes(u.side) && u.type !== 'boat' ? sheetOf(g.scenario, u.side) : undefined;
  if (!sheet) return undefined;
  const coa = g.command?.[u.side]?.coa, close = sheet.attack.deployAt;
  const phase = coa === 'defend' || coa === 'delay' ? sheet.defend : Math.min(nearestDist(u, g.scenario.objectives), nearestDist(u, g.contacts[u.side])) <= close ? sheet.attack : sheet.march;
  return phaseCost(g.scenario.terrain, phase);
}

// --- Jalaväe peale- ja mahaminek arvuti juhtimisel (iga taktika puhul) ---

const nearestDist = (u: Unit, list: { x: number; y: number }[]) => list.reduce((m, c) => Math.min(m, dist(u, c)), Infinity);

/** Annab peale- või mahamineku käsu. Tagastab true, kui üksus sellel otsustamise korral midagi muud ei tee. */
export function ride(g: GameState, u: Unit, goals: Map<string, Objective>, units: Unit[], known: Contact[], order: (o: Order) => boolean): boolean {
  const spec = UNITS[u.type], goal = goals.get(u.id);
  const far = (x: Unit) => { const o = goals.get(x.id); return !!o && dist(x, o) > RIDE_MIN && nearestDist(x, known) > RIDE_MIN; };
  const idle = (x: Unit) => !x.path.length && !x.route.length;
  if (u.cargo?.length) {
    const limit = spec.armored ? sheetOf(g.scenario, u.side)?.attack.dismount ?? DISMOUNT.armor : DISMOUNT.truck;
    if (g.t - u.hitAt < 10 || nearestDist(u, known) < limit || (goal && dist(u, goal) < limit)) return order({ kind: 'dismount', unitId: u.id });
  }
  // masin, mida mängija ise juhib, võib jääda seisma, seepärast minnakse ainult kaasa liikuva peale
  const car = spec.dismounted && !spec.indirect && idle(u) && far(u) ? carrierFor(g, u) : undefined;
  if (car && units.includes(car)) return order({ kind: 'mount', unitId: u.id });
  // masin ootab, kuni kõrval olev jalavägi peale jõuab
  return spec.seats > 0 && idle(u) && far(u)
    && units.some((x) => UNITS[x.type].dismounted && !UNITS[x.type].indirect && x.hp >= 30 && x.supp < 40 && idle(x) && far(x) && men(x) <= freeSeats(u) && carrierFor(g, x) === u);
}

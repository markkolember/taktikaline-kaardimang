import type { AiLevel, Contact, GameState, Objective, Order, Pt, Side, Unit } from './types.js';
import { callForFire } from './fires.js';
import { UNITS, speedsOn } from './units.js';
import { specOf } from './arms.js';
import { CONTROL_RADIUS, PINNED, applyOrder, dist, men, random, say } from './sim.js';
import { droneAI } from './drones.js';
import { runColumns } from './column.js';
import { commitSecond, followPoint, holdPosts, linePoint, ride, staffFor, wingPoint } from './doctrine.js';
import { sheetOf } from './enemy.js';
import { SPACING, freeSpot } from './spacing.js';
import { ahead, courseOf, flankPoint, holdPoint } from './commander.js';
import { CONCEAL, Terrain, landAt, terrainAt } from './terrain.js';

/**
 * Mängusisene arvuti: juhib vastast ja neid oma poole üksusi, mida ükski mängija ei juhi.
 * Puhtalt reeglitel põhinev ja deterministlik, ei kasuta ühtegi välist teenust. Arvuti teab vastasest
 * ainult seda, mida tema poole üksused näevad või on näinud (contacts).
 *
 * Iga otsustamise ajal:
 *  1. Pool jagab üksused eesmärkide vahel (valve juba hoitavale, põhijõud ühele rünnaku eesmärgile).
 *  2. Nõrk või laskemoonata üksus taandub algkohta, vajadusel suitsu varjus.
 *  3. Planeeritud marsruut tehakse lõpuni, kui vastane ei sega.
 *  4. Arvuti juhitava poole kaudtuli tuleb tuleplaanist või tulekutse peale (fires.ts). Mängija poole miinipilduja ootab plaani või käsku.
 *  5. Droonidega üksus saadab luuredrooni eesmärgi kohale ja FPV nähtava vastase pihta.
 *  6. Jalavägi sõidab pikema maa masina peal ja tuleb enne eesmärki maha. Valitud taktika (motolaskurid, õhudessant)
 *     lisab tuleettevalmistuse, teise ešeloni ja tiivalt mineku (doctrine.ts).
 *  7. Lahinguüksus läheb nähtava vastase suhtes tuleulatusse, eelistades varjet, muidu oma eesmärgile. Kui eesmärk pole kohale
 *     jõudes veel oma käes ja vastast ei nähta, otsitakse eesmärgi ümbrus läbi. Oma üksused ei lähe samasse punkti.
 *
 * Vastase ülema valitud variant (commander.ts) muudab punkte 1 ja 7: tiivalt minek, kaitse või viivitus.
 * Raskusaste kehtib ainult arvuti juhitavale poolele; mängija poole juhtimata üksused tegutsevad keskmiselt.
 */
const LEVEL: Record<AiLevel, { think: number; memory: number; mass: boolean; smoke: boolean; drones: boolean; together: boolean }> = {
  /** Reageerib aeglaselt, ründab laiali, unustab vastase kohe ning ei kasuta suitsu ega droone. */
  easy: { think: 15, memory: 0, mass: false, smoke: false, drones: false, together: false },
  normal: { think: 5, memory: 60, mass: true, smoke: true, drones: true, together: false },
  /** Reageerib kiiresti, mäletab kaua, hoiab jõu koos. */
  hard: { think: 3, memory: 240, mass: true, smoke: true, drones: true, together: true },
};
/** Kaitses loetakse selle raadiuse sees olev üksus positsioonil olevaks. */
const HOLD_RADIUS = 500;
const levelOf = (l?: AiLevel) => LEVEL[l ?? 'normal'];
export const thinkInterval = (l?: AiLevel) => levelOf(l).think;

export function runAI(g: GameState, side: Side, units: Unit[], visible: Set<string>) {
  const lv = levelOf(g.ai.includes(side) ? g.scenario.aiLevel : 'normal');
  const course = courseOf(g, side), holding = course === 'defend' || course === 'delay';
  const stay = holding && !!g.command?.[side]?.stay;
  const post = holding ? holdPoint(g.scenario, side) : undefined;
  const order = (o: Order) => applyOrder(g, side, o, true);
  const known = g.contacts[side].filter((c) => visible.has(c.id) || g.t - c.t <= lv.memory);
  const seen = known.filter((c) => visible.has(c.id));
  // arvuti täielikult juhitud üksused ründavad (luureüksus luurab), mängija üksused järgivad määratud käitumist
  const modeOf = (u: Unit) => (g.ai.includes(side) || g.auto.includes(u.id) || u.mode === 'manual' ? (UNITS[u.type].role === 'rec' ? 'recon' : 'attack') : u.mode);
  const goals = assignGoals(g, side, units.filter((u) => modeOf(u) !== 'defend'), known, lv.mass);
  const led = (u: Unit) => g.ai.includes(side) || g.auto.includes(u.id);
  // jalavägi sõidab masinaga ka siis, kui mängija on käitumiseks valinud rünnaku
  const riders = units.filter((u) => led(u) || u.mode === 'attack');
  // kaitses ja viivituses saadetakse kõik ühele eesmärgile, muidu jagab staap need ise
  if (post) for (const u of units) goals.set(u.id, post);
  const staff = holding ? undefined : staffFor(g, side);
  if (staff) commitSecond(g, side, staff);
  // vastase lehe järgi (enemy.ts): kaitsepositsioonid, lahingrivi laius ja kolonni vahed
  const sheet = staff || post ? sheetOf(g.scenario, side) : undefined, posts = post && sheet && !stay ? holdPosts(g, side, post, known) : undefined;

  // admini taktikalehe järgi liikuvad üksused; tagasi tuleb nende nimekiri, kellele käsk on juba antud
  const column = runColumns(g, side, units.filter(led), known, seen, order);

  for (const u of units) {
    const spec = specOf(g.scenario, u.type);
    const busy = u.path.length > 0 || u.route.length > 0;
    const home = { x: u.home[0], y: u.home[1] };
    const recentFire = g.t - u.hitAt < 15;
    // hävinud masinast pääsenud juht läheb algkohta tagasi, lahingusse teda ei saadeta
    if (u.part?.crew) { if (!busy && dist(u, home) > 100) order({ kind: 'move', unitId: u.id, to: u.home }); continue; }
    // ootele jäetud üksus (tuli keelatud) hakkab end kaitsma, kui teda tabatakse
    if (u.roe === 'hold' && recentFire) order({ kind: 'roe', unitId: u.id, roe: 'free' });

    if (u.hp < 30 || u.ammo < (spec.gun?.interval === 1 ? 80 : 8)) {
      if (lv.smoke && recentFire && u.smoke > 0 && u.supp > 40) order({ kind: 'smoke', unitId: u.id });
      if (dist(u, home) > 100 && (!busy || !headingTo(u, home))) {
        // algkoht võib olla metsas, kuhu masin tagasi ei pääse: siis lähim vaba koht, mitte kõik samasse ruutu
        const to = passable(g, u, home.x, home.y) ? u.home : coverNear(g, u, home.x, home.y, 60);
        if (dist(u, { x: to[0], y: to[1] }) > SPACING / 2) {
          order({ kind: 'pace', unitId: u.id, pace: 'normal' });
          // ülem peab teadma, miks üksus oma kohalt lahkub
          if (order({ kind: 'move', unitId: u.id, to })) say(g, u, 'fallBack', 60, { why: u.hp < 30 ? 'hp' : 'ammo', left: men(u), of: u.strength! });
        }
      }
      continue;
    }
    // maha surutud üksus ei liigu: suits annab võimaluse eemale saada
    if (u.supp >= PINNED) {
      if (lv.smoke && u.smoke > 1 && u.type !== 'mor') order({ kind: 'smoke', unitId: u.id });
      continue;
    }

    if (column.has(u.id)) continue;
    // viivituse skeem: järgmisele joonele minnakse siis, kui vastane on lähedal või kaotused kasvavad; masin läheb koos oma jaoga
    if (u.fallTo && g.ai.includes(side)) {
      if (course !== 'delay') delete u.fallTo;
      else {
        const squad = u.org ? units.filter((x) => x.org === u.org && UNITS[x.type].role === 'inf') : [];
        if (!(squad.length ? squad : [u]).some((x) => !x.fallTo || pressed(x, seen, specOf(g.scenario, x.type).range))) { if (spec.role === 'inf' && u.digTo < 2) order({ kind: 'dig', unitId: u.id, level: 2 }); continue; }
        const way = u.fallTo;
        delete u.fallTo;
        if (lv.smoke && recentFire && u.smoke > 0) order({ kind: 'smoke', unitId: u.id });
        way.forEach((to, i) => order({ kind: 'move', unitId: u.id, to, append: i > 0 }));
        // edaspidi on see tema koht: siit enam tagasi vanale joonele ei minda
        u.home = [...way.at(-1)!];
        continue;
      }
    }
    // pooleli tagasitõmbumist ei katkestata selleks, et tulistama jääda
    if (stay && course === 'delay' && busy && headingTo(u, home)) continue;
    if (!stay && riders.includes(u) && ride(g, u, goals, riders, known, order)) continue;
    // tühi veok lahingusse ei lähe
    if (spec.role === 'truck' && !u.cargo?.length) continue;

    if (lv.drones) droneAI(g, u, goals.get(u.id), seen, order);
    if (spec.indirect) {
      if (u.fire) continue;
      // iseliikuv relv vahetab pärast tuleülesannet positsiooni, et vastutuli teda ei tabaks
      if (staff?.shot.includes(u.id) && !busy) {
        staff.shot = staff.shot.filter((id) => id !== u.id);
        const a = random(g) * Math.PI * 2;
        if (order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + Math.cos(a) * 300, u.y + Math.sin(a) * 300, 100) })) continue;
      }
      // oma poole juhtimata miinipilduja ootab tuleplaani või käsku, tulekutseid teeb ainult arvuti juhitava poole ülem
      const target = g.ai.includes(side) && u.roe !== 'hold' ? callForFire(g, side, u, seen) : null;
      if (target) {
        if (order({ kind: 'fire', unitId: u.id, to: [target.x, target.y], shell: 'he' })) {
          u.fire!.auto = true;
          u.said.call = g.t;
          if (staff && !spec.dismounted) staff.shot.push(u.id);
        }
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
    const rear = !!staff?.rear?.includes(u.id) && !u.cargo?.length;
    const combat = !scout && !rear && !spec.indirect && spec.role !== 'truck';
    if (mode === 'defend') {
      // hoiab kohta, tuld juhivad tulereeglid; vallutamise missiooniga üksus otsib enne eesmärgi läbi, kui see pole veel oma käes
      const o = combat && u.mission?.kind === 'seize' ? seizing(g, u, u.mission.to) : undefined;
      if (o && foe && fd <= spec.range * 0.9) { if (busy) order({ kind: 'stop', unitId: u.id }); }
      else if (o && !busy) search(g, u, o, order);
      continue;
    }
    if (scout && fd < spec.range * 1.2) {
      // luure ei lasku lahingusse, vaid jääb varju vaatlema
      if (busy) order({ kind: 'stop', unitId: u.id });
      continue;
    }
    // põhijõud ootavad tuleettevalmistuse lõppu, teine ešelon järgneb esimese taga
    if (staff && combat && !(foe && fd < spec.range)) {
      if (g.t < staff.prep) continue;
      // kolonnis läheb järgmine masin teele alles siis, kui eelmine on lehe vahe võrra ees
      const o = goals.get(u.id);
      if (!busy && sheet && o && g.t < (staff.start?.[u.id] ?? 0) && dist(u, o) > sheet.attack.deployAt) continue;
      if (!staff.committed && staff.second.includes(u.id)) {
        const to = busy ? null : followPoint(g, u, staff);
        if (to) order({ kind: 'move', unitId: u.id, to: coverNear(g, u, to[0], to[1], 150) });
        continue;
      }
    }
    // viivitus: kui vastane tuleb lähedale või kaotused kasvavad, tõmbutakse suitsu varjus tagasi
    if (course === 'delay' && foe && combat && (fd < spec.range * 0.6 || (u.hp < 70 && fd < spec.range))) {
      if (!busy || !headingTo(u, home)) {
        if (lv.smoke && recentFire && u.smoke > 0) order({ kind: 'smoke', unitId: u.id });
        const d = dist(u, home), k = d > 400 ? 400 / d : 1;
        if (d > 60) order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + (home.x - u.x) * k, u.y + (home.y - u.y) * k, 100) });
      }
      continue;
    }
    const goal = goals.get(u.id);
    const early = lv.together && !holding && combat && !foe && !!goal && ahead(u, goal, units.filter((x) => goals.get(x.id) === goal && !staff?.second.includes(x.id)));
    const pace = () => (early ? (u.pace !== 'stealth' && order({ kind: 'pace', unitId: u.id, pace: 'stealth' })) : setPace(g, u, scout, known, order));
    if (busy && !(combat && fd < spec.range)) { pace(); continue; }

    if (foe && combat && fd < spec.vision * 1.5) {
      if (fd <= spec.range * 0.9) {
        if (u.path.length) order({ kind: 'stop', unitId: u.id });
        continue;
      }
      // kaitses ja viivituses vastasele vastu ei minda
      if (!holding) {
        const k = (fd - spec.range * 0.75) / fd;
        order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + (foe.x - u.x) * k, u.y + (foe.y - u.y) * k, 150) });
        continue;
      }
    }

    const o = goals.get(u.id);
    // kaitsepositsioon lehe järgi antakse üksusele üks kord
    const spot = combat ? posts?.[u.id] : undefined, sent = (posts && g.posts![side]!.sent) || [];
    if (spot && !sent.includes(u.id)) {
      g.posts![side]!.sent = [...sent, u.id];
      if (dist(u, { x: spot[0], y: spot[1] }) > SPACING && order({ kind: 'move', unitId: u.id, to: coverNear(g, u, spot[0], spot[1], 60) })) continue;
    }
    // kaitses jääb juba kohal olev üksus oma positsioonile ja kaevub
    if (holding && o && combat && (stay || spot || dist(u, o) <= HOLD_RADIUS)) {
      if (spec.role === 'inf' && u.digTo < 2) order({ kind: 'dig', unitId: u.id, level: 2 });
      continue;
    }
    // võetud eesmärk kaevatakse kohe kaitseks
    if (staff && o && spec.role === 'inf' && g.control[o.id] === side && dist(u, o) <= CONTROL_RADIUS) {
      if (u.digTo < 2) order({ kind: 'dig', unitId: u.id, level: 2 });
      continue;
    }
    // skeemi järgi kohale jäädes ei lähe ka toetus ja luure eesmärgile
    if (!o || stay) continue;
    const open = combat && !holding && g.control[o.id] !== side;
    if (dist(u, o) < 60 && !open) continue;
    // tühi soomuk toetab jalaväge tulega tagantpoolt, mitte ei sõida ees eesmärgile
    if (riders.includes(u) && spec.role === 'afv' && spec.seats && !u.cargo?.length && g.control[o.id] !== side && dist(u, o) < 450
      && g.units.some((x) => x.side === side && UNITS[x.type].role === 'inf' && dist(x, u) < 800)) continue;
    if (u.type === 'boat') {
      if (dist(u, o) > spec.range * 0.7) order({ kind: 'move', unitId: u.id, to: [o.x + (random(g) - 0.5) * 800, o.y + (random(g) - 0.5) * 800] });
    } else if (spec.indirect || scout || rear) {
      // miinipilduja ja juhtimismasin jäävad tahapoole, luure võtab vaatluskoha eesmärgi lähedal
      const stand = rear ? Math.max(800, sheet?.attack.deployAt ?? 0) : spec.indirect ? spec.range * 0.5 : spec.vision * 0.4;
      const d = dist(u, o);
      if (d <= stand * 1.3) continue;
      const k = (d - stand) / d;
      order({ kind: 'move', unitId: u.id, to: coverNear(g, u, u.x + (o.x - u.x) * k, u.y + (o.y - u.y) * k, 200) });
    } else if (dist(u, o) > CONTROL_RADIUS * 0.8) {
      const wing = course === 'flank_left' || course === 'flank_right' ? flankPoint(g.scenario, u, o, course === 'flank_left' ? -1 : 1) : staff && wingPoint(g, u, o, staff);
      if (wing && order({ kind: 'move', unitId: u.id, to: coverNear(g, u, wing[0], wing[1], 200) })) {
        order({ kind: 'move', unitId: u.id, to: coverNear(g, u, o.x, o.y, CONTROL_RADIUS * 0.6), append: true });
        pace();
        continue;
      }
      // lehe järgi hargneb pool enne eesmärki lahingrivvi ja iga jagu läheb eesmärgil oma kohta
      const row = staff && sheet ? linePoint(g, u, o, staff, sheet.attack, CONTROL_RADIUS * 1.2) : null;
      if (row?.line && order({ kind: 'move', unitId: u.id, to: coverNear(g, u, row.line[0], row.line[1], 80) })) {
        order({ kind: 'move', unitId: u.id, to: coverNear(g, u, row.goal[0], row.goal[1], 80), append: true });
        pace();
        continue;
      }
      const to = row ? coverNear(g, u, row.goal[0], row.goal[1], 80) : coverNear(g, u, o.x, o.y, CONTROL_RADIUS * 0.6);
      // lähemal kohta ei ole: jäädakse siia, aga oma käes mitteolevat eesmärki otsitakse edasi
      if (dist(u, { x: to[0], y: to[1] }) > SPACING / 2) order({ kind: 'move', unitId: u.id, to });
      else if (open) search(g, u, o, order);
    } else if (open) search(g, u, o, order);
    pace();
  }
}

/** Kas vastane on viivitavale üksusele liiga lähedal. */
function pressed(u: Unit, seen: Contact[], range: number): boolean {
  const foe = nearest(u, seen), d = foe ? dist(u, foe) : Infinity;
  return d < range * 0.6 || (u.hp < 70 && d < range);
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
  const ground = units.filter((u) => { const r = UNITS[u.type].role; return !u.part?.crew && (r === 'inf' || r === 'afv' || (r === 'truck' && !!u.cargo?.length)); });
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
    if (out.has(u.id) || u.part?.crew) continue;
    // luure vaatab ette järgmist eesmärki, toetus järgneb lähimale
    const pool = (wanted.length ? wanted : objs).slice().sort((a, b) => dist(u, a) - dist(u, b));
    out.set(u.id, UNITS[u.type].role === 'rec' && pool.length > 1 ? pool[1] : pool[0]);
  }
  return out;
}

const avg = (list: Unit[], k: 'x' | 'y') => list.reduce((n, u) => n + u[k], 0) / list.length;

function nearest<T extends { x: number; y: number }>(u: { x: number; y: number }, list: T[]): T | undefined {
  let b: T | undefined, bd = Infinity;
  for (const o of list) { const d = dist(u, o); if (d < bd) { bd = d; b = o; } }
  return b;
}

/** Kohad, kus oma teised üksused seisavad või kuhu nad lähevad. */
const takenBy = (g: GameState, u: Unit): Pt[] => g.units.filter((x) => x.side === u.side && x !== u).map((x) => x.route.at(-1) ?? x.path.at(-1) ?? [x.x, x.y]);
const gapTo = (list: Pt[], x: number, y: number) => list.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - y)), Infinity);
const passable = (g: GameState, u: Unit, x: number, y: number) => {
  const cls = terrainAt(g.scenario.terrain, x, y);
  return cls !== Terrain.water && speedsOn(g.scenario.terrain, u.type)[cls] > 0;
};

/** Otsib antud punkti lähedalt kõige parema varjega maastiku (mets või asula), kuhu üksus pääseb ja kus oma üksusi ei ole. */
function coverNear(g: GameState, u: Unit, x: number, y: number, r: number): Pt {
  const ter = g.scenario.terrain, taken = takenBy(g, u);
  let best: Pt | null = null, bc = Infinity;
  for (let i = 0; i <= 12; i++) {
    // esimesena proovitakse punkti ennast
    const a = i ? random(g) * Math.PI * 2 : 0, d = i ? random(g) * r : 0;
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, c = CONCEAL[landAt(ter, px, py)] ?? 1;
    if (c < bc && passable(g, u, px, py) && gapTo(taken, px, py) >= SPACING) { bc = c; best = [px, py]; }
  }
  return best ?? freeSpot(g, u, [x, y]) ?? [x, y];
}

/** Eesmärk, mida vallutama saadetud üksus pole veel oma poolele saanud: missiooni sihtkohas ja üksus on selle juures. */
const seizing = (g: GameState, u: Unit, to: Pt): Objective | undefined =>
  g.scenario.objectives.find((o) => g.control[o.id] !== u.side && Math.hypot(o.x - to[0], o.y - to[1]) <= CONTROL_RADIUS && dist(u, o) <= CONTROL_RADIUS * 2);

/** Eesmärgi ümbruse läbiotsimine: minnakse sinna, kus oma üksusi kõige vähem on. Nii jagavad kõik ala omavahel ära. */
function search(g: GameState, u: Unit, o: Objective, order: (o: Order) => boolean) {
  const taken = [...takenBy(g, u), [u.x, u.y] as Pt];
  let best: Pt | null = null, bd = SPACING;
  for (let i = 0; i < 12; i++) {
    const a = random(g) * Math.PI * 2, d = Math.sqrt(random(g)) * CONTROL_RADIUS, x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d;
    const gap = gapTo(taken, x, y);
    if (gap > bd && passable(g, u, x, y)) { bd = gap; best = [x, y]; }
  }
  if (best) order({ kind: 'move', unitId: u.id, to: best });
}

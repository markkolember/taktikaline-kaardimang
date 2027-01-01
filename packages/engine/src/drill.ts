/**
 * KIHT: MÄNGUMOOTOR. Jalavägi sõidukis liikumise ajal: tee masina juurde, mahatulek sihtkohas ja tegutsemine kontakti sattudes.
 * Kontakt on tule alla sattumine või vastase nägemine tema laskekauguses. Siis läheb masin ise lähimasse varju, peal olijad tulevad maha,
 * lähevad lähimasse varju, kust saab vastu lasta, annavad kattetuld ja võtavad ringkaitse. Tulerelvaga soomuk toetab neid tulega.
 * Veoautoga varitsusse sõitmine on väga kulukas (ambush). Reegel on mõlemal poolel ja nii mängija kui ka arvuti juhitud üksustel sama.
 */
import { specOf } from './arms.js';
import { findPath } from './path.js';
import { lineOfSight } from './sight.js';
import { CLOSE_AT, PINNED, SMOKE_RADIUS, SMOKE_TIME, dist, men, random, say, setPath } from './sim.js';
import { SPACING } from './spacing.js';
import { Terrain, terrainAt } from './terrain.js';
import { MOUNT_RADIUS, dismount, freeSeats, mount, unload } from './transport.js';
import { noteDamage, type Hits } from './damage.js';
import type { GameState, Pt, Side, Unit } from './types.js';
import { UNITS, canEnter } from './units.js';
import { smokeFactor } from './weather.js';
import { shelterAt } from './works.js';

/** Kui vana tabamus loeb veel tule all olemiseks (s). */
const FRESH = 3;
/** Kui kaugelt otsib varju masin ja kui kaugelt jalavägi (m). */
const COVER_CAR = 250, COVER_FOOT = 120;

/**
 * Varitsus: kolmemeheline meeskond tekitab autos istuvale jaole keskmiselt nii suured kaotused (osa jaost), ilma liivakottideta ja nendega.
 * Need kaks arvu on Markko antud; kauguse, soomuki ja suurema varitsuse arvestus on mängu valik.
 */
export const AMBUSH = { bare: 0.75, bags: 0.25, men: 3, near: 250, far: 450, spread: 0.3, again: 300 } as const;

type Spot = { x: number; y: number };
/** Kontakt: `from` on vastase suund; puudub, kui tuli tuleb nägemata kohast. */
interface Touch { from?: Spot; foe?: Unit; fire: boolean }

/** Kas peal olijatega masin on kontaktis. `seen` on vastased, mida oma pool praegu näeb. */
export function inContact(g: GameState, v: Unit, seen: Set<string>): Touch | null {
  const foes = g.units.filter((e) => e.side !== v.side && seen.has(e.id) && !UNITS[e.type].indirect && UNITS[e.type].role !== 'truck' && !e.part?.crew && dist(e, v) <= specOf(g.scenario, e.type).range)
    .sort((a, b) => dist(a, v) - dist(b, v));
  if (g.t - v.hitAt <= FRESH) {
    const shooter = g.units.find((e) => v.attackedBy.includes(e.id)), blast = g.rounds.filter((r) => r.at <= g.t).sort((a, b) => dist(a, v) - dist(b, v))[0];
    const foe = shooter ?? foes[0];
    return { from: foe ?? blast, foe, fire: true };
  }
  return foes.length ? { from: foes[0], foe: foes[0], fire: false } : null;
}

/** Üksus tegutseb kontakti peale ise; arvuti annab talle uue käsu alles siis, kui ta on varjes. */
export const drilling = (g: GameState, u: Unit) => u.drillAt !== undefined && g.t - u.drillAt < 60 && (g.t - u.drillAt < 15 || u.path.length > 0);

const length = (from: Spot, p: Pt[]) => p.reduce((n, q, i) => n + Math.hypot(q[0] - (i ? p[i - 1][0] : from.x), q[1] - (i ? p[i - 1][1] : from.y)), 0);

/**
 * Viib üksuse lähimasse varju. Kes vastaseni laseb, otsib metsa, asulat või kaevikut, kust vastast näha on, ja jääb selle puudumisel paigale tulistama.
 * Teised lähevad kohta, mida vastane ei näe. Kui varju ei ole, tõmbub masin vastasest eemale.
 */
function takeCover(g: GameState, u: Unit, from: Spot | undefined, fights: boolean) {
  const ter = g.scenario.terrain, foot = UNITS[u.type].dismounted, r = foot ? COVER_FOOT : COVER_CAR, step = 20, now = from ? dist(u, from) : 0;
  const taken = g.units.filter((x) => x !== u && x.side === u.side).map((x) => x.path.at(-1) ?? ([x.x, x.y] as Pt));
  const covered = (x: number, y: number) => {
    const cls = terrainAt(ter, x, y);
    const thick = cls === Terrain.forest || cls === Terrain.town || (foot && shelterAt(g, { ...u, x, y }) < 1), open = !!from && lineOfSight(ter, from.x, from.y, x, y);
    return fights ? thick && open && Math.hypot(x - from!.x, y - from!.y) <= specOf(g.scenario, u.type).range : thick || (!!from && !open);
  };
  const spots: { p: Pt; d: number; gain: number }[] = [];
  for (let dy = -r; dy <= r; dy += step) for (let dx = -r; dx <= r; dx += step) {
    const x = u.x + dx, y = u.y + dy, d = Math.hypot(dx, dy);
    if (d > r || x < 0 || y < 0 || x > g.scenario.width || y > g.scenario.height || terrainAt(ter, x, y) === Terrain.water || !canEnter(u.type, terrainAt(ter, x, y), ter)) continue;
    if (taken.some((p) => Math.hypot(p[0] - x, p[1] - y) < SPACING * 0.75)) continue;
    spots.push({ p: [x, y], d, gain: from ? Math.hypot(x - from.x, y - from.y) - now : 0 });
  }
  const go = (s: { p: Pt; d: number }) => {
    if (s.d < 1) return true;
    const p = findPath(ter, u.type, [u.x, u.y], s.p, 20_000);
    if (!p || length(u, p) > s.d * 2.5 + 50) return false;
    u.path = p;
    return true;
  };
  // vastasele lähemale minek on kallim kui eemaldumine
  spots.sort((a, b) => a.d + Math.max(0, -a.gain) * 1.5 - (b.d + Math.max(0, -b.gain) * 1.5));
  let tries = 0;
  for (const s of spots) if (covered(s.p[0], s.p[1])) { if (go(s)) return; if (++tries >= 6) break; }
  if (foot || fights || !from) return;
  for (const s of spots.sort((a, b) => b.gain - a.gain).slice(0, 6)) if (s.gain > 50 && go(s)) return;
}

/** Tegutsemine kontakti sattudes. Vee peal maha ei saa: siis sõidetakse edasi. */
function react(g: GameState, v: Unit, touch: Touch) {
  if (terrainAt(g.scenario.terrain, v.x, v.y) === Terrain.water) return;
  const list = unload(g, v);
  g.units.push(...list);
  for (const u of [v, ...list]) {
    Object.assign(u, { path: [], route: [], fire: null, drillAt: g.t });
    delete u.mission; delete u.drop; delete u.boardTo;
    // vastu lastakse kohe, ka siis, kui tuli oli sõidu ajaks keelatud
    u.roe = 'free';
  }
  if (touch.fire && v.smoke > 0) {
    v.smoke--;
    g.smokes.push({ x: v.x, y: v.y, r: SMOKE_RADIUS, until: g.t + SMOKE_TIME * smokeFactor(g.weather) });
  }
  // kas üksus ulatub oma relvadega vastaseni; kergrelvadega soomuki vastu ei jääda lagedale
  const foe = touch.foe, hard = !!foe && UNITS[foe.type].armored;
  const fights = (u: Unit) => !!foe && !UNITS[u.type].indirect && UNITS[u.type].role !== 'truck' && u.ammo > 0 && dist(u, foe) <= specOf(g.scenario, u.type).range && (!hard || (UNITS[u.type].armored ? UNITS[u.type].anti >= 1 : dist(u, foe) <= CLOSE_AT));
  for (const c of list) { c.ring = true; if (c.supp < PINNED) takeCover(g, c, touch.from, fights(c)); }
  takeCover(g, v, touch.from, fights(v));
  say(g, v, 'drill', 0, { who: list.map((c) => c.name).join(', '), why: touch.fire ? 'fire' : 'seen' });
}

/**
 * Varitsus: soomustamata auto, mille peal on mehed, saab lähedalt otsetuld, enne kui keegi maha jõudis. Kaotused tulevad korraga.
 * Suurem varitsus teeb rohkem kahju; kaugus vähendab seda. Vähemalt üks mees jääb ellu. Soomukis kaitseb mehi soomus (transport.ts).
 */
function ambush(g: GameState, v: Unit) {
  if (UNITS[v.type].armored || !v.attackedBy.length || g.t - (v.ambushAt ?? -Infinity) < AMBUSH.again) return;
  const weight = g.units.filter((e) => v.attackedBy.includes(e.id)).reduce((n, e) => n + (UNITS[e.type].dismounted ? men(e) : 6) * Math.max(0, Math.min(1, (AMBUSH.far - dist(e, v)) / (AMBUSH.far - AMBUSH.near))), 0) / AMBUSH.men;
  if (weight <= 0) return;
  v.ambushAt = g.t;
  const mean = 1 - (1 - (v.bags ? AMBUSH.bags : AMBUSH.bare)) ** Math.min(4, weight), part = () => Math.max(0, Math.min(1, mean + (random(g) - 0.5) * AMBUSH.spread));
  const all = v.cargo!.reduce((n, c) => n + men(c), 0);
  const hit = part(), hits: Hits = new Map([[v.id, { by: { direct: hit * 50 }, src: v.attackedBy[0] }]]), crew = men(v);
  for (const c of v.cargo!) {
    // kaotused täismeestena, et väikese jao puhul ümardamine keskmist ei nihutaks
    const before = men(c), gone = Math.min(before - 1, Math.floor(before * part() + random(g)));
    c.hp = Math.max(1, c.hp - (gone * 100) / c.strength!);
    noteDamage(g, c, hits, before, false, v);
  }
  v.hp = Math.max(1, v.hp - hit * 50);
  noteDamage(g, v, hits, crew, false);
  say(g, v, 'ambush', 0, { lost: all - v.cargo!.reduce((n, c) => n + men(c), 0), of: all });
}

/**
 * Varitseja tuledistsipliin: peidus ja märkamata jalavägi laseb meestega auto lähedale, enne kui tule avab. Nii on see vaba tule korral;
 * keelatud tuli jääb keelatuks. Oodatakse ainult seni, kuni auto läheneb ja keegi varitsejat ei näe ega tulista.
 */
export function liesInWait(g: GameState, u: Unit, v: Unit, vis: Record<Side, Set<string>>): boolean {
  if (!v.cargo?.length || UNITS[v.type].armored || !v.path.length || !UNITS[u.type].dismounted || u.path.length || dist(u, v) <= AMBUSH.near) return false;
  if (vis[v.side].has(u.id) || g.t - u.hitAt < 30) return false;
  const cls = terrainAt(g.scenario.terrain, u.x, u.y), [x, y] = v.path[0];
  return (cls === Terrain.forest || cls === Terrain.town || shelterAt(g, u) < 1) && (x - v.x) * (u.x - v.x) + (y - v.y) * (u.y - v.y) > 0;
}

/** Iga samm: masina juurde minejad, sihtkohta jõudnud masinad ja kontakt. */
export function runRides(g: GameState, vis: Record<Side, Set<string>>) {
  for (const u of g.units.filter((x) => x.boardTo)) {
    const v = g.units.find((x) => x.id === u.boardTo && x.side === u.side);
    if (!v || freeSeats(v) < men(u)) { delete u.boardTo; u.path = []; say(g, u, 'mountNone', 10); continue; }
    if (u.supp >= PINNED) continue;
    if (dist(u, v) <= MOUNT_RADIUS) { u.path = []; if (!v.path.length) mount(g, u, v.id); }
    else if (!u.path.length && !setPath(g, u, [v.x, v.y])) { delete u.boardTo; say(g, u, 'noRoute'); }
  }
  for (const v of g.units.filter((x) => x.cargo?.length)) {
    if (v.drop && !v.path.length && !v.route.length) { delete v.drop; dismount(g, v); continue; }
    ambush(g, v);
    if ((v.calm ?? 0) > g.t) continue;
    const touch = inContact(g, v, vis[v.side]);
    if (touch) react(g, v, touch);
  }
}

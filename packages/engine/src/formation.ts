import type { GameState, Pt, Unit } from './types.js';
import { UNITS, canEnter } from './units.js';
import { terrainAt } from './terrain.js';
import { slotsOf } from './teams.js';

/**
 * Jao rivi ja vaatlussuunad. Jagu on mängus üks üksus, mille ümber võitlejad paiknevad: vaikimisi rivis, aga mängija
 * võib seisval jaol iga võitleja omale kohale panna ja talle vaatlussuuna anda. Kui jagu liigub, võtab ta jälle rivi
 * ja vaatab liikumise suunas. Suunad on tuhandikes (6400 = täisring, 0 = põhi, päripäeva).
 * Lahingu arvutus käib endiselt jao kohta: võitleja koht ja vaatlussuund on praegu juhtimise ja kaardi jaoks.
 */
export const MILS = 6400;
/** Võitlejate vahe rivis ja kui kaugel jao keskpunktist võib üksik võitleja olla (meetrites). */
const GAP = 5;
export const POST_RADIUS = 60;

/** Võitleja koht jao keskpunkti suhtes; `to` on koht, kuhu ta parajasti läheb. */
export interface Post { x: number; y: number; to?: Pt }
export interface Soldier { slot: number; dx: number; dy: number; look: number }

/** Seisund, millest võitlejate kohad arvutatakse: sama mootoris ja brauseris. */
export interface Stance { watch?: number; posts?: Record<number, Post>; looks?: Record<number, number>; path?: Pt[] }

export const milsTo = (dx: number, dy: number) => Math.round(((Math.atan2(dx, -dy) / (2 * Math.PI)) * MILS + MILS)) % MILS;
export const milsRad = (m: number) => (m / MILS) * 2 * Math.PI;
const wrap = (m: number) => ((Math.round(m) % MILS) + MILS) % MILS;

// --- Rivi: seistes ahelik, mille äärmised vaatavad külgedele, liikudes kiil, mille tagumine vaatab selja taha ---

export function formation(slots: number[], look: number, moving: boolean): Soldier[] {
  const n = slots.length, a = milsRad(look), cos = Math.cos(a), sin = Math.sin(a), last = n - 1;
  return slots.map((slot, i) => {
    let side: number, fwd: number, turn: number;
    if (moving) {
      // kiil: esimene ees, teised kordamööda vasakul ja paremal tagapool
      const row = Math.ceil(i / 2), s = i % 2 ? -1 : 1;
      side = s * row * GAP; fwd = (n / 4 - row) * GAP;
      turn = i === 0 ? 0 : i === last && n > 3 ? MILS / 2 : s * 800;
    } else {
      side = (i - last / 2) * GAP; fwd = i % 2 ? -GAP : 0;
      turn = n > 1 ? ((i / last) * 2 - 1) * 800 : 0;
    }
    return { slot, dx: side * cos + fwd * sin, dy: side * sin - fwd * cos, look: wrap(look + turn) };
  });
}

/** Võitlejate tegelikud kohad ja suunad: rivi, mille asemel kehtivad mängija antud kohad ja suunad. */
export function soldiers(u: Stance, slots: number[]): Soldier[] {
  return formation(slots, u.watch ?? 0, !!u.path?.length).map((s) => {
    const p = u.posts?.[s.slot];
    return { slot: s.slot, dx: p?.x ?? s.dx, dy: p?.y ?? s.dy, look: u.looks?.[s.slot] ?? s.look };
  });
}

// --- Käsud ja samm ---

/** Ringkaitse: võitlejad ringis, igaüks vaatab keskelt välja. */
function takeRing(u: Unit) {
  const slots = slotsOf(u), n = slots.length, r = Math.max(GAP, (n * GAP) / (2 * Math.PI));
  if (n < 2) return;
  const at = slots.map((s, i) => { const a = (i / n) * 2 * Math.PI; return { s, x: Math.sin(a) * r, y: -Math.cos(a) * r, look: wrap((i / n) * MILS) }; });
  u.posts = Object.fromEntries(at.map((p) => [p.s, { x: p.x, y: p.y }]));
  u.looks = Object.fromEntries(at.map((p) => [p.s, p.look]));
}

const canPost = (u: Unit) => UNITS[u.type].dismounted && !u.path.length && !u.route.length;

/** Saadab ühe võitleja uuele kohale seisva jao ümbruses. */
export function postSoldier(g: GameState, u: Unit, slot: number, to: Pt): boolean {
  const { width, height, terrain } = g.scenario, slots = slotsOf(u);
  if (!canPost(u) || !slots.includes(slot) || Math.hypot(to[0] - u.x, to[1] - u.y) > POST_RADIUS) return false;
  if (to[0] < 0 || to[1] < 0 || to[0] > width || to[1] > height || !canEnter(u.type, terrainAt(terrain, to[0], to[1]))) return false;
  // esimese liigutamisega jäävad kõik teised sinna, kus nad praegu on
  if (!u.posts) u.posts = Object.fromEntries(soldiers(u, slots).map((s) => [s.slot, { x: s.dx, y: s.dy }]));
  const from = u.posts[slot] ?? { x: 0, y: 0 };
  u.posts[slot] = { x: from.x, y: from.y, to: [to[0] - u.x, to[1] - u.y] };
  return true;
}

/** Vaatlussuund punkti poole: ühele võitlejale või tervele üksusele (siis pöörab terve rivi). */
export function lookAt(u: Unit, to: Pt, slot?: number): boolean {
  if (slot === undefined) {
    if (Math.hypot(to[0] - u.x, to[1] - u.y) < 1) return false;
    u.watch = milsTo(to[0] - u.x, to[1] - u.y);
    delete u.looks;
    return true;
  }
  const s = soldiers(u, slotsOf(u)).find((x) => x.slot === slot);
  if (!s || !canPost(u)) return false;
  const dx = to[0] - u.x - s.dx, dy = to[1] - u.y - s.dy;
  if (Math.hypot(dx, dy) < 1) return false;
  u.looks = { ...u.looks, [slot]: milsTo(dx, dy) };
  return true;
}

/** Üks samm: liikuv üksus võtab rivi ja vaatab liikumise suunas, seisval jaol lähevad võitlejad oma kohtadele. */
export function stepFormation(u: Unit, dt: number) {
  if (u.path.length) {
    delete u.posts; delete u.looks;
    const [x, y] = u.path[0], d = Math.hypot(x - u.x, y - u.y);
    if (d < 1) return;
    // sujuv pööre, et teekonna väikesed nurgad rivi ei loksutaks
    const now = u.watch ?? milsTo(x - u.x, y - u.y), turn = ((milsTo(x - u.x, y - u.y) - now + MILS * 1.5) % MILS) - MILS / 2;
    u.watch = wrap(now + turn * Math.min(1, dt / 2));
    return;
  }
  if (u.ring && !u.posts) takeRing(u);
  for (const p of Object.values(u.posts ?? {})) {
    if (!p.to) continue;
    const dx = p.to[0] - p.x, dy = p.to[1] - p.y, d = Math.hypot(dx, dy), can = UNITS[u.type].speed * dt;
    if (d <= can) { p.x = p.to[0]; p.y = p.to[1]; delete p.to; } else { p.x += (dx / d) * can; p.y += (dy / d) * can; }
  }
}

/** Alguses vaatab üksus sinna, kuhu ta läheb, muidu lähima eesmärgi või mänguala keskpaiga poole. */
export function firstLook(u: { x: number; y: number; route: Pt[] }, objectives: { x: number; y: number }[], width: number, height: number): number {
  const near = objectives.filter((o) => Math.hypot(o.x - u.x, o.y - u.y) > 50).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
  const [x, y] = u.route[0] ?? (near ? [near.x, near.y] : [width / 2, height / 2]);
  return milsTo(x - u.x, y - u.y);
}

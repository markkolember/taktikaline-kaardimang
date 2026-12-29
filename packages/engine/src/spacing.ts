/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus). Oma üksuste vahed: kaks üksust ei jää samasse punkti seisma ega kõnni teineteise seljas.
 * Reegel kehtib kõigile käskudele ühtemoodi (mängija käsk, missioon, plaani marsruut, arvuti), sest seda kontrollib liikumine ise (sim.ts move).
 */
import type { GameState, Pt, Unit } from './types.js';
import { cellCenter, terrainAt } from './terrain.js';
import { UNITS, canEnter } from './units.js';
import { rootOf } from './teams.js';

/** Nii suur vahe (m) jäetakse oma üksuste vahele, kui neile kohta valitakse. */
export const SPACING = 40;
/** Sihtkoht on hõivatud, kui teine oma üksus on sellest lähemal kui see osa vahest: rivi 40 m vahega jääb puutumata. */
const TAKEN = 0.75;
/** Sama jao meeskonnad võivad olla lähemal, muidu ei saaks nad koos tegutseda. */
const TEAM_GAP = 15;
/** Nii lähedal sihtkohale vaadatakse, kas see on vaba. Varem ei tasu: teised üksused võivad sealt veel ära minna. */
const LOOK_AHEAD = 80;
/** Nii lähedal ees liikuva oma üksuse taga võetakse hoog maha. */
const FOLLOW = 30;
const SLOW = 0.3;
/** Algkohas loeb samaks punktiks ainult see, mis on sisuliselt sama koht: mängija enda paigutust muidu ei muudeta. */
const SAME_SPOT = 5;
/** Teel või lahingus peatunud üksused hargnevad, kui nad on teineteisele lähemal kui see osa vahest. */
const BUNCHED = 0.6;

const end = (u: Unit): Pt => u.route.at(-1) ?? u.path.at(-1) ?? [u.x, u.y];
const needed = (a: Unit, b: Unit) => (rootOf(a) === rootOf(b) ? TEAM_GAP : SPACING);
const passable = (g: GameState, u: Unit, x: number, y: number) =>
  x >= 0 && y >= 0 && x <= g.scenario.width && y <= g.scenario.height && canEnter(u.type, terrainAt(g.scenario.terrain, x, y), g.scenario.terrain);

/** Lähim vaba koht punktile: üksus pääseb sinna ja ühegi oma üksuse seisukoht ega sihtkoht pole liiga lähedal. Kuni 500 m; muidu null. */
export function freeSpot(g: GameState, u: Unit, to: Pt): Pt | null {
  const ter = g.scenario.terrain, cx = Math.floor(to[0] / ter.cell), cy = Math.floor(to[1] / ter.cell);
  const taken = g.units.filter((x) => x.side === u.side && x !== u).map((x) => ({ p: end(x), d: needed(u, x) }));
  const free = (x: number, y: number) => passable(g, u, x, y) && taken.every((k) => Math.hypot(k.p[0] - x, k.p[1] - y) >= k.d);
  if (free(to[0], to[1])) return to;
  let best: Pt | null = null, bd = Infinity;
  // ring on ruudukujuline, seega vaadatakse veel nii kaugele, kui nurgas olev koht võiks olla lähemal kui järgmise ringi serv
  for (let r = 0; r * ter.cell <= 500 && (r - 1) * ter.cell < bd; r++) for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
    if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r || i < 0 || j < 0 || i >= ter.w || j >= ter.h) continue;
    const p = cellCenter(ter, j * ter.w + i), d = Math.hypot(p[0] - to[0], p[1] - to[1]);
    if (d < bd && free(p[0], p[1])) { bd = d; best = p; }
  }
  return best;
}

/** Kas koha on hõivanud teine oma üksus: seisab seal või jõuab sinna enne (kes on nimekirjas eespool, see jätab koha endale). */
export function spotTaken(g: GameState, u: Unit, to: Pt): boolean {
  const me = g.units.indexOf(u);
  return g.units.some((x, i) => {
    if (x === u || x.side !== u.side) return false;
    const moving = x.path.length > 0 || x.route.length > 0, p = end(x);
    return (!moving || i < me) && Math.hypot(p[0] - to[0], p[1] - to[1]) < needed(u, x) * TAKEN;
  });
}

/** Uus sihtkoht üksusele, mille teekonna lõpp on lähedal ja hõivatud. Null, kui muuta pole vaja või vaba kohta ei ole. */
export function betterEnd(g: GameState, u: Unit): Pt | null {
  const to = u.path.at(-1);
  if (!to || u.route.length || Math.hypot(to[0] - u.x, to[1] - u.y) > LOOK_AHEAD || !spotTaken(g, u, to)) return null;
  return freeSpot(g, u, to);
}

/** Tempo kordaja: teise oma üksuse kannul liikuja aeglustub, kuni vahe on käes. Päris seisma ei jääda, et keegi teed ei sulgeks. */
export function followPace(g: GameState, u: Unit): number {
  const head = (x: Unit) => { const dx = x.path[0][0] - x.x, dy = x.path[0][1] - x.y, n = Math.hypot(dx, dy) || 1; return [dx / n, dy / n]; };
  const [ux, uy] = head(u);
  let seen = false;
  for (const x of g.units) {
    if (x === u) { seen = true; continue; }
    if (x.side !== u.side || !x.path.length) continue;
    const dx = x.x - u.x, dy = x.y - u.y, d = Math.hypot(dx, dy);
    if (d >= Math.min(FOLLOW, needed(u, x))) continue;
    const [hx, hy] = head(x);
    if (hx * ux + hy * uy < 0.3) continue;
    // samas punktis läheb ees see, kes on nimekirjas eespool
    if (d < 1 ? !seen : dx * ux + dy * uy > 0.5 * d) return SLOW;
  }
  return 1;
}

/** Koht üksusele, mis jäi seisma teise oma üksuse otsa: kolonn peatus, käsk katkes või plaanis pandi kaks samasse punkti. Kaevunud üksust ei liigutata. */
export function stepAside(g: GameState, u: Unit): Pt | null {
  if (u.path.length || u.route.length || u.fire || u.dug >= 1) return null;
  const me = g.units.indexOf(u), away = Math.hypot(u.x - u.home[0], u.y - u.home[1]) > SPACING;
  const on = g.units.some((x, i) => x !== u && x.side === u.side && !x.path.length && Math.hypot(x.x - u.x, x.y - u.y) < (away ? needed(u, x) * BUNCHED : SAME_SPOT) && (i < me || x.dug >= 1));
  return on ? freeSpot(g, u, [u.x, u.y]) : null;
}

/** Jalgsi liikuja (UNITS.dismounted). */
export const onFoot = (u: Pick<Unit, 'type'>) => UNITS[u.type].dismounted;

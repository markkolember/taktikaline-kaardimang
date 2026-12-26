import type { GameState, Graphic, Pt, Side, Unit } from './types.js';
import { UNITS } from './units.js';

/** Kaitserajatised, mis mõjutavad mängu. Muud joonised (piirjooned, tegevused) on ainult info. */
export const WORK_TYPES = ['trench', 'bunker', 'strongpoint', 'wire', 'atditch', 'minefield'] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const isWork = (gtype: string): gtype is WorkType => (WORK_TYPES as readonly string[]).includes(gtype);

/** Kui lähedal kaevikule või punkrile on üksus selle varjes (üksus on kaardil üks punkt, aga hõivab ala). */
const SHELTER_DIST = 30;
/** Tõke mõjub nii lähedal. */
const OBSTACLE_DIST = 10;
/** Nii kaugelt märgatakse vastase rajatist. */
export const WORK_SPOT_DIST = 200;

const SHELTER: Partial<Record<WorkType, number>> = { trench: 0.5, bunker: 0.3, strongpoint: 0.55 };

export function distToLine(x: number, y: number, pts: Pt[]): number {
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + dx * k - x, ay + dy * k - y));
  }
  return best;
}

export function inside(x: number, y: number, ring: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const isAreaWork = (gtype: string) => gtype === 'strongpoint' || gtype === 'minefield';
const near = (w: Graphic, x: number, y: number, r: number) =>
  isAreaWork(w.gtype) ? inside(x, y, w.pts) || distToLine(x, y, [...w.pts, w.pts[0]]) <= r : distToLine(x, y, w.pts) <= r;

const worksOf = (g: GameState) => (g.scenario.graphics ?? []).filter((w) => !w.est && isWork(w.gtype) && w.pts.length > 0);

/** Kahju kordaja rajatise varjes (1 = varjet pole). Kaevikut saab kasutada kumbki pool. */
export function shelterAt(g: GameState, u: Unit): number {
  if (!UNITS[u.type].dismounted) return 1;
  let k = 1;
  for (const w of worksOf(g)) {
    const s = SHELTER[w.gtype as WorkType];
    if (s !== undefined && s < k && near(w, u.x, u.y, w.gtype === 'strongpoint' ? 0 : SHELTER_DIST)) k = s;
  }
  return k;
}

/** Kiiruse kordaja tõkke juures: traat peatab jalaväge, tankitõrjekraav soomukeid. */
export function obstacleAt(g: GameState, u: Unit): number {
  if (u.type === 'boat' || u.type === 'eng') return 1;
  let k = 1;
  for (const w of worksOf(g)) {
    const slow = w.gtype === 'wire' ? (UNITS[u.type].armored ? 0.4 : 0.15) : w.gtype === 'atditch' ? (UNITS[u.type].armored ? 0.04 : 0.5) : 1;
    if (slow < k && near(w, u.x, u.y, OBSTACLE_DIST)) k = slow;
  }
  return k;
}

/** Kas üksus on miiniväljal, mida ta oma poole omana ei tunne. Pioneerid leiavad miinid üles ja läbivad välja. */
export function onMines(g: GameState, u: Unit): boolean {
  return u.type !== 'boat' && u.type !== 'eng' && worksOf(g).some((w) => w.gtype === 'minefield' && w.color !== u.side && inside(u.x, u.y, w.pts));
}

/** Vastase rajatised, mida pool on leidnud. */
export function discover(g: GameState, side: Side) {
  for (const w of worksOf(g)) {
    if (w.color === side || w.color === 'k' || g.found[side].includes(w.id)) continue;
    // miinivälja märkab alles päris lähedalt
    const r = w.gtype === 'minefield' ? 25 : WORK_SPOT_DIST;
    if (g.units.some((u) => u.side === side && near(w, u.x, u.y, r))) g.found[side].push(w.id);
  }
}

/** Kas joonis on poolele teada: oma, ühine (must) või leitud. */
export const knows = (g: GameState, side: Side, w: Graphic) => w.color === side || w.color === 'k' || g.found[side].includes(w.id);

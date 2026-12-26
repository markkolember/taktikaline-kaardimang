/**
 * KIHT: FRONTEND (ainult kuju). Joonise painutamine: valitud joone tippude vahel on väike hele käepide, mida lohistades
 * tekib joonele uus punkt ja nool kaardub sealt läbi. Tegevuse märgil (tasks.ts) on üks selline punkt, mis kaardub kogu märki.
 * Punkti saab ära võtta topeltklõpsuga või lohistades selle naabri peale.
 */
import type { Feature } from 'geojson';
import { isArea, minPoints, type GraphicFeature, type LngLat } from './plan';
import { isTask, task } from './tasks';
import { arcMiddle, bentPoint, isArrow } from './geometry';

/** Ringikujulisi märke (hõivamine, hoidmine jt) ei painutata, sest neil pole suunatelge. */
const straight = (g: string) => !!task(g)?.shape.lines.some((l) => l.some((p) => p[0] < -0.4));
export const canBend = (g: GraphicFeature) => minPoints(g.gtype) > 1 && !straight(g.gtype);

/** Uue punkti koht i. ja järgmise tipu vahel. */
function middle(g: GraphicFeature, i: number): LngLat {
  const c = g.coords, a = c[i], b = c[(i + 1) % c.length];
  return isArrow(g.gtype) ? arcMiddle(c, i) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Käepidemed kaardile: vi = olemasolev tipp, mi = koht, kuhu lohistamisel tekib uus. */
export function graphicHandles(g: GraphicFeature): Feature[] {
  const pt = (c: LngLat, p: Record<string, unknown>): Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: g.id, ...p } });
  const out = g.coords.map((c, i) => pt(c, { vi: i }));
  if (!canBend(g) || g.coords.length < 2) return out;
  if (isTask(g.gtype)) return g.coords.length > 2 ? out : [pt(middle(g, 0), { mi: 2 }), ...out];
  const n = isArea(g.gtype) ? g.coords.length : g.coords.length - 1;
  return [...Array.from({ length: n }, (_, i) => pt(middle(g, i), { mi: i + 1 })), ...out];
}

/** Kas i. tipu võib ära võtta. Tegevusel saab eemaldada ainult painde. */
export const canDrop = (g: GraphicFeature, i: number) => (isTask(g.gtype) ? i === 2 : g.coords.length > minPoints(g.gtype));

/** Naabertipp, millest i. tipp on ekraanil lähemal kui `px` pikslit (siis need liidetakse). */
export function mergesWith(g: GraphicFeature, i: number, project: (c: LngLat) => { x: number; y: number }, px = 12): boolean {
  if (!canDrop(g, i)) return false;
  const near = (c: LngLat | undefined) => { if (!c) return false; const a = project(g.coords[i]), b = project(c); return Math.hypot(a.x - b.x, a.y - b.y) < px; };
  if (isTask(g.gtype)) return near(bentPoint([g.coords[0], g.coords[1]], 0.5));
  const n = g.coords.length, ring = isArea(g.gtype);
  return near(g.coords[i - 1] ?? (ring ? g.coords[n - 1] : undefined)) || near(g.coords[i + 1] ?? (ring ? g.coords[0] : undefined));
}

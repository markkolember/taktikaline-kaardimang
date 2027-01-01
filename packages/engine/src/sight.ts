import type { TerrainGrid, Weather } from './types.js';
import { CONCEAL, Terrain, cellCenter, landAt } from './terrain.js';
import { heightAt } from './elevation.js';
import { seeRange } from './weather.js';

// --- Üks nähtavuse reegel kõigile: vastase märkamine, otsetuli, udu ja kaardivaade "Mida siit näeb" ---

/** Mitu meetrit metsa või asulat vaatejoonel sulgeb nähtavuse. */
export const BLOCK_DEPTH = 100;
/** Vaatleja ja sihtmärgi kõrgus maapinnast. Mõlemal sama, et nähtavus oleks alati vastastikune. */
export const EYE = 2;
/** Puude ja hoonete kõrgus: kõrgemalt käiv vaatejoon läheb neist üle. */
export const TREE_TOP = 15;
export const HOUSE_TOP = 8;
/** Kõrgusandmete ebatäpsus: nii palju tohib maapind vaatejoonest kõrgemal olla, enne kui see vaate sulgeb. */
export const GROUND_SLACK = 1;

export const blocks = (cls: number) => cls === Terrain.forest || cls === Terrain.town;
export const topOf = (cls: number) => (cls === Terrain.forest ? TREE_TOP : cls === Terrain.town ? HOUSE_TOP : 0);

/** Mis sulgeb vaate punktist a punkti b: maapind, mets või hooned. null = otsenähtavus on olemas. */
export function blockedBy(g: TerrainGrid, ax: number, ay: number, bx: number, by: number): 'ground' | 'forest' | 'town' | null {
  const d = Math.hypot(bx - ax, by - ay);
  if (d <= BLOCK_DEPTH) return null;
  const n = Math.ceil(d / g.cell), step = d / n;
  const za = heightAt(g, ax, ay) + EYE, zb = heightAt(g, bx, by) + EYE;
  let depth = 0;
  for (let i = 1; i < n; i++) {
    const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
    const above = za + ((zb - za) * i) / n - heightAt(g, x, y);
    if (above < -GROUND_SLACK) return 'ground';
    const cls = landAt(g, x, y);
    if (!blocks(cls) || above >= topOf(cls)) continue;
    depth += step;
    if (depth > BLOCK_DEPTH) return cls === Terrain.forest ? 'forest' : 'town';
  }
  return null;
}

/** Kas punktist a on otsenähtavus punkti b. */
export const lineOfSight = (g: TerrainGrid, ax: number, ay: number, bx: number, by: number): boolean => blockedBy(g, ax, ay, bx, by) === null;

/** Nii lähedalt märgatakse vastast alati, ka pimedas, metsas ja kaevikus. */
export const CLOSE_SPOT = 75;
/** Kui kaugelt märgatakse sihtmärki, mille nähtavuse kordaja on `k` (maastik, liikumine, laskmine). */
export const spotRange = (vision: number, light: number, w: Weather, k: number) => Math.min(Math.max(CLOSE_SPOT, seeRange(vision, light, w) * k), w.visibility);

/** Kas lõik a-b läbib suitsu, või on kumbki ots suitsu sees. */
export function throughSmoke(smokes: { x: number; y: number; r: number }[], ax: number, ay: number, bx: number, by: number): boolean {
  for (const s of smokes) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / l2));
    if (Math.hypot(ax + dx * k - s.x, ay + dy * k - s.y) < s.r) return true;
  }
  return false;
}

// --- Nähtav ala ruutude kaupa: sama reegel iga ruudu keskpunkti kohta ---

/** Ruudu seis: varjatud, maastik on näha, või on näha ka seal paigal seisev vastane. */
export const HIDDEN = 0, SEEN = 1, SPOTTED = 2;

/** Ristkülik maastiku ruudustikus: vasak ülemine ruut, suurus ja iga ruudu seis (255 = kaugemal kui `range`). */
export interface Viewshed { cx: number; cy: number; w: number; h: number; data: Uint8Array }

export function viewshed(
  g: TerrainGrid, x: number, y: number, range: number,
  spot?: { vision: number; light: number; weather: Weather; smokes?: { x: number; y: number; r: number }[] },
): Viewshed {
  const lo = (v: number) => Math.max(0, Math.floor((v - range) / g.cell)), hi = (v: number, n: number) => Math.min(n, Math.floor((v + range) / g.cell) + 1);
  const cx = lo(x), cy = lo(y), w = Math.max(0, hi(x, g.w) - cx), h = Math.max(0, hi(y, g.h) - cy);
  const data = new Uint8Array(w * h).fill(255);
  const near = spot ? CONCEAL.map((k) => spotRange(spot.vision, spot.light, spot.weather, k)) : [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = (cy + j) * g.w + cx + i, [px, py] = cellCenter(g, c), d = Math.hypot(px - x, py - y);
    if (d > range) continue;
    const seen = !(spot?.smokes?.length && throughSmoke(spot.smokes, x, y, px, py)) && lineOfSight(g, x, y, px, py);
    data[j * w + i] = !seen ? HIDDEN : spot && d <= (near[(g.land ?? g.data)[c]] ?? near[0]) ? SPOTTED : SEEN;
  }
  return { cx, cy, w, h, data };
}

/** Kui kaugele antud suunas (radiaanides, 0 = põhi, päripäeva) katkematult näeb ja mis vaate sulgeb. */
export function sightline(g: TerrainGrid, x: number, y: number, dir: number, range: number): { d: number; by: 'ground' | 'forest' | 'town' | 'edge' | null } {
  const dx = Math.sin(dir), dy = -Math.cos(dir);
  let last = 0;
  for (let d = g.cell; d <= range; d += g.cell) {
    const px = x + dx * d, py = y + dy * d;
    if (px < 0 || py < 0 || px > g.w * g.cell || py > g.h * g.cell) return { d: last, by: 'edge' };
    const by = blockedBy(g, x, y, px, py);
    if (by) return { d: last, by };
    last = d;
  }
  return { d: range, by: null };
}

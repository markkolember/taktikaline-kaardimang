import { Terrain, bboxSize, encodeTerrain, flatTerrain, type BBox } from '@tkm/engine';
import type { GameArea } from '../src/plan';

/** Testide mänguala: lage tasane maa umbes 5 x 5 km. */
export function blankTerrain(): GameArea {
  const bbox: BBox = [25, 58.5, 25.086, 58.545], { width, height } = bboxSize(bbox);
  return { bbox, terrain: encodeTerrain(flatTerrain(width, height)) };
}

/** Testide maastik, kus on kõiki liike: järv ja jõgi, mets, soo, raba, küla ja neli teeliiki. */
export function landscape(): GameArea {
  const { bbox } = blankTerrain(), { width, height } = bboxSize(bbox), g = flatTerrain(width, height), T = Terrain;
  const set = (x: number, y: number, c: number) => { const i = Math.round(x), j = Math.round(y); if (i >= 0 && j >= 0 && i < g.w && j < g.h) g.data[j * g.w + i] = c; };
  const blob = (cx: number, cy: number, r: number, c: number) => { for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const dx = x / g.w - cx, dy = y / g.h - cy; if (Math.hypot(dx, dy) < r * (1 + 0.18 * Math.sin(5 * Math.atan2(dy, dx) + cx * 9))) set(x, y, c); } };
  const line = (f: (k: number) => [number, number], c: number, wide = 0) => { for (let k = 0; k <= 1; k += 0.001) { const [x, y] = f(k); for (let a = 0; a <= wide; a++) for (let b = 0; b <= wide; b++) set(x * g.w + a, y * g.h + b, c); } };
  blob(0.3, 0.55, 0.2, T.forest); blob(0.78, 0.22, 0.2, T.forest); blob(0.55, 0.3, 0.1, T.swamp); blob(0.75, 0.68, 0.16, T.bog); blob(0.2, 0.2, 0.11, T.water); blob(0.48, 0.72, 0.06, T.town);
  line((k) => [0.25 + k * 0.75, 0.22 + 0.22 * k + 0.04 * Math.sin(k * 14)], T.water, 1);
  line((k) => [k, 0.84 - 0.1 * k], T.road); line((k) => [0.46 + 0.05 * Math.sin(k * 5), k], T.smallRoad); line((k) => [0.05 + 0.4 * k, 0.45 + 0.35 * k], T.gravel); line((k) => [0.6 + 0.3 * k, 0.05 + 0.45 * k], T.track);
  return { bbox, terrain: encodeTerrain(g) };
}

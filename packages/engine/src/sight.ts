import type { Pt, TerrainGrid } from './types.js';
import { Terrain, terrainAt } from './terrain.js';

/** Mitu meetrit metsa või asulat vaatejoonel sulgeb nähtavuse. */
export const BLOCK_DEPTH = 100;

const blocks = (cls: number) => cls === Terrain.forest || cls === Terrain.town;

/** Kas punktist a on otsenähtavus punkti b (mets ja hooned vahepeal ei lase läbi vaadata). */
export function lineOfSight(g: TerrainGrid, ax: number, ay: number, bx: number, by: number): boolean {
  const d = Math.hypot(bx - ax, by - ay);
  if (d <= BLOCK_DEPTH) return true;
  const n = Math.ceil(d / g.cell), step = d / n;
  let depth = 0;
  for (let i = 1; i < n; i++) {
    if (!blocks(terrainAt(g, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n))) continue;
    depth += step;
    if (depth > BLOCK_DEPTH) return false;
  }
  return true;
}

/** Ala, mida punktist näeb: hulknurga tipud (udu joonistamiseks). */
export function viewPolygon(g: TerrainGrid, x: number, y: number, range: number, rays = 72): Pt[] {
  const out: Pt[] = [];
  for (let r = 0; r < rays; r++) {
    const a = (r / rays) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let depth = 0, d = 0;
    while (d < range) {
      d = Math.min(range, d + g.cell);
      if (blocks(terrainAt(g, x + dx * d, y + dy * d))) {
        depth += g.cell;
        if (depth > BLOCK_DEPTH) break;
      }
    }
    out.push([x + dx * d, y + dy * d]);
  }
  return out;
}

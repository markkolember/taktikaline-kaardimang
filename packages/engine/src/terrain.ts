import type { Pt, TerrainFile, TerrainGrid } from './types.js';
import { decodeElevation, encodeElevation } from './elevation.js';
import { fromBase64, toBase64 } from './base64.js';

/** Maastikuklassid. Numbrid on salvestatud stsenaariumi failidesse, nii et neid ei tohi muuta (uusi võib lõppu lisada). */
export const Terrain = {
  open: 0,
  forest: 1,
  swamp: 2,
  water: 3,
  town: 4,
  /** Suur asfalttee. Vanemates plaanides on see iga tee. */
  road: 5,
  smallRoad: 6,
  gravel: 7,
  track: 8,
  /** Raba. Jalgsi palju aeglasem kui soo (units.ts BOG_KMH), muus nagu soo; vanemates plaanides on raba soo sees. */
  bog: 9,
  /** Väljaspool mänguala kuju (area.ts). Faili seda ei salvestata; number on teistest kaugel, et uued klassid saaksid järge. */
  outside: 255,
} as const;
export type TerrainClass = (typeof Terrain)[keyof typeof Terrain];

export const TERRAIN_NAMES = ['Lage maa', 'Mets', 'Soo', 'Vesi', 'Asula', 'Suur tee', 'Väike tee', 'Kruusatee', 'Metsarada', 'Raba'] as const;

export const isRoad = (cls: number) => cls >= Terrain.road && cls <= Terrain.track;
/** Soo või raba: kaevumisel ja maastiku hindamisel kehtib mõlemale sama. */
export const isMire = (cls: number) => cls === Terrain.swamp || cls === Terrain.bog;

/** Kui palju maastik vähendab sihtmärgile tekitatud kahju (1 = katteta). */
export const COVER = [1, 0.55, 0.9, 1, 0.45, 1, 1, 1, 0.9, 0.9] as const;

/** Kui hästi maastik peidab selles olevat üksust (1 = täiesti nähtav). */
export const CONCEAL = [1, 0.45, 0.85, 1, 0.5, 1, 1, 0.95, 0.75, 0.85] as const;

export function cellAt(g: TerrainGrid, x: number, y: number): number {
  const cx = Math.floor(x / g.cell), cy = Math.floor(y / g.cell);
  if (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h) return -1;
  return cy * g.w + cx;
}

export function terrainAt(g: TerrainGrid, x: number, y: number): number {
  const i = cellAt(g, x, y);
  return i < 0 ? Terrain.water : g.data[i];
}

/** Päris maastik ka seal, kus mänguala enam ei ole: nähtavus ja vari. */
export function landAt(g: TerrainGrid, x: number, y: number): number {
  const i = cellAt(g, x, y);
  return i < 0 ? Terrain.water : (g.land ?? g.data)[i];
}

export function cellCenter(g: TerrainGrid, i: number): Pt {
  return [((i % g.w) + 0.5) * g.cell, (Math.floor(i / g.w) + 0.5) * g.cell];
}

/** Ühtlane maastik testide ja varulahenduse jaoks. */
export function flatTerrain(width: number, height: number, cell = 25, cls: number = Terrain.open): TerrainGrid {
  const w = Math.ceil(width / cell), h = Math.ceil(height / cell);
  return { w, h, cell, data: new Uint8Array(w * h).fill(cls) };
}

// --- Salvestamine: run-length kodeering base64-na, et stsenaariumi JSON jääks väikeseks. ---

export function encodeTerrain(g: TerrainGrid): TerrainFile {
  const out: number[] = [], data = g.land ?? g.data;
  let i = 0;
  while (i < data.length) {
    const v = data[i];
    let n = 1;
    while (i + n < data.length && data[i + n] === v && n < 255) n++;
    out.push(v, n);
    i += n;
  }
  return { w: g.w, h: g.h, cell: g.cell, rle: toBase64(Uint8Array.from(out)), ...(g.elev ? { elev: encodeElevation(g, g.elev) } : {}) };
}

export function decodeTerrain(e: TerrainFile): TerrainGrid {
  const bytes = fromBase64(e.rle);
  const data = new Uint8Array(e.w * e.h);
  let p = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const v = bytes[i], n = bytes[i + 1];
    data.fill(v, p, Math.min(data.length, p + n));
    p += n;
  }
  return { w: e.w, h: e.h, cell: e.cell, data, ...(typeof e.elev === 'string' && e.elev ? { elev: decodeElevation(e, e.elev) } : {}) };
}

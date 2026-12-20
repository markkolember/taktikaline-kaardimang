import type { Pt, TerrainGrid } from './types.js';

/** Maastikuklassid. Numbrid on salvestatud stsenaariumi failidesse, nii et neid ei tohi muuta. */
export const Terrain = {
  open: 0,
  forest: 1,
  swamp: 2,
  water: 3,
  town: 4,
  road: 5,
} as const;
export type TerrainClass = (typeof Terrain)[keyof typeof Terrain];

export const TERRAIN_NAMES = ['Lage maa', 'Mets', 'Soo', 'Vesi', 'Asula', 'Tee'] as const;

/** Kui palju maastik vähendab sihtmärgile tekitatud kahju (1 = katteta). */
export const COVER = [1, 0.55, 0.9, 1, 0.45, 1] as const;

/** Kui hästi maastik peidab selles olevat üksust (1 = täiesti nähtav). */
export const CONCEAL = [1, 0.45, 0.85, 1, 0.5, 1] as const;

export function cellAt(g: TerrainGrid, x: number, y: number): number {
  const cx = Math.floor(x / g.cell), cy = Math.floor(y / g.cell);
  if (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h) return -1;
  return cy * g.w + cx;
}

export function terrainAt(g: TerrainGrid, x: number, y: number): number {
  const i = cellAt(g, x, y);
  return i < 0 ? Terrain.water : g.data[i];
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

export function encodeTerrain(g: TerrainGrid): { w: number; h: number; cell: number; rle: string } {
  const out: number[] = [];
  let i = 0;
  while (i < g.data.length) {
    const v = g.data[i];
    let n = 1;
    while (i + n < g.data.length && g.data[i + n] === v && n < 255) n++;
    out.push(v, n);
    i += n;
  }
  return { w: g.w, h: g.h, cell: g.cell, rle: toBase64(Uint8Array.from(out)) };
}

export function decodeTerrain(e: { w: number; h: number; cell: number; rle: string }): TerrainGrid {
  const bytes = fromBase64(e.rle);
  const data = new Uint8Array(e.w * e.h);
  let p = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const v = bytes[i], n = bytes[i + 1];
    data.fill(v, p, Math.min(data.length, p + n));
    p += n;
  }
  return { w: e.w, h: e.h, cell: e.cell, data };
}

function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

import type { TerrainGrid } from './types.js';
import { fromBase64, toBase64 } from './base64.js';

// --- Kõrguste ruudustik: iga teise maastikuruudu nurgas üks kõrgus, vahepeal arvutatakse sujuvalt ---

/** Mitme maastikuruudu järel on kõrguspunkt (25 m ruutude korral 50 m, kõrgusandmete enda täpsus on umbes sama). */
export const ELEV_STEP = 2;
/** Salvestamise täpsus meetrites. */
const UNIT = 0.25;

type Size = Pick<TerrainGrid, 'w' | 'h'>;
export const elevSize = (g: Size) => ({ ew: Math.floor(g.w / ELEV_STEP) + 2, eh: Math.floor(g.h / ELEV_STEP) + 2 });

/** Maapinna kõrgus punktis (meetrites). Kõrgusteta maastikul on kõik 0. */
export function heightAt(g: TerrainGrid, x: number, y: number): number {
  const e = g.elev;
  if (!e) return 0;
  const { ew, eh } = elevSize(g), s = g.cell * ELEV_STEP;
  const fx = Math.max(0, Math.min(ew - 1.001, x / s)), fy = Math.max(0, Math.min(eh - 1.001, y / s));
  const i = Math.floor(fx), j = Math.floor(fy), ax = fx - i, ay = fy - j, k = j * ew + i;
  return (e[k] * (1 - ax) + e[k + 1] * ax) * (1 - ay) + (e[k + ew] * (1 - ax) + e[k + ew + 1] * ax) * ay;
}

// --- Salvestamine: vahe eelmise punktiga, väike vahe võtab ühe baidi ---

/** Mängu salvestatakse mitu korda minutis, aga kõrgused ei muutu: valmis tekst jääb meelde. */
const packed = new WeakMap<Float32Array, string>();

export function encodeElevation(g: Size, e: Float32Array): string {
  const known = packed.get(e);
  if (known !== undefined) return known;
  const { ew } = elevSize(g), out: number[] = [];
  let prev = 0, row = 0;
  for (let i = 0; i < e.length; i++) {
    // rea alguses võrreldakse eelmise rea algusega, sest rea lõpp on kaugel
    if (i % ew === 0) prev = row;
    const v = Math.round(e[i] / UNIT);
    if (i % ew === 0) row = v;
    let d = v - prev;
    prev = v;
    d = d < 0 ? -d * 2 - 1 : d * 2;
    while (d > 127) { out.push((d & 127) | 128); d >>>= 7; }
    out.push(d);
  }
  const s = toBase64(Uint8Array.from(out));
  packed.set(e, s);
  return s;
}

/** Vigane või poolik tekst ei tekita viga: puuduvad punktid jäävad viimasele kõrgusele. */
export function decodeElevation(g: Size, s: string): Float32Array {
  const { ew, eh } = elevSize(g), bytes = fromBase64(s), e = new Float32Array(ew * eh);
  let p = 0, prev = 0, row = 0;
  for (let i = 0; i < e.length; i++) {
    if (i % ew === 0) prev = row;
    let d = 0, shift = 0, b = 128;
    while (b & 128 && p < bytes.length && shift < 28) { b = bytes[p++]; d |= (b & 127) << shift; shift += 7; }
    prev = Math.max(-2000, Math.min(40_000, prev + (d & 1 ? -((d + 1) >> 1) : d >> 1)));
    if (i % ew === 0) row = prev;
    e[i] = prev * UNIT;
  }
  return e;
}

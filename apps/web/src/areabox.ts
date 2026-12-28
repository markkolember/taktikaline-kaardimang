/**
 * KIHT: FRONTEND (ainult kuju). Mänguala ristkülik: kahe klõpsuga tegemine ja nurkadest või servadest venitamine kaardil.
 * Ala on alati põhja-lõuna suunaline ristkülik ega lähe suuremaks kui lubatud. Klõpsud ja maastiku lugemise ühendab main.ts.
 */
import type { Feature } from 'geojson';
import { bboxSize, type BBox } from '@tkm/engine';
import { MAX_AREA_M } from './terrainScan';
import { gameTypeOf } from './session';
import type { LngLat, Plan, SymbolFeature } from './plan';

/** Väiksem ala tekib ainult kogemata, näiteks topeltklõpsust. */
export const MIN_AREA_M = 300;
/** Käepide: ilmakaare tähed ütlevad, milline serv liigub (`nw` = põhja- ja lääneserv). */
export type AreaHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const HANDLES: AreaHandle[] = ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw'];

/** Kui kaugele kohast `at` tohib serv minna (kraadides), et ala jääks lubatud suurusesse. */
function reach(b: BBox, m: number): [number, number] {
  const { width, height } = bboxSize(b);
  return [((b[2] - b[0]) * m) / width, ((b[3] - b[1]) * m) / height];
}
const limit = (from: number, to: number, min: number, max: number) => { const d = to - from, s = d < 0 ? -1 : 1; return from + s * Math.max(min, Math.min(max, Math.abs(d))); };

/** Ala kahe vastasnurga järgi. Liiga kaugele klõpsates jääb ala esimese nurga juurde suurimas lubatud suuruses. */
export function boxOf(a: LngLat, c: LngLat): BBox {
  const [x, y] = reach([a[0] - 0.05, a[1] - 0.05, a[0] + 0.05, a[1] + 0.05], MAX_AREA_M * 0.995), lng = limit(a[0], c[0], 0, x), lat = limit(a[1], c[1], 0, y);
  return [Math.min(a[0], lng), Math.min(a[1], lat), Math.max(a[0], lng), Math.max(a[1], lat)];
}
export const tooSmall = (b: BBox) => { const { width, height } = bboxSize(b); return width < MIN_AREA_M || height < MIN_AREA_M; };

/** Venitatud ala: liigub ainult käepideme serv, vastasserv jääb paigale. Serv ei lähe üle vastasserva ega üle suurima lubatud suuruse. */
export function stretch(b: BBox, h: AreaHandle, to: LngLat): BBox {
  const [minX, minY] = reach(b, MIN_AREA_M * 1.01), [maxX, maxY] = reach(b, MAX_AREA_M * 0.995), out: BBox = [...b];
  if (h.includes('w')) out[0] = limit(b[2], Math.min(to[0], b[2] - minX), minX, maxX);
  if (h.includes('e')) out[2] = limit(b[0], Math.max(to[0], b[0] + minX), minX, maxX);
  if (h.includes('s')) out[1] = limit(b[3], Math.min(to[1], b[3] - minY), minY, maxY);
  if (h.includes('n')) out[3] = limit(b[1], Math.max(to[1], b[1] + minY), minY, maxY);
  return out;
}

/** Käepidemed kaardile: suured täpid nurkades, väikesed servade keskel (sama välimus nagu vastutusalal). */
export const areaHandles = (b: BBox): Feature[] => HANDLES.map((h) => ({
  type: 'Feature', properties: { ah: h, ...(h.length === 1 ? { mi: 0 } : {}) },
  geometry: { type: 'Point', coordinates: [h.includes('w') ? b[0] : h.includes('e') ? b[2] : (b[0] + b[2]) / 2, h.includes('s') ? b[1] : h.includes('n') ? b[3] : (b[1] + b[3]) / 2] },
}));

/** Mängualast välja jäänud üksused: plaani jäävad need alles, aga mängu ei lähe. */
export const outside = (p: Plan): SymbolFeature[] => {
  const b = p.area?.bbox;
  return b ? p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && (f.aff === 'F' || f.aff === 'H') && !f.reserve && !f.est && !!gameTypeOf(f) && (f.pos[0] < b[0] || f.pos[0] > b[2] || f.pos[1] < b[1] || f.pos[1] > b[3])) : [];
};
/** Ala suurus lühidalt, näiteks „5.2 × 4.0 km“. */
export const areaSize = (b: BBox) => { const { width, height } = bboxSize(b); return `${(width / 1000).toFixed(1)} × ${(height / 1000).toFixed(1)} km`; };

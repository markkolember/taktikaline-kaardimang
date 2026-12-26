/**
 * KIHT: FRONTEND (ainult kuvamine). Üksikvõitlejad ja suunad kaardil: võitleja märk rolli lühendiga (JÜ, KP, TT, L),
 * vaatlussuund sinise punktiiriga ja liikumine musta noolega. Võitlejate kohad arvutab mängumootor (formation.ts).
 */
import type { Feature } from 'geojson';
import type { Map as MLMap } from 'maplibre-gl';
import { milsRad } from '@tkm/engine';
import { COLORS } from './geometry';
import type { LngLat } from './plan';
import { ROLES, type Aff, type RoleKey, type SymbolImage } from './symbols';

// --- Võitleja märk: oma mees on ring, vastane romb, sees rolli lühend ---

const FILL: Record<Aff, string> = { F: '#80e0ff', H: '#ff8080', N: '#aaffaa', U: '#ffff80' };
const cache = new Map<string, SymbolImage>();
export function manImage(role: RoleKey, aff: Aff, size: number, ratio = 2): SymbolImage {
  const id = `man|${role}|${aff}|${size}`, hit = cache.get(id);
  if (hit) return hit;
  const c = document.createElement('canvas'), px = Math.ceil((size + 6) * ratio), mid = px / 2, r = (size * ratio) / 2;
  c.width = c.height = px;
  const ctx = c.getContext('2d')!, text = ROLES[role].abbr;
  ctx.beginPath();
  if (aff === 'H') { const k = r * 1.2; ctx.moveTo(mid, mid - k); ctx.lineTo(mid + k, mid); ctx.lineTo(mid, mid + k); ctx.lineTo(mid - k, mid); ctx.closePath(); } else ctx.arc(mid, mid, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 5 * ratio / 2; ctx.stroke();
  ctx.fillStyle = FILL[aff]; ctx.fill();
  // jaoülem ja tema abi on paksema äärega
  ctx.strokeStyle = '#111'; ctx.lineWidth = (role === 'sl' || role === 'asl' ? 2.4 : 1.3) * ratio; ctx.stroke();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(r * (text.length > 2 ? 0.72 : text.length > 1 ? 0.95 : 1.15))}px Arial, sans-serif`;
  ctx.fillText(text, mid, mid + r * 0.06);
  const out: SymbolImage = { id, width: px, height: px, data: ctx.getImageData(0, 0, px, px).data, offset: [0, 0] };
  cache.set(id, out);
  return out;
}

// --- Suunad: joon ja nooleots ekraanil sama suurena igal suumil ---

/** Mitu meetrit on üks piksel (MapLibre suum, 512 px ruudud). */
export const metersPerPixel = (lat: number, zoom: number) => (78271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
export const offset = (p: LngLat, dx: number, dy: number): LngLat => [p[0] + dx / (111320 * Math.cos((p[1] * Math.PI) / 180)), p[1] - dy / 110540];

const HEADS = { k: '#111111', b: COLORS.b, r: COLORS.r, y: '#f2b631' } as const;
export type ArrowColor = keyof typeof HEADS;
/** Nooleotsa pildid; lisatakse kaardile üks kord. */
export function addHeads(map: MLMap) {
  for (const [k, color] of Object.entries(HEADS)) {
    const c = document.createElement('canvas'), n = 36;
    c.width = c.height = n;
    const x = c.getContext('2d')!;
    x.beginPath(); x.moveTo(n / 2, 4); x.lineTo(n - 6, n - 5); x.lineTo(n / 2, n - 12); x.lineTo(6, n - 5); x.closePath();
    x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 5; x.lineJoin = 'round'; x.stroke(); x.fillStyle = color; x.fill();
    map.addImage(`head-${k}`, x.getImageData(0, 0, n, n), { pixelRatio: 2 });
  }
}
function head(a: LngLat, b: LngLat, color: ArrowColor): Feature {
  const rot = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
  return { type: 'Feature', geometry: { type: 'Point', coordinates: b }, properties: { head: `head-${color}`, rot } };
}

/** Liikumine: must täisjoon nooleotsaga. */
export function moveArrow(pts: LngLat[], color: ArrowColor = 'k', wide = false): Feature[] {
  const n = pts.length - 1;
  // väga lühike viimane lõik ei näita suunda: siis võetakse eelmine punkt
  let i = n - 1;
  while (i > 0 && Math.hypot(pts[n][0] - pts[i][0], pts[n][1] - pts[i][1]) < 1e-5) i--;
  return n < 1 ? [] : [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: { color: HEADS[color], solid: wide ? 4 : 2.5 } }, head(pts[i], pts[n], color)];
}

/** Vaatlussuund: sinine punktiir märgi servast `px` pikslit väljapoole. */
export function watchArrow(p: LngLat, mils: number, zoom: number, from: number, px: number): Feature[] {
  const k = metersPerPixel(p[1], zoom), a = milsRad(mils), at = (d: number) => offset(p, Math.sin(a) * d * k, -Math.cos(a) * d * k), s = at(from), e = at(from + px);
  return [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [s, e] }, properties: {} }, head(s, e, 'b')];
}

// --- Milline üksus on lahti: ekraan jagatakse 9 ruuduks ja keskmise ruudu üksused avanevad rohkem ---

/**
 * Keskmises ruudus olevad üksused. Kui seal pole ühtegi, siis ekraani keskele lähim nähtav üksus, et täiesti sisse
 * suumides oleks alati keegi üksikvõitlejateni lahti.
 */
export function centreUnits(map: MLMap, list: { id: string; pos: LngLat }[]): Set<string> {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const at = list.map((u) => ({ id: u.id, ...map.project(u.pos) })).filter((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h);
  const mid = at.filter((p) => p.x >= w / 3 && p.x <= (2 * w) / 3 && p.y >= h / 3 && p.y <= (2 * h) / 3);
  if (mid.length) return new Set(mid.map((p) => p.id));
  const near = at.sort((a, b) => Math.hypot(a.x - w / 2, a.y - h / 2) - Math.hypot(b.x - w / 2, b.y - h / 2))[0];
  return new Set(near ? [near.id] : []);
}

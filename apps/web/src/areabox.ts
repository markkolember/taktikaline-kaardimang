/**
 * KIHT: FRONTEND (ainult kuju). Mänguala: kahe klõpsuga tehakse ristkülik, mida saab nurkadest ja servadest venitada. Serva keskel olevast
 * täpist lohistades tekib sinna uus nurk, nagu vastutusalal, ja ala ei ole enam ristkülik. Ala ei lähe suuremaks kui lubatud.
 * Klõpsud ja maastiku lugemise ühendab main.ts.
 */
import type { Feature } from 'geojson';
import { MAX_RING, bboxSize, crosses, distToLine, ringArea, toLocal, type BBox } from '@tkm/engine';
import { MAX_AREA_M } from './terrainScan';
import { gameTypeOf } from './session';
import { onArea, type GameArea, type LngLat, type Plan, type SymbolFeature } from './plan';

/** Väiksem ala tekib ainult kogemata, näiteks topeltklõpsust. */
export const MIN_AREA_M = 300;
/** Ristküliku serv või nurk ilmakaare tähtedega (`nw` = põhja- ja lääneserv). */
export type BoxSide = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
/** Ala kuju: ümbritsev ristkülik ja nurgad, kui ala ei ole ristkülik. */
export type Shape = Pick<GameArea, 'bbox' | 'ring'>;
/** Mida lohistatakse: v = nurk, m = täpp serva keskel (tekib uus nurk), e = serv ise mujalt kui täpist. Number on nurga või serva järjekord. */
export type AreaHandle = `${'v' | 'm' | 'e'}${number}`;
const CORNERS: BoxSide[] = ['nw', 'ne', 'se', 'sw'], EDGES: BoxSide[] = ['n', 'e', 's', 'w'];
/** Ala nurgad järjekorras; ristkülikul loodest päripäeva. */
export const corners = (a: Shape): LngLat[] => a.ring ?? [[a.bbox[0], a.bbox[3]], [a.bbox[2], a.bbox[3]], [a.bbox[2], a.bbox[1]], [a.bbox[0], a.bbox[1]]];
/** Ala piir kaardile: esimene nurk on ka viimane. */
export const areaLine = (a: Shape): LngLat[] => { const c = corners(a); return [...c, c[0]]; };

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
export function stretch(b: BBox, h: BoxSide, to: LngLat): BBox {
  const [minX, minY] = reach(b, MIN_AREA_M * 1.01), [maxX, maxY] = reach(b, MAX_AREA_M * 0.995), out: BBox = [...b];
  if (h.includes('w')) out[0] = limit(b[2], Math.min(to[0], b[2] - minX), minX, maxX);
  if (h.includes('e')) out[2] = limit(b[0], Math.max(to[0], b[0] + minX), minX, maxX);
  if (h.includes('s')) out[1] = limit(b[3], Math.min(to[1], b[3] - minY), minY, maxY);
  if (h.includes('n')) out[3] = limit(b[1], Math.max(to[1], b[1] + minY), minY, maxY);
  return out;
}

const boxAround = (r: LngLat[]): BBox => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
/** Koht, kuhu nurk tohib minna, et ala koos teiste nurkadega `rest` jääks lubatud suurusesse. */
function keepIn(rest: LngLat[], to: LngLat): LngLat {
  const b = boxAround(rest), [x, y] = reach([b[0], b[1], b[0] + 0.1, b[3] > b[1] ? b[3] : b[1] + 0.1], MAX_AREA_M * 0.995);
  return [Math.max(b[2] - x, Math.min(b[0] + x, to[0])), Math.max(b[3] - y, Math.min(b[1] + y, to[1]))];
}
/** Hulknurk, mis on tegelikult ristkülik, salvestatakse ristkülikuna. */
function shapeOf(r: LngLat[]): Shape {
  const bbox = boxAround(r), ex = (bbox[2] - bbox[0]) * 1e-6, ey = (bbox[3] - bbox[1]) * 1e-6, near = (v: number, a: number, b: number, e: number) => Math.abs(v - a) < e || Math.abs(v - b) < e;
  const rect = r.length === 4 && r.every((p) => near(p[0], bbox[0], bbox[2], ex) && near(p[1], bbox[1], bbox[3], ey)) && ringArea(r) > (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]) * 0.999;
  return rect ? { bbox } : { bbox, ring: r };
}
/** Kas kujuga saab mängida: piir ei lõika ennast ja ala ei ole liiga väike. */
function playable(r: LngLat[]): boolean {
  const b = boxAround(r);
  return !tooSmall(b) && r.length <= MAX_RING && !crosses(r) && ringArea(r.map((p) => toLocal(b, p[0], p[1]))) >= MIN_AREA_M ** 2;
}

/** Lohistatud kuju; `start` on kuju enne lohistamist. Null, kui nii ei saa: siis jääb kehtima eelmine. Ristkülik jääb nurgast ja servast venitades ristkülikuks. */
export function dragArea(start: Shape, h: AreaHandle, from: LngLat, to: LngLat): Shape | null {
  const i = +h.slice(1), c = corners(start), n = c.length, next = (i + 1) % n;
  let out: LngLat[];
  if (h[0] === 'm') out = [...c.slice(0, i + 1), keepIn(c, to), ...c.slice(i + 1)];
  else if (!start.ring) return { bbox: stretch(start.bbox, (h[0] === 'v' ? CORNERS : EDGES)[i], to) };
  else if (h[0] === 'v') { const p = keepIn(c.filter((_, k) => k !== i), to); out = c.map((q, k) => (k === i ? p : q)); }
  else {
    const d: LngLat = [to[0] - from[0], to[1] - from[1]], rest = c.filter((_, k) => k !== i && k !== next);
    out = c.map((q, k) => (k === i || k === next ? keepIn(rest, [q[0] + d[0], q[1] + d[1]]) : q));
  }
  return playable(out) ? shapeOf(out) : null;
}

/** Lohistamise lõpp: naabernurga peale või nende vahele sirgele jäänud nurk kaob, nagu vastutusalal naabri peale lohistades. */
export function settleArea(a: Shape, h: AreaHandle, project: (c: LngLat) => { x: number; y: number }, px = 12): Shape {
  const r = a.ring, i = +h.slice(1) + (h[0] === 'm' ? 1 : 0);
  if (!r || h[0] === 'e' || r.length <= 3) return a;
  const at = project(r[i]), line = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]].map((c) => { const p = project(c); return [p.x, p.y] as [number, number]; });
  const rest = r.filter((_, k) => k !== i);
  return distToLine(at.x, at.y, line) < px && playable(rest) ? shapeOf(rest) : a;
}

/** Käepidemed kaardile: suured täpid nurkades, väikesed servade keskel (sama välimus nagu vastutusalal). */
export function areaHandles(a: Shape): Feature[] {
  const c = corners(a), pt = (p: LngLat, properties: Record<string, unknown>): Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: p } });
  const mid = c.map((p, i) => { const q = c[(i + 1) % c.length]; return pt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], { ah: `m${i}`, mi: 0 }); });
  return [...(c.length < MAX_RING ? mid : []), ...c.map((p, i) => pt(p, { ah: `v${i}` }))];
}
/** Serv, mis on ekraanil punktile lähemal kui `px` pikslit: sealt lohistades liigub terve serv. */
export function edgeAt(a: Shape, at: { x: number; y: number }, project: (c: LngLat) => { x: number; y: number }, px: number): AreaHandle | null {
  const c = corners(a).map((p) => { const q = project(p); return [q.x, q.y] as [number, number]; }), d = c.map((p, i) => distToLine(at.x, at.y, [p, c[(i + 1) % c.length]])), i = d.indexOf(Math.min(...d));
  return d[i] <= px ? `e${i}` : null;
}

/** Mängualast välja jäänud üksused: plaani jäävad need alles, aga mängu ei lähe. */
export const outside = (p: Plan): SymbolFeature[] => {
  const a = p.area;
  return a ? p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && (f.aff === 'F' || f.aff === 'H') && !f.reserve && !f.est && !!gameTypeOf(f) && !onArea(a, f.pos)) : [];
};
/** Ala suurus lühidalt, näiteks „5.2 × 4.0 km“; muudetud kujul ka pindala. */
export const areaSize = (a: Shape) => {
  const { width, height } = bboxSize(a.bbox), km2 = a.ring && ringArea(a.ring.map((p) => toLocal(a.bbox, p[0], p[1]))) / 1e6;
  return `${(width / 1000).toFixed(1)} × ${(height / 1000).toFixed(1)} km${km2 ? `, ${km2.toFixed(1)} km²` : ''}`;
};

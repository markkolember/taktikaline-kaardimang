import type { Feature, Geometry } from 'geojson';
import type { GraphicFeature, LngLat } from './plan';
import { IS_AREA } from './plan';

export const COLORS = { b: '#1d6fe0', r: '#e0261d', k: '#111111' } as const;

type M = [number, number];

function proj(ref: LngLat) {
  const kx = 111320 * Math.cos((ref[1] * Math.PI) / 180), ky = 110540;
  return {
    to: (p: LngLat): M => [(p[0] - ref[0]) * kx, (p[1] - ref[1]) * ky],
    from: (m: M): LngLat => [ref[0] + m[0] / kx, ref[1] + m[1] / ky],
  };
}

const len = (a: M, b: M) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const norm = (a: M, b: M): M => { const l = len(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

/** Polüjoone nihutamine külje peale (rünnakunoole kere jaoks). */
function offset(pts: M[], d: number): M[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const n = norm(a, b);
    return [p[0] - n[1] * d, p[1] + n[0] * d];
  });
}

function polyLen(pts: M[]) { let s = 0; for (let i = 1; i < pts.length; i++) s += len(pts[i - 1], pts[i]); return s; }

function centroid(c: LngLat[]): LngLat {
  let x = 0, y = 0;
  for (const p of c) { x += p[0]; y += p[1]; }
  return [x / c.length, y / c.length];
}

const f = (geometry: Geometry, props: Record<string, unknown>): Feature => ({ type: 'Feature', geometry, properties: props });

/** Teeb taktikalisest joonisest kaardi jaoks GeoJSON-objektid: jooned, pinnad ja sildid. */
export function graphicToGeoJSON(g: GraphicFeature, selected = false): Feature[] {
  const color = COLORS[g.color];
  const base = { fid: g.id, color, sel: selected ? 1 : 0 };
  const c = g.coords;
  if (!c.length) return [];
  if (g.gtype === 'text') return [f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'label', text: g.label || 'Tekst', size: 15 })];
  if (c.length < 2) return [f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'vertex' })];

  if (IS_AREA[g.gtype]) {
    const ring = [...c, c[0]];
    const out = [
      f({ type: 'Polygon', coordinates: [ring] }, { ...base, role: 'fill', opacity: g.gtype === 'minefield' ? 0.18 : 0.08 }),
      f({ type: 'LineString', coordinates: ring }, { ...base, role: 'line', width: 2.5, dash: g.gtype === 'area' ? 1 : 0 }),
    ];
    const prefix = g.gtype === 'objective' ? 'OBJ ' : g.gtype === 'minefield' ? 'M ' : '';
    out.push(f({ type: 'Point', coordinates: centroid(c) }, { ...base, role: 'label', text: (prefix + g.label).trim() || (g.gtype === 'minefield' ? 'M' : ''), size: 14 }));
    return out;
  }

  const P = proj(c[0]);
  const m = c.map(P.to);
  if (g.gtype === 'boundary' || g.gtype === 'phase') {
    const out = [f({ type: 'LineString', coordinates: c }, { ...base, role: 'line', width: g.gtype === 'boundary' ? 3 : 2.5, dash: g.gtype === 'phase' ? 1 : 0 })];
    const text = g.gtype === 'phase' ? `PL ${g.label}`.trim() : g.label;
    if (text) {
      out.push(f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'label', text, size: 13 }));
      out.push(f({ type: 'Point', coordinates: c[c.length - 1] }, { ...base, role: 'label', text, size: 13 }));
    }
    return out;
  }

  const total = polyLen(m);
  const end = m[m.length - 1], prev = m[m.length - 2];
  const dir = norm(prev, end), nrm: M = [-dir[1], dir[0]];
  if (g.gtype === 'attack') {
    const head = Math.min(total * 0.25, 120), w = head * 0.6;
    const base2: M = [end[0] - dir[0] * head, end[1] - dir[1] * head];
    const shaft = [...m.slice(0, -1), base2].map(P.from);
    const tri = [end, [base2[0] + nrm[0] * w, base2[1] + nrm[1] * w] as M, [base2[0] - nrm[0] * w, base2[1] - nrm[1] * w] as M, end].map(P.from);
    const out = [
      f({ type: 'LineString', coordinates: shaft }, { ...base, role: 'line', width: 3, dash: 0 }),
      f({ type: 'Polygon', coordinates: [tri] }, { ...base, role: 'fill', opacity: 1 }),
    ];
    if (g.label) out.push(f({ type: 'Point', coordinates: P.from(m[Math.floor(m.length / 2)]) }, { ...base, role: 'label', text: g.label, size: 13 }));
    return out;
  }
  // axis: lai nool kahe külgjoonega
  const w = Math.max(25, total * 0.06), head = w * 2.2;
  const cut: M = [end[0] - dir[0] * head, end[1] - dir[1] * head];
  const body = [...m.slice(0, -1), cut];
  const left = offset(body, w), right = offset(body, -w).reverse();
  const tip = [
    [cut[0] + nrm[0] * w * 2, cut[1] + nrm[1] * w * 2] as M, end, [cut[0] - nrm[0] * w * 2, cut[1] - nrm[1] * w * 2] as M,
  ];
  const ring = [...left, ...tip, ...right, left[0]].map(P.from);
  const out = [
    f({ type: 'Polygon', coordinates: [ring] }, { ...base, role: 'fill', opacity: 0.12 }),
    f({ type: 'LineString', coordinates: ring }, { ...base, role: 'line', width: 2.5, dash: 0 }),
  ];
  if (g.label) out.push(f({ type: 'Point', coordinates: P.from(m[0]) }, { ...base, role: 'label', text: g.label, size: 13 }));
  return out;
}

/** Ristküliku pind mänguala piiri näitamiseks. */
export function bboxRing(b: [number, number, number, number]): LngLat[] {
  return [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]], [b[0], b[3]]];
}

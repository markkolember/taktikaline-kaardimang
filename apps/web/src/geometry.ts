import type { Feature, Geometry } from 'geojson';
import type { GraphicFeature, LngLat } from './plan';
import { whenText } from '@tkm/engine';
import { areaNote, phaseName, type SchedCtx } from './sched';
import { tagged } from './higher';
import { CTRL_SHORT, OB_COLORS, isArea, isCtrl, isObstacle } from './plan';
import { OB_SHORT } from './hardground';
import { pointIconId } from './pointmarks';
import { task } from './tasks';

export const COLORS = { b: '#1d6fe0', r: '#e0261d', k: '#111111' } as const;
/** Poole oma arvamus vastase kohta (joonisel on `est`): sama värv heledalt. */
export const EST_COLORS = { b: '#5ba8ff', r: '#ff6f66', k: '#111111' } as const;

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

/** Punktid iga `gap` meetri järel koos joone suunaga. */
function along(m: M[], gap: number): { p: M; d: M }[] {
  const out: { p: M; d: M }[] = [];
  const step = Math.max(gap, polyLen(m) / 150); // väga pikal joonel hõredamalt
  let left = step / 2;
  for (let i = 1; i < m.length; i++) {
    const L = len(m[i - 1], m[i]), d = norm(m[i - 1], m[i]);
    for (; left <= L; left += step) out.push({ p: [m[i - 1][0] + d[0] * left, m[i - 1][1] + d[1] * left], d });
    left -= L;
  }
  return out;
}
/** Hambad joone ühel küljel (kaevik, tankitõrjekraav, tugipunkt). */
function teeth(c: LngLat[], size: number, base: Record<string, unknown>): Feature[] {
  const P = proj(c[0]);
  const lines = along(c.map(P.to), size * 2.2).map(({ p, d }) => [p, [p[0] - d[1] * size, p[1] + d[0] * size] as M].map(P.from));
  return lines.length ? [f({ type: 'MultiLineString', coordinates: lines }, { ...base, role: 'line', width: 2.5, dash: 0 })] : [];
}
/** Ristid joonel (traattõke). */
function crosses(c: LngLat[], base: Record<string, unknown>): Feature[] {
  const P = proj(c[0]), s = 6;
  const lines = along(c.map(P.to), 24).flatMap(({ p }) => [
    [[p[0] - s, p[1] - s], [p[0] + s, p[1] + s]], [[p[0] - s, p[1] + s], [p[0] + s, p[1] - s]],
  ].map((l) => (l as M[]).map(P.from)));
  return lines.length ? [f({ type: 'MultiLineString', coordinates: lines }, { ...base, role: 'line', width: 2, dash: 0 })] : [];
}

/** Kiri joone otsas: algab otsast `end`, läheb joonega samas suunas edasi (suunast `from`) ja ei ole kunagi tagurpidi. */
function endLabel(to: (m: M) => LngLat, from: M, end: M, text: string, base: Record<string, unknown>): Feature {
  let rot = (-Math.atan2(end[1] - from[1], end[0] - from[0]) * 180) / Math.PI, anchor = 'left';
  if (rot > 90 || rot < -90) { rot += rot > 0 ? -180 : 180; anchor = 'right'; }
  return f({ type: 'Point', coordinates: to(end) }, { ...base, role: 'endlabel', text, rot, anchor, size: 13 });
}

/** Kas joon kulgeb pigem ida-lääne suunas: siis on selle pooled põhi ja lõuna, muidu lääs ja ida. */
export function isFlat(c: LngLat[]) {
  const P = proj(c[0]), [x, y] = P.to(c[c.length - 1]);
  return Math.abs(x) >= Math.abs(y);
}
const inside = (p: M, ring: M[]) => ring.slice(1).reduce((n, b, i) => {
  const a = ring[i];
  return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) ? !n : n;
}, false);
/** Piki lõiku korduv nimi; `off` 1 = liikumise suunast paremal, -1 = vasakul. Lõik on alati läänest itta, et kiri poleks tagurpidi. */
const along2 = (to: (m: M) => LngLat, a: M, b: M, text: string | undefined, off: number, base: Record<string, unknown>): Feature[] =>
  text ? [f({ type: 'LineString', coordinates: [to(a), to(b)] }, { ...base, role: 'along', text, off, size: 12 })] : [];

/** 45-kraadised viirujooned hulknurga sees. */
function hatch(ring: M[]): M[][] {
  // pööratud teljestik: u piki viiru, v risti sellega
  const r = ring.map(([x, y]): M => [x + y, y - x]), vs = r.map((q) => q[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs), gap = (hi - lo) / 12, out: M[][] = [];
  const back = (u: number, v: number): M => [(u - v) / 2, (u + v) / 2];
  for (let v = lo + gap / 2; gap > 0 && v < hi; v += gap) {
    const us = r.slice(1).flatMap((b, i) => { const a = r[i]; return (a[1] > v) !== (b[1] > v) ? [a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : []; }).sort((a, b) => a - b);
    for (let k = 0; k + 1 < us.length; k += 2) out.push([back(us[k], v), back(us[k + 1], v)]);
  }
  return out;
}

/** Teeb taktikalisest joonisest kaardi jaoks GeoJSON-objektid: jooned, pinnad ja sildid. */
export function graphicToGeoJSON(shape: GraphicFeature, selected = false, ctx: SchedCtx = { start: 600, lines: [] }): Feature[] {
  const g = tagged(shape);
  // vastutusala piir ja ülevalt antud ajajoon on mustad; värviväli jääb poole omaks, et vastasele joont ei saadetaks
  const black = !g.est && (g.gtype === 'boundary' || (!!g.up && (g.gtype === 'area' || g.gtype === 'phase')));
  const color = black ? COLORS.k : (g.est ? EST_COLORS : COLORS)[g.color];
  const base = { fid: g.id, color, sel: selected ? 1 : 0 };
  const c = g.coords;
  if (!c.length) return [];
  if (g.gtype === 'text') return [f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'label', text: g.label || 'Tekst', size: 15 })];
  if (g.gtype === 'bunker') {
    const B = proj(c[0]), r = 22;
    const ring = ([[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]] as M[]).map(B.from);
    return [
      f({ type: 'Polygon', coordinates: [ring] }, { ...base, role: 'fill', opacity: 0.55 }),
      f({ type: 'LineString', coordinates: ring }, { ...base, role: 'line', width: 3, dash: 0 }),
      ...(g.label ? [f({ type: 'Point', coordinates: B.from([0, -r * 2]) }, { ...base, role: 'label', text: g.label, size: 12 })] : []),
    ];
  }
  if (g.gtype === 'firepos' || g.gtype === 'tgt' || g.gtype === 'point') return [f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'icon', icon: pointIconId(g.gtype, color, selected, g.label) })];
  if (c.length < 2) return [f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'vertex' })];

  const tk = task(g.gtype);
  if (tk) {
    const T = proj(c[0]), b = T.to(c[1]);
    // kohalik telg A-B suunas, y sellest vasakule
    const bent = c.length > 2 ? bend([0, 0], b, T.to(c[2])) : null;
    const at = ([u, v]: [number, number]) => T.from(bent ? bent(u, v) : [b[0] * u - b[1] * v, b[1] * u + b[0] * v]);
    return [
      ...tk.shape.lines.map((l) => f({ type: 'LineString', coordinates: (bent ? dense(l) : l).map(at) }, { ...base, role: 'line', width: 2.5, dash: tk.shape.dash ? 1 : 0 })),
      f({ type: 'Point', coordinates: at(tk.shape.letterAt) }, { ...base, role: 'label', text: g.label ? `${tk.letter}\n${g.label}` : tk.letter, size: 16 }),
    ];
  }

  if (g.gtype === 'area' && g.up && !g.est) {
    const ring = [...c, c[0]], P = proj(c[0]), m = ring.map(P.to);
    // kiri jätkab pikimat külge mõlemas otsas
    let i = 1;
    for (let k = 2; k < m.length; k++) if (len(m[k - 1], m[k]) > len(m[i - 1], m[i])) i = k;
    const text = g.label;
    return [
      f({ type: 'Polygon', coordinates: [ring] }, { ...base, role: 'fill', opacity: 0.04 }),
      f({ type: 'LineString', coordinates: ring }, { ...base, role: 'line', width: 3, dash: 0 }),
      // vastutaja sees ja naaber väljas, iga külje kõrval
      ...m.slice(1).flatMap((b, k) => {
        const a = m[k], [from, to] = b[0] > a[0] || (b[0] === a[0] && b[1] > a[1]) ? [a, b] : [b, a], d = norm(from, to);
        // liikumise suunast paremal olev punkt: kas see on ala sees
        const right = inside([(from[0] + to[0]) / 2 + d[1], (from[1] + to[1]) / 2 - d[0]], m) ? 1 : -1;
        return [...along2(P.from, from, to, g.resp, right, base), ...along2(P.from, from, to, g.outer, -right, base)];
      }),
      ...(areaNote(g, ctx) ? [f({ type: 'Point', coordinates: centroid(c) }, { ...base, role: 'label', text: areaNote(g, ctx), size: 13 })] : []),
      ...(text ? [endLabel(P.from, m[i - 1], m[i], text, base), endLabel(P.from, m[i], m[i - 1], text, base)] : []),
    ];
  }

  // kontrollalad: pidev must piir, nimi keskel; hävitusala on viirutatud
  if (isCtrl(g.gtype)) {
    const ring = [...c, c[0]], P = proj(c[0]), line = g.est ? color : COLORS.k;
    const style = { ...base, color: line };
    return [
      f({ type: 'Polygon', coordinates: [ring] }, { ...style, role: 'fill', opacity: 0.04 }),
      f({ type: 'LineString', coordinates: ring }, { ...style, role: 'line', width: 2.5, dash: 0 }),
      ...(g.gtype === 'killzone' ? [f({ type: 'MultiLineString', coordinates: hatch(ring.map(P.to)).map((l) => l.map(P.from)) }, { ...style, role: 'line', width: 1, dash: 0 })] : []),
      f({ type: 'Point', coordinates: centroid(c) }, { ...style, role: 'label', text: g.label || CTRL_SHORT[g.gtype], size: 14 }),
    ];
  }

  // raskesti läbitav ala: värviline viirutus, et erineks kõrgema ülema aladest
  if (isObstacle(g.gtype)) {
    const ring = [...c, c[0]], P = proj(c[0]), style = { ...base, color: OB_COLORS[g.gtype] };
    return [
      f({ type: 'Polygon', coordinates: [ring] }, { ...style, role: 'fill', opacity: 0.18 }),
      f({ type: 'LineString', coordinates: ring }, { ...style, role: 'line', width: 2.5, dash: 0 }),
      f({ type: 'MultiLineString', coordinates: hatch(ring.map(P.to)).map((l) => l.map(P.from)) }, { ...style, role: 'line', width: 1.5, dash: 0 }),
      f({ type: 'Point', coordinates: centroid(c) }, { ...style, role: 'label', text: g.label || OB_SHORT[g.gtype], size: 13 }),
    ];
  }

  if (isArea(g.gtype)) {
    const ring = [...c, c[0]];
    const out = [
      ...(g.gtype === 'strongpoint' ? teeth([...ring], 14, base) : []),
      f({ type: 'Polygon', coordinates: [ring] }, { ...base, role: 'fill', opacity: g.gtype === 'minefield' ? 0.18 : 0.08 }),
      f({ type: 'LineString', coordinates: ring }, { ...base, role: 'line', width: 2.5, dash: g.gtype === 'area' || g.gtype === 'tgtarea' ? 1 : 0 }),
    ];
    const prefix = g.gtype === 'objective' ? 'OBJ ' : g.gtype === 'minefield' ? 'M ' : '';
    out.push(f({ type: 'Point', coordinates: centroid(c) }, { ...base, role: 'label', text: [(prefix + g.label).trim(), g.resp].filter(Boolean).join('\n') || (g.gtype === 'minefield' ? 'M' : ''), size: 14 }));
    return out;
  }

  const P = proj(c[0]);
  const m = c.map(P.to);
  // joonsihtmärk: joon risti otstega; tule alustamise joon: paks katkendjoon
  if (g.gtype === 'tgtline' || g.gtype === 'fireline') {
    const out = [f({ type: 'LineString', coordinates: c }, { ...base, role: 'line', width: 3, dash: g.gtype === 'fireline' ? 1 : 0 })];
    if (g.gtype === 'tgtline') for (const [a, b] of [[m[0], m[1]], [m[m.length - 1], m[m.length - 2]]] as [M, M][]) {
      const d = norm(a, b), s = Math.max(12, polyLen(m) * 0.05);
      out.push(f({ type: 'LineString', coordinates: [[a[0] - d[1] * s, a[1] + d[0] * s] as M, [a[0] + d[1] * s, a[1] - d[0] * s] as M].map(P.from) }, { ...base, role: 'line', width: 3, dash: 0 }));
    }
    if (g.label) out.push(f({ type: 'Point', coordinates: c[0] }, { ...base, role: 'label', text: g.label, size: 13 }));
    return out;
  }
  if (g.gtype === 'boundary' || g.gtype === 'phase') {
    const out = [f({ type: 'LineString', coordinates: c }, { ...base, role: 'line', width: g.gtype === 'boundary' ? 3 : 2.5, dash: g.gtype === 'phase' ? 1 : 0 })];
    const text = g.gtype !== 'phase' ? g.label : g.when ? [phaseName(g.label), whenText(g.when, ctx.start, ctx.date)].filter(Boolean).join(' ') : `PL ${g.label}`.trim();
    if (g.gtype === 'boundary' && (g.resp || g.outer)) {
      // `resp` on põhja (või lääne) pool, `outer` lõuna (või ida) pool
      const flat = isFlat(c), v: M = [m[m.length - 1][0] - m[0][0], m[m.length - 1][1] - m[0][1]], fwd = (flat ? v[0] : v[1]) >= 0;
      for (let k = 1; k < m.length; k++) {
        let [from, to] = fwd ? [m[k - 1], m[k]] : [m[k], m[k - 1]], left = -1;
        if (to[0] < from[0]) { [from, to] = [to, from]; left = 1; }
        out.push(...along2(P.from, from, to, g.resp, left, base), ...along2(P.from, from, to, g.outer, -left, base));
      }
    }
    if (text) out.push(endLabel(P.from, m[1], m[0], text, base), endLabel(P.from, m[m.length - 2], m[m.length - 1], text, base));
    return out;
  }

  if (g.gtype === 'trench' || g.gtype === 'atditch' || g.gtype === 'wire') {
    const out = [f({ type: 'LineString', coordinates: c }, { ...base, role: 'line', width: g.gtype === 'wire' ? 1.5 : 3.5, dash: 0 })];
    if (g.gtype === 'wire') out.push(...crosses(c, base)); else out.push(...teeth(c, g.gtype === 'trench' ? 9 : 16, base));
    if (g.label) out.push(f({ type: 'Point', coordinates: c[Math.floor(c.length / 2)] }, { ...base, role: 'label', text: g.label, size: 12 }));
    return out;
  }

  // nooled: kui punkte on üle kahe, kaardub nool sujuvalt läbi kõigi punktide
  if (m.length > 2) m.splice(0, m.length, ...smooth(m));
  const total = polyLen(m), end = m[m.length - 1];
  const line = (pts: M[], width: number, dash = 0) => f({ type: 'LineString', coordinates: pts.map(P.from) }, { ...base, role: 'line', width, dash });
  const name = (at: M, size: number) => (g.label ? [f({ type: 'Point', coordinates: P.from(at) }, { ...base, role: 'label', text: g.label, size })] : []);
  /** Noolepea: varda ots `head` meetrit enne tippu ja pea nurgad kahel pool. */
  const tipAt = (head: number, w: number, from = m) => {
    const shaft = cut(from, head), o = shaft[shaft.length - 1], e = from[from.length - 1], d = norm(o, e);
    return { shaft, l: [o[0] - d[1] * w, o[1] + d[0] * w] as M, r: [o[0] + d[1] * w, o[1] - d[0] * w] as M };
  };
  // kõrvalsuund (toetav rünnak): peenike joon ja lahtine ühekordne noolepea; varulöök sama katkendjoonega
  if (g.gtype === 'supatk' || g.gtype === 'reserve') {
    const head = Math.min(total * 0.2, 90), k = tipAt(head, head * 0.55);
    return [line(m, 2.5, g.gtype === 'reserve' ? 1 : 0), line([k.l, end, k.r], 2.5), ...name(m[Math.floor(m.length / 2)], 12)];
  }
  if (g.gtype === 'attack' || g.gtype === 'flank') {
    const head = Math.min(total * 0.25, 120), k = tipAt(head, head * 0.6);
    return [line(k.shaft, 3), f({ type: 'Polygon', coordinates: [[end, k.l, k.r, end].map(P.from)] }, { ...base, role: 'fill', opacity: 1 }), ...name(m[Math.floor(m.length / 2)], 13)];
  }
  // peamine suund: lai nool kahe külgjoonega ja topelt nooleots
  const w = Math.max(25, total * 0.06), head = w * 2.2, gap = w * 0.9;
  const inner = cut(m, gap), k = tipAt(head, w * 2, inner), front = tipAt(head, w * 2);
  const ring = [...offset(k.shaft, w), k.l, inner[inner.length - 1], k.r, ...offset(k.shaft, -w).reverse()];
  ring.push(ring[0]);
  return [
    f({ type: 'Polygon', coordinates: [ring.map(P.from)] }, { ...base, role: 'fill', opacity: 0.12 }),
    line(ring, 2.5), line([front.l, end, front.r], 3.5), ...name(m[0], 13),
  ];
}

/** Joon, mille lõpust on `d` meetrit ära võetud (alles jääb vähemalt algus). */
function cut(pts: M[], d: number): M[] {
  const out = [...pts];
  for (let left = d; out.length > 1;) {
    const a = out[out.length - 2], b = out[out.length - 1], L = len(a, b);
    if (L > left) { const n = norm(a, b); out[out.length - 1] = [b[0] - n[0] * left, b[1] - n[1] * left]; return out; }
    if (out.length === 2) { out[1] = [a[0] + (b[0] - a[0]) * 0.05, a[1] + (b[1] - a[1]) * 0.05]; return out; }
    left -= L; out.pop();
  }
  return out;
}

/** Kaar algusest A lõppu B läbi punkti K: annab koha telje osa `u` ja külgnihke `v` järgi (mõlemad A–B pikkuse osades). */
function bend(a: M, b: M, k: M): (u: number, v: number) => M {
  const q: M = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2], L = len(a, b);
  return (u, v) => {
    const s = Math.max(0, Math.min(1, u)), out = u - s;
    const p = [0, 1].map((j) => (1 - s) ** 2 * a[j] + 2 * s * (1 - s) * q[j] + s * s * b[j]);
    const d = norm([0, 0], [0, 1].map((j) => 2 * (1 - s) * (q[j] - a[j]) + 2 * s * (b[j] - q[j])) as M);
    return [p[0] + d[0] * out * L - d[1] * v * L, p[1] + d[1] * out * L + d[0] * v * L];
  };
}
/** Lisab joonele vahepunktid, et see saaks kaarduda. */
const dense = (l: [number, number][]) => l.flatMap((p, i) => (i ? Array.from({ length: 6 }, (_, k): [number, number] => [l[i - 1][0] + ((p[0] - l[i - 1][0]) * (k + 1)) / 6, l[i - 1][1] + ((p[1] - l[i - 1][1]) * (k + 1)) / 6]) : [p]));

export const isArrow = (g: string) => ['attack', 'axis', 'supatk', 'reserve', 'flank'].includes(g);
/** Noole kõvera keskkoht i. ja järgmise punkti vahel. */
export function arcMiddle(c: LngLat[], i: number): LngLat {
  if (c.length < 3) return bentPoint([c[0], c[1]], 0.5);
  const P = proj(c[0]);
  return P.from(smooth(c.map(P.to))[i * 8 + 4]);
}
export const bentPoint = (c: [LngLat, LngLat], u: number): LngLat => [c[0][0] + (c[1][0] - c[0][0]) * u, c[0][1] + (c[1][1] - c[0][1]) * u];

/** Sujuv kõver läbi punktide (Catmull-Rom), tiibmanöövri noole jaoks. */
function smooth(pts: M[], steps = 8): M[] {
  const out: M[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)) as M);
    }
  }
  return out;
}

/** Ristküliku pind mänguala piiri näitamiseks. */
export function bboxRing(b: [number, number, number, number]): LngLat[] {
  return [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]], [b[0], b[3]]];
}

/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus). Mänguala kuju: ristkülik või hulknurk selle sees. `bbox`, laius ja kõrgus on alati ümbritsev ristkülik.
 * Hulknurgast välja jäävad maastiku ruudud saavad klassi `outside`, kuhu ükski üksus ei pääse: nii kehtib kuju korraga teeotsingule,
 * liikumisele, paigutamisele ja arvutile. Päris maastik jääb alles (`land`), sest üle väljas oleva metsa ikka ei näe.
 */
import type { Pt, TerrainGrid } from './types.js';
import { Terrain } from './terrain.js';
import { distToLine, inside } from './works.js';

/** Nii palju nurki tohib alal olla. */
export const MAX_RING = 40;

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Kas ala piir lõikab iseennast. */
export function crosses(r: Pt[]): boolean {
  const n = r.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = r[i], b = r[i + 1], c = r[j], d = r[(j + 1) % n];
    if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return true;
  }
  return false;
}
/** Hulknurga pindala samades ühikutes. */
export const ringArea = (r: Pt[]) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Failist või võrgust tulnud kuju: arvupaarid, mõistlik arv nurki, kõik ümbritseva ristküliku [x0, y0, x1, y1] sees ja piir ei lõika ennast. */
export function parseRing(raw: unknown, [x0, y0, x1, y1]: readonly number[]): Pt[] | null {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > MAX_RING) return null;
  const ex = (x1 - x0) * 1e-3, ey = (y1 - y0) * 1e-3, out: Pt[] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || p[0] < x0 - ex || p[0] > x1 + ex || p[1] < y0 - ey || p[1] > y1 + ey) return null;
    out.push([p[0], p[1]]);
  }
  return crosses(out) || !(ringArea(out) > 0) ? null : out;
}

/** Paneb ala kuju maastiku külge. Ilma kujuta jääb maastik samaks: ala on terve ristkülik. */
export function withRing(g: TerrainGrid, ring: Pt[] | null | undefined): TerrainGrid {
  if (!ring) return g;
  const land = g.land ?? g.data, data = land.slice();
  for (let y = 0, i = 0; y < g.h; y++) for (let x = 0; x < g.w; x++, i++) if (!inside((x + 0.5) * g.cell, (y + 0.5) * g.cell, ring)) data[i] = Terrain.outside;
  return { ...g, data, land, ring };
}

/** Ala mõõdud ja maastik, mille küljes on ka kuju. */
export interface Extent { width: number; height: number; terrain?: TerrainGrid | null }

/** Kas punkt on mängualal. */
export const inArea = (f: Extent, x: number, y: number) =>
  x >= 0 && y >= 0 && x <= f.width && y <= f.height && (!f.terrain?.ring || inside(x, y, f.terrain.ring));

/** Lähim koht mängualal, ümbritseva ristküliku servast vähemalt `pad` meetrit eemal. */
export function within(f: Extent, p: Pt, pad = 0): Pt {
  const q: Pt = [Math.max(pad, Math.min(f.width - pad, p[0])), Math.max(pad, Math.min(f.height - pad, p[1]))], ring = f.terrain?.ring;
  if (!ring || inside(q[0], q[1], ring)) return q;
  let at = q, bd = Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const c: Pt = [a[0] + dx * k, a[1] + dy * k], d = Math.hypot(c[0] - q[0], c[1] - q[1]);
    if (d < bd) { bd = d; at = c; }
  });
  // piirilt veidi sissepoole, et koht oleks kindlalt alal
  const edge = [...ring, ring[0]];
  for (const r of [Math.max(pad, f.terrain!.cell), f.terrain!.cell / 2, 1]) {
    let best: Pt | null = null, far = 0;
    for (let i = 0; i < 16; i++) {
      const c: Pt = [at[0] + Math.cos((i * Math.PI) / 8) * r, at[1] + Math.sin((i * Math.PI) / 8) * r], d = inside(c[0], c[1], ring) ? distToLine(c[0], c[1], edge) : 0;
      if (d > far + 1e-9) { far = d; best = c; }
    }
    if (best) return best;
  }
  return at;
}

/** Kui suure osa nihkest tohib grupp teha, et keegi alalt välja ei läheks. Kes juba väljas on, see teisi ei peata. */
export function slide(ring: Pt[] | null | undefined, pts: Pt[], dx: number, dy: number): Pt {
  const on = ring ? pts.filter((p) => inside(p[0], p[1], ring)) : [];
  for (let k = 50; k > 0; k--) if (on.every((p) => inside(p[0] + (dx * k) / 50, p[1] + (dy * k) / 50, ring!))) return [(dx * k) / 50, (dy * k) / 50];
  return [0, 0];
}

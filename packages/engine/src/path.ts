import type { Pt, TerrainGrid, UnitType } from './types.js';
import { Terrain, cellAt, cellCenter } from './terrain.js';
import { speedsOn } from './units.js';

/**
 * Teeotsing A* abil maastikuruudustikul. Kulu = aeg, nii et soomuk eelistab teed ja
 * jalavägi võib minna läbi metsa. `mult` on lahtri lisakulu (vähemalt 1), millega saab eelistada teeliike või varjet. Tagastab punktid ilma alguspunktita, või null kui sinna ei pääse.
 */
export function findPath(g: TerrainGrid, type: UnitType, from: Pt, to: Pt, maxNodes = 200_000, mult?: Float32Array): Pt[] | null {
  const spd = speedsOn(g, type);
  const start = cellAt(g, from[0], from[1]);
  let goal = cellAt(g, to[0], to[1]);
  if (start < 0 || goal < 0) return null;
  const ok = (i: number) => spd[g.data[i]] > 0;
  if (!ok(goal)) {
    goal = nearestPassable(g, goal, ok);
    if (goal < 0) return null;
  }
  if (start === goal) return [to];
  // läbimatule maastikule (näiteks metsa) paigutatud sõiduk tohib seda mööda ainult välja sõita
  const stuck = ok(start) ? -1 : g.data[start];
  const speedAt = (i: number) => Math.max(0.05, spd[g.data[i]] || 0);

  const N = g.w * g.h;
  const cost = new Float32Array(N).fill(Infinity);
  const from_ = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const maxSpd = Math.max(...spd);
  const gx = goal % g.w, gy = Math.floor(goal / g.w);
  const h = (i: number) => Math.hypot((i % g.w) - gx, Math.floor(i / g.w) - gy) / maxSpd;
  const heap = new MinHeap();
  cost[start] = 0;
  heap.push(start, h(start));
  let n = 0;
  while (heap.size && n++ < maxNodes) {
    const i = heap.pop();
    if (i === goal) break;
    if (closed[i]) continue;
    closed[i] = 1;
    const x = i % g.w, y = Math.floor(i / g.w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const j = ny * g.w + nx;
      if (closed[j] || (!ok(j) && (ok(i) || g.data[j] !== stuck))) continue;
      // diagonaalis ei lõika nurki läbi takistuse
      if (dx && dy && ok(i) && (!ok(y * g.w + nx) || !ok(ny * g.w + x))) continue;
      const step = (dx && dy ? Math.SQRT2 : 1) * 2 / (speedAt(i) + speedAt(j)) * (mult ? (mult[i] + mult[j]) / 2 : 1);
      const c = cost[i] + step;
      if (c < cost[j]) {
        cost[j] = c;
        from_[j] = i;
        heap.push(j, c + h(j));
      }
    }
  }
  if (from_[goal] < 0) return null;
  const cells: number[] = [];
  for (let i = goal; i !== start; i = from_[i]) cells.push(i);
  cells.reverse();
  const pts = simplify(g, type, from, cells.map((i) => cellCenter(g, i)));
  if (ok(cellAt(g, to[0], to[1]))) pts[pts.length - 1] = to;
  return pts;
}

/**
 * Jalaväe teevalik: lage maa ja avatud tee on "kallimad" kui varjatud maastik, nii et jagu läheb lagendikust pigem metsa kaudu mööda,
 * kui ring on kuni umbes kaks korda pikem. Kiirel liikumisel loeb aeg rohkem ja ring tehakse ainult siis, kui see on lühike.
 * Järjekord on sama mis maastikuklassidel: lage, mets, soo, vesi, asula, suur tee, väike tee, kruusatee, metsarada, raba.
 */
const FOOT = { careful: [3, 1, 1.8, 1, 1, 3.3, 3.3, 3, 1.3, 1.8], fast: [1.8, 1, 1.4, 1, 1, 1.9, 1.9, 1.8, 1.1, 1.4] } as const;
const footCache = new WeakMap<object, Partial<Record<keyof typeof FOOT, Float32Array>>>();
/** Lahtrite lisakulu jalaväele. `base` on vastase lehe enda teevalik (enemy.ts phaseCost): siis kehtivad mõlemad koos. */
export function footCost(g: TerrainGrid, fast: boolean, base?: Float32Array): Float32Array {
  const key = base ?? g.data, k = fast ? 'fast' : 'careful';
  let by = footCache.get(key);
  if (!by) footCache.set(key, (by = {}));
  return (by[k] ??= Float32Array.from(g.data, (c, i) => (FOOT[k][c] ?? FOOT[k][Terrain.open]) * (base ? base[i] : 1)));
}

const wetCache = new WeakMap<object, Float32Array>();
/** Teevalik, kui metsarada on masinale peaaegu läbimatu: muu tee on parem ka siis, kui see on mitu korda pikem. */
export function wetTrackCost(g: TerrainGrid, base?: Float32Array): Float32Array {
  const key = base ?? g.data;
  let out = wetCache.get(key);
  if (!out) wetCache.set(key, (out = Float32Array.from(g.data, (c, i) => (c === Terrain.track ? 1 / 0.15 : 1) * (base ? base[i] : 1))));
  return out;
}

/** Jätab vahele punktid, kuhu saab otse minna sama maastikku mööda, et teekond poleks saehammas. */
function simplify(g: TerrainGrid, type: UnitType, from: Pt, pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  const spd = speedsOn(g, type);
  const out: Pt[] = [];
  let anchor = from;
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && straight(g, spd, anchor, pts[j + 1]) && j - i < 12) j++;
    out.push(pts[j]);
    anchor = pts[j];
    i = j + 1;
  }
  return out;
}

/** Kas sirgel lõigul on sama maastikuklass algusest lõpuni (siis pole otse minek aeglasem). */
function straight(g: TerrainGrid, spd: readonly number[], a: Pt, b: Pt): boolean {
  const ca = cellAt(g, a[0], a[1]);
  if (ca < 0) return false;
  const cls = g.data[ca];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.ceil(d / (g.cell / 2));
  for (let s = 1; s <= steps; s++) {
    const c = cellAt(g, a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps);
    if (c < 0 || spd[g.data[c]] <= 0 || g.data[c] !== cls) return false;
  }
  return true;
}

function nearestPassable(g: TerrainGrid, i: number, ok: (i: number) => boolean): number {
  const x0 = i % g.w, y0 = Math.floor(i / g.w);
  for (let r = 1; r < 40; r++) {
    let best = -1, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      const j = y * g.w + x;
      const d = dx * dx + dy * dy;
      if (ok(j) && d < bd) { bd = d; best = j; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size() { return this.k.length; }
  push(item: number, pri: number) {
    const { k, v } = this;
    k.push(pri); v.push(item);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): number {
    const { k, v } = this;
    const top = v[0];
    const lk = k.pop()!, lv = v.pop()!;
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1, b = a + 1;
        let m = i;
        if (a < k.length && k[a] < k[m]) m = a;
        if (b < k.length && k[b] < k[m]) m = b;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

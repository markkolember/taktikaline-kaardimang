/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus). Olukorra analüüs kaardikihtidele: vastase tõenäoline ja ohtlikem manööver, maastiku
 * tähtsad kohad ning omade paiknemine. Kõik on reeglitega arvutatud, välist tehisaru ei kasutata. Sisend on ainult see, mida
 * küsija pool juba teab (nähtud, viimati nähtud või enda hinnatud vastane), seega ei saa siit midagi uut lekkida.
 */
import type { Pt, TerrainGrid, UnitType } from './types.js';
import { Terrain, cellAt, cellCenter, terrainAt } from './terrain.js';
import { heightAt } from './elevation.js';
import { UNITS, speedsOn } from './units.js';
import { findPath } from './path.js';
import { HIDDEN, viewshed } from './sight.js';

export interface Known { x: number; y: number; type: UnitType }
/** Üks löögisuund: `main` = pealöök, muidu kõrvallöök. `min` on ligikaudne liikumise aeg minutites. */
export interface Thrust { pts: Pt[]; main: boolean; min: number }
export interface Cluster { x: number; y: number; r: number; units: Known[] }
export interface TerrainPoint { kind: 'height' | 'crossing' | 'gap'; x: number; y: number; /** Kõrgus või läbipääsu laius meetrites. */ m: number }

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Lähestikku olevad üksused ühte rühma (kaugus lähima liikmeni kuni `gap` meetrit), suurem enne. */
export function clusters(list: Known[], gap = 600): Cluster[] {
  const left = [...list], out: Cluster[] = [];
  while (left.length) {
    const units = [left.pop()!];
    for (let i = 0; i < units.length; i++) for (let j = left.length - 1; j >= 0; j--) if (dist(units[i], left[j]) <= gap) units.push(...left.splice(j, 1));
    const x = units.reduce((s, u) => s + u.x, 0) / units.length, y = units.reduce((s, u) => s + u.y, 0) / units.length;
    out.push({ x, y, r: Math.max(...units.map((u) => dist(u, { x, y }))), units });
  }
  // masina jõudu ei näita meeskonna suurus: soomuk loetakse umbes pooleteise jao vääriliseks
  const power = (c: Cluster) => c.units.reduce((s, u) => s + UNITS[u.type].firepower * (UNITS[u.type].dismounted ? UNITS[u.type].strength : UNITS[u.type].armored ? 12 : 4), 0);
  return out.sort((a, b) => power(b) - power(a));
}

/** Kelle järgi tee valitakse: aeglasema maastikuläbivusega masin määrab, masinateta jalavägi. */
const leadType = (c: Cluster): UnitType => c.units.find((u) => !UNITS[u.type].dismounted && !UNITS[u.type].indirect && u.type !== 'boat')?.type ?? 'inf';

/** Vähendab punkte, et suund oleks kaardil sujuv nool: alles jäävad kohad, kus tee kaldub sirgest üle `tol` meetri. */
export function outline(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
    if (d > far) { far = d; at = i; }
  }
  return far <= tol ? [a, b] : [...outline(pts.slice(0, at + 1), tol).slice(0, -1), ...outline(pts.slice(at), tol)];
}

function thrust(g: TerrainGrid, c: Cluster, to: Pt, main: boolean, mult?: Float32Array): Thrust | null {
  const type = leadType(c), path = findPath(g, type, [c.x, c.y], to, 200_000, mult);
  if (!path) return null;
  const pts: Pt[] = [[c.x, c.y], ...path], spd = UNITS[type];
  let sec = 0, len = 0;
  for (let i = 1; i < pts.length; i++) {
    const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), n = Math.max(1, Math.round(L / g.cell));
    len += L;
    for (let k = 0; k < n; k++) {
      const q = cellAt(g, pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * (k + 0.5)) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (k + 0.5)) / n);
      sec += L / n / (spd.speed * Math.max(0.05, speedsOn(g, type)[g.data[q]] ?? 1));
    }
  }
  if (len < 100) return null;
  return { pts: outline(pts, Math.max(60, len * 0.05)), main, min: Math.max(1, Math.round(sec / 60)) };
}

/** Kuhu vastane läheb: omade raskuskesele lähim eesmärk, eesmärgita omad ise. */
function target(foe: Cluster, own: Known[], goals: Pt[]): Pt | null {
  const c = own.length ? clusters(own)[0] : null;
  if (!goals.length) return c ? [c.x, c.y] : null;
  const from = c ?? foe;
  return goals.slice().sort((a, b) => Math.hypot(a[0] - from.x, a[1] - from.y) - Math.hypot(b[0] - from.x, b[1] - from.y))[0];
}

/** Tõenäoline: iga vastase rühm läheb kõige kiiremat teed pidi eesmärgile, tugevam teeb pealöögi. */
export function likelyMove(g: TerrainGrid, foes: Known[], own: Known[], goals: Pt[]): Thrust[] {
  const cs = clusters(foes), to = cs.length ? target(cs[0], own, goals) : null;
  return to ? cs.slice(0, 3).flatMap((c, i) => thrust(g, c, to, i === 0) ?? []) : [];
}

/**
 * Ohtlikem: tugevam rühm läheneb varjatult sealt, kust omad ei näe ega oota (nähtav ja tõenäolise tee lähedane maa on kallis),
 * ja tabab omade tiiba või tagalat. Teine rühm seob omad samal ajal otse eest.
 */
export function dangerousMove(g: TerrainGrid, foes: Known[], own: Known[], goals: Pt[]): Thrust[] {
  const cs = clusters(foes), to = cs.length ? target(cs[0], own, goals) : null;
  if (!to) return [];
  const mult = new Float32Array(g.w * g.h).fill(1), direct = thrust(g, cs[0], to, true);
  // iga omade rühma kohalt üks vaade, et arvutus jääks kiireks
  for (const c of clusters(own).slice(0, 6)) {
    const at = c.units.slice().sort((a, b) => dist(a, c) - dist(b, c))[0], v = viewshed(g, at.x, at.y, 1200);
    for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) { const s = v.data[j * v.w + i]; if (s !== HIDDEN && s !== 255) mult[(v.cy + j) * g.w + v.cx + i] = 6; }
  }
  if (direct) {
    const line = direct.pts, near = 350, end = line[line.length - 1];
    for (let i = 0; i < mult.length; i++) {
      const [x, y] = cellCenter(g, i);
      // päris algus ja lõpp on mõlemal teel ühised
      if (Math.hypot(x - cs[0].x, y - cs[0].y) < near || Math.hypot(x - end[0], y - end[1]) < near) continue;
      if (toLine(x, y, line) < near) mult[i] += 3;
    }
  }
  const main = thrust(g, cs[0], to, true, mult), fix = cs[1] ? thrust(g, cs[1], to, false) : null;
  return [...(main ? [main] : []), ...(fix ? [fix] : [])];
}

function toLine(x: number, y: number, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, l2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(ax + dx * k - x, ay + dy * k - y));
  }
  return best;
}

/** Jätab alles tähtsamad kohad, mis pole üksteisele lähemal kui `gap`. */
function spaced(list: (TerrainPoint & { w: number })[], gap: number, max: number): TerrainPoint[] {
  const out: TerrainPoint[] = [];
  for (const { w: _, ...p } of list.sort((a, b) => b.w - a.w)) if (out.length < max && out.every((q) => dist(p, q) > gap)) out.push(p);
  return out;
}

/** Maastiku tähtsad kohad: valitsevad kõrgused, ülekäigud üle vee või soo ja kitsad lagedad läbipääsud metsa vahel. */
export function keyTerrain(g: TerrainGrid): TerrainPoint[] {
  const W = g.w * g.cell, H = g.h * g.cell, heights: (TerrainPoint & { w: number })[] = [];
  if (g.elev) {
    const step = 100, hs = (x: number, y: number) => heightAt(g, x, y);
    for (let y = step; y < H - step; y += step) for (let x = step; x < W - step; x += step) {
      if (terrainAt(g, x, y) === Terrain.outside) continue;
      const z = hs(x, y);
      let low = 0, top = true;
      for (let k = 0; k < 16 && top; k++) for (const r of [150, 300, 500]) {
        const a = (k * Math.PI) / 8, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (px < 0 || py < 0 || px > W || py > H) continue;
        const d = z - hs(px, py);
        if (d < 0) { top = false; break; }
        if (r === 500) low += d / 16;
      }
      if (top && low >= 4) heights.push({ kind: 'height', x, y, m: Math.round(z), w: low });
    }
  }
  const at = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h || g.data[cy * g.w + cx] === Terrain.outside ? -1 : g.data[cy * g.w + cx]);
  const wet = (c: number) => c === Terrain.water || c === Terrain.swamp, road = (c: number) => c >= Terrain.road && c <= Terrain.track, shut = (c: number) => wet(c) || c === Terrain.forest;
  const cross: (TerrainPoint & { w: number })[] = [], gaps: (TerrainPoint & { w: number })[] = [];
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  // mitu ruutu saab siit suunas (dx, dy) minna, enne kui tuleb takistus; kaardi serv ei ole takistus
  const run = (cx: number, cy: number, dx: number, dy: number, max: number) => {
    for (let n = 1; n <= max; n++) { const c = at(cx + dx * n, cy + dy * n); if (c < 0) return { n: max + 1, by: -1 }; if (shut(c)) return { n, by: c }; }
    return { n: max + 1, by: -1 };
  };
  for (let cy = 0; cy < g.h; cy++) for (let cx = 0; cx < g.w; cx++) {
    const c = g.data[cy * g.w + cx], [x, y] = [(cx + 0.5) * g.cell, (cy + 0.5) * g.cell];
    if (c === Terrain.outside) continue;
    if (road(c)) {
      if (DIRS.some(([dx, dy]) => wet(at(cx + dx * 2, cy + dy * 2)) && wet(at(cx - dx * 2, cy - dy * 2)))) cross.push({ kind: 'crossing', x, y, m: g.cell, w: 10 - (c - Terrain.road) });
      continue;
    }
    if (c !== Terrain.open || (cx + cy) % 2) continue;
    for (const [dx, dy] of DIRS) {
      const k = Math.hypot(dx, dy) * g.cell, a = run(cx, cy, dx, dy, 7), b = run(cx, cy, -dx, -dy, 7), wide = (a.n + b.n - 1) * k;
      if (a.by < 0 || b.by < 0 || wide < 50 || wide > 175) continue;
      // läbipääs peab mõlemas otsas viima lagedale
      const p = run(cx, cy, -dy, dx, 16), q = run(cx, cy, dy, -dx, 16);
      if (p.n > 8 && q.n > 8) gaps.push({ kind: 'gap', x, y, m: Math.round(wide / 10) * 10, w: 200 - wide + (p.n + q.n) * 3 });
    }
  }
  return [...spaced(heights, 600, 6), ...spaced(cross, 300, 6), ...spaced(gaps, 500, 6)];
}

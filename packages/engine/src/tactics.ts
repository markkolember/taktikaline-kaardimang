/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Taktikaleht: admini muudetav kirjeldus, kuidas jõud liigub (kolonni elemendid, vahed, teede valik) ja kuidas ta lahinguks
 * hargneb. Lehed ise on andmebaasis (server, tabel tactics), siin on ainult kuju, kontroll ja kolonni paigutamine kaardile.
 * Käitumine mängus on failis column.ts.
 */
import type { Pt, Scenario, Side, TerrainGrid, UnitType } from './types.js';
import { Terrain, isRoad } from './terrain.js';
import { UNITS } from './units.js';
import { findPath } from './path.js';

export const ROAD_KINDS = ['large', 'small', 'gravel', 'track'] as const;
export type RoadKind = (typeof ROAD_KINDS)[number];
/** 0 = väldi, 1 = sobib, 2 = eelista. */
export type RoadUse = 0 | 1 | 2;
/** Kuidas teed valitakse: teeliigid ja `hide` 0 (kiire ligipääs) kuni 100 (metsa varjus). */
export interface RoutePref { roads: Record<RoadKind, RoadUse>; hide: number }

/**
 * Mida element teeb, kui eesmine osa satub lahingusse: ründab kohe, tuleb järele ja ründab, hoiab vahet kuni teda on vaja,
 * või toetab tagant (juhtimine, miinipildujad, pioneerid).
 */
export const ELEMENT_TASKS = ['attack', 'join', 'hold', 'support'] as const;
export type ElementTask = (typeof ELEMENT_TASKS)[number];

export interface TacticUnit { type: UnitType; n: number; /** Mehi ühes üksuses; puudub = tavaline koosseis. */ men?: number }
/** Kolonni osa. Esimene on kõige ees; `gap` on väikseim ja suurim vahe eelmise elemendiga meetrites. */
export interface TacticElement extends RoutePref {
  id: string;
  name: string;
  units: TacticUnit[];
  gap: [number, number];
  /** Masinate vahe elemendi sees. */
  spacing: number;
  task: ElementTask;
  /** Struktuurisõlm, mille alla üksused lähevad. */
  org?: string;
}

export const LINE_KINDS = ['inf', 'light', 'tank'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export interface BattleRules {
  /** Nii kaugel eesmärgist või teadaolevast vastasest hakatakse hargnema. */
  deployAt: number;
  /** Nii lai peab olema läbitav maa risti rünnakusuunaga. Kitsamas kohas püsib element teel, kuni enam ei saa. */
  width: number;
  /** Rivide järjekord eest taha, rivide vahe ja üksuste vahe rivis. */
  lines: LineKind[];
  gap: number;
  spacing: number;
  /** Eelista metsaserva ja liigu varje tagant varje taha hüpetega, mille pikkus on `bound`. */
  edge: boolean;
  bound: number;
  /** Nii suurte kaotuste järel (protsent) saadetakse lahingusse ka element, mis muidu vahet hoiab. */
  commitLoss: number;
}

/** 'book' = täpselt lehe järgi, 'free' = leht on lähtekoht ja arvuti valib tee, vahed ja ründesuuna olukorra järgi. */
export type TacticStyle = 'book' | 'free';
export interface Tactic { name: string; about: string; style: TacticStyle; march: TacticElement[]; battle: BattleRules }

const BATTLE: BattleRules = { deployAt: 1000, width: 800, lines: ['inf', 'light', 'tank'], gap: 150, spacing: 80, edge: true, bound: 250, commitLoss: 30 };
export const newElement = (id: string, name: string): TacticElement => ({
  id, name, units: [{ type: 'inf', n: 1 }], gap: [500, 1000], spacing: 50, task: 'attack', hide: 50, roads: { large: 1, small: 1, gravel: 1, track: 1 },
});
/** Tühi leht uue taktika alustamiseks. */
export const newTactic = (name: string, first: string): Tactic => ({ name, about: '', style: 'book', march: [newElement('e1', first)], battle: { ...BATTLE, lines: [...BATTLE.lines] } });

// --- Kontroll: sama brauseris ja serveris, sest server ei usalda saadetud andmeid ---

export const TACTIC_LIMITS = { elements: 12, kinds: 10, count: 30, units: 150 } as const;
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d);
const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

export function parseTactic(raw: unknown): Tactic {
  const t = raw as Tactic;
  if (!t || typeof t !== 'object' || !Array.isArray(t.march) || !t.march.length || t.march.length > TACTIC_LIMITS.elements) throw new Error('badTactic');
  const ids = new Set<string>();
  const march = t.march.map((e, i): TacticElement => {
    let id = text(e?.id, 24) || `e${i + 1}`;
    while (ids.has(id)) id = `${id.slice(0, 20)}_${i}`;
    ids.add(id);
    const lo = num(e?.gap?.[0], 0, 20_000, 500);
    return {
      id, name: text(e?.name, 60) || `${i + 1}.`, gap: [lo, Math.max(lo, num(e?.gap?.[1], 0, 20_000, lo))], spacing: num(e?.spacing, 20, 500, 50),
      units: (Array.isArray(e?.units) ? e.units : []).slice(0, TACTIC_LIMITS.kinds).filter((u) => u?.type in UNITS && u.type !== 'boat')
        .map((u) => ({ type: u.type, n: num(u.n, 0, TACTIC_LIMITS.count, 1), ...(u.men ? { men: num(u.men, 1, 40, 8) } : {}) })),
      task: one(e?.task, ELEMENT_TASKS, 'attack'), hide: num(e?.hide, 0, 100, 50),
      roads: Object.fromEntries(ROAD_KINDS.map((k) => [k, num(e?.roads?.[k], 0, 2, 1)])) as Record<RoadKind, RoadUse>,
      ...(typeof e?.org === 'string' && e.org ? { org: text(e.org, 64) } : {}),
    };
  });
  if (tacticUnits({ march }) > TACTIC_LIMITS.units) throw new Error('bigTactic');
  const b = (t.battle ?? {}) as Partial<BattleRules>, lines = [...new Set((Array.isArray(b.lines) ? b.lines : []).filter((x) => LINE_KINDS.includes(x)))];
  return {
    name: text(t.name, 60) || 'Taktika', about: text(t.about, 1000), style: one(t.style, ['book', 'free'] as const, 'book'), march,
    battle: {
      deployAt: num(b.deployAt, 200, 5000, BATTLE.deployAt), width: num(b.width, 100, 3000, BATTLE.width), lines: [...lines, ...LINE_KINDS.filter((x) => !lines.includes(x))],
      gap: num(b.gap, 30, 1000, BATTLE.gap), spacing: num(b.spacing, 30, 400, BATTLE.spacing), edge: b.edge !== false,
      bound: num(b.bound, 50, 1000, BATTLE.bound), commitLoss: num(b.commitLoss, 0, 100, BATTLE.commitLoss),
    },
  };
}

/** Stsenaariumis oleva poole taktika; vigane jäetakse välja. */
export function parseTactics(raw: unknown): Scenario['tactics'] {
  const out: NonNullable<Scenario['tactics']> = {};
  for (const s of ['b', 'r'] as Side[]) { const v = (raw as any)?.[s]; if (v) try { out[s] = parseTactic(v); } catch { /* vigane leht jääb välja */ } }
  return Object.keys(out).length ? out : undefined;
}

export const tacticUnits = (t: Pick<Tactic, 'march'>) => t.march.reduce((n, e) => n + e.units.reduce((m, u) => m + u.n, 0), 0);
export const lineOf = (type: UnitType): LineKind | null => {
  const s = UNITS[type];
  return type === 'tank' ? 'tank' : s.indirect || s.role === 'truck' || s.role === 'boat' ? null : s.dismounted ? 'inf' : 'light';
};

// --- Tee valik ---

const seenGrid = new WeakMap<TerrainGrid, Float32Array>();
/** Kui avatud on lahter: 0 = metsa või majade vahel, 1 = lagedal (umbes 60 m ümbruse järgi). */
export function exposure(g: TerrainGrid): Float32Array {
  let out = seenGrid.get(g);
  if (out) return out;
  out = new Float32Array(g.w * g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    let n = 0, hid = 0;
    for (let yy = Math.max(0, y - 2); yy <= Math.min(g.h - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(g.w - 1, x + 2); xx++) {
      const c = g.data[yy * g.w + xx];
      n++; if (c === Terrain.forest || c === Terrain.town) hid++;
    }
    out[y * g.w + x] = 1 - Math.min(1, (hid / n) * 1.6);
  }
  seenGrid.set(g, out);
  return out;
}

const USE_COST = [5, 1.6, 1] as const;
/** Lahtrite lisakulu teeotsingule. Vanemas plaanis, kus kõik teed on üht liiki, kehtib neile kõige parem lubatud valik. */
export function routeCost(g: TerrainGrid, p: RoutePref): Float32Array {
  const known = g.data.some((c) => c > Terrain.road && isRoad(c)), any = Math.max(...ROAD_KINDS.map((k) => p.roads[k])) as RoadUse, ex = exposure(g);
  const road = ROAD_KINDS.map((k) => USE_COST[known ? p.roads[k] : any]), hide = p.hide / 25;
  return Float32Array.from(g.data, (c, i) => (isRoad(c) ? road[c - Terrain.road] : 2) * (1 + hide * ex[i]));
}

/** Masin, mis pääseb kõige vähem kuhu: tema järgi valitakse kogu elemendi tee. */
export function pathType(types: UnitType[]): UnitType {
  const reach = (t: UnitType) => UNITS[t].terrainSpeed.filter((v) => v > 0).length;
  return [...types].sort((a, b) => reach(a) - reach(b))[0] ?? 'inf';
}

// --- Joon ja asukoht sellel ---

export const lineLength = (pts: Pt[]) => pts.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
/** Punkt joonel kaugusel `s` algusest ja sõidusuund seal. */
export function alongLine(pts: Pt[], s: number): { p: Pt; dir: number } {
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], d = Math.hypot(dx, dy);
    if (s <= d || i === pts.length - 1) { const k = d ? Math.max(0, Math.min(1, s / d)) : 0; return { p: [pts[i - 1][0] + dx * k, pts[i - 1][1] + dy * k], dir: Math.atan2(dy, dx) }; }
    s -= d;
  }
  return { p: pts[0], dir: 0 };
}

// --- Kolonn kaardile ---

export interface LaidUnit { type: UnitType; el: string; des: string; org?: string; men?: number; x: number; y: number }

/** Elemendi üksused sõidujärjekorras: iga masina juurde kuulub jalavägi, kes tema peale mahub. */
function seats(e: TacticElement): { type: UnitType; men?: number }[][] {
  const all = e.units.flatMap((u) => Array.from({ length: u.n }, () => ({ type: u.type, ...(u.men ? { men: u.men } : {}) })));
  const cars = all.filter((u) => !UNITS[u.type].dismounted).map((u) => ({ list: [u], free: UNITS[u.type].seats })), walk: { type: UnitType; men?: number }[][] = [];
  for (const u of all.filter((x) => UNITS[x.type].dismounted)) {
    const men = u.men ?? UNITS[u.type].strength, car = cars.find((c) => c.free >= men && c.list.length === 1) ?? cars.find((c) => c.free >= men);
    if (car) { car.list.push(u); car.free -= men; } else walk.push([u]);
  }
  return [...cars.map((c) => c.list), ...walk];
}

/** Kui pikk on kolonn algusest lõpuni, vahed keskmisena. */
export function columnDepth(t: Pick<Tactic, 'march'>): { id: string; from: number; to: number }[] {
  let at = 0;
  return t.march.map((e, i) => {
    if (i) at += (e.gap[0] + e.gap[1]) / 2;
    const from = at;
    at += Math.max(0, seats(e).length - 1) * e.spacing;
    return { id: e.id, from, to: at };
  });
}

/**
 * Paneb kolonni kaardile: pea on punktis `at` ja ülejäänud on selle taga mööda teed, eesmärgist eemale. Kui mänguala on lühem,
 * lühenevad elementide vahed võrdselt (`fit` < 1) ja arvuti venitab need liikumisel jälle õigeks.
 */
export function layColumn(sc: { width: number; height: number; terrain: TerrainGrid | null }, t: Tactic, at: Pt, goal: Pt): { units: LaidUnit[]; fit: number; line: Pt[] } {
  const inside = (p: Pt): Pt => [Math.max(60, Math.min(sc.width - 60, p[0])), Math.max(60, Math.min(sc.height - 60, p[1]))];
  const head = inside(at), depth = columnDepth(t), need = depth.at(-1)?.to ?? 0;
  const d = Math.hypot(goal[0] - head[0], goal[1] - head[1]) || 1, back: Pt = [(head[0] - goal[0]) / d, (head[1] - goal[1]) / d];
  let run = 0;
  while (run < need) { const p: Pt = [head[0] + back[0] * (run + 100), head[1] + back[1] * (run + 100)], q = inside(p); if (q[0] !== p[0] || q[1] !== p[1]) break; run += 100; }
  // seljaga vastu serva: kolonn läheb serva mööda sinna, kus ruumi on rohkem
  let end: Pt = [head[0] + back[0] * run, head[1] + back[1] * run];
  if (run < Math.min(need, 500)) end = [head[0] < sc.width / 2 ? sc.width - 60 : 60, head[1]];
  const type = pathType(t.march.flatMap((e) => e.units.filter((u) => u.n).map((u) => u.type)));
  const path = sc.terrain ? findPath(sc.terrain, type, head, end, 1_000_000, routeCost(sc.terrain, t.march[0])) : null;
  const line: Pt[] = [head, ...(path ?? [end])], have = lineLength(line), own = depth.reduce((n, e) => n + e.to - e.from, 0);
  const fit = have >= need ? 1 : Math.max(0, (have - own) / Math.max(1, need - own)), tight = have < own ? have / own : 1;
  const units: LaidUnit[] = [];
  let s = 0;
  t.march.forEach((e, i) => {
    if (i) s += ((e.gap[0] + e.gap[1]) / 2) * fit;
    let k = 0;
    seats(e).forEach((group, j) => {
      if (j) s += e.spacing * tight;
      const { p, dir } = alongLine(line, s);
      group.forEach((u, m) => {
        const [x, y] = inside([p[0] - Math.sin(dir) * 20 * m, p[1] + Math.cos(dir) * 20 * m]);
        units.push({ ...u, el: e.id, des: `${i + 1}-${++k}`, ...(e.org ? { org: e.org } : {}), x, y });
      });
    });
  });
  return { units, fit, line };
}

/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Üksuste paigutamine lahingrivistusse või taktikalisele rännakule. Rivi laius ning rännaku pikkus ja laius sõltuvad kolmest asjast:
 * taktikast (ARRANGE_RULES või poole enda taktikaleht), üksuse suurusest (jagude arv) ja maastikust. Kitsal lagendikul ei saa üksus
 * lõpuni hargneda: siis tulevad jaod üksteisele lähemale ja ülejäänud jäävad järgmisesse ritta. Arvud on mängu jaoks valitud.
 */
import type { Doctrine, Pt, Side, TerrainGrid, UnitType } from './types.js';
import { Terrain, cellAt } from './terrain.js';
import { UNITS, speedsOn } from './units.js';
import { findPath } from './path.js';
import { widthFor, type EnemySheet } from './enemy.js';
import { alongLine, lineLength, lineOf, pathType, routeCost, type Tactic } from './tactics.js';

export type Formation = 'line' | 'march';
export type ForceLevel = 'sqd' | 'plt' | 'coy' | 'bn';
export interface ArrangeUnit { id: string; type: UnitType; org?: string }
export interface ArrangeRules {
  /** Lahingrivistuse suurim laius üksuse suuruse järgi (m), jagude tavaline vahe ja mitmes ešelonis minnakse. */
  front: Record<ForceLevel, number>; gap: number; echelons: 1 | 2; depth: number;
  /** Rännak: vahe üksuste vahel, vahe rühmade vahel ja luure kaugus ees (m). */
  spacing: number; pltGap: number; scout: number;
  /** Mitu kolonni läheb kõrvuti (puudub = üks, rohkem ainult ruumipuudusel). */
  files?: number;
}
export interface Arranged { spots: Map<string, Pt>; level: ForceLevel; /** Tegelik laius ja pikkus meetrites. */ width: number; depth: number; /** Kui lai rivi oleks piisava ruumi korral ja kui palju ruumi maastik annab. */ want: number; room: number; rows: number }

export const ARRANGE_RULES: Record<Exclude<Doctrine, 'custom' | 'own'>, ArrangeRules> = {
  general: { front: { sqd: 60, plt: 300, coy: 600, bn: 1500 }, gap: 100, echelons: 1, depth: 300, spacing: 50, pltGap: 150, scout: 400 },
  // motolaskurid: kitsam rinne, viimane kolmandik rühmadest teises ešelonis
  motor: { front: { sqd: 60, plt: 250, coy: 500, bn: 1500 }, gap: 100, echelons: 2, depth: 400, spacing: 50, pltGap: 200, scout: 500 },
  airborne: { front: { sqd: 60, plt: 350, coy: 600, bn: 1800 }, gap: 120, echelons: 1, depth: 300, spacing: 40, pltGap: 120, scout: 400 },
};
/** Nii lähestikku võivad jaod rivis kõige rohkem olla; kui ruumi on vähem, tuleb järgmine rida. */
const TIGHT = 50, ROW = 100;

/** Lehe sügavus võib olla kilomeetreid; mänguala servas algseisu tehes mahub teine ešelon kõige rohkem nii kaugele taha. */
const EDGE_DEPTH = 400;

/** Poole reeglid: vastase lehel (enemy.ts) või oma taktikalehel on laius, vahed ja ridade kaugus admini antud. */
export function arrangeRules(doctrine: Doctrine | undefined, tactic?: Tactic, sheet?: EnemySheet): ArrangeRules {
  if (sheet) {
    const { attack: a, march: m } = sheet, at = (squads: number) => widthFor(a.width, squads);
    return { front: { sqd: 60, plt: at(3), coy: at(9), bn: at(27) }, gap: a.gap, echelons: a.echelons, depth: a.depth, spacing: m.spacing, pltGap: m.pltGap, scout: m.scout, files: m.files };
  }
  const base = ARRANGE_RULES[doctrine && doctrine !== 'custom' && doctrine !== 'own' ? doctrine : 'general'];
  if (doctrine !== 'custom' || !tactic) return base;
  const b = tactic.battle, gaps = tactic.march.slice(1).map((e) => e.gap[0]);
  return { ...base, front: { sqd: base.front.sqd, plt: Math.round(b.width / 2), coy: b.width, bn: Math.round(b.width * 2.5) }, gap: b.spacing, depth: Math.max(ROW, b.gap * 2),
    spacing: tactic.march[0].spacing, pltGap: gaps.length ? Math.min(...gaps) : base.pltGap };
}

// --- Üksuse osad: jaod (masin ja jalavägi koos), luure, toetus ---

interface Group { plt: string; units: ArrangeUnit[] }
interface Parts { squads: Group[]; plts: string[]; scouts: ArrangeUnit[]; rear: ArrangeUnit[] }
function partsOf(units: ArrangeUnit[]): Parts {
  const by = new Map<string, Group>(), scouts: ArrangeUnit[] = [], rear: ArrangeUnit[] = [];
  for (const u of [...units].sort((a, b) => (a.org ?? '~').localeCompare(b.org ?? '~', undefined, { numeric: true }))) {
    const role = UNITS[u.type].role;
    if (role === 'rec') { scouts.push(u); continue; }
    if (lineOf(u.type) === null && role !== 'truck') { rear.push(u); continue; }
    const key = u.org ?? u.id, g = by.get(key) ?? { plt: u.org?.split('.').slice(0, -1).join('.') ?? '', units: [] };
    g.units.push(u); by.set(key, g);
  }
  // jalavägi ees, masin tema taga
  for (const g of by.values()) g.units.sort((a, b) => +!UNITS[a.type].dismounted - +!UNITS[b.type].dismounted);
  const squads = [...by.values()];
  // ainult luurest või toetusest koosnev valik on ise põhijõud
  if (!squads.length) { for (const u of scouts.length ? scouts.splice(0) : rear.splice(0)) squads.push({ plt: '', units: [u] }); }
  return { squads, plts: [...new Set(squads.map((s) => s.plt))], scouts, rear };
}
export const levelOf = (squads: number): ForceLevel => (squads <= 1 ? 'sqd' : squads <= 4 ? 'plt' : squads <= 12 ? 'coy' : 'bn');

// --- Maastik: kui palju on hargnemiseks ruumi ---

/** Lage maa ja mets on eri ruumid: lagendik lõpeb metsaservaga, metsas olev jalavägi hargneb metsas. */
const spaceOf = (g: TerrainGrid, type: UnitType, x: number, y: number) => {
  const i = cellAt(g, x, y), c = i < 0 ? -1 : g.data[i];
  return c < 0 || !(speedsOn(g, type)[Math.min(c, UNITS[type].terrainSpeed.length - 1)] > 0) ? 0 : c === Terrain.forest || c === Terrain.town ? 2 : 1;
};
/** Ruum punktist vasakule ja paremale (suunaga risti). Kuni 50 m laiune katkestus, näiteks kraav või puuderida, ei loe. */
export function roomAt(g: TerrainGrid | null, type: UnitType, at: Pt, dir: number, max: number): [left: number, right: number] {
  if (!g) return [max, max];
  const own = spaceOf(g, type, at[0], at[1]);
  if (!own) return [0, 0];
  const side = (k: 1 | -1) => {
    let last = 0;
    for (let d = 0; d <= max; d += Math.min(25, g.cell)) {
      if (spaceOf(g, type, at[0] - Math.sin(dir) * d * k, at[1] + Math.cos(dir) * d * k) === own) last = d; else if (d - last > 50) break;
    }
    return last;
  };
  return [side(-1), side(1)];
}
/** Kõige lähem koht, kuhu üksus pääseb. */
function dry(g: TerrainGrid | null, type: UnitType, p: Pt): Pt {
  if (!g || spaceOf(g, type, p[0], p[1])) return p;
  for (let r = g.cell; r <= 500; r += g.cell) for (let a = 0; a < 24; a++) {
    const x = p[0] + Math.cos((a * Math.PI) / 12) * r, y = p[1] + Math.sin((a * Math.PI) / 12) * r;
    if (x > 20 && y > 20 && spaceOf(g, type, x, y)) return [x, y];
  }
  return p;
}

interface Field { width: number; height: number; terrain: TerrainGrid | null }
const clampTo = (f: Field, p: Pt): Pt => [Math.max(30, Math.min(f.width - 30, p[0])), Math.max(30, Math.min(f.height - 30, p[1]))];

/** Paneb üksused punkti `at` ümber lahingrivistusse või rännakule. `dir` on suund (rad, x ida ja y lõuna), kuhu üksus vaatab või liigub. */
export function arrange(f: Field, units: ArrangeUnit[], kind: Formation, at: Pt, dir: number, r: ArrangeRules): Arranged {
  return kind === 'line' ? battleLine(f, units, at, dir, r) : marchColumn(f, units, at, dir, r);
}

function battleLine(f: Field, units: ArrangeUnit[], at: Pt, dir: number, r: ArrangeRules): Arranged {
  const p = partsOf(units), level = levelOf(p.squads.length), type = pathType(p.squads.flatMap((s) => s.units.map((u) => u.type)));
  // teises ešelonis on viimane kolmandik rühmadest
  const back = r.echelons === 2 ? new Set(p.plts.slice(p.plts.length - Math.floor(p.plts.length / 3))) : new Set<string>();
  const waves = [p.squads.filter((s) => !back.has(s.plt)), p.squads.filter((s) => back.has(s.plt))].filter((w) => w.length);
  const need = (n: number) => Math.min(r.front[level], (n - 1) * r.gap), want = need(waves[0].length);
  const c = dry(f.terrain, type, clampTo(f, at)), [left, right] = roomAt(f.terrain, type, c, dir, Math.max(want, 200)), room = left + right;
  const spots = new Map<string, Pt>(), fx = Math.cos(dir), fy = Math.sin(dir);
  const spot = (u: ArrangeUnit, fwd: number, lat: number) => spots.set(u.id, dry(f.terrain, u.type, clampTo(f, [c[0] + fx * fwd - fy * lat, c[1] + fy * fwd + fx * lat])));
  let fwd = 0, width = 0, rows = 0;
  waves.forEach((wave, w) => {
    if (w) fwd = Math.min(fwd - ROW, -r.depth);
    const w0 = Math.min(need(wave.length), room), per = Math.max(1, Math.min(wave.length, Math.floor(w0 / Math.min(TIGHT, r.gap)) + 1));
    for (let i = 0; i < wave.length; i += per) {
      const row = wave.slice(i, i + per), wide = Math.min(w0, (row.length - 1) * r.gap);
      // rivi keskkoht nihkub sinna, kus ruumi on
      const mid = Math.max(-left + wide / 2, Math.min(right - wide / 2, 0));
      row.forEach((s, k) => s.units.forEach((u, m) => spot(u, fwd - m * 40, mid + (row.length > 1 ? (k / (row.length - 1) - 0.5) * wide : 0))));
      width = Math.max(width, wide); rows++;
      if (i + per < wave.length) fwd -= ROW;
    }
  });
  const front = Math.max(width, 200);
  p.scouts.forEach((u, i) => spot(u, 300, p.scouts.length > 1 ? (i / (p.scouts.length - 1) - 0.5) * front : 0));
  p.rear.forEach((u, i) => spot(u, fwd - (UNITS[u.type].dismounted ? 300 : 500), (i - (p.rear.length - 1) / 2) * 80));
  return { spots, level, width, depth: -fwd, want, room, rows };
}

function marchColumn(f: Field, units: ArrangeUnit[], at: Pt, dir: number, r: ArrangeRules): Arranged {
  const p = partsOf(units), level = levelOf(p.squads.length);
  // järjekord: luure, rühmad, toetus; `s` on kaugus kolonni peast
  const order: { u: ArrangeUnit; s: number; m: number }[] = [];
  let s = 0;
  p.scouts.forEach((u, i) => { order.push({ u, s, m: 0 }); s += i < p.scouts.length - 1 ? r.spacing : r.scout; });
  p.plts.forEach((plt, k) => {
    if (k) s += r.pltGap - r.spacing;
    for (const g of p.squads.filter((x) => x.plt === plt)) { g.units.forEach((u, m) => order.push({ u, s, m })); s += r.spacing; }
  });
  if (p.rear.length) s += r.pltGap - r.spacing;
  for (const u of p.rear) { order.push({ u, s, m: 0 }); s += r.spacing; }
  const need = order.at(-1)?.s ?? 0, type = pathType(units.map((u) => u.type));
  // kolonn jääb oma praeguse koha ümber: pea on pool pikkust ees, saba tuleb mööda teid
  const fx = Math.cos(dir), fy = Math.sin(dir), end: Pt = [at[0] - (fx * need) / 2, at[1] - (fy * need) / 2], fit = clampTo(f, end);
  // kaardi serva juures, kus sabal ruumi pole, on pea selle võrra kaugemal ees
  const ahead = need / 2 + Math.hypot(end[0] - fit[0], end[1] - fit[1]), head = dry(f.terrain, type, clampTo(f, [at[0] + fx * ahead, at[1] + fy * ahead]));
  const tail = dry(f.terrain, type, clampTo(f, [head[0] - fx * need, head[1] - fy * need]));
  const roads = { large: 1, small: 2, gravel: 2, track: 1 } as const;
  const path = f.terrain && need ? findPath(f.terrain, type, head, tail, 1_000_000, routeCost(f.terrain, { roads, hide: 50 })) : null;
  const line: Pt[] = [head, ...(path?.length ? path : [tail])], have = Math.max(1, lineLength(line));
  // kui maad on vähem kui kolonn vajab, minnakse mitmes kõrvuti kolonnis; laius sõltub sellest, kui palju ruumi on
  const [left, right] = roomAt(f.terrain, type, head, dir, 200), room = left + right, most = Math.max(1, Math.min(3, Math.floor(room / 50) + 1));
  const files = Math.max(1, Math.min(most, Math.max(r.files ?? 1, Math.ceil(need / have - 0.05)))), k = need ? Math.min(1, (have * files) / need) : 1, each = (need * k) / files;
  const spots = new Map<string, Pt>();
  for (const { u, s: at0, m } of order) {
    const d = at0 * k, file = Math.min(files - 1, each ? Math.floor(d / (each + 0.01)) : 0), a = alongLine(line, d - file * each), lat = (file - (files - 1) / 2) * 50 + m * 15;
    spots.set(u.id, dry(f.terrain, u.type, clampTo(f, [a.p[0] - Math.sin(a.dir) * lat, a.p[1] + Math.cos(a.dir) * lat])));
  }
  return { spots, level, width: (files - 1) * 50, depth: Math.round(each), want: need, room, rows: files };
}

/** Poole lähtekoht kaardi servas: sinine vasakus, punane paremas. Valitakse serva see koht, kus rivi mahub kõige laiemalt. */
export function edgeStart(f: Field, units: ArrangeUnit[], side: Side, rules: ArrangeRules): Arranged {
  const r = { ...rules, depth: Math.min(rules.depth, EDGE_DEPTH) };
  const dir = side === 'b' ? 0 : Math.PI, x = (d: number) => (side === 'b' ? d : f.width - d);
  const deep = Math.min(f.width * 0.2, battleLine(f, units, [x(f.width * 0.2), f.height / 2], dir, r).depth + 100);
  let best: Arranged | null = null;
  for (const k of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const a = battleLine(f, units, [x(deep), f.height * k], dir, r);
    if (!best || a.rows < best.rows || (a.rows === best.rows && a.width > best.width + 25)) best = a;
  }
  return best!;
}

/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Vastase leht: ühe vastase liigi (motolaskurid, õhudessant) struktuur, relvastus, masinate läbivus ja taktika rännakul, rünnakul
 * ning kaitses. Admini muudetud leht on andmebaasis (server, tabel enemy_forces), siin on kuju, vaikeväärtused ja kontroll.
 * Struktuurist teeb puu ja kaardile pandava komplekti forces.ts, taktikat järgivad doctrine.ts, ai.ts ja arrange.ts.
 * Plaan ja mäng saavad lehest koopia (Scenario.enemy): hilisem muutmine juba tehtud mängu ei muuda. Ilma koopiata mäng käib vanade arvudega.
 * Mis tuleb Markkolt ja mis on mängu valik, on kirjas failis docs/vastane.md.
 */
import type { ArmsSet, GoSet, Scenario, Side, TerrainGrid, UnitType } from './types.js';
import { ARMS_KEYS, defaultArms, parseArms } from './arms.js';
import { Terrain, isRoad } from './terrain.js';
import { UNITS, UNIT_TYPES } from './units.js';
import { ROAD_KINDS, routeCost, type RoadKind, type RoadUse, type RoutePref } from './tactics.js';

export const ENEMY_KEYS = ['motor', 'airborne'] as const;
export type EnemyKey = (typeof ENEMY_KEYS)[number];
export const isEnemyKey = (k: unknown): k is EnemyKey => ENEMY_KEYS.includes(k as EnemyKey);
/** Lehed mõlemal poolel: vastase liigid ja omad. Väljad on samad; omade lehel struktuuri arve ei kasutata, nende puu on mallis (forces.ts). */
export const SHEET_KEYS = [...ENEMY_KEYS, 'own'] as const;
export type SheetKey = (typeof SHEET_KEYS)[number];
export const isSheetKey = (k: unknown): k is SheetKey => SHEET_KEYS.includes(k as SheetKey);
export const sheetSide = (k: SheetKey): Side => (k === 'own' ? 'b' : 'r');
/** Jao masin, mille järgi piiratakse maha tulevate meeste arv. */
const rideOf = (k: SheetKey): UnitType => (k === 'motor' ? 'mtlb' : k === 'airborne' ? 'bmd2' : 'sisu');

// --- Struktuur ---

export interface EnemyStructure {
  /** Kompaniid pataljonis, rühmad kompaniis, jaod rühmas; igal jaol on üks masin. */
  coys: number; plts: number; sqds: number;
  /** Mitu meest jaost masinast maha tuleb. */
  men: number;
  /** Tankid igas kompaniis. */
  tanks: number;
  /** Automaatgranaadiheitjad rühmas: sõidavad jao masinal. */
  ags: number;
  /** Miinipildujajagu igas kompaniis (torude arv, 0 = ei ole) ja pataljoni miinipildujarühm (jaod ja torud jaos); kaliiber 81 või 120 mm. */
  coyTubes: number; coyCal: 81 | 120;
  bnMor: number; bnTubes: number; bnCal: 81 | 120;
  /** Pataljoni juhtimispunkt. */
  hq: 0 | 1;
  /** Tugevdused: tankikompanii (tankide arv), suurtükirelvad kaardil, tankitõrjerühmad ja luuremasinad. */
  tankCoy: number; guns: number; at: number; recon: number;
}
export const STRUCTURE_LIMITS: Record<keyof EnemyStructure, [number, number]> = {
  coys: [1, 4], plts: [1, 4], sqds: [1, 4], men: [2, 12], tanks: [0, 10], ags: [0, 3], coyTubes: [0, 9], coyCal: [81, 120],
  bnMor: [0, 4], bnTubes: [1, 6], bnCal: [81, 120], hq: [0, 1], tankCoy: [0, 14], guns: [0, 6], at: [0, 4], recon: [0, 6],
};

// --- Taktika ---

/** Maastik väljaspool teid. */
export const LANDS = ['open', 'forest', 'swamp', 'water', 'town'] as const;
export type Land = (typeof LANDS)[number];
/** Lehe maastik klassi järgi: raba käib soo väärtuste järgi. Teedel oma väärtust siin ei ole. */
const landOf = (cls: number): Land | undefined => LANDS[cls === Terrain.bog ? Terrain.swamp : cls];
/** Teede ja maastiku eelistus: 0 = väldi, 1 = sobib, 2 = eelista. */
export interface PhaseRoute extends RoutePref { land: Record<Land, RoadUse> }
/** Rännak: kõrvuti kolonnid, masinate vahe, rühmade vahe ja luure kaugus ees (m). */
export interface MarchRules extends PhaseRoute { files: number; spacing: number; pltGap: number; scout: number }
export interface AttackRules extends PhaseRoute {
  /** Kompanii lahingrivi laius, jagude vahe ja teise ešeloni kaugus (sügavus). */
  width: number; gap: number; echelons: 1 | 2; depth: number;
  /** Kui kaugel eesmärgist hargnetakse ja kust jalavägi soomukist maha tuleb. */
  deployAt: number; dismount: number;
  /** Tuleettevalmistus (min) ja kaotused (%), mille järel teine ešelon lahingusse läheb. */
  prep: number; commitLoss: number;
  /** Kui kaugelt eesmärgi kõrvalt läheb tiivale iga teine rühm (0 = tiivale ei minda). */
  flank: number;
}
export interface DefendRules extends PhaseRoute {
  /** Kompanii kaitserivi laius, teise rivi kaugus ja mitmes rivis kaitstakse. */
  width: number; depth: number; echelons: 1 | 2;
}
export interface EnemySheet {
  structure: EnemyStructure;
  /** Vaikeväärtusest erinev relvastus ja masinate läbivus üksuse liigi kaupa. */
  arms: ArmsSet; go: GoSet;
  march: MarchRules; attack: AttackRules; defend: DefendRules;
}
type Num<T> = { [K in keyof T as T[K] extends number ? K : never]: [number, number] };
export const PHASE_LIMITS: { march: Num<MarchRules>; attack: Num<AttackRules>; defend: Num<DefendRules> } = {
  march: { files: [1, 3], spacing: [20, 300], pltGap: [20, 2000], scout: [0, 5000], hide: [0, 100] },
  attack: { width: [100, 3000], gap: [30, 400], echelons: [1, 2], depth: [100, 5000], deployAt: [300, 5000], dismount: [50, 2000], prep: [0, 60], commitLoss: [0, 100], flank: [0, 3000], hide: [0, 100] },
  defend: { width: [100, 5000], depth: [50, 3000], echelons: [1, 2], hide: [0, 100] },
};
export const PHASES = ['march', 'attack', 'defend'] as const;
export type Phase = (typeof PHASES)[number];

// --- Vaikeväärtused ---

const roads = (large: RoadUse, small: RoadUse, gravel: RoadUse, track: RoadUse): Record<RoadKind, RoadUse> => ({ large, small, gravel, track });
const land = (open: RoadUse, forest: RoadUse, swamp: RoadUse, water: RoadUse, town: RoadUse): Record<Land, RoadUse> => ({ open, forest, swamp, water, town });

const DEFAULTS: Record<SheetKey, EnemySheet> = {
  motor: {
    structure: { coys: 3, plts: 3, sqds: 3, men: 7, tanks: 0, ags: 1, coyTubes: 0, coyCal: 81, bnMor: 3, bnTubes: 3, bnCal: 120, hq: 1, tankCoy: 0, guns: 2, at: 2, recon: 3 },
    arms: {}, go: {},
    march: { files: 1, spacing: 50, pltGap: 200, scout: 500, hide: 25, roads: roads(1, 2, 2, 1), land: land(1, 1, 0, 0, 0) },
    attack: { width: 500, gap: 100, echelons: 2, depth: 1500, deployAt: 1000, dismount: 400, prep: 5, commitLoss: 30, flank: 0, hide: 50, roads: roads(1, 1, 1, 1), land: land(1, 1, 1, 0, 0) },
    defend: { width: 1000, depth: 400, echelons: 2, hide: 50, roads: roads(1, 1, 1, 1), land: land(1, 1, 0, 0, 1) },
  },
  airborne: {
    structure: { coys: 3, plts: 3, sqds: 3, men: 5, tanks: 3, ags: 0, coyTubes: 3, coyCal: 81, bnMor: 0, bnTubes: 3, bnCal: 120, hq: 1, tankCoy: 0, guns: 0, at: 1, recon: 3 },
    arms: {}, go: {},
    march: { files: 1, spacing: 40, pltGap: 120, scout: 400, hide: 50, roads: roads(1, 2, 2, 2), land: land(1, 1, 0, 1, 0) },
    attack: { width: 600, gap: 120, echelons: 1, depth: 300, deployAt: 1000, dismount: 400, prep: 2, commitLoss: 30, flank: 800, hide: 75, roads: roads(1, 1, 1, 1), land: land(1, 1, 1, 1, 1) },
    defend: { width: 1000, depth: 300, echelons: 2, hide: 50, roads: roads(1, 1, 1, 1), land: land(1, 2, 0, 0, 1) },
  },
  // omad: neutraalne lähtekoht mängu üldistest reeglitest (arrange.ts general), MITTE tüüptaktika. Kehtib alles siis, kui admin lehe salvestab.
  own: {
    structure: { coys: 3, plts: 3, sqds: 3, men: 8, tanks: 0, ags: 0, coyTubes: 0, coyCal: 81, bnMor: 0, bnTubes: 4, bnCal: 120, hq: 0, tankCoy: 0, guns: 0, at: 0, recon: 0 },
    arms: {}, go: {},
    march: { files: 1, spacing: 50, pltGap: 150, scout: 400, hide: 0, roads: roads(1, 1, 1, 1), land: land(1, 1, 1, 1, 1) },
    attack: { width: 600, gap: 100, echelons: 1, depth: 300, deployAt: 1000, dismount: 400, prep: 0, commitLoss: 30, flank: 0, hide: 0, roads: roads(1, 1, 1, 1), land: land(1, 1, 1, 1, 1) },
    defend: { width: 1000, depth: 300, echelons: 1, hide: 0, roads: roads(1, 1, 1, 1), land: land(1, 1, 1, 1, 1) },
  },
};
export const defaultEnemy = (key: SheetKey): EnemySheet => structuredClone(DEFAULTS[key]);

/** Üksuse liigid, mida selle lehe järgi kaardile tuleb: neid näidatakse relvastuse juures. */
export function enemyTypes(key: SheetKey, s: EnemyStructure): UnitType[] {
  // omade näidispataljoni üksused (forces.ts)
  if (key === 'own') return ['inf', 'cv90', 'pasi', 'sisu', 'man', 'rec', 'mor', 'spg'];
  const cal = (c: 81 | 120): UnitType => (c === 81 ? 'mor81' : 'mor');
  return [...new Set<UnitType>(['inf', key === 'motor' ? 'mtlb' : 'bmd2', ...(s.ags ? ['ags' as const] : []), ...(s.tanks || s.tankCoy ? ['tank' as const] : []), ...(s.coyTubes ? [cal(s.coyCal)] : []),
    ...(s.bnMor ? [cal(s.bnCal)] : []), ...(s.guns ? (key === 'motor' ? ['spg', 'mlrs'] as const : ['nona'] as const) : []), ...(s.recon ? ['brdm' as const] : [])])];
}

// --- Kontroll: sama brauseris ja serveris, sest server ei usalda saadetud andmeid ---

const num = (v: unknown, [a, b]: [number, number], d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d);
const nums = <T extends object>(raw: any, limits: Record<string, [number, number]>, def: T): Partial<T> =>
  Object.fromEntries(Object.entries(limits).map(([k, l]) => [k, num(raw?.[k], l, (def as any)[k])])) as Partial<T>;
const uses = <K extends string>(raw: any, keys: readonly K[], def: Record<K, RoadUse>) => Object.fromEntries(keys.map((k) => [k, num(raw?.[k], [0, 2], def[k])])) as Record<K, RoadUse>;

/** Loeb lehe brauserist või andmebaasist. Puuduv või vigane väärtus asendub vaikeväärtusega, nii et vana leht töötab ka uute väljadega. */
export function parseEnemy(key: SheetKey, raw: unknown): EnemySheet {
  const r = (raw ?? {}) as any, d = DEFAULTS[key];
  const structure = nums(r.structure, STRUCTURE_LIMITS, d.structure) as EnemyStructure;
  for (const k of ['coyCal', 'bnCal'] as const) structure[k] = structure[k] < 100 ? 81 : 120;
  // jagu peab oma masinasse mahtuma
  structure.men = Math.min(structure.men, UNITS[rideOf(key)].seats);
  const phase = <P extends Phase>(p: P) => ({ ...nums(r[p], PHASE_LIMITS[p], d[p]), roads: uses(r[p]?.roads, ROAD_KINDS, d[p].roads), land: uses(r[p]?.land, LANDS, d[p].land) }) as EnemySheet[P];
  return { structure, arms: parseArms(r.arms) ?? {}, go: parseGo(r.go) ?? {}, march: phase('march'), attack: phase('attack'), defend: phase('defend') };
}
/** Stsenaariumi või plaani koopiad poolte kaupa. */
export function parseEnemies(raw: unknown): Scenario['enemy'] {
  const out: NonNullable<Scenario['enemy']> = {};
  for (const s of ['b', 'r'] as Side[]) { const v = (raw as any)?.[s]; if (v && typeof v === 'object' && isSheetKey(v.key)) out[s] = { key: v.key, sheet: parseEnemy(v.key, v.sheet) }; }
  return Object.keys(out).length ? out : undefined;
}

// --- Masinate läbivus: kiirus väljaspool teid (% põhikiirusest, 0 = ei pääse) ---

export const defaultGo = (type: UnitType): Record<Land, number> => Object.fromEntries(LANDS.map((k, i) => [k, Math.round(UNITS[type].terrainSpeed[i] * 100)])) as Record<Land, number>;
export const goOf = (go: GoSet | undefined, type: UnitType): Record<Land, number> => ({ ...defaultGo(type), ...go?.[type] });
export function parseGo(raw: unknown): GoSet | undefined {
  const out: GoSet = {};
  for (const type of UNIT_TYPES) {
    const v = (raw as any)?.[type], def = defaultGo(type);
    if (!v || typeof v !== 'object' || type === 'boat') continue;
    const own = Object.fromEntries(LANDS.flatMap((k) => { const n = num(v[k], [0, 150], def[k]); return n === def[k] ? [] : [[k, n]]; }));
    if (Object.keys(own).length) out[type] = own;
  }
  return Object.keys(out).length ? out : undefined;
}
/** Paneb läbivuse maastiku külge: sealt loevad seda teeotsing, liikumine ja paigutamine (units.ts speedsOn). */
export function withGo(g: TerrainGrid, go: GoSet | undefined): TerrainGrid {
  if (!go) return g;
  return { ...g, go: Object.fromEntries(Object.entries(go).map(([type, own]) => {
    const base = UNITS[type as UnitType].terrainSpeed;
    return [type, base.map((v, i) => { const land = landOf(i), n = land && own?.[land]; if (n === undefined) return v;
      // raba muutub soo väärtusega samas suhtes: jalgsi jääb raba soost aeglasemaks
      return i === Terrain.bog && base[Terrain.swamp] > 0 ? (v * n) / 100 / base[Terrain.swamp] : n / 100; })];
  })) };
}

// --- Lehe kasutamine plaanis ja mängus ---

/**
 * Plaani osad, mida leht muudab: poole taktika ja lehe koopia ning relvastus ja läbivus. Relvastus kehtib plaanis üksuse liigi kaupa,
 * seega jäävad alles nende liikide väärtused, mida lehel ei muudetud.
 */
export function applyEnemy<P extends Pick<Scenario, 'doctrine' | 'enemy' | 'arms' | 'go'>>(p: P, side: Side, key: SheetKey, sheet: EnemySheet): P {
  const old = p.enemy?.[side]?.sheet, arms: ArmsSet = { ...p.arms }, go: GoSet = { ...p.go };
  // eelmise koopia muudatused lähevad ära, plaanis käsitsi muudetu jääb
  for (const type of UNIT_TYPES) {
    const a: Record<string, number> = { ...arms[type] }, g: Record<string, number> = { ...go[type] };
    for (const k of ARMS_KEYS) if (old?.arms[type]?.[k] !== undefined && a[k] === old.arms[type]![k]) delete a[k];
    for (const k of LANDS) if (old?.go[type]?.[k] !== undefined && g[k] === old.go[type]![k]) delete g[k];
    arms[type] = { ...a, ...sheet.arms[type] }; go[type] = { ...g, ...sheet.go[type] };
  }
  const out = { ...p, doctrine: { ...p.doctrine, [side]: key }, enemy: { ...p.enemy, [side]: { key, sheet: structuredClone(sheet) } } };
  delete out.arms; delete out.go;
  const a = parseArms(arms), g = parseGo(go);
  return { ...out, ...(a ? { arms: a } : {}), ...(g ? { go: g } : {}) };
}
/** Poole leht mängus; ainult siis, kui poole taktika on seesama. */
export function sheetOf(sc: Pick<Scenario, 'doctrine' | 'enemy'>, side: Side): EnemySheet | undefined {
  const e = sc.enemy?.[side];
  return e && sc.doctrine?.[side] === e.key ? e.sheet : undefined;
}

const LAND_COST = [3, 1, 0.6] as const;
const costs = new WeakMap<TerrainGrid, WeakMap<PhaseRoute, Float32Array>>();
/** Lahtrite lisakulu teeotsingule: teeliigid ja varjatus nagu taktikalehel (tactics.ts), väljaspool teid ka maastiku eelistus. */
export function phaseCost(g: TerrainGrid, p: PhaseRoute): Float32Array {
  let by = costs.get(g);
  if (!by) costs.set(g, (by = new WeakMap()));
  let out = by.get(p);
  if (!out) {
    const base = routeCost(g, p);
    by.set(p, (out = base.map((v, i) => { const c = g.data[i]; return isRoad(c) ? v : Math.max(1, v * LAND_COST[p.land[landOf(c) ?? 'open']]); })));
  }
  return out;
}

/** Lahingrivi laius üksuse suuruse järgi: leht annab kompanii laiuse, rühm on pool sellest ja pataljon kolm kompaniid kõrvuti. */
export const widthFor = (coyWidth: number, squads: number) => Math.round(squads <= 1 ? 0 : squads <= 4 ? coyWidth / 2 : squads <= 12 ? coyWidth : coyWidth * 3);

/** Kompanii rännakukolonn lehe järgi: laius (kõrvuti kolonnid 50 m vahega) ja pikkus. */
export function marchSize(s: EnemySheet): { width: number; depth: number } {
  const { plts, sqds, tanks } = s.structure, m = s.march, cars = plts * sqds + tanks;
  return { width: (m.files - 1) * 50, depth: Math.round(((cars - 1) * m.spacing + (plts - 1) * (m.pltGap - m.spacing)) / m.files) };
}
/** Lehe enda efektiivne ja häiriv laskekaugus (vaikeväärtus, kui muudetud ei ole). */
export const sheetArms = (s: Pick<EnemySheet, 'arms'>, type: UnitType) => ({ ...defaultArms(type), ...s.arms[type] });
/** Maastikuklass lehe välja järgi. */
export const landClass = (k: Land) => Terrain[k];

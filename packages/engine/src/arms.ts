/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Relvastuse seaded mängus: laskekaugus, puude mõju ja laskemoona täiendamine üksuse liigi kaupa.
 * Vaikeväärtused on siin ja failis units.ts, plaanis hoitakse ainult muudetud väärtusi (Scenario.arms).
 */
import type { Arms, ArmsSet, UnitType } from './types.js';
import { COVER, Terrain } from './terrain.js';
import { UNITS, UNIT_TYPES, type UnitSpec } from './units.js';

/** DOS (päevavaru): mitu täis laskemoonavaru on üksusel lisaks sellele, mis on kohe kaasas. */
const DEFAULT_DOS = 3;
/** Mitu minutit kestab tühja laskemoonavaru täitmine: raskema relva moona laaditakse kauem. */
const REFILL: Partial<Record<UnitType, number>> = { mor81: 10, mor: 15, nona: 15, spg: 25, mlrs: 40 };
/** Kui suur osa mõjust (%) jääb alles, kui sihtmärk on metsas: puuvõrad ja tüved vähendavad mõju. */
const TREES: Partial<Record<UnitType, number>> = { mor81: 35, mor: 45, nona: 45, mtlb: 40 };

const LIMITS: Record<keyof Arms, [number, number]> = { range: [50, 40_000], minRange: [0, 10_000], trees: [0, 100], refill: [1, 600], dos: [0, 50] };
export const ARMS_KEYS = Object.keys(LIMITS) as (keyof Arms)[];

export const defaultArms = (type: UnitType): Arms => ({
  range: UNITS[type].range, minRange: UNITS[type].minRange, trees: TREES[type] ?? Math.round(COVER[Terrain.forest] * 100), refill: REFILL[type] ?? 7, dos: DEFAULT_DOS,
});

type WithArms = { arms?: ArmsSet };
export const armsOf = (sc: WithArms, type: UnitType): Arms => ({ ...defaultArms(type), ...sc.arms?.[type] });

const cache = new WeakMap<ArmsSet, Partial<Record<UnitType, UnitSpec>>>();
/** Üksuse omadused koos plaanis muudetud laskekaugusega. */
export function specOf(sc: WithArms, type: UnitType): UnitSpec {
  const own = sc.arms?.[type];
  if (!own) return UNITS[type];
  let c = cache.get(sc.arms!);
  if (!c) cache.set(sc.arms!, (c = {}));
  return (c[type] ??= { ...UNITS[type], range: own.range ?? UNITS[type].range, minRange: own.minRange ?? UNITS[type].minRange });
}

/** Loeb seaded failist või brauserist: tundmatu liik ja vaikeväärtusega võrdne arv jäetakse välja. */
export function parseArms(raw: unknown): ArmsSet | undefined {
  const out: ArmsSet = {};
  for (const type of UNIT_TYPES) {
    const v = (raw as any)?.[type], def = defaultArms(type), a: Partial<Arms> = {};
    if (!v || typeof v !== 'object') continue;
    for (const k of ARMS_KEYS) {
      if (typeof v[k] !== 'number' || !Number.isFinite(v[k])) continue;
      const n = Math.round(Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], v[k])));
      if (n !== def[k]) a[k] = n;
    }
    // vähim kaugus ei saa olla suurem kui suurim
    if ((a.minRange ?? def.minRange) >= (a.range ?? def.range)) a.minRange = 0;
    if (Object.keys(a).length) out[type] = a;
  }
  return Object.keys(out).length ? out : undefined;
}

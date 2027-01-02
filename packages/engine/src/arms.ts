/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Relvastuse seaded mängus: laskekaugus, efektiivne ja häiriv mõju, mõju metsas ja kaevunule ning laskemoona päevanorm üksuse liigi kaupa.
 * Vaikeväärtused on siin ja failis units.ts, plaanis hoitakse ainult muudetud väärtusi (Scenario.arms).
 */
import type { Arms, ArmsSet, Shell, UnitType } from './types.js';
import { COVER, Terrain } from './terrain.js';
import { UNITS, UNIT_TYPES, type UnitSpec } from './units.js';

/** DOS (päevavaru): mitu täis laskemoonavaru on üksusel lisaks sellele, mis on kohe kaasas. */
const DEFAULT_DOS = 3;
/** Mitu minutit kestab tühja laskemoonavaru täitmine: raskema relva moona laaditakse kauem. */
const REFILL: Partial<Record<UnitType, number>> = { mor81: 10, mor: 15, nona: 15, spg: 25, mlrs: 40 };
/** Kui suur osa mõjust (%) jääb alles, kui sihtmärk on metsas: puuvõrad ja tüved vähendavad mõju. */
const TREES: Partial<Record<UnitType, number>> = { mor81: 35, mor: 45, nona: 45, mtlb: 40 };

/** Kui suur osa mõjust (%) jõuab kaevikusse: otsetuli, maapinnal lõhkev ja õhus lõhkev moon. Kaevumata sihtmärk on alati 100. */
const DUG = { direct: 35, ground: 25, air: 50 };

const LIMITS: Record<keyof Arms, [number, number]> = {
  range: [50, 40_000], far: [50, 40_000], minRange: [0, 10_000], lob: [0, 10_000], effect: [0, 500], harass: [0, 500], area: [1, 500],
  trees: [0, 100], dug: [0, 100], air: [0, 100], norm: [1, 5000], dos: [0, 50], refill: [1, 600],
};
export const ARMS_KEYS = Object.keys(LIMITS) as (keyof Arms)[];
/** Väljad, mis sellel üksuse liigil midagi muudavad: otsetulel ei ole mõjuala ega õhus lõhkemist, kaartult laseb ainult AGM. */
export const armsKeys = (type: UnitType) => ARMS_KEYS.filter((k) => (k === 'lob' ? !!UNITS[type].lob : k === 'far' ? !UNITS[type].indirect : k === 'area' ? !!UNITS[type].gun : k === 'air' ? UNITS[type].indirect : true));

/** Üks täis laskemoonavaru (100%): kaudtulel laskude arv, otsetulel minutid. */
export function loadOf(type: UnitType): number {
  const s = UNITS[type];
  return Math.max(1, Math.round(s.ammoTime / (s.indirect ? s.gun!.interval : 60)));
}

export const defaultArms = (type: UnitType): Arms => ({
  range: UNITS[type].range, minRange: UNITS[type].minRange, lob: UNITS[type].lob ?? 0, effect: 100, harass: 100, area: UNITS[type].gun?.blast ?? 1,
  trees: TREES[type] ?? Math.round(COVER[Terrain.forest] * 100), dug: UNITS[type].indirect ? DUG.ground : DUG.direct, air: DUG.air,
  far: Math.max(UNITS[type].range, UNITS[type].far ?? 0), norm: loadOf(type), dos: DEFAULT_DOS, refill: REFILL[type] ?? 7,
});

type WithArms = { arms?: ArmsSet };
/** Häiriv kaugus ei ole kunagi efektiivsest väiksem. */
export const armsOf = (sc: WithArms, type: UnitType): Arms => { const a = { ...defaultArms(type), ...sc.arms?.[type] }; return { ...a, far: Math.max(a.far, a.range) }; };

const cache = new WeakMap<ArmsSet, Partial<Record<UnitType, UnitSpec>>>();
/** Kaugused, kuhu üksus tuleülesande korras lasta saab; null, kui ta kaartult ei lase. */
export function fireRange(sc: WithArms, type: UnitType): [number, number] | null {
  const s = specOf(sc, type);
  return s.indirect ? [s.minRange, s.range] : s.lob && s.gun ? [s.gun.safe, s.lob] : null;
}
/** Õhus lõhkevat ja suitsumoona laseb ainult päris kaudtulerelv. */
export const canShell = (type: UnitType, shell: Shell) => shell === 'he' || UNITS[type].indirect;

/** Üksuse omadused koos plaanis muudetud laskekaugusega. */
export function specOf(sc: WithArms, type: UnitType): UnitSpec {
  const own = sc.arms?.[type];
  if (!own) return UNITS[type];
  let c = cache.get(sc.arms!);
  if (!c) cache.set(sc.arms!, (c = {}));
  return (c[type] ??= { ...UNITS[type], range: own.range ?? UNITS[type].range, far: armsOf(sc, type).far, minRange: own.minRange ?? UNITS[type].minRange, lob: own.lob ?? UNITS[type].lob });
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

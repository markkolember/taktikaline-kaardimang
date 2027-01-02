/**
 * Maastiku läbitavus sõnades: milline liik lahtris on (tee, vesi, mets, soo) ja kas üksus sealt läbi saab.
 * Loeb sedasama kiiruse kordajat (speedsOn), mille järgi üksused mängus liiguvad ja teed otsivad, nii et kaart ja mäng ei saa lahku minna.
 */
import type { TerrainGrid, UnitType } from './types.js';
import { Terrain } from './terrain.js';
import { UNITS, speedsOn } from './units.js';

/** Maastiku liigid, mida saab kaardil eraldi näidata, ja nende klassid (terrain.ts). */
export const GROUNDS = {
  road: [Terrain.road, Terrain.smallRoad, Terrain.gravel, Terrain.track],
  water: [Terrain.water],
  forest: [Terrain.forest],
  wet: [Terrain.swamp, Terrain.bog],
  other: [Terrain.open, Terrain.town],
} as const satisfies Record<string, readonly number[]>;
export type Ground = keyof typeof GROUNDS;
export const GROUND_KEYS = Object.keys(GROUNDS) as Ground[];
const BY_CLASS = new Map<number, Ground>(GROUND_KEYS.flatMap((k) => GROUNDS[k].map((c): [number, Ground] => [c, k])));
export const groundOf = (cls: number): Ground => BY_CLASS.get(cls) ?? 'other';

/** ok = läbitav, slow = aeglane, no = läbimatu. */
export type Passage = 'ok' | 'slow' | 'no';
/** Alla selle osa põhikiirusest on maastik „aeglane“. */
export const SLOW_BELOW = 0.6;

/** Kas ja kui kiiresti (km/h, kuiv ja tasane maa, tavaline tempo) üksus sellel maastikul liigub. */
export function passageOn(g: Pick<TerrainGrid, 'go'>, type: UnitType, cls: number): { level: Passage; kmh: number } {
  const k = speedsOn(g, type)[cls] ?? 0;
  return { level: k <= 0 ? 'no' : k < SLOW_BELOW ? 'slow' : 'ok', kmh: Math.max(0, k) * UNITS[type].speed * 3.6 };
}

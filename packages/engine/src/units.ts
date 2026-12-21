import type { UnitType } from './types.js';

export interface UnitSpec {
  name: string;
  /** Põhikiirus m/s lagedal maal (paadil vees). */
  speed: number;
  /**
   * Kiiruse kordaja iga maastikuklassi kohta: lage, mets, soo, vesi, asula, tee. 0 = ei pääse.
   * Sõidukid metsa ega sohu ei pääse, ainult teed mööda sealt läbi.
   */
  terrainSpeed: [number, number, number, number, number, number];
  /** Vaatlusulatus meetrites. */
  vision: number;
  /** Tuleulatus meetrites. */
  range: number;
  /** Väikseim tulekaugus (miinipildujal). */
  minRange: number;
  /** Kahju sekundis täie tugevuse korral. */
  firepower: number;
  /** Soomustatud sihtmärk saab jalaväe tulest vähem kahju. */
  armored: boolean;
  /** Milsymbol SIDC (MIL-STD-2525C, 15 märki): 2. märk on pool (F/H), 5.-10. funktsioon, 12. üksuse suurus. */
  sidc: string;
  /** Vaikimisi isikkoosseis. */
  strength: number;
  /** Kas üksus laseb kaudtuld (ei vaja otsenähtavust, aga vajab, et keegi omadest märki näeks). */
  indirect: boolean;
  /** Mitu sekundit järjest tulistamiseks laskemoona jätkub. */
  ammoTime: number;
  /** Kas üksust saab kaardil jagada üksikvõitlejateks (sõidukid ja paadid mitte). */
  dismounted: boolean;
}

export const UNITS: Record<UnitType, UnitSpec> = {
  inf: {
    name: 'Jalaväejagu', speed: 1.4, terrainSpeed: [1, 0.7, 0.45, 0, 0.85, 1.1],
    vision: 700, range: 450, minRange: 0, firepower: 0.35, armored: false, sidc: 'SFGPUCI----B---', strength: 8, dismounted: true, indirect: false, ammoTime: 900,
  },
  mech: {
    name: 'Soomukijagu', speed: 7, terrainSpeed: [0.8, 0, 0, 0, 0.6, 1.7],
    vision: 900, range: 1400, minRange: 0, firepower: 0.6, armored: true, sidc: 'SFGPUCIZ---B---', strength: 8, dismounted: false, indirect: false, ammoTime: 1200,
  },
  rec: {
    name: 'Luurejagu', speed: 2, terrainSpeed: [1, 0.8, 0.5, 0, 0.9, 1.2],
    vision: 1600, range: 300, minRange: 0, firepower: 0.1, armored: false, sidc: 'SFGPUCR----B---', strength: 6, dismounted: true, indirect: false, ammoTime: 600,
  },
  mor: {
    name: 'Miinipildujarühm', speed: 1.2, terrainSpeed: [1, 0.6, 0.4, 0, 0.8, 1.1],
    vision: 500, range: 3000, minRange: 400, firepower: 0.3, armored: false, sidc: 'SFGPUCFM---C---', strength: 6, dismounted: true, indirect: true, ammoTime: 180,
  },
  boat: {
    name: 'Kaatris', speed: 9, terrainSpeed: [0, 0, 0, 1, 0, 0],
    vision: 2500, range: 1500, minRange: 0, firepower: 0.5, armored: true, sidc: 'SFSPCLCC---A---', strength: 4, dismounted: false, indirect: false, ammoTime: 1200,
  },
};

export const UNIT_TYPES = Object.keys(UNITS) as UnitType[];

export function canEnter(type: UnitType, terrain: number): boolean {
  return terrain >= 0 && (UNITS[type].terrainSpeed[terrain] ?? 0) > 0;
}

/** SIDC antud poole jaoks: F = oma (sinine), H = vastane (punane). */
export function sidcFor(type: UnitType, side: 'b' | 'r'): string {
  const s = UNITS[type].sidc;
  return s[0] + (side === 'b' ? 'F' : 'H') + s.slice(2);
}

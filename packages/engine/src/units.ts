import type { TerrainGrid, UnitType } from './types.js';

/** Kaudtulerelv: laskude vahe (s), laskude arv ühe ülesandega, plahvatuse raadius ja kahju, hajuvus, lennuaeg ja omade ohutu kaugus (m). */
export interface GunSpec { interval: number; rounds: number; blast: number; dmg: number; spread: number; flight: number; safe: number }

export interface UnitSpec {
  name: string;
  /** Põhikiirus m/s lagedal maal (paadil vees). */
  speed: number;
  /**
   * Kiiruse kordaja iga maastikuklassi kohta: lage, mets, soo, vesi, asula, suur tee, väike tee, kruusatee, metsarada, raba (BOG_KMH). 0 = ei pääse.
   * Sõidukid metsa ega sohu ei pääse, ainult teed mööda sealt läbi.
   */
  terrainSpeed: readonly number[];
  /** Vaatlusulatus meetrites. */
  vision: number;
  /** Tuleulatus (otsetulel efektiivne laskekaugus) meetrites. */
  range: number;
  /** Häiriv laskekaugus (m), kui see on efektiivsest suurem: seal surub tuli maha, aga kaotusi peaaegu ei tekita. */
  far?: number;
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
  /** Mille jaoks arvuti üksust kasutab. */
  role: 'inf' | 'afv' | 'rec' | 'fires' | 'truck' | 'boat';
  /** Otsetule mõju soomustatud sihtmärgile (1 = sama mis jalaväele). */
  anti: number;
  /** Kui palju otsetule kahjust läbi pääseb, kui sihtmärk ise on see üksus (väiksem = tugevam soomus). */
  tough: number;
  /** Mitu meest peale mahub. */
  seats: number;
  /** Kui kaugele laseb kaartult ja ebatäpselt relv, mis laseb muidu otse (m). */
  lob?: number;
  /** Kaudtule omadused. */
  gun?: GunSpec;
  /** Kas üksust saab kaardil jagada üksikvõitlejateks (sõidukid ja paadid mitte). */
  dismounted: boolean;
}

const SPECS: Record<UnitType, UnitSpec> = {
  inf: {
    name: 'Jalaväejagu', speed: 1.4, terrainSpeed: [1, 0.7, 0.45, 0, 0.85, 1.1],
    vision: 700, range: 450, minRange: 0, firepower: 0.35, armored: false, sidc: 'SFGPUCI----B---', strength: 8, dismounted: true, indirect: false, ammoTime: 900,
    role: 'inf', anti: 0.35, tough: 1, seats: 0,
  },
  mech: {
    name: 'Soomukijagu', speed: 7, terrainSpeed: [0.8, 0, 0, 0, 0.6, 1.7],
    vision: 900, range: 1400, minRange: 0, firepower: 0.6, armored: true, sidc: 'SFGPUCIZ---B---', strength: 8, dismounted: false, indirect: false, ammoTime: 1200,
    role: 'afv', anti: 1, tough: 1, seats: 0,
  },
  rec: {
    name: 'Luurejagu', speed: 2, terrainSpeed: [1, 0.8, 0.5, 0, 0.9, 1.2],
    vision: 1600, range: 300, minRange: 0, firepower: 0.1, armored: false, sidc: 'SFGPUCR----B---', strength: 6, dismounted: true, indirect: false, ammoTime: 600,
    role: 'rec', anti: 0.35, tough: 1, seats: 0,
  },
  mor: {
    name: 'Miinipildujarühm', speed: 1.2, terrainSpeed: [1, 0.6, 0.4, 0, 0.8, 1.1],
    vision: 500, range: 6000, minRange: 400, firepower: 0.3, armored: false, sidc: 'SFGPUCFM---C---', strength: 6, dismounted: true, indirect: true, ammoTime: 180,
    role: 'fires', anti: 1, tough: 1, seats: 0, gun: { interval: 6, rounds: 6, blast: 70, dmg: 9, spread: 35, flight: 20, safe: 150 },
  },
  boat: {
    name: 'Kaatris', speed: 9, terrainSpeed: [0, 0, 0, 1, 0, 0],
    vision: 2500, range: 1500, minRange: 0, firepower: 0.5, armored: true, sidc: 'SFSPCLCC---A---', strength: 4, dismounted: false, indirect: false, ammoTime: 1200,
    role: 'boat', anti: 1, tough: 1, seats: 0,
  },

  // --- Soomustehnika ja veokid. Arvud on mängu tasakaalu jaoks valitud, mitte tehnilised andmed (vt docs/vastane.md). ---
  // MT-LB pääseb soost läbi; MT-LB, BMD-2, BRDM-2 ja 2S9 ujuvad (aeglaselt)
  pasi: {
    name: 'Pasi', speed: 8, terrainSpeed: [0.7, 0, 0, 0, 0.6, 1.9],
    vision: 900, range: 1200, minRange: 0, firepower: 0.45, armored: true, sidc: 'SFGPEVAA-------', strength: 2, dismounted: false, indirect: false, ammoTime: 900,
    role: 'afv', anti: 0.5, tough: 0.9, seats: 12,
  },
  cv90: {
    name: 'CV90', speed: 9, terrainSpeed: [0.9, 0, 0, 0, 0.6, 1.6],
    vision: 1400, range: 2000, minRange: 0, firepower: 0.8, armored: true, sidc: 'SFGPEVAI-------', strength: 3, dismounted: false, indirect: false, ammoTime: 700,
    role: 'afv', anti: 1.5, tough: 0.6, seats: 8,
  },
  sisu: {
    name: 'Sisu veok', speed: 8, terrainSpeed: [0.35, 0, 0, 0, 0.6, 2],
    vision: 500, range: 200, minRange: 0, firepower: 0.05, armored: false, sidc: 'SFGPEVUT-------', strength: 2, dismounted: false, indirect: false, ammoTime: 600,
    role: 'truck', anti: 0.1, tough: 1, seats: 16,
  },
  // MAN: teedel kiire, pehmel maal väga aeglane; metsarada on vihmaga peaaegu läbimatu (weather.ts trackMove)
  man: {
    name: 'MAN veoauto', speed: 8, terrainSpeed: [0.15, 0, 0, 0, 0.6, 2],
    vision: 500, range: 200, minRange: 0, firepower: 0.05, armored: false, sidc: 'SFGPEVUT-------', strength: 1, dismounted: false, indirect: false, ammoTime: 600,
    role: 'truck', anti: 0.1, tough: 1, seats: 12,
  },
  mtlb: {
    name: 'MT-LB', speed: 8, terrainSpeed: [0.8, 0, 0.3, 0.17, 0.6, 1.6],
    vision: 800, range: 1800, far: 2000, minRange: 0, firepower: 0.3, armored: true, sidc: 'SFGPEVAA-------', strength: 2, dismounted: false, indirect: false, ammoTime: 900,
    role: 'afv', anti: 0.15, tough: 1, seats: 11,
  },
  bmd2: {
    name: 'BMD-2', speed: 10, terrainSpeed: [0.95, 0, 0, 0.25, 0.6, 1.7],
    vision: 1200, range: 1900, minRange: 0, firepower: 0.7, armored: true, sidc: 'SFGPEVAI-------', strength: 2, dismounted: false, indirect: false, ammoTime: 600,
    role: 'afv', anti: 1.2, tough: 0.95, seats: 6,
  },
  brdm: {
    name: 'BRDM-2', speed: 9, terrainSpeed: [0.7, 0, 0, 0.25, 0.6, 2],
    vision: 1600, range: 1200, minRange: 0, firepower: 0.35, armored: true, sidc: 'SFGPUCRVA------', strength: 4, dismounted: false, indirect: false, ammoTime: 600,
    role: 'rec', anti: 0.7, tough: 1, seats: 0,
  },

  tank: {
    name: 'Tank', speed: 9, terrainSpeed: [0.85, 0, 0, 0, 0.55, 1.5],
    vision: 1300, range: 2200, minRange: 0, firepower: 0.9, armored: true, sidc: 'SFGPUCA--------', strength: 3, dismounted: false, indirect: false, ammoTime: 700,
    role: 'afv', anti: 2, tough: 0.35, seats: 0,
  },
  // pioneerid läbivad miinivälja ja tõkkeid (works.ts)
  eng: {
    name: 'Pioneerijagu', speed: 1.4, terrainSpeed: [1, 0.7, 0.45, 0, 0.85, 1.1],
    vision: 600, range: 350, minRange: 0, firepower: 0.25, armored: false, sidc: 'SFGPUCE----B---', strength: 7, dismounted: true, indirect: false, ammoTime: 700,
    role: 'inf', anti: 0.35, tough: 1, seats: 0,
  },
  mor81: {
    name: '81/82 mm miinipildujad', speed: 1.3, terrainSpeed: [1, 0.65, 0.4, 0, 0.8, 1.1],
    vision: 500, range: 5000, minRange: 150, firepower: 0.25, armored: false, sidc: 'SFGPUCFML--B---', strength: 6, dismounted: true, indirect: true, ammoTime: 200,
    role: 'fires', anti: 1, tough: 1, seats: 0, gun: { interval: 4, rounds: 8, blast: 45, dmg: 6, spread: 30, flight: 18, safe: 120 },
  },

  // automaatgranaadiheitja: otse kuni 700 m, kaartult ja ebatäpselt kuni 1700 m
  ags: {
    name: 'Automaatgranaadiheitja', speed: 1.2, terrainSpeed: [1, 0.65, 0.4, 0, 0.8, 1.1],
    vision: 700, range: 700, minRange: 0, firepower: 0.45, armored: false, sidc: 'SFGPEWZM-------', strength: 3, dismounted: true, indirect: false, ammoTime: 300,
    role: 'inf', anti: 0.2, tough: 1, seats: 0, lob: 1700, gun: { interval: 2, rounds: 12, blast: 15, dmg: 2, spread: 55, flight: 12, safe: 100 },
  },

  // --- Iseliikuv kaudtuli ---
  nona: {
    name: '2S9 Nona', speed: 8, terrainSpeed: [0.9, 0, 0, 0.25, 0.6, 1.6],
    vision: 600, range: 6000, minRange: 500, firepower: 0.35, armored: true, sidc: 'SFGPUCFMS------', strength: 4, dismounted: false, indirect: true, ammoTime: 320,
    role: 'fires', anti: 1, tough: 1, seats: 0, gun: { interval: 8, rounds: 6, blast: 75, dmg: 10, spread: 40, flight: 25, safe: 200 },
  },
  spg: {
    name: 'Iseliikuv haubits', speed: 7, terrainSpeed: [0.7, 0, 0, 0, 0.5, 1.5],
    vision: 500, range: 8000, minRange: 2000, firepower: 0.5, armored: true, sidc: 'SFGPUCFHE------', strength: 5, dismounted: false, indirect: true, ammoTime: 300,
    role: 'fires', anti: 1, tough: 1, seats: 0, gun: { interval: 10, rounds: 6, blast: 100, dmg: 16, spread: 50, flight: 30, safe: 300 },
  },
  mlrs: {
    name: 'Reaktiivsuurtükk', speed: 8, terrainSpeed: [0.35, 0, 0, 0, 0.5, 2],
    vision: 500, range: 15000, minRange: 4000, firepower: 0.5, armored: false, sidc: 'SFGPUCFRMS-----', strength: 3, dismounted: false, indirect: true, ammoTime: 20,
    role: 'fires', anti: 1, tough: 1, seats: 0, gun: { interval: 1, rounds: 20, blast: 80, dmg: 10, spread: 130, flight: 30, safe: 400 },
  },
};

/** Väiksemate teede kiirus suure tee suhtes: väike asfalt, kruus ja metsarada. Jalavägi käib igal teel sama kiiresti. */
const LESSER_ROADS = [0.9, 0.75, 0.5];
/** Jalgsi liikumine rabas: Markko järgi 500–1000 m tunnis, mängus keskmine. Masinal kehtib rabas sama mis soos. */
const BOG_KMH = 0.75;
export const UNITS = Object.fromEntries(Object.entries(SPECS).map(([k, s]) =>
  [k, { ...s, terrainSpeed: [...s.terrainSpeed, ...LESSER_ROADS.map((f) => s.terrainSpeed[5] * (s.dismounted ? 1 : f)), s.dismounted ? BOG_KMH / 3.6 / s.speed : s.terrainSpeed[2]] }])) as unknown as Record<UnitType, UnitSpec>;

/** Kiiruse kordajad antud maastikul: plaanis muudetud läbivus (enemy.ts withGo), muidu üksuse enda omad. */
export const speedsOn = (g: Pick<TerrainGrid, 'go'>, type: UnitType): readonly number[] => g.go?.[type] ?? UNITS[type].terrainSpeed;

/** Liivakotte saab panna soomustamata veoautole, mis mehi veab. */
export const canBag = (type: UnitType) => UNITS[type].role === 'truck' && UNITS[type].seats > 0;

export const UNIT_TYPES = Object.keys(UNITS) as UnitType[];

export function canEnter(type: UnitType, terrain: number, g: Pick<TerrainGrid, 'go'> = {}): boolean {
  return terrain >= 0 && (speedsOn(g, type)[terrain] ?? 0) > 0;
}

/** SIDC antud poole jaoks: F = oma (sinine), H = vastane (punane). */
export function sidcFor(type: UnitType, side: 'b' | 'r'): string {
  const s = UNITS[type].sidc;
  return s[0] + (side === 'b' ? 'F' : 'H') + s.slice(2);
}

/** Pool: sinine (b) või punane (r). */
export type Side = 'b' | 'r';
export const otherSide = (s: Side): Side => (s === 'b' ? 'r' : 'b');

export type UnitType = 'inf' | 'mech' | 'rec' | 'mor' | 'boat';

/** Tulereeglid. */
export type Roe = 'free' | 'return' | 'hold';

/** Punkt mänguala kohalikus koordinaadistikus meetrites: x itta, y lõunasse, alguspunkt ala loodenurgas. */
export type Pt = [number, number];

export interface UnitPlan {
  id: string;
  side: Side;
  type: UnitType;
  name: string;
  x: number;
  y: number;
  /** Planeeritud marsruut: punktid, mida üksus mängu alguses järjest läbib. */
  route: Pt[];
  roe?: Roe;
  /** Isikkoosseis (mehi). Kaardil jagatakse üksus suumi järgi võitlejateks, paarideks jne. */
  strength?: number;
  /** Struktuurisõlm (vt org.ts), mille alla üksus kuulub. Määrab, kes võib üksust käsutada. */
  org?: string;
}

export interface Objective {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Punkte minutis, kui eesmärk on ühe poole käes. */
  value: number;
}

/** Maastikuruudustik. Rakud loetakse rida-realt loodenurgast. */
export interface TerrainGrid {
  w: number;
  h: number;
  /** Ühe raku külje pikkus meetrites. */
  cell: number;
  /** Maastikuklass iga raku kohta (vt Terrain). */
  data: Uint8Array;
}

/** Mänguala geograafiline piir: [lääs, lõuna, ida, põhi] kraadides. */
export type BBox = [number, number, number, number];

export interface Scenario {
  id: string;
  name: string;
  bbox: BBox;
  /** Ala laius ja kõrgus meetrites. */
  width: number;
  height: number;
  terrain: TerrainGrid;
  units: UnitPlan[];
  objectives: Objective[];
  durationMin: number;
  seed: number;
}

export interface Unit extends UnitPlan {
  hp: number;
  roe: Roe;
  /** Teekond, mida üksus praegu järgib (teeotsingu järel). */
  path: Pt[];
  /** Kas üksus tulistas viimasel sammul (paljastab ta). */
  firing: boolean;
  /** Kes viimati tema pihta tulistas (enesekaitse jaoks). */
  attackedBy: string[];
  home: Pt;
  /** Allesjäänud suitsugranaadid. */
  smoke: number;
}

export interface GameEvent {
  t: number;
  text: string;
  /** Kui määratud, näeb sündmust ainult see pool (näiteks luure ettekanne). */
  to?: Side;
}

export interface Smoke {
  x: number;
  y: number;
  r: number;
  until: number;
}

export interface Shot {
  from: string;
  to: string;
}

export interface GameState {
  scenario: Scenario;
  t: number;
  units: Unit[];
  control: Record<string, Side | null>;
  score: Record<Side, number>;
  kills: Record<Side, number>;
  shots: Shot[];
  events: GameEvent[];
  over: null | { winner: Side | null; reason: string };
  rng: number;
  /** Pool(ed), mida juhib mängusisene arvutivastane. */
  ai: Side[];
  aiTimer: number;
  smokes: Smoke[];
  /** Vastase üksused, mida kumbki pool juba nägi (kontaktiettekannete jaoks). */
  spotted: Record<Side, string[]>;
}

export type Order =
  | { kind: 'move'; unitId: string; to: Pt; append?: boolean }
  | { kind: 'stop'; unitId: string }
  | { kind: 'roe'; unitId: string; roe: Roe }
  | { kind: 'smoke'; unitId: string };

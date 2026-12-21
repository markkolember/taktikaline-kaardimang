import type { GameState, Scenario, Side, UnitType } from './types.js';
import { decodeTerrain, encodeTerrain } from './terrain.js';
import { UNITS } from './units.js';

/** Stsenaarium failina (JSON), maastik kokku pakitud. */
export type ScenarioFile = Omit<Scenario, 'terrain'> & {
  version: 1;
  terrain: { w: number; h: number; cell: number; rle: string };
};

export function serializeScenario(s: Scenario): ScenarioFile {
  return { ...s, version: 1, terrain: encodeTerrain(s.terrain) };
}

const SIDES: Side[] = ['b', 'r'];
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/**
 * Loeb stsenaariumi faili ja kontrollib selle üle. Kasutatakse nii brauseris kui ka serveris,
 * sest server ei tohi usaldada mängija saadetud andmeid.
 */
export function parseScenario(raw: unknown): Scenario {
  const f = raw as ScenarioFile;
  if (!f || typeof f !== 'object' || f.version !== 1) throw new Error('Tundmatu stsenaariumi fail');
  if (!Array.isArray(f.bbox) || f.bbox.length !== 4 || !f.bbox.every(isNum)) throw new Error('Vigane mänguala');
  if (!isNum(f.width) || !isNum(f.height) || f.width > 50_000 || f.height > 50_000) throw new Error('Vigane ala suurus');
  const t = f.terrain;
  if (!t || !isNum(t.w) || !isNum(t.h) || !isNum(t.cell) || t.w * t.h > 1_000_000 || typeof t.rle !== 'string') throw new Error('Vigane maastik');
  if (!Array.isArray(f.units) || f.units.length > 200) throw new Error('Vigased üksused');
  if (!Array.isArray(f.objectives) || f.objectives.length > 50) throw new Error('Vigased eesmärgid');
  const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);
  const pt = (p: unknown): [number, number] => {
    if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) throw new Error('Vigane punkt');
    return [p[0], p[1]];
  };
  return {
    id: str(f.id, 64),
    name: str(f.name, 100),
    bbox: [f.bbox[0], f.bbox[1], f.bbox[2], f.bbox[3]],
    width: f.width,
    height: f.height,
    terrain: decodeTerrain(t),
    durationMin: isNum(f.durationMin) ? Math.max(1, Math.min(240, f.durationMin)) : 30,
    seed: isNum(f.seed) ? f.seed >>> 0 : 1,
    units: f.units.map((u) => {
      if (!SIDES.includes(u.side) || !(u.type in UNITS) || !isNum(u.x) || !isNum(u.y)) throw new Error('Vigane üksus');
      return {
        id: str(u.id, 64), side: u.side as Side, type: u.type as UnitType, name: str(u.name, 60),
        x: u.x, y: u.y, route: (Array.isArray(u.route) ? u.route : []).slice(0, 50).map(pt),
        roe: u.roe === 'hold' || u.roe === 'return' ? u.roe : 'free',
        strength: isNum(u.strength) ? Math.max(1, Math.min(200, Math.round(u.strength!))) : UNITS[u.type as UnitType].strength,
        ...(typeof u.org === 'string' && u.org ? { org: str(u.org, 64) } : {}),
      };
    }),
    objectives: f.objectives.map((o) => {
      if (!isNum(o.x) || !isNum(o.y)) throw new Error('Vigane eesmärk');
      return { id: str(o.id, 64), name: str(o.name, 60), x: o.x, y: o.y, value: isNum(o.value) ? Math.max(0, Math.min(100, o.value)) : 10 };
    }),
  };
}

/** Pooleli mängu seis failina (serveri taaskäivituse üle elamiseks). */
export type GameFile = Omit<GameState, 'scenario'> & { version: 1; scenario: ScenarioFile };

export function serializeGame(g: GameState): GameFile {
  return { ...g, version: 1, scenario: serializeScenario(g.scenario) };
}

/** Loeb serveri enda salvestatud mänguseisu. Stsenaarium kontrollitakse üle, ülejäänu on serveri enda andmed. */
export function parseGame(raw: unknown): GameState {
  const f = raw as GameFile;
  if (!f || f.version !== 1 || !Array.isArray(f.units)) throw new Error('Vigane mänguseis');
  const scenario = parseScenario(f.scenario);
  const { version: _v, ...rest } = f;
  return {
    ...rest,
    scenario,
    smokes: Array.isArray(f.smokes) ? f.smokes : [],
    spotted: f.spotted ?? { b: [], r: [] },
    shots: [],
  };
}

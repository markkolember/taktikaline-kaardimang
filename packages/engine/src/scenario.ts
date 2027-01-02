import { parseRing, withRing } from './area.js';
import { parseSched } from './types.js';
import { parseGuns } from './guns.js';
import type { GameState, Graphic, Scenario, Side, TerrainFile, Unit, UnitLook, UnitPlan, UnitType } from './types.js';
import { AI_MODES, DOCTRINES, MODES } from './types.js';
import { decodeTerrain, encodeTerrain } from './terrain.js';
import { UNITS, canBag } from './units.js';
import { parseOdds } from './odds.js';
import { parseArms } from './arms.js';
import { DEFAULT_MONTH, parseDate, DEFAULT_START_MIN } from './light.js';
import { UNIT_DEFAULTS } from './sim.js';
import { parseMission } from './mission.js';
import { VISIONS } from './types.js';
import { WEATHER_MODES, parseWeather, startWeather } from './weather.js';
import { parseDigMin } from './damage.js';
import { parseDrones } from './drones.js';
import { parseTactics } from './tactics.js';
import { parseEnemies, parseGo, withGo } from './enemy.js';
import { parseBrief, parseBriefs, type SidePart } from './brief.js';

/** Stsenaarium failina (JSON), maastik kokku pakitud. */
export type ScenarioFile = Omit<Scenario, 'terrain'> & {
  version: 1;
  terrain: TerrainFile;
};

export function serializeScenario(s: Scenario): ScenarioFile {
  return { ...s, version: 1, terrain: encodeTerrain(s.terrain) };
}

function parseLook(l: UnitLook): UnitLook {
  const app6 = typeof l.app6 === 'string' && /^\d{12}$/.test(l.app6) ? l.app6 : undefined;
  return {
    key: String(l.key ?? '').slice(0, 32), echelon: /^[A-Z]$/.test(l.echelon) ? l.echelon : '-',
    designation: String(l.designation ?? '').slice(0, 30), ...(app6 ? { app6 } : {}),
  };
}

const SIDES: Side[] = ['b', 'r'];
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

// --- Üksuste ja jooniste kontroll (ühine kogu stsenaariumi ja poole plaani jaoks) ---

const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const pt = (p: unknown): [number, number] => {
  if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) throw new Error('Vigane punkt');
  return [p[0], p[1]];
};

/** Suund tuhandikes 0–6399; vigane jäetakse välja. */
export const parseMils = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? ((Math.round(v) % 6400) + 6400) % 6400 : undefined);
function parseUnit(u: UnitPlan): UnitPlan {
  if (!u || !SIDES.includes(u.side) || !(u.type in UNITS) || !isNum(u.x) || !isNum(u.y)) throw new Error('Vigane üksus');
  return {
    id: str(u.id, 64), side: u.side as Side, type: u.type as UnitType, name: str(u.name, 60),
    x: u.x, y: u.y, route: (Array.isArray(u.route) ? u.route : []).slice(0, 50).map(pt),
    roe: u.roe === 'hold' || u.roe === 'return' ? u.roe : 'free',
    strength: isNum(u.strength) ? Math.max(1, Math.min(200, Math.round(u.strength!))) : UNITS[u.type as UnitType].strength,
    ...(typeof u.el === 'string' && u.el ? { el: str(u.el, 24) } : {}),
    ...(typeof u.org === 'string' && u.org ? { org: str(u.org, 64) } : {}),
    ...(typeof u.att === 'string' && u.att ? { att: str(u.att, 64) } : {}),
    ...(u.look && typeof u.look === 'object' ? { look: parseLook(u.look) } : {}),
    ...(u.dig === 2 || u.dig === 3 ? { dig: u.dig } : {}),
    ...(parseMils(u.watch) !== undefined ? { watch: parseMils(u.watch) } : {}), ...(parseMils(u.front) !== undefined ? { front: parseMils(u.front) } : {}),
    ...(parseMission(u.task) ? { task: parseMission(u.task) } : {}),
    ...(u.dugIn === true ? { dugIn: true } : {}),
    ...(u.bags === true && canBag(u.type as UnitType) ? { bags: true as const } : {}),
    ...(parseDrones(u.drones) ? { drones: parseDrones(u.drones) } : {}),
    ...(parseGuns(u.guns, Array.isArray(u.roster) ? u.roster.length : 0) && u.roster!.length === u.strength ? { guns: parseGuns(u.guns, u.roster!.length) } : {}),
    ...(Array.isArray(u.roster) ? { roster: u.roster.slice(0, 60).map((r) => str(r, 16)) } : {}),
  };
}

/** Kummagi poole arvuti taktika; tundmatu väärtus jäetakse välja. */
export const parseDoctrine = (v: any): Scenario['doctrine'] =>
  Object.fromEntries(SIDES.filter((s) => DOCTRINES.includes(v?.[s]) && v[s] !== 'general').map((s) => [s, v[s]]));

const parseGraphics = (raw: unknown): Graphic[] => (Array.isArray(raw) ? raw : []).slice(0, 300).map((w) => ({
  id: str(w?.id, 64), gtype: str(w?.gtype, 24), color: w?.color === 'b' || w?.color === 'r' ? w.color : 'k', label: str(w?.label, 60),
  ...(w?.up === true ? { up: true as const } : {}), ...(w?.by ? { by: str(w.by, 40) } : {}), ...(w?.resp ? { resp: str(w.resp, 60) } : {}), ...(w?.outer ? { outer: str(w.outer, 60) } : {}), ...(parseSched(w?.sched) ? { sched: parseSched(w?.sched) } : {}), ...(w?.when ? { when: str(w.when, 20) } : {}),
  ...((w?.est === 'b' && w?.color === 'r') || (w?.est === 'r' && w?.color === 'b') ? { est: w.est as Side } : {}),
  pts: (Array.isArray(w?.pts) ? w.pts : []).slice(0, 500).map(pt),
}));

/** Poole plaani osa brauserist (vt brief.ts mergeSide). */
export function parseSidePart(raw: unknown): SidePart {
  const p = raw as SidePart;
  if (!p || !Array.isArray(p.units) || p.units.length > 200) throw new Error('Vigane plaani osa');
  return { units: p.units.map(parseUnit), graphics: parseGraphics(p.graphics), brief: parseBrief(p.brief),
    ...(Array.isArray(p.reserve) ? { reserve: p.reserve.slice(0, 200).map((id) => str(id, 64)) } : {}) };
}

/**
 * Loeb stsenaariumi faili ja kontrollib selle üle. Kasutatakse nii brauseris kui ka serveris,
 * sest server ei tohi usaldada mängija saadetud andmeid.
 */
export function parseScenario(raw: unknown): Scenario {
  const f = raw as ScenarioFile;
  if (!f || typeof f !== 'object' || f.version !== 1) throw new Error('Tundmatu stsenaariumi fail');
  if (!Array.isArray(f.bbox) || f.bbox.length !== 4 || !f.bbox.every(isNum)) throw new Error('Vigane mänguala');
  if (!isNum(f.width) || !isNum(f.height) || f.width > 50_000 || f.height > 50_000) throw new Error('Vigane ala suurus');
  const t = f.terrain, ring = f.ring == null ? null : parseRing(f.ring, [0, 0, f.width, f.height]);
  if (f.ring != null && !ring) throw new Error('Vigane mänguala');
  if (!t || !isNum(t.w) || !isNum(t.h) || !isNum(t.cell) || t.w * t.h > 1_000_000 || typeof t.rle !== 'string') throw new Error('Vigane maastik');
  if (!Array.isArray(f.units) || f.units.length > 200) throw new Error('Vigased üksused');
  if (!Array.isArray(f.objectives) || f.objectives.length > 50) throw new Error('Vigased eesmärgid');
  const date = parseDate(f.date), go = parseGo(f.go), enemy = parseEnemies(f.enemy);
  return {
    id: str(f.id, 64),
    name: str(f.name, 100),
    bbox: [f.bbox[0], f.bbox[1], f.bbox[2], f.bbox[3]],
    width: f.width,
    height: f.height,
    ...(ring ? { ring } : {}),
    terrain: withRing(withGo(decodeTerrain(t), go), ring),
    ...(go ? { go } : {}), ...(enemy ? { enemy } : {}),
    durationMin: isNum(f.durationMin) ? Math.max(1, Math.min(1440, f.durationMin)) : 30,
    digMin: parseDigMin(f.digMin), odds: parseOdds(f.odds),
    ...(parseArms(f.arms) ? { arms: parseArms(f.arms) } : {}),
    seed: isNum(f.seed) ? f.seed >>> 0 : 1,
    startMin: isNum(f.startMin) ? Math.max(0, Math.min(1439, Math.round(f.startMin!))) : DEFAULT_START_MIN,
    ...(date ? { date } : {}),
    month: date ? +date.slice(5, 7) : isNum(f.month) ? Math.max(1, Math.min(12, Math.round(f.month!))) : DEFAULT_MONTH,
    aiLevel: f.aiLevel === 'easy' || f.aiLevel === 'hard' ? f.aiLevel : 'normal',
    ...(AI_MODES.includes(f.aiMode!) ? { aiMode: f.aiMode } : {}),
    doctrine: parseDoctrine(f.doctrine),
    tactics: parseTactics(f.tactics),
    friendlyAi: f.friendlyAi === true,
    defaultMode: MODES.includes(f.defaultMode!) ? f.defaultMode : 'manual',
    vision: VISIONS.includes(f.vision!) ? f.vision : 'memory',
    weatherMode: WEATHER_MODES.includes(f.weatherMode!) ? f.weatherMode : 'fixed',
    weather: parseWeather(f.weather),
    briefs: parseBriefs(f.briefs),
    graphics: parseGraphics(f.graphics),
    units: f.units.map(parseUnit),
    ...(Array.isArray(f.reserve) && f.reserve.length ? { reserve: f.reserve.slice(0, 200).map(parseUnit) } : {}),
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

/** Lisab vanema salvestuse üksusele uuemad väljad, ka masina peal olijatele. */
const fillUnit = (u: Unit): Unit => ({ ...UNIT_DEFAULTS, ...u, said: u.said ?? {}, ...(u.cargo ? { cargo: u.cargo.map(fillUnit) } : {}) });

/** Loeb serveri enda salvestatud mänguseisu. Stsenaarium kontrollitakse üle, ülejäänu on serveri enda andmed. */
export function parseGame(raw: unknown): GameState {
  const f = raw as GameFile;
  if (!f || f.version !== 1 || !Array.isArray(f.units)) throw new Error('Vigane mänguseis');
  const scenario = parseScenario(f.scenario);
  const { version: _v, reveal, ...rest } = f as GameFile & { reveal?: boolean };
  // vanemates salvestustes puuduvad uuemad väljad ja sündmused olid valmis tekstid
  return {
    ...rest,
    scenario,
    // vanemas salvestuses oli ainult udu sees või väljas
    vision: f.vision ?? (reveal ? 'all' : scenario.vision),
    weather: f.weather ? parseWeather(f.weather) : startWeather(scenario),
    fired: Array.isArray(f.fired) ? f.fired.map(String) : [],
    units: f.units.map(fillUnit),
    smokes: Array.isArray(f.smokes) ? f.smokes : [],
    events: (Array.isArray(f.events) ? f.events : []).filter((e) => e.code),
    eventN: f.eventN ?? 0,
    contacts: f.contacts ?? { b: [], r: [] },
    rounds: Array.isArray(f.rounds) ? f.rounds : [],
    found: f.found ?? { b: [], r: [] },
    auto: Array.isArray(f.auto) ? f.auto : [],
    drones: Array.isArray(f.drones) ? f.drones : [],
    droneN: f.droneN ?? 0,
    damage: Array.isArray(f.damage) ? f.damage : [],
    hurting: Array.isArray(f.hurting) ? f.hurting : [],
    salvos: Array.isArray(f.salvos) ? f.salvos : [],
    dead: Array.isArray(f.dead) ? f.dead : [],
    shots: [],
  };
}

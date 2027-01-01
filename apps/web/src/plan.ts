import { parseGuns, parseSched, inside, parseRing, toLocal, withRing, type AreaSched, type SquadGuns } from '@tkm/engine';
import {
  CLEAR, AI_MODES, MODES, TOM_DEFAULTS, UNITS, VISIONS, WEATHER_MODES, parseBrief, parseBriefs, parseDate, parseTom, parseWeather,
  parseDoctrine, parseMils, parseTactics, type Scenario,
  type AiLevel, type AiMode, type BBox, type Brief, type BriefTier, type Mode, type Roe, type Side, type TomSettings, type UnitType, type Weather, type Vision, type WeatherMode,
  DEFAULT_DIG_MIN, decodeTerrain, withGo, parseEnemies, parseGo, type TerrainGrid, parseArms, parseOdds, type Odds, parseDigMin, parseDrones, parseMission, type MissionKind, type DigLevel, type DroneKit, type TerrainFile,
} from '@tkm/engine';
import { TASKS, isTask } from './tasks';
import type { Aff, RoleKey } from './symbols';
import { parsePrep, type Prep } from './planclock';

export type LngLat = [number, number];

export interface SymbolFeature {
  id: string;
  kind: 'symbol';
  layer: string;
  /** Kataloogi võti (symbols.ts CATALOG). */
  key: string;
  /** Kogu NATO kataloogist valitud märk (APP-6D, 12 numbrit); siis on key 'nato'. */
  app6?: string;
  aff: Aff;
  echelon: string;
  hq: boolean;
  pos: LngLat;
  designation: string;
  higher: string;
  info: string;
  /** Koosseis ametikohtade kaupa. Tühi = ei jagata võitlejateks. */
  roster: RoleKey[];
  /** Võitlejate relvad koosseisu järjekorras, koopia struktuurist märgi kaardile panemise ajal. */
  guns?: SquadGuns;
  /** Planeeritud marsruut, mida üksus mängu alguses järgib. */
  route: LngLat[];
  roe: Roe;
  /** Missioon, mida üksus marsruudi lõpus täidab. */
  task?: MissionKind;
  /** Kaevumise tase (puudub = ainult kerge vari), kas positsioon on alguses valmis, ja droonid. */
  dig?: DigLevel;
  dugIn?: boolean;
  /** Veoauto kindlustus: liivakotid. */
  bags?: true;
  drones?: DroneKit;
  /** Struktuurisõlm, mille alla üksus mängus kuulub (määrab, kes seda käsutab). */
  org?: string;
  /** Ajutiselt kellegi teise alla antud (struktuurisõlm). */
  att?: string;
  /** Vaatlussuund ja kaitsesuund tuhandikes (0 = põhi). */
  watch?: number;
  front?: number;
  /** Reservis: ei ole kaardil ega osale mängus. */
  reserve?: boolean;
  /** Poole oletus vastase üksusest (menüü D1.1b): ainult kaardil, mängus ei osale ja teine pool seda ei näe. */
  est?: Side;
  /** Pandud kõrgema ülema käsu juurde (menüü B1): ainult märge kaardil, mängus ei osale ja teine pool seda ei näe. */
  up?: true;
  /** Kelle käsuga: 1 aste kõrgem ülem (nt „1k kü“, higher.ts). */
  by?: string;
  /** Taktikalehe element, kuhu üksus kuulub. */
  el?: string;
  /** Millise üksusena märk mängus osaleb ('none' = ainult kaardil). Puudub = kataloogi vaikeväärtus. */
  game?: UnitType | 'none';
}

/** Kõrgema ülema kontrollalad (D3.2b ja D6.2): TAI, NAI, koordineerimisala ja hävitusala. */
export type CtrlGraphic = 'tai' | 'nai' | 'coord' | 'killzone';
export const CTRL_AREAS: CtrlGraphic[] = ['tai', 'nai', 'coord', 'killzone'];
export const isCtrl = (g: GraphicType): g is CtrlGraphic => (CTRL_AREAS as GraphicType[]).includes(g);
/** Nimi kaardil, kui alale oma nime pole antud. */
export const CTRL_SHORT: Record<CtrlGraphic, string> = { tai: 'TAI', nai: 'NAI', coord: 'KOORD', killzone: 'KZ' };
/** Käsitsi joonistatud raskesti läbitavad alad (D0.6): veetõke, soo, raba, muu. */
export type ObstacleGraphic = 'ob_water' | 'ob_swamp' | 'ob_bog' | 'ob_other';
export const OB_AREAS: ObstacleGraphic[] = ['ob_water', 'ob_swamp', 'ob_bog', 'ob_other'];
export const isObstacle = (g: string): g is ObstacleGraphic => (OB_AREAS as string[]).includes(g);
export const OB_COLORS: Record<ObstacleGraphic, string> = { ob_water: '#1565d8', ob_swamp: '#9a3fa0', ob_bog: '#8a6414', ob_other: '#444444' };
type BaseGraphic = 'boundary' | 'phase' | 'attack' | 'axis' | 'supatk' | 'reserve' | 'flank' | 'area' | 'objective' | 'text'
  /** Kaugtule tulepositsioon ja sihtmärgid, punktmärk lühendiga ning tule alustamise joon. */
  | 'firepos' | 'tgt' | 'tgtline' | 'tgtarea' | 'point' | 'fireline' | CtrlGraphic | ObstacleGraphic;
/** Kaitserajatised: mõjutavad mängus varjet ja liikumist (mängumootori works.ts). */
export type WorkGraphic = 'trench' | 'bunker' | 'strongpoint' | 'wire' | 'atditch' | 'minefield';
/** Tegevuse tingmärgi võti failist tasks.ts (algab "t_"). */
export type GraphicType = BaseGraphic | WorkGraphic | `t_${string}`;
export const GRAPHIC_TYPES: GraphicType[] = ['boundary', 'phase', 'attack', 'axis', 'supatk', 'reserve', 'flank', 'area', 'objective', 'text', 'firepos', 'tgt', 'tgtline', 'tgtarea', 'point', 'fireline', 'tai', 'nai', 'coord', 'killzone', 'ob_water', 'ob_swamp', 'ob_bog', 'ob_other'];
export const WORK_GRAPHICS: WorkGraphic[] = ['trench', 'bunker', 'strongpoint', 'wire', 'atditch', 'minefield'];
const AREAS: GraphicType[] = ['area', 'objective', 'strongpoint', 'minefield', 'tgtarea', 'tai', 'nai', 'coord', 'killzone', 'ob_water', 'ob_swamp', 'ob_bog', 'ob_other'];
const POINTS: GraphicType[] = ['text', 'bunker', 'firepos', 'tgt', 'point'];
export const isPoint = (g: GraphicType) => POINTS.includes(g);
export const isArea = (g: GraphicType) => AREAS.includes(g);
/** Mitu punkti on vaja vähemalt. */
export const minPoints = (g: GraphicType) => (isPoint(g) ? 1 : isArea(g) ? 3 : 2);
/** Joonis on valmis kohe, kui nii palju punkte on pandud (muidu lõpetab topeltklõps või Enter). */
export const maxPoints = (g: GraphicType) => (isPoint(g) ? 1 : isTask(g) ? 2 : Infinity);
/** Mis nimega liiki näidatakse: joonised i18n võtmega g_<liik>, tegevused failist tasks.ts. */
export const GRAPHIC_KEYS = new Set<string>([...GRAPHIC_TYPES, ...WORK_GRAPHICS, ...TASKS.map((x) => x.key)]);

export interface GraphicFeature {
  id: string;
  kind: 'graphic';
  layer: string;
  gtype: GraphicType;
  color: 'b' | 'r' | 'k';
  /** Kelle hinnang vastase tegevusest see on: teise poole värviga joonis, mida näeb ainult hindaja. */
  est?: Side;
  /** Kõrgema ülema käsuga ülevalt määratud märk (menüü D2.6, upmap.ts). */
  up?: true;
  /** Kelle käsuga: 1 aste kõrgem ülem (nt „1k kü“, higher.ts). */
  by?: string;
  /** Kes vastutusala sees vastutab (üksuse nimi vaba tekstina). */
  resp?: string;
  /** Kes vastutab teisel pool piiri: alal väljaspool, piirjoonel lõuna või ida pool (`resp` on siis põhja või lääne pool). */
  outer?: string;
  /** Vastutusala etapp, ajavahemik ja üleandmine. */
  sched?: AreaSched;
  /** Ajajoone aeg (nt D+3, H+2, 14:00): joon läheb selle järgi Timeline’i. */
  when?: string;
  label: string;
  coords: LngLat[];
}

export type PlanFeature = SymbolFeature | GraphicFeature;

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  /** Kelle kiht ühises operatsioonis: admin (a) või poole enda plaan (b, r). */
  owner?: 'a' | Side;
  /** Admini kiht, mida näevad mõlemad pooled (näiteks teadaolev vastane). */
  shared?: true | 'b' | 'r';
}

/** Ühise operatsiooni andmed serverist. `rev` on oma poole plaani versioon, mille pealt muudetakse. */
export interface OpLink { id: number; name: string; as: 'a' | Side; rev: number | null;
  /** TOM-i etapp: lahtimõtlemise ajal ei saa kaarti muuta ('think'), vaataja ei muuta midagi ('view'). */
  stage?: 'think' | 'view';
  /** Ametikoht, mille käsk on osas D (engine orderflow.ts). */
  post?: string;
  /** Otsese ülema käsk: see on osas B mängu juhi käsu asemel. */
  given?: { brief: Brief; at: number };
  /** Mängu juhi käsk, mille asemel on ees otsese ülema oma: jääb B alla lugemiseks. */
  lead?: Brief;
  /** TOM: otsene ülem, kes on praegu mängus. Tema käsku mängija ise ei kirjuta. */
  boss?: string }

export interface GameArea {
  /** Ala ümbritsev ristkülik: selle järgi loetakse maastik. */
  bbox: BBox;
  /** Ala nurgad, kui see ei ole enam ristkülik. Puudub vanades plaanides ja tavalisel ristkülikul. */
  ring?: LngLat[];
  terrain: TerrainFile;
}

export interface Plan {
  version: 1;
  name: string;
  layers: Layer[];
  activeLayer: string;
  features: PlanFeature[];
  area: GameArea | null;
  durationMin: number;
  /** Kaeviku valmimise aeg minutites. */
  digMin: number;
  /** Jõudude suhe rünnakul kaitstud positsioonile; puudumisel mängumootori vaikeväärtus. */
  odds?: Odds;
  /** Muudetud relvastuse seaded üksuse liigi kaupa. */
  arms?: Scenario['arms'];
  /** Mängijate valikus (K) kummalegi poolele valitud struktuuriüksus: jääb alles ka siis, kui üksusi veel kaardil ei ole. */
  structure?: Partial<Record<Side, string>>;
  /** Mängu algus: kellaaeg minutites keskööst ja kuu 1–12 (määrab valguse). */
  startMin: number;
  month: number;
  /** Mängu kuupäev (AAAA-KK-PP); vanemas plaanis on ainult kuu. */
  date?: string;
  aiLevel: AiLevel;
  /** Mille järgi arvuti juhitav pool tegutseb (puudub = mõlemad koos). */
  aiMode?: AiMode;
  /** Kumma poole arvuti millise taktika järgi tegutseb. */
  doctrine?: Scenario['doctrine'];
  /** Taktikalehe koopia poole kohta (ainult admini plaanis). */
  tactics?: Scenario['tactics'];
  /** Vastase lehe koopia poole kohta ja muudetud masinate läbivus (mängumootori enemy.ts). */
  enemy?: Scenario['enemy'];
  go?: Scenario['go'];
  /** Oma poole juhita üksusi juhib arvuti. */
  friendlyAi: boolean;
  /** Millise käitumisega mängijate üksused alustavad. */
  defaultMode: Mode;
  /** Mida mängijad vastasest näevad (admini valik). */
  vision: Vision;
  weatherMode: WeatherMode;
  weather: Weather;
  /** Viie punkti käsk kihtide kaupa (tuleülesannete koht on siin kraadides). */
  briefs: Partial<Record<BriefTier, Brief>>;
  op?: OpLink;
  /** Taktikalise otsustusmängu seaded (admin). Etappide pikkus kehtib ka planeerimise kella kohta. */
  tom: TomSettings;
  /** Planeerimise kell; puudub, kuni seda pole käivitatud. */
  prep?: Prep;
}

const GAME_DEFAULTS = { digMin: DEFAULT_DIG_MIN, startMin: 600, month: 6, aiLevel: 'normal' as AiLevel, friendlyAi: true, defaultMode: 'manual' as Mode, vision: 'memory' as Vision };

export const uid = () => Math.random().toString(36).slice(2, 10);

export function emptyPlan(): Plan {
  const l = { id: uid(), name: 'Plaan', visible: true };
  return { version: 1, name: 'Uus plaan', layers: [l], activeLayer: l.id, features: [], area: null, durationMin: 30, ...GAME_DEFAULTS, weatherMode: 'fixed', weather: { ...CLEAR }, briefs: {}, tom: { ...TOM_DEFAULTS } };
}

/** Plaani hoidja: muudatused, tagasivõtmine ja automaatne salvestus brauserisse. */
export class PlanStore {
  plan: Plan;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners: (() => void)[] = [];
  /** TOM-is on siin mängutoa plaan: seda ei salvestata brauserisse kasutaja enda plaani asemele. */
  temp = false;
  /** Plaani ainult vaadatakse (kaaslane kirjutab või olukord pole veel avatud). */
  locked = false;
  /** Millal mustand viimati brauserisse jõudis; `draftFail` = brauser ei võtnud seda vastu (täis või keelatud). */
  draftAt = 0;
  draftFail = false;
  /** Käimasolev muudatus on teise plaani avamine (kuulajatele). */
  replaced = false;

  constructor() {
    this.plan = load() ?? emptyPlan();
  }

  onChange(fn: () => void) { this.listeners.push(fn); }

  /** Kõik muudatused käivad selle kaudu, et neid saaks tagasi võtta. */
  change(fn: (p: Plan) => void) {
    if (this.locked) return;
    this.undoStack.push(JSON.stringify(this.plan));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    fn(this.plan);
    this.emit();
  }

  /** Muudatus ilma uue tagasivõtmise sammuta (näiteks lohistamise ajal). */
  live(fn: (p: Plan) => void) { if (this.locked) return; fn(this.plan); this.emit(); }
  checkpoint() {
    if (this.locked) return;
    this.undoStack.push(JSON.stringify(this.plan));
    this.redoStack = [];
  }

  /** Planeerimise kella muutmine: seda tagasi ei võeta ja see ei ole plaani sisu muutmine. */
  clock(prep: Prep | undefined) {
    if (prep) this.plan.prep = prep; else delete this.plan.prep;
    this.emit();
  }

  /** Ülema käsk tuli või muutus: see ei ole mängija enda muudatus ja seda tagasi võtta ei saa. */
  give(given: OpLink['given'] | null) { giveOrder(this.plan, given); this.emit(); }

  /** Operatsiooni seos (salvestatud versioon) ja planeerimise kell ei kuulu tagasivõtmise alla. */
  /** Salvestatud plaan sai uue nime (`was` on senised nimed): tagasivõtmine vana nime tagasi ei too. */
  rename(was: string[], name: string, fn: (p: Plan) => void) {
    if (this.locked) return;
    this.titles.push({ was, name });
    this.live(fn);
  }
  private titles: { was: string[]; name: string }[] = [];

  private restore(s: string) {
    const { op, prep } = this.plan;
    this.plan = JSON.parse(s);
    for (const x of this.titles) if (x.was.includes(this.plan.name)) this.plan.name = x.name;
    if (op) this.plan.op = op; else delete this.plan.op;
    showGiven(this.plan);
    if (prep) this.plan.prep = prep; else delete this.plan.prep;
    this.emit();
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(JSON.stringify(this.plan));
    this.restore(s);
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(JSON.stringify(this.plan));
    this.restore(s);
  }

  /** Uus plaan: eelmise plaani samme tagasi võtta ei saa, et ühe poole plaan ei satuks teise operatsiooni. */
  reset(p: Plan) {
    this.undoStack = []; this.redoStack = []; this.titles = [];
    this.plan = p;
    this.replaced = true;
    this.emit();
    this.replaced = false;
  }

  find(id: string | null) { return id ? this.plan.features.find((f) => f.id === id) ?? null : null; }

  private emit() {
    if (!this.temp) { this.draftFail = !save(this.plan); if (!this.draftFail) this.draftAt = Date.now(); }
    for (const l of this.listeners) l();
  }
}

// --- Otsese ülema käsk on osas B mängu juhi käsu kohal ---

/** Paneb ülema käsu osasse B. Mängu juhi käsk jääb alles (`lead`) ja tuleb tagasi, kui ülem enda oma tühjaks teeb. */
export function giveOrder(p: Plan, given: OpLink['given'] | null) {
  const op = p.op;
  if (!op || op.as === 'a') return;
  if (given) { if (!op.given) op.lead = p.briefs[`a${op.as}`]; op.given = given; } else if (op.given) {
    const { lead } = op;
    delete op.given; delete op.lead;
    if (lead) p.briefs[`a${op.as}`] = lead; else delete p.briefs[`a${op.as}`];
  }
  if (!op.lead) delete op.lead;
  showGiven(p);
}
function showGiven(p: Plan) { const op = p.op; if (op?.given && op.as !== 'a') p.briefs[`a${op.as}`] = op.given.brief; }

const KEY = 'tkm-plan';
function load(): Plan | null {
  try {
    const s = localStorage.getItem(KEY);
    return s ? validatePlan(JSON.parse(s)) : null;
  } catch { return null; }
}
function save(p: Plan): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; /* täis või puudub */ }
}

const isLL = (p: unknown): p is LngLat => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Kontrollib failist loetud plaani üle. */
export function validatePlan(raw: any): Plan {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.layers) || !Array.isArray(raw.features)) throw new Error('Vigane plaanifail');
  const layers: Layer[] = raw.layers.map((l: any) => ({ id: String(l.id), name: String(l.name ?? '').slice(0, 60), visible: l.visible !== false,
    ...(['a', 'b', 'r'].includes(l.owner) ? { owner: l.owner } : {}), ...([true, 'b', 'r'].includes(l.shared) ? { shared: l.shared } : {}) }));
  if (!layers.length) layers.push({ id: uid(), name: 'Plaan', visible: true });
  const ids = new Set(layers.map((l) => l.id));
  const features: PlanFeature[] = [];
  for (const f of raw.features) {
    const layer = ids.has(f.layer) ? f.layer : layers[0].id;
    if (f.kind === 'symbol' && isLL(f.pos)) {
      features.push({
        id: String(f.id), kind: 'symbol', layer, key: String(f.key), aff: ['F', 'H', 'N', 'U'].includes(f.aff) ? f.aff : 'F',
        echelon: String(f.echelon ?? 'B').slice(0, 1), hq: !!f.hq, pos: f.pos,
        designation: String(f.designation ?? '').slice(0, 30), higher: String(f.higher ?? '').slice(0, 30), info: String(f.info ?? '').slice(0, 60),
        roster: Array.isArray(f.roster) ? f.roster.slice(0, 60).map(String) : [],
        ...(parseGuns(f.guns, f.roster?.length) ? { guns: parseGuns(f.guns, f.roster.length) } : {}),
        route: Array.isArray(f.route) ? f.route.filter(isLL).slice(0, 50) : [],
        roe: ['free', 'return', 'hold'].includes(f.roe) ? f.roe : 'free',
        ...(f.dig === 2 || f.dig === 3 ? { dig: f.dig as DigLevel } : {}), ...(f.dugIn === true ? { dugIn: true } : {}), ...(f.bags === true ? { bags: true as const } : {}),
        ...(parseDrones(f.drones) ? { drones: parseDrones(f.drones) } : {}),
        ...(parseMission(f.task) ? { task: parseMission(f.task) } : {}),
        ...(parseMils(f.watch) !== undefined ? { watch: parseMils(f.watch) } : {}), ...(parseMils(f.front) !== undefined ? { front: parseMils(f.front) } : {}),
        ...(typeof f.el === 'string' && f.el ? { el: f.el.slice(0, 24) } : {}),
        ...(typeof f.org === 'string' && f.org ? { org: f.org.slice(0, 64) } : {}),
        ...(typeof f.att === 'string' && f.att ? { att: f.att.slice(0, 64) } : {}), ...(f.reserve === true ? { reserve: true } : {}),
        ...(typeof f.app6 === 'string' && /^\d{12}$/.test(f.app6) ? { app6: f.app6 } : {}),
        ...(['b', 'r'].includes(f.est) ? { est: f.est } : {}), ...(f.up === true ? { up: true as const } : {}), ...(typeof f.by === 'string' && f.by ? { by: f.by.slice(0, 40) } : {}),
        ...(f.game === 'none' || (typeof f.game === 'string' && f.game in UNITS) ? { game: f.game } : {}),
      });
    } else if (f.kind === 'graphic' && Array.isArray(f.coords) && f.coords.every(isLL) && GRAPHIC_KEYS.has(f.gtype)) {
      features.push({
        id: String(f.id), kind: 'graphic', layer, gtype: f.gtype, color: ['b', 'r', 'k'].includes(f.color) ? f.color : 'k',
        ...(['b', 'r'].includes(f.est) && ['b', 'r'].includes(f.color) && f.est !== f.color ? { est: f.est } : {}),
        ...(f.up === true ? { up: true } : {}), ...(typeof f.by === 'string' && f.by ? { by: f.by.slice(0, 40) } : {}), ...(typeof f.resp === 'string' && f.resp ? { resp: f.resp.slice(0, 60) } : {}), ...(typeof f.outer === 'string' && f.outer ? { outer: f.outer.slice(0, 60) } : {}), ...(parseSched(f.sched) ? { sched: parseSched(f.sched) } : {}), ...(typeof f.when === 'string' && f.when ? { when: f.when.slice(0, 20) } : {}), label: String(f.label ?? '').slice(0, 60), coords: f.coords.slice(0, 500),
      });
    }
  }
  const date = parseDate(raw.date);
  return {
    version: 1, name: String(raw.name ?? 'Plaan').slice(0, 80), layers,
    activeLayer: ids.has(raw.activeLayer) ? raw.activeLayer : layers[0].id, features,
    area: raw.area && Array.isArray(raw.area.bbox) && raw.area.terrain ? parseArea(raw.area) : null,
    durationMin: Number.isFinite(raw.durationMin) ? raw.durationMin : 30,
    digMin: parseDigMin(raw.digMin), ...(raw.odds ? { odds: parseOdds(raw.odds) } : {}), ...(parseArms(raw.arms) ? { arms: parseArms(raw.arms) } : {}),
    ...(raw.structure && typeof raw.structure === 'object' ? { structure: Object.fromEntries((['b', 'r'] as Side[]).flatMap((s) => (typeof raw.structure[s] === 'string' && raw.structure[s] ? [[s, raw.structure[s].slice(0, 64)]] : []))) } : {}),
    startMin: Number.isFinite(raw.startMin) ? raw.startMin : GAME_DEFAULTS.startMin,
    ...(date ? { date } : {}), month: date ? +date.slice(5, 7) : Number.isFinite(raw.month) ? raw.month : GAME_DEFAULTS.month,
    aiLevel: ['easy', 'normal', 'hard'].includes(raw.aiLevel) ? raw.aiLevel : GAME_DEFAULTS.aiLevel,
    ...(AI_MODES.includes(raw.aiMode) ? { aiMode: raw.aiMode } : {}), doctrine: parseDoctrine(raw.doctrine), tactics: parseTactics(raw.tactics), ...(parseEnemies(raw.enemy) ? { enemy: parseEnemies(raw.enemy) } : {}), ...(parseGo(raw.go) ? { go: parseGo(raw.go) } : {}),
    friendlyAi: raw.friendlyAi !== false,
    defaultMode: MODES.includes(raw.defaultMode) ? raw.defaultMode : GAME_DEFAULTS.defaultMode,
    vision: VISIONS.includes(raw.vision) ? raw.vision : 'memory',
    weatherMode: WEATHER_MODES.includes(raw.weatherMode) ? raw.weatherMode : 'fixed', weather: parseWeather(raw.weather), briefs: parseBriefs(raw.briefs)!, tom: parseTom(raw.tom), ...(parsePrep(raw.prep) ? { prep: parsePrep(raw.prep) } : {}),
    ...(raw.op && Number.isInteger(raw.op.id) && ['a', 'b', 'r'].includes(raw.op.as)
      ? { op: { id: raw.op.id, name: String(raw.op.name ?? '').slice(0, 80), as: raw.op.as, rev: Number.isFinite(raw.op.rev) ? raw.op.rev : null,
        ...(typeof raw.op.post === 'string' ? { post: raw.op.post.slice(0, 64) } : {}), ...(raw.op.given ? { given: { brief: parseBrief(raw.op.given.brief), at: Number(raw.op.given.at) || 0 } } : {}), ...(raw.op.lead ? { lead: parseBrief(raw.op.lead) } : {}) } } : {}),
  };
}

/** Plaani maastik koos plaanis muudetud läbivusega; tühi, kui mänguala pole valitud. */
export const planTerrain = (p: Pick<Plan, 'area' | 'go'>): TerrainGrid | null => (p.area ? withGo(areaTerrain(p.area), p.go) : null);
/** Vigane kuju jääb ära ja ala on siis terve ristkülik. */
function parseArea({ ring: raw, ...a }: GameArea): GameArea {
  const ring = raw && parseRing(raw, a.bbox);
  return ring ? { ...a, ring } : a;
}
/** Ala nurgad mänguala meetrites. */
export const localRing = (a: GameArea) => a.ring?.map((c) => toLocal(a.bbox, c[0], c[1]));
/** Mänguala maastik: väljaspool ala kuju ei pääse keegi. */
export const areaTerrain = (a: GameArea): TerrainGrid => withRing(decodeTerrain(a.terrain), localRing(a));
/** Kas koht on mängualal. */
export const onArea = (a: Pick<GameArea, 'bbox' | 'ring'>, [x, y]: LngLat) => { const b = a.bbox; return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && (!a.ring || inside(x, y, a.ring)); };

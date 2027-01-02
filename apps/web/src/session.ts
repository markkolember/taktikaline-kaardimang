import {
  canBag,
  TICK, UNITS, advise, allUnits, applyOrder, attachUnit, commandNode, bboxSize, commandSets, createGame, encodeTerrain, endGame, fixUnit, jump, otherSide, parseScenario, presentStarts, serializeScenario, step, toLngLat, toLocal, viewAll, viewFor,
  type Advice, type OrderEntry, type Attach, type Eye, type Fix, type GameState, type Order, type OrgNode, type Pt, type Role, type Scenario, type ScenarioFile, type Side, type SideView, type UnitType, type Vision,
} from '@tkm/engine';
import { ruleCommand, sheetCommand, withAiMode, type AiLevel, type Odds, type TomPhase, type TomSettings } from '@tkm/engine';
import type { OrderQuery } from './orderlog';
import { emptyPlan, localRing, onArea, planTerrain, uid, type GraphicFeature, type LngLat, type Plan, type SymbolFeature } from './plan';
import { t } from './i18n';
import { entry } from './symbols';

export interface StateMsg { view: SideView; paused: boolean; speed: number; jumping?: boolean; jumpThrough?: boolean; advice?: Advice[]; /** Admini enda vaade (tavalisel mängijal puudub). */ eye?: Eye; /** Jõudude suhe adminile. */ odds?: Odds }

/** Ühine liides: mäng arvutivastase vastu (brauseris) ja võrgumäng (serveris) näevad välja ühtemoodi. */
/** `ai` on pool, mida juhib arvuti. */
/** Kumba poolt juhib arvuti; `both` on arvuti mäng arvuti vastu. */
export type AiSide = Side | 'both';
/** Uue mängu nimi ja kas see on kõigi liitumise loendis. */
export interface NewGame { name?: string; pub?: boolean; /** Mäng tehakse redaktoris olevast oma plaanist: käskude arhiiv tuleb kaasa. */ archive?: boolean }
export interface Peers { b: number; r: number; a: number; /** Vaatlejaid. */ v?: number; ai?: AiSide }

/** TOM-i seis serverist; `at` on kohaliku kella hetk, millal see tuli (kell käib vahepeal brauseris edasi). */
export interface TomStatus {
  phase: TomPhase; left: number; paused: boolean; write: boolean; writer: string; /** Kirjutab ainult oma käsku, kaart on kirjutaja oma. */ text?: boolean; /** Otsene ülem, kes on mängus. */ boss?: string; ready: Record<Side, boolean>; set: TomSettings; name: string; at: number;
}
/** 'tom' seis muutus, 'plan' algplaan ja mustandid, 'side' kaaslase muudatus, 'scenario' olukord avanes, lahing algas või ühendus taastus. */
export type TomEvent = { kind: 'tom'; before: TomStatus } | { kind: 'plan'; data: any; sides: Partial<Record<Side, any>> } | { kind: 'side'; side: Side; data: any } | { kind: 'scenario' };

/** Mängu juhtimine. `eye` on admini enda vaade, `next` alustab TOM-i järgmist etappi (mõlemad ainult admin). */
export interface Control { paused?: boolean; speed?: number; vision?: Vision; end?: boolean; jump?: number; jumpStop?: boolean; eye?: Eye; next?: boolean; /** Jõudude suhe (ainult admin). */ odds?: Odds }

export interface Session {
  tom?: TomStatus;
  onTom?: (e: TomEvent) => void;
  /** Poole vaade, mida mängija näeb (admin: 'b', aga näeb kõike). */
  side: Side;
  role: Role;
  /** Üksused, mida mängija võib käsutada (struktuuri järgi). */
  cmd: Set<string>;
  isHost: boolean;
  /** Vaatleja: näeb mõlemat poolt (roll on vaate jaoks admini oma), aga midagi muuta ei saa. */
  observer?: boolean;
  scenario: Scenario;
  onState: (m: StateMsg) => void;
  onInfo: (kind: 'peers' | 'error' | 'reconnecting' | 'reconnected' | 'saved', text?: string, peers?: Peers) => void;
  order(o: Order): void;
  control(c: Control): void;
  /** Admini korrektuur ühele üksusele pausi ajal. */
  fix?(f: Fix): void;
  /** Ajutine allutamine; `take` = võtan enda alla. */
  attach?(a: Attach, take?: boolean): void;
  /** Vastase alguspunktid praegu: ainult asukohad ja ainult need, kust üksus ei ole ära liikunud. `own` on oma pool (mängu juhil see, kelle vaadet ta vaatab). */
  foeStart?(own: Side): Promise<LngLat[]>;
  /** Käskude arhiiv (orderlog.ts): nimekiri või ühe versiooni sisu. Ainult serveris olevas mängus. */
  orderLog?: OrderQuery;
  close(): void;
}

/** Millise mänguüksusena tingmärk osaleb: kasutaja valik, muidu märgi enda vaikeväärtus. */
export function gameTypeOf(f: SymbolFeature): UnitType | null {
  // oletatav vastase üksus ja ülema käsu märk ei ole päris üksused: mängu, arvutivastast ega koosseise see ei mõjuta
  if (f.est || f.up) return null;
  if (f.game) return f.game === 'none' ? null : f.game;
  return (f.app6 ? app6GameType(f.app6) : entry(f.key).game) ?? null;
}

/** NATO APP-6D märgi (komplekt + üksus) vaikimisi mänguüksus. */
const APP6_GAME: [RegExp, UnitType][] = [
  [/^101205/, 'tank'], [/^10(121102|121105)/, 'mech'], [/^10(1213|1218)/, 'rec'], [/^101407/, 'eng'], [/^10(1211|1204|1217)/, 'inf'], [/^101308/, 'mor'],
  [/^151201/, 'mech'], [/^151114/, 'mor'], [/^30(1202|1205|1208)/, 'boat'],
];
export const app6GameType = (code: string) => APP6_GAME.find(([re]) => re.test(code))?.[1];
/** Koosseis märgile, millel seda plaanis pole: vaikimisi koosseis mänguüksuse järgi. */
export const GAME_KEY: Record<UnitType, string> = { inf: 'inf', mech: 'mechinf', rec: 'recon', mor: 'mortar', boat: 'patrol',
  pasi: 'pasi', cv90: 'cv90', sisu: 'sisu', man: 'man', mtlb: 'mtlb', bmd2: 'bmd2', brdm: 'brdm', nona: 'nona', spg: 'spg', mlrs: 'mlrs', tank: 'armor', eng: 'engineer', mor81: 'mortar81', ags: 'ags' };

/** Mängus osalevad plaani tingmärgid: oma ja vastase lahinguüksused mängualal. `reserve` annab nende asemel reservi pandud. */
export function gameUnits(plan: Plan, reserve = false): { f: SymbolFeature; type: UnitType }[] {
  const { area } = plan;
  if (!area) return [];
  const out: { f: SymbolFeature; type: UnitType }[] = [];
  for (const f of plan.features) {
    if (f.kind !== 'symbol' || (f.aff !== 'F' && f.aff !== 'H')) continue;
    const type = gameTypeOf(f);
    if (!type || !!f.reserve !== reserve) continue;
    if (!reserve && !onArea(area, f.pos)) continue;
    out.push({ f, type });
  }
  return out;
}

/** Mis on mängu alustamiseks veel puudu. Sama kontroll otsustab, kas mäng käivitub, ja ütleb Abilisele (nextstep.ts), mis on tegemata. */
export type StartNeed = 'area' | 'unitsB' | 'unitsR';
export function startNeeds(plan: Plan): StartNeed[] {
  const sides: [Side, StartNeed][] = [['b', 'unitsB'], ['r', 'unitsR']], aff = (s: Side) => (s === 'b' ? 'F' : 'H');
  // ilma mängualata loevad ka juba valitud üksused: need lähevad kaardile kohe, kui ala on olemas
  if (!plan.area) return ['area', ...sides.filter(([s]) => !plan.structure?.[s] && !plan.features.some((f) => f.kind === 'symbol' && f.aff === aff(s) && !f.reserve && gameTypeOf(f))).map((x) => x[1])];
  const on = gameUnits(plan);
  return sides.filter(([s]) => !on.some((x) => x.f.aff === aff(s))).map((x) => x[1]);
}

/** Ehitab plaanist mängu stsenaariumi. `partial` lubab, et ühel poolel üksusi veel pole (ühine operatsioon). */
export function scenarioFromPlan(plan: Plan, partial = false): Scenario {
  if (!plan.area) throw new Error('needArea');
  const bbox = plan.area.bbox;
  const { width, height } = bboxSize(bbox);
  const toUnit = ({ f, type }: { f: SymbolFeature; type: UnitType }) => {
    const [x, y] = toLocal(bbox, f.pos[0], f.pos[1]);
    const label = [f.designation, f.app6 ? UNITS[type].name : entry(f.key).et].filter(Boolean).join(' ');
    const roster = f.roster.length ? f.roster : [...(entry(GAME_KEY[type]).roster ?? [])];
    return {
      id: f.id, side: (f.aff === 'F' ? 'b' : 'r') as Side, type, name: label.slice(0, 60), x, y, ...(f.el ? { el: f.el } : {}),
      route: f.route.map((p) => toLocal(bbox, p[0], p[1])), roe: f.roe,
      ...(f.dig ? { dig: f.dig } : {}), ...(f.task ? { task: f.task } : {}), ...(f.dugIn ? { dugIn: true } : {}), ...(f.bags && canBag(type) ? { bags: true as const } : {}), ...(f.drones ? { drones: f.drones } : {}),
      strength: roster.length || undefined, org: f.org, ...(f.att ? { att: f.att } : {}), roster, ...(f.guns && f.guns.men.length === roster.length ? { guns: f.guns } : {}), ...(f.watch !== undefined ? { watch: f.watch } : {}), ...(f.front !== undefined ? { front: f.front } : {}),
      look: { key: f.key, app6: f.app6, echelon: f.echelon, designation: f.designation },
    };
  };
  const units = gameUnits(plan).map(toUnit), reserve = gameUnits(plan, true).map(toUnit);
  if (!partial && startNeeds(plan).length) throw new Error('needUnits');
  const objectives = plan.features
    .filter((f) => f.kind === 'graphic' && f.gtype === 'objective' && !f.up && f.coords.length >= 3)
    .map((f) => {
      const g = f as Extract<typeof f, { kind: 'graphic' }>;
      const c = g.coords.reduce((a, p) => [a[0] + p[0] / g.coords.length, a[1] + p[1] / g.coords.length], [0, 0]);
      const [x, y] = toLocal(bbox, c[0], c[1]);
      return { id: g.id, name: g.label || 'OBJ', x, y, value: 10 };
    });
  const graphics = plan.features
    .filter((f): f is GraphicFeature => f.kind === 'graphic' && (f.gtype !== 'objective' || !!f.up))
    .map((g) => ({ id: g.id, gtype: g.gtype, color: g.color, ...(g.est ? { est: g.est } : {}), ...(g.up ? { up: true as const } : {}), ...(g.by ? { by: g.by } : {}), ...(g.resp ? { resp: g.resp } : {}), ...(g.outer ? { outer: g.outer } : {}), ...(g.sched ? { sched: g.sched } : {}), ...(g.when ? { when: g.when } : {}), label: g.label, pts: g.coords.map((p) => toLocal(bbox, p[0], p[1])) }));
  return {
    id: Math.random().toString(36).slice(2), name: plan.name, bbox, width, height, ...(plan.area.ring ? { ring: localRing(plan.area) } : {}),
    terrain: planTerrain(plan)!, ...(plan.go ? { go: plan.go } : {}), ...(plan.enemy ? { enemy: plan.enemy } : {}), units, ...(reserve.length ? { reserve } : {}), objectives, graphics, durationMin: plan.durationMin, digMin: plan.digMin, ...(plan.arms ? { arms: plan.arms } : {}), ...(plan.odds ? { odds: plan.odds } : {}),
    startMin: plan.startMin, month: plan.month, date: plan.date, aiLevel: plan.aiLevel, ...(plan.aiMode ? { aiMode: plan.aiMode } : {}), doctrine: plan.doctrine, tactics: plan.tactics, friendlyAi: plan.friendlyAi, defaultMode: plan.defaultMode,
    vision: plan.vision, weatherMode: plan.weatherMode, weather: plan.weather,
    briefs: Object.fromEntries(Object.entries(plan.briefs).map(([k, b]) => [k, { ...b, fires: b.fires.map((f) => ({ ...f, to: toLocal(bbox, f.to[0], f.to[1]) })) }])),
    seed: Math.floor(Math.random() * 2 ** 31),
  };
}

/**
 * Mängu algseisust tagasi plaan, mida saab muuta ja uuesti mängida. Stsenaariumis ei ole kihte ega tekste kaardil, seega on tulemus lihtsam
 * kui algne plaan. `me` on mängija pool: teise poole hinnanguid (oletatavad nooled) talle ei anta.
 */
export function planFromScenario(sc: Scenario, me: Side | null): Plan {
  const { bbox } = sc, ll = (p: Pt) => toLngLat(bbox, p[0], p[1]), base = emptyPlan();
  const layers = (['b', 'r'] as Side[]).map((s) => ({ id: uid(), name: t(s === 'b' ? 'tomLayBlue' : 'tomLayRed'), visible: true })), layer = (s: Side) => layers[s === 'b' ? 0 : 1].id;
  const unit = (u: Scenario['units'][number], reserve: boolean): SymbolFeature => ({
    id: u.id, kind: 'symbol', layer: layer(u.side), key: u.look?.key || GAME_KEY[u.type], ...(u.look?.app6 ? { app6: u.look.app6 } : {}), aff: u.side === 'b' ? 'F' : 'H', echelon: u.look?.echelon ?? '-', hq: false,
    pos: ll([u.x, u.y]), designation: u.look?.designation ?? '', higher: '', info: '', roster: [...(u.roster ?? [])] as SymbolFeature['roster'], ...(u.guns ? { guns: structuredClone(u.guns) } : {}), route: u.route.map(ll), roe: u.roe ?? 'free', game: u.type,
    ...(u.task ? { task: u.task } : {}), ...(u.dig ? { dig: u.dig } : {}), ...(u.dugIn ? { dugIn: true } : {}), ...(u.bags ? { bags: true as const } : {}), ...(u.drones ? { drones: u.drones } : {}), ...(u.org ? { org: u.org } : {}), ...(u.att ? { att: u.att } : {}),
    ...(u.watch !== undefined ? { watch: u.watch } : {}), ...(u.front !== undefined ? { front: u.front } : {}), ...(u.el ? { el: u.el } : {}), ...(reserve ? { reserve: true } : {}),
  });
  // stsenaarium teab eesmärgi keskpunkti, kaardil on see ala
  const goals = sc.objectives.map((o): GraphicFeature => ({ id: o.id, kind: 'graphic', layer: layers[0].id, gtype: 'objective', color: 'k', label: o.name, coords: ([[-120, -100], [120, -100], [120, 100], [-120, 100]] as Pt[]).map(([dx, dy]) => ll([o.x + dx, o.y + dy])) }));
  const drawn = (sc.graphics ?? []).filter((g) => !g.est || !me || g.est === me).map(({ pts, label, ...g }) => ({ ...g, kind: 'graphic', layer: layer(g.est ?? (g.color === 'r' ? 'r' : 'b')), label: label ?? '', coords: pts.map(ll) }) as GraphicFeature);
  const keep = <K extends keyof Scenario & keyof Plan>(...ks: K[]) => Object.fromEntries(ks.filter((k) => sc[k] !== undefined).map((k) => [k, structuredClone(sc[k])]));
  return {
    ...base, layers, activeLayer: layers[0].id, name: sc.name, area: { bbox, ...(sc.ring ? { ring: sc.ring.map(ll) } : {}), terrain: encodeTerrain(sc.terrain) },
    ...keep('durationMin', 'digMin', 'odds', 'arms', 'go', 'enemy', 'startMin', 'month', 'date', 'aiLevel', 'aiMode', 'doctrine', 'tactics', 'friendlyAi', 'defaultMode', 'vision', 'weatherMode', 'weather'),
    features: [...goals, ...drawn, ...sc.units.map((u) => unit(u, false)), ...(sc.reserve ?? []).map((u) => unit(u, true))],
    briefs: Object.fromEntries(Object.entries(sc.briefs ?? {}).map(([k, b]) => [k, { ...b, fires: b.fires.map((f) => ({ ...f, to: ll(f.to) })) }])),
  };
}

/**
 * Mäng arvuti vastu ainult selles brauseris. Kasutatakse siis, kui serveriga ühendust ei saa;
 * muidu käib ka arvutivastase mäng serveris (NetSession), et see jätkuks pärast lehe sulgemist.
 */
export class LocalSession implements Session {
  isHost = true;
  cmd: Set<string>;
  onState: Session['onState'] = () => {};
  onInfo: Session['onInfo'] = () => {};
  private g: GameState;
  private paused = true;
  private speed = 1;
  private acc = 0;
  private timer: number;
  private last = performance.now();
  private n = 0;
  private seen = 0;
  private jumpTo: number | null = null;
  private jumpStop = true;
  private eye?: Eye;

  /** `side` on pool, mida mängija mängib; teist poolt juhib arvuti. Admin käsutab kogu oma poolt. */
  constructor(public scenario: Scenario, public side: Side, public role: Role, private org: OrgNode[]) {
    scenario = this.scenario = withAiMode(scenario, [otherSide(side)]);
    this.g = createGame(scenario, [otherSide(side)]);
    if (scenario.doctrine?.[otherSide(side)] !== 'custom') this.g.command = { [otherSide(side)]: (scenario.aiMode === 'sheet' ? sheetCommand : ruleCommand)(scenario, otherSide(side)) };
    this.cmd = this.rights();
    if (role.kind === 'admin') this.eye = { vision: 'all', side };
    if (scenario.friendlyAi) this.g.auto = scenario.units.filter((u) => u.side === side && !this.cmd.has(u.id)).map((u) => u.id);
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  /** Üksused (ka jagunenud jao meeskonnad), mida mängija võib käsutada. */
  private rights() {
    return new Set(commandSets(this.org, [this.role], allUnits(this.g).filter((u) => u.side === this.side))[0]);
  }

  private tick() {
    const now = performance.now();
    const dt = Math.min(0.5, (now - this.last) / 1000);
    this.last = now;
    const crew = () => this.g.units.filter((u) => u.part?.crew).length, had = crew();
    if (this.jumpTo !== null) {
      if (jump(this.g, this.jumpTo, [this.side], undefined, undefined, this.jumpStop)) { this.jumpTo = null; this.paused = true; }
    } else if (!this.paused && !this.g.over) {
      this.acc += dt * this.speed;
      let k = 0;
      while (this.acc >= TICK && k++ < 200) { step(this.g, TICK); this.acc -= TICK; }
    }
    // hävinud masinast pääsenud juht on uus üksus
    if (crew() !== had) this.cmd = this.rights();
    if (this.n++ % 2 === 0) this.emit();
  }

  private emit() {
    const e = this.eye, view = e?.vision === 'all' ? viewAll(this.g, this.seen, this.side) : viewFor(this.g, e?.side ?? this.side, this.seen, e?.vision);
    this.seen = this.g.eventN;
    this.onState({ view, advice: advise(this.g, this.side, this.cmd), paused: this.paused, speed: this.speed, jumping: this.jumpTo !== null, jumpThrough: !this.jumpStop, eye: this.eye, ...(this.eye ? { odds: this.g.scenario.odds } : {}) });
  }

  order(o: Order) {
    if (!this.cmd.has(o.unitId)) return this.onInfo('error', 'noCommand');
    const count = this.g.units.length;
    applyOrder(this.g, this.side, o);
    // jagunemisel tekkis või ühinemisel kadus üksus
    if (this.g.units.length !== count) this.cmd = this.rights();
    this.emit();
  }
  control(c: Control) {
    if (c.paused !== undefined) { this.paused = c.paused; this.jumpTo = null; }
    if (c.jumpStop !== undefined) this.jumpStop = c.jumpStop;
    if (c.jump) this.jumpTo = this.g.t + c.jump * 60;
    if (c.speed !== undefined) this.speed = c.speed;
    if (c.vision) this.g.vision = c.vision;
    if (c.eye && this.role.kind === 'admin') this.eye = c.eye;
    if (c.odds && this.role.kind === 'admin') this.g.scenario.odds = c.odds;
    if (c.end) { endGame(this.g); this.paused = true; this.jumpTo = null; }
    this.emit();
  }
  attach(a: Attach, take = false) {
    const to = take ? commandNode(this.org, this.role)?.id ?? null : a.to;
    if ((take ? !to : !this.cmd.has(a.unitId)) || !attachUnit(this.g, this.org, this.side, { ...a, to })) return this.onInfo('error', 'noCommand');
    this.cmd = this.rights();
    this.emit();
  }
  fix(f: Fix) { if (!this.paused || !fixUnit(this.g, f)) return this.onInfo('error', 'badFix'); this.emit(); }
  foeStart(own: Side) { return Promise.resolve(presentStarts(this.g, otherSide(own))); }
  close() { clearInterval(this.timer); }
}

/** Võrgumäng: server arvutab mängu ja saadab ainult selle, mida sinu üksused näevad. */
export class NetSession implements Session {
  onState: Session['onState'] = () => {};
  onInfo: Session['onInfo'] = () => {};
  side: Side = 'b';
  role!: Role;
  /** Mängu juht, kes TOM-is arvuti vastu kirjutab poole plaani: näeb lahingus endiselt mõlemat poolt. */
  private lead = false;
  cmd = new Set<string>();
  isHost = false;
  scenario!: Scenario;
  code = '';
  observer = false;
  /** Vaatleja kood, kui admin on selle teinud (saab ainult admini konto). */
  watchCode?: string;
  /** Vaatlejale: mängijate käsud alates tema tulekust. */
  acts: OrderEntry[] = [];
  tom?: TomStatus;
  onTom?: Session['onTom'];
  private ws: WebSocket;
  private closed = false;
  private retry: number | null = null;
  /** Kes ootavad vastase alguspunkte. */
  private asked: ((points: LngLat[]) => void)[] = [];
  private logAsked: ((m: Awaited<ReturnType<OrderQuery>>) => void)[] = [];

  private constructor(url: string) { this.ws = new WebSocket(url); }

  private static url() {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  /** Loob uue mängu ja tagastab koodi, mille teine mängija sisestab. `ai` on pool, mida juhib arvuti. */
  static host(scenario: Scenario, role: Role, ai?: AiSide, keepH?: number, level?: AiLevel, own: NewGame = {}): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.isHost = true; s.scenario = scenario; s.setRole(role);
    return s.open({ t: 'create', scenario: serializeScenario(scenario), role, ai, keepH, level, ...own }, 'created');
  }

  /** Mäng ühisest operatsioonist: stsenaariumi paneb kokku server ja saadab ainult selle poole osa. */
  static hostOp(op: number, role: Role, ai?: AiSide, keepH?: number, level?: AiLevel, help?: boolean, own: NewGame = {}, lead = false): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole(role); s.lead = lead;
    return s.open({ t: 'create', op, role, ai, keepH, level, help, ...own, ...(lead ? { lead } : {}) }, 'joined');
  }

  /** Uus mäng salvestatud olukorrast. */
  static hostSnap(snap: number, role: Role, keepH?: number): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole(role);
    return s.open({ t: 'create', snap, role, keepH }, 'joined');
  }

  /** Uus mäng lõppenud mängu salvestise hetkest `at` (sekundites). */
  static hostReplay(replay: string, at: number, role: Role, ai?: AiSide, keepH?: number, name?: string): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole(role);
    return s.open({ t: 'create', replay, at, role, ai, keepH, name }, 'joined');
  }

  static join(code: string, role: Role): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole(role);
    return s.open({ t: 'join', code, role }, 'joined');
  }

  /** Vaatlejaks eraldi koodiga. */
  static watch(code: string): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole({ kind: 'admin' }); s.observer = true;
    return s.open({ t: 'watch', code }, 'joined');
  }

  private setRole(role: Role) { this.role = role; this.side = role.kind === 'side' ? role.side : 'b'; }

  private open(first: object, expect: 'created' | 'joined'): Promise<NetSession> {
    return new Promise((res, rej) => {
      const fail = (m: string) => { rej(new Error(m)); this.closed = true; this.ws.close(); };
      const to = setTimeout(() => fail('noServer'), 8000);
      this.ws.onopen = () => this.ws.send(JSON.stringify(first));
      this.ws.onerror = () => { clearTimeout(to); fail('noServer'); };
      this.ws.onmessage = (ev) => {
        let m: any;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'error') { clearTimeout(to); return fail(String(m.message)); }
        if (m.t === expect) {
          clearTimeout(to);
          this.code = m.code; this.cmd = new Set(m.cmd);
          if (m.t === 'joined') { this.scenario = parseJoined(m.scenario); this.isHost = !!m.host; if (m.tom) this.tom = { ...m.tom, at: performance.now() }; }
          this.listen();
          res(this);
        }
      };
    });
  }

  private listen() {
    this.logAsked = [];
    this.ws.onmessage = (e) => this.handle(e.data);
    this.ws.onerror = () => {};
    this.ws.onclose = () => { if (!this.closed) this.reconnect(); };
  }

  /**
   * Ühenduse katkemisel (näiteks serveri taaskäivitus) proovib uuesti iga 3 sekundi järel ja
   * liitub sama koodiga samas rollis tagasi. Server taastab mängu salvestatud seisust.
   */
  private reconnect() {
    this.onInfo('reconnecting');
    if (this.retry !== null) return;
    this.retry = window.setInterval(() => {
      if (this.closed) { clearInterval(this.retry!); this.retry = null; return; }
      if (this.ws.readyState === WebSocket.CONNECTING) return;
      const ws = new WebSocket(NetSession.url());
      this.ws = ws;
      ws.onopen = () => ws.send(JSON.stringify(this.observer ? { t: 'watch', code: this.code } : { t: 'join', code: this.code, role: this.role, ...(this.lead ? { lead: true } : {}) }));
      ws.onmessage = (ev) => {
        let m: any;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'joined') {
          clearInterval(this.retry!); this.retry = null;
          this.isHost = !!m.host; this.cmd = new Set(m.cmd);
          this.listen();
          // TOM-is võis etapp vahepeal vahetuda
          this.scenario = parseJoined(m.scenario);
          if (m.tom) { this.tom = { ...m.tom, at: performance.now() }; this.onTom?.({ kind: 'scenario' }); }
          this.onInfo('reconnected');
        } else if (m.t === 'error') {
          clearInterval(this.retry!); this.retry = null;
          this.closed = true;
          this.onInfo('error', String(m.message));
        }
      };
    }, 3000);
  }

  private handle(raw: string) {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'state') {
      if (m.eye && this.role.kind === 'admin') this.side = m.eye.side;
      this.onState({ eye: m.eye, odds: m.odds, view: m.view, paused: m.paused, speed: m.speed, jumping: !!m.jumping, jumpThrough: !!m.jumpThrough, advice: m.advice });
    } else if (m.t === 'scene') { this.scenario = parseJoined(m.scenario); this.cmd = new Set(m.cmd); }
    else if (m.t === 'saved') this.onInfo('saved', String(m.name));
    else if (m.t === 'orders') this.logAsked.shift()?.(m);
    else if (m.t === 'foeStart') this.asked.splice(0).forEach((f) => f(m.points));
    else if (m.t === 'peers') { this.watchCode = m.watch; this.onInfo('peers', undefined, m.peers); }
    else if (m.t === 'act') this.acts = [...this.acts.slice(-199), m.act];
    else if (m.t === 'cmd') this.cmd = new Set(m.cmd);
    else if (m.t === 'tom' && this.tom) { const before = this.tom; this.tom = { ...m.tom, at: performance.now() }; this.onTom?.({ kind: 'tom', before }); }
    else if (m.t === 'scenario') { this.scenario = parseJoined(m.scenario); this.cmd = new Set(m.cmd); this.onTom?.({ kind: 'scenario' }); }
    else if (m.t === 'tomPlan') this.onTom?.({ kind: 'plan', data: m.data, sides: m.sides });
    else if (m.t === 'sidePlan') this.onTom?.({ kind: 'side', side: m.side, data: m.data });
    else if (m.t === 'error') this.onInfo('error', String(m.message));
  }

  order(o: Order) { this.send({ t: 'order', order: o }); }
  attach(attach: Attach, take = false) { this.send({ t: 'attach', attach, take }); }
  fix(fix: Fix) { this.send({ t: 'fix', fix }); }
  orderLog(id?: number): ReturnType<OrderQuery> {
    if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('noServer'));
    return new Promise((ok, no) => {
      // vastused tulevad küsimise järjekorras; hilinenud vastus läheb tühja, mitte järgmisele küsijale
      const late = setTimeout(() => no(new Error('noServer')), 6000);
      this.logAsked.push((m) => { clearTimeout(late); ok(m); });
      this.send({ t: 'orders', ...(id === undefined ? {} : { id }) });
    });
  }
  foeStart(own: Side): Promise<LngLat[]> {
    if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('noServer'));
    return new Promise((ok, no) => {
      const wait = (points: LngLat[]) => { clearTimeout(late); ok(points); };
      const late = setTimeout(() => { this.asked = this.asked.filter((f) => f !== wait); no(new Error('noServer')); }, 6000);
      this.asked.push(wait);
      this.send({ t: 'foeStart', side: own });
    });
  }
  snapshot(name: string) { this.send({ t: 'snapshot', name }); }
  /** TOM: poole plaani mustand ja etapiga valmisolek. */
  sendPlan(p: { data: unknown; part: unknown }) { this.send({ t: 'plan', ...p }); }
  sendReady(ready: boolean) { this.send({ t: 'ready', ready }); }
  control(c: Control) { this.send({ t: 'control', ...c }); }
  close() {
    this.closed = true;
    if (this.retry !== null) clearInterval(this.retry);
    this.ws.close();
  }
  private send(m: { t: string; eye?: Eye; [k: string]: unknown }) {
    // sama keeld on serveris; siin ainult selleks, et vaatleja saaks kohe selgituse
    if (this.observer && !['foeStart', 'orders'].includes(m.t) && !(m.t === 'control' && m.eye)) return this.onInfo('error', 'watchOnly');
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
}

function parseJoined(f: ScenarioFile): Scenario {
  return parseScenario(f);
}

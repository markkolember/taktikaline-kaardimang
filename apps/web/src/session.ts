import {
  TICK, applyOrder, bboxSize, commandable, createGame, decodeTerrain, otherSide, parseScenario, serializeScenario, step, toLocal, viewFor,
  type GameState, type Order, type OrgNode, type Role, type Scenario, type ScenarioFile, type Side, type SideView, type UnitType,
} from '@tkm/engine';
import type { Plan, SymbolFeature } from './plan';
import { entry, ROLES } from './symbols';

export interface StateMsg { view: SideView; paused: boolean; speed: number }

/** Ühine liides: mäng arvutivastase vastu (brauseris) ja võrgumäng (serveris) näevad välja ühtemoodi. */
export interface Peers { b: number; r: number; a: number }

export interface Session {
  /** Poole vaade, mida mängija näeb (admin: 'b', aga näeb kõike). */
  side: Side;
  role: Role;
  /** Üksused, mida mängija võib käsutada (struktuuri järgi). */
  cmd: Set<string>;
  isHost: boolean;
  scenario: Scenario;
  onState: (m: StateMsg) => void;
  onInfo: (kind: 'peers' | 'error' | 'reconnecting' | 'reconnected', text?: string, peers?: Peers) => void;
  order(o: Order): void;
  control(c: { paused?: boolean; speed?: number }): void;
  close(): void;
}

/** Mängus osalevad plaani tingmärgid: oma ja vastase lahinguüksused mängualal. */
export function gameUnits(plan: Plan): { f: SymbolFeature; type: UnitType }[] {
  const b = plan.area?.bbox;
  if (!b) return [];
  const out: { f: SymbolFeature; type: UnitType }[] = [];
  for (const f of plan.features) {
    if (f.kind !== 'symbol' || (f.aff !== 'F' && f.aff !== 'H')) continue;
    const type = entry(f.key).game;
    if (!type) continue;
    if (f.pos[0] < b[0] || f.pos[0] > b[2] || f.pos[1] < b[1] || f.pos[1] > b[3]) continue;
    out.push({ f, type });
  }
  return out;
}

/** Ehitab plaanist mängu stsenaariumi. */
export function scenarioFromPlan(plan: Plan): Scenario {
  if (!plan.area) throw new Error('needArea');
  const bbox = plan.area.bbox;
  const { width, height } = bboxSize(bbox);
  const units = gameUnits(plan).map(({ f, type }) => {
    const [x, y] = toLocal(bbox, f.pos[0], f.pos[1]);
    const label = [f.designation, entry(f.key).et].filter(Boolean).join(' ');
    return {
      id: f.id, side: (f.aff === 'F' ? 'b' : 'r') as Side, type, name: label.slice(0, 60), x, y,
      route: f.route.map((p) => toLocal(bbox, p[0], p[1])), roe: f.roe,
      strength: f.roster.length || undefined, org: f.org,
    };
  });
  if (!units.some((u) => u.side === 'b') || !units.some((u) => u.side === 'r')) throw new Error('needUnits');
  const objectives = plan.features
    .filter((f) => f.kind === 'graphic' && f.gtype === 'objective' && f.coords.length >= 3)
    .map((f) => {
      const g = f as Extract<typeof f, { kind: 'graphic' }>;
      const c = g.coords.reduce((a, p) => [a[0] + p[0] / g.coords.length, a[1] + p[1] / g.coords.length], [0, 0]);
      const [x, y] = toLocal(bbox, c[0], c[1]);
      return { id: g.id, name: g.label || 'OBJ', x, y, value: 10 };
    });
  return {
    id: Math.random().toString(36).slice(2), name: plan.name, bbox, width, height,
    terrain: decodeTerrain(plan.area.terrain), units, objectives, durationMin: plan.durationMin,
    seed: Math.floor(Math.random() * 2 ** 31),
  };
}

/** Rollide nimekiri igale mänguüksusele, et kaardil saaks neid võitlejateks jagada. */
export function rosterMap(plan: Plan): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of plan.features) if (f.kind === 'symbol') out[f.id] = f.roster.filter((r) => r in ROLES);
  return out;
}

const SPEEDS = [1, 2, 4, 8, 16, 32];
export const nextSpeed = (s: number) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length];

/** Mäng mängusisese arvutivastase vastu. Kõik arvutused toimuvad selles brauseris, võrku pole vaja. */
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

  /** `side` on pool, mida mängija mängib; teist poolt juhib arvuti. Admin käsutab kogu oma poolt. */
  constructor(public scenario: Scenario, public side: Side, public role: Role, org: OrgNode[]) {
    this.g = createGame(scenario, [otherSide(side)]);
    this.cmd = new Set(commandable(org, role, scenario.units).filter((id) => scenario.units.find((u) => u.id === id)?.side === side));
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  private tick() {
    const now = performance.now();
    const dt = Math.min(0.5, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused && !this.g.over) {
      this.acc += dt * this.speed;
      let k = 0;
      while (this.acc >= TICK && k++ < 200) { step(this.g, TICK); this.acc -= TICK; }
    }
    if (this.n++ % 2 === 0) this.emit();
  }

  private emit() { this.onState({ view: viewFor(this.g, this.side), paused: this.paused, speed: this.speed }); }

  order(o: Order) {
    if (!this.cmd.has(o.unitId)) return this.onInfo('error', 'noCommand');
    applyOrder(this.g, this.side, o); this.emit();
  }
  control(c: { paused?: boolean; speed?: number }) {
    if (c.paused !== undefined) this.paused = c.paused;
    if (c.speed !== undefined) this.speed = c.speed;
    this.emit();
  }
  close() { clearInterval(this.timer); }
}

/** Võrgumäng: server arvutab mängu ja saadab ainult selle, mida sinu üksused näevad. */
export class NetSession implements Session {
  onState: Session['onState'] = () => {};
  onInfo: Session['onInfo'] = () => {};
  side: Side = 'b';
  role!: Role;
  cmd = new Set<string>();
  isHost = false;
  scenario!: Scenario;
  code = '';
  private ws: WebSocket;
  private closed = false;
  private retry: number | null = null;

  private constructor(url: string) { this.ws = new WebSocket(url); }

  private static url() {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  /** Loob uue mängu ja tagastab koodi, mille teine mängija sisestab. */
  static host(scenario: Scenario, role: Role): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.isHost = true; s.scenario = scenario; s.setRole(role);
    return s.open({ t: 'create', scenario: serializeScenario(scenario), role }, 'created');
  }

  static join(code: string, role: Role): Promise<NetSession> {
    const s = new NetSession(NetSession.url());
    s.setRole(role);
    return s.open({ t: 'join', code, role }, 'joined');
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
          if (m.t === 'joined') { this.scenario = parseJoined(m.scenario); this.isHost = !!m.host; }
          this.attach();
          res(this);
        }
      };
    });
  }

  private attach() {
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
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code: this.code, role: this.role }));
      ws.onmessage = (ev) => {
        let m: any;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'joined') {
          clearInterval(this.retry!); this.retry = null;
          this.isHost = !!m.host; this.cmd = new Set(m.cmd);
          this.attach();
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
    if (m.t === 'state') this.onState({ view: m.view, paused: m.paused, speed: m.speed });
    else if (m.t === 'peers') this.onInfo('peers', undefined, m.peers);
    else if (m.t === 'cmd') this.cmd = new Set(m.cmd);
    else if (m.t === 'error') this.onInfo('error', String(m.message));
  }

  order(o: Order) { this.send({ t: 'order', order: o }); }
  control(c: { paused?: boolean; speed?: number }) { this.send({ t: 'control', ...c }); }
  close() {
    this.closed = true;
    if (this.retry !== null) clearInterval(this.retry);
    this.ws.close();
  }
  private send(m: object) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
}

function parseJoined(f: ScenarioFile): Scenario {
  return parseScenario(f);
}

import { WebSocket } from 'ws';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  JUMP_MINUTES, MODES, SPEEDS, TICK, applyOrder, commandable, createGame, jump, parseGame, parseRole, parseScenario, scenarioForSide, serializeGame, serializeScenario, step, viewAll, viewFor,
  type GameState, type Order, type OrgNode, type Role, type Scenario, type Side,
} from '@tkm/engine';
import type { ClientMsg, Peers, ServerMsg } from './protocol.js';

/** Sisseloginud mängija, kelle server WebSocketi ühendusel tuvastas. */
export interface Account { id: number; username: string; admin: boolean }

interface Player {
  ws: WebSocket;
  account: Account;
  role: Role;
  /** Üksused, mida see mängija võib käsutada. */
  cmd: Set<string>;
  /** Viimase saadetud ettekande number ja viimati saadetud seis (sama seisu uuesti ei saadeta). */
  seen: number;
  last: string;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface Room {
  code: string;
  game: GameState;
  /** Mängu looja konto. Tema ja admin juhivad pausi ja kiirust. */
  host: number | null;
  players: Set<Player>;
  paused: boolean;
  speed: number;
  acc: number;
  emptySince: number | null;
  /** Kas seis on pärast viimast salvestust muutunud. */
  dirty: boolean;
  /** Millal arvutada ümber, milliseid üksusi juhib arvuti (mängija lahkumise järel väikese viitega). */
  autoAt: number | null;
  /** Ajahüppe siht mänguajas, kui hüpe on pooleli. */
  jumpTo: number | null;
  /** Kas lõppenud mängu tulemus on juba andmebaasis. */
  recorded: boolean;
  /** Aegumistähtaeg, mille mängu looja määras: siis mäng suletakse. Kustutamise otsustab hiljem admin. */
  expires: number;
}

/** Nii kaua ootab arvuti katkenud ühendusega mängijat, enne kui tema üksused üle võtab. */
const TAKEOVER_MS = 60_000;
/** Mängu säilitamise aeg tundides: vaikimisi ööpäev, kõige rohkem 90 päeva. */
const DEFAULT_KEEP_H = 24, MAX_KEEP_H = 90 * 24;

/** Mängud, mida parajasti ei mängita: need ei ole mälus ega korduvalt kirjutatavas failis. */
export interface GameStore {
  put(code: string, name: string, expires: number, data: string): void;
  /** Mäng koodi järgi. `take` eemaldab selle hoidlast (mäng läheb tagasi mällu). */
  get(code: string): { expires: number; data: string } | null;
  take(code: string): void;
}

export interface RoomsOptions {
  tickMs?: number;
  sendEvery?: number;
  /** Kaust, kuhu mängude seis salvestatakse. Ilma selleta on mängud ainult mälus. */
  dataDir?: string;
  /** Salvestamise samm millisekundites. */
  saveMs?: number;
  /** Struktuuripuu (käsuõiguste arvutamiseks). */
  org?: () => OrgNode[];
  /** Operatsiooni stsenaarium andmebaasist. */
  loadOp?: (id: number) => Scenario;
  /** Mäng lõppes: tulemus andmebaasi. */
  onOver?: (name: string, data: object, code: string) => void;
  /** Seisvate ja aegunud mängude hoidla andmebaasis. */
  store?: GameStore;
}

/**
 * Mängutoad. Server on ainus, kes mängu arvutab: mängijad saadavad käske ja saavad tagasi
 * ainult oma poole vaate (viewFor), nii et vastase peidetud üksusi ei saa näha.
 */
export class Rooms {
  private rooms = new Map<string, Room>();
  private where = new WeakMap<WebSocket, { room: Room; player: Player }>();
  private org: () => OrgNode[];
  private timer: NodeJS.Timeout;
  private saveTimer: NodeJS.Timeout | null = null;
  private sendTick = 0;
  private tickMs: number;
  private sendEvery: number;
  private file: string | null;
  /** Kas mõni tuba kustutati pärast viimast salvestust. */
  private removed = false;

  constructor(private opts: RoomsOptions = {}) {
    this.tickMs = opts.tickMs ?? 100;
    this.sendEvery = opts.sendEvery ?? 3;
    this.org = opts.org ?? (() => []);
    this.file = opts.dataDir ? join(opts.dataDir, 'rooms.json') : null;
    if (opts.dataDir) {
      mkdirSync(opts.dataDir, { recursive: true });
      this.load();
      this.saveTimer = setInterval(() => this.save(), opts.saveMs ?? 10_000);
    }
    this.timer = setInterval(() => this.tick(), this.tickMs);
  }

  close() {
    clearInterval(this.timer);
    if (this.saveTimer) clearInterval(this.saveTimer);
  }

  /** Salvestab kohe (näiteks enne teenuse peatamist). */
  saveNow() { this.save(true); }

  /**
   * Kirjutab kõik mängutoad ühte faili: kõigepealt ajutisse faili ja siis ümbernimetamine,
   * et pooleli kirjutamise ajal toimunud restart ei rikuks eelmist salvestust.
   * Kirjutab ainult siis, kui midagi muutus, et kettale kirjutataks võimalikult vähe.
   */
  private save(force = false) {
    if (!this.file) return;
    const rooms = [...this.rooms.values()];
    if (!force && !this.removed && !rooms.some((r) => r.dirty)) return;
    const data = rooms.map((r) => this.dump(r));
    try {
      writeFileSync(this.file + '.tmp', JSON.stringify(data));
      renameSync(this.file + '.tmp', this.file);
      for (const r of rooms) r.dirty = false;
      this.removed = false;
    } catch (e) {
      console.error('Mängude salvestamine ebaõnnestus:', (e as Error).message);
    }
  }

  // --- Hoidla: mäng läheb mälust andmebaasi ja tuleb koodi peale tagasi ---

  private park(room: Room) {
    for (const p of room.players) { this.send(p.ws, { t: 'error', message: 'gameExpired' }); this.where.delete(p.ws); }
    try {
      this.opts.store?.put(room.code, room.game.scenario.name, room.expires, JSON.stringify(this.dump(room)));
    } catch (e) { return console.error('Mängu hoidlasse panek ebaõnnestus:', (e as Error).message); }
    this.rooms.delete(room.code); this.removed = true;
  }

  private find(code: string): Room | undefined {
    const live = this.rooms.get(code);
    if (live) return live;
    const kept = this.opts.store?.get(code);
    if (!kept) return undefined;
    if (kept.expires <= Date.now()) throw new Error('gameExpired');
    const room = this.revive({ ...JSON.parse(kept.data), expires: kept.expires });
    if (!room) return undefined;
    this.opts.store!.take(code);
    this.rooms.set(code, room);
    room.dirty = true;
    return room;
  }

  private dump(r: Room) { return { code: r.code, host: r.host, speed: r.speed, recorded: r.recorded, expires: r.expires, game: serializeGame(r.game) }; }

  private load() {
    if (!this.file) return;
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return; }
    if (!Array.isArray(raw)) return;
    for (const r of raw) { const room = this.revive(r); if (room) this.rooms.set(room.code, room); }
    if (this.rooms.size) console.log(`Taastasin ${this.rooms.size} pooleli mängu.`);
  }

  /** Salvestatud mäng tagasi toaks (pausil, ilma mängijateta). */
  private revive(r: any): Room | null {
    try {
      const code = String(r.code).toUpperCase();
      if (!/^[A-Z0-9]{4,6}$/.test(code)) return null;
      return {
        // vanemates salvestustes oli looja pool ('b'/'r'), siis juhib pausi ainult admin
        code, game: parseGame(r.game), host: typeof r.host === 'number' ? r.host : null, players: new Set(),
        paused: true, speed: typeof r.speed === 'number' && SPEEDS.includes(r.speed) ? r.speed : 1,
        acc: 0, emptySince: Date.now(), dirty: false, autoAt: null, jumpTo: null, recorded: r.recorded === true, expires: typeof r.expires === 'number' ? r.expires : Date.now() + DEFAULT_KEEP_H * 3600_000,
      };
    } catch (e) {
      console.error('Mängu taastamine ebaõnnestus:', (e as Error).message);
      return null;
    }
  }

  get size() { return this.rooms.size; }

  handle(ws: WebSocket, raw: string, account: Account) {
    let m: ClientMsg;
    try { m = JSON.parse(raw); } catch { return this.send(ws, { t: 'error', message: 'badMessage' }); }
    try {
      if (m.t === 'create') return this.create(ws, account, m, this.checkRole(m.role, account), m.ai, m.keepH);
      if (m.t === 'join') return this.join(ws, account, String(m.code || '').toUpperCase(), this.checkRole(m.role, account));
      const at = this.where.get(ws);
      if (!at) return this.send(ws, { t: 'error', message: 'notInGame' });
      const { room, player } = at;
      if (m.t === 'order') {
        const o = sanitizeOrder(m.order);
        if (!player.cmd.has(o.unitId)) return this.send(ws, { t: 'error', message: 'noCommand' });
        const u = room.game.units.find((x) => x.id === o.unitId);
        if (u && applyOrder(room.game, u.side, o)) {
          room.dirty = true;
          // jagunemisel tekkis või ühinemisel kadus üksus
          if (o.kind === 'split' || o.kind === 'merge') this.updateCommands(room);
        }
        return;
      }
      if (m.t === 'control') {
        if (typeof m.reveal === 'boolean' && account.admin) { room.game.reveal = m.reveal; room.dirty = true; this.broadcast(room); }
        if (!this.isHost(room, player)) return;
        if (typeof m.paused === 'boolean') { room.paused = m.paused; room.jumpTo = null; }
        if (typeof m.speed === 'number' && SPEEDS.includes(m.speed)) room.speed = m.speed;
        if (JUMP_MINUTES.includes(m.jump!) && this.ready(room) && !room.game.over) room.jumpTo = room.game.t + m.jump! * 60;
        room.dirty = true;
        this.broadcast(room);
      }
    } catch (e) {
      this.send(ws, { t: 'error', message: (e as Error).message || 'server' });
    }
  }

  /** Roll peab olema olemas struktuuris; admini rolli saab ainult admin-konto. */
  private checkRole(raw: unknown, account: Account): Role {
    const role = parseRole(raw);
    if (!role) throw new Error('chooseRole');
    if (role.kind === 'admin') { if (!account.admin) throw new Error('adminOnly'); return role; }
    if (!this.org().some((n) => n.id === role.node && n.side === role.side)) throw new Error('chooseRole');
    return role;
  }

  private isHost(room: Room, p: Player) { return p.role.kind === 'admin' || (room.host !== null && room.host === p.account.id); }

  private peers(room: Room): Peers {
    const c: Peers = { b: 0, r: 0, a: 0 };
    for (const p of room.players) c[p.role.kind === 'admin' ? 'a' : p.role.side]++;
    if (room.game.ai.length) c.ai = room.game.ai[0];
    return c;
  }

  /** Kas mäng saab käia: mõlemal poolel on keegi (mängija või arvuti) või admin jälgib. */
  private ready(room: Room) {
    const c = this.peers(room);
    return c.a > 0 || (['b', 'r'] as Side[]).every((s) => c[s] > 0 || room.game.ai.includes(s)) && c.b + c.r > 0;
  }

  /**
   * Oma poole üksusi, mida ükski ühendatud mängija ei juhi, juhib arvuti (kui see on mängus lubatud).
   * Admini juhtimine ei loe: tema käsk peatab arvuti juhtimise selle üksuse üle ajutiselt.
   */
  private updateAuto(room: Room) {
    room.autoAt = null;
    const g = room.game;
    const led = new Set<string>();
    for (const p of room.players) if (p.role.kind !== 'admin') for (const id of p.cmd) led.add(id);
    g.auto = g.scenario.friendlyAi ? g.units.filter((u) => !g.ai.includes(u.side) && !led.has(u.id)).map((u) => u.id) : [];
    room.dirty = true;
  }

  /** Arvutab ühe mängu mängijate käsuõigused uuesti ja saadab need laiali. */
  private updateCommands(room: Room) {
    for (const p of room.players) {
      p.cmd = new Set(commandable(this.org(), p.role, room.game.units));
      this.send(p.ws, { t: 'cmd', cmd: [...p.cmd] });
    }
  }

  /** Struktuur muutus: arvuta kõigi mängijate käsuõigused ümber. */
  refreshCommands() {
    for (const room of this.rooms.values()) this.updateCommands(room);
    for (const room of this.rooms.values()) if (room.players.size) this.updateAuto(room);
  }

  leave(ws: WebSocket) {
    const at = this.where.get(ws);
    if (!at) return;
    const { room, player } = at;
    this.where.delete(ws);
    room.players.delete(player);
    // kui ühel poolel ei ole enam kedagi (ja admin ei jälgi), läheb mäng pausile
    if (!this.ready(room)) room.paused = true;
    room.autoAt = Date.now() + TAKEOVER_MS;
    if (!room.players.size) room.emptySince = Date.now();
    this.sendPeers(room);
    this.broadcast(room);
  }

  private addPlayer(ws: WebSocket, account: Account, room: Room, role: Role): Player {
    this.leave(ws);
    // arvuti juhitavale poolele mängijad ei tule
    if (role.kind === 'side' && room.game.ai.includes(role.side)) throw new Error('aiSide');
    const p: Player = { ws, account, role, cmd: new Set(commandable(this.org(), role, room.game.units)), seen: 0, last: '' };
    room.players.add(p);
    this.updateAuto(room);
    room.emptySince = null;
    this.where.set(ws, { room, player: p });
    return p;
  }

  private create(ws: WebSocket, account: Account, from: { scenario?: unknown; op?: number }, role: Role, ai?: Side, keepH?: number) {
    const fromOp = 'op' in from;
    if (fromOp && !this.opts.loadOp) throw new Error('noOp');
    const scenario = fromOp ? this.opts.loadOp!(Number(from.op)) : parseScenario(from.scenario);
    if (ai !== undefined && ((ai !== 'b' && ai !== 'r') || (role.kind === 'side' && role.side === ai))) throw new Error('badMessage');
    let code = '';
    do code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    while (this.rooms.has(code) || this.opts.store?.get(code));
    const room: Room = {
      code, game: createGame(scenario, ai ? [ai] : []), host: account.id, players: new Set(),
      paused: true, speed: 1, acc: 0, emptySince: null, dirty: true, autoAt: null, jumpTo: null, recorded: false,
      expires: Date.now() + Math.max(1, Math.min(MAX_KEEP_H, Number.isFinite(keepH) ? Number(keepH) : DEFAULT_KEEP_H)) * 3600_000,
    };
    this.rooms.set(code, room);
    const p = this.addPlayer(ws, account, room, role);
    // operatsiooni puhul ei tohi looja vastase plaani näha, seega saab ta ainult oma poole osa
    if (fromOp) this.sendJoined(room, p); else this.send(ws, { t: 'created', code, role, cmd: [...p.cmd] });
    this.sendPeers(room);
    this.broadcast(room);
  }

  /** Liitumine koodiga valitud rollis. Sama rolli saab võtta ka pärast ühenduse katkemist. */
  private join(ws: WebSocket, account: Account, code: string, role: Role) {
    const room = this.find(code);
    if (!room) throw new Error('noGame');
    const p = this.addPlayer(ws, account, room, role);
    this.sendJoined(room, p);
    this.sendPeers(room);
    this.broadcast(room);
  }

  /** Mängu andmed liitujale. Vastase plaani (algpaigutust, marsruute, käsku) ei saadeta, muidu paljastaks see udu. */
  private sendJoined(room: Room, p: Player) {
    const all = room.game.scenario;
    const scenario = p.role.kind === 'admin' ? all : scenarioForSide(all, p.role.side);
    this.send(p.ws, { t: 'joined', code: room.code, role: p.role, host: this.isHost(room, p), scenario: serializeScenario(scenario), cmd: [...p.cmd] });
  }

  /** Lõppenud mängu tulemus läheb andmebaasi üks kord, ka siis, kui server vahepeal taaskäivitub. */
  private record(room: Room) {
    const g = room.game;
    if (!g.over || room.recorded) return;
    room.recorded = true; room.dirty = true;
    const players = [...room.players].map((p) => ({ name: p.account.username, side: p.role.kind === 'admin' ? 'a' : p.role.side }));
    try {
      this.opts.onOver?.(g.scenario.name, { winner: g.over.winner, reason: g.over.reason, minutes: Math.round(g.t / 60), ai: g.ai, players, summary: viewAll(g, g.eventN).summary }, room.code);
    } catch (e) { console.error('Tulemuse salvestamine ebaõnnestus:', (e as Error).message); }
  }

  private sendPeers(room: Room) {
    const peers = this.peers(room);
    for (const p of room.players) this.send(p.ws, { t: 'peers', peers });
  }

  private tick() {
    const now = Date.now();
    this.sendTick = (this.sendTick + 1) % this.sendEvery;
    for (const room of this.rooms.values()) {
      // aegunud mäng suletakse, 2 tundi tühjana seisnud mäng pannakse hoidlasse (sealt saab sama koodiga jätkata)
      if (now >= room.expires || (room.emptySince && now - room.emptySince > 2 * 60 * 60_000)) { this.park(room); continue; }
      if (room.autoAt !== null && now >= room.autoAt) this.updateAuto(room);
      if (room.jumpTo !== null) {
        // hüpe arvutatakse jupiti; peatub sihtajal, olulise sündmuse peale või kui mängijad lahkuvad, ja jääb pausile
        const human = (['b', 'r'] as Side[]).filter((s) => !room.game.ai.includes(s));
        if (!this.ready(room) || jump(room.game, room.jumpTo, human)) { room.jumpTo = null; room.paused = true; room.acc = 0; this.record(room); }
        room.dirty = true;
      } else if (!room.paused && this.ready(room) && !room.game.over) {
        room.acc += (this.tickMs / 1000) * room.speed;
        let n = 0;
        while (room.acc >= TICK && n++ < 200) { step(room.game, TICK); room.acc -= TICK; room.dirty = true; }
        this.record(room);
      }
      if (this.sendTick === 0) this.broadcast(room);
    }
  }

  /**
   * Iga pool saab oma vaate (udu), admin näeb kõike. Samas seisus mängijatele arvutatakse vaade üks kord.
   * Ettekandeid saadetakse iga mängijale üks kord ja muutumatut seisu (näiteks pausi ajal) uuesti ei saadeta.
   */
  private broadcast(room: Room) {
    if (!room.players.size) return;
    const views = new Map<string, string>();
    for (const p of room.players) {
      if (p.ws.readyState !== WebSocket.OPEN) continue;
      const k = (p.role.kind === 'admin' ? 'a' : p.role.side) + p.seen;
      let msg = views.get(k);
      if (!msg) {
        const view = p.role.kind === 'admin' ? viewAll(room.game, p.seen) : viewFor(room.game, p.role.side, p.seen);
        msg = encode({ t: 'state', view, paused: room.paused, speed: room.speed, ...(room.jumpTo !== null ? { jumping: true } : {}) });
        views.set(k, msg);
      }
      p.seen = room.game.eventN;
      if (msg === p.last) continue;
      p.last = msg;
      p.ws.send(msg);
    }
  }

  private send(ws: WebSocket, m: ServerMsg) {
    // numbrid ümardatakse meetri täpsusele, et andmemaht jääks väikeseks
    // (ainult mänguseisus, stsenaariumi kraadid peavad jääma täpseks)
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(encode(m));
  }
}

function encode(m: ServerMsg) {
  return m.t === 'state' ? JSON.stringify(m, (k, v) => (k !== 'speed' && typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v)) : JSON.stringify(m);
}

function sanitizeOrder(o: Order): Order {
  const id = String(o?.unitId ?? '').slice(0, 64);
  if (o?.kind === 'stop') return { kind: 'stop', unitId: id };
  if (o?.kind === 'dig') {
    if (o.level !== 1 && o.level !== 2 && o.level !== 3) throw new Error('badOrder');
    return { kind: 'dig', unitId: id, level: o.level };
  }
  if (o?.kind === 'drop') return { kind: 'drop', unitId: id };
  if ((o?.kind === 'fpv' || o?.kind === 'isr') && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: o.kind, unitId: id, to: [o.to[0], o.to[1]] };
  }
  if (o?.kind === 'split' || o?.kind === 'merge') return { kind: o.kind, unitId: id };
  if (o?.kind === 'smoke') return { kind: 'smoke', unitId: id };
  if (o?.kind === 'roe') {
    if (o.roe !== 'free' && o.roe !== 'return' && o.roe !== 'hold') throw new Error('badOrder');
    return { kind: 'roe', unitId: id, roe: o.roe };
  }
  if (o?.kind === 'pace') {
    if (o.pace !== 'fast' && o.pace !== 'normal' && o.pace !== 'stealth') throw new Error('badOrder');
    return { kind: 'pace', unitId: id, pace: o.pace };
  }
  if (o?.kind === 'mode') {
    if (!MODES.includes(o.mode)) throw new Error('badOrder');
    return { kind: 'mode', unitId: id, mode: o.mode };
  }
  if (o?.kind === 'fire' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'fire', unitId: id, to: [o.to[0], o.to[1]], shell: o.shell === 'smoke' ? 'smoke' : 'he' };
  }
  if (o?.kind === 'fireTask') return { kind: 'fireTask', unitId: id, task: String(o.task ?? '').slice(0, 64) };
  if (o?.kind === 'move' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'move', unitId: id, to: [o.to[0], o.to[1]], append: !!o.append };
  }
  throw new Error('badOrder');
}

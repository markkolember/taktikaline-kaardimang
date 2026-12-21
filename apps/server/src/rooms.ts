import { WebSocket } from 'ws';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  TICK, applyOrder, commandable, createGame, parseGame, parseRole, parseScenario, serializeGame, serializeScenario, step, viewAll, viewFor,
  type GameState, type Order, type OrgNode, type Role, type Side,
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
}

const SPEEDS = [1, 2, 4, 8, 16, 32];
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

  constructor(opts: RoomsOptions = {}) {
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
    const data = rooms.map((r) => ({ code: r.code, host: r.host, speed: r.speed, game: serializeGame(r.game) }));
    try {
      writeFileSync(this.file + '.tmp', JSON.stringify(data));
      renameSync(this.file + '.tmp', this.file);
      for (const r of rooms) r.dirty = false;
      this.removed = false;
    } catch (e) {
      console.error('Mängude salvestamine ebaõnnestus:', (e as Error).message);
    }
  }

  private load() {
    if (!this.file) return;
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return; }
    if (!Array.isArray(raw)) return;
    for (const r of raw) {
      try {
        const code = String(r.code).toUpperCase();
        if (!/^[A-Z0-9]{4,6}$/.test(code)) continue;
        this.rooms.set(code, {
          // vanemates salvestustes oli looja pool ('b'/'r'), siis juhib pausi ainult admin
          code, game: parseGame(r.game), host: typeof r.host === 'number' ? r.host : null, players: new Set(),
          paused: true, speed: typeof r.speed === 'number' && SPEEDS.includes(r.speed) ? r.speed : 1,
          acc: 0, emptySince: Date.now(), dirty: false,
        });
      } catch (e) {
        console.error('Mängu taastamine ebaõnnestus:', (e as Error).message);
      }
    }
    if (this.rooms.size) console.log(`Taastasin ${this.rooms.size} pooleli mängu.`);
  }

  get size() { return this.rooms.size; }

  handle(ws: WebSocket, raw: string, account: Account) {
    let m: ClientMsg;
    try { m = JSON.parse(raw); } catch { return this.send(ws, { t: 'error', message: 'badMessage' }); }
    try {
      if (m.t === 'create') return this.create(ws, account, m.scenario, this.checkRole(m.role, account));
      if (m.t === 'join') return this.join(ws, account, String(m.code || '').toUpperCase(), this.checkRole(m.role, account));
      const at = this.where.get(ws);
      if (!at) return this.send(ws, { t: 'error', message: 'notInGame' });
      const { room, player } = at;
      if (m.t === 'order') {
        const o = sanitizeOrder(m.order);
        if (!player.cmd.has(o.unitId)) return this.send(ws, { t: 'error', message: 'noCommand' });
        const u = room.game.units.find((x) => x.id === o.unitId);
        if (u) room.dirty = applyOrder(room.game, u.side, o) || room.dirty;
        return;
      }
      if (m.t === 'control') {
        if (!this.isHost(room, player)) return;
        if (typeof m.paused === 'boolean') room.paused = m.paused;
        if (typeof m.speed === 'number' && SPEEDS.includes(m.speed)) room.speed = m.speed;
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
    return c;
  }

  /** Struktuur muutus: arvuta kõigi mängijate käsuõigused ümber. */
  refreshCommands() {
    for (const room of this.rooms.values()) for (const p of room.players) {
      p.cmd = new Set(commandable(this.org(), p.role, room.game.units));
      this.send(p.ws, { t: 'cmd', cmd: [...p.cmd] });
    }
  }

  leave(ws: WebSocket) {
    const at = this.where.get(ws);
    if (!at) return;
    const { room, player } = at;
    this.where.delete(ws);
    room.players.delete(player);
    const c = this.peers(room);
    // kui ühel poolel ei ole enam kedagi (ja admin ei jälgi), läheb mäng pausile
    if (!c.a && (!c.b || !c.r)) room.paused = true;
    if (!room.players.size) room.emptySince = Date.now();
    this.sendPeers(room);
    this.broadcast(room);
  }

  private addPlayer(ws: WebSocket, account: Account, room: Room, role: Role): Player {
    this.leave(ws);
    const p: Player = { ws, account, role, cmd: new Set(commandable(this.org(), role, room.game.units)) };
    room.players.add(p);
    room.emptySince = null;
    this.where.set(ws, { room, player: p });
    return p;
  }

  private create(ws: WebSocket, account: Account, file: unknown, role: Role) {
    const scenario = parseScenario(file);
    let code = '';
    do code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = {
      code, game: createGame(scenario), host: account.id, players: new Set(),
      paused: true, speed: 1, acc: 0, emptySince: null, dirty: true,
    };
    this.rooms.set(code, room);
    const p = this.addPlayer(ws, account, room, role);
    this.send(ws, { t: 'created', code, role, cmd: [...p.cmd] });
    this.sendPeers(room);
    this.broadcast(room);
  }

  /** Liitumine koodiga valitud rollis. Sama rolli saab võtta ka pärast ühenduse katkemist. */
  private join(ws: WebSocket, account: Account, code: string, role: Role) {
    const room = this.rooms.get(code);
    if (!room) throw new Error('noGame');
    const p = this.addPlayer(ws, account, room, role);
    this.send(ws, { t: 'joined', code, role, host: this.isHost(room, p), scenario: serializeScenario(room.game.scenario), cmd: [...p.cmd] });
    this.sendPeers(room);
    this.broadcast(room);
  }

  private sendPeers(room: Room) {
    const peers = this.peers(room);
    for (const p of room.players) this.send(p.ws, { t: 'peers', peers });
  }

  private tick() {
    const now = Date.now();
    this.sendTick = (this.sendTick + 1) % this.sendEvery;
    for (const room of this.rooms.values()) {
      // tühi tuba kustutatakse 2 tunni pärast (serveri restartideks jääb aega tagasi tulla)
      if (room.emptySince && now - room.emptySince > 2 * 60 * 60_000) { this.rooms.delete(room.code); this.removed = true; continue; }
      const c = this.peers(room);
      if (!room.paused && (c.a || (c.b && c.r)) && !room.game.over) {
        room.acc += (this.tickMs / 1000) * room.speed;
        let n = 0;
        while (room.acc >= TICK && n++ < 200) { step(room.game, TICK); room.acc -= TICK; room.dirty = true; }
      }
      if (this.sendTick === 0) this.broadcast(room);
    }
  }

  /** Iga pool saab oma vaate (udu), admin näeb kõike. Vaade arvutatakse poole kohta üks kord. */
  private broadcast(room: Room) {
    if (!room.players.size) return;
    const views = new Map<string, string>();
    for (const p of room.players) {
      const k = p.role.kind === 'admin' ? 'a' : p.role.side;
      let msg = views.get(k);
      if (!msg) {
        const view = k === 'a' ? viewAll(room.game) : viewFor(room.game, k as Side);
        msg = encode({ t: 'state', view, paused: room.paused, speed: room.speed });
        views.set(k, msg);
      }
      if (p.ws.readyState === WebSocket.OPEN) p.ws.send(msg);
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
  return m.t === 'state' ? JSON.stringify(m, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v)) : JSON.stringify(m);
}

function sanitizeOrder(o: Order): Order {
  const id = String(o?.unitId ?? '').slice(0, 64);
  if (o?.kind === 'stop') return { kind: 'stop', unitId: id };
  if (o?.kind === 'smoke') return { kind: 'smoke', unitId: id };
  if (o?.kind === 'roe') {
    if (o.roe !== 'free' && o.roe !== 'return' && o.roe !== 'hold') throw new Error('badOrder');
    return { kind: 'roe', unitId: id, roe: o.roe };
  }
  if (o?.kind === 'move' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'move', unitId: id, to: [o.to[0], o.to[1]], append: !!o.append };
  }
  throw new Error('badOrder');
}

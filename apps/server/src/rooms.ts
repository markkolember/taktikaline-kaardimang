import { WebSocket } from 'ws';
import {
  TICK, applyOrder, createGame, otherSide, parseScenario, serializeScenario, step, viewFor,
  type GameState, type Order, type Side,
} from '@tkm/engine';
import type { ClientMsg, ServerMsg } from './protocol.js';

const SPEEDS = [1, 2, 4, 8, 16, 32];
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface Room {
  code: string;
  game: GameState;
  host: Side;
  players: Partial<Record<Side, WebSocket>>;
  paused: boolean;
  speed: number;
  acc: number;
  emptySince: number | null;
}

/**
 * Mängutoad. Server on ainus, kes mängu arvutab: mängijad saadavad käske ja saavad tagasi
 * ainult oma poole vaate (viewFor), nii et vastase peidetud üksusi ei saa näha.
 */
export class Rooms {
  private rooms = new Map<string, Room>();
  private where = new WeakMap<WebSocket, { room: Room; side: Side }>();
  private timer: NodeJS.Timeout;
  private sendTick = 0;

  constructor(private tickMs = 100, private sendEvery = 3) {
    this.timer = setInterval(() => this.tick(), tickMs);
  }

  close() { clearInterval(this.timer); }

  get size() { return this.rooms.size; }

  handle(ws: WebSocket, raw: string) {
    let m: ClientMsg;
    try { m = JSON.parse(raw); } catch { return this.send(ws, { t: 'error', message: 'Vigane sõnum' }); }
    try {
      if (m.t === 'create') return this.create(ws, m.scenario, m.side);
      if (m.t === 'join') return this.join(ws, String(m.code || '').toUpperCase());
      const at = this.where.get(ws);
      if (!at) return this.send(ws, { t: 'error', message: 'Sa ei ole mängus' });
      if (m.t === 'order') return void applyOrder(at.room.game, at.side, sanitizeOrder(m.order));
      if (m.t === 'control') {
        if (at.side !== at.room.host) return;
        if (typeof m.paused === 'boolean') at.room.paused = m.paused;
        if (typeof m.speed === 'number' && SPEEDS.includes(m.speed)) at.room.speed = m.speed;
        this.broadcast(at.room);
      }
    } catch (e) {
      this.send(ws, { t: 'error', message: (e as Error).message || 'Viga' });
    }
  }

  leave(ws: WebSocket) {
    const at = this.where.get(ws);
    if (!at) return;
    this.where.delete(ws);
    if (at.room.players[at.side] === ws) delete at.room.players[at.side];
    at.room.paused = true;
    const other = at.room.players[otherSide(at.side)];
    if (other) this.send(other, { t: 'peer', connected: false });
    if (!at.room.players.b && !at.room.players.r) at.room.emptySince = Date.now();
    this.broadcast(at.room);
  }

  private create(ws: WebSocket, file: unknown, side: Side) {
    if (side !== 'b' && side !== 'r') throw new Error('Vali pool');
    this.leave(ws);
    const scenario = parseScenario(file);
    let code = '';
    do code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = {
      code, game: createGame(scenario), host: side, players: { [side]: ws },
      paused: true, speed: 1, acc: 0, emptySince: null,
    };
    this.rooms.set(code, room);
    this.where.set(ws, { room, side });
    this.send(ws, { t: 'created', code, side });
    this.broadcast(room);
  }

  private join(ws: WebSocket, code: string) {
    const room = this.rooms.get(code);
    if (!room) throw new Error('Sellise koodiga mängu ei ole');
    const side = !room.players.b ? 'b' : !room.players.r ? 'r' : null;
    if (!side) throw new Error('Mängus on juba kaks mängijat');
    this.leave(ws);
    room.players[side] = ws;
    room.emptySince = null;
    this.where.set(ws, { room, side });
    this.send(ws, { t: 'joined', code, side, scenario: serializeScenario(room.game.scenario) });
    const other = room.players[otherSide(side)];
    if (other) {
      this.send(other, { t: 'peer', connected: true });
      this.send(ws, { t: 'peer', connected: true });
    }
    this.broadcast(room);
  }

  private tick() {
    const now = Date.now();
    this.sendTick = (this.sendTick + 1) % this.sendEvery;
    for (const room of this.rooms.values()) {
      if (room.emptySince && now - room.emptySince > 15 * 60_000) { this.rooms.delete(room.code); continue; }
      const both = room.players.b && room.players.r;
      if (!room.paused && both && !room.game.over) {
        room.acc += (this.tickMs / 1000) * room.speed;
        let n = 0;
        while (room.acc >= TICK && n++ < 200) { step(room.game, TICK); room.acc -= TICK; }
      }
      if (this.sendTick === 0) this.broadcast(room);
    }
  }

  private broadcast(room: Room) {
    for (const side of ['b', 'r'] as Side[]) {
      const ws = room.players[side];
      if (ws) this.send(ws, { t: 'state', view: viewFor(room.game, side), paused: room.paused, speed: room.speed });
    }
  }

  private send(ws: WebSocket, m: ServerMsg) {
    // numbrid ümardatakse meetri täpsusele, et andmemaht jääks väikeseks
    // (ainult mänguseisus, stsenaariumi kraadid peavad jääma täpseks)
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(m.t === 'state' ? JSON.stringify(m, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v)) : JSON.stringify(m));
  }
}

function sanitizeOrder(o: Order): Order {
  const id = String(o?.unitId ?? '').slice(0, 64);
  if (o?.kind === 'stop') return { kind: 'stop', unitId: id };
  if (o?.kind === 'smoke') return { kind: 'smoke', unitId: id };
  if (o?.kind === 'roe') {
    if (o.roe !== 'free' && o.roe !== 'return' && o.roe !== 'hold') throw new Error('Vigane tulereegel');
    return { kind: 'roe', unitId: id, roe: o.roe };
  }
  if (o?.kind === 'move' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'move', unitId: id, to: [o.to[0], o.to[1]], append: !!o.append };
  }
  throw new Error('Vigane käsk');
}

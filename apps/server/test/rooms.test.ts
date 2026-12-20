import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { Rooms } from '../src/rooms.js';
import type { ServerMsg } from '../src/protocol.js';

const scenario: Scenario = {
  id: 's', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000,
  terrain: flatTerrain(5000, 3000, 25), durationMin: 30, seed: 1,
  objectives: [{ id: 'o', name: 'Küla', x: 2500, y: 1500, value: 10 }],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] },
    { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] },
  ],
};

let http: Server, rooms: Rooms, url = '';
beforeAll(async () => {
  http = createServer();
  rooms = new Rooms(20, 1);
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws) => {
    ws.on('message', (d) => rooms.handle(ws, d.toString()));
    ws.on('close', () => rooms.leave(ws));
  });
  await new Promise<void>((r) => http.listen(0, r));
  url = `ws://127.0.0.1:${(http.address() as any).port}`;
});
afterAll(() => { rooms.close(); http.close(); });

function client() {
  const ws = new WebSocket(url);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  const wait = async (pred: (m: ServerMsg) => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = inbox.find(pred);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('ootasin sõnumit liiga kaua');
  };
  const open = new Promise((r) => ws.on('open', r));
  return { ws, inbox, wait, open, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

describe('kahe arvuti mäng', () => {
  it('loob mängu, teine liitub, käsud liigutavad ainult oma üksust ja udu kehtib', async () => {
    const a = client(), b = client();
    await Promise.all([a.open, b.open]);
    a.send({ t: 'create', scenario: serializeScenario(scenario), side: 'b' });
    const created = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    b.send({ t: 'join', code: created.code.toLowerCase() });
    const joined = (await b.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(joined.side).toBe('r');
    expect(joined.scenario.units).toHaveLength(2);

    // punane ei tohi juhtida sinist üksust
    b.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [0, 3000] } });
    // ainult looja juhib pausi ja kiirust
    b.send({ t: 'control', paused: false });
    await new Promise((r) => setTimeout(r, 100));
    const lastA = () => [...a.inbox].reverse().find((m) => m.t === 'state') as Extract<ServerMsg, { t: 'state' }>;
    expect(lastA().paused).toBe(true);

    a.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [800, 300] } });
    a.send({ t: 'control', paused: false, speed: 32 });
    await new Promise((r) => setTimeout(r, 400));
    const st = lastA();
    expect(st.paused).toBe(false);
    const me = st.view.units.find((u) => u.id === 'b1')!;
    expect(me.x).toBeGreaterThan(300);
    expect(me.y).toBeLessThan(400); // punase käsk (lõunasse) jäi täitmata
    // vastane on 5 km kaugusel, seda ei tohi näha
    expect(st.view.units.some((u) => u.side === 'r')).toBe(false);

    b.ws.close();
    await a.wait((m) => m.t === 'peer' && !m.connected);
    a.ws.close();
  });

  it('vale kood annab vea', async () => {
    const c = client();
    await c.open;
    c.send({ t: 'join', code: 'ZZZZ' });
    const e = await c.wait((m) => m.t === 'error');
    expect((e as any).message).toMatch(/koodiga/);
    c.ws.close();
  });
});

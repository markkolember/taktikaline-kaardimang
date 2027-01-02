import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { defaultOrg, flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { Rooms } from '../src/rooms.js';
import type { ServerMsg } from '../src/protocol.js';

const scenario: Scenario = {
  id: 's', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000,
  terrain: flatTerrain(5000, 3000, 25), durationMin: 30, seed: 1,
  graphics: [{ id: 'gb', gtype: 't_screen', color: 'b', label: '', pts: [[1, 1], [500, 1]] }],
  objectives: [{ id: 'o', name: 'Küla', x: 2500, y: 1500, value: 10 }],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [], org: 'b.1.1.1' },
    { id: 'b2', side: 'b', type: 'inf', name: 'Sinine 2', x: 400, y: 300, route: [], org: 'b.1.1.2' },
    { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] },
  ],
};

const ORG = defaultOrg();
const org = () => ORG;
const ALICE = { id: 1, username: 'alice', admin: false };
const BOB = { id: 2, username: 'bob', admin: false };
const CAROL = { id: 4, username: 'carol', admin: false };
const ADMIN = { id: 3, username: 'boss', admin: true };
// testis tuvastatakse konto URL-i järgi (päris serveris küpsise järgi)
const ACCOUNTS: Record<string, typeof ALICE> = { alice: ALICE, bob: BOB, carol: CAROL, boss: ADMIN };
const who = (req: { url?: string }) => ACCOUNTS[new URL(req.url || '/', 'http://x').searchParams.get('u') || 'alice'];
const blueSquad = { kind: 'side', side: 'b', node: 'b.1.1.1.1' }; // 1. jao jaoülem
const blueRifle = { kind: 'side', side: 'b', node: 'b.1.1.1.5' }; // laskur
const redBn = { kind: 'side', side: 'r', node: 'r' };

let http: Server, rooms: Rooms, url = '';
beforeAll(async () => {
  http = createServer();
  rooms = new Rooms({ tickMs: 20, sendEvery: 1, org });
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws, req) => {
    const acc = who(req);
    ws.on('message', (d) => rooms.handle(ws, d.toString(), acc));
    ws.on('close', () => rooms.leave(ws));
  });
  await new Promise<void>((r) => http.listen(0, r));
  url = `ws://127.0.0.1:${(http.address() as any).port}`;
});
afterAll(() => { rooms.close(); http.close(); });

function client(u = 'alice') {
  const ws = new WebSocket(`${url}/?u=${u}`);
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
  // õigused liiguvad: jao liige juhib jagu, jaoülema liitumisel lähevad need talle ja lahkumisel tulevad tagasi
  it('kuulipildur juhib jagu, kuni jaoülem on mängust väljas', async () => {
    const a = client('alice'), b = client('bob');
    await Promise.all([a.open, b.open]);
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: { ...blueSquad, node: `${(blueSquad as any).node.split('.').slice(0, 4).join('.')}.3` } });
    const made = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    expect(made.cmd).toEqual(['b1']);
    b.send({ t: 'join', code: made.code, role: blueSquad });
    expect(((await b.wait((m) => m.t === 'joined')) as any).cmd).toEqual(['b1']);
    await a.wait((m) => m.t === 'cmd' && m.cmd.length === 0);
    b.ws.close();
    await a.wait((m) => m.t === 'cmd' && m.cmd[0] === 'b1');
    a.ws.close();
  });
  it('arvuti arvuti vastu: admin vaatab, mäng käib kohe ja mõlemat poolt juhib arvuti; mängija seda alustada ei saa', async () => {
    const boss = client('boss'), a = client('alice');
    await Promise.all([boss.open, a.open]);
    boss.send({ t: 'create', scenario: serializeScenario(scenario), role: { kind: 'admin' }, ai: 'both' });
    const made = (await boss.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    const st = (await boss.wait((m) => m.t === 'state' && m.view.t > 5)) as Extract<ServerMsg, { t: 'state' }>;
    expect([st.paused, st.speed]).toEqual([false, 5]);
    const moving = (await boss.wait((m) => m.t === 'state' && (['b', 'r'] as const).every((s) => m.view.units.some((u) => u.side === s && u.path?.length)))) as Extract<ServerMsg, { t: 'state' }>;
    expect(moving.view.over).toBeFalsy();
    a.send({ t: 'join', code: made.code, role: blueSquad });
    await a.wait((m) => m.t === 'error' && m.message === 'aiSide');
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, ai: 'both' });
    await a.wait((m) => m.t === 'error' && m.message === 'badMessage');
    boss.ws.close(); a.ws.close();
  });
  it('uuesti mängimine salvestise hetkest: ainult see, kes salvestist avada tohib', async () => {
    const replay = { scenario, ai: ['r' as const], frames: [{ t: 0, m: scenario.units.map((u) => ({ id: u.id, side: u.side, type: u.type, name: u.name, strength: 8 })), u: scenario.units.map((u) => [u.id, u.x + 500, u.y, 80, 0, 50, 0, 0]), sb: [], sr: [], c: {}, p: [0, 0], k: [], b: [], s: [], e: [], f: [], wb: [], wr: [] }], over: null };
    const r = new Rooms({ tickMs: 5, sendEvery: 1, org, loadReplay: (acc, code) => (code === 'X' && acc.id === ALICE.id ? replay as any : null) });
    const say = (acc: typeof ALICE, m: object) => { const out: any[] = []; r.handle({ readyState: WebSocket.OPEN, send: (d: string) => out.push(JSON.parse(d)) } as unknown as WebSocket, JSON.stringify(m), acc); return out; };
    const out = say(ALICE, { t: 'create', replay: 'X', at: 0, role: blueSquad, ai: 'r' });
    const st = out.find((m) => m.t === 'state');
    expect(st.paused).toBe(true);
    // mängija näeb ainult oma poolt, ka stsenaariumis
    expect(st.view.units.map((u: any) => [u.id, u.x, u.hp])).toEqual([['b1', 800, 80], ['b2', 900, 80]]);
    expect(out.find((m) => m.t === 'joined').scenario.units.map((u: any) => u.id)).toEqual(['b1', 'b2']);
    expect(say(BOB, { t: 'create', replay: 'X', at: 0, role: redBn }).at(-1)).toMatchObject({ t: 'error', message: 'noAar' });
    expect(say(ALICE, { t: 'create', replay: 'X', at: 1e9, role: blueSquad }).at(-1)).toMatchObject({ t: 'error', message: 'badMessage' });
    r.close();
  });
  it('missioon lahingpaarile: paar eraldub, mängija juhib mõlemat osa ja vigast käsku ei võeta', async () => {
    const a = client('alice');
    await a.open;
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad });
    await a.wait((m) => m.t === 'created');
    a.send({ t: 'order', order: { kind: 'mission', unitId: 'b1', mission: 'recon', to: [600, 600], slots: [0, 1] } });
    expect(((await a.wait((m) => m.t === 'cmd')) as any).cmd.sort()).toEqual(['b1', 'b1~2']);
    a.send({ t: 'order', order: { kind: 'mission', unitId: 'b1', mission: 'vale' as any, to: [600, 600] } });
    await a.wait((m) => m.t === 'error' && m.message === 'badOrder');
    a.send({ t: 'order', order: { kind: 'stop', unitId: 'b1', slots: [-1] } });
    await a.wait((m) => m.t === 'error' && m.message === 'badOrder');
    a.ws.close();
  });
  it('loob mängu, teine liitub, käsuõigus on struktuuri järgi ja udu kehtib', async () => {
    const a = client('alice'), b = client('bob');
    await Promise.all([a.open, b.open]);
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad });
    const created = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    // jaoülem juhib ainult oma jagu (b1), mitte naaberjagu (b2)
    expect(created.cmd).toEqual(['b1']);
    b.send({ t: 'join', code: created.code.toLowerCase(), role: redBn });
    const joined = (await b.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(joined.role).toEqual(redBn);
    expect(joined.cmd).toEqual(['r1']);
    expect(joined.scenario.graphics).toEqual([]);
    // vastase algpaigutust liitujale ei saadeta
    expect(joined.scenario.units.map((u) => u.id)).toEqual(['r1']);

    // punane ei tohi juhtida sinist üksust
    b.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [0, 3000] } });
    await b.wait((m) => m.t === 'error' && m.message === 'noCommand');
    // ainult looja juhib pausi ja kiirust
    b.send({ t: 'control', paused: false });
    await new Promise((r) => setTimeout(r, 100));
    const lastA = () => [...a.inbox].reverse().find((m) => m.t === 'state') as Extract<ServerMsg, { t: 'state' }>;
    expect(lastA().paused).toBe(true);

    a.send({ t: 'order', order: { kind: 'move', unitId: 'b2', to: [400, 3000] } });
    a.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [800, 300] } });
    a.send({ t: 'control', paused: false, speed: 30 });
    await new Promise((r) => setTimeout(r, 400));
    const st = lastA();
    expect(st.paused).toBe(false);
    const me = st.view.units.find((u) => u.id === 'b1')!;
    expect(me.x).toBeGreaterThan(300);
    expect(me.y).toBeLessThan(400); // punase käsk (lõunasse) jäi täitmata
    expect(st.view.units.find((u) => u.id === 'b2')!.y).toBeLessThan(400); // naaberjagu ei liikunud
    // vastane on 5 km kaugusel, seda ei tohi näha
    expect(st.view.units.some((u) => u.side === 'r')).toBe(false);

    // laskur näeb oma poolt, aga ei käsuta kedagi
    const c = client('carol');
    await c.open;
    c.send({ t: 'join', code: created.code, role: blueRifle });
    const j2 = (await c.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(j2.cmd).toEqual([]);

    // admini rolli saab ainult admin-konto; admin näeb kõiki üksusi ja käsutab kõiki
    c.send({ t: 'join', code: created.code, role: { kind: 'admin' } });
    await c.wait((m) => m.t === 'error' && m.message === 'adminOnly');
    const d = client('boss');
    await d.open;
    d.send({ t: 'join', code: created.code, role: { kind: 'admin' } });
    const j3 = (await d.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(j3.cmd.sort()).toEqual(['b1', 'b2', 'r1']);
    expect(j3.host).toBe(true);
    const sa = (await d.wait((m) => m.t === 'state')) as Extract<ServerMsg, { t: 'state' }>;
    expect(sa.view.all).toBe(true);
    expect(sa.view.units).toHaveLength(3);

    c.ws.close(); d.ws.close();
    b.ws.close();
    await a.wait((m) => m.t === 'peers' && m.peers.r === 0);
    await new Promise((r) => setTimeout(r, 50));
    expect(lastA().paused).toBe(true); // punane pool tühi -> paus
    a.ws.close();
  });

  it('vale roll annab vea', async () => {
    const c = client();
    await c.open;
    c.send({ t: 'create', scenario: serializeScenario(scenario), role: { kind: 'side', side: 'b', node: 'r.1' } });
    await c.wait((m) => m.t === 'error' && m.message === 'chooseRole');
    c.ws.close();
  });

  it('vale kood annab vea', async () => {
    const c = client();
    await c.open;
    c.send({ t: 'join', code: 'ZZZZ', role: blueSquad });
    const e = await c.wait((m) => m.t === 'error');
    expect((e as any).message).toBe('noGame');
    c.ws.close();
  });
});

describe('mäng arvuti vastu serveris', () => {
  it('üks mängija mängib oma rollis, ülejäänud oma poole üksusi ja vastast juhib arvuti', async () => {
    const a = client('alice'), b = client('bob');
    await Promise.all([a.open, b.open]);
    a.send({ t: 'create', scenario: serializeScenario({ ...scenario, friendlyAi: true }), role: blueSquad, ai: 'b' });
    await a.wait((m) => m.t === 'error' && m.message === 'badMessage'); // enda poolt arvutile anda ei saa
    a.send({ t: 'create', scenario: serializeScenario({ ...scenario, friendlyAi: true }), role: blueSquad, ai: 'r' });
    const { code } = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    a.send({ t: 'control', paused: false, speed: 30 });
    await new Promise((r) => setTimeout(r, 500));
    const states = a.inbox.filter((m) => m.t === 'state') as Extract<ServerMsg, { t: 'state' }>[];
    const st = states.at(-1)!;
    expect(st.paused).toBe(false);
    const u = (id: string) => st.view.units.find((x) => x.id === id)!;
    expect(u('b1').x).toBe(300); // mängija üksus ootab käsku
    expect(u('b1').auto).toBe(false);
    expect(u('b2').auto).toBe(true);
    expect(u('b2').x).toBeGreaterThan(400); // arvuti viib naaberjao eesmärgile

    // iga ettekanne saadetakse üks kord
    const ns = states.flatMap((m) => m.view.events.map((e) => e.n));
    expect(new Set(ns).size).toBe(ns.length);

    b.send({ t: 'join', code, role: redBn });
    await b.wait((m) => m.t === 'error' && m.message === 'aiSide');
    // teine mängija võtab naaberjao arvutilt üle
    b.send({ t: 'join', code, role: { kind: 'side', side: 'b', node: 'b.1.1.2.1' } });
    const j = (await b.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(j.cmd).toEqual(['b2']);
    const sb = (await b.wait((m) => m.t === 'state')) as Extract<ServerMsg, { t: 'state' }>;
    expect(sb.view.units.find((x) => x.id === 'b2')!.auto).toBe(false);
    a.ws.close(); b.ws.close();
  });

  it('jagunenud jao uut meeskonda käsutab sama ülem, naaber mitte', async () => {
    const a = client('alice');
    await a.open;
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, ai: 'r' });
    await a.wait((m) => m.t === 'created');
    a.send({ t: 'order', order: { kind: 'split', unitId: 'b2' } });
    await a.wait((m) => m.t === 'error' && m.message === 'noCommand');
    a.send({ t: 'order', order: { kind: 'split', unitId: 'b1' } });
    await a.wait((m) => m.t === 'cmd' && m.cmd.includes('b1~2') && m.cmd.length === 2);
    a.send({ t: 'order', order: { kind: 'roe', unitId: 'b1~2', roe: 'hold' } });
    await a.wait((m) => m.t === 'state' && m.view.units.some((u) => u.id === 'b1~2' && u.roe === 'hold' && u.part?.of === 'b1'));
    a.send({ t: 'order', order: { kind: 'merge', unitId: 'b1~2' } });
    await a.wait((m) => m.t === 'cmd' && m.cmd.join() === 'b1');
    a.ws.close();
  });

  it('kaevumise ja drooni käsud kontrollitakse serveris', async () => {
    const a = client('alice');
    await a.open;
    const units = scenario.units.map((u) => (u.id === 'b1' ? { ...u, drones: { fpv: 1, isr: 1 } } : u));
    a.send({ t: 'create', scenario: serializeScenario({ ...scenario, units }), role: blueSquad, ai: 'r' });
    await a.wait((m) => m.t === 'created');
    a.send({ t: 'order', order: { kind: 'dig', unitId: 'b1', level: 9 as never } });
    await a.wait((m) => m.t === 'error' && m.message === 'badOrder');
    a.send({ t: 'order', order: { kind: 'dig', unitId: 'b1', level: 2 } });
    a.send({ t: 'order', order: { kind: 'isr', unitId: 'b1', to: [800, 300] } });
    await a.wait((m) => m.t === 'state' && m.view.units.some((u) => u.id === 'b1' && u.digTo === 2) && m.view.drones.some((d) => d.from === 'b1' && d.kind === 'isr'));
    a.ws.close();
  });

  it('udu saab välja lülitada ainult admin-konto', async () => {
    const a = client('alice'), d = client('boss');
    await Promise.all([a.open, d.open]);
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, ai: 'r' });
    const { code } = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    const enemy = () => { const m = a.inbox.filter((x) => x.t === 'state').at(-1) as Extract<ServerMsg, { t: 'state' }>; return m.view.units.find((u) => u.side === 'r'); };
    a.send({ t: 'control', vision: 'all' });
    await new Promise((r) => setTimeout(r, 100));
    expect(enemy()).toBeUndefined();
    d.send({ t: 'join', code, role: { kind: 'admin' } });
    d.send({ t: 'control', vision: 'all' });
    await a.wait((m) => m.t === 'state' && !!m.view.noFog);
    expect(enemy()).toMatchObject({ id: 'r1' });
    expect(enemy()!.path).toBeUndefined(); // vastase käske ei näidata
    a.ws.close(); d.ws.close();
  });

  it('pausi ajal samasugust seisu uuesti ei saadeta', async () => {
    const a = client('alice');
    await a.open;
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, ai: 'r' });
    await a.wait((m) => m.t === 'state');
    await new Promise((r) => setTimeout(r, 300));
    expect(a.inbox.filter((m) => m.t === 'state').length).toBeLessThanOrEqual(2);
    a.ws.close();
  });
});

// --- Aeg: murdarvuline kiirus ja hüpe, mis peatub olulise sündmuse peale ---
describe('ajakiirus ja ajahüpe', () => {
  it('kiirus 1,5 jõuab mängijani, hüpe jõuab sihtajani või peatub kontaktil, ja ainult looja saab hüpata', async () => {
    const a = client(), b = client('bob');
    await a.open; await b.open;
    const far = { ...scenario, durationMin: 200, terrain: flatTerrain(5000, 3000, 25) };
    a.send({ t: 'create', scenario: serializeScenario(far), role: { kind: 'side', side: 'b', node: 'b' } });
    const code = (await a.wait((m) => m.t === 'created') as any).code;
    b.send({ t: 'join', code, role: redBn });
    await b.wait((m) => m.t === 'joined');
    a.send({ t: 'control', speed: 1.5 });
    await a.wait((m) => m.t === 'state' && m.speed === 1.5);
    b.send({ t: 'control', jump: 60 });
    a.send({ t: 'control', jump: 60 });
    const done = await a.wait((m) => m.t === 'state' && !m.jumping && m.view.t >= 3600, 5000) as any;
    expect(done.paused).toBe(true);
    expect(done.view.t).toBe(3600);
    b.send({ t: 'order', order: { kind: 'move', unitId: 'r1', to: [900, 300] } });
    a.send({ t: 'control', jump: 120 });
    const hit = await a.wait((m) => m.t === 'state' && !m.jumping && m.view.t > 3600, 8000) as any;
    expect(hit.view.t).toBeLessThan(3600 + 7200);
    a.ws.close(); b.ws.close();
  }, 15_000);
});

describe('masina peale ja maha', () => {
  it('käsk käib võrgu kaudu, peal olev jagu jääb mängija alluvusse ja vastane peal olijaid ei näe', async () => {
    const a = client('alice'), b = client('bob');
    await Promise.all([a.open, b.open]);
    const units: Scenario['units'] = [
      { id: 'b1', side: 'b', type: 'inf', name: 'Jagu', x: 300, y: 300, route: [], org: 'b.1.1.1' },
      { id: 'v1', side: 'b', type: 'pasi', name: 'Pasi', x: 320, y: 300, route: [], org: 'b.1.1.1' },
      { id: 'r1', side: 'r', type: 'rec', name: 'Luure', x: 900, y: 300, route: [], roe: 'hold' },
    ];
    a.send({ t: 'create', scenario: serializeScenario({ ...scenario, id: 's2', units }), role: { kind: 'side', side: 'b', node: 'b' } });
    const { code } = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    b.send({ t: 'join', code, role: redBn });
    await b.wait((m) => m.t === 'joined');
    a.send({ t: 'order', order: { kind: 'mount', unitId: 'b1' } });
    const on = (m: ServerMsg) => m.t === 'state' && !!m.view.units.find((u) => u.id === 'v1')?.cargo?.length;
    await a.wait(on);
    await b.wait((m) => m.t === 'state');
    expect(JSON.stringify(b.inbox)).not.toMatch(/"cargo"/);
    const n = a.inbox.length;
    a.send({ t: 'order', order: { kind: 'dismount', unitId: 'v1' } });
    await a.wait((m) => a.inbox.indexOf(m) >= n && m.t === 'state' && m.view.units.some((u) => u.id === 'b1'));
    a.ws.close(); b.ws.close();
  });
  it('kindla masina peale minek ja „sõida siia ja jalastu“ jõuavad mängu', async () => {
    const a = client('alice');
    await a.open;
    const units: Scenario['units'] = [
      { id: 'b1', side: 'b', type: 'inf', name: 'Jagu', x: 300, y: 300, route: [], org: 'b.1.1.1' },
      { id: 'lahim', side: 'b', type: 'man', name: 'Lähim', x: 310, y: 300, route: [], org: 'b.1.1.2' },
      { id: 'v1', side: 'b', type: 'man', name: 'MAN', x: 350, y: 300, route: [], org: 'b.1.1.1', bags: true },
      { id: 'r1', side: 'r', type: 'rec', name: 'Luure', x: 4900, y: 2900, route: [], roe: 'hold' },
    ];
    a.send({ t: 'create', scenario: serializeScenario({ ...scenario, id: 's3', units }), role: { kind: 'side', side: 'b', node: 'b' } });
    await a.wait((m) => m.t === 'created');
    const car = (m: ServerMsg) => (m.t === 'state' ? m.view.units.find((u) => u.id === 'v1') : undefined);
    a.send({ t: 'order', order: { kind: 'mount', unitId: 'b1', on: 'v1' } });
    await a.wait((m) => !!car(m)?.cargo?.length && !!car(m)?.bags);
    a.send({ t: 'order', order: { kind: 'move', unitId: 'v1', to: [800, 300], drop: true } });
    await a.wait((m) => car(m)?.drop === true);
    a.ws.close();
  });
});

describe('mängu salvestamine', () => {
  it('pooleli mäng jätkub pärast serveri taaskäivitust ja mängija saab oma poole tagasi', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tkm-'));
    const h1 = createServer();
    const r1 = new Rooms({ tickMs: 20, sendEvery: 1, dataDir: dir, saveMs: 60_000, org });
    const w1 = new WebSocketServer({ server: h1 });
    w1.on('connection', (ws, req) => { const acc = who(req); ws.on('message', (d) => r1.handle(ws, d.toString(), acc)); ws.on('close', () => r1.leave(ws)); });
    await new Promise<void>((r) => h1.listen(0, r));
    url = `ws://127.0.0.1:${(h1.address() as any).port}`;
    const a = client('alice'), b = client('bob');
    await Promise.all([a.open, b.open]);
    a.send({ t: 'create', scenario: serializeScenario(scenario), role: redBn });
    const { code } = (await a.wait((m) => m.t === 'created')) as Extract<ServerMsg, { t: 'created' }>;
    b.send({ t: 'join', code, role: blueSquad });
    await b.wait((m) => m.t === 'joined');
    a.send({ t: 'order', order: { kind: 'move', unitId: 'r1', to: [4000, 2700] } });
    a.send({ t: 'control', paused: false, speed: 30 });
    await new Promise((r) => setTimeout(r, 300));
    const before = [...a.inbox].reverse().find((m) => m.t === 'state') as Extract<ServerMsg, { t: 'state' }>;
    r1.saveNow();
    r1.close(); a.ws.close(); b.ws.close(); h1.close();

    // "taaskäivitus": uus server samast kaustast
    const r2 = new Rooms({ tickMs: 20, sendEvery: 1, dataDir: dir, org });
    const h2 = createServer();
    const w2 = new WebSocketServer({ server: h2 });
    w2.on('connection', (ws, req) => { const acc = who(req); ws.on('message', (d) => r2.handle(ws, d.toString(), acc)); ws.on('close', () => r2.leave(ws)); });
    await new Promise<void>((r) => h2.listen(0, r));
    url = `ws://127.0.0.1:${(h2.address() as any).port}`;
    expect(r2.size).toBe(1);
    const c = client('alice');
    await c.open;
    c.send({ t: 'join', code, role: redBn });
    const j = (await c.wait((m) => m.t === 'joined')) as Extract<ServerMsg, { t: 'joined' }>;
    expect(j.role).toEqual(redBn);
    expect(j.host).toBe(true);
    const st = (await c.wait((m) => m.t === 'state')) as Extract<ServerMsg, { t: 'state' }>;
    expect(st.paused).toBe(true);
    expect(st.view.t).toBeGreaterThanOrEqual(before.view.t);
    expect(st.view.units.find((u) => u.id === 'r1')!.x).toBeLessThan(4700);
    c.ws.close(); r2.close(); h2.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

// --- Hoidla: seisev mäng tuleb koodiga tagasi, aegunud mängu ei saa avada ---
describe('aegumistähtaeg', () => {
  it('aegunud mäng suletakse ja jääb hoidlasse, kehtiv mäng jätkub', async () => {
    const kept = new Map<string, { expires: number; data: string }>();
    const r = new Rooms({ tickMs: 10, org, store: { put: (c, _n, expires, data) => { kept.set(c, { expires, data }); }, get: (c) => kept.get(c) ?? null, take: (c) => { kept.delete(c); } } });
    const out: any[] = [];
    const ws = { readyState: WebSocket.OPEN, send: (d: string) => out.push(JSON.parse(d)) } as unknown as WebSocket;
    const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((x) => setTimeout(x, 10)); };
    r.handle(ws, JSON.stringify({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, keepH: 1 }), ALICE);
    const code = out.find((m) => m.t === 'created').code, live = (r as any).rooms;
    r.leave(ws);
    live.get(code).emptySince = Date.now() - 3 * 3600_000;
    await until(() => !r.size);
    expect(kept.has(code)).toBe(true);
    r.handle(ws, JSON.stringify({ t: 'join', code, role: blueSquad }), ALICE);
    expect(out.at(-1).t).toBe('state');
    expect(kept.has(code)).toBe(false);
    live.get(code).expires = Date.now();
    await until(() => !r.size);
    expect(out.at(-1)).toEqual({ t: 'error', message: 'gameExpired' });
    r.handle(ws, JSON.stringify({ t: 'join', code, role: blueSquad }), ALICE);
    expect(out.at(-1).message).toBe('gameExpired');
    expect(kept.has(code)).toBe(true);
    r.close();
  });
});

// --- Admini töövahendid: enda vaade, korrektuurid pausi ajal, järgmine etapp ja salvestatud olukorrad ---
describe('admini vaade, korrektuurid ja salvestatud olukorrad', () => {
  const setup = () => {
    const saved: { owner: number; name: string; data: string }[] = [];
    const r = new Rooms({ tickMs: 5, sendEvery: 1, org, snaps: { put: (owner, name, _m, data) => { saved.push({ owner, name, data }); }, get: (id, owner, admin) => (saved[id] && (admin || saved[id].owner === owner) ? saved[id].data : null) } });
    const player = (acc: typeof ALICE) => {
      const out: any[] = [], ws = { readyState: WebSocket.OPEN, send: (d: string) => out.push(JSON.parse(d)) } as unknown as WebSocket;
      return { out, say: (m: object) => r.handle(ws, JSON.stringify(m), acc), last: (t: string) => out.filter((m) => m.t === t).at(-1), leave: () => r.leave(ws) };
    };
    return { r, player, saved };
  };
  const adminRole = { kind: 'admin' };

  it('admin näeb arvuti vastu mängides mõlemat poolt ja saab valida, mida ta ise näeb', () => {
    const { r, player } = setup(), a = player(ADMIN);
    a.say({ t: 'create', scenario: serializeScenario({ ...scenario, friendlyAi: true }), role: adminRole, ai: 'r' });
    expect(a.last('state').view.units.map((u: any) => u.id).sort()).toEqual(['b1', 'b2', 'r1']);
    expect(a.last('state').eye).toEqual({ vision: 'all', side: 'b' });
    // oma poolt juhib admin ise, mitte arvuti
    expect(a.last('state').view.units.some((u: any) => u.side === 'b' && u.auto)).toBe(false);
    a.say({ t: 'control', eye: { vision: 'seen', side: 'r' } });
    expect(a.last('state').view.units.map((u: any) => u.id)).toEqual(['r1']);
    expect(a.last('scene').scenario.graphics ?? []).toEqual([]);
    a.say({ t: 'control', eye: { vision: 'all', side: 'b' } });
    expect(a.last('scene').scenario.units).toHaveLength(3);
    // jõudude suhe kehtib kohe, vigane väärtus parandatakse
    expect(a.last('state').odds).toEqual({ need: 3, effect: 100 });
    a.say({ t: 'control', odds: { need: 50, effect: 150 } });
    expect(a.last('state').odds).toEqual({ need: 10, effect: 150 });
    r.close();
  });

  it('poole valinud admin näeb ja muudab ainult seda poolt, mängu juhina jälle mõlemat', () => {
    const { r, player } = setup(), a = player(ADMIN), b = player(ADMIN);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad });
    a.say({ t: 'control', eye: { vision: 'all', side: 'r' } });
    expect(JSON.stringify(a.out.slice(1))).not.toMatch(/Punane|"r1"/);
    expect(a.last('state').eye).toBeUndefined();
    a.say({ t: 'control', paused: true });
    a.say({ t: 'fix', fix: { unitId: 'r1', hp: 50 } });
    expect(a.last('error').message).toBe('adminOnly');
    a.say({ t: 'order', order: { kind: 'move', unitId: 'r1', to: [900, 900] } });
    expect(a.last('error').message).toBe('noCommand');
    // rollist välja: sama kood, uus roll
    b.say({ t: 'join', code: a.last('created').code, role: adminRole });
    a.leave();
    expect(b.last('state').eye).toEqual({ vision: 'all', side: 'b' });
    expect(b.last('state').view.units.map((u: any) => u.id).sort()).toEqual(['b1', 'b2', 'r1']);
    r.close();
  });

  it('mängu juhi õigust poole rollis annab server ainult admini kontole', () => {
    const { r, player } = setup(), a = player(ADMIN), c = player(ALICE);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, lead: true });
    expect(a.last('state').eye).toBeDefined();
    c.say({ t: 'join', code: a.last('created').code, role: blueSquad, lead: true });
    c.say({ t: 'control', eye: { vision: 'all', side: 'r' } });
    expect(c.last('state').eye).toBeUndefined();
    expect(JSON.stringify(c.out)).not.toMatch(/"r1"/);
    r.close();
  });

  it('mängija ei saa admini vaadet, korrektuuri ega järgmist etappi', () => {
    const { r, player } = setup(), a = player(ALICE);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad });
    a.say({ t: 'control', eye: { vision: 'all', side: 'r' } });
    expect(JSON.stringify(a.out)).not.toMatch(/Punane|"r1"/);
    expect(a.last('state').eye).toBeUndefined();
    a.say({ t: 'control', odds: { need: 1, effect: 0 } });
    expect(a.last('state').odds).toBeUndefined();
    expect([...(r as any).rooms.values()][0].game.scenario.odds).toEqual({ need: 3, effect: 100 });
    a.say({ t: 'fix', fix: { unitId: 'b1', hp: 50 } });
    expect(a.last('error').message).toBe('adminOnly');
    a.say({ t: 'control', next: true });
    expect(a.out.at(-1).message).toBe('adminOnly');
    r.close();
  });

  it('korrektuure saab teha ainult pausi ajal ja pärast seda mäng jätkub', () => {
    const { r, player } = setup(), a = player(ADMIN);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: adminRole });
    a.say({ t: 'control', paused: false });
    a.say({ t: 'fix', fix: { unitId: 'b1', hp: 50 } });
    expect(a.last('error').message).toBe('fixPause');
    a.say({ t: 'control', paused: true });
    a.say({ t: 'fix', fix: { unitId: 'b1', hp: 50, to: [900, 99999] } });
    expect(a.last('state').view.units.find((u: any) => u.id === 'b1')).toMatchObject({ hp: 50, x: 900, y: 3000 });
    a.say({ t: 'fix', fix: { unitId: 'b2', out: true } });
    expect(a.last('state').view.units.map((u: any) => u.id)).toEqual(['b1', 'r1']);
    // viimast üksust ei saa välja võtta: siis oleks lahing läbi
    a.say({ t: 'fix', fix: { unitId: 'r1', out: true } });
    expect(a.last('error').message).toBe('badFix');
    a.say({ t: 'control', paused: false });
    expect(a.last('state').paused).toBe(false);
    r.close();
  });

  it('üksuse annab ära selle ülem, enda alla võtab iga oma poole ülem, laskur ei saa', () => {
    const { r, player } = setup(), a = player(ALICE), b = player(BOB);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad });
    b.say({ t: 'join', code: a.last('created').code, role: { kind: 'side', side: 'b', node: 'b.1.1.2.1' } });
    b.say({ t: 'attach', attach: { unitId: 'b1', to: 'b.1.1.2' } });
    expect(b.last('error').message).toBe('noCommand');
    a.say({ t: 'attach', attach: { unitId: 'b1', to: 'b.1.1.2' } });
    expect([a.last('cmd').cmd, b.last('cmd').cmd]).toEqual([[], ['b1', 'b2']]);
    a.say({ t: 'attach', attach: { unitId: 'b1', to: null }, take: true });
    expect([a.last('cmd').cmd, b.last('cmd').cmd]).toEqual([['b1'], ['b2']]);
    // vastase üksust enda alla võtta ei saa
    a.say({ t: 'attach', attach: { unitId: 'r1', to: null }, take: true });
    expect(a.last('error').message).toBe('noCommand');
    r.close();
  });

  it('salvestatud olukorrast saab korduvalt uue mängu, võõras seda ei ava', () => {
    const { r, player, saved } = setup(), a = player(ALICE), b = player(BOB);
    a.say({ t: 'create', scenario: serializeScenario(scenario), role: blueSquad, ai: 'r' });
    const code = a.last('created').code;
    a.say({ t: 'snapshot', name: ' ' });
    expect(a.last('error').message).toBe('noName');
    a.say({ t: 'snapshot', name: 'Enne rünnakut' });
    expect(a.last('saved')).toEqual({ t: 'saved', name: 'Enne rünnakut' });
    expect(saved).toHaveLength(1);
    b.say({ t: 'create', snap: 0, role: blueSquad });
    expect(b.last('error').message).toBe('noSnap');
    a.say({ t: 'create', snap: 0, role: blueSquad });
    expect(a.last('joined').code).not.toBe(code);
    expect(a.last('joined').host).toBe(true);
    expect(JSON.stringify(a.out)).not.toMatch(/Punane/);
    a.say({ t: 'create', snap: 0, role: blueSquad });
    expect(r.size).toBe(3);
    r.close();
  });
});

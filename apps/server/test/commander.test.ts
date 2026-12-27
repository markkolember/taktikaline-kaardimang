import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { emptyBrief, flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { parseChoice, redPrompt } from '../src/ollama.js';

// --- Võlts-Ollama: vastab etteantud tekstiga ja jätab päringud meelde ---
let dir = '', base = '', app: ReturnType<typeof createApp>, fake: Server, answer = '', asked: any[] = [];
beforeAll(async () => {
  fake = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url === '/api/tags') return void res.end(JSON.stringify({ models: [{ name: 'proov:latest' }] }));
      asked.push(JSON.parse(body));
      res.end(JSON.stringify({ message: { content: answer } }));
    });
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  dir = mkdtempSync(join(tmpdir(), 'tkm-cmd-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 }, ollama: { url: `http://127.0.0.1:${(fake.address() as any).port}` } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); fake.close(); rmSync(dir, { recursive: true, force: true }); });

async function login(name: string, admin = false) {
  if (!app.db.userByName(name)) app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: name, password: 'testparool1' }) });
  return (r.headers.get('set-cookie') ?? '').split(';')[0];
}
const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json() as any };
};
const room = () => [...(app.rooms as any).rooms.values()].at(-1);
const until = async (f: () => boolean) => { for (let i = 0; i < 1500 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); expect(f()).toBe(true); };

const scenario: Scenario = {
  id: 's', name: 'S', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 2, seed: 3,
  objectives: [{ id: 'o', name: 'O', x: 1000, y: 1500, value: 10 }],
  briefs: { ab: { ...emptyBrief(), text: { mission: 'SINISE-SALADUS' } }, ar: { ...emptyBrief(), text: { mission: 'PUNASE-ULESANNE' } } },
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'SINISE-JAGU', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'r1', x: 4000, y: 1500, route: [] }],
};

async function start(cookie: string, level: string) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: string[] = [];
  ws.on('message', (d) => inbox.push(d.toString()));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'create', scenario: serializeScenario(scenario), role: { kind: 'side', side: 'b', node: 'b' }, ai: 'r', level }));
  await until(() => inbox.some((m) => m.includes('"created"')));
  return { ws, inbox };
}

describe('vastase ülem serveris', () => {
  it('mudeli olukorrakirjelduses pole vastaspoole andmeid ja vigane vastus jäetakse kõrvale', () => {
    const p = redPrompt(scenario, 'r');
    expect(p).toContain('PUNASE-ULESANNE');
    expect(p).not.toMatch(/SINISE/);
    expect(parseChoice('{"coa":"delay","why":" ootame  "}')).toEqual({ coa: 'delay', why: 'ootame' });
    expect(parseChoice('{"coa":"nuke"}')).toBeNull();
    expect(parseChoice('ei tea')).toBeNull();
  });

  it('vaikimisi valivad reeglid; admin lülitab mudeli sisse, mängija seda ei näe ega muuta ei saa', async () => {
    const admin = await login('juht', true), user = await login('mangija');
    const a = await start(user, 'easy');
    expect(room().game.command.r).toMatchObject({ by: 'rules', coa: 'attack', level: 'easy' });
    expect(room().game.scenario.aiLevel).toBe('easy');
    expect(asked).toHaveLength(0);
    a.ws.close();

    expect((await call('/api/admin/commander', user, { on: true, model: 'proov:latest' })).status).toBe(403);
    expect((await call('/api/admin/commander', admin, { on: true, model: 'pole' })).status).toBe(400);
    expect((await call('/api/admin/commander', admin, { on: true, model: 'proov:latest' })).data).toMatchObject({ on: true });

    answer = '{"coa":"flank_left","why":"MUDELI-SALADUS"}';
    const b = await start(user, 'hard');
    await until(() => room().game.command.r.by === 'ollama');
    expect(room().game.command.r).toMatchObject({ coa: 'flank_left', model: 'proov:latest', level: 'hard' });
    expect(asked[0].messages[0].content).not.toMatch(/SINISE/);
    b.ws.send(JSON.stringify({ t: 'control', paused: false, speed: 30 }));
    await until(() => room().game.t > 20);
    expect(b.inbox.join()).not.toContain('MUDELI-SALADUS');
    b.ws.send(JSON.stringify({ t: 'control', end: true }));
    await until(() => !!room().game.over);
    const code = room().code;
    await until(() => app.db.resultOf(code) !== null);
    expect(JSON.stringify((await call('/api/results', user)).data)).not.toContain('MUDELI-SALADUS');
    expect((await call('/api/aar', user, { code })).data.head.command.r.why).toBe('MUDELI-SALADUS');
    b.ws.close();

    answer = 'jama';
    const c = await start(user, 'normal');
    await until(() => asked.length === 2);
    await new Promise((r) => setTimeout(r, 50));
    expect(room().game.command.r.by).toBe('rules');
    c.ws.close();
  }, 30_000);
});

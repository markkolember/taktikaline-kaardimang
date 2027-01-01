import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario, type Lesson, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

// --- Mängust õppimine serveris: mäng lõpuni, varukoopia, fail uude paigaldusse ---
type App = ReturnType<typeof createApp>;
const dirs: string[] = [], apps: App[] = [];
const newDir = () => { const d = mkdtempSync(join(tmpdir(), 'tkm-opi-')); dirs.push(d); return d; };
async function start(dir: string) {
  const app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  apps.push(app);
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(app.http.address() as any).port}`;
  const login = async (name: string, admin = false) => {
    if (!app.db.userByName(name)) app.db.createUser(name, await hashPassword('testparool1'), null, admin);
    const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: name, password: 'testparool1' }) });
    return (r.headers.get('set-cookie') ?? '').split(';')[0];
  };
  const call = async (path: string, cookie: string, body?: unknown) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, data: await r.json() as any };
  };
  return { app, base, login, call };
}
const until = async (f: () => boolean) => { for (let i = 0; i < 3000 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); expect(f()).toBe(true); };
afterAll(() => { for (const a of apps) try { a.close(); } catch { /* juba kinni */ } for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const scenario: Scenario = {
  id: 's', name: 'Salajane plaan', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 3, aiLevel: 'hard',
  objectives: [{ id: 'o', name: 'O', x: 2000, y: 1500, value: 10 }],
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'SINISE-JAGU', x: 1500, y: 1500, route: [[2000, 1500]] }, { id: 'r1', side: 'r', type: 'inf', name: 'r1', x: 2200, y: 1500, route: [] }],
};
const lesson = (course: 'flank_left' | 'attack', result: number): Lesson => ({ minutes: 60, level: 'hard', sides: [{ side: 'r', who: 'ai', posture: 'take', course, ratio: 1, result }] });
const file = (list: Lesson[]) => ({ format: 'tkm-learned', version: 1, lessons: list.map((l, i) => ({ id: String(i).padStart(32, '0'), at: 1000 + i, lesson: l })) });

describe('mängudest õpitu serveris', () => {
  const dir = newDir();
  let s: Awaited<ReturnType<typeof start>>, admin = '', user = '';
  beforeAll(async () => { s = await start(dir); admin = await s.login('juht', true); user = await s.login('mangija'); });
  const create = async (x: typeof s, cookie: string, sc: Scenario, level = 'hard', aiMode?: string) => {
    const ws = new WebSocket(x.base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: string[] = [];
    ws.on('message', (d) => inbox.push(d.toString()));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'create', scenario: serializeScenario(sc), role: { kind: 'side', side: 'b', node: 'b' }, ai: 'r', level, aiMode }));
    await until(() => inbox.some((m) => m.includes('"created"')));
    return { ws, room: [...(x.app.rooms as any).rooms.values()].at(-1) as any };
  };

  it('lõppenud mängust jääb õppetund, mida näeb ainult admin; see on ka andmekausta koopias', async () => {
    // ka admini kontoga mängija loeb: tema pool lukku ei lähe
    const { ws, room } = await create(s, admin, scenario);
    ws.send(JSON.stringify({ t: 'control', paused: false, speed: 30, jumpStop: false }));
    ws.send(JSON.stringify({ t: 'control', jump: 15 }));
    await until(() => room.game.t >= 420 || !!room.game.over);
    ws.send(JSON.stringify({ t: 'control', end: true }));
    await until(() => !!room.game.over);
    const n = () => (s.app.db.sql.prepare('SELECT COUNT(*) AS n FROM lessons WHERE data IS NOT NULL').get() as any).n;
    await until(() => n() === 1);
    ws.close();
    expect((await s.call('/api/admin/learned', user)).status).toBe(403);
    expect((await s.call('/api/admin/learned/file', user)).status).toBe(403);
    expect((await s.call('/api/admin/learned', admin)).data).toMatchObject({ on: true, games: 1 });
    const out = (await s.call('/api/admin/learned/file', admin)).data;
    expect(out.lessons).toHaveLength(1);
    expect(out.lessons[0].lesson.sides.map((x: any) => x.who).sort()).toEqual(['ai', 'player']);
    expect(JSON.stringify(out)).not.toMatch(new RegExp(`juht|SINISE|Salajane|${room.code}`));
    s.app.rooms.saveNow();
    const copy = newDir();
    cpSync(dir, copy, { recursive: true });
    const again = await start(copy);
    expect((await again.call('/api/admin/learned', await again.login('juht', true))).data.games).toBe(1);

    // enne õppimise lisamist mängitud mäng loetakse käivitusel salvestisest
    again.app.db.sql.exec('DROP TABLE lessons');
    again.app.close(); apps.splice(apps.indexOf(again.app), 1);
    const old = await start(copy);
    await until(() => (old.app.db.sql.prepare('SELECT COUNT(*) AS n FROM lessons WHERE data IS NOT NULL').get() as any).n === 1);
    // kustutatud õpitut järgmine käivitus tagasi ei too
    const cookie = await old.login('juht', true);
    expect((await old.call('/api/admin/learned/forget', cookie, {})).data.games).toBe(0);
    (old.app as any).close(); apps.splice(apps.indexOf(old.app), 1);
    const third = await start(copy);
    await new Promise((r) => setTimeout(r, 100));
    expect((await third.call('/api/admin/learned', cookie)).data.games).toBe(0);
    // failist saab selle tagasi
    expect((await third.call('/api/admin/learned/file', cookie, out)).data).toMatchObject({ games: 1, added: 1 });
  }, 60_000);

  it('fail uues paigalduses: arvuti kasutab õpitut kohe, sama fail teist korda midagi ei lisa, admini taktika jääb samaks', async () => {
    const fresh = await start(newDir()), a = await fresh.login('juht', true), u = await fresh.login('mangija');
    const far = { ...scenario, units: [{ ...scenario.units[0], x: 1900, route: [] }, { ...scenario.units[1], x: 4500 }] };
    const enemy = JSON.stringify(fresh.app.db.enemies()), net = vi.spyOn(globalThis, 'fetch');
    const before = await create(fresh, u, far);
    expect(before.room.game.command.r).toMatchObject({ by: 'rules', coa: 'attack' });
    before.ws.close();
    const f = file([...Array(4)].flatMap(() => [lesson('flank_left', 0.7), lesson('attack', -0.6)]));
    expect((await fresh.call('/api/admin/learned/file', u, f)).status).toBe(403);
    expect((await fresh.call('/api/admin/learned/file', a, { ...f, format: 'muu' })).data.error).toBe('badLearned');
    expect((await fresh.call('/api/admin/learned/file', a, { ...f, lessons: [{ ...f.lessons[0], lesson: {} }] })).data.error).toBe('badLearned');
    expect((await fresh.call('/api/admin/learned/file', a, f)).data).toMatchObject({ added: 8, games: 8 });
    expect((await fresh.call('/api/admin/learned/file', a, f)).data).toMatchObject({ added: 0, games: 8 });
    const c = await create(fresh, u, far);
    expect(c.room.game.command.r).toMatchObject({ by: 'learned', coa: 'flank_left' });
    c.ws.close();
    // ainult tüüptaktika: õpitu ei vali midagi; ainult AI: õpitu kehtib, tüüptaktikat ei järgita
    const motor: Scenario = { ...far, doctrine: { r: 'motor' } };
    const only = await create(fresh, u, motor, 'hard', 'sheet');
    expect(only.room.game.command.r).toMatchObject({ by: 'rules', coa: 'attack' });
    expect(only.room.game.scenario.doctrine).toEqual({ r: 'motor' });
    only.ws.close();
    const free = await create(fresh, u, motor, 'hard', 'ai');
    expect(free.room.game.command.r).toMatchObject({ by: 'learned', coa: 'flank_left' });
    expect(free.room.game.scenario.doctrine).toEqual({});
    free.ws.close();
    expect((await fresh.call('/api/admin/learned', a, { on: false })).data.on).toBe(false);
    const off = await create(fresh, u, far);
    expect(off.room.game.command.r.by).toBe('rules');
    off.ws.close();
    expect(JSON.stringify(fresh.app.db.enemies())).toBe(enemy);
    // päringuid tegi ainult see test ise oma serverisse
    expect(net.mock.calls.every(([x]) => String(x).startsWith(fresh.base))).toBe(true);
    net.mockRestore();
  }, 30_000);
});

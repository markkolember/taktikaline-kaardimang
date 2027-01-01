import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

/** Markko 2026-12-27: mängu algus ja kogu kulg salvestuvad ise, igast mängust jääb üks salvestus. */
const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
const boot = async () => {
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer, rooms: { tickMs: 5, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
};
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'tkm-salvestus-')); await boot(); });
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const login = async (name: string, admin = false) => { app.db.createUser(name, await hashPassword('testparool1'), null, admin); return (await call('/api/login', '', { username: name, password: 'testparool1' })).cookie; };
const until = async (f: () => unknown) => { for (let i = 0; i < 600; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error('ei tulnud'); };
async function enter(cookie: string, m: object) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify(m));
  await until(() => inbox.some((x) => ['created', 'joined', 'error'].includes(x.t)));
  return { ws, inbox, code: inbox.find((x) => x.code)?.code as string, send: (x: object) => ws.send(JSON.stringify(x)) };
}
const unit = (id: string, side: 'b' | 'r', x: number) => ({ id, side, type: 'inf' as const, name: id, x, y: 500, route: [] });
const scenario = serializeScenario({ id: 's', name: 'Algseis', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], units: [unit('b1', 'b', 300), unit('r1', 'r', 4700)] });
const blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' };
const room = (code: string) => (app.rooms as any).rooms.get(code);

describe('mängu salvestus', () => {
  it('üks kirje algusest lõpuni, ka pärast taaskäivitust ja aegumist; pooleli mäng ei näita vastast', async () => {
    const ann = await login('ann'), rob = await login('rob'), kin = await login('kin'), boss = await login('boss', true);
    const a = await enter(ann, { t: 'create', scenario, role: blue }), code = a.code;
    const list = async (who: string) => (await call('/api/results', who)).data.results as any[];
    expect(await list(ann)).toEqual([]);
    const b = await enter(rob, { t: 'join', code, role: red });
    a.send({ t: 'control', paused: false, speed: 30 });
    // algus on kirjas kohe, mitte alles esimese jupi täitumisel
    await until(async () => (await list(ann)).length);
    const first = (await list(ann))[0];
    expect(first.name).toMatch(/^Algseis ann rob \d{8} \d{4}$/);
    expect(first).toMatchObject({ running: true });
    expect(await list(kin)).toEqual([]);
    for (const who of [ann, rob]) { expect((await list(who))[0].aar).toBeUndefined(); expect((await call('/api/aar', who, { code })).data.error).toBe('aarRunning'); }
    expect((await enter(ann, { t: 'create', replay: code, at: 0, role: red })).inbox.at(-1)).toMatchObject({ t: 'error', message: 'noAar' });

    // taaskäivitus mängu ajal: sama kirje ja sama nimega kulg jätkub
    const c0 = room(code); await until(() => c0.game.t > 40);
    a.ws.close(); b.ws.close(); app.close(); await boot();
    const a2 = await enter(ann, { t: 'join', code, role: blue }), b2 = await enter(rob, { t: 'join', code, role: red });
    a2.send({ t: 'control', paused: false, speed: 30 });
    await until(() => room(code).game.t > 120);
    a2.ws.close(); b2.ws.close();
    expect((await list(ann)).map((x) => x.name)).toEqual([first.name]);

    // keegi ei lõpetanud: tähtaja möödudes jääb kogu kulg alles ja osalejad saavad seda vaadata
    const end = room(code).game.t;
    room(code).expires = Date.now() - 1;
    await until(() => !room(code));
    const aar = await call('/api/aar', ann, { code });
    expect(aar.status).toBe(200);
    const times = aar.data.frames.map((f: any) => f.t);
    expect(times[0]).toBe(0);
    expect(times).toEqual([...new Set(times)].sort((x: any, y: any) => x - y));
    expect(times.at(-1)).toBeGreaterThan(end - 60);
    expect((await call('/api/aar', kin, { code })).status).toBe(403);
    expect((await list(ann))[0]).toMatchObject({ running: true, aar: code });
    // admin pikendab: mäng käib edasi ja kulg on mängijatele jälle kinni
    await call('/api/admin/expired', boss, { code });
    expect((await call('/api/aar', ann, { code })).data.error).toBe('aarRunning');
    // lõpetatud mäng: ikka üks kirje, nüüd tulemusega
    const a3 = await enter(ann, { t: 'join', code, role: blue });
    a3.send({ t: 'control', end: true });
    await until(async () => !(await list(ann))[0].running);
    expect(await list(kin)).toMatchObject([{ name: first.name }]);
    expect((await enter(ann, { t: 'create', replay: code, at: 0, role: blue })).inbox.some((x) => x.t === 'joined')).toBe(true);
    a3.ws.close();
  }, 30_000);

  // Markko 2027-01-01: mängu nimi ja uus mäng teise nimega
  it('lõppenud mängu nimetab ümber looja või admin; uus mäng samast algusest saab oma nime', async () => {
    const own = await login('looja'), pal = await login('kaaslane'), chief = await login('pealik', true), rename = (who: string, code: string, name: string) => call('/api/results/rename', who, { code, name });
    const a = await enter(own, { t: 'create', scenario, role: blue }), b = await enter(pal, { t: 'join', code: a.code, role: red }), find = async (who: string) => (await call('/api/results', who)).data.results.find((x: any) => x.name.includes('looja') || x.name === 'Õppus');
    a.send({ t: 'control', paused: false, speed: 30 });
    await until(async () => (await find(own)) && room(a.code).game.t > 70);
    expect((await find(own)).renames).toBeUndefined();
    expect((await rename(own, a.code, 'Õppus')).status).toBe(403);
    a.ws.close(); b.ws.close(); room(a.code).expires = Date.now() - 1; await until(() => !room(a.code));
    expect((await find(own)).renames).toBe(a.code); expect((await find(pal)).renames).toBeUndefined(); expect((await find(chief)).renames).toBe(a.code);
    expect((await rename(pal, a.code, 'Õppus')).status).toBe(403);
    expect((await rename(own, a.code, ' ')).data.error).toBe('noName');
    const was = await find(own);
    expect((await rename(own, a.code, 'Õppus')).status).toBe(200);
    expect(await find(pal)).toMatchObject({ name: 'Õppus', ended: was.ended });
    // sama mängu uus seis pandud nime üle ei kirjuta
    app.db.putResult('Algseis looja 20270101 1200', app.db.resultOf(a.code)!.data, a.code);
    expect((await find(pal)).name).toBe('Õppus');
    const n = await enter(own, { t: 'create', replay: a.code, at: 0, role: blue, name: 'Uus ring' });
    expect(room(n.code).game.scenario.name).toBe('Uus ring'); expect(room(n.code).names).toEqual(['looja']);
    expect((await call('/api/aar', own, { code: a.code })).data.head.scenario.name).toBe('Algseis');
    n.ws.close();

    // eelvaade: osaleja näeb algkohti, võõras mitte; peidetud pool jääb mängija eest välja
    const view = (who: string) => call('/api/preview', who, { code: a.code }), alien = await login('tulnukas');
    expect((await view(pal)).data).toMatchObject({ bbox: [24, 59, 24.09, 59.027], sides: ['b', 'r'], units: [['b', expect.any(Number), expect.any(Number)], ['r', expect.any(Number), expect.any(Number)]] });
    expect((await view(alien)).status).toBe(403);
    const head = JSON.parse(inflateRawSync(app.db.replayHead(a.code)!).toString()); app.db.putReplay(a.code, 0, deflateRawSync(JSON.stringify({ ...head, hide: ['r'] })));
    expect((await view(own)).data.units.map((u: any) => u[0])).toEqual(['b']); expect((await view(chief)).data.units).toHaveLength(2);

    // kustutamine: ainult looja või admin, kõik või mitte midagi, plaanid jäävad alles
    const { plan } = (await call('/api/plans/save', own, { name: 'Jääb', data: { version: 1, layers: [], features: [] } })).data, del = (who: string, codes: string[]) => call('/api/results/delete', who, { codes });
    expect((await del(pal, [a.code])).status).toBe(403); expect((await del(own, [a.code, 'PUUDUB'])).status).toBe(404); expect(await find(own)).toBeTruthy();
    expect((await del(own, [a.code])).status).toBe(200);
    expect(await find(chief)).toBeUndefined(); expect([app.db.resultOf(a.code), app.db.game(a.code), app.db.replay(a.code).length]).toEqual([null, null, 0]);
    expect((await call('/api/plans', own)).data.plans.map((p: any) => p.id)).toEqual([plan.id]);

    // läbi saanud mäng, mida keegi veel vaatab: pärast kustutamist hoidlasse ega kettale tagasi ei lähe
    const w = await enter(own, { t: 'create', scenario, role: blue }), w2 = await enter(pal, { t: 'join', code: w.code, role: red });
    w.send({ t: 'control', paused: false, speed: 30 }); await until(() => room(w.code).game.t > 30);
    w.send({ t: 'control', end: true }); await until(() => room(w.code).game.over);
    expect((await del(own, [w.code])).status).toBe(200);
    w.ws.close(); w2.ws.close(); await until(() => !room(w.code)); expect([app.db.game(w.code), app.db.resultOf(w.code)]).toEqual([null, null]);
  }, 20_000);
});

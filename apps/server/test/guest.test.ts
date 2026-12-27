import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

/** Markko 2026-12-27: koodiga pääseb mängu ka ilma kontota, ainult mängijanimega. Külaline näeb ainult seda mängu ja oma poolt. */
const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-kulaline-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

const call = async (path: string, cookie: string, body?: unknown, ip = '') => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...(ip ? { 'cf-connecting-ip': ip } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const login = async (name: string) => { app.db.createUser(name, await hashPassword('testparool1'), null, false); return (await call('/api/login', '', { username: name, password: 'testparool1' })).cookie; };
async function enter(cookie: string, m: object) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify(m));
  for (let i = 0; i < 300 && !inbox.some((x) => ['created', 'joined', 'error'].includes(x.t)); i++) await new Promise((r) => setTimeout(r, 10));
  return { ws, inbox, code: inbox.find((x) => x.code)?.code as string, error: inbox.find((x) => x.t === 'error')?.message };
}
const unit = (id: string, side: 'b' | 'r', x: number) => ({ id, side, type: 'inf' as const, name: id, x, y: 500, route: [] });
const scenario = serializeScenario({ id: 's', name: 'Plaan', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], units: [unit('b1', 'b', 300), unit('r1', 'r', 4700)] });
const blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' };
const guest = async (code: string, name: string, cookie = '', ip = '10.0.0.1') => call('/api/guest', cookie, { code, name }, ip);
const room = (code: string) => (app.rooms as any).rooms.get(code);

describe('külaline', () => {
  it('pääseb koodiga oma mängu ja näeb ainult oma poolt; muu on kinni', async () => {
    const ann = await login('ann'), a = await enter(ann, { t: 'create', scenario, role: blue, name: 'Õppus' }), other = await enter(await login('muu'), { t: 'create', scenario, role: blue, pub: true });
    const g = await guest(a.code.toLowerCase(), ' Mari  Mets ');
    expect(g.data).toMatchObject({ guest: { username: 'Mari Mets (külaline)' }, game: { code: a.code, name: 'Õppus' } });
    expect(g.data.guest.id).toBeLessThan(0);
    // varustust ja vastase koosseisu relvi külalisele ei saadeta
    expect(g.data.nodes.length).toBeGreaterThan(2); expect(JSON.stringify(g.data.nodes)).not.toContain('"kit"');
    const c = g.cookie;
    for (const [p, b] of [['/api/plans'], ['/api/org'], ['/api/ops'], ['/api/games'], ['/api/results'], ['/api/draft'], ['/api/org/templates'], ['/api/admin'], ['/api/snaps'], ['/api/aar', { code: a.code }], ['/api/plans/save', { name: 'x' }], ['/api/panic', {}]] as [string, object?][]) expect([401, 404], p).toContain((await call(p, c, b)).status);
    expect((await call('/api/me', c)).data.user).toBe(null);
    // teise mängu, uue mängu loomine ja admini roll on kinni
    expect((await enter(c, { t: 'join', code: other.code, role: red })).error).toBe('guestOnly');
    expect((await enter(c, { t: 'create', scenario, role: blue })).error).toBe('guestOnly');
    expect((await enter(c, { t: 'join', code: a.code, role: { kind: 'admin' } })).error).toBe('adminOnly');
    const m = await enter(c, { t: 'join', code: a.code, role: red });
    const joined = m.inbox.find((x) => x.t === 'joined');
    expect(joined.host).toBe(false);
    expect(joined.scenario.units.map((u: any) => u.id)).toEqual(['r1']);
    m.ws.send(JSON.stringify({ t: 'control', paused: false }));
    await new Promise((r) => setTimeout(r, 50));
    // poolt vahetada ei saa, ka siis mitte, kui sama koodi uuesti sisestada
    const again = await guest(a.code, 'Keegi teine', c);
    expect(again.data.guest).toEqual(g.data.guest);
    expect((await enter(again.cookie, { t: 'join', code: a.code, role: blue })).error).toBe('sideLocked');
    // külalise nimi jõuab mängu salvestusse
    expect(room(a.code).names).toEqual(['ann', 'Mari Mets (külaline)']);
    for (const x of [a, other, m]) x.ws.close();
  });

  it('küpsist ei saa muuta ega kontoküpsisena kasutada', async () => {
    const a = await enter(await login('omanik'), { t: 'create', scenario, role: blue }), { cookie } = await guest(a.code, 'Jaan', '', '10.0.0.2');
    const value = cookie.split('=')[1], [data, sig] = value.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, 'base64url').toString()), i: -5, u: 1, v: 0 })).toString('base64url');
    for (const c of [`tkm_s=${value}`, `tkm_g=${forged}.${sig}`, `tkm_s=${forged}.${sig}`]) {
      expect((await call('/api/me', c)).data.user).toBe(null);
      expect((await call('/api/guest', c)).data.guest).toBe(null);
    }
    expect((await call('/api/guest', cookie)).data.guest.username).toBe('Jaan (külaline)');
    a.ws.close();
  });

  it('kood ei kehti pärast mängu lõppu ega tähtaega; vigane nimi ja äraarvamine on tõkestatud', async () => {
    const a = await enter(await login('looja'), { t: 'create', scenario, role: blue }), b = await enter(await login('looja2'), { t: 'create', scenario, role: blue });
    for (const n of ['', 'a', '<b>x</b>', 'mari@kodu.ee', 'Ann (külaline)']) expect((await guest(a.code, n, '', '10.0.0.3')).data.error).toBe('badGuestName');
    const inn = await guest(a.code, 'Mari', '', '10.0.0.3'), m = await enter(inn.cookie, { t: 'join', code: a.code, role: red });
    room(a.code).game.over = { winner: null, reason: 'ended', t: 1 };
    expect((await guest(a.code, 'Hiline', '', '10.0.0.3')).status).toBe(404);
    // kes mängus oli, saab lõppseisu veel vaadata; võõras konto mitte
    expect((await call('/api/guest', inn.cookie)).data.guest).not.toBe(null);
    expect((await enter(await login('vooras'), { t: 'join', code: a.code, role: red })).error).toBe('noGame');
    room(b.code).expires = Date.now() - 1;
    expect((await guest(b.code, 'Hiline', '', '10.0.0.3')).status).toBe(404);
    // ühelt aadressilt saab valesti proovida kümme korda, siis ei aita ka õige kood
    const c = await enter(await login('looja3'), { t: 'create', scenario, role: blue });
    for (let i = 0; i < 10; i++) expect((await guest('ZZZZZ' + 'ABCDEFGHJK'[i], 'Arvaja', '', '10.0.0.4')).status).toBe(404);
    expect((await guest(c.code, 'Arvaja', '', '10.0.0.4')).status).toBe(429);
    expect((await guest(c.code, 'Mari', '', '10.0.0.5')).status).toBe(200);
    for (const x of [a, b, c, m]) x.ws.close();
  });
});

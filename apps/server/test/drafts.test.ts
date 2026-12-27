import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { hashPassword } from '../src/auth.js';

const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-drafts-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(path: string, body?: unknown, cookie = '') {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
async function login(name: string) {
  app.db.createUser(name, await hashPassword('testparool1'), null, false);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}
const plan = (name: string, features = 0, area: unknown = null) => ({ version: 1, name, layers: [], features: Array.from({ length: features }, (_, i) => ({ id: `f${i}` })), area });
/** Salvestab järjest, iga kord eelmise peale. */
function writer(cookie: string) {
  let rev: number | null = null;
  return async (data: unknown, more = {}) => { const r = await call('/api/draft/save', { rev, data, link: null, ...more }, cookie); rev = r.data.rev ?? rev; return r; };
}
const names = async (cookie: string) => (await call('/api/draft/states', undefined, cookie)).data.states.map((s: { name: string }) => s.name);

describe('mustand serveris', () => {
  it('kirjutatakse üle ja on ainult omaniku oma', async () => {
    const a = await login('mustand1'), b = await login('mustand2'), save = writer(a);
    expect((await call('/api/draft')).status).toBe(401);
    expect((await call('/api/draft', undefined, a)).data.draft).toBe(null);
    await save(plan('üks'), { link: { planId: 7 } });
    await save(plan('kaks'), { link: { planId: 7 } });
    expect((await call('/api/draft', undefined, a)).data.draft).toMatchObject({ data: { name: 'kaks' }, link: { planId: 7 } });
    expect((await call('/api/draft', undefined, b)).data.draft).toBe(null);
    const id = (await call('/api/draft/states', undefined, a)).data.states[0].id;
    expect((await call('/api/draft/state', { id }, a)).data.state.data.name).toBe('üks');
    expect((await call('/api/draft/state', { id }, b)).status).toBe(404);
    expect(await names(b)).toEqual([]);
    // nimega plaane mustand ei puuduta
    expect((await call('/api/plans', undefined, a)).data.plans).toEqual([]);
    expect((await call('/api/draft/save', { rev: null, data: { nope: 1 } }, b)).data.error).toBe('badPlan');
  });

  it('teises arvutis muudetud mustandit ei kirjutata üle', async () => {
    const a = await login('mustand3'), save = writer(a), old = (await save(plan('üks'))).data.rev;
    await save(plan('teine arvuti'));
    for (const rev of [old, null]) expect(await call('/api/draft/save', { rev, data: plan('vana') }, a)).toMatchObject({ status: 409, data: { error: 'draftChanged' } });
    expect((await call('/api/draft', undefined, a)).data.draft.data.name).toBe('teine arvuti');
  });

  it('seis jääb alles iga 10 minuti järel, enne suurt kustutamist ja teise plaani avamist; alles on viimased 10', async () => {
    const a = await login('mustand4'), id = app.db.userByName('mustand4')!.id, save = writer(a);
    await save(plan('0', 8)); await save(plan('1', 8)); await save(plan('2', 8));
    expect(await names(a)).toEqual(['0']);
    // 10 minutit hiljem
    app.db['sql'].prepare('UPDATE draft_states SET at = at - 600000 WHERE owner = ?').run(id);
    await save(plan('3', 8));
    expect(await names(a)).toEqual(['2', '0']);
    await save(plan('4', 2));
    await save(plan('5', 2), { keep: true });
    expect(await names(a)).toEqual(['4', '3', '2', '0']);
    for (let i = 6; i < 20; i++) await save(plan(String(i), 2), { keep: true });
    expect(await names(a)).toEqual(['18', '17', '16', '15', '14', '13', '12', '11', '10', '9']);
  });

  it('muutmata maastik võetakse eelmisest mustandist', async () => {
    const a = await login('mustand5'), save = writer(a), area = { bbox: [25, 58, 26, 59], terrain: 'abc' };
    await save(plan('üks', 0, area));
    await save(plan('kaks'), { sameArea: true });
    expect((await call('/api/draft', undefined, a)).data.draft.data).toMatchObject({ name: 'kaks', area });
    await save(plan('kolm'));
    expect((await call('/api/draft', undefined, a)).data.draft.data.area).toBe(null);
  });

  it('varem loodud andmebaas saab tabelid juurde ja plaanid jäävad samaks', async () => {
    const d = mkdtempSync(join(tmpdir(), 'tkm-drafts-old-'));
    let db = new Db(d);
    const u = db.createUser('vana', 'x', null);
    db.savePlan(u.id, null, 'Algseis', JSON.stringify(plan('Algseis')));
    const before = db.plans(u.id);
    db['sql'].exec('DROP TABLE drafts; DROP TABLE draft_states;');
    db.close(); db = new Db(d);
    expect(db.plans(u.id)).toEqual(before);
    db.saveDraft(u.id, JSON.stringify(plan('m')), null, false);
    expect(db.draft(u.id)!.data).toContain('"m"');
    db.close(); rmSync(d, { recursive: true, force: true });
  });
});

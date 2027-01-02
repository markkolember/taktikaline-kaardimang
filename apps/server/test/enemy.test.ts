import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultEnemy } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { planForSide } from '../src/ops.js';

let dir = '', base = '', app: ReturnType<typeof createApp>, adm = '', usr = '';
const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', data: await r.json() as any };
};
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-va-'));
  app = createApp({ dataDir: join(dir, 'data'), webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false } } as Parameters<typeof createApp>[0]);
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
  for (const [n, a] of [['ulem', true], ['mangija', false]] as const) app.db.createUser(n, await hashPassword('testparool1'), null, a);
  adm = (await call('/api/login', '', { username: 'ulem', password: 'testparool1' })).cookie;
  usr = (await call('/api/login', '', { username: 'mangija', password: 'testparool1' })).cookie;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

describe('vastase lehed', () => {
  it('muudab ainult admin, väärtused jäävad piiridesse ja vaikeväärtused saab tagasi', async () => {
    const sheet = defaultEnemy('motor');
    expect((await call('/api/enemy', '')).status).toBe(401);
    expect((await call('/api/enemy', usr)).data.enemy.motor).toEqual({ sheet, changed: false });
    for (const act of ['save', 'reset']) expect((await call(`/api/enemy/${act}`, usr, { key: 'motor', sheet })).status).toBe(403);
    const a = await call('/api/enemy/save', adm, { key: 'motor', sheet: { ...sheet, structure: { ...sheet.structure, coys: 2, plts: 99 }, attack: { ...sheet.attack, width: 700 } } });
    expect(a.data.enemy.motor.changed).toBe(true);
    expect(a.data.enemy.motor.sheet.structure.coys).toBe(2);
    expect(a.data.enemy.motor.sheet.structure.plts).toBeLessThan(10);
    expect(a.data.enemy.motor.sheet.attack.width).toBe(700);
    expect(a.data.enemy.airborne.changed).toBe(false);
    expect((await call('/api/enemy/save', adm, { key: 'muu', sheet })).status).toBe(400);
    expect((await call('/api/enemy/save', adm, { key: 'motor' })).status).toBe(400);
    expect((await call('/api/enemy/reset', adm, { key: 'motor' })).data.enemy.motor).toEqual({ sheet, changed: false });
  });
  it('struktuuripuu tehakse salvestatud lehe järgi', async () => {
    const sheet = defaultEnemy('airborne'), coys = (r: { data: any }) => r.data.nodes.filter((n: any) => n.side === 'r' && n.kind === 'coy' && /\.\d$/.test(n.id)).length;
    const before = coys(await call('/api/org/templates/apply', adm, { key: 'airborne', side: 'r' }));
    await call('/api/enemy/save', adm, { key: 'airborne', sheet: { ...sheet, structure: { ...sheet.structure, coys: 2 } } });
    expect(coys(await call('/api/org/templates/apply', adm, { key: 'airborne', side: 'r' }))).toBe(before - 1);
  });
  it('vastaspoole leht mängijale kaasa ei lähe', () => {
    const e = { key: 'motor', sheet: defaultEnemy('motor') }, d = { layers: [], features: [], briefs: {}, enemy: { r: e, b: e } } as unknown as Parameters<typeof planForSide>[0];
    expect((planForSide(d, 'b') as any).enemy).toEqual({ b: e });
  });
  it('haldus: koopia hoiab poolt ja taktikat, vana redaktor ja kasutuselevõtt lehte ei kaota', async () => {
    await call('/api/enemy/reset', adm, { key: 'airborne' });
    const { nodes } = (await call('/api/org/templates/get', adm, { key: 'airborne' })).data, sheet = { ...defaultEnemy('airborne') };
    sheet.attack = { ...sheet.attack, width: 777 };
    const made = await call('/api/org/templates/put', adm, { id: null, name: 'Dessant B', nodes, base: 'airborne', sheet }), id = made.data.id;
    expect(made.data.templates.find((x: any) => x.id === id)).toMatchObject({ name: 'Dessant B', base: 'airborne', mine: true });
    // ilma leheta salvestamine (vana redaktor) jätab taktika alles
    await call('/api/org/templates/put', adm, { id, name: 'Dessant C', nodes });
    expect((await call('/api/org/templates/get', adm, { id })).data).toMatchObject({ name: 'Dessant C', base: 'airborne', sheet: { attack: { width: 777 } } });
    // valmis tüübi leht ei muutunud
    expect((await call('/api/enemy', adm)).data.enemy.airborne).toMatchObject({ changed: false });
    // mängija lehte lisada ei saa, oma malli ilma leheta küll
    expect((await call('/api/org/templates/put', usr, { id: null, name: 'X', nodes, base: 'own', sheet })).status).toBe(403);
    expect((await call('/api/org/templates/put', usr, { id: null, name: 'X', nodes })).data.templates.find((x: any) => x.name === 'X').base).toBeNull();
    expect((await call('/api/org/templates/delete', adm, { id })).status).toBe(200);
    expect(app.db.forceSheet(id)).toBeNull();
  });
  it('omade taktika salvestub samade väljadega nagu vastasel', async () => {
    expect((await call('/api/enemy', adm)).data.enemy.own.changed).toBe(false);
    const d = defaultEnemy('own'), r = await call('/api/enemy/save', adm, { key: 'own', sheet: { ...d, defend: { ...d.defend, width: 1200 } } });
    expect(r.data.enemy.own).toMatchObject({ changed: true, sheet: { defend: { width: 1200 } } });
    expect((await call('/api/enemy/reset', adm, { key: 'own' })).data.enemy.own.changed).toBe(false);
  });
});

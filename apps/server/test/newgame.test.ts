import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { hashPassword } from '../src/auth.js';

/** Markko 2026-12-27: mängul on nimi, tähtaeg ja avalik või privaatne; kood on 6 kohta. */
const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-uusmang-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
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
const games = async (who: string) => (await call('/api/games', who)).data.games as any[];

describe('uus mäng', () => {
  it('avalikku näevad kõik, privaatset ainult osalejad; koodiga pääseb mõlemasse', async () => {
    const ann = await login('ann@kodu.ee'), bob = await login('bob');
    expect((await call('/api/games', '')).status).toBe(401);
    const open = await enter(ann, { t: 'create', scenario, role: blue, name: '  Avalik õppus  ', pub: true, keepH: 2 });
    const hidden = await enter(ann, { t: 'create', scenario, role: blue, name: 'Salajane', pub: false });
    for (const x of [open, hidden]) expect(x.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const seen = await games(bob);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ code: open.code, name: 'Avalik õppus', by: 'ann', mine: false, pub: true });
    // plaanist ega looja aadressist ei ole loendis midagi
    expect(JSON.stringify(seen)).not.toMatch(/kodu\.ee|units|"host"/);
    expect((await games(ann)).map((g) => g.name).sort()).toEqual(['Avalik õppus', 'Salajane']);
    const b = await enter(bob, { t: 'join', code: hidden.code.toLowerCase(), role: red });
    expect(b.code).toBe(hidden.code);
    // liituja saab ainult oma poole algplaani
    expect(b.inbox.find((x) => x.t === 'joined').scenario.units.map((u: any) => u.id)).toEqual(['r1']);
    expect((await games(bob)).find((g) => g.code === hidden.code)).toMatchObject({ mine: true, pub: false });
    // aegunud mäng kaob loendist
    (app.rooms as any).rooms.get(open.code).expires = Date.now() - 1;
    expect((await games(bob)).some((g) => g.code === open.code)).toBe(false);
    for (const x of [open, hidden, b]) x.ws.close();
  });

  it('nimeta mäng kannab plaani nime ja vana neljakohaline kood kehtib edasi', async () => {
    const ann = await login('ann4'), a = await enter(ann, { t: 'create', scenario, role: blue }), rooms = (app.rooms as any).rooms, room = rooms.get(a.code);
    expect(room.game.scenario.name).toBe('Plaan');
    rooms.delete(a.code); room.code = 'AB23'; rooms.set('AB23', room);
    const bob = await login('bob4'), b = await enter(bob, { t: 'join', code: 'ab23', role: red });
    expect(b.code).toBe('AB23');
    a.ws.close(); b.ws.close();
  });

  it('enne seda muudatust salvestatud struktuurimallid jäävad alles', () => {
    const d = mkdtempSync(join(tmpdir(), 'tkm-uusmang-old-'));
    new Db(d).close();
    const file = join(d, 'kaardimang.db'), old = new DatabaseSync(file);
    old.exec(`DROP TABLE org_templates; CREATE TABLE org_templates (id INTEGER PRIMARY KEY, name TEXT NOT NULL, nodes TEXT NOT NULL, updated INTEGER NOT NULL); INSERT INTO org_templates (name, nodes, updated) VALUES ('Vana', '[]', 1);`);
    old.close();
    const db = new Db(d);
    expect(db.orgTemplates({ id: 1, admin: true })).toMatchObject([{ name: 'Vana', mine: true, shared: false, by: null }]);
    expect(db.orgTemplates({ id: 1, admin: false })).toEqual([]);
    db.close(); rmSync(d, { recursive: true, force: true });
  });
});

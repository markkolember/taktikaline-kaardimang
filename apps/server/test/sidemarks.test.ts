// Regressioonitest (Markko 2026-12-30): server ei saada teise poole vastutusalasid planeerides, lahingus, järelarutelus ega avalikus plaanis.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { dropForeign } from '../src/ops.js';
import { hashPassword } from '../src/auth.js';

let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-marks-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(path: string, body: unknown, cookie = '') {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
async function login(name: string, admin = false) {
  app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}
async function socket(cookie: string) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  const until = async (f: (m: any) => boolean) => { for (let i = 0; i < 400; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error('ei tulnud'); };
  return { ws, inbox, until, say: (m: unknown) => ws.send(JSON.stringify(m)) };
}

const blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' }, lead = { kind: 'admin' };
// kõrgema ülema ala, oma käsu piirjoon ja ala, millel poolt ei ole; vastutajate nimed ütlevad, kelle oma see on
const mark = (id: string, gtype: string, color: string, who: string, o = {}) => ({ id, gtype, color, label: id, resp: who, outer: who, ...o });
const marks = [mark('ba', 'area', 'b', 'SINIVASTUTAJA', { up: true }), mark('bp', 'boundary', 'b', 'SINIVASTUTAJA'), mark('ra', 'area', 'r', 'PUNAVASTUTAJA', { up: true }), mark('rp', 'boundary', 'r', 'PUNAVASTUTAJA'), mark('ka', 'area', 'k', 'POOLETA')];
const data = {
  version: 1, name: 'Alad', layers: [{ id: 'l', name: 'Alg', visible: true, shared: true }], activeLayer: 'l', briefs: {},
  features: [{ id: 'b1', kind: 'symbol', layer: 'l', aff: 'F' }, ...marks.map((m) => ({ ...m, kind: 'graphic', layer: 'l', coords: [[24.01, 59.01], [24.02, 59.01], [24.02, 59.02]] }))],
};
const scenario: Scenario = {
  id: 's', name: 'Alad', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 1, seed: 1, objectives: [], briefs: {},
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
  graphics: marks.map((m) => ({ ...m, pts: [[100, 100], [900, 100], [900, 900]] })) as Scenario['graphics'],
};
const FOE = { b: /PUNAVASTUTAJA|POOLETA/, r: /SINIVASTUTAJA|POOLETA/ }, OWN = { b: 'SINIVASTUTAJA', r: 'PUNAVASTUTAJA' };
const only = (x: unknown, side: 'b' | 'r') => { const s = JSON.stringify(x); expect(s).toContain(OWN[side]); expect(s).not.toMatch(FOE[side]); };
const both = (x: unknown) => { for (const w of ['SINIVASTUTAJA', 'PUNAVASTUTAJA', 'POOLETA']) expect(JSON.stringify(x)).toContain(w); };

it('valmis mäng: planeerimine, lahing ja järelarutelu näitavad ainult oma poole vastutusalasid', async () => {
  const boss = await login('juht', true), ann = await login('ann'), rob = await login('rob');
  const op = (await call('/api/ops/publish', { name: 'Alad', data, scenario: serializeScenario(scenario) }, boss)).data.op;
  await call('/api/ops/meta', { id: op.id, shared: true }, boss);
  const get = async (role: unknown, who: string) => (await call('/api/ops/get', { id: op.id, role }, who)).data;
  // kiht on mõlemale jagatud, aga vastutusalad ei lähe ka siis teisele poolele
  only(await get(blue, ann), 'b'); only(await get(red, rob), 'r'); only(await get(red, boss), 'r'); both(await get(lead, boss));

  const a = await socket(ann), r = await socket(rob), j = await socket(boss);
  a.say({ t: 'create', op: op.id, role: blue });
  const { code } = await a.until((m) => m.t === 'joined' || m.t === 'created');
  r.say({ t: 'join', code, role: red }); await r.until((m) => m.t === 'joined');
  j.say({ t: 'join', code, role: lead }); both(await j.until((m) => m.t === 'joined'));
  // admin, kes on valinud poole, saab kõiki üksusi vaadata, aga mitte teise poole alasid
  const s = await socket(boss);
  s.say({ t: 'join', code, role: blue, lead: true }); await s.until((m) => m.t === 'joined');
  s.say({ t: 'control', eye: { vision: 'all', side: 'b' } }); expect((await s.until((m) => m.t === 'scene')).scenario.units).toHaveLength(2);
  a.say({ t: 'control', paused: false });
  await a.until((m) => m.t === 'state' && m.view.t > 0);
  a.say({ t: 'control', end: true });
  for (const x of [a, r]) await x.until((m) => m.t === 'state' && m.view.over);
  only(a.inbox, 'b'); only(r.inbox, 'r'); only(s.inbox, 'b');
  for (const x of [a, r, j, s]) x.ws.close();

  const aar = async (who: string, role?: unknown) => { const x = await call('/api/aar', { code, role }, who); expect(x.status).toBe(200); return x.data; };
  // rolli väljamõtlemine ei aita: mängija pool tuleb mängu kirjest
  only(await aar(ann), 'b'); only(await aar(ann, red), 'b'); only(await aar(ann, lead), 'b'); only(await aar(rob, red), 'r');
  only(await aar(boss, blue), 'b'); both(await aar(boss, lead));
  // salvestatud mängu ennast ei muudeta
  both(JSON.parse(app.db.op(op.id)!.data));
}, 20_000);

it('avalik plaan: avaja koopias on ainult tema poole vastutusalad, omaniku plaan ei muutu', async () => {
  const own = await login('omanik'), eva = await login('eva'), adm = await login('juht2', true);
  const { id } = (await call('/api/plans/save', { name: 'Avalik', data, shared: true }, own)).data.plan;
  const copy = async (who: string, role?: unknown) => (await call('/api/plans/copy', { id, role }, who)).data;
  const mine = await copy(eva, blue);
  only(mine, 'b');
  expect(mine.plan.data.features.some((f: any) => f.id === 'b1')).toBe(true);
  expect(await copy(eva, blue)).toMatchObject({ created: false, plan: { id: mine.plan.id } });
  // teise poole valinud avaja saab uue koopia oma poole aladega
  const other = await copy(eva, red);
  expect(other.created).toBe(true); only(other, 'r');
  // ilma õiguseta küsitud mängu juhi roll ei anna kummagi poole alasid
  const none = JSON.stringify((await call('/api/plans/copy', { id, role: lead, fresh: true }, eva)).data);
  expect(none).not.toMatch(/VASTUTAJA|POOLETA/);
  both(await copy(adm, lead));
  both((await call('/api/plans/get', { id }, own)).data);
});

it('ülema käsu juurde pandud üksused ja jooned lähevad ainult oma poolele', () => {
  const s = (id: string, aff: string, o = {}) => ({ id, kind: 'symbol', aff, up: true, by: '1k kü', ...o });
  const all = [s('sinOma', 'F'), s('sinOletus', 'H', { est: 'b' }), s('punOma', 'H'), s('punOletus', 'F', { est: 'r' }), { id: 'pariis', kind: 'symbol', aff: 'H' }, { id: 'nool', kind: 'graphic', gtype: 'axis', color: 'r', est: 'b', up: true, by: '1k kü' }];
  const ids = (side: 'b' | 'r' | null) => dropForeign(all, side).map((f: any) => f.id);
  expect(ids('b')).toEqual(['sinOma', 'sinOletus', 'pariis', 'nool']);
  expect(ids('r')).toEqual(['punOma', 'punOletus', 'pariis']);
  expect(ids(null)).toEqual(['pariis']);
});

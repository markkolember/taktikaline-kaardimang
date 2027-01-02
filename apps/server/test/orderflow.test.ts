// Markko 2026-12-31: ülema käsk läheb ise otsesele alluvale; vastane seda ei näe ja kellegi töö ei kao.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { emptyBrief, flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-flow-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });
async function call(path: string, body: unknown, cookie = '') {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json() as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
async function login(name: string, admin = false) {
  if (!app.db.userByName(name)) app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}
async function client(cookie: string) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  const until = async (f: (m: any) => boolean) => { for (let i = 0; i < 500; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error('sõnumit ei tulnud'); };
  return { ws, inbox, until, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

const coy = { kind: 'side', side: 'b', node: 'b.1' }, plt = { kind: 'side', side: 'b', node: 'b.1.1' }, red = { kind: 'side', side: 'r', node: 'r.1' };
const scenario: Scenario = {
  id: 's', name: 'Op', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 1, seed: 1, objectives: [], briefs: {},
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
};
const plan = (tom = false) => ({ version: 1, name: 'Op', layers: [{ id: 'l', name: 'Alg', visible: true }], activeLayer: 'l', features: [{ id: 'b1', kind: 'symbol', layer: 'l', aff: 'F' }, { id: 'r1', kind: 'symbol', layer: 'l', aff: 'H' }], briefs: {}, tom: { on: tom, thinkMin: 15, planMin: 30, moveM: 300 } });
const save = (concept: string, x = 300, marks: string[] = []) => {
  const brief = { ...emptyBrief(), text: { concept } };
  return { data: { layers: [], features: marks.map((id) => ({ id, kind: 'graphic', gtype: 'trench', color: 'b' })), moves: {}, brief }, part: { units: [{ ...scenario.units[0], x }], graphics: [], brief } };
};
async function publish(name: string, tom = false) {
  const boss = await login('boss', true), op = (await call('/api/ops/publish', { name, data: plan(tom), scenario: serializeScenario(scenario) }, boss)).data.op;
  await call('/api/ops/meta', { id: op.id, shared: true }, boss);
  return { id: op.id as number, boss };
}

describe('käsk ülemalt alluvale', () => {
  it('valmis mäng: ülem ja alluv salvestavad korraga, kumbki oma käsu; kaarti üle ei kirjutata', async () => {
    const { id, boss } = await publish('Voog'), ann = await login('ann'), eve = await login('eve'), rob = await login('rob');
    const put = (role: object, who: string, rev: number | null, x: object) => call('/api/ops/side', { id, role, rev, ...x }, who), given = async (role: object, who: string) => (await call('/api/ops/given', { id, role }, who)).data.order;
    const a1 = await put(coy, ann, null, save('KOMPANII KÄSK', 700, ['j1']));
    expect(await given(plt, eve)).toMatchObject({ brief: { text: { concept: 'KOMPANII KÄSK' } } });
    expect([await given(coy, ann), await given(red, rob)]).toEqual([null, null]);
    // alluv avas mängu enne ülema salvestust: tema käsk läheb läbi ja ülema kaart jääb alles
    expect((await put(plt, eve, null, save('RÜHMA KÄSK', 300))).data.error).toBe('opChanged');
    const e1 = await put(plt, eve, null, { ...save('RÜHMA KÄSK', 300), map: false });
    expect(e1.data).toMatchObject({ fresh: true });
    const side = (await call('/api/ops/get', { id, role: plt }, eve)).data.sides.b;
    expect(side.data.features.map((f: any) => f.id)).toEqual(['j1']);
    expect([side.data.orders['b.1'].brief.text.concept, side.data.orders['b.1.1'].brief.text.concept]).toEqual(['KOMPANII KÄSK', 'RÜHMA KÄSK']);
    // ülem muudab kaarti ja käsku, kuigi alluv salvestas vahepeal oma käsu
    const a2 = await put(coy, ann, a1.data.rev, save('UUS KÄSK', 900, ['j1', 'j2']));
    expect(a2.status).toBe(200);
    expect((await given(plt, eve)).brief.text.concept).toBe('UUS KÄSK');
    // sama ametikoha vana seis ja vana kaart ikka läbi ei lähe
    expect((await put(coy, ann, a1.data.rev, save('VANA', 900))).data.error).toBe('opChanged');
    expect((await put(plt, eve, e1.data.rev, save('RÜHMA KÄSK 2', 300, ['j9']))).data.error).toBe('opChanged');
    // mäng: mõlema käsud ja ülema üksuse koht; arhiivis on kõik versioonid; punane ei näe midagi
    const part = JSON.parse(app.db.opSide(id, 'b')!.part);
    expect(part.units[0].x).toBe(900); expect(part.brief.text.concept).toMatch(/UUS KÄSK\n.*RÜHMA KÄSK/);
    expect((await call('/api/orders', { op: id, role: coy }, ann)).data.list.filter((v: any) => v.part === 'bat' || v.part === 'man').length).toBeGreaterThan(1);
    expect(JSON.stringify([(await call('/api/ops/get', { id, role: red }, rob)).data, (await call('/api/orders', { op: id, role: red }, rob)).data])).not.toMatch(/KÄSK/);
    expect((await call('/api/ops/get', { id, role: { kind: 'admin' } }, boss)).data.sides.b.data.brief.text.concept).toMatch(/UUS KÄSK/);
  });

  it('TOM: alluv kirjutab oma käsu, kaart ja valmisolek jäävad ülema omaks, ülema käsk tuleb kohe', async () => {
    const { id } = await publish('TomVoog', true), a = await client(await login('ann2')), e = await client(await login('eve2')), r = await client(await login('rob2'));
    a.send({ t: 'create', op: id, role: coy });
    const { code } = await a.until((m) => m.t === 'joined');
    e.send({ t: 'join', code, role: plt }); r.send({ t: 'join', code, role: red });
    expect((await e.until((m) => m.t === 'tom' && m.tom.text)).tom).toMatchObject({ write: false, text: true, boss: 'ann2' });
    await r.until((m) => m.t === 'joined');
    a.send({ t: 'control', paused: false });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'think');
    a.send({ t: 'ready', ready: true }); r.send({ t: 'ready', ready: true });
    await e.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
    a.send({ t: 'plan', ...save('TOM KÄSK', 400, ['j1']) });
    await e.until((m) => m.t === 'sidePlan' && m.data.orders['b.1']?.brief.text.concept === 'TOM KÄSK');
    a.send({ t: 'ready', ready: true });
    await e.until((m) => m.t === 'tom' && m.tom.phase === 'plan' && m.tom.ready.b);
    e.send({ t: 'plan', ...save('ALLUVA KÄSK', 10) });
    const got = await a.until((m) => m.t === 'sidePlan' && m.data.orders['b.1.1']);
    expect(got.data).toMatchObject({ features: [{ id: 'j1' }], orders: { 'b.1': { brief: { text: { concept: 'TOM KÄSK' } } } } });
    const tom = [...(app.rooms as any).rooms.values()].at(-1).tom;
    expect([tom.ready.b, tom.sides.b.part.units[0].x]).toEqual([true, 400]);
    expect(JSON.stringify(r.inbox)).not.toMatch(/KÄSK/); expect(JSON.stringify(e.inbox)).not.toContain('"local"');
    for (const x of [a, e, r]) x.ws.close();
  });
});

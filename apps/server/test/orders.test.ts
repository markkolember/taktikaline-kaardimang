import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { emptyBrief, flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

let dir = '', base = '', app: ReturnType<typeof createApp>, now = Date.now();
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-orders-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
  // kell on testi käes: muudatuste vahe otsustab, kas tekib uus versioon
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});
beforeEach(() => { now += 3600_000; });
afterAll(() => { vi.restoreAllMocks(); app.close(); rmSync(dir, { recursive: true, force: true }); });
const later = (min = 2) => { now += min * 60_000; };

async function call(path: string, body?: unknown, cookie = '') {
  const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json() as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
async function login(name: string, admin = false) {
  app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}
async function client(cookie: string) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  const until = async (t: string) => { for (let i = 0; i < 500; i++) { const k = inbox.findIndex((m) => m.t === t); if (k >= 0) return inbox.splice(k, 1)[0]; await new Promise((r) => setTimeout(r, 10)); } throw new Error(`${t} ei tulnud: ${JSON.stringify(inbox.filter((m) => m.t === 'error'))}`); };
  const send = (m: unknown) => ws.send(JSON.stringify(m));
  return { ws, until, send, log: async (id?: number) => { send({ t: 'orders', id }); return until('orders'); } };
}
const text = (x: Record<string, string>) => ({ ...emptyBrief(), text: x });
const plan = (briefs: object, more = {}) => ({ version: 1, name: 'P', layers: [{ id: 'l', name: 'L', visible: true }], activeLayer: 'l', features: [] as any[], area: null, briefs, ...more });
function writer(cookie: string) {
  let rev: number | null = null;
  return async (data: unknown, more = {}) => { const r = await call('/api/draft/save', { rev, data, link: null, ...more }, cookie); expect(r.status).toBe(200); rev = r.data.rev; };
}
const admin = { kind: 'admin' }, blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' };
const orders = async (cookie: string, q: object = {}) => (await call('/api/orders', { role: admin, ...q }, cookie)).data.list as any[];
const short = (l: any[]) => l.map((v) => `${v.tier}.${v.part}`);
const body = async (cookie: string, q: object) => JSON.parse((await call('/api/orders', { role: admin, ...q }, cookie)).data.data || '{}');

const scenario: Scenario = {
  id: 's', name: 'M', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 2, seed: 1, objectives: [],
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'S', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'P', x: 4700, y: 2700, route: [] }],
};

describe('käskude arhiiv', () => {
  it('muutunud osa saab uue versiooni ja vana jääb alles; järjestikune kirjutamine on üks versioon', async () => {
    const a = await login('ark1'), b = await login('ark2'), save = writer(a);
    await save(plan({ ab: text({ pSit: 'vana', pUp: 'tahe' }) }));
    expect(short(await orders(a)).sort()).toEqual(['ab.sit', 'ab.up']);
    later();
    await save(plan({ ab: text({ pSit: 'uu', pUp: 'tahe' }) }));
    now += 20_000;
    await save(plan({ ab: text({ pSit: 'uus', pUp: 'tahe' }) }));
    const l = await orders(a), sit = l.filter((v) => v.part === 'sit');
    expect(l).toHaveLength(3);
    expect(sit.map((v) => [v.now, v.by])).toEqual([[true, 'ark1'], [false, 'ark1']]);
    expect((await body(a, { id: sit[0].id })).text.pSit).toBe('uus');
    expect((await body(a, { id: sit[1].id })).text.pSit).toBe('vana');
    // kohe tagasi võetud muudatus versiooni ei jäta
    await save(plan({ ab: text({ pSit: 'vana', pUp: 'tahe' }) }));
    expect((await orders(a)).filter((v) => v.part === 'sit')).toHaveLength(1);
    // teine kasutaja ei näe midagi; valitud pool näeb ainult oma käske
    expect(await orders(b)).toEqual([]);
    expect((await call('/api/orders', { id: sit[1].id }, b)).data.data).toBe(null);
    expect(await orders(a, { role: red })).toEqual([]);
    expect((await call('/api/orders', {})).status).toBe(401);
  });

  it('arhiiv läheb mustandist salvestatud plaani kaasa, ei segune uue plaaniga ja kustub koos plaaniga', async () => {
    const a = await login('ark3'), save = writer(a), one = plan({ b: text({ concept: 'esimene' }) }), two = plan({ b: text({ concept: 'teine' }) });
    await save(one); later(); await save(two);
    const id = (await call('/api/plans/save', { id: null, name: 'P', data: two }, a)).data.plan.id;
    expect(short(await orders(a, { plan: id }))).toEqual(['b.bat', 'b.bat']);
    await save(two, { link: { planId: id } });
    later();
    await save(plan({}), { keep: true, opened: true });
    expect(await orders(a)).toEqual([]);
    later();
    await save(plan({ b: text({ concept: 'muu plaan' }) }));
    expect(await orders(a)).toHaveLength(1);
    expect(await orders(a, { plan: id })).toHaveLength(2);
    // salvestamata plaani arhiiv tuleb varasema seisuga tagasi
    later();
    await save(plan({}), { keep: true, opened: true });
    const state = (await call('/api/draft/states', undefined, a)).data.states[0].id;
    expect(await orders(a)).toEqual([]);
    await save(plan({ b: text({ concept: 'muu plaan' }) }), { keep: true, opened: true, state });
    expect(await orders(a)).toHaveLength(1);
    await call('/api/plans/delete', { id }, a);
    expect(app.db.orders.has(`p:${id}`)).toBe(false);
  });

  it('enne seda uuendust tehtud plaanist jääb alles ka esimene seis', async () => {
    const a = await login('ark4'), user = app.db.userByName('ark4')!, old = plan({ ab: text({ order: 'enne' }) });
    const { id } = app.db.savePlan(user.id, null, 'P', JSON.stringify(old))!;
    later();
    await writer(a)(plan({ ab: text({ order: 'pärast' }) }), { link: { planId: id }, keep: true, opened: true });
    const l = await orders(a, { plan: id });
    expect(l.map((v) => v.by)).toEqual(['ark4', null]);
    expect((await body(a, { plan: id, id: l[1].id })).text.order).toBe('enne');
  });

  it('valmis mängus näeb pool ainult oma käske ega näe enne kätteandmist tehtud katsetusi; mäng saab arhiivi kaasa', async () => {
    const boss = await login('arkboss', true), ann = await login('arkann'), rob = await login('arkrob');
    const zone = { id: 'z', kind: 'graphic', layer: 'l', gtype: 'area', color: 'r', label: 'PUNASE ALA', coords: [[24, 59], [24.01, 59], [24, 59.01]] };
    const publish = (briefs: object, more = {}) => call('/api/ops/publish', { name: 'M', data: plan(briefs, { features: [zone] }), scenario: serializeScenario(scenario), ...more }, boss);
    const op = (await publish({ ab: text({ pUp: 'KATSETUS' }), ar: text({ pUp: 'PUNASE KÄSK' }) })).data.op.id;
    later(); await publish({ ab: text({ pUp: 'kehtiv' }), ar: text({ pUp: 'PUNASE KÄSK' }) }, { id: op });
    await call('/api/ops/meta', { id: op, shared: true }, boss);
    later(); await publish({ ab: text({ pUp: 'uuem' }), ar: text({ pUp: 'PUNASE KÄSK' }) }, { id: op });
    const texts = async (c: string, role: object) => { const out: string[] = []; for (const v of await orders(c, { op, role })) out.push(JSON.stringify(await body(c, { op, role, id: v.id }))); return out.join(); };
    const seen = await texts(ann, blue);
    expect(seen).toContain('kehtiv'); expect(seen).toContain('uuem');
    expect(seen).not.toContain('KATSETUS'); expect(seen).not.toContain('PUNASE');
    // vastase versiooni ei saa ka numbri järgi, ja teist poolt valida ei saa
    const foreign = (await orders(boss, { op })).find((v) => v.tier === 'ar').id;
    expect((await call('/api/orders', { op, role: blue, id: foreign }, ann)).data.data).toBe(null);
    expect((await call('/api/orders', { op, role: red }, ann)).status).toBe(403);
    expect(await texts(boss, admin)).toContain('KATSETUS');

    const part = (brief: object) => ({ units: [], graphics: [], brief });
    const s1 = await call('/api/ops/side', { id: op, role: blue, rev: null, data: { layers: [], features: [], brief: text({ concept: 'mõte 1' }) }, part: part(text({ concept: 'mõte 1' })) }, ann);
    later(); await call('/api/ops/side', { id: op, role: blue, rev: s1.data.rev, data: { layers: [], features: [], brief: text({ concept: 'mõte 2' }) }, part: part(text({ concept: 'mõte 2' })) }, ann);

    const a = await client(ann), b = await client(rob);
    a.send({ t: 'create', op, role: blue }); const { code } = await a.until('joined');
    b.send({ t: 'join', code, role: red }); await b.until('joined');
    const mine = (await a.log()).list, theirs = (await b.log()).list;
    expect(short(mine).sort()).toEqual(['ab.up', 'ab.up', 'b.bat', 'b.bat']);
    expect(new Set(theirs.map((v: any) => v.tier))).toEqual(new Set(['ar']));
    expect((await b.log(mine[0].id)).data).toBe(null);
    expect(JSON.parse((await a.log(mine.at(-1).id)).data).text.pUp).toBe('kehtiv');

    // aegumisel jääb arhiiv alles, kustub alles koos mänguga
    const room = (app.rooms as any).rooms.get(code); room.expires = now - 1;
    await vi.waitFor(() => expect(app.db.game(code)).not.toBe(null));
    expect(app.db.orders.has(`g:${code}`)).toBe(true);
    expect((await call('/api/admin/expired', { code, delete: true }, boss)).status).toBe(200);
    expect(app.db.orders.has(`g:${code}`)).toBe(false);
    a.ws.close(); b.ws.close();
    await call('/api/ops/delete', { id: op }, boss);
    expect(app.db.orders.has(`o:${op}`)).toBe(false);
  });

  it('oma plaanist tehtud mäng saab arhiivi kaasa', async () => {
    const a = await login('ark5'), save = writer(a), briefs = { b: text({ concept: 'lõplik' }) };
    await save(plan({ b: text({ concept: 'mustand' }) })); later(); await save(plan(briefs));
    const c = await client(a);
    c.send({ t: 'create', scenario: serializeScenario({ ...scenario, briefs } as Scenario), role: blue, ai: 'r', archive: true }); await c.until('created');
    expect(short((await c.log()).list)).toEqual(['b.bat', 'b.bat']);
    c.ws.close();
  });

  it('TOM-is läheb mustand arhiivi kirjutaja nimega ja teine pool seda ei näe', async () => {
    const boss = await login('arkboss2', true), ann = await login('arktom1'), rob = await login('arktom2');
    const op = (await call('/api/ops/publish', { name: 'T', data: plan({ ab: text({ mission: 'hoia' }) }, { tom: { on: true, thinkMin: 15, planMin: 30, moveM: 300 } }), scenario: serializeScenario(scenario) }, boss)).data.op.id;
    await call('/api/ops/meta', { id: op, shared: true }, boss);
    const a = await client(ann), b = await client(rob);
    a.send({ t: 'create', op, role: blue }); const { code } = await a.until('joined');
    b.send({ t: 'join', code, role: red }); await b.until('joined');
    expect((await a.log()).list).toEqual([]); // enne kella käivitumist on olukord peidus
    a.send({ t: 'control', paused: false }); await a.until('tomPlan');
    const draft = (s: string) => ({ t: 'plan', data: { layers: [], features: [], brief: text({ sC1: s }) }, part: { units: [], graphics: [], brief: text({ sC1: s }) } });
    a.send(draft('jä')); a.send(draft('järeldus'));
    const l = (await a.log()).list;
    expect(l.map((v: any) => [v.tier, v.part, v.by])).toEqual([['b', 'sol', 'arktom1'], ['ab', 'up', 'arkboss2']]);
    expect(JSON.parse((await a.log(l[0].id)).data).text.sC1).toBe('järeldus');
    expect((await b.log()).list).toEqual([]);
    a.ws.close(); b.ws.close();
  });
});

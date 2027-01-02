import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { drawConditions, emptyBrief, flatTerrain, localMin, parseTom, serializeScenario, toLngLat, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

// --- Testiserver ajutises kaustas; taaskäivitus tähendab sama kausta uue serveriga ---
let dir = '', base = '', app: ReturnType<typeof createApp>;
async function start() {
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
}
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'tkm-tom-')); await start(); });
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(path: string, body?: unknown, cookie = '') {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
  const until = async (f: (m: any) => boolean) => {
    for (let i = 0; i < 1000; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error('sõnumit ei tulnud');
  };
  return { ws, inbox, until, send: (m: unknown) => ws.send(JSON.stringify(m)), tom: () => inbox.filter((m) => m.t === 'tom').at(-1)?.tom };
}
const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const room = () => [...(app.rooms as any).rooms.values()].at(-1);

// --- Olukord: üks sinine ja üks punane jagu, kummalegi oma ülesanne ---
const blue = { kind: 'side', side: 'b', node: 'b' }, plt = { kind: 'side', side: 'b', node: 'b.1.1.u' }, red = { kind: 'side', side: 'r', node: 'r' };
const briefs = { ab: { ...emptyBrief(), text: { mission: 'SININE ÜLESANNE' } }, ar: { ...emptyBrief(), text: { mission: 'PUNANE ÜLESANNE' } } };
const plan = {
  version: 1, name: 'TOM', layers: [{ id: 'l', name: 'Sinine', visible: true }, { id: 'lr', name: 'Punane kiht', visible: true }], activeLayer: 'l',
  features: [{ id: 'b1', kind: 'symbol', layer: 'l', aff: 'F' }, { id: 'r1', kind: 'symbol', layer: 'lr', aff: 'H' }], briefs, tom: { on: true, thinkMin: 15, planMin: 30, moveM: 300 },
};
const scenario: Scenario = {
  id: 's', name: 'TOM', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 2, seed: 1, objectives: [], briefs,
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
};
const draft = (u: Partial<Scenario['units'][0]>, id = 'b1', concept = 'mõte') => {
  const brief = { ...emptyBrief(), text: { concept } };
  return { t: 'plan', data: { layers: [], features: [], brief }, part: { units: [{ ...scenario.units.find((x) => x.id === id)!, ...u }], graphics: [], brief } };
};

describe('taktikaline otsustusmäng', () => {
  it('olukord avaneb kellaga, etapid vahetuvad, plaan läheb lukku, elab üle taaskäivituse ja jõuab järelarutellu', async () => {
    const boss = await login('boss', true), ann = await login('ann'), rob = await login('rob'), eve = await login('eve');
    const op = (await call('/api/ops/publish', { name: 'TOM', data: plan, scenario: serializeScenario(scenario) }, boss)).data.op;
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    // mängija näeb loendis, et see on TOM, aga olukorda ette lugeda ei saa
    expect((await call('/api/ops', undefined, ann)).data.ops).toMatchObject([{ id: op.id, tom: true }]);
    expect((await call('/api/ops/get', { id: op.id, role: blue }, ann)).data.error).toBe('tomOp');

    const a = await client(ann), b = await client(rob);
    a.send({ t: 'create', op: op.id, role: blue });
    const j = await a.until((m) => m.t === 'joined');
    b.send({ t: 'join', code: j.code, role: red });
    await b.until((m) => m.t === 'joined');
    expect(j.tom).toMatchObject({ phase: 'wait', left: 900, write: true });
    expect(JSON.stringify([a.inbox, b.inbox])).not.toMatch(/ÜLESANNE/);
    b.send({ t: 'control', paused: false }); // kella käivitab ainult looja
    await pause();
    expect(b.tom().phase).toBe('wait');

    a.send({ t: 'control', paused: false });
    await b.until((m) => m.t === 'tomPlan');
    await a.until((m) => m.t === 'tomPlan');
    expect(a.tom()).toMatchObject({ phase: 'think', paused: false });
    expect(JSON.stringify(a.inbox)).toMatch(/SININE ÜLESANNE/);
    expect(JSON.stringify(a.inbox)).not.toMatch(/PUNANE|Punane/);
    expect(JSON.stringify(b.inbox)).not.toMatch(/SININE/);
    // aega saab peatada ainult admin
    a.send({ t: 'control', paused: true });
    await a.until((m) => m.t === 'error' && m.message === 'tomPause');

    // lahtimõtlemise ajal läheb plaani ainult tekst
    a.send(draft({ x: 500 }, 'b1', 'esimene mõte'));
    await pause();
    expect(room().tom.sides.b.part).toMatchObject({ units: [], brief: { text: { concept: 'esimene mõte' } } });
    a.send({ t: 'ready', ready: true });
    await b.until((m) => m.t === 'tom' && m.tom.ready.b);
    b.send({ t: 'ready', ready: true });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
    expect(a.tom().left).toBeGreaterThan(1790);

    // rühmaülem näeb pataljoniülema tööd, aga ei kirjuta seda üle; vastane ei näe midagi
    const c = await client(eve);
    c.send({ t: 'join', code: j.code, role: plt });
    expect((await c.until((m) => m.t === 'tom')).tom).toMatchObject({ write: false, writer: 'ann' });
    c.send({ t: 'ready', ready: true });
    await c.until((m) => m.t === 'error' && m.message === 'tomWriter');
    a.send(draft({ x: 2000, route: [[2500, 300]] }, 'b1', 'SALAJANE MÕTE'));
    await c.until((m) => m.t === 'sidePlan' && m.data.brief.text.concept === 'SALAJANE MÕTE');
    await pause();
    expect(JSON.stringify(b.inbox)).not.toMatch(/SALAJANE/);
    // enne lahingut mänguseisu ei saadeta
    expect(a.inbox.some((m) => m.t === 'state')).toBe(false);

    // taaskäivitus: etapp, kell ja mustand jäävad alles
    const left = room().tom.left;
    for (const x of [a, b, c]) x.ws.close();
    app.close();
    await start();
    expect(room().tom).toMatchObject({ phase: 'plan', sides: { b: { data: { brief: { text: { concept: 'SALAJANE MÕTE' } } } } } });
    expect(Math.abs(room().tom.left - left)).toBeLessThan(500);
    await pause();
    const frozen = room().tom.left;
    await pause();
    expect(room().tom.left).toBe(frozen); // keegi pole kohal, kell seisab
    const a2 = await client(ann), b2 = await client(rob);
    a2.send({ t: 'join', code: j.code, role: blue }); b2.send({ t: 'join', code: j.code, role: red });
    expect((await a2.until((m) => m.t === 'tomPlan')).sides.b.brief.text.concept).toBe('SALAJANE MÕTE');
    await b2.until((m) => m.t === 'joined');
    a2.send({ t: 'control', paused: false });

    // aeg saab läbi: kell loeb üle läinud aega edasi, plaan ei lähe ise lukku ja mängija saab veel kirjutada
    a2.send({ t: 'control', next: true });
    await a2.until((m) => m.t === 'error' && m.message === 'adminOnly'); // enne aja lõppu ainult admin
    room().tom.left = -65_000;
    await a2.until((m) => m.t === 'tom' && m.tom.left <= -65);
    await b2.until((m) => m.t === 'tom' && m.tom.left <= -65);
    expect(room().tom.phase).toBe('plan');
    expect(a2.inbox.some((m) => m.t === 'scenario')).toBe(false);
    b2.send({ t: 'control', next: true }); // edasi viib mängu looja, mitte iga mängija
    await b2.until((m) => m.t === 'error' && m.message === 'adminOnly');
    expect(room().tom.phase).toBe('plan');
    a2.send({ t: 'control', next: true });

    // plaan lukku, üksus on algkohast kõige rohkem 300 m kaugusel ja lahing käib
    const sc = await a2.until((m) => m.t === 'scenario');
    expect(sc.scenario.units).toMatchObject([{ id: 'b1', x: 600, route: [[2500, 300]] }]);
    expect((await b2.until((m) => m.t === 'scenario')).scenario.units.map((u: any) => u.id)).toEqual(['r1']);
    await a2.until((m) => m.t === 'state' && m.view.t > 0 && !m.paused);
    a2.send(draft({ x: 300 }));
    // salvestus tekib kohe lahingu alguses, aga mängija ei näe seda enne lõppu, muidu oleks vastane näha
    expect((await call('/api/aar', { code: j.code }, rob)).data.error).toBe('aarRunning');
    const live = (await call('/api/results', undefined, rob)).data.results;
    expect(live).toMatchObject([{ running: true }]);
    expect(live[0].aar).toBeUndefined();
    expect((await call('/api/aar', { code: j.code }, boss)).status).toBe(200);
    a2.send({ t: 'control', speed: 30 });
    await a2.until((m) => m.t === 'state' && m.view.t > 60);
    a2.send({ t: 'control', end: true });
    await a2.until((m) => m.t === 'state' && m.view.over);
    await a2.until((m) => m.t === 'tom' && m.tom.phase === 'done');

    // osalejad ja admin näevad mõlemat poolt, kõrvaline mitte
    const res = (await call('/api/results', undefined, ann)).data.results[0];
    expect(res).toMatchObject({ name: expect.stringMatching(/^TOM .*\bann\b.* \d{8} \d{4}$/), aar: j.code });
    expect((await call('/api/results', undefined, ann)).data.results).toHaveLength(1);
    expect(res.running).toBeUndefined();
    expect(res.who).toBeUndefined();
    const zed = await login('zed');
    expect((await call('/api/results', undefined, zed)).data.results[0].aar).toBeUndefined();
    expect((await call('/api/aar', { code: j.code }, zed)).status).toBe(403);
    for (const who of [boss, eve]) expect((await call('/api/aar', { code: j.code }, who)).status).toBe(200);
    const { head, frames, info } = (await call('/api/aar', { code: j.code }, rob)).data;
    expect(info.who).toBeUndefined();
    expect(head.scenario.units.map((u: any) => u.id).sort()).toEqual(['b1', 'r1']);
    expect(head.scenario.briefs.b.text.concept).toBe('SALAJANE MÕTE');
    expect(frames[0]).toMatchObject({ t: 0 });
    expect(frames.at(-1).t).toBeGreaterThan(60);
    expect(frames.map((f: any) => f.t)).toEqual([...frames.map((f: any) => f.t)].sort((x: number, y: number) => x - y));
    a2.ws.close(); b2.ws.close();
  }, 20_000);

  it('juhuslik ilm ja kellaaeg selguvad kella käivitamisel ja kehtivad nii plaanis kui ka lahingus', async () => {
    const boss = await login('boss', true), tl = [{ id: 't', start: 645, end: 660, text: 'x', who: '', indirect: false }];
    const bf = { ab: { ...briefs.ab, timeline: tl } }, data = { ...plan, startMin: 600, month: 12, date: '2026-12-24', briefs: bf, tom: { ...plan.tom, weather: 'random', clock: 'random' } };
    const id = (await call('/api/ops/publish', { name: 'TOM2', data, scenario: serializeScenario({ ...scenario, startMin: 600, month: 12, date: '2026-12-24', briefs: bf }) }, boss)).data.op.id;
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const a = await client(boss);
      a.send({ t: 'create', op: id, role: blue, ai: 'r' });
      expect((await a.until((m) => m.t === 'joined')).tom.set).toMatchObject({ weather: 'random', clock: 'random' });
      a.send({ t: 'control', paused: false });
      const p = (await a.until((m) => m.t === 'tomPlan')).data, sc = (await a.until((m) => m.t === 'scenario')).scenario, tom = room().tom;
      expect(p.startMin % 15).toBe(0);
      // kuupäev ja pilvisus jõuavad andmebaasist nii plaani kui ka mängu
      expect([p.date, sc.date, sc.month]).toEqual(['2026-12-24', '2026-12-24', 12]);
      expect(sc.weather.cloud).toBeGreaterThanOrEqual(0);
      expect(p).toMatchObject({ startMin: sc.startMin, weather: sc.weather, weatherMode: 'fixed' });
      expect(p.briefs.ab.timeline[0]).toMatchObject({ start: p.startMin + 45, end: p.startMin + 60 });
      a.send({ t: 'ready', ready: true });
      await a.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
      a.send({ t: 'ready', ready: true });
      await a.until((m) => m.t === 'state' && m.view.t > 0);
      const g = [...(app.rooms as any).rooms.values()].find((r: any) => r.tom === tom).game;
      expect(g).toMatchObject({ weather: sc.weather, scenario: { startMin: sc.startMin } });
      seen.add(JSON.stringify([sc.startMin, sc.weather]));
      a.ws.close();
    }
    expect(seen.size).toBeGreaterThan(3);
    // algolukord ise ei muutu
    expect(JSON.parse(app.db.op(id)!.data)).toMatchObject({ startMin: 600, date: '2026-12-24' });
  }, 20_000);

  it('planeerimine ja käsud on järelarutelus ning lahingu saab enne aega lõpetada', async () => {
    const boss = await login('boss', true), id = app.db.ops().find((o) => o.name === 'TOM')!.id, a = await client(boss);
    a.send({ t: 'create', op: id, role: blue, ai: 'r' });
    const { code } = await a.until((m) => m.t === 'joined');
    a.send({ t: 'control', paused: false });
    await a.until((m) => m.t === 'tomPlan');
    a.send(draft({}, 'b1', 'mõtlen'));
    a.send({ t: 'ready', ready: true });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
    a.send(draft({ x: 500 }, 'b1', 'mõtlen'));
    a.send({ t: 'ready', ready: true });
    await a.until((m) => m.t === 'state' && m.view.t > 0);
    a.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [900, 900] } });
    await pause();
    a.send({ t: 'control', end: true });
    expect((await a.until((m) => m.t === 'state' && m.view.over)).view.over.reason).toBe('ended');
    const { head, frames } = (await call('/api/aar', { code }, boss)).data;
    const acts = head.plan.filter((p: any) => p.side === 'b').flatMap((p: any) => p.acts);
    expect(acts).toEqual(expect.arrayContaining([{ k: 'start' }, { k: 'text', f: 'concept', text: 'mõtlen' }, { k: 'move', name: 'Sinine', m: 200 }, { k: 'ready' }]));
    expect(frames.flatMap((f: any) => f.o ?? [])).toMatchObject([{ by: 'boss', side: 'b', o: { kind: 'move', to: [900, 900] } }]);
    a.ws.close();
  }, 20_000);

  it('päris kohalik kellaaeg on Eesti aeg', () => {
    expect(localMin(new Date('2026-12-25T10:05:00Z'))).toBe(12 * 60 + 5);
    expect(localMin(new Date('2026-07-01T22:30:00Z'))).toBe(90);
    const set = parseTom({ on: true, clock: 'real' });
    expect(drawConditions(set, scenario, plan, Math.random, () => 777)).toMatchObject({ scenario: { startMin: 777 }, plan: { startMin: 777 } });
    expect(drawConditions(parseTom({ on: true }), scenario, plan)).toEqual({ scenario, plan });
  });

  it('arvuti vastu algab järgmine etapp kohe, kui mängija on valmis', async () => {
    const boss = await login('boss', true);
    const id = app.db.ops()[0].id, a = await client(boss);
    a.send({ t: 'create', op: id, role: blue, ai: 'r' });
    await a.until((m) => m.t === 'joined');
    a.send({ t: 'control', paused: false });
    await a.until((m) => m.t === 'tomPlan');
    a.send({ t: 'control', paused: true });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'think' && m.tom.paused);
    a.send({ t: 'control', paused: false });
    a.send({ t: 'ready', ready: true });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
    a.send({ t: 'ready', ready: true });
    await a.until((m) => m.t === 'state' && m.view.t > 0);
    a.ws.close();
  });

  it('vastase alguspunkt: enne kella peidus, siis mustandi järgi, lahingus kaob liikuma läinud üksusega', async () => {
    const boss = await login('algus-boss', true), ann = await login('algus-ann'), rob = await login('algus-rob');
    const op = (await call('/api/ops/publish', { name: 'TOM algus', data: plan, scenario: serializeScenario(scenario) }, boss)).data.op;
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    expect((await call('/api/ops/start', { id: op.id, role: blue }, ann)).data.error).toBe('tomOp');
    const a = await client(ann), b = await client(rob);
    a.send({ t: 'create', op: op.id, role: blue });
    const j = await a.until((m) => m.t === 'joined');
    b.send({ t: 'join', code: j.code, role: red });
    await b.until((m) => m.t === 'joined');
    const r = room(), ask = async () => { const n = a.inbox.filter((m) => m.t === 'foeStart').length; a.send({ t: 'foeStart', side: 'r' }); for (let i = 0; i < 200; i++) { const l = a.inbox.filter((m) => m.t === 'foeStart'); if (l.length > n) return l.at(-1); await pause(10); } throw new Error('vastust ei tulnud'); };
    expect(await ask()).toEqual({ t: 'foeStart', points: [] });
    a.send({ t: 'control', paused: false });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'think');
    // mängija ei saa poolt ise valida: `side` väljast hoolimata tulevad punase punktid
    expect((await ask()).points).toEqual([toLngLat(scenario.bbox, 4700, 2700)]);
    r.tom.left = 0; a.send({ t: 'control', next: true });
    await a.until((m) => m.t === 'tom' && m.tom.phase === 'plan');
    b.send(draft({ x: 4600, route: [[4000, 2700]] }, 'r1', 'SALAJANE')); await pause();
    expect((await ask()).points).toEqual([toLngLat(scenario.bbox, 4600, 2700)]);
    expect(JSON.stringify(a.inbox)).not.toMatch(/SALAJANE/);
    r.tom.left = 0; a.send({ t: 'control', next: true });
    await a.until((m) => m.t === 'state');
    r.paused = true;
    const u = r.game.units.find((x: any) => x.id === 'r1');
    expect((await ask()).points).toHaveLength(1);
    u.x = u.home[0] - 200;
    expect((await ask()).points).toEqual([]);
    a.ws.close(); b.ws.close();
  });
});

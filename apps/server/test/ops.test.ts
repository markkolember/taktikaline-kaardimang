import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { flatTerrain, serializeScenario, toLngLat, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { planForSide } from '../src/ops.js';
import { WeatherSource, cloudOf, parseObservations, weatherAt } from '../src/weather.js';

// --- Testiserver ajutises kaustas, ilm tuleb näidisfailist ---
const XML = `<?xml version="1.0"?><observations timestamp="1">
<station><name>Tallinn-Harku</name><wmocode>26038</wmocode><longitude>24.602891666624284</longitude><latitude>59.398122222355134</latitude><phenomenon>Moderate snowfall</phenomenon><visibility>2.5</visibility><precipitations>0.4</precipitations><airtemperature>-3.2</airtemperature><winddirection>270</winddirection><windspeed>6.1</windspeed></station>
<station><name>Sadam &amp; co</name><longitude>24.7</longitude><latitude>59.45</latitude><phenomenon></phenomenon><visibility></visibility><airtemperature></airtemperature><winddirection></winddirection><windspeed></windspeed></station>
<station><name>Võru</name><longitude>27.02</longitude><latitude>57.85</latitude><phenomenon>Clear</phenomenon><visibility>20</visibility><airtemperature>1</airtemperature><winddirection>10</winddirection><windspeed>1</windspeed></station>
</observations>`;
let dir = '', base = '', app: ReturnType<typeof createApp>, loads = 0;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-ops-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 }, weather: new WeatherSource(async () => { loads++; return XML; }) });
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
  const set = r.headers.get('set-cookie');
  return { status: r.status, data: await r.json() as any, cookie: set ? set.split(';')[0] : '' };
}
async function login(name: string, admin = false) {
  app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}

// --- Admini plaan: üks sinine, üks punane üksus ja kummalegi oma käsk ---
const blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' }, rifle = { kind: 'side', side: 'b', node: 'b.1.1.1.5' };
const data = {
  version: 1, name: 'Op', layers: [{ id: 'l', name: 'Alg', visible: true }, { id: 'lr', name: 'Punase salajane', visible: true }], activeLayer: 'l',
  features: [{ id: 'b1', kind: 'symbol', layer: 'l', aff: 'F' }, { id: 'r1', kind: 'symbol', layer: 'lr', aff: 'H' }, { id: 'g', kind: 'graphic', layer: 'lr', color: 'r' }],
  briefs: { ab: { text: { mission: 'sinise käsk' } }, ar: { text: { mission: 'punase käsk' } } },
};
const scenario: Scenario = {
  id: 's', name: 'Op', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 1, seed: 1, objectives: [],
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
  briefs: data.briefs as any,
};
const part = (x: number) => ({ units: [{ ...scenario.units[0], x }], graphics: [{ id: 'k', gtype: 'trench', color: 'b', pts: [[1, 1], [9, 9]] }], brief: { text: { concept: 'oma mõte' } } });
const sideData = { layers: [], features: [], brief: { text: { concept: 'oma mõte' } } };

describe('operatsioonid, tulemused ja seaded', () => {
  // kihi nähtavus: ainult ühele poolele mõeldud kiht ei tohi teiseni jõuda ka siis, kui seal on tema enda värvi märk
  it('ühele poolele jagatud kiht', () => {
    const d = { layers: [{ id: 'k', name: 'Teadaolev', shared: 'b' }], features: [{ id: 'x', kind: 'symbol', layer: 'k', aff: 'H' }], briefs: {} };
    expect(planForSide(d, 'b').features).toHaveLength(1);
    expect(planForSide(d, 'r')).toMatchObject({ features: [], layers: [] });
  });
  it('arvuti taktikat näeb ainult selle poole mängija', () => {
    const d = { layers: [], features: [], briefs: {}, doctrine: { r: 'motor' } };
    expect(planForSide(d, 'b').doctrine).toBeUndefined();
    expect(planForSide(d, 'r').doctrine).toEqual({ r: 'motor' });
    // mängijate valikus valitud struktuuriüksust näeb ainult sama pool
    expect(planForSide({ ...d, structure: { b: 'b.1', r: 'r.2' } }, 'b').structure).toEqual({ b: 'b.1' });
  });
  // struktuurimallid: ainult admin, malli kasutamine muudab ühte poolt
  it('tüüpstruktuur ja enda mall', async () => {
    const adm = await login('malliadmin', true), usr = await login('mallita');
    const tpl = (act: string, b: object, who = adm) => call(`/api/org/templates/${act}`, b, who);
    // üldist struktuuri muudab ainult admin, enda malle võib teha igaüks
    expect((await call('/api/org/templates')).status).toBe(401);
    expect((await call('/api/org/templates', undefined, usr)).data.templates).toEqual([]);
    expect((await tpl('apply', { key: 'motor', side: 'r' }, usr)).status).toBe(403);
    const before = app.db.org();
    const nodes = (await tpl('apply', { key: 'motor', side: 'r' })).data.nodes;
    expect(nodes.find((n: any) => n.id === 'r').name).toMatch(/MT-LB/);
    expect(nodes.filter((n: any) => n.side === 'b')).toEqual(before.filter((n) => n.side === 'b'));
    // punase struktuur salvestatakse mallina ja võetakse siniste omaks
    const saved = (await tpl('save', { name: 'Minu', side: 'r' })).data.templates;
    expect(saved).toMatchObject([{ name: 'Minu' }]);
    const both = (await tpl('apply', { id: saved[0].id, side: 'b' })).data.nodes;
    const names = (s: string) => both.filter((n: any) => n.side === s).map((n: any) => `${n.id.slice(1)} ${n.name}`);
    expect(names('b')).toEqual(names('r'));
    expect((await tpl('delete', { id: saved[0].id })).data.templates).toEqual([]);
    expect((await tpl('apply', { id: 999, side: 'b' })).status).toBe(404);
    app.db.replaceOrg(before);
  });
  it('kasutaja enda struktuuriüksus: teised näevad ainult avalikku, muudab ainult looja', async () => {
    const me = await login('struktuuritegija@kodu.ee'), other = await login('vaataja9'), adm = await login('vaatajaadmin', true);
    const tpl = (act: string, b: object, who = me) => call(`/api/org/templates/${act}`, b, who), list = async (who: string) => (await call('/api/org/templates', undefined, who)).data.templates as any[];
    const { nodes } = (await tpl('get', { key: 'motor' })).data;
    const id = (await tpl('put', { id: null, name: 'Minu rood', nodes })).data.templates[0].id;
    expect(await list(me)).toMatchObject([{ id, name: 'Minu rood', mine: true, shared: false }]);
    for (const who of [other, adm]) {
      expect((await list(who)).some((x) => x.id === id)).toBe(false);
      for (const act of ['get', 'put', 'share', 'delete']) expect((await tpl(act, { id, name: 'x', nodes, shared: true }, who)).status).toBe(404);
    }
    await tpl('share', { id, shared: true });
    // looja nimest on näha ainult osa enne @-märki
    expect((await list(other)).find((x) => x.id === id)).toMatchObject({ by: 'struktuuritegija', mine: false, shared: true });
    expect((await tpl('get', { id }, other)).data.nodes).toHaveLength(nodes.length);
    for (const act of ['put', 'share', 'delete']) expect((await tpl(act, { id, name: 'x', nodes, shared: false }, other)).status).toBe(404);
    expect((await tpl('delete', { id })).status).toBe(200);
  });
  it('nimega mäng: selgitus, kaasas olev struktuur ja kätteandmine; algseadistus ei muutu ise', async () => {
    const adm = await login('looja', true), usr = await login('osaleja');
    const post = (act: string, b: object, who = adm) => call(`/api/ops/${act}`, b, who);
    const before = app.db.org(), row = async (who = adm) => (await call('/api/ops', undefined, who)).data.ops[0];
    const { id } = (await post('publish', { name: 'Õppus', about: 'Loe enne läbi', data, scenario: serializeScenario(scenario) })).data.op;
    expect(await row()).toMatchObject({ name: 'Õppus', about: 'Loe enne läbi', shared: false, org: 'same' });
    // kätte andmata mängu osaleja ei näe, ei ava, ei muuda ega käivita
    expect(await row(usr)).toBeUndefined();
    expect((await post('get', { id, role: blue }, usr)).status).toBe(404);
    expect((await post('side', { id, role: blue, data: sideData, part: part(700), rev: null }, usr)).status).toBe(404);
    expect(() => app.rooms['opts'].loadOp!(id, false)).toThrow('noOp');
    for (const act of ['meta', 'org']) expect((await post(act, { id, shared: true }, usr)).status).toBe(403);
    // üldine struktuur muutub, mängu oma jääb samaks ka plaani uuesti salvestamisel
    await call('/api/org/templates/apply', { key: 'motor', side: 'r' }, adm);
    await post('publish', { id, name: 'Õppus', data, scenario: serializeScenario(scenario) });
    expect(await row()).toMatchObject({ org: 'other', about: 'Loe enne läbi', shared: false });
    expect((await post('org', { id })).data.nodes).toEqual(before);
    await post('meta', { id, shared: true, name: 'Õppus 2' });
    expect(await row(usr)).toMatchObject({ name: 'Õppus 2', about: 'Loe enne läbi' });
    expect((await row(usr)).org).toBeUndefined();
    expect((await post('get', { id, role: blue }, usr)).status).toBe(200);
    // käivitatud mäng on koopia
    const was = app.db.op(id)!, g = app.rooms['opts'].loadOp!(id, false);
    g.scenario.units[0].x = 1;
    expect(app.db.op(id)).toEqual(was);
    await post('delete', { id });
  });
  it('algseis: vahepeal mujal salvestatut üle ei kirjutata, koopia saab poolte plaanid kaasa ja käivitamine algseisu ei muuda', async () => {
    const adm = await login('algseis', true), sc = serializeScenario(scenario);
    const post = (act: string, b: object) => call(`/api/ops/${act}`, b, adm);
    const op = (await post('publish', { name: 'Algseis', data, scenario: sc })).data.op;
    await post('side', { id: op.id, role: blue, data: sideData, part: part(700), rev: null });
    expect((await post('publish', { id: op.id, rev: op.updated - 1, name: 'Muu', data, scenario: sc })).data.error).toBe('baseChanged');
    expect(app.db.op(op.id)!.name).toBe('Algseis');
    const copy = (await post('publish', { from: op.id, name: 'Algseis 2', data, scenario: sc })).data.op;
    expect(app.db.opSide(copy.id, 'b')).toEqual(app.db.opSide(op.id, 'b'));
    // admini valik „arvuti aitab“ jõuab mängu, aga mitte algseisu
    const was = app.db.op(op.id), ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: adm } });
    await new Promise((r) => ws.on('open', r));
    const joined = new Promise<any>((r) => ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'joined') r(m); }));
    ws.send(JSON.stringify({ t: 'create', op: op.id, role: { kind: 'admin' }, help: false }));
    expect((await joined).scenario.friendlyAi).toBe(false);
    ws.close();
    expect(app.db.op(op.id)).toEqual(was);
    app.db.deleteOp(op.id); app.db.deleteOp(copy.id);
    for (const c of [...(app.rooms as any).rooms.keys()]) (app.rooms as any).rooms.delete(c);
  });
  it('valmis mängu koopia uue nimega: ainult admin, poolte plaanid kaasas, mängijatele peidus', async () => {
    const boss = await login('kopeerija', true), man = await login('reakas'), { op } = (await call('/api/ops/publish', { name: 'Alus', about: 'Selgitus', data, scenario: serializeScenario(scenario) }, boss)).data;
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    app.db.saveOpSide(op.id, 'b', '{"layers":[],"features":[]}', JSON.stringify({ units: [], graphics: [], brief: {} }), 'reakas', 5);
    expect((await call('/api/ops/copy', { id: op.id, name: 'Koopia' }, man)).status).toBe(403);
    expect((await call('/api/ops/copy', { id: op.id, name: '' }, boss)).data.error).toBe('noName');
    const id = (await call('/api/ops/copy', { id: op.id, name: 'Koopia' }, boss)).data.op.id, row = app.db.op(id)!;
    expect(row).toMatchObject({ name: 'Koopia', about: 'Selgitus', shared: 0, org: app.db.op(op.id)!.org });
    expect([JSON.parse(row.data).name, JSON.parse(row.scenario).name, app.db.opSide(id, 'b')?.by, app.db.op(op.id)!.name]).toEqual(['Koopia', 'Koopia', 'reakas', 'Alus']);
    expect((await call('/api/ops', undefined, man)).data.ops.map((o: any) => o.id)).not.toContain(id);
    // eelvaade ei lukusta poolt ja enne poole valimist mängija üksusi ei näe
    const view = async (who: string, role: object, x = op.id) => (await call('/api/preview', { op: x, role }, who)).data;
    expect((await view(boss, { kind: 'admin' }, id)).units.map((u: any) => u[0]).sort()).toEqual(['b', 'r']);
    for (const r of [blue, red]) expect(await view(man, r)).toMatchObject({ sides: [], units: [] });
    expect((await call('/api/preview', { op: id, role: blue }, man)).status).toBe(404);
    const uid = app.db.userByName('reakas')!.id; expect(app.db.opPlayer(op.id, uid)).toBeNull();
    app.db.setOpPlayer(op.id, uid, 'b'); for (const r of [blue, red]) expect((await view(man, r)).units.map((u: any) => u[0])).toEqual(['b']);
    for (const x of [id, op.id]) await call('/api/ops/delete', { id: x }, boss);
  });

  it('kaks plaanikihti: õigused, vastase osa peitmine, versioonid ja mäng', async () => {
    const boss = await login('boss', true), ann = await login('ann'), rob = await login('rob');
    expect((await call('/api/ops')).status).toBe(401);
    expect((await call('/api/ops/publish', { name: 'Op', data, scenario: serializeScenario(scenario) }, ann)).status).toBe(403);
    const op = (await call('/api/ops/publish', { name: 'Op', data, scenario: serializeScenario(scenario) }, boss)).data.op;
    expect((await call('/api/ops', undefined, ann)).data.ops).toEqual([]);
    expect((await call('/api/ops/meta', { id: op.id, shared: true }, boss)).status).toBe(200);
    expect((await call('/api/ops', undefined, ann)).data.ops).toMatchObject([{ id: op.id, name: 'Op' }]);

    const seen = await call('/api/ops/get', { id: op.id, role: blue }, ann);
    expect(seen.data.data.features.map((f: any) => f.id)).toEqual(['b1']);
    expect(JSON.stringify(seen.data)).not.toMatch(/punase/i);
    // admini vaadet ei saa ilma admini õiguseta
    expect((await call('/api/ops/get', { id: op.id, role: { kind: 'admin' } }, ann)).status).toBe(400);

    expect((await call('/api/ops/side', { id: op.id, role: rifle, data: sideData, part: part(700), rev: null }, ann)).status).toBe(403);
    const s1 = await call('/api/ops/side', { id: op.id, role: blue, data: sideData, part: part(700), rev: null }, ann);
    expect(s1.status).toBe(200);
    expect((await call('/api/ops/side', { id: op.id, role: blue, data: sideData, part: part(900), rev: null }, ann)).data.error).toBe('opChanged');
    expect((await call('/api/ops/side', { id: op.id, role: blue, data: sideData, part: part(900), rev: s1.data.rev }, ann)).status).toBe(200);
    expect((await call('/api/ops/get', { id: op.id, role: red }, rob)).data.sides).toEqual({ r: null });
    expect(Object.keys((await call('/api/ops/get', { id: op.id, role: { kind: 'admin' } }, boss)).data.sides)).toEqual(['b', 'r']);

    // mäng operatsioonist: punane arvuti, looja näeb ainult oma poolt
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: ann } });
    const inbox: any[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'create', op: op.id, role: blue, ai: 'r', keepH: 5 }));
    const until = async (f: (m: any) => boolean) => { for (let i = 0; i < 400; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error('ei tulnud'); };
    const j = await until((m) => m.t === 'joined');
    expect(j.host).toBe(true);
    expect(j.scenario.units).toMatchObject([{ id: 'b1', x: 900 }]);
    expect(j.scenario.graphics.map((g: any) => g.id)).toEqual(['k']);
    expect(Object.keys(j.scenario.briefs).sort()).toEqual(['ab', 'b']);
    // käimasolev mäng on valmis mängude loendis koodiga näha, aga mustandi mängu näeb ainult admin
    expect((await call('/api/ops', undefined, rob)).data.open).toEqual([{ op: op.id, code: j.code, b: 1, r: 0, a: 0, ai: 'r', started: false, closed: false, expires: expect.any(Number) }]);
    await call('/api/ops/meta', { id: op.id, shared: false }, boss);
    expect((await call('/api/ops', undefined, rob)).data.open).toEqual([]);
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    ws.send(JSON.stringify({ t: 'control', paused: false, speed: 30 }));
    await until((m) => m.t === 'state' && m.view.t >= 60);
    ws.send(JSON.stringify({ t: 'control', end: true }));
    await until((m) => m.t === 'state' && m.view.over);
    ws.close();
    const res = (await call('/api/results', undefined, rob)).data.results;
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ name: expect.stringMatching(/^Op ann \d{8} \d{4}$/), minutes: 1, ai: ['r'], players: [{ name: 'ann', side: 'b' }] });

    // aegumine: mäng suletakse, 7 päeva hiljem küsitakse adminilt ja alles siis kustutatakse koos tulemusega
    const room = [...(app.rooms as any).rooms.values()][0];
    expect(Math.round((room.expires - Date.now()) / 3600_000)).toBe(5);
    room.expires = Date.now() - 1;
    for (let i = 0; i < 100 && app.rooms.size; i++) await new Promise((r) => setTimeout(r, 10));
    expect(app.db.game(room.code)).not.toBeNull();
    expect((await call('/api/admin/expired', undefined, boss)).data.games).toEqual([]);
    app.db.extendGame(room.code, Date.now() - 7.01 * 24 * 3600_000);
    expect((await call('/api/admin/expired', undefined, ann)).status).toBe(403);
    expect((await call('/api/admin/expired', undefined, boss)).data.games).toMatchObject([{ code: room.code, name: 'Op' }]);
    expect((await call('/api/admin/expired', { code: room.code }, boss)).data.games).toEqual([]);
    expect(app.db.game(room.code)!.expires).toBeGreaterThan(Date.now() + 29 * 24 * 3600_000);
    // kehtivat mängu kustutada ei saa
    expect((await call('/api/admin/expired', { code: room.code, delete: true }, boss)).status).toBe(404);
    app.db.extendGame(room.code, 1);
    expect((await call('/api/admin/expired', { code: room.code, delete: true }, boss)).status).toBe(200);
    expect(app.db.game(room.code)).toBeNull();
    expect(app.db.results(1, true)).toEqual([]);

    expect((await call('/api/ops/delete', { id: op.id }, ann)).status).toBe(403);
    expect((await call('/api/ops/delete', { id: op.id }, boss)).status).toBe(200);
    expect(app.db.opSide(op.id, 'b')).toBeNull();
  });

  // mäng, kuhu teist poolt ei tulnudki: selle salvestus ei tohi teise mängija ettevalmistatud plaani välja anda
  it('üksi alustatud ja kohe lõpetatud mängu salvestus peidab teise poole plaani', async () => {
    const boss = await login('pboss', true), eva = await login('peva'), tom = await login('ptom');
    const op = (await call('/api/ops/publish', { name: 'Tühi', data, scenario: serializeScenario(scenario) }, boss)).data.op;
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    await call('/api/ops/side', { id: op.id, role: red, rev: null, data: sideData, part: { units: [{ ...scenario.units[1], x: 4321 }], graphics: [], brief: { text: { concept: 'SALAJANE' } } } }, tom);
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: eva } }), inbox: any[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    const until = async (f: (m: any) => boolean) => { for (let i = 0; i < 400; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error('ei tulnud'); };
    ws.send(JSON.stringify({ t: 'create', op: op.id, role: blue }));
    const { code } = await until((m) => m.t === 'joined');
    ws.send(JSON.stringify({ t: 'control', end: true }));
    await until((m) => m.t === 'state' && m.view.over);
    const aar = await call('/api/aar', { code }, eva);
    expect(aar.status).toBe(200);
    expect(JSON.stringify(aar.data) + JSON.stringify(inbox)).not.toMatch(/SALAJANE|4321/);
    expect(JSON.stringify((await call('/api/aar', { code }, boss)).data)).toContain('SALAJANE');
    ws.close();
    await call('/api/ops/delete', { id: op.id }, boss);
    app.db.sql.exec('DELETE FROM results');
  });

  // mängija ei tohi teise poole rolli valides vastase plaani kätte saada: ei salvestatud mängust ega käivast lahingust
  it('poole lukustus: valmis mäng, käiv mäng, salvestatud olukord, mängu lõpp ja admini vabastus', async () => {
    const boss = await login('boss3', true), eva = await login('eva'), tom = await login('tom'), stf = { data: sideData, part: part(700), rev: null };
    const op = (await call('/api/ops/publish', { name: 'Lukk', data, scenario: serializeScenario(scenario) }, boss)).data.op;
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    const get = (role: object, who: string) => call('/api/ops/get', { id: op.id, role }, who);
    // mänguühendus: saadab ühe sõnumi ja ootab vastust
    const open = async (who: string) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: who } }), inbox: any[] = [];
      ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
      await new Promise((r) => ws.on('open', r));
      const until = async (f: (m: any) => boolean) => { for (let i = 0; i < 400; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error('ei tulnud'); };
      return { ws, until, say: (m: object) => { inbox.length = 0; ws.send(JSON.stringify(m)); return until((x) => x.t === 'joined' || x.t === 'error' || x.t === 'saved'); } };
    };

    // valmis mäng: pool lukustub avamisel, teise poole plaani ei saa vaadata, salvestada ega sellega mängu teha
    expect((await get(blue, eva)).status).toBe(200);
    expect((await get(red, eva)).data).toEqual({ error: 'sideLocked' });
    expect((await call('/api/ops/side', { id: op.id, role: red, ...stf }, eva)).data.error).toBe('sideLocked');
    expect((await get(blue, eva)).status).toBe(200);
    const e = await open(eva), t = await open(tom), rooms = app.rooms.size;
    expect(await e.say({ t: 'create', op: op.id, role: red })).toMatchObject({ t: 'error', message: 'sideLocked' });
    expect(app.rooms.size).toBe(rooms);

    // käiv mäng: teist poolt ei saa, sama poolega saab uuesti liituda, ka pärast serveri salvestust
    const j = await e.say({ t: 'create', op: op.id, role: blue });
    expect(await t.say({ t: 'join', code: j.code, role: red })).toMatchObject({ t: 'joined', role: red });
    expect(await e.say({ t: 'join', code: j.code, role: red })).toMatchObject({ t: 'error', message: 'sideLocked' });
    expect(await e.say({ t: 'join', code: j.code, role: blue })).toMatchObject({ t: 'joined', role: blue });
    expect((await get(blue, tom)).data.error).toBe('sideLocked');
    const live = app.rooms as any, again = live.revive(JSON.parse(JSON.stringify(live.dump(live.rooms.get(j.code)))));
    expect(Object.values(again.sides).sort()).toEqual(['b', 'r']);

    // käimasoleva mängu salvestatud olukorrast ei saa samuti teist poolt võtta
    await e.say({ t: 'snapshot', name: 'hetk' });
    const snap = (await call('/api/snaps', undefined, eva)).data.snaps[0].id, e2 = await open(eva);
    expect(await e2.say({ t: 'create', snap, role: red })).toMatchObject({ t: 'error', message: 'sideLocked' });
    expect(await e2.say({ t: 'create', snap, role: blue })).toMatchObject({ t: 'joined' });
    e2.ws.close();

    // admin näeb mõlemat poolt ja võib mängus poolt vahetada
    const b = await open(boss);
    for (const role of [blue, red, { kind: 'admin' }]) {
      expect((await get(role, boss)).status).toBe(200);
      expect(await b.say({ t: 'join', code: j.code, role })).toMatchObject({ t: 'joined' });
    }
    b.ws.close();

    // pärast mängu lõppu on pool vaba: järelarutelu näitab nagunii mõlemat poolt
    e.ws.send(JSON.stringify({ t: 'control', end: true }));
    await e.until((m) => m.t === 'state' && m.view.over);
    expect((await get(red, eva)).status).toBe(200);
    e.ws.close(); t.ws.close();

    // üksi tehtud ja kohe lõpetatud mäng lukku ei ava, kui teine pool on oma plaani salvestanud
    const max = await login('max');
    await call('/api/ops/side', { id: op.id, role: red, ...stf, part: { units: [{ ...scenario.units[1], x: 4321, y: 2654, route: [[4111, 2222]] }], graphics: [{ id: 'kr', gtype: 'trench', color: 'r', pts: [[4000, 2000], [4050, 2000]] }], brief: { text: { concept: 'SALAJANE' } } } }, tom);
    const m = await open(max), got: string[] = [], secret = /SALAJANE|4321|2654|4111|2222|"kr"/;
    m.ws.on('message', (d) => got.push(d.toString()));
    const solo = await m.say({ t: 'create', op: op.id, role: blue, ai: 'r' });
    m.ws.send(JSON.stringify({ t: 'control', paused: false }));
    await m.until((x) => x.t === 'state' && x.view.t > 0);
    m.ws.send(JSON.stringify({ t: 'control', end: true }));
    await m.until((x) => x.t === 'state' && x.view.over);
    expect((await get(red, max)).data.error).toBe('sideLocked');

    // teise mängija plaan on peidus ka lõppvaates ja järelarutelus; admin näeb kõike
    const aar = (who: string) => call('/api/aar', { code: solo.code }, who), mine = await aar(max);
    expect(mine.status).toBe(200);
    expect(mine.data.head.hide).toEqual(['r']);
    expect(mine.data.head.command).toBeUndefined();
    expect(mine.data.frames.length).toBeGreaterThan(0);
    expect(mine.data.frames.every((f: any) => f.u.every((u: any) => u[0] === 'b1'))).toBe(true);
    expect(JSON.stringify(mine.data)).not.toMatch(secret);
    const full = JSON.stringify((await aar(boss)).data);
    for (const x of ['SALAJANE', '4321', '4111', '"kr"']) expect(full).toContain(x);
    // uuesti mängida saab ainult arvuti vastu ja oma poolega, ning plaan jääb ka siis peitu
    const replay = { t: 'create', replay: solo.code, at: 0 };
    expect(await m.say({ ...replay, role: red, ai: 'b' })).toMatchObject({ t: 'error', message: 'planHidden' });
    expect(await m.say({ ...replay, role: blue })).toMatchObject({ t: 'error', message: 'planHidden' });
    expect(await m.say({ ...replay, role: blue, ai: 'r' })).toMatchObject({ t: 'joined' });
    m.ws.send(JSON.stringify({ t: 'control', end: true }));
    await m.until((x) => x.t === 'state' && x.view.over);
    expect(got.join()).not.toMatch(secret);
    m.ws.close();
    // admin vabastab valiku, mängija ise ei saa
    expect((await call('/api/ops/free', { id: op.id }, max)).status).toBe(403);
    expect((await call('/api/ops/free', { id: op.id }, boss)).status).toBe(200);
    // leht salvestab poole vahetusel enne senise poole plaani: see ei tohi vana poolt uuesti lukustada
    expect((await call('/api/ops/side', { id: op.id, role: blue, ...stf }, max)).status).toBe(200);
    expect((await get(red, max)).status).toBe(200);
    expect((await get(blue, max)).data.error).toBe('sideLocked');
    await call('/api/ops/delete', { id: op.id }, boss);
  });

  it('valmis mängu liitumiskood: teeb admin, liituja saab mängu viimase seisu ja valib poole', async () => {
    const boss = await login('bosskood', true), ann = await login('annkood'), scn = (name: string) => ({ name, data, scenario: serializeScenario({ ...scenario, name }) });
    const op = (await call('/api/ops/publish', scn('Enne'), boss)).data.op, opens = async (who: string) => (await call('/api/ops', undefined, who)).data.open.filter((g: any) => g.op === op.id);
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    expect((await call('/api/ops/code', { id: op.id }, ann)).status).toBe(403);
    expect((await call('/api/ops/code', { id: 99999 }, boss)).data.error).toBe('noOp');
    const { code } = (await call('/api/ops/code', { id: op.id }, boss)).data;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    // kood on näha adminile ka siis, kui kedagi veel mängus ei ole; mängijale seda loendis ei näidata
    expect(await opens(boss)).toMatchObject([{ code, b: 0, r: 0, started: false, closed: true }]);
    expect(await opens(ann)).toEqual([]);
    expect((await call('/api/games', undefined, ann)).data.games.some((g: any) => g.code === code)).toBe(false);
    // pärast koodi tegemist muudetud mäng: liituja saab uue seisu
    await call('/api/ops/meta', { id: op.id, name: 'Pärast' }, boss);
    const join = async (who: string, role: object) => { const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: who } }); const m = await new Promise<any>((ok) => { ws.on('open', () => ws.send(JSON.stringify({ t: 'join', code, role }))); ws.on('message', (d) => { const x = JSON.parse(d.toString()); if (x.t === 'joined' || x.t === 'error') ok(x); }); }); return { ws, m }; };
    const a = await join(ann, red);
    expect(a.m).toMatchObject({ t: 'joined', code, role: red, host: false }); expect(a.m.scenario.name).toBe('Pärast');
    expect(await opens(boss)).toMatchObject([{ code, r: 1, started: false }]);
    a.ws.close(); await new Promise((r) => setTimeout(r, 50));
    expect(await opens(boss)).toMatchObject([{ code, r: 0 }]);
    const again = await join(ann, blue); expect(again.m).toMatchObject({ t: 'error', message: 'sideLocked' }); again.ws.close();
  });
  it('vaate seaded on kasutaja kaupa', async () => {
    const a = await login('seade1'), b = await login('seade2');
    expect((await call('/api/prefs', { prefs: { symbolSize: 40 } }, a)).status).toBe(200);
    expect((await call('/api/prefs', undefined, a)).data.prefs).toEqual({ symbolSize: 40 });
    expect((await call('/api/prefs', undefined, b)).data.prefs).toBeNull();
    expect((await call('/api/prefs', { prefs: 'x' }, a)).status).toBe(400);
  });

  it('päris ilm lähimast jaamast, vahemäluga', async () => {
    const a = await login('ilm1');
    const w = (await call('/api/weather', { lon: 24.7, lat: 59.44 }, a)).data.weather;
    expect(w).toMatchObject({ station: 'Tallinn-Harku', precip: 'snow', intensity: 2, visibility: 2500, temp: -3.2, windDir: 270 });
    await call('/api/weather', { lon: 27, lat: 57.8 }, a);
    expect(loads).toBe(1);
    expect(weatherAt(parseObservations(XML), 27, 57.8)).toMatchObject({ station: 'Võru', precip: 'none', cloud: 0 });
    expect(['Few clouds', 'Variable clouds', 'Cloudy with clear spells', 'Overcast', ''].map(cloudOf)).toEqual([25, 50, 75, 100, undefined]);
    expect(w.cloud).toBeGreaterThanOrEqual(50);
    expect((await call('/api/weather', { lon: 0, lat: 0 }, a)).data.error).toBe('noWeather');
  });
});

describe('planForSide: vastase analüüs', () => {
  it('oletatav vastase üksus läheb ainult hindajale', () => {
    const d = { layers: [{ id: 'l', name: 'Plaan', owner: 'a' }], features: [{ id: 'u', kind: 'symbol', layer: 'l', aff: 'H', est: 'b' }], briefs: {} };
    expect(planForSide(d, 'b').features).toHaveLength(1);
    expect(planForSide(d, 'r').features).toHaveLength(0);
  });
  it('admini kihis olev poole hinnang läheb ainult hindajale', () => {
    const d = { layers: [{ id: 'l', name: 'Plaan', owner: 'a' }], features: [{ id: 'e', kind: 'graphic', layer: 'l', color: 'r', est: 'b' }], briefs: {} };
    expect(planForSide(d, 'b').features).toHaveLength(1);
    expect(planForSide(d, 'r').features).toHaveLength(0);
  });

  it('mängija saab vastase plaanist ainult alguspunktid', async () => {
    const boss = await login('alguse-juht', true), ann = await login('alguse-ann'), rob = await login('alguse-rob');
    const op = (await call('/api/ops/publish', { name: 'Algus', data, scenario: serializeScenario(scenario) }, boss)).data.op, ask = (role: unknown, who: string) => call('/api/ops/start', { id: op.id, role }, who);
    // kätte andmata mäng on nagu olematu
    expect((await ask(red, rob)).status).toBe(404);
    await call('/api/ops/meta', { id: op.id, shared: true }, boss);
    const first = await ask(red, rob);
    // vastus on ainult asukohtade loend: ei nime, liiki, marsruuti ega joonist
    expect(first.data).toEqual({ points: [toLngLat(scenario.bbox, 300, 300)] });
    // sinise salvestatud uus algkoht jõuab punaseni, tema kaevik ja mõte mitte
    expect((await call('/api/ops/side', { id: op.id, role: blue, rev: null, data: sideData, part: part(2500) }, ann)).status).toBe(200);
    const next = await ask(red, rob);
    expect(Object.keys(next.data)).toEqual(['points']);
    expect(next.data.points).toEqual([toLngLat(scenario.bbox, 2500, 300)]);
    // poole lukk kehtib ka siin: sinise mängija punase rollis küsida ei saa
    await ask(blue, ann);
    expect((await ask(red, ann)).data.error).toBe('sideLocked');
    expect((await call('/api/ops/start', { id: op.id, role: red })).status).toBe(401);
  });
});

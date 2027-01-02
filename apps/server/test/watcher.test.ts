import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { emptyBrief, flatTerrain, serializeScenario, type Scenario } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

/** Markko 2027-01-01: vaatleja näeb mõlema poole kogu tegevust reaalajas, aga sekkuda ei saa; koodi annab admin. */
let dir = '', base = '', app: ReturnType<typeof createApp>, n = 0;
async function start() {
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false }, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
}
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'tkm-vaatleja-')); await start(); });
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'cf-connecting-ip': `10.1.0.${++n}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const login = async (name: string, admin = false) => { app.db.createUser(name, await hashPassword('testparool1'), null, admin); return (await call('/api/login', '', { username: name, password: 'testparool1' })).cookie; };
async function client(cookie: string, first: object) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } }), inbox: any[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on('open', r));
  const until = async (f: (m: any) => boolean, what = '') => {
    for (let i = 0; i < 300; i++) { const m = inbox.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error(`sõnumit ei tulnud ${what}`);
  };
  const c = { ws, inbox, until, send: (m: unknown) => ws.send(JSON.stringify(m)), ask: async (m: unknown) => { inbox.length = 0; ws.send(JSON.stringify(m)); return until((x) => x.t === 'error' || x.t === 'joined'); } };
  c.send(first);
  await until((m) => ['created', 'joined', 'error'].includes(m.t));
  return c;
}
const room = (code: string) => (app.rooms as any).rooms.get(code);

const admin = { kind: 'admin' }, blue = { kind: 'side', side: 'b', node: 'b' }, red = { kind: 'side', side: 'r', node: 'r' };
const briefs = { ab: { ...emptyBrief(), text: { mission: 'SININE ÜLESANNE' } }, ar: { ...emptyBrief(), text: { mission: 'PUNANE ÜLESANNE' } } };
const scenario: Scenario = {
  id: 's', name: 'Õppus', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], briefs,
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
};
const file = serializeScenario(scenario);
/** Kõik, millega mängija või mängu juht mängu muudab. */
const MEDDLE: object[] = [
  { t: 'order', order: { kind: 'move', unitId: 'b1', to: [900, 900] } }, { t: 'plan', data: { layers: [], features: [], brief: emptyBrief() }, part: { units: [], graphics: [], brief: emptyBrief() } }, { t: 'ready', ready: true },
  { t: 'snapshot', name: 'x' }, { t: 'attach', attach: { unitId: 'b1', to: null }, take: true }, { t: 'fix', fix: { unitId: 'b1', hp: 1 } },
  { t: 'control', paused: false }, { t: 'control', speed: 5 }, { t: 'control', vision: 'all' }, { t: 'control', end: true }, { t: 'control', odds: { ratio: 1 } }, { t: 'control', jump: 60 }, { t: 'control', jumpStop: false }, { t: 'control', next: true },
];

describe('vaatleja', () => {
  it('koodi teeb ainult admin; vaatleja näeb mõlemat poolt ja käske, muuta ei saa midagi, ka admini kontoga mitte', async () => {
    const boss = await login('boss', true), ann = await login('ann'), eve = await login('eve');
    const j = await client(boss, { t: 'create', scenario: file, role: admin }), code = (await j.until((m) => m.t === 'created')).code;
    const a = await client(ann, { t: 'join', code, role: blue });
    expect((await call('/api/games/watch', ann, { code, on: true })).status).toBe(403);
    const { watch } = (await call('/api/games/watch', boss, { code, on: true })).data;
    expect(watch).toMatch(/^[A-Z2-9]{8}$/);
    expect((await call('/api/games/watch', boss, { code, on: true })).data.watch).toBe(watch);
    // koodi näeb ainult admin; mängu kood vaatlejaks ei vii ja vaatleja kood mängijaks ei vii
    await j.until((m) => m.t === 'peers' && m.watch === watch);
    expect(JSON.stringify(a.inbox)).not.toContain(watch);
    expect((await client(eve, { t: 'watch', code })).inbox.at(-1).message).toBe('noGame');
    expect((await client(eve, { t: 'join', code: watch, role: red })).inbox.at(-1).message).toBe('noGame');

    for (const who of [eve, boss]) {
      const w = await client(who, { t: 'watch', code: watch }), joined = await w.until((m) => m.t === 'joined');
      expect(joined).toMatchObject({ watch: true, host: false, cmd: [], code: watch });
      expect(JSON.stringify(joined)).not.toContain(code);
      expect(joined.scenario.units.map((u: any) => u.id)).toEqual(['b1', 'r1']);
      expect((await w.until((m) => m.t === 'state')).view.units.map((u: any) => u.id).sort()).toEqual(['b1', 'r1']);
      const was = JSON.stringify(room(code).game), ctl = () => [room(code).paused, room(code).speed, room(code).jumpTo, room(code).jumpStop];
      const before = ctl();
      for (const m of MEDDLE) { expect((await w.ask(m)).message, JSON.stringify(m)).toBe('watchOnly'); }
      expect(JSON.stringify(room(code).game)).toBe(was); expect(ctl()).toEqual(before);
      // oma vaate vahetamine on lubatud ja teisi ei mõjuta
      w.inbox.length = 0; w.send({ t: 'control', eye: { vision: 'memory', side: 'r' }, paused: false });
      expect((await w.until((m) => m.t === 'state')).view.units.map((u: any) => u.id)).toEqual(['r1']);
      expect(room(code).paused).toBe(true);
      // mängija käsk jõuab kohe vaatlejani
      a.send({ t: 'order', order: { kind: 'move', unitId: 'b1', to: [900, 900] } });
      expect((await w.until((m) => m.t === 'act')).act).toMatchObject({ side: 'b', by: 'ann', name: 'Sinine', o: { kind: 'move' } });
      w.ws.close();
    }
    expect(a.inbox.some((m) => m.t === 'act')).toBe(false);
    // vaatleja ei ole osaleja: loendis ja tulemustes teda ei ole, mängu käiku ta ei hoia
    expect([room(code).who.length, room(code).players.size]).toEqual([2, 2]);
    for (const x of [j, a]) x.ws.close();
  });

  it('mängija ei pääse vaatlejaks ega vaatleja mängijaks; tühistatud kood enam ei kehti', async () => {
    const boss = await login('boss2', true), ann = await login('ann2'), eve = await login('eve2');
    const a = await client(ann, { t: 'create', scenario: file, role: blue }), code = (await a.until((m) => m.t === 'created')).code;
    const { watch } = (await call('/api/games/watch', boss, { code, on: true })).data;
    expect((await client(ann, { t: 'watch', code: watch })).inbox.at(-1).message).toBe('watchPlayer');
    const w = await client(eve, { t: 'watch', code: watch });
    expect((await a.until((m) => m.t === 'peers' && m.peers.v === 1)).peers).toMatchObject({ b: 1, r: 0, a: 0 });
    // üksi vaatleja mängu käima ei pane: teine pool on ikka puudu
    a.send({ t: 'control', paused: false }); await new Promise((r) => setTimeout(r, 60)); expect(room(code).game.t).toBe(0);
    const late = await client(eve, { t: 'join', code, role: red });
    expect(late.inbox.at(-1).message).toBe('watchedGame');
    expect((await call('/api/games/watch', boss, { code, on: false })).data.watch).toBe(null);
    await w.until((m) => m.message === 'watchEnded');
    w.inbox.length = 0; expect((await w.ask({ t: 'control', eye: { vision: 'all', side: 'b' } })).message).toBe('notInGame');
    expect((await w.ask({ t: 'watch', code: watch })).message).toBe('noGame');
    for (const x of [a, w, late]) x.ws.close();
  });

  it('külaline vaatab ilma kontota ainult selle koodiga; kood kehtib ka hoidlas seisva mängu ja taaskäivituse järel', async () => {
    const boss = await login('boss3', true), ann = await login('ann3');
    const a = await client(ann, { t: 'create', scenario: file, role: blue }), code = (await a.until((m) => m.t === 'created')).code;
    const { watch } = (await call('/api/games/watch', boss, { code, on: true })).data;
    a.ws.close(); await new Promise((r) => setTimeout(r, 50));
    room(code).emptySince = 1; await new Promise((r) => setTimeout(r, 60)); expect(room(code)).toBeUndefined();
    const g = await call('/api/guest', '', { code: watch.toLowerCase(), name: 'Mari' });
    expect(g.data.game).toMatchObject({ code: watch, name: 'Õppus', watch: true });
    expect((await client(g.cookie, { t: 'join', code, role: red })).inbox.at(-1).message).toBe('guestOnly');
    let w = await client(g.cookie, { t: 'watch', code: watch });
    expect(w.inbox[0]).toMatchObject({ t: 'joined', watch: true });
    w.ws.close(); app.close(); await start();
    w = await client(g.cookie, { t: 'watch', code: watch });
    expect(w.inbox[0]).toMatchObject({ t: 'joined', watch: true });
    w.ws.close();
  });

  it('TOM: enne kella on olukord peidus, siis on mõlema poole plaan näha ja iga muudatus tuleb kohe', async () => {
    const boss = await login('boss4', true), ann = await login('ann4'), eve = await login('eve4');
    const plan = { version: 1, name: 'TOM', layers: [{ id: 'l', name: 'S', visible: true }], activeLayer: 'l', features: [], briefs, tom: { on: true, thinkMin: 15, planMin: 30, moveM: 300 } };
    const { op } = (await call('/api/ops/publish', boss, { name: 'TOM', data: plan, scenario: file })).data;
    await call('/api/ops/meta', boss, { id: op.id, shared: true });
    const { code } = (await call('/api/ops/code', boss, { id: op.id })).data, { watch } = (await call('/api/games/watch', boss, { code, on: true })).data;
    expect((await call('/api/ops', boss)).data.open.find((g: any) => g.code === code).watch).toBe(watch);
    // vaatleja võib tulla enne mängijaid
    const w = await client(eve, { t: 'watch', code: watch });
    w.send({ t: 'orders' }); expect((await w.until((m) => m.t === 'orders')).list).toEqual([]);
    w.send({ t: 'foeStart', side: 'b' }); expect((await w.until((m) => m.t === 'foeStart')).points).toEqual([]);
    const a = await client(ann, { t: 'join', code, role: red }), j = await client(boss, { t: 'join', code, role: admin });
    expect(JSON.stringify(w.inbox)).not.toMatch(/ÜLESANNE/);
    j.send({ t: 'control', next: true });
    expect(JSON.stringify(await w.until((m) => m.t === 'tomPlan'))).toMatch(/SININE ÜLESANNE.*PUNANE ÜLESANNE/);
    const brief = { ...emptyBrief(), text: { concept: 'PUNASE MÕTE' } };
    a.send({ t: 'plan', data: { layers: [], features: [], brief }, part: { units: [], graphics: [], brief } });
    expect(JSON.stringify(await w.until((m) => m.t === 'sidePlan' && m.side === 'r'))).toContain('PUNASE MÕTE');
    for (const m of MEDDLE) expect((await w.ask(m)).message).toBe('watchOnly');
    expect(room(code).tom.phase).toBe('think');
    j.send({ t: 'control', next: true }); await w.until((m) => m.t === 'tom' && m.tom.phase === 'plan'); j.send({ t: 'control', next: true });
    expect((await w.until((m) => m.t === 'state')).view.units.map((u: any) => u.id).sort()).toEqual(['b1', 'r1']);
    for (const x of [a, j, w]) x.ws.close();
  });
});

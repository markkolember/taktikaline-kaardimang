// Kasutajanime ja e-posti vahetamine: kõik jääb kontole alles ja vana nimi ei jää kuhugi teistele näha.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { renameGame, renameIn, renameTitle } from '../src/rename.js';

const OLD = 'eraisik@example.com', NEW = 'mang.konto@example.com', PW = 'testparool1';
const mails: { to: string; text: string }[] = [];
let mailOk = true;
const mailer = { enabled: true, send: async (to: string, _s: string, text: string) => { mails.push({ to, text }); return mailOk; } };

let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-nimi-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer, rooms: { tickMs: 10, sendEvery: 1 } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { delete process.env.PUBLIC_URL; app.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(path: string, body?: unknown, cookie = '') {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json() as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = async (username: string, password = PW) => (await call('/api/login', { username, password })).cookie;

describe('kasutajanime ja e-posti vahetamine', () => {
  it('asendab ainult kasutaja nime, mitte sama nimega üksust', () => {
    const x = { plan: [{ side: 'b', by: 'jagu', acts: [{ k: 'move', name: 'jagu' }] }], command: { by: 'jagu' }, players: [{ name: 'jagu', side: 'b' }], names: ['jagu', 'teine'], units: [{ name: 'jagu' }] };
    expect(renameIn(x, 'jagu', 'uus')).toBe(true);
    expect(x).toEqual({ plan: [{ side: 'b', by: 'uus', acts: [{ k: 'move', name: 'jagu' }] }], command: { by: 'jagu' }, players: [{ name: 'uus', side: 'b' }], names: ['uus', 'teine'], units: [{ name: 'jagu' }] });
    expect(renameIn(x, 'puudub', 'uus')).toBe(false);
  });

  it('salvestuse pealkirjas asendub ainult kasutaja, mitte sama sõna plaani nimes', () => {
    expect(renameTitle('Öine kaitse kaitse 20261227 1734', 'kaitse@example.com', 'uus@example.com')).toBe('Öine kaitse uus 20261227 1734');
    expect(renameTitle('Öine kaitse homme', 'kaitse', 'uus')).toBe('Öine kaitse homme');
    expect(renameGame('Öine kaitse kaitse teine 20261227 1734', 'kaitse', 'uus')).toBe('Öine kaitse uus teine 20261227 1734');
    expect(renameGame('Algseis ann 20261227 1200 ann teine 20261227 1734', 'ann', 'uus')).toBe('Algseis uus 20261227 1200 uus teine 20261227 1734');
    expect(renameGame('Algseis ann ann (külaline) 20261227 1734', 'ann', 'uus')).toBe('Algseis uus ann (külaline) 20261227 1734');
    expect(renameGame('Kaitse', 'kaitse', 'uus')).toBe('Kaitse');
  });

  it('plaanid, mängud, admini õigus, parool ja sisselogimine jäävad, vana nimi kaob kõikjalt', async () => {
    const me = app.db.createUser(OLD, await hashPassword(PW), OLD, true), other = app.db.createUser('teine', await hashPassword(PW), 'teine@example.com', true);
    const mine = await login(OLD), his = await login('teine'), db = app.db;
    // varasemad andmed, kus nimi on kirjas
    const plan = db.savePlan(me.id, null, 'Plaan', '{}')!;
    const op = db.saveOp(null, 'Mäng', '{}', '{}')!;
    db.saveOpSide(op.id, 'b', '{}', '{}', OLD);
    const title = 'Algseis eraisik 20261227 1200', copy = db.savePlan(me.id, null, title, JSON.stringify({ name: title }), { shared: true })!;
    // mustand ja varasem seis on omaniku enda pealkirjaga; seotud plaan võib puududa
    db.saveDraft(me.id, JSON.stringify({ name: title, features: [] }), JSON.stringify({ name: title }), false);
    db.keepDraft(me.id, JSON.stringify({ name: title, features: [] }), null, 1);
    db.saveDraft(other.id, JSON.stringify({ name: title, features: [] }), null, false);
    const rev = db.draft(me.id)!.updated;
    const foreign = db.savePlan(other.id, null, 'Öine eraisik', '{}')!;
    db.putResult('Öine eraisik teine 20261227 1300', { winner: 'b', who: [other.id], players: [] }, 'CCCC');
    db.putResult(`${title} eraisik teine 20261227 1734`, { winner: 'b', who: [me.id, other.id], players: [{ name: OLD, side: 'b' }, { name: 'teine', side: 'r' }] }, 'AAAA');
    const pack = (x: unknown) => deflateRawSync(JSON.stringify(x));
    db.putReplay('AAAA', 0, pack({ plan: [{ t: 0, phase: 'plan', side: 'b', by: OLD, acts: [], u: [] }] }));
    db.putReplay('AAAA', 1, pack([{ t: 1, o: [{ t: 1, side: 'b', by: OLD, name: '1. jagu', o: {} }] }, { t: 2, o: [{ t: 2, side: 'r', by: 'teine', name: 'x', o: {} }] }]));
    db.putGame('BBBB', 'Seisev', Date.now() + 1e9, JSON.stringify({ tom: { log: [{ side: 'b', by: OLD }] } }));
    db.addSnap(me.id, 'Olukord', 1, JSON.stringify({ tom: { log: [{ side: 'b', by: OLD }] } }));
    db.addAlert(`HÄIRE (${OLD}, täna)`, me.id);

    // käiv mäng ja avatud ühendus
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: mine } });
    await new Promise((r) => ws.on('open', r));
    const { emptyBrief, flatTerrain, serializeScenario } = await import('@tkm/engine');
    ws.send(JSON.stringify({ t: 'create', role: { kind: 'admin' }, scenario: serializeScenario({
      id: 's', name: 'S', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 2, seed: 1, objectives: [], briefs: { ab: emptyBrief(), ar: emptyBrief() },
      units: [{ id: 'b1', side: 'b', type: 'inf', name: 'Sinine', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'Punane', x: 4700, y: 2700, route: [] }],
    } as any) }));
    const rooms = (app.rooms as any).rooms as Map<string, any>;
    for (let i = 0; i < 300 && !rooms.size; i++) await new Promise((r) => setTimeout(r, 10));
    const room = [...rooms.values()][0];
    room.rec.orders = [{ t: 0, side: 'b', by: OLD, name: 'Sinine', o: {} }]; room.dirty = true;
    app.rooms.saveNow();
    expect(readFileSync(join(dir, 'rooms.json'), 'utf8')).toContain(OLD);

    // vale parool ja hõivatud nimi ei muuda midagi
    expect((await call('/api/account', { username: NEW, email: OLD, password: 'vale' }, mine)).data.error).toBe('wrongPassword');
    expect((await call('/api/account', { username: 'TEINE', email: OLD, password: PW }, mine)).data.error).toBe('userExists');
    expect((await call('/api/account', { username: NEW, email: OLD, password: PW })).status).toBe(401);
    expect(db.userById(me.id)!.username).toBe(OLD);

    const r = await call('/api/account', { username: NEW, email: OLD, password: PW }, mine);
    expect(r.data.user).toMatchObject({ id: me.id, username: NEW, email: OLD, admin: true });
    expect((await call('/api/me', undefined, mine)).data.user.username).toBe(NEW); // sisselogimine kehtib edasi
    expect(await login(OLD)).toBe('');
    expect(await login(NEW)).not.toBe('');
    expect(db.plan(me.id, plan.id)?.name).toBe('Plaan');
    // plaani koopia ja mängu salvestuse nimes on uus nimi, muutmise aeg ja teiste omad jäid samaks
    expect(db.plan(me.id, copy.id)).toMatchObject({ name: 'Algseis mang.konto 20261227 1200', updated: copy.updated, shared: true, data: JSON.stringify({ name: 'Algseis mang.konto 20261227 1200' }) });
    const fresh = 'Algseis mang.konto 20261227 1200';
    expect(db.draft(me.id)).toEqual({ data: JSON.stringify({ name: fresh, features: [] }), link: JSON.stringify({ name: fresh }), updated: rev });
    expect(db.draftStates(me.id)).toMatchObject([{ name: fresh, at: 1 }]);
    expect(db.draft(other.id)!.data).toContain(title);
    expect(db.plan(other.id, foreign.id)!.name).toBe('Öine eraisik');
    expect(db.resultOf('AAAA')!.name).toBe('Algseis mang.konto 20261227 1200 mang.konto teine 20261227 1734');
    expect(db.resultOf('CCCC')!.name).toBe('Öine eraisik teine 20261227 1300');
    expect(db.resultOf('AAAA')!.data.who).toEqual([me.id, other.id]);
    expect(db.results(me.id, false)).toMatchObject([{ aar: 'AAAA' }, {}]);

    // vana nime ei ole üheski tabelis (peale e-posti välja), käivas mängus ega selle failis
    const dump = ['op_sides', 'results', 'games', 'snaps', 'alerts'].map((t) => JSON.stringify(db.sql.prepare(`SELECT * FROM ${t}`).all())).join() + db.replay('AAAA').map((x) => inflateRawSync(x).toString()).join();
    expect(dump).not.toContain(OLD);
    expect(dump.split(NEW)).toHaveLength(8);
    expect(dump).toContain('"by":"teine"');
    expect([...room.players][0].account.username).toBe(NEW);
    expect(room.rec.orders[0].by).toBe(NEW);
    expect(room.names).toEqual([NEW]);
    expect(readFileSync(join(dir, 'rooms.json'), 'utf8')).not.toContain(OLD);
    ws.close();

    // teine admin ei saa e-posti aadressi üheski vastuses
    const seen = [];
    for (const p of ['/api/admin', '/api/alerts', '/api/ops', '/api/results', '/api/snaps', '/api/games', '/api/plans', '/api/org/templates']) seen.push(JSON.stringify((await call(p, undefined, his)).data));
    seen.push(JSON.stringify((await call('/api/aar', { code: 'AAAA' }, his)).data));
    expect(seen.join()).not.toContain(OLD);
    expect(JSON.parse(seen[0]).users.find((u: any) => u.id === me.id)).toMatchObject({ username: NEW, email: null, hasEmail: true });
  });

  it('teises aknas lahti jäänud plaan ei too vana nime tagasi', async () => {
    const mine = await login(NEW), db = app.db, me = db.userByName(NEW)!, stale = 'Algseis eraisik 20261227 1200', fresh = 'Algseis mang.konto 20261227 1200';
    const data = { version: 1, name: stale, layers: [], features: [{ name: 'eraisik' }], op: { id: 1, as: 'a', name: stale } };
    const cur = (await call('/api/draft', undefined, mine)).data.draft;
    expect((await call('/api/draft/save', { rev: cur.rev, data }, mine)).data.fixed).toBe(true);
    expect(JSON.parse(db.draft(me.id)!.data)).toEqual({ ...data, name: fresh, op: { ...data.op, name: fresh } });
    await call('/api/draft/keep', { data }, mine);
    const { op: _op, ...own } = data;
    const saved = (await call('/api/plans/save', { name: stale, data: own }, mine)).data.plan;
    expect(saved.name).toBe(fresh); expect(db.plan(me.id, saved.id)!.data).not.toContain(stale);
    expect((await call('/api/titles', { name: stale, op: 'Kaitse' }, mine)).data).toEqual({ name: fresh, op: 'Kaitse' });
    expect((await call('/api/titles', { name: stale })).status).toBe(401);
    // ka teise kasutaja aken ja uus mäng: nime näevad teisedki
    const his = await login('teine');
    expect((await call('/api/titles', { name: stale }, his)).data.name).toBe(fresh);
    const { flatTerrain, serializeScenario } = await import('@tkm/engine');
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: mine } }), known = new Set((app.rooms as any).rooms.keys());
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'create', role: { kind: 'admin' }, name: stale, scenario: serializeScenario({
      id: 's', name: stale, bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 2, seed: 1, objectives: [],
      units: [{ id: 'b1', side: 'b', type: 'inf', name: 'S', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'P', x: 4700, y: 2700, route: [] }],
    } as any) }));
    const made = () => [...(app.rooms as any).rooms.values()].find((x: any) => !known.has(x.code));
    for (let i = 0; i < 300 && !made(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(made().game.scenario.name).toBe(fresh);
    ws.close();
    // vana nime ennast andmebaasis alles ei ole, ainult räsi. Kui keegi teine selle nime võtab, jääb tema nimi alles
    expect(JSON.stringify(db.sql.prepare('SELECT * FROM old_names').all())).not.toContain('eraisik');
    const other = db.createUser('eraisik', 'x', null);
    expect((await call('/api/titles', { name: stale }, mine)).data.name).toBe(stale);
    db.sql.prepare('DELETE FROM users WHERE id = ?').run(other.id);
  });

  it('häireparool ja vaikeparool töötavad pärast nimevahetust', async () => {
    const admin = await login(NEW);
    await call('/api/admin/users', { username: 'vananimi' }, admin);
    const c = await login('vananimi', 'vananimi');
    await call('/api/password/keep', {}, c);
    expect((await call('/api/account', { username: 'uuemnimi', email: '', password: 'vananimi' }, c)).status).toBe(200);
    // parool jäi samaks; tagurpidi parool annab häire uue nimega
    expect((await call('/api/login', { username: 'uuemnimi', password: 'vananimi' })).data.user.pwDefault).toBe(false);
    expect((await call('/api/login', { username: 'uuemnimi', password: 'iminanav' })).status).toBe(200);
    expect(app.db.alerts().at(-1)!.text).toContain('(uuemnimi, ');
    // admin paneb parooli tagasi: nüüd on see uus nimi
    const id = app.db.userByName('uuemnimi')!.id;
    await fetch(`${base}/api/admin/users/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: admin }, body: '{"resetPassword":true}' });
    expect((await call('/api/login', { username: 'uuemnimi', password: 'uuemnimi' })).data.user.pwDefault).toBe(true);
  });

  it('uus e-post hakkab kehtima alles pärast kinnitamist sama konto alt', async () => {
    const mine = await login(NEW), his = await login('teine');
    const change = (email: string) => call('/api/account', { username: NEW, email, password: PW }, mine);
    // postiteenus ei ole seadistatud: kinnitada ei saa, aadress muutub kohe
    expect((await change('esimene@example.com')).data).toMatchObject({ user: { email: 'esimene@example.com' } });
    process.env.PUBLIC_URL = 'https://mang.example';
    mails.length = 0;
    const r = await change('uus@example.com');
    expect(r.data).toMatchObject({ mail: true, user: { email: 'esimene@example.com' } });
    expect(mails.map((m) => m.to)).toEqual(['uus@example.com']);
    // parooli taastamine käib seni vana aadressi kaudu
    await call('/api/forgot', { username: 'uus@example.com' });
    expect(mails).toHaveLength(1);
    const token = mails[0].text.match(/#email=([\w-]+)/)![1];
    expect((await call('/api/account/email', { token })).status).toBe(401);
    expect((await call('/api/account/email', { token }, his)).data.error).toBe('badEmailLink');
    await call('/api/forgot', { username: NEW });
    const reset = mails[1].text.match(/#setup=([\w-]+)/)![1];
    expect((await call('/api/account/email', { token }, mine)).data.user.email).toBe('uus@example.com');
    expect((await call('/api/account/email', { token }, mine)).data.error).toBe('badEmailLink'); // ühe korra
    expect((await call('/api/setup', { token: reset, password: 'v66rasparool' })).data.error).toBe('badLink'); // vanale aadressile saadetud link enam ei kehti
    // vana aadress saab teate, milles uut aadressi ei ole
    expect(mails.at(-1)).toMatchObject({ to: 'esimene@example.com' });
    expect(mails.at(-1)!.text).not.toContain('uus@');
    // saatmine ebaõnnestus: aadress jääb samaks ja kasutaja saab sellest teada
    mailOk = false;
    expect((await change('kolmas@example.com')).data).toMatchObject({ mail: false, user: { email: 'uus@example.com' } });
    expect((await change('')).data.user.email).toBeNull();
  });
});

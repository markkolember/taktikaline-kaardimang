import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { copyName, gameName } from '../src/names.js';
import { hashPassword } from '../src/auth.js';

const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-plans-'));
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
  const set = r.headers.get('set-cookie');
  return { status: r.status, data: await r.json() as any, cookie: set ? set.split(';')[0] : '' };
}
async function login(name: string, admin = false) {
  // testikontod luuakse otse andmebaasi
  app.db.createUser(name, await hashPassword('testparool1'), null, admin);
  return (await call('/api/login', { username: name, password: 'testparool1' })).cookie;
}
const plan = (n: number) => ({ version: 1, name: `P${n}`, layers: [{ id: 'l', name: 'Plaan', visible: true }], activeLayer: 'l', features: [] });

describe('plaanid serveris', () => {
  it('salvestab, loetleb, avab ja kustutab ainult oma plaane', async () => {
    const a = await login('mangija1'), b = await login('mangija2');
    expect((await call('/api/plans')).status).toBe(401);
    const s = await call('/api/plans/save', { name: 'Rünnak', data: plan(1) }, a);
    expect(s.status).toBe(200);
    const id = s.data.plan.id;
    expect((await call('/api/plans', undefined, a)).data.plans).toMatchObject([{ id, name: 'Rünnak' }]);
    expect((await call('/api/plans', undefined, b)).data.plans).toEqual([]);
    expect((await call('/api/plans/get', { id }, b)).status).toBe(404);
    expect((await call('/api/plans/save', { id, name: 'x', data: plan(2) }, b)).status).toBe(404);
    expect((await call('/api/plans/save', { id, name: 'Rünnak 2', data: plan(2) }, a)).data.plan.name).toBe('Rünnak 2');
    expect((await call('/api/plans/get', { id }, a)).data.plan.data.name).toBe('P2');
    expect((await call('/api/plans/save', { name: 'x', data: { nope: 1 } }, a)).data.error).toBe('badPlan');
    expect((await call('/api/plans/delete', { id }, b)).status).toBe(404);
    expect((await call('/api/plans/delete', { id }, a)).status).toBe(200);
    expect((await call('/api/plans', undefined, a)).data.plans).toEqual([]);
  });

  it('vahepeal mujal salvestatud plaani ei kirjutata üle', async () => {
    const a = await login('mangija3');
    const { id, updated } = (await call('/api/plans/save', { name: 'Algseis', data: plan(1) }, a)).data.plan;
    expect((await call('/api/plans/save', { id, rev: updated - 1, name: 'Algseis', data: plan(2) }, a)).data.error).toBe('baseChanged');
    expect((await call('/api/plans/get', { id }, a)).data.plan.data.name).toBe('P1');
    expect((await call('/api/plans/save', { id, rev: updated, name: 'Algseis', data: plan(2) }, a)).status).toBe(200);
  });

  it('avalik plaan: teine saab oma koopia, algne ei muutu; privaatset ja mängu plaani teised ei näe', async () => {
    const a = await login('omanik'), b = await login('avaja@example.com'), save = (x: object) => call('/api/plans/save', x, a);
    const list = async (who: string) => (await call('/api/plans', undefined, who)).data;
    const copy = (id: number, who = b, more = {}) => call('/api/plans/copy', { id, ...more }, who);
    const { id, shared } = (await save({ name: 'Algseis', data: plan(1) })).data.plan;
    // vaikimisi privaatne
    expect(shared).toBe(false);
    expect((await list(b)).publics).toEqual([]);
    expect((await copy(id)).status).toBe(404);
    expect((await call('/api/plans/share', { id, shared: true }, b)).status).toBe(404);
    expect((await call('/api/plans/share', { id, shared: true }, a)).status).toBe(200);
    expect((await list(b)).publics).toMatchObject([{ id, name: 'Algseis', by: 'omanik', copy: null }]);
    expect((await list(a)).publics).toEqual([]);
    // avaja saab oma privaatse koopia, omaniku plaan ja õigused jäävad samaks
    const c = (await copy(id)).data;
    expect(c).toMatchObject({ created: true, plan: { shared: false } });
    expect(c.plan.name).toMatch(/^Algseis avaja \d{8} \d{4}$/);
    expect(c.plan.data.name).toBe(c.plan.name);
    expect((await call('/api/plans/save', { id, name: 'x', data: plan(9) }, b)).status).toBe(404);
    expect((await call('/api/plans/save', { id: c.plan.id, name: c.plan.name, data: plan(9) }, b)).status).toBe(200);
    expect((await call('/api/plans/get', { id }, a)).data.plan.data.name).toBe('P1');
    // uuesti avades tuleb sama koopia, kuni omanik uuesti salvestab või avaja küsib uut
    expect((await copy(id)).data).toMatchObject({ created: false, plan: { id: c.plan.id } });
    expect((await copy(id, b, { fresh: true })).data.created).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    expect((await save({ id, name: 'Algseis', data: plan(2) })).data.plan.shared).toBe(true);
    expect((await copy(id)).data).toMatchObject({ created: true });
    // mängust avatud plaanis on mõlema poole andmed: avalikuks see ei lähe
    const op = { ...plan(3), op: { id: 1, name: 'Op', as: 'a', rev: null } };
    expect((await save({ name: 'M', data: op, shared: true })).data.error).toBe('opPlanPublic');
    expect((await save({ id, name: 'M', data: op })).data.error).toBe('opPlanPublic');
    const priv = (await save({ name: 'M', data: op })).data.plan;
    expect((await call('/api/plans/share', { id: priv.id, shared: true }, a)).data.error).toBe('opPlanPublic');
    await call('/api/plans/share', { id, shared: false }, a);
    expect((await copy(id)).status).toBe(404);
  });

  // Markko 2027-01-01: plaani saab nimekirjas ümber nimetada ja uue nimega kopeerida
  it('ümbernimetamine ja koopia: ainult enda plaan, sisu jääb, vana nimi teisest aknast tagasi ei tule', async () => {
    const a = await login('nimetaja'), b = await login('vooras'), get = async (id: number) => (await call('/api/plans/get', { id }, a)).data.plan;
    const { id, updated } = (await call('/api/plans/save', { name: 'Vana', data: { ...plan(1), name: 'Vana', prep: { stage: 'think' } }, shared: true }, a)).data.plan;
    const c = (await call('/api/plans/copy', { id }, b)).data.plan;
    for (const act of ['rename', 'duplicate']) {
      expect((await call(`/api/plans/${act}`, { id, name: 'X' }, b)).status).toBe(404);
      expect((await call(`/api/plans/${act}`, { id, name: '  ' }, a)).data.error).toBe('noName');
    }
    const r = (await call('/api/plans/rename', { id, name: ' Uus ' }, a)).data.plan;
    expect(r).toMatchObject({ id, name: 'Uus', shared: true });
    expect(await get(id)).toMatchObject({ name: 'Uus', data: { name: 'Uus', prep: { stage: 'think' } } });
    // enne ümbernimetamist avatud aken ei kirjuta vana nime tagasi
    expect((await call('/api/plans/save', { id, rev: updated, name: 'Vana', data: plan(1) }, a)).data.error).toBe('baseChanged');
    expect((await call('/api/plans/save', { id, rev: r.updated, name: 'Uus', data: { ...plan(1), name: 'Uus' } }, a)).status).toBe(200);
    // teise kasutaja koopia jääb seotuks, kuni sisu salvestatakse uuesti
    const r2 = (await call('/api/plans/save', { name: 'Jagatud', data: plan(5), shared: true }, a)).data.plan, c2 = (await call('/api/plans/copy', { id: r2.id }, b)).data.plan;
    await call('/api/plans/rename', { id: r2.id, name: 'Jagatud 2' }, a);
    expect((await call('/api/plans/copy', { id: r2.id }, b)).data).toMatchObject({ created: false, plan: { id: c2.id } });
    expect((await call('/api/plans/get', { id: c.id }, b)).data.plan.name).toBe(c.name);
    // koopia on privaatne uus plaan, algne jääb samaks
    const before = await get(id), d = (await call('/api/plans/duplicate', { id, name: 'Koopia' }, a)).data.plan;
    expect(d).toMatchObject({ name: 'Koopia', shared: false }); expect(d.id).not.toBe(id);
    const dup = await get(d.id); expect(dup.data).toMatchObject({ name: 'Koopia', features: [] }); expect(dup.data.prep).toBeUndefined();
    expect(await get(id)).toEqual(before);
  });

  it('koopia nimi: Eesti aeg, pikk nimi ja koopia koopiast', () => {
    const at = new Date('2026-12-27T15:34:00Z');
    expect(copyName('Algseis', 'markko', at)).toBe('Algseis markko 20261227 1734');
    expect(copyName('Algseis ann 20261226 0915', 'markko', at)).toBe('Algseis markko 20261227 1734');
    expect(gameName('Algseis', ['markko@example.com', 'ann'], at)).toBe('Algseis markko ann 20261227 1734');
    expect(gameName('A', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], at)).toBe('A a b c d e f +2 20261227 1734');
    expect(copyName('x'.repeat(80), 'markko', at)).toHaveLength(80);
  });

  it('struktuuri import: ainult admin, vigane puu lükatakse tagasi ja vana jääb alles', async () => {
    const admin = await login('ylem', true), user = await login('reamees');
    const before = (await call('/api/org', undefined, admin)).data.nodes;
    const nodes = [
      { id: 'b', side: 'b', parent: null, kind: 'bn', name: 'Pataljon' },
      { id: 'b.1', side: 'b', parent: 'b', kind: 'coy', name: 'A kompanii' },
      { id: 'b.1.u', side: 'b', parent: 'b.1', kind: 'pos', name: 'Kompaniiülem', lead: true },
      { id: 'r', side: 'r', parent: null, kind: 'bn', name: 'Vastane' },
    ];
    expect((await call('/api/org/import', { nodes }, user)).status).toBe(403);
    // pooljagu otse pataljoni all ei ole lubatud, jagu või meeskond on
    const bad = [...nodes, { id: 'b.x', side: 'b', parent: 'b', kind: 'half', name: 'Vale' }];
    expect((await call('/api/org/import', { nodes: bad }, admin)).data.error).toBe('badOrg');
    expect((await call('/api/org', undefined, admin)).data.nodes).toEqual(before);
    const ok = await call('/api/org/import', { nodes }, admin);
    expect(ok.status).toBe(200);
    expect(ok.data.nodes.map((n: any) => n.id).sort()).toEqual(['b', 'b.1', 'b.1.u', 'r']);
    expect(ok.data.nodes.find((n: any) => n.id === 'b.1.u').lead).toBe(true);
  });

  it('brigaad juurena ja üksuse varustus jäävad andmebaasi alles', async () => {
    const admin = await login('ylem2', true);
    const kit = { veh: [{ key: 'pasi', name: 'Pasi', n: 1, cap: 'veab jao', rng: [0, 800, 1500], eff: [0, 0, 0, 0] }], wpn: [{ name: 'Oma relv', n: 3, cap: '', eff: [5, null, null, null] }], note: 'märkus' };
    const nodes = [
      { id: 'b', side: 'b', parent: null, kind: 'bde', name: '1. brigaad' },
      { id: 'b.bn', side: 'b', parent: 'b', kind: 'bn', name: '1. pataljon' },
      { id: 'b.1', side: 'b', parent: 'b.bn', kind: 'coy', name: 'A kompanii', kit },
      { id: 'r', side: 'r', parent: null, kind: 'bn', name: 'Vastane' },
    ];
    const ok = await call('/api/org/import', { nodes }, admin);
    expect(ok.status).toBe(200);
    const back = (await call('/api/org', undefined, admin)).data.nodes;
    expect(back.find((n: any) => n.id === 'b').kind).toBe('bde');
    expect(back.find((n: any) => n.id === 'b.1').kit).toEqual(kit);
  });

  it('tüüpstruktuuri muutmine: valmis tüüp avaneb koopiana, mall salvestub sõlmedest ja üle', async () => {
    const admin = await login('ylem3', true);
    const got = await call('/api/org/templates/get', { key: 'motor' }, admin);
    expect(got.status).toBe(200);
    expect(got.data.nodes[0].id).toBe('b');
    expect(got.data.nodes.some((n: any) => n.kit?.veh?.[0]?.key === 'mtlb')).toBe(true);
    const nodes = got.data.nodes.slice(0, 5);
    const put = await call('/api/org/templates/put', { id: null, name: 'Minu MT-LB', nodes }, admin);
    expect(put.status).toBe(200);
    const id = put.data.templates.find((x: any) => x.name === 'Minu MT-LB').id;
    const again = await call('/api/org/templates/put', { id, name: 'Minu MT-LB 2', nodes: nodes.slice(0, 3) }, admin);
    expect(again.data.templates.find((x: any) => x.id === id).name).toBe('Minu MT-LB 2');
    expect((await call('/api/org/templates/get', { id }, admin)).data.nodes).toHaveLength(3);
    expect((await call('/api/org/templates/put', { id: 9999, name: 'x', nodes }, admin)).status).toBe(404);
    expect((await call('/api/org/templates/put', { name: 'x', nodes: [{ id: 'b', side: 'b', parent: null, kind: 'sqd', name: 'vale' }] }, admin)).data.error).toBe('badOrg');
  });
});

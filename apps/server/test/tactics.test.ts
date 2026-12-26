import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newTactic } from '@tkm/engine';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { planForSide } from '../src/ops.js';

let dir = '', base = '', app: ReturnType<typeof createApp>, adm = '', usr = '';
const call = async (path: string, cookie: string, body?: unknown) => {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', cache: r.headers.get('cache-control'), type: r.headers.get('content-type'), data: r.headers.get('content-type')?.includes('json') ? await r.json() as any : await r.arrayBuffer() };
};
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-tac-'));
  // näidiskaart ühe ruuduga, kõrgusmudel ja 3D hoonete vektorkaart
  const maps = join(dir, 'kaardid');
  mkdirSync(maps);
  for (const [f, format] of [['naidis', 'png'], ['korgus-naidis', 'png'], ['vektor', 'pbf']]) {
    const db = new DatabaseSync(join(maps, `${f}.mbtiles`));
    db.exec('CREATE TABLE metadata (name TEXT, value TEXT); CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)');
    db.prepare('INSERT INTO metadata VALUES (?, ?)').run('format', format);
    db.prepare('INSERT INTO tiles VALUES (2, 1, 0, ?)').run(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1]));
    db.close();
  }
  app = createApp({ dataDir: join(dir, 'data'), mapsDir: maps, webDir: join(dir, 'web'), mailer: { enabled: false, send: async () => false } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
  for (const [n, a] of [['ulem', true], ['mangija', false]] as const) app.db.createUser(n, await hashPassword('testparool1'), null, a);
  adm = (await call('/api/login', '', { username: 'ulem', password: 'testparool1' })).cookie;
  usr = (await call('/api/login', '', { username: 'mangija', password: 'testparool1' })).cookie;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

describe('taktikalehed', () => {
  it('ainult admin näeb, salvestab ja kustutab', async () => {
    const t = newTactic('Proov', 'Ees');
    expect((await call('/api/tactics', usr)).status).toBe(403);
    expect((await call('/api/tactics/save', usr, { tactic: t })).status).toBe(403);
    const a = await call('/api/tactics/save', adm, { id: null, tactic: { ...t, battle: { ...t.battle, width: 99999 } } });
    expect(a.data.tactics[0].tactic.battle.width).toBe(3000);
    const b = await call('/api/tactics/save', adm, { id: a.data.id, tactic: { ...t, name: 'Muudetud', style: 'free' } });
    expect(b.data.tactics).toHaveLength(1);
    expect(b.data.tactics[0].tactic).toMatchObject({ name: 'Muudetud', style: 'free' });
    expect((await call('/api/tactics/save', adm, { id: 99, tactic: t })).data.error).toBe('noTactic');
    expect((await call('/api/tactics/save', adm, { tactic: { march: [] } })).data.error).toBe('badTactic');
    expect((await call('/api/tactics/delete', adm, { id: a.data.id })).data.tactics).toEqual([]);
  });
  it('mängijale leht kaasa ei lähe', () => {
    const d = { layers: [], features: [], briefs: {}, doctrine: { r: 'custom' }, tactics: { r: newTactic('x', 'y') } };
    expect(planForSide(d, 'r').tactics).toBeUndefined();
  });
});
describe('enda kaardid', () => {
  it('ainult sisselogitud kasutajale ja ilma brauseri vahemäluta', async () => {
    expect((await call('/api/maps', '')).status).toBe(401);
    expect((await call('/api/maps/naidis/2/1/3', '')).status).toBe(401);
    const maps = (await call('/api/maps', usr)).data.maps;
    expect(maps.map((m: any) => [m.id, m.kind])).toEqual([['korgus-naidis', 'elevation'], ['naidis', 'map'], ['vektor', 'buildings']]);
    expect(maps.find((m: any) => m.id === 'vektor').layer).toBe('hooned');
    // 3D hoonete vektorruut
    expect(await call('/api/maps/vektor/2/1/3', usr)).toMatchObject({ status: 200, type: 'application/x-protobuf', cache: 'private, no-store' });
    const t = await call('/api/maps/naidis/2/1/3', usr);
    expect(t).toMatchObject({ status: 200, type: 'image/png', cache: 'private, no-store' });
    expect((await call('/api/maps/naidis/2/1/0', usr)).status).toBe(204);
    expect((await call('/api/maps/..%2Fdata%2Fkaardimang.db/2/1/3', usr)).status).toBe(204);
  });
});

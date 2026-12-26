import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';

// Testiks tehakse kaks väikest MBTiles faili: kõrgused (png) ja hooned (pbf, gzip-iga pakitud).
const mailer = { enabled: false, send: async () => false };
let dir = '', base = '', app: ReturnType<typeof createApp>;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

function mbtiles(file: string, meta: Record<string, string>, tiles: [number, number, number, Uint8Array][]) {
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE metadata (name TEXT, value TEXT); CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB);');
  for (const [k, v] of Object.entries(meta)) db.prepare('INSERT INTO metadata VALUES (?, ?)').run(k, v);
  for (const [z, x, y, d] of tiles) db.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?)').run(z, x, y, d);
  db.close();
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-tiles-'));
  mkdirSync(join(dir, 'tiles'));
  // z=1, x=1, kaardi y=0 -> MBTiles rida 1
  mbtiles(join(dir, 'tiles', 'korgus.mbtiles'), { format: 'png', minzoom: '0', maxzoom: '15', encoding: 'terrarium', bounds: '21.5,57.4,28.3,59.8' }, [[1, 1, 1, PNG]]);
  mbtiles(join(dir, 'tiles', 'hooned.mbtiles'), { format: 'pbf', minzoom: '13', maxzoom: '16', json: JSON.stringify({ vector_layers: [{ id: 'hooned' }] }) }, [[1, 0, 0, gzipSync(Buffer.from('vektor'))]]);
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

describe('oma kaardiplaadid', () => {
  it('loetleb plaadikogud koos kirjeldusega', async () => {
    const list = await (await fetch(`${base}/tiles/index.json`)).json() as any[];
    const k = list.find((s) => s.name === 'korgus'), h = list.find((s) => s.name === 'hooned');
    expect(k).toMatchObject({ format: 'png', encoding: 'terrarium', minzoom: 0, maxzoom: 15, bounds: [21.5, 57.4, 28.3, 59.8] });
    expect(h).toMatchObject({ format: 'pbf', layer: 'hooned', minzoom: 13 });
  });

  it('annab plaadi õige rea järgi ja vektorplaadi gzip-päisega', async () => {
    const r = await fetch(`${base}/tiles/korgus/1/1/0.png`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
    const v = await fetch(`${base}/tiles/hooned/1/0/1.pbf`);
    expect(v.status).toBe(200);
    // fetch pakib gzip-i ise lahti
    expect(await v.text()).toBe('vektor');
  });

  it('puuduv plaat on tühi vastus, tundmatu kogu või vale aadress 404', async () => {
    expect((await fetch(`${base}/tiles/korgus/1/0/0.png`)).status).toBe(204);
    expect((await fetch(`${base}/tiles/olematu/1/0/0.png`)).status).toBe(404);
    expect((await fetch(`${base}/tiles/korgus/1/5/0.png`)).status).toBe(404);
    expect((await fetch(`${base}/tiles/../kaardimang.db`)).status).not.toBe(200);
  });
});

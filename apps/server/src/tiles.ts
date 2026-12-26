import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Oma serveris hoitavad kaardiplaadid (MBTiles failid kaustas DATA_DIR/tiles).
 * Näiteks korgus.mbtiles (Maa-ameti maapinna kõrgusmudel terrarium-PNG plaatidena) ja
 * hooned.mbtiles (Maa-ameti 3D hoonete kõrgused vektorplaatidena).
 * Plaadid on avalikud andmed, nii et sisselogimist ei nõuta (nagu veebiäpi failidelgi).
 * Failid avatakse ainult lugemiseks: server ei kirjuta neisse kunagi.
 */
export interface TileSetInfo {
  name: string;
  format: string;
  minzoom: number;
  maxzoom: number;
  /** Ainult kõrgusplaatidel: kuidas kõrgus on värvidesse kirjutatud. */
  encoding?: string;
  /** Ainult vektorplaatidel: kihi nimi plaadi sees. */
  layer?: string;
  attribution?: string;
  bounds?: number[];
}

interface TileSet { info: TileSetInfo; get: StatementSync }

const NAME = /^[a-z0-9_-]{1,40}$/;
const CONTENT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', pbf: 'application/x-protobuf' };

export class Tiles {
  private sets = new Map<string, TileSet>();

  constructor(dataDir: string | ':memory:') {
    const dir = dataDir === ':memory:' ? '' : join(dataDir, 'tiles');
    if (!dir || !existsSync(dir)) return;
    for (const f of readdirSync(dir)) {
      const name = f.replace(/\.mbtiles$/, '');
      if (name === f || !NAME.test(name)) continue;
      try { this.open(name, join(dir, f)); }
      catch (e) { console.warn(`Kaardiplaatide faili ${f} ei saanud avada:`, (e as Error).message); }
    }
    if (this.sets.size) console.log(`Oma kaardiplaadid: ${[...this.sets.keys()].join(', ')}`);
  }

  /** Avab ühe MBTiles faili ja loeb selle kirjelduse (metadata tabel). */
  private open(name: string, file: string) {
    const db = new DatabaseSync(file, { readOnly: true });
    const meta = Object.fromEntries((db.prepare('SELECT name, value FROM metadata').all() as { name: string; value: string }[]).map((r) => [r.name, r.value]));
    let layer: string | undefined;
    try { layer = JSON.parse(meta.json ?? '{}').vector_layers?.[0]?.id; } catch { /* kihi nimi jääb vaikimisi */ }
    const info: TileSetInfo = {
      name, format: meta.format || 'png',
      minzoom: Number(meta.minzoom ?? 0), maxzoom: Number(meta.maxzoom ?? 14),
      ...(meta.encoding ? { encoding: meta.encoding } : {}),
      ...(layer ? { layer } : {}),
      ...(meta.attribution ? { attribution: meta.attribution } : {}),
      ...(meta.bounds ? { bounds: meta.bounds.split(',').map(Number) } : {}),
    };
    this.sets.set(name, { info, get: db.prepare('SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?') });
  }

  /** Olemasolevate plaadikogude kirjeldus brauserile. */
  list(): TileSetInfo[] { return [...this.sets.values()].map((s) => s.info); }

  /**
   * Vastab aadressile /tiles/index.json või /tiles/<nimi>/<z>/<x>/<y>.<laiend>.
   * Tagastab false, kui aadress ei ole plaadi aadress.
   */
  handle(path: string, res: import('node:http').ServerResponse): boolean {
    if (path === '/tiles/index.json') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' }).end(JSON.stringify(this.list()));
      return true;
    }
    const m = /^\/tiles\/([a-z0-9_-]+)\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.(png|jpg|webp|pbf)$/.exec(path);
    if (!m) return false;
    const set = this.sets.get(m[1]);
    const z = +m[2], x = +m[3], y = +m[4];
    if (!set || z > 24 || x >= 2 ** z || y >= 2 ** z) { res.writeHead(404).end(); return true; }
    // MBTiles hoiab rea numbrit lõunast põhja (TMS), kaart küsib põhjast lõunasse
    const row = set.get.get(z, x, 2 ** z - 1 - y) as { tile_data: Uint8Array } | undefined;
    // puuduv plaat (nt väljaspool Eestit): tühi vastus, et kaart ei näitaks viga
    if (!row) { res.writeHead(204, { 'cache-control': 'public, max-age=86400' }).end(); return true; }
    const data = Buffer.from(row.tile_data);
    const headers: Record<string, string> = { 'content-type': CONTENT[set.info.format] ?? 'application/octet-stream', 'cache-control': 'public, max-age=604800' };
    // vektorplaadid on MBTiles failis tavaliselt gzip-iga pakitud
    if (data[0] === 0x1f && data[1] === 0x8b) headers['content-encoding'] = 'gzip';
    res.writeHead(200, headers).end(data);
    return true;
  }
}

import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * KIHT: BACKEND. Enda kaardid: MBTiles failid serveri kaustas (MAPS_DIR). Failid jäävad serverisse, neid ei panda koodi ega
 * varunduse kausta ja üksikuid ruute saab ainult sisselogitud kasutaja (api.ts). Faile avatakse ainult lugemiseks.
 *  - tavaline kaart: PNG, JPG või WebP ruudud;
 *  - kõrgusmudel: faili nimi algab "korgus" või metadata.encoding on "terrarium" või "mapbox" (kõrgus on värvis);
 *  - 3D hooned: vektorruudud (metadata.format "pbf"), hoone kõrgus atribuudis render_height (vt tools/hooned-import.sh).
 * GeoTIFF-ist teeb õige faili tools/kaart-import.sh.
 */
export interface MapInfo { id: string; name: string; kind: 'map' | 'elevation' | 'buildings'; layer?: string; encoding?: 'terrarium' | 'mapbox'; minzoom: number; maxzoom: number; bounds?: [number, number, number, number]; attribution: string }
interface Open { info: MapInfo; db: DatabaseSync; tile: StatementSync; sig: string }
/** Vektorruut on MBTiles failis tavaliselt gzip-iga pakitud. */
const isGzip = (d: Uint8Array) => d[0] === 0x1f && d[1] === 0x8b;

const typeOf = (d: Uint8Array) => (d[0] === 0x89 && d[1] === 0x50 ? 'image/png' : d[0] === 0xff && d[1] === 0xd8 ? 'image/jpeg' : d[0] === 0x52 && d[8] === 0x57 ? 'image/webp' : null);

export class MapFiles {
  private open = new Map<string, Open>();
  private checked = 0;
  constructor(private dir: string | null) { if (dir) try { mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { /* kausta pole: enda kaarte ei ole */ } }

  /** Vaatab kausta üle, kuid mitte tihedamini kui iga 5 sekundi järel. */
  private scan() {
    if (!this.dir || Date.now() - this.checked < 5000) return;
    this.checked = Date.now();
    let files: string[] = [];
    try { files = readdirSync(this.dir).filter((f) => /^[\p{L}\p{N}_. -]+\.mbtiles$/iu.test(f)); } catch { return; }
    const ids = new Set<string>();
    for (const f of files) {
      const id = f.slice(0, -8), path = join(this.dir, f);
      try {
        const st = statSync(path), sig = `${st.size}/${st.mtimeMs}`, old = this.open.get(id);
        ids.add(id);
        if (old?.sig === sig) continue;
        old?.db.close(); this.open.delete(id);
        const db = new DatabaseSync(path, { readOnly: true });
        const meta = Object.fromEntries((db.prepare('SELECT name, value FROM metadata').all() as { name: string; value: string }[]).map((r) => [r.name, String(r.value)]));
        const z = db.prepare('SELECT MIN(zoom_level) AS a, MAX(zoom_level) AS b FROM tiles').get() as { a: number | null; b: number | null };
        // tühi fail ei sobi
        if (z.a == null) { db.close(); ids.delete(id); continue; }
        // vektorruudud: ainult 3D hooned
        if (meta.format === 'pbf') {
          let layer = 'hooned';
          try { layer = JSON.parse(meta.json ?? '{}').vector_layers?.[0]?.id ?? layer; } catch { /* vaikimisi nimi */ }
          const b = (meta.bounds ?? '').split(',').map(Number);
          this.open.set(id, { sig, db, tile: db.prepare('SELECT tile_data AS d FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?'), info: {
            id, name: (meta.name || id).slice(0, 60), kind: 'buildings', layer: String(layer).slice(0, 60), minzoom: z.a, maxzoom: z.b!,
            ...(b.length === 4 && b.every(Number.isFinite) ? { bounds: b as [number, number, number, number] } : {}), attribution: (meta.attribution ?? '').replace(/<[^>]*>/g, '').slice(0, 120),
          } });
          continue;
        }
        const enc = meta.encoding === 'mapbox' || meta.encoding === 'terrarium' ? meta.encoding : undefined, b = (meta.bounds ?? '').split(',').map(Number);
        this.open.set(id, { sig, db, tile: db.prepare('SELECT tile_data AS d FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?'), info: {
          id, name: (meta.name || id).slice(0, 60), kind: enc || /^k[oõ]rgus/i.test(id) ? 'elevation' : 'map', ...(enc || /^k[oõ]rgus/i.test(id) ? { encoding: enc ?? 'terrarium' } : {}),
          minzoom: z.a, maxzoom: z.b!, ...(b.length === 4 && b.every(Number.isFinite) ? { bounds: b as [number, number, number, number] } : {}), attribution: (meta.attribution ?? '').replace(/<[^>]*>/g, '').slice(0, 120),
        } });
      } catch (e) { console.error(`Kaarti ${f} ei saanud avada:`, (e as Error).message); ids.delete(id); }
    }
    for (const [id, o] of this.open) if (!ids.has(id)) { o.db.close(); this.open.delete(id); }
  }

  list(): MapInfo[] { this.scan(); return [...this.open.values()].map((o) => o.info).sort((a, b) => a.name.localeCompare(b.name, 'et')); }

  /** Üks ruut; `y` on tavalises (XYZ) järjestuses, failis on see tagurpidi. */
  tile(id: string, z: number, x: number, y: number): { type: string; data: Uint8Array; gzip?: boolean } | null {
    if (!this.open.has(id)) this.scan();
    const o = this.open.get(id);
    if (!o || z > 24) return null;
    const r = o.tile.get(z, x, 2 ** z - 1 - y) as { d: Uint8Array } | undefined;
    if (r && o.info.kind === 'buildings') return { type: 'application/x-protobuf', data: r.d, gzip: isGzip(r.d) };
    const type = r && typeOf(r.d);
    return type ? { type, data: r!.d } : null;
  }
  close() { for (const o of this.open.values()) o.db.close(); this.open.clear(); }
}

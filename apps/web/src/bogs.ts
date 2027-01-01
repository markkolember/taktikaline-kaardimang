/**
 * KIHT: FRONTEND. Raba eraldamine soost. Maastiku põhiallikas (OpenStreetMap) teab ainult „märgala“, Eesti topograafia andmekogu (ETAK) teab ka liiki.
 * Muudetakse ainult soo lahtreid, mis jäävad ETAK-i raba sisse: muu maastik ja see, kust läbi pääseb, jääb samaks.
 */
import { Terrain, type BBox, type TerrainGrid } from '@tkm/engine';

const URL_ = 'https://gsavalik.envir.ee/geoserver/etak/wfs', LAYER = 'etak:e_306_margala_a';
/** Märgala liik ETAK-is: 10 madalsoo, 20 raba, 30 õõtsik, 40 soovik. Meil on raba eraldi, teised on soo. */
const BOG = 20;
/** Päringu ala ümardatakse suuremaks (umbes 1–2 km), et täpne mänguala päringust välja ei paistaks. */
const ROUND = 0.02;
const WAIT_MS = 15_000;

type Ring = [number, number][];
interface Wetlands { features?: { properties?: { tyyp?: unknown } | null; geometry?: { type: string; coordinates: unknown } | null }[] }

export function bogUrl([w, s, e, n]: BBox): string {
  const box = [Math.floor(w / ROUND), Math.floor(s / ROUND), Math.ceil(e / ROUND), Math.ceil(n / ROUND)].map((v) => (v * ROUND).toFixed(2));
  // ilma lõpus oleva EPSG:4326-ta loeb teenus koordinaate teises järjekorras ja vastus on tühi
  const q = { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: LAYER, outputFormat: 'application/json', srsName: 'EPSG:4326', count: '5000', bbox: [...box, 'EPSG:4326'].join() };
  return `${URL_}?${new URLSearchParams(q)}`;
}

/** Märgib raba lahtrid: iga ruudustiku rea keskjoone lõikepunktid hulknurga servadega, paaride vahel on raba (augud jäävad välja). Tagastab muudetud lahtrite arvu. */
export function markBogs(bbox: BBox, g: TerrainGrid, found: Wetlands): number {
  const toX = (lon: number) => ((lon - bbox[0]) / (bbox[2] - bbox[0])) * g.w, toY = (lat: number) => ((bbox[3] - lat) / (bbox[3] - bbox[1])) * g.h;
  let n = 0;
  for (const f of found.features ?? []) {
    if (Number(f.properties?.tyyp) !== BOG || !f.geometry) continue;
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []) as Ring[][];
    for (const poly of polys) {
      const rows = new Map<number, number[]>();
      for (const ring of poly) for (let i = 1; i < ring.length; i++) {
        const x1 = toX(ring[i - 1][0]), y1 = toY(ring[i - 1][1]), x2 = toX(ring[i][0]), y2 = toY(ring[i][1]);
        for (let y = Math.max(0, Math.ceil(Math.min(y1, y2) - 0.5)); y < g.h && y + 0.5 < Math.max(y1, y2); y++) {
          const at = x1 + ((y + 0.5 - y1) / (y2 - y1)) * (x2 - x1), row = rows.get(y);
          if (row) row.push(at); else rows.set(y, [at]);
        }
      }
      for (const [y, xs] of rows) {
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x < g.w && x + 0.5 < xs[i + 1]; x++) {
          const c = y * g.w + x;
          if (g.data[c] === Terrain.swamp) { g.data[c] = Terrain.bog; n++; }
        }
      }
    }
  }
  return n;
}

/** Küsib märgalad ja märgib rabad. Kui alal sood ei ole, ei küsita midagi; kui teenus ei vasta, jääb raba soo hulka nagu varem. */
export async function splitBogs(bbox: BBox, g: TerrainGrid): Promise<void> {
  if (!g.data.includes(Terrain.swamp)) return;
  try {
    const r = await fetch(bogUrl(bbox), { signal: AbortSignal.timeout(WAIT_MS) });
    if (!r.ok) throw new Error(`ETAK ${r.status}`);
    markBogs(bbox, g, await r.json());
  } catch (e) { console.warn('Rabade lugemine ebaõnnestus, raba jääb soo hulka', e); }
}

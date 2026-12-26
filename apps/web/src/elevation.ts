import { bboxSize, elevSize, toLngLat, type BBox, type TerrainGrid } from '@tkm/engine';
import { tileSet } from './tilesets';

/**
 * Maapinna kõrgused avalikest kõrgusruutudest (Terrain Tiles, Eestis on allikaks EU-DEM, umbes 25–30 m samm).
 * Ruudud on tavalised PNG pildid, kus kõrgus on värvis: R * 256 + G + B / 256 - 32768 meetrit.
 * Teise allika kasutamiseks (näiteks täpsem mudel oma serveris) piisab aadressi vahetamisest.
 */
const TILE_URL = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
/** Kui serveris on Maa-ameti kõrgusmudel (korgus.mbtiles), loetakse kõrgused sealt. */
const LOCAL_URL = (z: number, x: number, y: number) => `/tiles/korgus/${z}/${x}/${y}.png`;
export const ELEV_CREDIT = 'EU-DEM (Copernicus, EL)';
let usedLocal = false;
/** Viimati kasutatud kõrgusallikas (näidatakse vaatevälja selgituses). */
export const elevSource = () => (usedLocal ? 'Maa- ja Ruumiamet (täpne)' : `${ELEV_CREDIT}, ligikaudne`);
const PX = 256;

/** Üks ruut kõrgustena. Värve ei tohi brauser muuta, muidu läheb kõrgus valeks. */
async function loadTile(z: number, x: number, y: number): Promise<Float32Array> {
  const local = await tileSet('korgus');
  let r: Response | null = null;
  if (local && z >= local.minzoom && z <= local.maxzoom) {
    r = await fetch(LOCAL_URL(z, x, y), { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    // plaati pole (nt väljaspool Eestit): võetakse avalikust allikast
    if (r && (!r.ok || r.status === 204)) r = null;
    if (r) usedLocal = true;
  }
  r ??= await fetch(TILE_URL(z, x, y), { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(PX, PX).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, PX, PX).data, out = new Float32Array(PX * PX);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return out;
}

/** Mänguala kõrgused maastiku ruudustiku jaoks. null, kui andmeid ei saanud: siis arvestab mäng tasase maaga. */
export async function loadElevation(bbox: BBox, grid: Pick<TerrainGrid, 'w' | 'h' | 'cell'>): Promise<Float32Array | null> {
  try {
    const { ew, eh } = elevSize(grid), { width, height } = bboxSize(bbox), step = (grid.w * grid.cell) / (ew - 2);
    // suurel alal piisab hõredamatest ruutudest, nii jääb andmemaht väikeseks
    const z = Math.max(width, height) > 6000 ? 11 : 12, n = 2 ** z * PX;
    const tiles = new Map<string, Promise<Float32Array>>();
    const tile = (x: number, y: number) => {
      const k = `${x}/${y}`;
      if (!tiles.has(k)) tiles.set(k, loadTile(z, x, y));
      return tiles.get(k)!;
    };
    // iga kõrguspunkti koht ruutude pikslites; kõigepealt pannakse kõik vajalikud ruudud korraga laadima
    const at = Array.from({ length: ew * eh }, (_, i): [number, number] => {
      const [lon, lat] = toLngLat(bbox, (i % ew) * step, Math.floor(i / ew) * step), s = Math.sin((lat * Math.PI) / 180);
      return [((lon + 180) / 360) * n - 0.5, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - 0.5];
    });
    for (const [x, y] of at) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) void tile(Math.floor((Math.floor(x) + i) / PX), Math.floor((Math.floor(y) + j) / PX)).catch(() => { /* viga tuleb allpool */ });
    const ready = new Map<string, Float32Array>();
    for (const [k, p] of tiles) ready.set(k, await p);
    const px = (x: number, y: number) => ready.get(`${Math.floor(x / PX)}/${Math.floor(y / PX)}`)![(y % PX) * PX + (x % PX)];
    return Float32Array.from(at, ([x, y]) => {
      const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
      // merepõhja sügavust ei ole vaja: vesi on nullis
      return Math.max(0, (px(i, j) * (1 - a) + px(i + 1, j) * a) * (1 - b) + (px(i, j + 1) * (1 - a) + px(i + 1, j + 1) * a) * b);
    });
  } catch (e) {
    console.warn('Kõrgusandmeid ei saanud', e);
    return null;
  }
}

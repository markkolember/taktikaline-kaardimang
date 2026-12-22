import maplibregl from 'maplibre-gl';
import { Terrain, bboxSize, encodeTerrain, flatTerrain, type BBox, type TerrainGrid } from '@tkm/engine';
import { loadElevation } from './elevation';

/** OpenStreetMapi vektorkaart (OpenFreeMap, tasuta ja ilma võtmeta), millest loetakse maastikuklassid. */
const VECTOR_URL = 'https://tiles.openfreemap.org/planet';

/** Iga klass joonistatakse oma puhta värviga ja hiljem loetakse pikslite värvist klass tagasi. */
const CLASS_RGB: [number, [number, number, number]][] = [
  [Terrain.open, [255, 255, 255]],
  [Terrain.forest, [0, 200, 0]],
  [Terrain.swamp, [200, 0, 200]],
  [Terrain.water, [0, 0, 255]],
  [Terrain.town, [255, 0, 0]],
  [Terrain.road, [0, 0, 0]],
];
const hex = (c: number[]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const col = (cls: number) => hex(CLASS_RGB.find((c) => c[0] === cls)![1]);

function classifyStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: { osm: { type: 'vector', url: VECTOR_URL } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': col(Terrain.open) } },
      { id: 'wood', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest']]], paint: { 'fill-color': col(Terrain.forest), 'fill-antialias': false } },
      { id: 'wet', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wetland'], paint: { 'fill-color': col(Terrain.swamp), 'fill-antialias': false } },
      { id: 'town', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail', 'military']]], paint: { 'fill-color': col(Terrain.town), 'fill-antialias': false } },
      { id: 'bld', type: 'fill', source: 'osm', 'source-layer': 'building', paint: { 'fill-color': col(Terrain.town), 'fill-antialias': false } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': col(Terrain.water), 'fill-antialias': false } },
      { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]], paint: { 'line-color': col(Terrain.water), 'line-width': 3 } },
      { id: 'road', type: 'line', source: 'osm', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track']]], paint: { 'line-color': col(Terrain.road), 'line-width': 2.5 } },
    ],
  };
}

export const MAX_AREA_M = 12_000;
export const CELL_M = 25;

/**
 * Loeb mänguala maastiku: avab peidetud kaardi, joonistab selle klassivärvidega ja loeb pikslid ruudustikuks.
 * Kui võrk või kaart ei tööta, tagastab lageda maa ja `ok: false`.
 */
export async function scanTerrain(bbox: BBox): Promise<{ grid: TerrainGrid; ok: boolean; elevOk: boolean; encoded: ReturnType<typeof encodeTerrain> }> {
  const { width, height } = bboxSize(bbox);
  const flat = flatTerrain(width, height, CELL_M);
  // klassid ja kõrgused tulevad eri allikatest: kui üks ei tööta, kasutatakse teist ikka
  const [classes, elev] = await Promise.all([
    render(bbox, flat).catch((e) => { console.warn('Maastiku lugemine ebaõnnestus', e); return null; }),
    loadElevation(bbox, flat),
  ]);
  const grid = { ...(classes ?? flat), ...(elev ? { elev } : {}) };
  return { grid, ok: !!classes, elevOk: !!elev, encoded: encodeTerrain(grid) };
}

async function render(bbox: BBox, grid: TerrainGrid): Promise<TerrainGrid> {
  // umbes 10 m pikslis, aga mitte üle 2048 piksli
  const px = Math.min(2048, Math.max(256, Math.round((grid.w * CELL_M) / 10)));
  const py = Math.min(2048, Math.max(256, Math.round((grid.h * CELL_M) / 10)));
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '-10000px', top: '0', width: px + 'px', height: py + 'px' });
  document.body.appendChild(div);
  const map = new maplibregl.Map({
    container: div, style: classifyStyle(), interactive: false, attributionControl: false,
    pixelRatio: 1, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false },
    bounds: [[bbox[0], bbox[1]], [bbox[2], bbox[3]]], fitBoundsOptions: { padding: 0 },
  });
  try {
    await new Promise<void>((res, rej) => {
      const to = setTimeout(() => rej(new Error('aeg läbi')), 25_000);
      map.once('idle', () => { clearTimeout(to); res(); });
      map.on('error', (e) => { clearTimeout(to); rej(e.error ?? e); });
    });
    const gl = map.getCanvas();
    const c2 = document.createElement('canvas');
    c2.width = gl.width; c2.height = gl.height;
    const ctx = c2.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(gl, 0, 0);
    const pix = ctx.getImageData(0, 0, c2.width, c2.height).data;
    const sx = c2.width / div.clientWidth, sy = c2.height / div.clientHeight;
    const out = new Uint8Array(grid.w * grid.h);
    const lonStep = (bbox[2] - bbox[0]) / grid.w, latStep = (bbox[3] - bbox[1]) / grid.h;
    for (let y = 0; y < grid.h; y++) {
      for (let x = 0; x < grid.w; x++) {
        const p = map.project([bbox[0] + (x + 0.5) * lonStep, bbox[3] - (y + 0.5) * latStep]);
        const ix = Math.min(c2.width - 1, Math.max(0, Math.round(p.x * sx))), iy = Math.min(c2.height - 1, Math.max(0, Math.round(p.y * sy)));
        out[y * grid.w + x] = nearestClass(pix, (iy * c2.width + ix) * 4);
      }
    }
    return { ...grid, data: out };
  } finally {
    map.remove();
    div.remove();
  }
}

function nearestClass(pix: Uint8ClampedArray, i: number): number {
  let best: number = Terrain.open, bd = Infinity;
  for (const [cls, [r, g, b]] of CLASS_RGB) {
    const d = (pix[i] - r) ** 2 + (pix[i + 1] - g) ** 2 + (pix[i + 2] - b) ** 2;
    if (d < bd) { bd = d; best = cls; }
  }
  return best;
}

/** Maastikukihi pilt kaardil kontrollimiseks. */
export function terrainCanvas(g: TerrainGrid): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = g.w; c.height = g.h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(g.w, g.h);
  const show: Record<number, [number, number, number, number]> = {
    0: [0, 0, 0, 0], 1: [0, 140, 0, 110], 2: [160, 60, 160, 110], 3: [0, 60, 255, 110], 4: [230, 40, 40, 110], 5: [30, 30, 30, 160],
  };
  for (let i = 0; i < g.data.length; i++) img.data.set(show[g.data[i]] ?? [0, 0, 0, 0], i * 4);
  ctx.putImageData(img, 0, 0);
  return c;
}

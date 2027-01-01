import maplibregl from 'maplibre-gl';
import { Terrain, bboxSize, encodeTerrain, flatTerrain, type BBox, type TerrainGrid } from '@tkm/engine';
import { loadElevation } from './elevation';
import { splitBogs } from './bogs';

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
  [Terrain.smallRoad, [128, 128, 0]],
  [Terrain.gravel, [255, 128, 0]],
  [Terrain.track, [0, 128, 255]],
];
const hex = (c: number[]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const col = (cls: number) => hex(CLASS_RGB.find((c) => c[0] === cls)![1]);

/**
 * Väikesed teed ja metsarajad on alles kõige täpsemates kaardiruutudes (suum 14), seepärast loetakse ala selle täpsusega plokkide kaupa.
 * MPP on meetrit pikslis; tee joonistatakse ühe ruudustiku lahtri laiuselt, et see ei katkeks.
 */
const MPP = 2.4, BLOCK_PX = 1250, LINE_M = 27;

type Filter = maplibregl.FilterSpecification;
/** Teeliigid OpenStreetMapi järgi. Pinnas on kaardil märgitud ainult osal teedest: märkimata väike tee loetakse asfalteerituks. */
const cls = (...k: string[]) => ['in', ['get', 'class'], ['literal', k]], unpaved = ['==', ['get', 'surface'], 'unpaved'];
const ROADS: [string, number, Filter][] = [
  ['track', Terrain.track, cls('track') as unknown as Filter],
  ['gravel', Terrain.gravel, ['all', cls('primary', 'secondary', 'tertiary', 'minor', 'service'), unpaved] as unknown as Filter],
  ['small', Terrain.smallRoad, ['all', cls('tertiary', 'minor', 'service'), ['!', unpaved]] as unknown as Filter],
  ['road', Terrain.road, ['any', cls('motorway', 'trunk'), ['all', cls('primary', 'secondary'), ['!', unpaved]]] as unknown as Filter],
];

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
      { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]], paint: { 'line-color': col(Terrain.water), 'line-width': LINE_M / MPP } },
      // väiksem tee enne, et ristmikul jääks peale suurem
      ...ROADS.map(([id, cls, filter]) => ({ id, type: 'line' as const, source: 'osm', 'source-layer': 'transportation', filter, paint: { 'line-color': col(cls), 'line-width': LINE_M / MPP } })),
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
  if (classes) await splitBogs(bbox, classes);
  const grid = { ...(classes ?? flat), ...(elev ? { elev } : {}) };
  return { grid, ok: !!classes, elevOk: !!elev, encoded: encodeTerrain(grid) };
}

async function render(bbox: BBox, grid: TerrainGrid): Promise<TerrainGrid> {
  const cells = Math.floor((BLOCK_PX * MPP) / CELL_M), px = Math.round((cells * CELL_M) / MPP);
  const lonStep = (bbox[2] - bbox[0]) / grid.w, latStep = (bbox[3] - bbox[1]) / grid.h;
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '-10000px', top: '0', width: px + 'px', height: px + 'px' });
  document.body.appendChild(div);
  const view = (x: number, y: number): [[number, number], [number, number]] => [[bbox[0] + x * lonStep, bbox[3] - (y + cells) * latStep], [bbox[0] + (x + cells) * lonStep, bbox[3] - y * latStep]];
  const map = new maplibregl.Map({
    container: div, style: classifyStyle(), interactive: false, attributionControl: false,
    pixelRatio: 1, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false },
    bounds: view(0, 0), fitBoundsOptions: { padding: 0 },
  });
  const idle = () => new Promise<void>((res, rej) => {
    const to = setTimeout(() => done(new Error('aeg läbi')), 25_000);
    const ok = () => done(), bad = (e: { error?: Error }) => done(e.error ?? new Error('kaart'));
    const done = (e?: Error) => { clearTimeout(to); map.off('idle', ok); map.off('error', bad); if (e) rej(e); else res(); };
    map.on('idle', ok); map.on('error', bad);
  });
  try {
    const out = new Uint8Array(grid.w * grid.h), c2 = document.createElement('canvas'), ctx = c2.getContext('2d', { willReadFrequently: true })!;
    for (let by = 0; by < grid.h; by += cells) for (let bx = 0; bx < grid.w; bx += cells) {
      if (bx || by) map.fitBounds(view(bx, by), { padding: 0, animate: false });
      await idle();
      const gl = map.getCanvas();
      c2.width = gl.width; c2.height = gl.height;
      ctx.drawImage(gl, 0, 0);
      const pix = ctx.getImageData(0, 0, c2.width, c2.height).data, sx = c2.width / div.clientWidth, sy = c2.height / div.clientHeight;
      for (let y = by; y < Math.min(grid.h, by + cells); y++) for (let x = bx; x < Math.min(grid.w, bx + cells); x++) {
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
    0: [0, 0, 0, 0], 1: [0, 140, 0, 110], 2: [160, 60, 160, 110], 3: [0, 60, 255, 110], 4: [230, 40, 40, 110], 5: [30, 30, 30, 200], 6: [110, 90, 20, 190], 7: [230, 130, 20, 190], 8: [0, 110, 200, 180], 9: [150, 100, 20, 120],
  };
  for (let i = 0; i < g.data.length; i++) img.data.set(show[g.data[i]] ?? [0, 0, 0, 0], i * 4);
  ctx.putImageData(img, 0, 0);
  return c;
}

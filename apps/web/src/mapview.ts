import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature } from 'geojson';
import type { Settings } from './settings';
import type { SymbolImage } from './symbols';

const MAAAMET = (layer: string) =>
  `https://tiles.maaamet.ee/tm/tms/1.0.0/${layer}@GMC/{z}/{x}/{y}.png&ASUTUS=MAAAMET&KESKKOND=LIVE&IS=TKM`;
const ATTR_MA = '© <a href="https://maaruum.ee" target="_blank" rel="noopener">Maa- ja Ruumiamet</a>';
const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** Kõik andmeallikad, mida rakendus kaardile joonistab. */
export const SOURCES = ['area', 'graphics', 'routes', 'symbols', 'handles', 'draft', 'smoke', 'shots', 'rings'] as const;
export type SourceId = (typeof SOURCES)[number];

export function createMap(container: HTMLElement, s: Settings): MLMap {
  const map = new maplibregl.Map({
    container,
    center: [24.05, 59.32],
    zoom: 13,
    maxZoom: 20,
    hash: false,
    attributionControl: { compact: true },
    canvasContextAttributes: { preserveDrawingBuffer: true },
    doubleClickZoom: false,
    style: {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        foto: { type: 'raster', tiles: [MAAAMET('foto')], scheme: 'tms', tileSize: 256, maxzoom: 18, attribution: ATTR_MA },
        kaart: { type: 'raster', tiles: [MAAAMET('kaart')], scheme: 'tms', tileSize: 256, maxzoom: 18, attribution: ATTR_MA },
        hybriid: { type: 'raster', tiles: [MAAAMET('hybriid')], scheme: 'tms', tileSize: 256, maxzoom: 18, attribution: ATTR_MA },
        osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: ATTR_OSM },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e2' } },
        { id: 'foto', type: 'raster', source: 'foto', layout: { visibility: 'none' } },
        { id: 'kaart', type: 'raster', source: 'kaart', layout: { visibility: 'none' } },
        { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
        { id: 'hybriid', type: 'raster', source: 'hybriid', layout: { visibility: 'none' } },
      ],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  map.on('load', () => {
    addOverlayLayers(map);
    applyBasemap(map, s);
  });
  return map;
}

export function applyBasemap(map: MLMap, s: Settings) {
  if (!map.getLayer('foto')) return;
  for (const id of ['foto', 'kaart', 'osm']) map.setLayoutProperty(id, 'visibility', s.basemap === id ? 'visible' : 'none');
  map.setLayoutProperty('hybriid', 'visibility', s.basemap === 'foto' && s.hybrid ? 'visible' : 'none');
}

const empty = { type: 'FeatureCollection' as const, features: [] as Feature[] };
const FONT = ['Noto Sans Bold'];

function addOverlayLayers(map: MLMap) {
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: empty });

  // mänguala piir
  map.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': '#f2b631', 'line-width': 2, 'line-dasharray': [4, 3] } });

  // taktikalised joonised
  map.addLayer({ id: 'g-fill', type: 'fill', source: 'graphics', filter: ['==', ['get', 'role'], 'fill'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'g-sel', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'sel'], 1]], paint: { 'line-color': '#f2b631', 'line-width': ['+', ['get', 'width'], 6], 'line-opacity': 0.7 } });
  map.addLayer({ id: 'g-line', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'dash'], 0]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } });
  map.addLayer({ id: 'g-dash', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'dash'], 1]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [3, 2] } });
  map.addLayer({
    id: 'g-label', type: 'symbol', source: 'graphics', filter: ['==', ['get', 'role'], 'label'],
    layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-allow-overlap': true },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });

  // marsruudid
  map.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'route-pt', type: 'circle', source: 'routes', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });

  // mängu kihid: suits, nähtavus- ja tuleulatus, tulistamine
  map.addLayer({ id: 'smoke', type: 'fill', source: 'smoke', paint: { 'fill-color': '#e9ecef', 'fill-opacity': 0.75 } });
  map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'shots', type: 'line', source: 'shots', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [1, 2] } });

  // tingmärgid
  map.addLayer({
    id: 'sym-sel', type: 'circle', source: 'symbols', filter: ['==', ['get', 'sel'], 1],
    paint: { 'circle-radius': ['get', 'r'], 'circle-color': 'rgba(242,182,49,0.25)', 'circle-stroke-color': '#f2b631', 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: 'sym', type: 'symbol', source: 'symbols',
    layout: {
      'icon-image': ['get', 'icon'], 'icon-offset': ['get', 'off'], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'z'],
    },
  });
  map.addLayer({
    id: 'sym-hp', type: 'symbol', source: 'symbols', filter: ['has', 'hp'],
    layout: { 'text-field': ['get', 'hp'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.9], 'text-allow-overlap': true },
    paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
  });

  // joonistamine ja tippude käepidemed
  map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', paint: { 'line-color': '#f2b631', 'line-width': 2, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'draft-pt', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#f2b631' } });
  map.addLayer({ id: 'handles', type: 'circle', source: 'handles', paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#f2b631', 'circle-stroke-width': 2.5 } });
}

export function setData(map: MLMap, id: SourceId, features: Feature[]) {
  const src = map.getSource(id) as GeoJSONSource | undefined;
  src?.setData({ type: 'FeatureCollection', features });
}

/** Lisab tingmärgi pildi kaardile, kui seda veel pole. */
export function ensureImage(map: MLMap, img: SymbolImage) {
  if (!map.hasImage(img.id)) map.addImage(img.id, { width: img.width, height: img.height, data: img.data }, { pixelRatio: 2 });
}

/** Ring meetrites polügoonina (suits, ulatused). */
export function circle(center: [number, number], r: number, n = 40): [number, number][] {
  const kx = 111320 * Math.cos((center[1] * Math.PI) / 180), ky = 110540;
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([center[0] + (Math.cos(a) * r) / kx, center[1] + (Math.sin(a) * r) / ky]);
  }
  return out;
}

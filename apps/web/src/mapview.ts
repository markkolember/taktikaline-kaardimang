import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature } from 'geojson';
import type { Settings } from './settings';
import type { SymbolImage } from './symbols';
import { BASEMAPS, OVERLAYS } from './maplayers';
import { registerLest } from './lest';
import { tileSet, tileUrl } from './tilesets';

/** Kõik andmeallikad, mida rakendus kaardile joonistab. */
export const SOURCES = ['area', 'graphics', 'trails', 'routes', 'symbols', 'handles', 'draft', 'smoke', 'shots', 'rings', 'blasts', 'look'] as const;
export type SourceId = (typeof SOURCES)[number];

export function createMap(container: HTMLElement, s: Settings): MLMap {
  registerLest();
  const map = new maplibregl.Map({
    container,
    center: [24.05, 59.32],
    zoom: 13,
    maxZoom: 20,
    maxPitch: 80,
    hash: false,
    attributionControl: { compact: true },
    canvasContextAttributes: { preserveDrawingBuffer: true },
    doubleClickZoom: false,
    style: {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      // ainult nähtava kihi ruudud laaditakse (peidetud kihid ei tee päringuid)
      sources: {
        ...Object.fromEntries([...BASEMAPS, ...OVERLAYS].map((l) => [l.id, l.source])),
        // 3D: maastiku kõrgused (samad, mida kasutab nähtavuse arvutus) ja OpenStreetMapi hooned
        dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 15, tiles: [DEM_URL], attribution: 'Kõrgused: EU-DEM (Copernicus), AWS Terrain Tiles' },
        ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenFreeMap © OpenStreetMap' },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e2' } },
        ...BASEMAPS.map((l) => ({ id: l.id, type: 'raster' as const, source: l.id, layout: { visibility: 'none' as const } })),
        ...OVERLAYS.map((l) => ({ id: l.id, type: 'raster' as const, source: l.id, layout: { visibility: 'none' as const }, paint: { 'raster-opacity': l.opacity ?? 1, ...(l.paint ?? {}) } })),
      ],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  map.on('load', () => {
    addOverlayLayers(map);
    applyBasemap(map, s);
    apply3d(map, s, false);
    void useLocalTiles(map, s);
  });
  return map;
}

export function applyBasemap(map: MLMap, s: Settings) {
  if (!map.getLayer(BASEMAPS[0].id)) return;
  const base = BASEMAPS.find((l) => l.id === s.basemap) ?? BASEMAPS[0];
  for (const l of BASEMAPS) map.setLayoutProperty(l.id, 'visibility', l.id === base.id || l.id === base.under ? 'visible' : 'none');
  for (const l of OVERLAYS) {
    map.setLayoutProperty(l.id, 'visibility', s.overlays.includes(l.id) ? 'visible' : 'none');
    map.setPaintProperty(l.id, 'raster-opacity', s.opacity?.[l.id] ?? l.opacity ?? 1);
  }
}

/** Maastiku kõrgusplaadid (terrarium PNG). */
const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** 3D-vaade: lülitab maastiku kõrgused ja hooned sisse/välja ning kallutab kaarti. animate=false lehe laadimisel. */
export function apply3d(map: MLMap, s: Settings, animate = true) {
  if (!map.getLayer('buildings3d')) return;
  if (s.view3d) {
    map.setTerrain({ source: 'dem', exaggeration: s.exag || 1 });
    if (map.getPitch() < 20) animate ? map.easeTo({ pitch: 60, duration: 800 }) : map.setPitch(60);
  } else {
    map.setTerrain(null);
    if (map.getPitch() > 0) animate ? map.easeTo({ pitch: 0, bearing: map.getBearing(), duration: 600 }) : map.setPitch(0);
  }
  map.setLayoutProperty('buildings3d', 'visibility', s.view3d && s.buildings3d ? 'visible' : 'none');
}

/**
 * Kui serveris on Maa-ameti kõrgused või hooned (vt tilesets.ts), vahetatakse 3D allikad nende vastu.
 * Väljaspool oma plaatide ala (bounds) jäävad avalikud allikad.
 */
async function useLocalTiles(map: MLMap, s: Settings) {
  const [dem, bld] = await Promise.all([tileSet('korgus'), tileSet('hooned')]);
  if (dem) {
    map.setTerrain(null);
    map.removeSource('dem');
    map.addSource('dem', {
      type: 'raster-dem', encoding: dem.encoding === 'mapbox' ? 'mapbox' : 'terrarium', tileSize: 256,
      minzoom: dem.minzoom, maxzoom: dem.maxzoom, tiles: [tileUrl(dem)],
      ...(dem.bounds?.length === 4 ? { bounds: dem.bounds as [number, number, number, number] } : {}),
      attribution: dem.attribution || 'Kõrgused: Maa- ja Ruumiamet',
    });
  }
  if (bld) {
    map.removeLayer('buildings3d');
    map.removeSource('ofm');
    map.addSource('ofm', { type: 'vector', tiles: [tileUrl(bld)], minzoom: bld.minzoom, maxzoom: bld.maxzoom, attribution: bld.attribution || '3D hooned: Maa- ja Ruumiamet' });
    addBuildings(map, bld.layer || 'building');
  }
  apply3d(map, s, false);
}

/** 3D hooned: kõrgus atribuudist render_height (kõrguseta hoone 6 m), ainult 3D-vaates. */
function addBuildings(map: MLMap, sourceLayer: string) {
  map.addLayer({
    id: 'buildings3d', type: 'fill-extrusion', source: 'ofm', 'source-layer': sourceLayer, minzoom: 14,
    layout: { visibility: 'none' },
    paint: {
      'fill-extrusion-color': '#d9d2c5',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  }, 'night');
}

/** Kaardinupp "3D" (paremal üleval suumi nuppude all). */
export class View3dControl {
  private btn = document.createElement('button');
  private box = document.createElement('div');
  constructor(private isOn: () => boolean, private toggle: () => void, private title: string) {}
  onAdd() {
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    this.btn.type = 'button';
    this.btn.textContent = '3D';
    this.btn.title = this.title;
    this.btn.setAttribute('aria-label', this.title);
    this.btn.style.fontWeight = '700';
    this.btn.onclick = () => { this.toggle(); this.sync(); };
    this.box.append(this.btn);
    this.sync();
    return this.box;
  }
  onRemove() { this.box.remove(); }
  sync() { this.btn.setAttribute('aria-pressed', String(this.isOn())); this.btn.style.color = this.isOn() ? '#c8102e' : ''; }
}

const empty = { type: 'FeatureCollection' as const, features: [] as Feature[] };
const FONT = ['Noto Sans Bold'];

function addOverlayLayers(map: MLMap) {
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: empty });

  // öö: tumendab aluskaarti, aga mitte tingmärke
  map.addLayer({ id: 'night', type: 'background', paint: { 'background-color': '#040a1c', 'background-opacity': 0 } });
  addBuildings(map, 'building');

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

  // järelarutelu: üksuste tegelikud teekonnad (planeeritud marsruudid on katkendjoonega)
  map.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.55 } });

  // marsruudid
  map.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'route-pt', type: 'circle', source: 'routes', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });

  // mängu kihid: suits, nähtavus- ja tuleulatus, tulistamine
  map.addLayer({ id: 'smoke', type: 'fill', source: 'smoke', paint: { 'fill-color': '#e9ecef', 'fill-opacity': 0.75 } });
  map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'shots', type: 'line', source: 'shots', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [1, 2] } });

  // "Mida siit näeb": vaatleja koht ja silmapiirivaate suund
  map.addLayer({ id: 'look-line', type: 'line', source: 'look', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'look-pt', type: 'circle', source: 'look', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': '#12191d', 'circle-stroke-width': 2 } });

  // kaudtuli: plahvatus on täis ring, lendav mürsk tühi
  map.addLayer({
    id: 'blasts', type: 'circle', source: 'blasts',
    paint: {
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 4, 18, 60], 'circle-color': '#ff9d2e',
      'circle-opacity': ['case', ['==', ['get', 'eta'], 0], 0.65, 0], 'circle-stroke-color': '#ff9d2e', 'circle-stroke-width': 2,
    },
  });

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
    paint: { 'icon-opacity': ['coalesce', ['get', 'op'], 1] },
  });
  map.addLayer({
    id: 'sym-hp', type: 'symbol', source: 'symbols', filter: ['has', 'hp'],
    layout: { 'text-field': ['get', 'hp'], 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': ['get', 'hpo'], 'text-allow-overlap': true },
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

/** Valgus 0–1 mängus; planeerimisel 1. */
let shownLight = 1;
export function setLight(map: MLMap, light: number) {
  const l = Math.round(light * 20) / 20;
  if (l === shownLight || !map.getLayer('night')) return;
  shownLight = l;
  map.setPaintProperty('night', 'background-opacity', (1 - l) * 0.55);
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

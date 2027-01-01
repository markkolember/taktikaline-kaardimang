import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature } from 'geojson';
import { RING } from './actionmarks';
import { COLORS } from './geometry';
import { pointImage } from './pointmarks';
import type { Side } from '@tkm/engine';
import type { Settings } from './settings';
import type { SymbolImage } from './symbols';
import { BASEMAPS, OVERLAYS } from './maplayers';
import { registerLest } from './lest';
import { addHeads } from './soldierview';

/** Kõik andmeallikad, mida rakendus kaardile joonistab. */
export const SOURCES = ['area', 'graphics', 'trails', 'routes', 'symbols', 'handles', 'draft', 'smoke', 'shots', 'rings', 'blasts', 'sounds', 'actions', 'look', 'watch', 'analysis', 'foestart'] as const;
export type SourceId = (typeof SOURCES)[number];

/** Nihe kahest arvulisest omadusest. Massiivi omaduseks panna ei saa: MapLibre muudab selle paani uuesti lugedes
 *  tekstiks ja märk hüppaks oma kohalt ära. */
const offsetOf = (x: string, y: string): any => {
  const at = (px: number) => ['interpolate', ['linear'], ['coalesce', ['get', y], 0], -4096, ['literal', [px, -4096]], 4096, ['literal', [px, 4096]]];
  return ['interpolate', ['linear'], ['coalesce', ['get', x], 0], -4096, at(-4096), 4096, at(4096)];
};

// --- Algvaade: koht, kus kasutaja viimati oli, esimesel korral kogu Eesti ---

const VIEW_KEY = 'tkm-view';
const ESTONIA: [number, number, number, number] = [21.7, 57.45, 28.3, 59.75];
function startView(): Partial<maplibregl.MapOptions> {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
    if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 85) return { center: [v[0], v[1]], zoom: v[2] };
  } catch { /* localStorage puudub või on vigane */ }
  return { bounds: ESTONIA, fitBoundsOptions: { padding: 20 } };
}
function keepView(map: MLMap) {
  const c = map.getCenter();
  try { localStorage.setItem(VIEW_KEY, JSON.stringify([+c.lng.toFixed(5), +c.lat.toFixed(5), +map.getZoom().toFixed(2)])); } catch { /* */ }
}

export function createMap(container: HTMLElement, s: Settings): MLMap {
  registerLest();
  const map = new maplibregl.Map({
    container,
    ...startView(),
    maxZoom: 20,
    hash: false,
    attributionControl: { compact: true },
    canvasContextAttributes: { preserveDrawingBuffer: true },
    doubleClickZoom: false,
    // tingmärgid ei hajutata sisse ega välja: mängus muutuvad need mitu korda sekundis ja hajutamine jääks lõputult käima
    fadeDuration: 0,
    style: {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      // ainult nähtava kihi ruudud laaditakse (peidetud kihid ei tee päringuid)
      sources: Object.fromEntries([...BASEMAPS, ...OVERLAYS].map((l) => [l.id, l.source])),
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e2' } },
        ...BASEMAPS.map((l) => ({ id: l.id, type: 'raster' as const, source: l.id, layout: { visibility: 'none' as const } })),
        ...OVERLAYS.map((l) => ({ id: l.id, type: 'raster' as const, source: l.id, layout: { visibility: 'none' as const }, paint: { 'raster-opacity': l.opacity ?? 1, ...(l.paint ?? {}) } })),
      ],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  map.on('moveend', () => keepView(map));
  map.on('load', () => {
    addOverlayLayers(map);
    applyBasemap(map, s);
  });
  return map;
}

/** Väike vaadatav kaart eelvaate jaoks: aluskaart seadetest, mänguala piir ja üksused poole värvi täppidena. */
export interface MiniData { bbox: [number, number, number, number]; /** Ala nurgad, kui see ei ole ristkülik. */ ring?: [number, number][]; units: [Side, number, number][] }
export function miniMap(container: HTMLElement, s: Settings) {
  const on = BASEMAPS.filter((l) => s.bases.includes(l.id)), bases = on.length ? on : [BASEMAPS[0]];
  const map = new maplibregl.Map({
    container, interactive: false, fadeDuration: 0, attributionControl: { compact: true }, bounds: ESTONIA,
    style: { version: 8, sources: Object.fromEntries(bases.map((l) => [l.id, l.source])), layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e2' } }, ...bases.map((l) => ({ id: l.id, type: 'raster' as const, source: l.id, paint: { 'raster-opacity': s.opacity[l.id] ?? 1 } }))] },
  });
  let data: MiniData | null = null;
  const draw = () => {
    if (!data || !map.getSource('pv')) return;
    const [w, a, e, n] = data.bbox;
    const features: Feature[] = [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: data.ring ? [...data.ring, data.ring[0]] : [[w, a], [e, a], [e, n], [w, n], [w, a]] } },
      ...data.units.map(([side, lng, lat]): Feature => ({ type: 'Feature', properties: { side }, geometry: { type: 'Point', coordinates: [lng, lat] } }))];
    (map.getSource('pv') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    container.dataset.units = String(data.units.length);
  };
  // mitte „load“: see ootaks aluskaardi ruute ja üksused ilmuksid aeglase kaardiserveri korral hilja
  map.once('style.load', () => {
    map.addSource('pv', { type: 'geojson', data: empty });
    map.addLayer({ id: 'pv-area', type: 'line', source: 'pv', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#f2b631', 'line-width': 2, 'line-dasharray': [4, 3] } });
    map.addLayer({ id: 'pv-units', type: 'circle', source: 'pv', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': ['match', ['get', 'side'], 'r', '#d63a32', '#2b7fe0'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
    draw();
  });
  return {
    show(d: MiniData) { data = d; map.resize(); map.fitBounds([[d.bbox[0], d.bbox[1]], [d.bbox[2], d.bbox[3]]], { padding: 14, duration: 0 }); draw(); },
    remove() { map.remove(); },
  };
}

export function applyBasemap(map: MLMap, s: Settings) {
  if (!map.getLayer(BASEMAPS[0].id)) return;
  const on = BASEMAPS.filter((l) => s.bases.includes(l.id)), bases = on.length ? on : [BASEMAPS[0]];
  for (const l of BASEMAPS) {
    // kõige alumise all võib olla varukaart seal, kus see ise puudub
    const own = bases.includes(l), under = !own && bases[0].under === l.id && (s.opacity[bases[0].id] ?? 1) === 1;
    map.setLayoutProperty(l.id, 'visibility', own || under ? 'visible' : 'none');
    map.setPaintProperty(l.id, 'raster-opacity', own ? s.opacity[l.id] ?? 1 : 1);
  }
  for (const l of OVERLAYS) {
    map.setLayoutProperty(l.id, 'visibility', s.overlays.includes(l.id) ? 'visible' : 'none');
    map.setPaintProperty(l.id, 'raster-opacity', s.opacity?.[l.id] ?? l.opacity ?? 1);
  }
}

const empty = { type: 'FeatureCollection' as const, features: [] as Feature[] };
const FONT = ['Noto Sans Bold'];

function addOverlayLayers(map: MLMap) {
  addHeads(map);
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: empty });

  // öö: tumendab aluskaarti, aga mitte tingmärke
  map.addLayer({ id: 'night', type: 'background', paint: { 'background-color': '#040a1c', 'background-opacity': 0 } });

  // mänguala piir
  map.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': '#f2b631', 'line-width': 2, 'line-dasharray': [4, 3] } });

  // olukorra analüüs (analysis.ts): poolläbipaistev, et päris joonised jääksid selle peale loetavaks
  map.addLayer({ id: 'an-fill', type: 'fill', source: 'analysis', filter: ['==', ['get', 'role'], 'fill'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.12 } });
  for (const dash of [0, 1]) map.addLayer({ id: `an-line${dash}`, type: 'line', source: 'analysis', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'dash'], dash]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': 0.75, ...(dash ? { 'line-dasharray': [3, 2] } : {}) } });
  map.addLayer({
    id: 'an-label', type: 'symbol', source: 'analysis', filter: ['==', ['get', 'role'], 'label'],
    layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-allow-overlap': true },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });

  // taktikalised joonised
  map.addLayer({ id: 'g-fill', type: 'fill', source: 'graphics', filter: ['==', ['get', 'role'], 'fill'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'g-sel', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'sel'], 1]], paint: { 'line-color': '#f2b631', 'line-width': ['+', ['get', 'width'], 6], 'line-opacity': 0.7 } });
  map.addLayer({ id: 'g-line', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'dash'], 0]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } });
  map.addLayer({ id: 'g-dash', type: 'line', source: 'graphics', filter: ['all', ['==', ['get', 'role'], 'line'], ['==', ['get', 'dash'], 1]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [3, 2] } });
  map.on('styleimagemissing', (e) => { const img = pointImage(e.id); if (img && !map.hasImage(e.id)) map.addImage(e.id, img, { pixelRatio: 2 }); });
  map.addLayer({ id: 'g-icon', type: 'symbol', source: 'graphics', filter: ['==', ['get', 'role'], 'icon'], layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  // vastutaja nimi piki piiri: vahemaa on ekraanil püsiv ja kattuvad kirjad jäetakse ära
  map.addLayer({
    id: 'g-along', type: 'symbol', source: 'graphics', filter: ['==', ['get', 'role'], 'along'],
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 150, 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-keep-upright': false, 'text-max-angle': 30,
      'text-offset': ['case', ['>', ['get', 'off'], 0], ['literal', [0, 0.9]], ['literal', [0, -0.9]]] },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'g-end', type: 'symbol', source: 'graphics', filter: ['==', ['get', 'role'], 'endlabel'],
    layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-rotate': ['get', 'rot'], 'text-anchor': ['get', 'anchor'], 'text-rotation-alignment': 'map', 'text-allow-overlap': true, 'text-max-width': 40,
      'text-offset': ['case', ['==', ['get', 'anchor'], 'left'], ['literal', [0.4, 0]], ['literal', [-0.4, 0]]] },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'g-label', type: 'symbol', source: 'graphics', filter: ['==', ['get', 'role'], 'label'],
    layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-allow-overlap': true },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });

  // järelarutelu: üksuste tegelikud teekonnad (planeeritud marsruudid on katkendjoonega)
  map.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.55 } });

  // marsruudid
  map.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['has', 'solid']]], paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 } });
  // liikumissuund: täisjoon valge äärega (loetav ka ortofotol) ja nooleots
  map.addLayer({ id: 'route-case', type: 'line', source: 'routes', filter: ['has', 'solid'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['+', ['get', 'solid'], 2.5], 'line-opacity': 0.75 } });
  map.addLayer({ id: 'route-solid', type: 'line', source: 'routes', filter: ['has', 'solid'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'solid'] } });
  map.addLayer({ id: 'route-pt', type: 'circle', source: 'routes', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'head']]], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });

  // vaatlussuund: sinine punktiir
  map.addLayer({ id: 'watch-line', type: 'line', source: 'watch', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': COLORS.b, 'line-width': 2.5, 'line-dasharray': [1.6, 1.2] } });
  for (const src of ['routes', 'watch'] as const) map.addLayer({
    id: `${src}-head`, type: 'symbol', source: src, filter: ['has', 'head'],
    layout: { 'icon-image': ['get', 'head'], 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': src === 'watch' ? 0.6 : 1 },
  });

  // mängu kihid: suits, nähtavus- ja tuleulatus, tulistamine
  map.addLayer({ id: 'smoke', type: 'fill', source: 'smoke', paint: { 'fill-color': '#e9ecef', 'fill-opacity': 0.75 } });
  map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'shots', type: 'line', source: 'shots', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [1, 2] } });

  // "Mida siit näeb": vaatleja koht ja silmapiirivaate suund
  map.addLayer({ id: 'look-line', type: 'line', source: 'look', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'look-pt', type: 'circle', source: 'look', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': '#12191d', 'circle-stroke-width': 2 } });

  // kuuldud, aga nägemata vastane: ainult ligikaudne koht
  map.addLayer({ id: 'sounds', type: 'circle', source: 'sounds', paint: { 'circle-radius': 16, 'circle-color': '#ff9d2e', 'circle-opacity': 0.15, 'circle-stroke-color': '#ff9d2e', 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.8 } });
  map.addLayer({ id: 'sounds-t', type: 'symbol', source: 'sounds', layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-offset': [0, -4], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });

  // kaudtuli: plahvatus on täis ring, lendav mürsk tühi
  map.addLayer({
    id: 'blasts', type: 'circle', source: 'blasts',
    paint: {
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 4, 18, 60], 'circle-color': '#ff9d2e',
      'circle-opacity': ['case', ['==', ['get', 'eta'], 0], 0.65, 0], 'circle-stroke-color': '#ff9d2e', 'circle-stroke-width': 2,
    },
  });

  // punased ringid ja märge seal, kus midagi toimub (actionmarks.ts). Tingmärkide all, et ükski üksus kaetud ei oleks
  const seen: any = ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'heard'], 0]], // lähedalt katab ring terve jao rivi (umbes 20 m), et märge ei jääks meeste alla
    ringR: any = ['interpolate', ['linear'], ['zoom'], ...RING.flat()];
  map.addLayer({ id: 'act-halo', type: 'circle', source: 'actions', filter: seen, paint: { 'circle-radius': ringR, 'circle-color': '#e0201b', 'circle-opacity': 0.1, 'circle-stroke-color': '#fff', 'circle-stroke-width': 5, 'circle-stroke-opacity': 0.8 } });
  map.addLayer({ id: 'act-ring', type: 'circle', source: 'actions', filter: seen, paint: { 'circle-radius': ringR, 'circle-opacity': 0, 'circle-stroke-color': '#e0201b', 'circle-stroke-width': 3 } });
  map.addLayer({ id: 'act-heard', type: 'line', source: 'actions', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#e0201b', 'line-width': 2.5, 'line-dasharray': [3, 2] } });
  map.addLayer({
    id: 'act-text', type: 'symbol', source: 'actions', filter: ['has', 'text'],
    layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': 13, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-justify': 'auto', 'text-max-width': 12, 'text-radial-offset': ['get', 'off'],
      // märge on alati ringi juures: parem kattuda teise kirjaga kui puududa
      'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': '#c01712', 'text-halo-color': '#fff', 'text-halo-width': 2 },
  });

  // tingmärgid
  map.addLayer({
    id: 'sym-sel', type: 'circle', source: 'symbols', filter: ['==', ['get', 'sel'], 1],
    paint: { 'circle-radius': ['get', 'r'], 'circle-color': 'rgba(242,182,49,0.25)', 'circle-stroke-color': '#f2b631', 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: 'sym', type: 'symbol', source: 'symbols', filter: ['has', 'icon'],
    layout: {
      'icon-image': ['get', 'icon'], 'icon-offset': offsetOf('ox', 'oy'), 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'z'],
    },
    paint: { 'icon-opacity': ['coalesce', ['get', 'op'], 1] },
  });
  // seis märgi all: kattuvatest jääb nähtavale üks, valitud üksuse oma on alati näha (ülemine kiht saab koha enne)
  for (const sel of [0, 1]) map.addLayer({
    id: sel ? 'sym-hp-sel' : 'sym-hp', type: 'symbol', source: 'symbols', filter: ['all', ['has', 'hp'], ['==', ['coalesce', ['get', 'keep'], 0], sel]],
    layout: { 'text-field': ['get', 'hp'], 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': offsetOf('hx', 'hy'), 'text-padding': 1, 'text-allow-overlap': !!sel },
    paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
  });

  // vastase alguspunktid ja rünnakusuund (foestart.ts): kõige peal ja kollase äärega, et need muust eristuksid
  const fs = (role: string): any => ['==', ['get', 'role'], role];
  map.addLayer({ id: 'fs-fill', type: 'fill', source: 'foestart', filter: fs('fill'), paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'fs-case', type: 'line', source: 'foestart', filter: fs('line'), paint: { 'line-color': '#f2b631', 'line-width': ['+', ['get', 'width'], 6], 'line-opacity': 0.7 } });
  for (const dash of [0, 1]) map.addLayer({ id: `fs-line${dash}`, type: 'line', source: 'foestart', filter: ['all', fs('line'), ['==', ['get', 'dash'], dash]], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], ...(dash ? { 'line-dasharray': [3, 2] } : {}) } });
  map.addLayer({ id: 'fs-ring', type: 'circle', source: 'foestart', filter: fs('start'), paint: { 'circle-radius': 13, 'circle-color': '#fff', 'circle-opacity': 0.75, 'circle-stroke-color': '#f2b631', 'circle-stroke-width': 4 } });
  map.addLayer({ id: 'fs-dot', type: 'circle', source: 'foestart', filter: fs('start'), paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'] } });
  map.addLayer({ id: 'fs-label', type: 'symbol', source: 'foestart', filter: fs('label'), layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': ['get', 'size'], 'text-allow-overlap': true }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });

  // joonistamine ja tippude käepidemed
  map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', paint: { 'line-color': ['coalesce', ['get', 'color'], '#f2b631'], 'line-width': 2, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'draft-pt', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': ['coalesce', ['get', 'color'], '#f2b631'] } });
  map.addLayer({ id: 'handles', type: 'circle', source: 'handles', paint: { 'circle-radius': ['case', ['has', 'mi'], 5, 6], 'circle-color': ['case', ['has', 'mi'], '#f2b631', '#fff'], 'circle-stroke-color': ['case', ['has', 'mi'], '#fff', '#f2b631'], 'circle-stroke-width': ['case', ['has', 'mi'], 1.5, 2.5] } });
}

/** Mis igas allikas praegu on. Mängus tuleb uus seis mitu korda sekundis, aga enamik kihte ei muutu: siis kaarti uuesti ei joonistata. */
const shownData = new Map<SourceId, string>();
export function setData(map: MLMap, id: SourceId, features: Feature[]) {
  const src = map.getSource(id) as GeoJSONSource | undefined;
  if (!src) return;
  const key = JSON.stringify(features);
  if (shownData.get(id) === key) return;
  shownData.set(id, key);
  src.setData({ type: 'FeatureCollection', features });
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

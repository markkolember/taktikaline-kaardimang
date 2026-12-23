/**
 * KIHT: FRONTEND. 3D-kaart: maapind kõrguste järgi, varjutus ja vaate kalle. Kõrgused tulevad oma serveri kõrgusmudelist
 * (kaust MAPS_DIR, server maps.ts), kui see on olemas, muidu avalikest kõrgusruutudest. Samad kõrgused loeb ka mäng (elevation.ts).
 */
import type { Map as MLMap } from 'maplibre-gl';
import { api } from './account';
import { BASEMAPS, OVERLAYS } from './maplayers';
import type { Settings } from './settings';

export interface OwnMap { id: string; name: string; kind: 'map' | 'elevation'; encoding?: 'terrarium' | 'mapbox'; minzoom: number; maxzoom: number; bounds?: [number, number, number, number]; attribution: string }
let own: OwnMap[] = [];
export const ownElevation = () => own.find((m) => m.kind === 'elevation');
export const ownTiles = (m: OwnMap) => `${location.origin}/api/maps/${encodeURIComponent(m.id)}/{z}/{x}/{y}`;

/** Lisab enda kaardid kaardikihtide hulka (pärast sisselogimist). Nende alla avalikku kaarti ei laadita, et alast väljapoole päringuid ei läheks. Tagastab true, kui midagi lisandus. */
export async function loadOwnMaps(map: MLMap): Promise<boolean> {
  try { own = (await api<{ maps: OwnMap[] }>('/api/maps')).maps; } catch { return false; }
  let added = false;
  for (const m of own) {
    const id = `oma_${m.id}`;
    if (m.kind !== 'map' || BASEMAPS.some((b) => b.id === id)) continue;
    const source = { type: 'raster' as const, tiles: [ownTiles(m)], tileSize: 256, minzoom: m.minzoom, maxzoom: m.maxzoom, attribution: m.attribution, ...(m.bounds ? { bounds: m.bounds } : {}) };
    BASEMAPS.push({ id, et: m.name, en: m.name, source });
    map.addSource(id, source);
    map.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' } }, OVERLAYS[0].id);
    added = true;
  }
  return added;
}

let shown = '';
/** Lülitab 3D sisse või välja. `tilt` = kas vaadet kallutada (nupuvajutusel, mitte lehe avamisel uuesti). */
export function applyRelief(map: MLMap, s: Settings, tilt: boolean) {
  const e = ownElevation(), key = s.relief ? `${e?.id ?? 'avalik'}/${s.exag}` : '';
  if (key !== shown) {
    shown = key;
    if (!key) {
      map.setTerrain(null);
      if (map.getLayer('relief')) map.removeLayer('relief');
    } else {
      const src = `dem_${e?.id ?? 'avalik'}`;
      if (!map.getSource(src)) for (const id of [src, `${src}_v`]) map.addSource(id, {
        type: 'raster-dem', tileSize: 256, encoding: e?.encoding ?? 'terrarium', tiles: [e ? ownTiles(e) : 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        minzoom: e?.minzoom ?? 0, maxzoom: e?.maxzoom ?? 13, ...(e?.bounds ? { bounds: e.bounds } : {}), attribution: e?.attribution ?? 'EU-DEM (Copernicus, EL)',
      });
      if (!map.getLayer('relief')) map.addLayer({ id: 'relief', type: 'hillshade', source: `${src}_v`, paint: { 'hillshade-exaggeration': 0.35 } }, 'night');
      map.setTerrain({ source: src, exaggeration: s.exag });
    }
  }
  if (tilt) map.easeTo({ pitch: s.relief ? 60 : 0, bearing: s.relief ? map.getBearing() || -15 : 0, duration: 900 });
}

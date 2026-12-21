import type { RasterSourceSpecification } from 'maplibre-gl';

/**
 * Kaardikihid. Uue kihi lisamiseks lisa rida BASEMAPS (aluskaart, korraga üks) või
 * OVERLAYS (pealiskiht, võib olla mitu korraga) massiivi.
 *
 * Maa- ja Ruumiameti kihid: TMS teenus tiles.maaamet.ee ja WMS teenused kaart.maaamet.ee/wms/...
 * (kihtide nimed vt GetCapabilities). WMS kihte küsitakse EPSG:3857 ruutudena.
 */
export interface MapLayerDef {
  id: string;
  et: string;
  en: string;
  source: RasterSourceSpecification;
  /** Pealiskihi läbipaistmatus 0–1. */
  opacity?: number;
}

const ATTR_MA = '© <a href="https://maaruum.ee" target="_blank" rel="noopener">Maa- ja Ruumiamet</a>';
const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const tms = (layer: string): RasterSourceSpecification => ({
  type: 'raster', scheme: 'tms', tileSize: 256, maxzoom: 18, attribution: ATTR_MA,
  tiles: [`https://tiles.maaamet.ee/tm/tms/1.0.0/${layer}@GMC/{z}/{x}/{y}.png&ASUTUS=MAAAMET&KESKKOND=LIVE&IS=TKM`],
});

const wms = (service: string, layers: string, transparent = false, maxzoom = 19): RasterSourceSpecification => ({
  type: 'raster', tileSize: 256, maxzoom, attribution: ATTR_MA,
  tiles: [`https://kaart.maaamet.ee/wms/${service}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${layers}&STYLES=`
    + `&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=${transparent ? 'TRUE' : 'FALSE'}`],
});

export const BASEMAPS: MapLayerDef[] = [
  { id: 'topo', et: 'Põhikaart 1:10 000 (topo)', en: 'Basic map 1:10 000 (topo)', source: wms('alus', 'pohi_vr2') },
  { id: 'topo50', et: 'Topokaart 1:50 000', en: 'Topographic 1:50 000', source: wms('alus', 'ETAK50') },
  { id: 'foto', et: 'Ortofoto', en: 'Orthophoto', source: tms('foto') },
  { id: 'kaart', et: 'Eesti kaart', en: 'Estonia map', source: tms('kaart') },
  { id: 'osm', et: 'OpenStreetMap', en: 'OpenStreetMap', source: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: ATTR_OSM } },
];

export const OVERLAYS: MapLayerDef[] = [
  { id: 'hybriid', et: 'Teed ja nimed', en: 'Roads and names', source: tms('hybriid') },
  { id: 'reljeef', et: 'Reljeefivarjutus', en: 'Hillshade', source: wms('fotokaart', 'reljeef', true), opacity: 0.45 },
  { id: 'korgus', et: 'Kõrgusjooned', en: 'Contour lines', source: wms('fotokaart', 'kontuurid', true) },
];

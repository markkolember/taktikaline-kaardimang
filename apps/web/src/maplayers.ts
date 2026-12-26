import type { RasterSourceSpecification } from 'maplibre-gl';

/**
 * Kaardikihid. Uue kihi lisamiseks lisa rida BASEMAPS (aluskaart; mitu korraga on järjekorras üksteise peal) või
 * OVERLAYS (pealiskiht, võib olla mitu korraga) massiivi.
 *
  * Maa- ja Ruumiameti kihid: TMS teenus tiles.maaamet.ee (@GMC = EPSG:3857, @LEST = EPSG:3301).
 * Põhikaart, reljeef ja kõrgusjooned on ainult L-EST97 (EPSG:3301) plaatidena, need projitseerib ümber lest.ts.
 */
export interface MapLayerDef {
  id: string;
  et: string;
  en: string;
  source: RasterSourceSpecification;
  /** Pealiskihi läbipaistmatus 0–1. */
  opacity?: number;
  /** Lisaseaded MapLibre rasterkihile (nt heledamad jooned, et need paistaksid ka tumedal metsal). */
  paint?: Record<string, number>;
  /** Aluskaart, mida näidatakse selle all (nt seal, kus see kiht puudub). */
  under?: string;
}

const ATTR_MA = '© <a href="https://maaruum.ee" target="_blank" rel="noopener">Maa- ja Ruumiamet</a>';
const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const tms = (layer: string): RasterSourceSpecification => ({
  type: 'raster', scheme: 'tms', tileSize: 256, maxzoom: 18, attribution: ATTR_MA,
  tiles: [`https://tiles.maaamet.ee/tm/tms/1.0.0/${layer}@GMC/{z}/{x}/{y}.png&ASUTUS=MAAAMET&KESKKOND=LIVE&IS=TKM`],
});

/** L-EST97 kiht, projitseeritakse brauseris ümber (lest.ts). min/max on L-EST tasemed. */
const lest = (layer: string, min: number, max: number): RasterSourceSpecification => ({
  type: 'raster', tileSize: 256, minzoom: min + 3, maxzoom: 19, attribution: ATTR_MA,
  tiles: [`lest://${layer}/{z}/{x}/{y}?min=${min}&max=${max}`],
});

export const BASEMAPS: MapLayerDef[] = [
  { id: 'foto', et: 'Ortofoto', en: 'Orthophoto', source: tms('foto') },
  { id: 'kaart', et: 'Eesti kaart', en: 'Estonia map', source: tms('kaart') },
  { id: 'hallkaart', et: 'Hall kaart', en: 'Grey map', source: tms('hallkaart') },
  // põhikaart on olemas ainult L-EST97 ruudustikus (tasemed 6–14, alates umbes suumist 10); väiksemal suumil on all Eesti kaart
  { id: 'topo', et: 'Topograafiline (põhikaart reljeefiga)', en: 'Topographic (basic map with relief)', source: lest('epk_vv', 6, 14), under: 'kaart' },
  { id: 'topo_v', et: 'Põhikaart', en: 'Basic map', source: lest('epk_v', 6, 14), under: 'kaart' },
  { id: 'topo_mv', et: 'Põhikaart mustvalge', en: 'Basic map, black and white', source: lest('epk_mv', 6, 14), under: 'hallkaart' },
  // varuvariant, kui Maa-ameti teenus ei vasta (satelliidi- ja aerofotod, Eestis harvem uuendatud)
  { id: 'esri', et: 'Satelliidipilt (Esri, varuvariant)', en: 'Satellite (Esri, fallback)', source: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' } },
  { id: 'osm', et: 'OpenStreetMap', en: 'OpenStreetMap', source: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: ATTR_OSM } },
];

/** L-EST97 WMS kiht (teenus kaart.maaamet.ee/wms/<service>), projitseeritakse brauseris ümber (lest.ts). */
const lestWms = (service: string, layers: string, minzoom: number): RasterSourceSpecification => ({
  type: 'raster', tileSize: 256, minzoom, maxzoom: 19, attribution: ATTR_MA,
  tiles: [`lestwms://${service}/${layers}/{z}/{x}/{y}`],
});

/** Pealiskihid alt üles: allpool olevad kihid joonistatakse enne. */
export const OVERLAYS: MapLayerDef[] = [
  { id: 'vreljeef', et: 'Kõrgustekaart (värviline reljeef)', en: 'Elevation (coloured relief)', source: lest('vreljeef', 6, 14), opacity: 0.55 },
  { id: 'reljeef', et: 'Reljeefivarjutus', en: 'Hillshade', source: lest('reljeef', 6, 14), opacity: 0.45 },
  { id: 'mullad', et: 'Mullakaart (pinnas, koodid ja piirid)', en: 'Soil map (codes and borders)', source: lestWms('alus', 'mullaraster', 15), opacity: 0.8 },
  { id: 'ndsm', et: 'Objektide kõrgused (puud, hooned)', en: 'Object heights (trees, buildings)', source: lestWms('fotokaart', 'nDSM', 12), opacity: 0.7 },
  { id: 'korgus', et: 'Kõrgusjooned ja -punktid', en: 'Contour lines and spot heights', source: lest('topo', 10, 13), paint: { 'raster-brightness-min': 0.75, 'raster-saturation': 0.5, 'raster-contrast': 0.3 } },
  { id: 'hybriid', et: 'Teed ja nimed (Eesti teedekaart)', en: 'Roads and names', source: tms('hybriid') },
];

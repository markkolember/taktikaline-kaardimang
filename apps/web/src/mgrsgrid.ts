/**
 * KIHT: FRONTEND. MGRS (UTM) koordinaatvõrk kaardil. Joonte vahe sõltub suumist: 100 km, 10 km, 1 km või 100 m.
 * Jooned arvutatakse brauseris nähtava ala jaoks (UTM tsoonid 34 ja 35 Eestis, piir 24° idapikkusel).
 * Sildid: joone number 100 km ruudu sees (nt 1 km võrgul "47") ja 100 km ruudu tähis (nt "35V LF").
 */
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import * as mgrs from 'mgrs';

// --- UTM (WGS84), Snyderi read ---
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2), K0 = 0.9996, D = Math.PI / 180;
const lon0 = (zone: number) => (zone - 1) * 6 - 180 + 3;

export function toUtm(lon: number, lat: number, zone: number): [number, number] {
  const phi = lat * D, n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2), t = Math.tan(phi) ** 2, c = EP2 * Math.cos(phi) ** 2;
  const a = Math.cos(phi) * (lon - lon0(zone)) * D;
  const m = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * phi - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * phi) - (35 * E2 ** 3 / 3072) * Math.sin(6 * phi));
  const x = K0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5 / 120) + 500000;
  const y = K0 * (m + n * Math.tan(phi) * (a * a / 2 + (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6 / 720));
  return [x, y];
}

export function fromUtm(x: number, y: number, zone: number): [number, number] {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2)), m = y / K0;
  const mu = m / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const n1 = A / Math.sqrt(1 - E2 * Math.sin(p1) ** 2), t1 = Math.tan(p1) ** 2, c1 = EP2 * Math.cos(p1) ** 2;
  const r1 = A * (1 - E2) / (1 - E2 * Math.sin(p1) ** 2) ** 1.5, d = (x - 500000) / (n1 * K0);
  const lat = p1 - (n1 * Math.tan(p1) / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720);
  const lon = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120) / Math.cos(p1);
  return [lon0(zone) + lon / D, lat / D];
}

/** Joonte vahe meetrites suumi järgi. */
export const gridStep = (zoom: number) => (zoom >= 15 ? 100 : zoom >= 12 ? 1000 : zoom >= 9.5 ? 10000 : 100000);

type Feat = { type: 'Feature'; geometry: { type: 'LineString'; coordinates: number[][] } | { type: 'Point'; coordinates: number[] }; properties: Record<string, unknown> };
const MAX_LINES = 400;

/** Võrgu jooned ja sildid antud vaatele. bounds = [lääs, lõuna, ida, põhi]. */
export function gridFeatures(bounds: [number, number, number, number], zoom: number): Feat[] {
  const [w, s, e, n] = bounds, step = gridStep(zoom), out: Feat[] = [];
  if (n > 84 || s < -80) return out;
  const digits = step === 100 ? 3 : step === 1000 ? 2 : 1;
  const lab = (v: number) => (step >= 100000 ? '' : String(Math.floor((((v % 100000) + 100000) % 100000) / step)).padStart(digits, '0'));
  for (let zone = Math.floor((w + 180) / 6) + 1; zone <= Math.floor((e + 180) / 6) + 1; zone++) {
    const zw = Math.max(w, lon0(zone) - 3), ze = Math.min(e, lon0(zone) + 3);
    if (ze <= zw) continue;
    // tsooni nähtava osa ulatus UTM-is (servad tihedalt, sest jooned on kõverad)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i <= 8; i++) for (const [lo, la] of [[zw + (ze - zw) * i / 8, s], [zw + (ze - zw) * i / 8, n], [zw, s + (n - s) * i / 8], [ze, s + (n - s) * i / 8]]) {
      const [x, y] = toUtm(lo, la, zone); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const xs = Math.ceil(x0 / step) * step, ys = Math.ceil(y0 / step) * step;
    if ((x1 - xs) / step + (y1 - ys) / step > MAX_LINES) continue;
    const seg = 24, inZone = (lo: number) => lo >= lon0(zone) - 3 - 1e-9 && lo <= lon0(zone) + 3 + 1e-9;
    /** Joon punktide kaupa; tsoonist välja jäävad osad lõigatakse ära. */
    const line = (pts: [number, number][], props: Record<string, unknown>) => {
      let cur: number[][] = [];
      const flush = () => { if (cur.length > 1) out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: cur }, properties: props }); cur = []; };
      for (const p of pts) { if (inZone(p[0])) cur.push(p); else flush(); }
      flush();
    };
    const major = (v: number) => v % (step * 10) === 0;
    for (let x = xs; x <= x1; x += step) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= seg; i++) pts.push(fromUtm(x, y0 + (y1 - y0) * i / seg, zone));
      line(pts, { major: major(x) });
      // ida-koordinaadi silt vaate ülemise serva lähedal (all on menüüd ees): koht, kus joon lõikub selle laiuskraadiga
      const la = n - (n - s) * 0.1, xa = toUtm(zw, la, zone)[0], xb = toUtm(ze, la, zone)[0];
      if (lab(x) && x > xa && x < xb) out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [zw + (ze - zw) * (x - xa) / (xb - xa), la] }, properties: { text: lab(x) } });
    }
    for (let y = ys; y <= y1; y += step) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= seg; i++) pts.push(fromUtm(x0 + (x1 - x0) * i / seg, y, zone));
      line(pts, { major: major(y) });
      // põhja-koordinaadi silt tsooni nähtava osa vasaku serva lähedal
      const lo = zw + (ze - zw) * 0.04, ya = toUtm(lo, s, zone)[1], yb = toUtm(lo, n, zone)[1];
      if (lab(y) && y > ya && y < yb) out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lo, s + (n - s) * (y - ya) / (yb - ya)] }, properties: { text: lab(y) } });
    }
    // 100 km ruudu tähis ruudu nähtava osa keskele
    if (step >= 1000) {
      for (let x = Math.floor(x0 / 1e5) * 1e5; x < x1; x += 1e5) for (let y = Math.floor(y0 / 1e5) * 1e5; y < y1; y += 1e5) {
        const cx = (Math.max(x, x0) + Math.min(x + 1e5, x1)) / 2, cy = (Math.max(y, y0) + Math.min(y + 1e5, y1)) / 2, c = fromUtm(cx, cy, zone);
        if (!inZone(c[0])) continue;
        let id = '';
        try { id = mgrs.forward(c, 0).replace(/^(\d+[A-Z])([A-Z]{2})$/, '$1 $2'); } catch { /* poolustel jms */ }
        if (id) out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { text: id, sq: true } });
      }
    }
  }
  return out;
}

const SRC = 'mgrsgrid';
/** Lisab võrgu kihid (kõige alla, aluskaardi peale) ja uuendab neid kaardi liigutamisel. */
export function initMgrsGrid(map: MLMap, on: () => boolean, before?: string) {
  map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  const vis = on() ? 'visible' : 'none';
  map.addLayer({ id: 'mgrs-l', type: 'line', source: SRC, filter: ['==', '$type', 'LineString'], layout: { visibility: vis },
    paint: { 'line-color': '#1d4fd8', 'line-opacity': 0.75, 'line-width': ['case', ['get', 'major'], 1.6, 0.8] } }, before);
  map.addLayer({ id: 'mgrs-t', type: 'symbol', source: SRC, filter: ['==', '$type', 'Point'], layout: { visibility: vis,
    'text-field': ['get', 'text'], 'text-font': ['Noto Sans Bold'], 'text-size': ['case', ['has', 'sq'], 16, 12], 'text-allow-overlap': false },
  paint: { 'text-color': '#1d4fd8', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6, 'text-opacity': ['case', ['has', 'sq'], 0.55, 1] } }, before);
  const update = () => {
    if (!on()) return;
    const b = map.getBounds();
    (map.getSource(SRC) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: gridFeatures([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getZoom()) as never });
  };
  map.on('moveend', update);
  update();
  return () => {
    const v = on() ? 'visible' : 'none';
    for (const id of ['mgrs-l', 'mgrs-t']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
    update();
  };
}

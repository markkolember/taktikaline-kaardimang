/**
 * KIHT: FRONTEND (kaart). „LLM kiht“ kaardikihtide nupu all: olukorra analüüs mitme kihina, mida saab korraga näidata.
 * Vastase manöövrid, maastiku tähtsad kohad ja omade paiknemine arvutab mängumootor (engine analysis.ts) reeglitega ainult
 * sellest, mida see pool juba teab; välist tehisaru rakendus ei kasuta. Teede nimed tulevad OpenStreetMapi vektorkaardist.
 */
import type { Feature } from 'geojson';
import type { Map as MLMap } from 'maplibre-gl';
import { clusters, dangerousMove, keyTerrain, likelyMove, type Known, type Pt, type Side, type TerrainGrid, type Thrust } from '@tkm/engine';
import { COLORS, graphicToGeoJSON } from './geometry';
import { circle, setData } from './mapview';
import type { LngLat } from './plan';
import { t } from './i18n';

export const ANALYSIS_KEYS = ['foeLikely', 'foeDanger', 'terrain', 'own', 'roads'] as const;
export type AnalysisKey = (typeof ANALYSIS_KEYS)[number];

export interface Situation {
  side: Side;
  /** Mänguala tunnus: kui see muutub, loetakse maastik uuesti. */
  area: string;
  grid: TerrainGrid;
  ll: (x: number, y: number) => LngLat;
  foes: Known[];
  own: (Known & { route: Pt[] })[];
  goals: Pt[];
}

let key = '', terrain: { area: string; list: ReturnType<typeof keyTerrain> } | null = null, last = 0, later = 0;
/** Arvutus on raske, seepärast tehakse seda siis, kui keegi on ruudu jagu (200 m) liikunud, ja mitte üle korra 3 sekundi jooksul. */
export function renderAnalysis(map: MLMap, on: AnalysisKey[], s: Situation | null, redraw: () => void) {
  if (!map.getSource('analysis')) return;
  roadNames(map, on.includes('roads'));
  const spot = (u: Known) => `${u.type}${Math.round(u.x / 200)}/${Math.round(u.y / 200)}`;
  const want = s && on.some((k) => k !== 'roads') ? [on.join(), s.area, s.side, t('an_foeLikely'), s.foes.map(spot).join(), s.own.map((u) => spot(u) + (u.route.at(-1) ?? '')).join(), s.goals.join()].join('|') : '';
  if (want === key) return;
  const wait = 3000 - (performance.now() - last);
  if (want && key && want.split('|').slice(0, 4).join() === key.split('|').slice(0, 4).join() && wait > 0) {
    clearTimeout(later); later = window.setTimeout(redraw, wait);
    return;
  }
  key = want; last = performance.now();
  setData(map, 'analysis', want ? features(on, s!) : []);
}

function features(on: AnalysisKey[], s: Situation): Feature[] {
  const out: Feature[] = [], foe = COLORS[s.side === 'b' ? 'r' : 'b'], mine = COLORS[s.side], dark = s.side === 'b' ? '#7a0c3a' : '#0b2f7a';
  const label = (at: LngLat, text: string, color: string, size = 12): Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { role: 'label', text, color, size } });
  // nooled tulevad samast kohast mis joonised: pealöök topelt, kõrvallöök ühekordse otsaga
  const arrows = (list: Thrust[], name: string, color: string, dash: number) => list.forEach((x) => {
    const coords = x.pts.map((p) => s.ll(p[0], p[1]));
    out.push(...graphicToGeoJSON({ id: '', kind: 'graphic', layer: '', gtype: x.main ? 'axis' : 'supatk', color: 'k', label: '', coords }).map((f) => ({ ...f, properties: { ...f.properties, color, ...(f.properties!.role === 'line' && dash ? { dash } : {}) } })));
    const m = x.pts[Math.floor(x.pts.length / 2)], a = x.pts[Math.floor(x.pts.length / 2) - 1];
    if (x.main) out.push(label(s.ll((m[0] + a[0]) / 2, (m[1] + a[1]) / 2), `${name}\n≈ ${x.min} min`, color, 13));
  });
  if (on.includes('terrain')) {
    if (terrain?.area !== s.area) terrain = { area: s.area, list: keyTerrain(s.grid) };
    for (const p of terrain.list) out.push(label(s.ll(p.x, p.y), p.kind === 'height' ? `▲\n${p.m} m` : p.kind === 'crossing' ? `)(\n${t('an_crossing')}` : `><\n${t('an_gap')} ${p.m} m`, p.kind === 'height' ? '#6b3f00' : '#4b1d86'));
  }
  if (on.includes('own')) for (const c of clusters(s.own)) {
    out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(s.ll(c.x, c.y), Math.max(80, c.r + 70), 48) }, properties: { role: 'line', color: mine, width: 2, dash: 1 } });
    out.push(label(s.ll(c.x, c.y - Math.max(80, c.r + 70)), `${t('an_ownPos')} (${c.units.length})`, mine));
    // omade manööver: rühma ühine suund planeeritud marsruutide lõppu
    const ends = (c.units as Situation['own']).flatMap((u) => (u.route.length ? [u.route.at(-1)!] : []));
    if (ends.length) {
      const to: Pt = [ends.reduce((n, p) => n + p[0], 0) / ends.length, ends.reduce((n, p) => n + p[1], 0) / ends.length];
      if (Math.hypot(to[0] - c.x, to[1] - c.y) > 150) arrows([{ pts: [[c.x, c.y], to], main: false, min: 0 }], '', mine, 0);
    }
  }
  if (on.includes('foeLikely')) arrows(likelyMove(s.grid, s.foes, s.own, s.goals), t('an_likely'), foe, 0);
  if (on.includes('foeDanger')) arrows(dangerousMove(s.grid, s.foes, s.own, s.goals), t('an_danger'), dark, 1);
  return out;
}

/** Teede nimed ja numbrid piki teed. Allikas lisatakse alles esimesel sisselülitamisel, et muidu midagi ei laaditaks. */
function roadNames(map: MLMap, on: boolean) {
  if (map.getLayer('road-names')) { if ((map.getLayoutProperty('road-names', 'visibility') !== 'none') !== on) map.setLayoutProperty('road-names', 'visibility', on ? 'visible' : 'none'); return; }
  if (!on) return;
  map.addSource('road-names', { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenFreeMap © OpenStreetMap' });
  map.addLayer({
    id: 'road-names', type: 'symbol', source: 'road-names', 'source-layer': 'transportation_name', minzoom: 10,
    layout: { 'symbol-placement': 'line', 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'symbol-spacing': 300,
      'text-field': ['case', ['all', ['has', 'ref'], ['has', 'name']], ['concat', ['get', 'ref'], ' ', ['get', 'name']], ['coalesce', ['get', 'name'], ['get', 'ref'], '']] },
    paint: { 'text-color': '#1c1c1c', 'text-halo-color': '#fff7d6', 'text-halo-width': 2 },
  }, 'an-fill');
}

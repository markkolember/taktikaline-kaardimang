/**
 * KIHT: FRONTEND. Lüliti „VA algpositsioon“ kaardi ülaservas: vastase alguspunktid ja rünnakusuund kaardil.
 * Mängija saab serverist teise poole tegelikust plaanist ainult alguspunktide asukohad (Markko 2026-12-30); rünnakusuund on tema enda poole hinnang.
 * Mängu juht näeb tegelikku suunda. Lahingus kaob ära liikunud üksuse punkt; seda otsustab server. Kust andmed tulevad, otsustab main.ts.
 */
import type { Side } from '@tkm/engine';
import type { Feature } from 'geojson';
import type { Map as MLMap } from 'maplibre-gl';
import { COLORS, graphicToGeoJSON, isArrow } from './geometry';
import { t } from './i18n';
import { setData } from './mapview';
import type { GraphicFeature, LngLat } from './plan';

/** `side` on vastase pool. `real` = suunad on tegelikust plaanist (mängu juht), muidu oma poole hinnang. `routes` on tegelikud marsruudid, ainult mängu juhile. */
export interface FoeStart { side: Side; points: LngLat[]; arrows: GraphicFeature[]; routes: LngLat[][]; real: boolean }

/** Vastase löögid, mida vaataja näha tohib: mängu juht tegelikke, mängija ainult oma poole hinnangut. */
export const foeArrows = (list: GraphicFeature[], foe: Side, real: boolean) =>
  list.filter((g) => isArrow(g.gtype) && g.color === foe && g.coords.length > 1 && (real ? !g.est : !!g.est && g.est !== foe));

export function startFeatures(s: FoeStart): Feature[] {
  const line = (l: LngLat[]): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l }, properties: { role: 'line', width: 3, dash: 1, color: COLORS[s.side] } });
  return [
    ...s.routes.map(line), ...s.arrows.flatMap((g) => graphicToGeoJSON(g)),
    ...s.points.map((p): Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: { role: 'start', color: COLORS[s.side] } })),
  ];
}

/** Lühike seletus nupu all. `out` = mitu alguspunkti jääb kaardivaatest välja. */
export function startNote(s: FoeStart, out: number): string {
  if (!s.points.length && !s.arrows.length) return t('fsNone');
  const dirs = s.arrows.length + s.routes.length;
  return [
    s.points.length ? t('fsPoints').replace('{n}', String(s.points.length)) + (out ? ` (${t('fsOut').replace('{n}', String(out))})` : '') : t('fsNoPoints'),
    dirs ? t(s.real ? 'fsDirs' : 'fsDirsEst').replace('{n}', String(dirs)) : t(s.real ? 'fsNoDirs' : 'fsNoDirsEst'),
  ].join(' · ');
}

// --- Lüliti: esimene klõps näitab, teine peidab ---

let on = false, asked = 0, timer = 0;
export const foeStartOn = () => on;

/**
 * Lülitab näitamise sisse või välja. Sees olles küsitakse seisu iga `every()` ms järel uuesti: liikuma läinud üksuse punkt kaob ja juurde pandu ilmub.
 * `say` ütleb sisse lülitamisel, mitu punkti ja suunda on või et midagi ei ole.
 */
export function toggleFoeStart(map: MLMap, load: () => Promise<FoeStart>, every: () => number, say: (text: string) => void) {
  on = !on;
  clearTimeout(timer);
  const mine = ++asked;
  if (!on) return setData(map, 'foestart', []);
  const next = async (first: boolean) => {
    try {
      const s = await load();
      // vahepeal välja lülitatud: hilinenud vastust ei näidata
      if (mine !== asked) return;
      setData(map, 'foestart', startFeatures(s));
      const view = map.getBounds();
      if (first) say(startNote(s, s.points.filter((p) => !view.contains(p)).length));
    } catch (e) {
      if (mine !== asked) return;
      // vana seisu ei jäeta kaardile: üksus võib olla juba ära liikunud
      setData(map, 'foestart', []);
      const k = `err_${(e as Error).message}`, text = t(k as 'err_noServer');
      if (first) say(text === k ? t('err_noServer') : text);
    }
    timer = window.setTimeout(() => void next(false), every());
  };
  void next(true);
}

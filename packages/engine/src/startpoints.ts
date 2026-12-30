/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus). Alguspunktid, mida vastane tohib näha (nupp „VA algpositsioon“, Markko 2026-12-30):
 * ainult asukohad, muud teise poole plaanist siit ei saa. Kes on alguspunktist ära liikunud või hävinud, selle punkti enam ei ole;
 * üksus ise ilmub kaardile tavalise nähtavuse ja kuuldavuse järgi.
 */
import type { GameState, Pt, Scenario, Side, Unit } from './types.js';
import { toLngLat } from './geo.js';

/** Nii kaugele (m) nihkunud üksus on ära liikunud. Mäng ise nihutab samas punktis seisvaid üksusi algul kuni umbes 60 m. */
export const LEFT_START = 70;

const away = (u: Unit, at: { x: number; y: number }) => u.gone || Math.hypot(at.x - u.home[0], at.y - u.home[1]) > LEFT_START;

/** Jätab meelde, kes on ära liikunud: tagasi tulles punkt uuesti ei ilmu, muidu oleks nägemata liikumine sellest näha. */
export function markLeft(g: GameState) {
  for (const u of g.units) for (const x of [u, ...(u.cargo ?? [])]) if (!x.gone && away(x, u)) x.gone = true;
}

// Järjekord on asukoha järgi, et see ei reedaks koosseisu; ühe jao meeskondadel on üks ühine punkt
const points = (sc: Scenario, list: Pt[]): [number, number][] =>
  [...new Map(list.map((p) => [p.join(), p])).values()].map((p) => toLngLat(sc.bbox, p[0], p[1])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** Planeeritud alguspunktid enne lahingut. */
export const plannedStarts = (sc: Scenario, side: Side) => points(sc, sc.units.filter((u) => u.side === side).map((u): Pt => [u.x, u.y]));

/** Alguspunktid lahingu ajal: ainult need, kus üksus on veel kohal. */
export const presentStarts = (g: GameState, side: Side) =>
  points(g.scenario, g.units.flatMap((u) => [u, ...(u.cargo ?? [])].filter((x) => x.side === side && !away(x, u)).map((x) => x.home)));

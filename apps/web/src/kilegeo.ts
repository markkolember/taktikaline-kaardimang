/**
 * KIHT: FRONTEND (ainult arvutus). Oma kaardikile mõõtkavasse viimine kahe punktipaari järgi: kile punkt ja sama punkt kaardil, kaks korda.
 * Kile nihutatakse, pööratakse ja suurendatakse, aga ei moonutata, seega sobib see paberkaardi skaneeringule ja kaardist tehtud PDF-ile.
 */
import { fromUtm, toUtm } from './mgrsgrid';
import type { LngLat } from './plan';

/** Koht kilel pikslites, vasakust ülanurgast. */
export type Px = [number, number];
export type Corners = [LngLat, LngLat, LngLat, LngLat];

/** UTM-tasapind, mille järgi on tehtud ka MGRS-võrk; y kasvab lõunasse nagu pildilgi. Veebikaardi tasapinnal muutuks mõõtkava põhja poole
 *  ja 10 km lehe nurk nihkuks umbes 20 m. Mõlemad punktid on ühes vööndis, et ka vööndi piiril oleks arvutus ühtne. */
const zoneOf = ([lng]: LngLat) => Math.floor((lng + 180) / 6) + 1;
const toPlane = (c: LngLat, zone: number): Px => { const [x, y] = toUtm(c[0], c[1], zone); return [x, -y]; };

/** Kile punktist kaardi punkti viiv teisendus. Kokku langevate punktide korral null. */
export function fit(px: readonly [Px, Px], at: readonly [LngLat, LngLat]): ((p: Px) => LngLat) | null {
  const zone = zoneOf(at[0]), a = toPlane(at[0], zone), b = toPlane(at[1], zone), dx = px[1][0] - px[0][0], dy = px[1][1] - px[0][1], n = dx * dx + dy * dy;
  const ex = b[0] - a[0], ey = b[1] - a[1];
  if (!n || (!ex && !ey)) return null;
  // pööre ja suurendus korraga: (ex, ey) = (c, s) * (dx, dy) kompleksarvudena
  const c = (ex * dx + ey * dy) / n, s = (ey * dx - ex * dy) / n;
  return ([x, y]) => { const u = x - px[0][0], v = y - px[0][1]; return fromUtm(a[0] + c * u - s * v, -(a[1] + s * u + c * v), zone); };
}

/** Kile nurgad kaardil: vasak ülemine, parem ülemine, parem alumine, vasak alumine. */
export function corners(w: number, h: number, px: readonly [Px, Px], at: readonly [LngLat, LngLat]): Corners | null {
  const f = fit(px, at);
  return f && [f([0, 0]), f([w, 0]), f([w, h]), f([0, h])];
}

/** Kahe kaardipunkti vahe meetrites. */
export function meters(a: LngLat, b: LngLat): number {
  const r = Math.PI / 180, h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}

/** Mitu kraadi kilet päripäeva pöörati, et selle võrk langeks kaardi võrguga kokku (−180…180). Suur pööre tähendab enamasti valesti klõpsatud punkti. */
export function turn(px: readonly [Px, Px], at: readonly [LngLat, LngLat]): number {
  const zone = zoneOf(at[0]), a = toPlane(at[0], zone), b = toPlane(at[1], zone), d = ((Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(px[1][1] - px[0][1], px[1][0] - px[0][0])) * 180) / Math.PI;
  return ((d + 540) % 360) - 180;
}

import type { Scenario } from './types.js';

export const DEFAULT_START_MIN = 10 * 60;
export const DEFAULT_MONTH = 6;

/** Kellaaeg minutites keskööst. */
export function clockMin(sc: Pick<Scenario, 'startMin'>, t: number): number {
  return ((sc.startMin ?? DEFAULT_START_MIN) + t / 60) % 1440;
}

/**
 * Valgus 0 (pime) kuni 1 (päev) päikese kõrguse järgi mänguala asukohas.
 * Kellaaeg on Eesti kohalik aeg (aprillist oktoobrini suveaeg).
 */
export function lightAt(sc: Pick<Scenario, 'startMin' | 'month' | 'bbox'>, t: number): number {
  const rad = Math.PI / 180;
  const month = sc.month ?? DEFAULT_MONTH;
  const lon = (sc.bbox[0] + sc.bbox[2]) / 2, lat = (sc.bbox[1] + sc.bbox[3]) / 2;
  const day = (month - 1) * 30.4 + 15;
  const decl = -23.44 * Math.cos(((day + 10) / 365) * 2 * Math.PI);
  const utcOffset = month >= 4 && month <= 10 ? 3 : 2;
  const solarHour = clockMin(sc, t) / 60 - utcOffset + lon / 15;
  const hourAngle = (solarHour - 12) * 15;
  const elevation = Math.asin(
    Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(hourAngle * rad),
  ) / rad;
  // tsiviilhämarik lõpeb, kui päike on 6 kraadi horisondi all, täiesti pime on 12 kraadi juures
  return Math.max(0, Math.min(1, (elevation + 12) / 12));
}

/** Vaatluskauguse kordaja: pimedas näeb umbes kolmandiku päevasest kaugusest. */
export const visionFactor = (light: number) => 0.3 + 0.7 * light;

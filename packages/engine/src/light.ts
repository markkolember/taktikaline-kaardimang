import type { Scenario } from './types.js';

export const DEFAULT_START_MIN = 10 * 60;
export const DEFAULT_MONTH = 6;

/** Kellaaeg minutites keskööst. */
export function clockMin(sc: Pick<Scenario, 'startMin'>, t: number): number {
  return ((sc.startMin ?? DEFAULT_START_MIN) + t / 60) % 1440;
}

/** Päris kohalik kellaaeg (Eesti aeg) minutites keskööst, sõltumata seadme või serveri ajavööndist. */
export function localMin(d = new Date()): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).split(':').map(Number);
  return h * 60 + m;
}

/**
 * Päikese kõrgus kraadides mänguala asukohas (kuu keskel).
 * Kellaaeg on Eesti kohalik aeg (aprillist oktoobrini suveaeg).
 */
export function sunElevation(sc: Pick<Scenario, 'startMin' | 'month' | 'bbox'>, t: number): number {
  const rad = Math.PI / 180;
  const month = sc.month ?? DEFAULT_MONTH;
  const lon = (sc.bbox[0] + sc.bbox[2]) / 2, lat = (sc.bbox[1] + sc.bbox[3]) / 2;
  const day = (month - 1) * 30.4 + 15;
  const decl = -23.44 * Math.cos(((day + 10) / 365) * 2 * Math.PI);
  const utcOffset = month >= 4 && month <= 10 ? 3 : 2;
  // ajavõrrand: päikesekell käib aasta jooksul tavalisest kellast kuni 16 minutit ette või taha
  const b = ((day - 81) / 365) * 2 * Math.PI, eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const solarHour = clockMin(sc, t) / 60 - utcOffset + lon / 15 + eot / 60;
  const hourAngle = (solarHour - 12) * 15;
  return Math.asin(
    Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(hourAngle * rad),
  ) / rad;
}

/** Valgus 0 (pime) kuni 1 (päev) päikese kõrguse järgi. */
export function lightAt(sc: Pick<Scenario, 'startMin' | 'month' | 'bbox'>, t: number): number {
  const elevation = sunElevation(sc, t);
  // tsiviilhämarik lõpeb, kui päike on 6 kraadi horisondi all, täiesti pime on 12 kraadi juures
  return Math.max(0, Math.min(1, (elevation + 12) / 12));
}

/** Vaatluskauguse kordaja: pimedas näeb umbes kolmandiku päevasest kaugusest. */
export const visionFactor = (light: number) => 0.3 + 0.7 * light;

/** Koidik (tsiviilhämariku algus), päikesetõus, loojang ja hämariku lõpp minutites keskööst; puudub, kui seda sel ööpäeval ei ole. */
export interface SunTimes { dawn?: number; rise?: number; set?: number; dusk?: number }
export function sunTimes(sc: Pick<Scenario, 'month' | 'bbox'>): SunTimes {
  const at0 = { month: sc.month, bbox: sc.bbox, startMin: 0 }, out: SunTimes = {};
  // tõus ja loojang on hetk, mil päikese ülemine serv on silmapiiril (murdumisega 0,83 kraadi allpool)
  for (let m = 1, a = sunElevation(at0, 0); m <= 1440; m++) {
    const b = sunElevation(at0, m === 1440 ? 86399 : m * 60);
    if (a < -6 && b >= -6) out.dawn = m;
    if (a < -0.833 && b >= -0.833) out.rise = m;
    if (a >= -0.833 && b < -0.833) out.set = m;
    if (a >= -6 && b < -6) out.dusk = m;
    a = b;
  }
  return out;
}

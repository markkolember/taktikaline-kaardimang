import type { Scenario } from './types.js';

export const DEFAULT_START_MIN = 10 * 60;
export const DEFAULT_MONTH = 6;

// --- Mängu kuupäev: vanemas plaanis on ainult kuu, siis kehtib kuu 15. päev ---

/** Aasta, mida kasutatakse, kui plaanis kuupäeva ei ole (kuu faas peab olema igas arvutis sama). */
const DEFAULT_YEAR = 2026;
/** Kontrollib kuupäeva kujul AAAA-KK-PP; vigane või puuduv annab undefined. */
export function parseDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !/^(19|20)\d\d-\d\d-\d\d$/.test(raw)) return undefined;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().startsWith(raw) ? raw : undefined;
}
export const gameDate = (sc: Pick<Scenario, 'month' | 'date'>): string => sc.date ?? `${DEFAULT_YEAR}-${String(sc.month ?? DEFAULT_MONTH).padStart(2, '0')}-15`;
/** Eesti aja vahe UTC-ga tundides: suveaeg märtsi viimasest pühapäevast oktoobri viimase pühapäevani. */
export function utcOffset(sc: Pick<Scenario, 'month' | 'date'>): number {
  const [y, m, d] = gameDate(sc).split('-').map(Number);
  const lastSunday = (month: number) => 31 - new Date(Date.UTC(y, month - 1, 31)).getUTCDay();
  return (m > 3 || (m === 3 && d >= lastSunday(3))) && (m < 10 || (m === 10 && d < lastSunday(10))) ? 3 : 2;
}

/** Kellaaeg minutites keskööst. */
export function clockMin(sc: Pick<Scenario, 'startMin'>, t: number): number {
  return ((sc.startMin ?? DEFAULT_START_MIN) + t / 60) % 1440;
}

/** Päris kohalik kellaaeg (Eesti aeg) minutites keskööst, sõltumata seadme või serveri ajavööndist. */
export function localMin(d = new Date()): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).split(':').map(Number);
  return h * 60 + m;
}

/** Mida on vaja päikese asukoha arvutamiseks. */
type SunPlace = Pick<Scenario, 'startMin' | 'month' | 'date' | 'bbox'>;

/**
 * Päikese kõrgus ja suund (põhjast päripäeva) kraadides mänguala asukohas, kuupäeva puudumisel kuu keskel.
 * Kellaaeg on Eesti kohalik aeg.
 */
export function sunPosition(sc: SunPlace, t: number): { alt: number; az: number } {
  const rad = Math.PI / 180;
  const lon = (sc.bbox[0] + sc.bbox[2]) / 2, lat = (sc.bbox[1] + sc.bbox[3]) / 2;
  const [, month, date] = gameDate(sc).split('-').map(Number), day = (month - 1) * 30.4 + date;
  const decl = -23.44 * Math.cos(((day + 10) / 365) * 2 * Math.PI);
  // ajavõrrand: päikesekell käib aasta jooksul tavalisest kellast kuni 16 minutit ette või taha
  const b = ((day - 81) / 365) * 2 * Math.PI, eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const solarHour = clockMin(sc, t) / 60 - utcOffset(sc) + lon / 15 + eot / 60;
  const hourAngle = (solarHour - 12) * 15;
  const alt = Math.asin(
    Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(hourAngle * rad),
  ) / rad;
  const az = Math.atan2(Math.sin(hourAngle * rad), Math.cos(hourAngle * rad) * Math.sin(lat * rad) - Math.tan(decl * rad) * Math.cos(lat * rad)) / rad + 180;
  return { alt, az: az % 360 };
}
export const sunElevation = (sc: SunPlace, t: number): number => sunPosition(sc, t).alt;

/** Valgus 0 (pime) kuni 1 (päev) päikese kõrguse järgi. */
export function lightAt(sc: SunPlace, t: number): number {
  const elevation = sunElevation(sc, t);
  // tsiviilhämarik lõpeb, kui päike on 6 kraadi horisondi all, täiesti pime on 12 kraadi juures
  return Math.max(0, Math.min(1, (elevation + 12) / 12));
}

/** Vaatluskauguse kordaja: pimedas näeb umbes kolmandiku päevasest kaugusest. */
export const visionFactor = (light: number) => 0.3 + 0.7 * light;

/** Koidik (tsiviilhämariku algus), päikesetõus, loojang ja hämariku lõpp minutites keskööst; puudub, kui seda sel ööpäeval ei ole. */
export interface SunTimes { dawn?: number; rise?: number; set?: number; dusk?: number }
export function sunTimes(sc: Pick<Scenario, 'month' | 'date' | 'bbox'>): SunTimes {
  const at0 = { month: sc.month, date: sc.date, bbox: sc.bbox, startMin: 0 }, out: SunTimes = {};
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

/**
 * KIHT: MÄNGUMOOTOR. Mis on parajasti taevas: päike või öösel kuu, nende ilmakaar ja kõrgus mänguala kohal.
 * Ainult näitamiseks: valgust ja nähtavust mängus arvutab light.ts, päikese asukoht tuleb samast arvutusest.
 */
import type { Scenario } from './types.js';
import { DEFAULT_START_MIN, gameDate, sunPosition, utcOffset } from './light.js';

export type SkyPlace = Pick<Scenario, 'startMin' | 'month' | 'date' | 'bbox'>;
/** Suund kraadides põhjast päripäeva, kõrgus kraadides silmapiirist. */
export interface SkyBody { kind: 'sun' | 'moon'; az: number; alt: number; /** Kuu valgustatud osa 0–1. */ lit: number; /** Kas kuu kasvab (parem pool on valge). */ waxing: boolean }

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD), cos = (d: number) => Math.cos(d * RAD);
const turn = (d: number) => ((d % 360) + 360) % 360;

// --- Kuu asukoht ja faas: suuremad liikmed kuu liikumise reast, täpsus umbes pool kraadi ---

export function moonPosition(sc: SkyPlace, t: number): SkyBody {
  const [y, m, d] = gameDate(sc).split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d) + ((sc.startMin ?? DEFAULT_START_MIN) - utcOffset(sc) * 60) * 60_000 + t * 1000;
  const n = utc / 86_400_000 - 10957.5; // päevi alates 1. jaanuarist 2000 kell 12 UTC
  const lon = (sc.bbox[0] + sc.bbox[2]) / 2, lat = (sc.bbox[1] + sc.bbox[3]) / 2;
  // kuu ja päikese asend ekliptikal
  const ms = 357.529 + 0.98560028 * n, sun = 280.459 + 0.98564736 * n + 1.915 * sin(ms) + 0.02 * sin(2 * ms);
  const L = 218.316 + 13.17639648 * n, M = 134.963 + 13.06499295 * n, F = 93.272 + 13.22935024 * n, D = 297.85 + 12.19074912 * n;
  const l = L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(ms) - 0.114 * sin(2 * F);
  const b = 5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F);
  // ekliptikalt taevaekvaatorile ja sealt vaatleja silmapiirile
  const e = 23.439, dec = Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l));
  const ra = Math.atan2(sin(l) * cos(e) - Math.tan(b * RAD) * sin(e), cos(l)) / RAD;
  const H = 280.46062 + 360.98564737 * n + lon - ra;
  const alt = Math.asin(sin(lat) * Math.sin(dec) + cos(lat) * Math.cos(dec) * cos(H)) / RAD;
  const az = turn(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec) * cos(lat)) / RAD + 180);
  return { kind: 'moon', az, alt: alt - 0.95 * cos(alt), lit: (1 - cos(l - sun) * cos(b)) / 2, waxing: turn(l - sun) < 180 };
}

// --- Mida näidata: päike tõusust loojanguni, muul ajal kuu (ka siis, kui see on silmapiiri all) ---

export function skyAt(sc: SkyPlace, t: number): SkyBody {
  const s = sunPosition(sc, t);
  return s.alt >= -0.833 ? { kind: 'sun', az: s.az, alt: s.alt, lit: 1, waxing: true } : moonPosition(sc, t);
}

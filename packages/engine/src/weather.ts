import type { Scenario, UnitType, Weather, WeatherMode } from './types.js';
import { DEFAULT_MONTH, visionFactor } from './light.js';

// --- Ilma andmemudel: vaikeväärtus ja välisandmete kontroll ---

export const WEATHER_MODES: WeatherMode[] = ['fixed', 'random', 'real'];
export const CLEAR: Weather = { precip: 'none', intensity: 0, visibility: 20_000, wind: 3, windDir: 225, temp: 15, snow: 0, cloud: 0 };

/** Kontrollib failist või brauserist tulnud ilma. Puuduvad väljad saavad selge ilma väärtuse. */
export function parseWeather(raw: unknown): Weather {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Partial<Weather>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const precip = w.precip === 'rain' || w.precip === 'snow' ? w.precip : 'none';
  const intensity = precip === 'none' ? 0 : Math.max(1, Math.round(num(w.intensity, 0, 3, 1)));
  return {
    precip, intensity,
    // selgest taevast ei saja; vanemas plaanis pilvisust ei ole, siis tuleb see saju tugevusest
    cloud: Math.round(Math.max(precip === 'none' ? 0 : 50, num(w.cloud, 0, 100, precip === 'none' ? CLEAR.cloud : 70 + 10 * intensity))),
    visibility: Math.round(num(w.visibility, 50, 50_000, CLEAR.visibility)),
    wind: num(w.wind, 0, 40, CLEAR.wind), windDir: Math.round(num(w.windDir, 0, 360, CLEAR.windDir)) % 360,
    temp: num(w.temp, -40, 40, CLEAR.temp), snow: Math.round(num(w.snow, 0, 150, 0)),
    ...(typeof w.station === 'string' && w.station ? { station: w.station.slice(0, 60) } : {}),
  };
}

// --- Juhuslik ilm: Eesti kuu keskmise järgi, sama seeme annab alati sama ilma ---

const MONTH_TEMP = [-3, -4, 0, 5, 11, 15, 18, 17, 12, 7, 2, -1];

export function randomWeather(seed: number, month: number): Weather {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const temp = Math.round(MONTH_TEMP[month - 1] + (rnd() - 0.5) * 12) || 0; // mitte −0, mis JSON-is muutuks
  const wet = rnd() < 0.45, intensity = 1 + Math.floor(rnd() ** 1.7 * 3);
  const wind = Math.round(1 + rnd() ** 1.5 * 13), foggy = rnd() < (month >= 9 || month <= 3 ? 0.2 : 0.1) && wind < 6;
  const depth = rnd(), dir = Math.floor(rnd() * 360), fogAt = rnd();
  // pilvisus loositakse viimasena, et sama seeme annaks muus osas sama ilma mis varem
  const veil = rnd();
  const cloud = Math.round(wet ? 65 + 10 * intensity + veil * 5 : foggy ? 60 + veil * 40 : 100 * veil);
  const precip = wet ? (temp <= 0 ? 'snow' : 'rain') : 'none';
  const base = precip === 'none' ? 20_000 : precip === 'rain' ? [10_000, 5_000, 2_500][intensity - 1] : [4_000, 1_800, 700][intensity - 1];
  return {
    precip, intensity: wet ? intensity : 0, visibility: foggy ? Math.round(150 + fogAt * 700) : base, wind, windDir: dir, temp, cloud,
    snow: temp <= 1 && (month <= 3 || month >= 12) ? Math.round(depth * 45) : precip === 'snow' ? 3 : 0,
  };
}

/** Ilm, millega mäng algab: juhuslik arvutatakse seemnest, muidu kehtib plaanis olev ilm. */
export function startWeather(sc: Pick<Scenario, 'weatherMode' | 'weather' | 'seed' | 'month'>): Weather {
  return sc.weatherMode === 'random' ? randomWeather(sc.seed, sc.month ?? DEFAULT_MONTH) : parseWeather(sc.weather);
}

// --- Ilma mõju mängule: nähtavus, liikumine, suits ja kaudtuli ---

/** Kui kaugele üksus näeb: valgus ja sadu vähendavad kaugust, udu paneb sellele ülempiiri. */
export function seeRange(vision: number, light: number, w: Weather): number {
  return Math.min(vision * visionFactor(light) * [1, 0.92, 0.8, 0.65][w.intensity], w.visibility);
}

/** Liikumiskiiruse kordaja väljaspool teed: porine või lumine maastik on aeglasem. */
export function weatherMove(w: Weather, onRoad: boolean): number {
  const wet = w.precip === 'rain' ? [1, 0.97, 0.92, 0.85][w.intensity] : 1;
  const snow = 1 - 0.45 * Math.min(1, w.snow / 60);
  return onRoad ? 1 - (1 - wet * snow) * 0.4 : wet * snow;
}

/** MAN-i kiiruse kordaja metsarajal: vihmaga vajub raske veok pehmesse rajapinda. Teistele masinatele ja kuival ajal 1. */
export const trackMove = (w: Weather, type: UnitType) => (type === 'man' && w.precip === 'rain' && w.intensity > 0 ? 0.15 : 1);

/** Suitsu kestuse kordaja: tuul hajutab, tuulevaikuses püsib kauem. */
export const smokeFactor = (w: Weather) => Math.max(0.35, 1.25 - w.wind / 14);
/** Suitsu triiv meetrites sekundis (x itta, y lõunasse). Tuule suund on see, kust tuul puhub. */
export function smokeDrift(w: Weather): [number, number] {
  const a = (w.windDir * Math.PI) / 180, v = w.wind * 0.12;
  return [-Math.sin(a) * v, Math.cos(a) * v];
}
/** Kaudtule hajumise kordaja: tugev tuul viib mürsud kõrvale. */
export const windSpread = (w: Weather) => 1 + w.wind / 25;

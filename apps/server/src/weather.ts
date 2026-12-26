import { parseWeather, type Weather } from '@tkm/engine';

/**
 * Päris ilm Keskkonnaagentuuri avalikest vaatlusandmetest (ilmateenistus.ee, sama allikas, mida kasutab ilm.ee).
 * Kasutustingimus: allikana tuleb näidata Keskkonnaagentuuri ja linkida ilmateenistus.ee.
 */
const URL_OBS = process.env.WEATHER_URL || 'https://www.ilmateenistus.ee/ilma_andmed/xml/observations.php';
/** Vaatlused uuenevad iga 10 minuti järel, seega sagedamini ei küsita. */
const CACHE_MS = 10 * 60_000;

export interface Station {
  name: string; lon: number; lat: number; phenomenon: string;
  visibility: number | null; temp: number | null; wind: number | null; windDir: number | null; precip: number | null;
}

// --- XML-i lugemine: iga jaam on <station> plokk lihtsate väljadega ---

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function parseObservations(xml: string): Station[] {
  return [...xml.matchAll(/<station>([\s\S]*?)<\/station>/g)].flatMap(([, s]) => {
    const get = (k: string) => unescape(new RegExp(`<${k}>([^<]*)</${k}>`).exec(s)?.[1]?.trim() ?? '');
    const num = (k: string) => { const v = get(k); return v !== '' && Number.isFinite(+v) ? +v : null; };
    const lon = num('longitude'), lat = num('latitude');
    if (lon === null || lat === null) return [];
    return [{ name: get('name'), lon, lat, phenomenon: get('phenomenon').toLowerCase(), visibility: num('visibility'), temp: num('airtemperature'),
      wind: num('windspeed'), windDir: num('winddirection'), precip: num('precipitations') }];
  });
}

// --- Pilvisus: jaam annab selle sõnaga (näiteks "Few clouds"), mäng vajab protsenti ---

export function cloudOf(phenomenon: string): number | undefined {
  const p = phenomenon.toLowerCase();
  if (/clear spells/.test(p)) return 75;
  if (/clear/.test(p)) return 0;
  if (/few clouds/.test(p)) return 25;
  if (/variable/.test(p)) return 50;
  if (/overcast|cloudy|fog/.test(p)) return 100;
  if (/shower/.test(p)) return 70;
  if (/thunder/.test(p)) return 90;
  return undefined;
}

// --- Lähima jaama andmed mängu ilmaks. Iga väärtus võetakse lähimast jaamast, kus seda mõõdetakse. ---

export function weatherAt(list: Station[], lon: number, lat: number): Weather | null {
  const km = (s: Station) => Math.hypot((s.lon - lon) * 111.3 * Math.cos((lat * Math.PI) / 180), (s.lat - lat) * 111.3);
  const near = list.filter((s) => km(s) < 150).sort((a, b) => km(a) - km(b));
  const main = near.find((s) => s.temp !== null && s.wind !== null);
  if (!main) return null;
  const vis = near.find((s) => s.visibility !== null)?.visibility, dir = near.find((s) => s.windDir !== null)?.windDir;
  const ph = near.find((s) => s.phenomenon)?.phenomenon ?? '';
  const precip = /snow/.test(ph) ? 'snow' : /shower|rain|sleet|hail|glaze/.test(ph) ? 'rain' : 'none';
  const intensity = precip === 'none' ? 0 : /heavy|hail/.test(ph) ? 3 : /moderate/.test(ph) ? 2 : 1;
  return parseWeather({
    precip, intensity, temp: main.temp, wind: main.wind, windDir: dir ?? undefined, station: main.name, cloud: cloudOf(ph),
    visibility: vis != null ? vis * 1000 : /^fog/.test(ph) ? 500 : /mist/.test(ph) ? 3000 : undefined,
  });
}

// --- Päring koos vahemäluga: mitu mängijat ei tekita mitut päringut ---

export class WeatherSource {
  private cache: { at: number; list: Station[] } | null = null;
  private pending: Promise<Station[]> | null = null;

  constructor(private load: () => Promise<string> = async () => {
    const r = await fetch(URL_OBS, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  }) {}

  async at(lon: number, lat: number): Promise<Weather | null> {
    if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
      this.pending ??= this.load().then(parseObservations).finally(() => { this.pending = null; });
      const list = await this.pending;
      if (list.length) this.cache = { at: Date.now(), list };
    }
    return this.cache ? weatherAt(this.cache.list, lon, lat) : null;
  }
}

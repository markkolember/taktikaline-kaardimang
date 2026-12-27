import { ORDER_POINTS, type BriefText } from './brief.js';
import type { Brief } from './types.js';

// --- Sündmused käsu tekstist: iga kellaaeg või aeg lahingu alguse suhtes on Timeline’i sündmus ---

/** Käsust leitud sündmus. Aeg on minutites alguspäeva keskööst nagu Timeline’i tegevusel; `unit` on olemas, kui see tuli üksuse ülesandest. */
export interface OrderEvent { start: number; end: number; text: string; unit?: string }

const CLOCK = String.raw`(?:[01]?\d|2[0-3])`, MIN = String.raw`[0-5]\d`;
const DASH = String.raw`\s*(?:[-–—]|kuni|to|until)\s*`;
/** Punktiga kellaaeg (10.30) ja neli numbrit (1030) loetakse ajaks ainult ajasõna järel: muidu võib see olla kuupäev, kaugus või kõrgus. */
const WORD = String.raw`(?:kella|kell|kl|alates|kuni|hiljemalt|at|from|until|by|nlt)\.?\s+`;
const BEFORE = String.raw`(?<![\p{L}\d.,:/])`;
const PATTERNS = [
  // H+30, H-15, H+1:30, H+2 h (enne kellaaegu, et 1:30 ei loetaks kellaajaks)
  String.raw`${BEFORE}h\s?(?<sign>[+\-−–])\s?(?<n>\d{1,3})(?::(?<nm>${MIN}))?(?:\s?(?<unit>min|h|t)(?!\p{L}))?(?![\d\p{L}])`,
  // 45 minutit pärast lahingu algust
  String.raw`${BEFORE}(?<n>\d{1,3})\s?(?<unit>min|h|t|tund|hour)\p{L}*\s+(?<dir>pärast|peale|enne|after|before)\s+(?:the\s+)?(?:lahingu|mängu|battle|game|h-tun|h-hour)[\p{L}-]*(?:\s+(?:algust|starts?|begins?)(?!\p{L}))?`,
  // 10:30, 10:30–11:00, kell 10:30; mitte mõõtkava 1:50 000
  String.raw`${BEFORE}(?:${WORD})?(?<h>${CLOCK}):(?<m>${MIN})(?!\d|:|\s?000)(?:${DASH}(?<h2>${CLOCK}):(?<m2>${MIN})(?!\d))?`,
  // kell 10.30, kell 1030, kell 10.30–11.00
  String.raw`${BEFORE}${WORD}(?<h>${CLOCK})\.?(?<m>${MIN})(?!\d|[.,]\d|\s*(?:km|m|%|kg)(?!\p{L}))(?:${DASH}(?<h2>${CLOCK})\.?(?<m2>${MIN})(?!\d|[.,]\d))?`,
  // sõjaline ajarühm: DTG 271030 või 271030C
  String.raw`${BEFORE}(?:dtg\s*[0-3]\d(?<h>[01]\d|2[0-3])(?<m>${MIN})(?!\d)|[0-3]\d(?<hz>[01]\d|2[0-3])(?<mz>${MIN})[zabc](?![\p{L}\d]))`,
];
const FIND = PATTERNS.map((p) => new RegExp(p, 'giu'));
/** Käsus määratud H-tund: siis arvestatakse H+ ajad sellest, muidu lahingu algusest. */
const H_HOUR = new RegExp(String.raw`${BEFORE}h(?:-(?:tund|hour|aeg)\p{L}*)?\s*(?:=|:|on|is|kell)?\s*(?:kell\s+)?(?<h>${CLOCK}):(?<m>${MIN})(?!\d)`, 'iu');

/** Öösel üle kesköö: kui kellaaeg on algusest üle poole ööpäeva varasem, on see järgmisel päeval. */
const onDay = (m: number, start: number) => (start - m > 720 ? m + 1440 : m);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Laused ja read; „kell 10.30“ ega „3. jagu“ lauset ei poolita. */
const sentences = (s: string) => s.split(/\n+|;\s*|(?<=[\p{L}\d)][.!?])\s+(?=\p{Lu})|(?<=\p{L}{5}[.!?])\s+(?=\d)/u).map(clean).filter(Boolean);

/** Ühe teksti sündmused. `start` on lahingu algus ja `h` H-tund minutites. */
export function eventsInText(text: string, start: number, h = start): OrderEvent[] {
  const out: OrderEvent[] = [];
  for (const s of sentences(text)) {
    const taken: [number, number][] = [];
    for (const re of FIND) for (const x of s.matchAll(re)) {
      const g = x.groups!, a = x.index, b = a + x[0].length;
      if (taken.some(([p, q]) => a < q && b > p)) continue;
      let from: number, to: number;
      if (g.n !== undefined) {
        const hours = !!g.unit && !/^min/i.test(g.unit), min = g.nm !== undefined ? +g.n * 60 + +g.nm : +g.n * (hours ? 60 : 1);
        const back = g.sign ? g.sign !== '+' : /^(enne|before)$/i.test(g.dir);
        from = to = (g.sign ? h : start) + (back ? -min : min);
      } else {
        from = to = onDay(+(g.h ?? g.hz) * 60 + +(g.m ?? g.mz), start);
        if (g.h2 !== undefined) { to = +g.h2 * 60 + +g.m2; while (to < from) to += 1440; }
      }
      taken.push([a, b]);
      // lause alguses olev kellaaeg on juba ajateljel näha
      const rest = a === 0 || !/[\p{L}\d]/u.test(s.slice(0, a)) ? clean(s.slice(b).replace(/^[\s:.,–—-]+/, '')) : s;
      out.push({ start: from, end: to, text: rest || s });
    }
  }
  return out;
}

/** Kõik ajad ühest käsust: vabatekst, punktid 0–5 ja üksuste ülesanded. Lahenduskäik ei ole käsk ja jääb välja. Sama sündmus kahes kohas on üks kord. */
export function orderEvents(b: Brief | undefined, start: number): OrderEvent[] {
  if (!b) return [];
  const texts = (['order', ...ORDER_POINTS.flatMap((x) => [...x.texts])] as BriefText[]).map((k) => b.text[k] ?? '').filter(Boolean);
  const hh = H_HOUR.exec(texts.join('\n'))?.groups, h = hh ? onDay(+hh.h * 60 + +hh.m, start) : start;
  const all = [...texts.flatMap((x) => eventsInText(x, start, h)),
    ...b.tasks.flatMap((x) => [x.what, x.with, x.why, x.end].flatMap((s) => eventsInText(s, start, h)).map((e) => ({ ...e, unit: x.unit })))];
  const seen = new Set<string>();
  return all.filter((e) => { const k = `${e.start}|${e.end}|${e.unit ?? ''}|${e.text.toLowerCase()}`; return !seen.has(k) && !!seen.add(k); }).sort((a, c) => a.start - c.start).slice(0, 100);
}

// --- Kaardi ajad: D+3 ja kuupäeva-aja rühm (271500DET26). D-päev on mängu kuupäev ---
const MONTHS = ['JAN', 'VEB', 'MÄR', 'APR', 'MAI', 'JUN', 'JUL', 'AUG', 'SEP', 'OKT', 'NOV', 'DET'];
const MONTH_ALIAS: Record<string, string> = { MAR: 'MÄR', MAY: 'MAI', OCT: 'OKT', DEC: 'DET', FEB: 'VEB' };
const DTG = new RegExp(String.raw`(?<![\p{L}\d])([0-3]\d)([01]\d|2[0-3])([0-5]\d)\s?[A-IK-Z]?\s?(${[...MONTHS, ...Object.keys(MONTH_ALIAS)].join('|')})\s?(\d\d)(?!\d)`, 'iu');
const D_DAY = /(?<![\p{L}\d])d\s?([+\-−–])\s?(\d{1,2})(?!\d)/iu;
const D_ONLY = /^\s*d\s?([+\-−–])\s?(\d{1,2})(?:\s+(?:kell\s+)?([01]?\d|2[0-3]):?([0-5]\d))?\s*$/i;
const dayNo = (date: string) => Date.parse(`${date}T00:00:00Z`) / 864e5;
const signed = (sign: string, n: string) => (sign === '+' ? 1 : -1) * +n;

/** Ajarühm tekstist: päeva number (alates 1970) ja minutid keskööst. */
function parseDtg(s: string): { day: number; min: number } | null {
  const x = DTG.exec(s);
  if (!x) return null;
  const up = x[4].toUpperCase(), month = MONTHS.indexOf(MONTH_ALIAS[up] ?? up);
  const at = new Date(Date.UTC(2000 + +x[5], month, +x[1]));
  return at.getUTCDate() === +x[1] ? { day: at.getTime() / 864e5, min: +x[2] * 60 + +x[3] } : null;
}

/** Minutid D-päeva keskööst; enne D-päeva negatiivne. */
function mapTime(when: string, start: number, date?: string): number | null {
  const dtg = parseDtg(when);
  if (dtg) {
    const d = D_DAY.exec(when);
    return (date ? dtg.day - dayNo(date) : d ? signed(d[1], d[2]) : 0) * 1440 + dtg.min;
  }
  const d = D_ONLY.exec(when);
  if (d) return signed(d[1], d[2]) * 1440 + (d[3] ? +d[3] * 60 + +d[4] : start);
  return eventsInText(when, start)[0]?.start ?? null;
}

/** Kaardi aja asukoht Timeline’il minutites alguspäeva keskööst. `null`, kui aega ei leitud. */
export function lineTime(when: string, start: number, date?: string): number | null {
  const t = mapTime(when, start, date);
  return t === null ? null : Math.max(0, t);
}

/** Aeg kaardile: kui D-päev on teada, näidatakse nii D+n kui ajarühma; muidu ainult sisestatut. */
export function whenText(when: string, start: number, date?: string): string {
  if (!date) return when;
  const dtg = parseDtg(when), two = (n: number) => String(n).padStart(2, '0');
  if (dtg) {
    const n = dtg.day - dayNo(date);
    return D_DAY.test(when) ? when : `${n ? `D${n > 0 ? '+' : ''}${n}` : 'D'} ${when}`;
  }
  if (!D_ONLY.test(when)) return when;
  const t = mapTime(when, start, date)!, at = new Date((dayNo(date) + Math.floor(t / 1440)) * 864e5), min = ((t % 1440) + 1440) % 1440;
  return `${when.trim()} ${two(at.getUTCDate())}${two(Math.floor(min / 60))}${two(min % 60)}${MONTHS[at.getUTCMonth()]}${two(at.getUTCFullYear() % 100)}`;
}

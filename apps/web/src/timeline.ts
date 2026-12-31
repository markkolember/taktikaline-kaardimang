import { firesOf, lightAt, orderEvents, sunTimes, higherBrief, type Brief, type BriefTier, type Side } from '@tkm/engine';
import { info } from './help';
import { t } from './i18n';
import { codeHtml, sectionCode } from './labels';
import { esc, hhmm, triggerText, type LightInput } from './orderbook';
import type { TimeLine } from './timelines';

/**
 * Timeline kaardi all. Suletult on näha ainult kellaajad ja rõhutatult hetke kellaaeg; kolmnurk avab sündmused.
 * Sündmused tulevad käsust ise: Timeline’i tegevused, kellaajaga tuleülesanded ja kõik ajad käsu tekstist (ordertimes.ts).
 */
export interface TimelineData {
  sc: LightInput; /** Timeline’i pikkus; mängu ajal vähemalt nii pikk, kui lahing on kestnud. */ durationMin: number; sides: Side[]; /** Kas sündmused on lahti. */ open: boolean; /** Riba laius pikslites: selle järgi mahuvad sündmuste nimed üksteise kõrvale. */ width: number;
  briefs: Partial<Record<BriefTier, Brief>>;
  /** Mänguaeg sekundites, planeerimisel puudub. */
  now?: number;
  /** Rõhutatud kellaaeg minutites; puudub, kui algusaeg pole veel teada. */
  clock?: number;
  unitName: (id: string) => string;
  /** Kaardi ajajooned (timelines.ts). */
  lines?: TimeLine[];
}
/** `far` on käsust leitud aeg, mis jääb lahingust kaugele: see on riba servas ega venita kellaaegu kokku. */
interface Bar { start: number; end: number; text: string; title: string; far?: boolean; /** Kaardi ajajoon: Timeline’is katkendlik. */ line?: boolean }

/** Kattuvad tegevused lähevad eri ridadele; `size` on sündmuse laius koos nimega samades ühikutes kui `at`. */
function lanes(list: Bar[], at: (b: Bar) => number, size: (b: Bar) => number): Bar[][] {
  const out: { end: number; bars: Bar[] }[] = [];
  for (const b of [...list].sort((a, c) => a.start - c.start)) {
    const x = at(b), l = out.find((o) => o.end <= x);
    if (l) { l.bars.push(b); l.end = x + size(b); } else out.push({ end: x + size(b), bars: [b] });
  }
  return out.map((o) => o.bars);
}

/** Terve ööpäev: kellaajad, pime, hämar ja valge aeg mänguala asukohas ja kuul ning lahingu aeg selle peal. */
function dayHtml(d: TimelineData, mix: (l: number) => string): string {
  const at0 = { ...d.sc, startMin: 0 }, start = d.sc.startMin ?? 600, sun = sunTimes(d.sc), pct = (m: number) => `${((m / 1440) * 100).toFixed(2)}%`;
  const sky = Array.from({ length: 97 }, (_, i) => `${mix(lightAt(at0, Math.min(1439.9, i * 15) * 60))} ${pct(i * 15)}`).join();
  // üle kesköö kestev lahing jätkub riba algusest
  const end = start + Math.min(1440, d.durationMin), parts = end <= 1440 ? [[start, end]] : [[start, 1440], [0, end - 1440]];
  const names = [['dawn', 'tlDawn'], ['rise', 'tlRise'], ['set', 'tlSunset'], ['dusk', 'tlDusk']] as const;
  const text = names.filter(([k]) => sun[k] !== undefined).map(([k, l]) => `${t(l)} ${hhmm(sun[k]!)}`).join(' · ');
  return `<div class="tl-row day"><b>${esc(t('tlDay'))}</b><div><div class="tl-track" title="${esc(text)}" style="background:linear-gradient(90deg,${sky})">
    ${Array.from({ length: 12 }, (_, i) => `<span class="tick" style="left:${pct(i * 120)}">${hhmm(i * 120)}</span>`).join('')}
    ${names.filter(([k]) => sun[k] !== undefined).map(([k]) => `<i class="sun ${k}" style="left:${pct(sun[k]!)}"></i>`).join('')}
    ${parts.map(([a, b]) => `<span class="win" style="left:${pct(a)};width:max(3px,${pct(b - a)})"></span>`).join('')}
    ${d.now === undefined ? '' : `<i class="nowd" style="left:${pct((start + d.now / 60) % 1440)}"></i>`}</div><p class="small">${esc(text)}</p></div></div>`;
}

/** Ühe poole sündmused liikide kaupa. */
function eventRows(d: TimelineData, side: Side, start: number): [string, string, Bar[]][] {
  const own = d.briefs[side], adm = higherBrief(d.briefs, side).brief;
  const when = (a: number, b: number) => (b > a ? `${hhmm(a)}–${hhmm(b)}` : hhmm(a));
  const items = (b: Brief | undefined, indirect: boolean): Bar[] => (b?.timeline ?? []).filter((x) => x.indirect === indirect).map((x) => ({
    start: x.start, end: x.end, text: x.text || '…', title: `${when(x.start, x.end)} ${x.text}${x.who ? ` (${x.who})` : ''}` }));
  const found = (b: Brief | undefined): Bar[] => orderEvents(b, start).map((x) => {
    const text = `${x.unit ? `${d.unitName(x.unit)}: ` : ''}${x.text}`, slack = Math.max(60, d.durationMin);
    return { start: x.start, end: x.end, text, title: `${when(x.start, x.end)} ${text}`, far: x.start < start - 60 || x.end > start + d.durationMin + slack };
  });
  const fires: Bar[] = firesOf(d, side).flatMap((f) => (f.trigger.kind === 'time'
    ? [{ start: start + f.trigger.at, end: start + f.trigger.at, text: f.name, title: `${f.name}: ${triggerText(f, start)}. ${f.what}` }] : []));
  const lines = (up: boolean): Bar[] => (d.lines ?? []).filter((l) => l.side === side && l.up === up).map((l) => ({
    start: l.start, end: l.start, text: l.text, title: l.text, line: true, far: l.start < start - 60 || l.start > start + d.durationMin + Math.max(60, d.durationMin) }));
  return [['set', t('tlSet'), [...items(adm, false), ...found(adm), ...lines(true)]], ['own', t('tlOwn'), [...items(own, false), ...found(own), ...lines(false)]],
    ['ind', t('tlInd'), [...items(adm, true), ...items(own, true)]], ['fire', t('tlFire'), fires]];
}

const dayOf = (min: number) => Math.floor(min / 1440);
const dName = (day: number) => `D${day < 0 ? '' : '+'}${day}`;

export function timelineHtml(d: TimelineData): string {
  const start = d.sc.startMin ?? 600, both = d.sides.length > 1;
  // mängu juht näeb mõlema poole sündmusi: siis on kummalgi poolel üks rida
  const rows: [string, string, Bar[]][] = both ? d.sides.map((s) => [`side-${s}`, t(s === 'b' ? 'sideB' : 'sideR'), eventRows(d, s, start).flatMap((r) => r[2])]) : eventRows(d, d.sides[0], start);
  // kaardi ajajooned mitmel päeval: siis on riba päevade mõõtkavas ja iga sündmus oma õigel kohal
  const multi = rows.some((r) => r[2].some((b) => b.line && dayOf(b.start) !== dayOf(start)));
  if (multi) for (const r of rows) r[2] = r[2].map((b) => ({ ...b, far: false }));
  // vahemik: kogu mäng ja kõik sellest välja jäävad tegevused
  const all = rows.flatMap((r) => r[2]).filter((x) => !x.far);
  let from = Math.min(start, ...all.map((x) => x.start)), to = Math.max(start + d.durationMin, ...all.map((x) => x.end));
  if (multi) { from = dayOf(from) * 1440; to = (dayOf(to) + 1) * 1440; }
  const span = Math.max(1, to - from);
  const part = (m: number) => Math.max(0, Math.min(1, (m - from) / span)), pct = (m: number) => `${(part(m) * 100).toFixed(2)}%`;
  const mix = (l: number) => `rgb(${[[14, 214], [22, 226], [48, 232]].map(([a, b]) => Math.round(a + (b - a) * l)).join()})`;
  const samples = multi ? Math.min(200, Math.ceil(span / 180)) : 40;
  const sky = Array.from({ length: samples + 1 }, (_, i) => { const m = from + (span * i) / samples; return `${mix(lightAt(d.sc, (m - start) * 60))} ${+((i * 100) / samples).toFixed(2)}%`; }).join();
  const step = [5, 10, 15, 30, 60, 120, 240, 480].find((s) => span / s <= Math.max(4, Math.min(12, d.width / 52))) ?? 720;
  const ticks: number[] = [];
  if (!multi) for (let m = Math.ceil(from / step) * step; m <= to; m += step) ticks.push(m);
  // mitu päeva: päevade piirid (nii tihedalt, kui nimed mahuvad) ja laia päeva sees keskpäev
  const days = multi ? span / 1440 : 0, every = Math.max(1, Math.ceil(days / Math.max(1, Math.floor(d.width / 44))));
  const marks = multi
    ? Array.from({ length: Math.ceil(days / every) }, (_, i) => from + i * every * 1440).map((m) => `<span class="tick day" style="left:${pct(m)}">${dName(dayOf(m))}</span>`).join('')
      + (d.width / days >= 140 ? Array.from({ length: days }, (_, i) => from + i * 1440 + 720).map((m) => `<span class="tick" style="left:${pct(m)}">12:00</span>`).join('') : '')
    : ticks.map((m) => `<span class="tick" style="left:${pct(m)}">${hhmm(m)}</span>`).join('');
  const clock = d.clock === undefined ? '' : `<b class="tl-clock" style="left:clamp(0px, calc(${pct(d.clock)} - 27px), calc(100% - 54px))" title="${esc(t(d.now === undefined ? 'clockStart' : 'clockGame'))}">${hhmm(d.clock)}</b>`;
  const strip = `<div class="tl-row sky"><button id="tlToggle" class="tl-open" aria-expanded="${d.open}" title="${esc(t('tlToggle'))}">${codeHtml(sectionCode('tl'))}<span>${esc(t('timeline'))}</span></button>
    <div class="tl-track" style="background:linear-gradient(90deg,${sky})">${marks}${rows.flatMap((r) => r[2]).filter((b) => b.line && !b.far).map((b) => `<i class="tl-line" style="left:${pct(b.start)}" title="${esc(b.title)}"></i>`).join('')}${clock}</div></div>`;
  if (!d.open) return strip;

  // sündmused: nimi on riba peal või selle järel, terve tekst tuleb klõpsuga
  const short = (b: Bar) => { const at = hhmm(b.start), s = b.text.includes(at) ? b.text : `${at} ${b.text}`; return s.length > 34 ? `${s.slice(0, 33)}…` : s; };
  const px = (b: Bar) => Math.max(b.far ? 0 : (part(b.end) - part(b.start)) * d.width, short(b).length * 6.4 + 14);
  const at = (b: Bar) => Math.min(part(b.start) * d.width, Math.max(0, d.width - px(b)));
  const nowMin = d.now === undefined ? -Infinity : start + d.now / 60, next = Math.min(...all.filter((b) => b.start > nowMin).map((b) => b.start));
  const cls = (b: Bar) => `bar${b.far ? ' far' : ''}${b.line ? ' line' : ''}${d.now === undefined ? '' : b.end < nowMin ? ' past' : b.start === next ? ' next' : ''}`;
  const bar = (b: Bar) => `<button class="${cls(b)}" data-ev="${esc(b.title)}" style="left:${at(b).toFixed(0)}px;width:${px(b).toFixed(0)}px" title="${esc(b.title)}">${esc(short(b))}</button>`;
  const shown = rows.filter((r) => r[2].length);
  return `<div class="tl-box">${strip}
    ${shown.map(([k, label, list]) => `<div class="tl-row ${k}"><b>${esc(label)}</b><div class="tl-track">${lanes(list, at, px).map((l) => `<div class="lane">${l.map(bar).join('')}</div>`).join('')}</div></div>`).join('')}
    ${d.now === undefined ? '' : `<div class="tl-now"><i style="left:${pct(start + d.now / 60)}"></i></div>`}</div>
    ${shown.length ? '' : `<p class="small">${esc(t('tlNone'))}</p>`}<div class="tl-info">${info('sec.tl', t('timeline'))}</div>${dayHtml(d, mix)}`;
}

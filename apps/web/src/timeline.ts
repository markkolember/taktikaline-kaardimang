import { firesOf, lightAt, sunTimes, tiersOf, type Brief, type BriefTier, type Side } from '@tkm/engine';
import { t } from './i18n';
import { esc, hhmm, triggerText, type LightInput } from './orderbook';

/**
 * Ajagraafik kaardi all: taust näitab pimedat ja valget aega, read on määratud (admini), enda ja kaudsed tegevused
 * ning kellaajaga tuleülesanded. Mängu ajal näitab joon praegust hetke.
 */
export interface TimelineData {
  sc: LightInput; /** Ajagraafiku pikkus; mängu ajal vähemalt nii pikk, kui lahing on kestnud. */ durationMin: number; side: Side;
  briefs: Partial<Record<BriefTier, Brief>>;
  /** Mänguaeg sekundites, planeerimisel puudub. */
  now?: number;
}
interface Bar { start: number; end: number; text: string; title: string }

/** Kattuvad tegevused lähevad eri ridadele. */
function lanes(list: Bar[]): Bar[][] {
  const out: Bar[][] = [];
  for (const b of [...list].sort((a, c) => a.start - c.start)) {
    const l = out.find((x) => x.at(-1)!.end <= b.start);
    if (l) l.push(b); else out.push([b]);
  }
  return out;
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

export function timelineHtml(d: TimelineData): string {
  const start = d.sc.startMin ?? 600, [adm, own] = tiersOf(d.side).map((k) => d.briefs[k]);
  const items = (b: Brief | undefined, indirect: boolean): Bar[] => (b?.timeline ?? []).filter((x) => x.indirect === indirect).map((x) => ({
    start: x.start, end: Math.max(x.end, x.start + 1), text: x.text || '…', title: `${hhmm(x.start)}–${hhmm(x.end)} ${x.text}${x.who ? ` (${x.who})` : ''}` }));
  const fires: Bar[] = firesOf(d, d.side).flatMap((f) => (f.trigger.kind === 'time'
    ? [{ start: start + f.trigger.at, end: start + f.trigger.at + 2, text: f.name, title: `${f.name}: ${triggerText(f, start)}. ${f.what}` }] : []));
  const rows: [string, string, Bar[]][] = [
    ['set', t('tlSet'), items(adm, false)], ['own', t('tlOwn'), items(own, false)], ['ind', t('tlInd'), [...items(adm, true), ...items(own, true)]], ['fire', t('tlFire'), fires],
  ];
  // vahemik: kogu mäng ja kõik sellest välja jäävad tegevused
  const all = rows.flatMap((r) => r[2]);
  const from = Math.min(start, ...all.map((x) => x.start)), to = Math.max(start + d.durationMin, ...all.map((x) => x.end)), span = Math.max(1, to - from);
  const pct = (m: number) => `${(((m - from) / span) * 100).toFixed(2)}%`;
  const mix = (l: number) => `rgb(${[[14, 214], [22, 226], [48, 232]].map(([a, b]) => Math.round(a + (b - a) * l)).join()})`;
  const sky = Array.from({ length: 41 }, (_, i) => { const m = from + (span * i) / 40; return `${mix(lightAt(d.sc, (m - start) * 60))} ${i * 2.5}%`; }).join();
  const step = [5, 10, 15, 30, 60, 120, 240, 480].find((s) => span / s <= 12) ?? 720;
  const ticks: number[] = [];
  for (let m = Math.ceil(from / step) * step; m <= to; m += step) ticks.push(m);
  return `${dayHtml(d, mix)}<div class="tl-box"><div class="tl-row sky"><b>${esc(t('tlLight'))}</b><div class="tl-track" style="background:linear-gradient(90deg,${sky})">${ticks.map((m) => `<span class="tick" style="left:${pct(m)}">${hhmm(m)}</span>`).join('')}</div></div>
    ${rows.filter((r) => r[2].length || r[0] === 'set' || r[0] === 'own').map(([k, label, list]) => `<div class="tl-row ${k}"><b>${esc(label)}</b><div class="tl-track">${(lanes(list).length ? lanes(list) : [[]]).map((l) =>
      `<div class="lane">${l.map((b) => `<span class="bar" style="left:${pct(b.start)};width:max(6px,${pct(from + b.end - b.start)})" title="${esc(b.title)}">${esc(b.text)}</span>`).join('')}</div>`).join('')}</div></div>`).join('')}
    ${d.now === undefined ? '' : `<div class="tl-now"><i style="left:${pct(start + d.now / 60)}"></i></div>`}</div>`;
}

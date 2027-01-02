import { basePart, readPart, tiersOf, type BriefTier, type OrderPart, type Side } from '@tkm/engine';
import { t, type Key } from './i18n';
import { codeHtml, sectionCode } from './labels';
import { briefReadHtml, esc } from './orderbook';
import type { LngLat } from './plan';

/** Käskude arhiiv: nimekiri (kellaaeg ja mis osa muutus) ja vana versioon lugemiseks. Versioonid teeb server (orderlog.ts serveris). */
export interface OrderVersion { id: number; tier: BriefTier; part: OrderPart; at: number; by: string | null; now: boolean; empty: boolean }
export type OrderQuery = (id?: number) => Promise<{ list?: OrderVersion[]; data?: string | null }>;

/** Käsu osad menüüs: kõrgema ülema käsk, lahenduskäik ja minu käsk. */
export type Book = 'ord' | 'sol' | 'own';
export const bookOf = (v: Pick<OrderVersion, 'tier' | 'part'>): Book => (v.part === 'sol' ? 'sol' : v.tier.startsWith('a') || v.part.startsWith('up:') ? 'ord' : 'own');
const HIGHER: Partial<Record<OrderPart, string>> = { env: 'ordEnv', sit: 'ordSit', up: 'ordUp', bat: 'ordBat', time: 'ordBat', fire: 'ordBat', sup: 'ordSup', sig: 'ordSig' };
/** Osa tähis ja nimi samamoodi nagu menüüs. */
export function partName(v: Pick<OrderVersion, 'tier' | 'part'>): { code: string; name: string } {
  const book = bookOf(v), part = basePart(v.part), higher = book === 'ord' ? HIGHER[part] : undefined;
  if (part === 'order' || part === 'map') return { code: sectionCode(book), name: t(part === 'map' ? 'olMap' : 'olText') };
  if (part === 'sol') return { code: sectionCode('sol'), name: t('sec_sol') };
  const name = t(`sec_${higher && part !== 'time' && part !== 'fire' ? higher : part}` as Key);
  return { code: sectionCode(higher ?? part), name };
}

const COLORS: Record<string, string> = { b: 'var(--blue)', r: 'var(--red)', k: 'currentColor' };
/** Joonised ilma aluskaardita: kuju ja paigutus üksteise suhtes, põhi üleval. */
export function sketchSvg(marks: any[]): string {
  const all: LngLat[] = marks.flatMap((m) => (m.kind === 'graphic' ? m.coords : [m.pos]));
  if (!all.length) return '';
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), k = Math.cos((ys[0] * Math.PI) / 180), x0 = Math.min(...xs), y1 = Math.max(...ys);
  const size = Math.max((Math.max(...xs) - x0) * k, y1 - Math.min(...ys), 1e-5), W = 460;
  const at = (p: LngLat) => [10 + ((p[0] - x0) * k * W) / size, 14 + ((y1 - p[1]) * W) / size].map((n) => Math.round(n * 10) / 10);
  const h = Math.ceil(28 + ((y1 - Math.min(...ys)) * W) / size);
  return `<svg class="olmap" viewBox="0 0 ${W + 20} ${h}" role="img" aria-label="${esc(t('olSketch'))}">${marks.map((m) => {
    const pts: LngLat[] = m.kind === 'graphic' ? m.coords : [m.pos], c = COLORS[m.kind === 'graphic' ? m.color : m.aff === 'H' ? 'r' : 'b'] ?? 'currentColor', [x, y] = at(pts[0]);
    const label = m.kind === 'graphic' ? m.label : m.designation;
    return `${pts.length > 1 ? `<polyline points="${pts.map((p) => at(p).join()).join(' ')}" fill="none" stroke="${c}" stroke-width="2"/>` : `<circle cx="${x}" cy="${y}" r="4" fill="${c}"/>`}${label ? `<text x="${x + 6}" y="${y - 4}" fill="${c}" font-size="12">${esc(label)}</text>` : ''}`;
  }).join('')}</svg>`;
}

export interface LogHost {
  dialog(html: string): HTMLDialogElement;
  date(ms: number): string;
  /** Üksuse nimi ülesannete juures ja joonise liigi nimi. */
  unit(id: string): string;
  mark(m: any): string;
  fail(e: unknown): void;
}

export function versionHtml(v: OrderVersion, data: string, host: Pick<LogHost, 'unit' | 'mark'>): string {
  if (!data) return `<p class="small">${esc(t('olEmpty'))}</p>`;
  const { brief, marks } = readPart(data);
  // ise kirjutatud ülema käsk on poole enda kihis, aga loetakse nagu ülema käsku
  if (basePart(v.part) !== 'map') return briefReadHtml([[v.part.startsWith('up:') ? (v.tier === 'b' ? 'ab' : 'ar') : v.tier, brief]], host.unit);
  return `${sketchSvg(marks)}<ul>${marks.map((m) => `<li>${esc([host.mark(m), m.kind === 'graphic' ? m.label : m.designation].filter(Boolean).join(': '))}${m.by ? ` · ${esc(m.by)}` : ''}</li>`).join('')}</ul>`;
}

export async function openOrderLog(ask: OrderQuery, side: Side, start: Book, shared: boolean, host: LogHost) {
  let list: OrderVersion[];
  try { list = ((await ask()).list ?? []).filter((v) => tiersOf(side).includes(v.tier)); } catch (e) { return host.fail(e); }
  let book: Book = start;
  const dlg = host.dialog(`<div id="olBody"></div><div class="row"><button data-x class="on">${esc(t('close'))}</button></div>`), box = dlg.querySelector<HTMLElement>('#olBody')!;
  dlg.classList.add('orderlog');
  const showList = () => {
    const rows = list.filter((v) => bookOf(v) === book);
    box.innerHTML = `<h2>${esc(t('olTitle'))}</h2><p class="small">${esc(t(shared ? 'olHelpOp' : 'olHelp'))}</p>
      <div class="row">${(['ord', 'sol', 'own'] as Book[]).map((k) => `<button data-olb="${k}" class="${k === book ? 'on' : ''}">${codeHtml(sectionCode(k))}${esc(t(`ol_${k}`))}</button>`).join('')}</div>
      ${rows.length ? `<table>${rows.map((v) => { const n = partName(v); return `<tr class="${v.now ? 'cur' : ''}"><td>${esc(host.date(v.at))}</td><td>${codeHtml(n.code)}${esc(n.name)}<br><span class="small">${esc([v.now ? t('olNow') : '', v.by === null ? t('olFirst') : v.by.split('@')[0], v.empty ? t('olCleared') : ''].filter(Boolean).join(' · '))}</span></td><td><button data-olv="${v.id}">${esc(t('openBtn'))}</button></td></tr>`; }).join('')}</table>` : `<p>${esc(t('olNone'))}</p>`}`;
  };
  box.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.olb) { book = b.dataset.olb as Book; return showList(); }
    if (b.dataset.olback !== undefined) return showList();
    const v = list.find((x) => x.id === Number(b.dataset.olv));
    if (!v) return;
    b.disabled = true;
    try {
      const { data } = await ask(v.id), n = partName(v);
      // vahepeal jätkas sama inimene sama osa kirjutamist ja versioon asendus
      if (data === null || data === undefined) throw new Error('noPlan');
      box.innerHTML = `<div class="row"><button data-olback>‹ ${esc(t('olBack'))}</button></div><h2>${codeHtml(n.code)}${esc(n.name)}</h2><p class="small">${esc(host.date(v.at))}${v.now ? ` · ${esc(t('olNow'))}` : ''}</p><div class="oltext">${versionHtml(v, data, host)}</div>`;
    } catch (err) { b.disabled = false; host.fail(err); }
  };
  showList();
}

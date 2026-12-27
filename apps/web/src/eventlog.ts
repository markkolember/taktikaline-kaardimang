/**
 * KIHT: FRONTEND (ainult kuvamine). Sündmuste logi kaardi all vasakus servas: jääb alles, on keritav ja selle päises jookseb
 * kaotuste arvestus. Oma kaotused tulevad serverist täpselt (SideView.tally); vastase omadest on teada ainult see, mida nähti.
 */
import type { GameEvent, Side, SideView } from '@tkm/engine';
import { t } from './i18n';

type Esc = (s: unknown) => string;

/** Kaotuste rida. Admin näeb mõlema poole täpseid arve. */
export function tallyHtml(v: SideView, reports: GameEvent[], esc: Esc): string {
  const row = (s: Side, label: string) => {
    const x = v.tally?.[s];
    return x ? `<span class="${s}" title="${esc(t('tallyH'))}">${esc(label)} <b>${x.menLost}</b>/${x.men} ${esc(t('tallyMen'))}, <b>${x.unitsLost}</b>/${x.units} ${esc(t('tallyUnits'))}</span>` : '';
  };
  if (v.all) return row('b', t('sideB')) + row('r', t('sideR'));
  const seen = reports.filter((e) => e.code === 'killed' && (!e.to || e.to === v.side)).length, foe: Side = v.side === 'b' ? 'r' : 'b';
  return row(v.side, t('tallyOwn')) + `<span class="${foe}" title="${esc(t('tallyFoeH'))}">${esc(t('tallyFoe'))} <b>${seen}</b> ${esc(t('tallySeen'))}</span>`;
}

export interface LogState { view: SideView; reports: GameEvent[]; open: boolean }
let shown = '';
/** Loob logi või uuendab seda. Kerimise koht jääb paigale, kui mängija loeb vanemaid ridu; muidu on näha viimane. */
export function renderEventLog(host: HTMLElement, s: LogState | null, row: (e: GameEvent) => string, on: { open: () => void; pick: (n: number) => void }, esc: Esc) {
  let el = document.getElementById('radio');
  if (!s) { el?.remove(); shown = ''; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'radio';
    el.innerHTML = '<button type="button" class="rhead"></button><div class="rtally"></div><div class="rlist" tabindex="0" role="log"></div>';
    el.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (b?.classList.contains('rhead')) on.open(); else if (b?.dataset.ev) on.pick(+b.dataset.ev);
    };
    host.appendChild(el);
    shown = '';
  }
  const [head, tally, list] = [...el.children] as HTMLElement[];
  const sums = tallyHtml(s.view, s.reports, esc);
  if (tally.innerHTML !== sums) tally.innerHTML = sums;
  const key = [s.open, s.reports.length, s.reports.at(-1)?.n, s.reports[0]?.n, t('sec_rep')].join();
  if (key === shown) return;
  shown = key;
  el.classList.toggle('open', s.open);
  head.setAttribute('aria-expanded', String(s.open));
  head.innerHTML = `<i></i>${esc(t('sec_rep'))} <small>${s.reports.length}</small>`;
  const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 24 || !list.childElementCount, top = list.scrollTop;
  // kinnisena on näha ainult viimane sündmus
  list.innerHTML = (s.open ? s.reports : s.reports.slice(-1)).map(row).join('');
  // tühi loend ei võta kaardilt ruumi
  list.hidden = !s.reports.length;
  list.scrollTop = stick ? list.scrollHeight : top;
}

/**
 * KIHT: FRONTEND (ainult kuvamine). Ettekannete läbipaistev aken kaardi vasakus servas: jääb alles, on keritav, muudetava
 * laiuse ja kõrgusega (parem serv, ülaserv ja nende nurk) ning selle päises jookseb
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

export interface LogBox { w: number; h: number }
export interface LogState { view: SideView; reports: GameEvent[]; open: boolean; /** Kasutaja valitud suurus. */ box: LogBox | null }
export const LOG_MIN: LogBox = { w: 220, h: 96 };
let shown = '';
/** Loob logi või uuendab seda. Kerimise koht jääb paigale, kui mängija loeb vanemaid ridu; muidu on näha viimane. */
export function renderEventLog(host: HTMLElement, s: LogState | null, row: (e: GameEvent) => string, on: { open: () => void; pick: (n: number) => void; size: (b: LogBox) => void }, esc: Esc) {
  let el = document.getElementById('radio');
  if (!s) { el?.remove(); shown = ''; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'radio';
    el.innerHTML = '<button type="button" class="rhead"></button><div class="rtally"></div><div class="rlist" tabindex="0" role="log"></div>' + ['e', 'n', 'ne'].map((k) => `<div class="rz ${k}" data-rz="${k}" title="${esc(t('repSize'))}"></div>`).join('');
    el.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (b?.classList.contains('rhead')) on.open(); else if (b?.dataset.ev) on.pick(+b.dataset.ev);
    };
    resizable(el, on.size);
    host.appendChild(el);
    shown = '';
  }
  if (!el.dataset.drag) { el.style.width = s.open && s.box ? `${s.box.w}px` : ''; el.style.height = s.open && s.box ? `${s.box.h}px` : ''; }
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

/** Servast või nurgast lohistades muutub akna suurus; vasak alumine nurk jääb paigale. Suurim suurus tuleb kujundusest (style.css). */
function resizable(el: HTMLElement, done: (b: LogBox) => void) {
  el.addEventListener('pointerdown', (e) => {
    const g = (e.target as HTMLElement).closest<HTMLElement>('[data-rz]');
    if (!g) return;
    e.preventDefault(); g.setPointerCapture(e.pointerId);
    const k = g.dataset.rz!, r = el.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    el.dataset.drag = '1';
    const move = (m: PointerEvent) => {
      if (k.includes('e')) el.style.width = `${Math.max(LOG_MIN.w, r.width + m.clientX - x)}px`;
      if (k.includes('n')) el.style.height = `${Math.max(LOG_MIN.h, r.height + y - m.clientY)}px`;
    };
    const end = () => {
      g.removeEventListener('pointermove', move); delete el.dataset.drag;
      const b = el.getBoundingClientRect();
      done({ w: Math.round(b.width), h: Math.round(b.height) });
    };
    g.addEventListener('pointermove', move); g.addEventListener('lostpointercapture', end, { once: true });
  });
}

/**
 * KIHT: FRONTEND. Abiline ribal kaardi all: avaneb ja sulgub nupust „Abiline“ ning ütleb, millega järgmisena tegeleda. Lahingu vihjed arvutab
 * mängumootor (advisor.ts) ja saadab server ainult sellele mängijale, kelle üksusi need puudutavad; ülejäänud sammud on failis nextstep.ts.
 * Siin on ainult näitamine ja nupp, mis peidab sama soovituse mõneks ajaks.
 */
import type { Advice } from '@tkm/engine';
import { morph } from './morph';
import { t, type Key } from './i18n';
import type { NextItem } from './nextstep';

/** Nii kauaks (mängu sekundites) jääb "Selge" vajutusega vihje peitu. Planeerimisel aeg ei käi ja vahele jäetud samm jääb peitu. */
const HIDE = 600;
let hidden = new Map<string, number>(), game = '';

type Esc = (s: string) => string;
/** Kõik ühes järjekorras: esimene on see, millega järgmisena tegeleda. */
export interface AssistState {
  /** Mille kohta soovitused käivad (plaan või mäng): uue korral tulevad peidetud soovitused tagasi. */
  code: string;
  t: number;
  /** Mängumootori vihjed lahingus. */
  advice: Advice[];
  items: NextItem[];
  /** Planeerimisel: mida mängu alustamiseks veel vaja on (null = praegu mängu ei alustata). */
  todo: NextItem[] | null;
}
interface Row { key: string; text: string; warn: boolean; go: '' | 'show' | 'unit' | 'start'; ok: Key | null; unit?: string; item?: NextItem }

const fill = (k: Key, v: Record<string, string | number> = {}) => t(k).replace(/\{(\w+)\}/g, (_m, x) => String(v[x] ?? ''));
function adviceText(a: Advice): string {
  const v: Record<string, string> = Object.fromEntries(Object.entries(a.p).map(([k, x]) => [k, String(x)]));
  // lühendid (MT-LB, CV90) jäävad suurte tähtedega
  if (v.type) { const n = t(`ut_${v.type}` as Key); v.type = /[A-ZÕÄÖÜ]{2}/.test(n) ? n : n.toLowerCase(); }
  if (v.dir) v.dir = t(`dir_${v.dir}` as Key);
  if (v.dist) v.dist = +v.dist >= 1000 ? `${(+v.dist / 1000).toLocaleString('et')} km` : `${v.dist} m`;
  const s = fill(`adv_${a.code}` as Key, v);
  return +a.p.more ? `${s} ${t('advMore').replace('{n}', String(a.p.more))}` : s;
}
const itemRow = (x: NextItem): Row => ({ key: x.id, text: fill(x.text, x.v), warn: !!x.warn, go: x.start ? 'start' : x.where ? 'show' : x.unit ? 'unit' : '', ok: x.skip ? 'nxSkip' : null, unit: x.unit, item: x });

function rows(s: AssistState): Row[] {
  if (s.code !== game) { game = s.code; hidden = new Map(); }
  const list: Row[] = [
    ...(s.todo ?? []).map(itemRow),
    ...s.advice.map((a): Row => ({ key: a.id, text: adviceText(a), warn: a.warn, go: a.unit ? 'unit' : '', ok: 'advOk', unit: a.unit })),
    ...s.items.map(itemRow),
  ];
  return list.filter((r) => (hidden.get(r.key) ?? -Infinity) < s.t);
}
/** Kas kinnisel Abilisel on lahingus kiireloomuline vihje: siis on nupul punkt. */
export const assistUrgent = (s: AssistState) => !!s.advice.length && rows(s).some((r) => r.warn);

export function renderAssist(s: AssistState | null, esc: Esc, on: { go: (x: { item?: NextItem; unit?: string }) => void; close: () => void }) {
  let el = document.getElementById('advice');
  if (!s) { el?.remove(); return; }
  if (!el) { el = document.createElement('section'); el.id = 'advice'; document.getElementById('battle')!.appendChild(el); }
  el.setAttribute('aria-label', t('assist'));
  const list = rows(s), need = s.todo?.length ?? 0, plan = !!s.todo;
  const button = (r: Row) => (r.go ? `<button data-go="${esc(r.key)}">${esc(t(r.go === 'start' ? 'startGame' : 'guideShow'))}</button>` : '');
  const row = (r: Row, first: boolean) => `<div class="adv ${r.warn ? 'warn' : ''} ${first ? 'next' : ''}" data-id="${esc(r.key)}"><button class="tx" ${r.go ? `data-go="${esc(r.key)}"` : 'disabled'}>${esc(r.text)}</button>${button(r)}${r.ok ? `<button data-ok="${esc(r.key)}">${esc(t(plan ? r.ok : 'advOk'))}</button>` : ''}</div>`;
  const first = list[0], rest = list.slice(1, plan ? undefined : 3);
  morph(el, `<header><b>${esc(t('nxNext'))}</b><button data-off title="${esc(t('assistOff'))}" aria-label="${esc(t('assistOff'))}">✕</button></header>
    ${first ? row(first, true) : `<div class="adv next" data-id="calm"><button class="tx" disabled>${esc(t('nxCalm'))}</button></div>`}
    ${plan ? `<div class="todo"><b class="${need ? '' : 'ok'}">${esc(need ? fill('nxTodo', { n: need }) : t('nxReady'))}</b>${need
      ? `<ol>${s.todo!.map((x) => `<li>${x.where || x.unit ? `<button data-go="${esc(x.id)}">${esc(fill(x.text, x.v))}</button>` : `<span>${esc(fill(x.text, x.v))}</span>`}</li>`).join('')}</ol>`
      : `${first?.go === 'start' ? '' : `<button data-go="start" class="on">${esc(t('startGame'))}</button>`}${rest.some((r) => r.go !== 'start') ? `<ol>${rest.filter((r) => r.go !== 'start').map((r) => `<li><button data-go="${esc(r.key)}">${esc(r.text)}</button></li>`).join('')}</ol>` : ''}`}</div>` : rest.map((r) => row(r, false)).join('')}`);
  el.onclick = (ev) => {
    const b = (ev.target as Element).closest('button');
    ev.stopPropagation();
    if (!b) return;
    if (b.dataset.off !== undefined) return on.close();
    if (b.dataset.go !== undefined) { const r = list.find((x) => x.key === b.dataset.go); if (r) on.go(r); }
    if (b.dataset.ok) { hidden.set(b.dataset.ok, plan ? Infinity : s.t + HIDE); renderAssist(s, esc, on); }
  };
}

/**
 * KIHT: FRONTEND. Abilise vihjete kast lahingu ribal kaardi all. Vihjed arvutab mängumootor (advisor.ts) ja saadab server ainult sellele
 * mängijale, kelle üksusi need puudutavad. Siin on ainult näitamine ja "Selge", mis peidab sama vihje mõneks ajaks.
 */
import type { Advice } from '@tkm/engine';
import { morph } from './morph';
import { t, type Key } from './i18n';

/** Nii kauaks (mängu sekundites) jääb "Selge" vajutusega vihje peitu. */
const HIDE = 600;
let hidden = new Map<string, number>(), game = '';

function text(a: Advice): string {
  const v: Record<string, string> = Object.fromEntries(Object.entries(a.p).map(([k, x]) => [k, String(x)]));
  // lühendid (MT-LB, CV90) jäävad suurte tähtedega
  if (v.type) { const n = t(`ut_${v.type}` as Key); v.type = /[A-ZÕÄÖÜ]{2}/.test(n) ? n : n.toLowerCase(); }
  if (v.dir) v.dir = t(`dir_${v.dir}` as Key);
  if (v.dist) v.dist = +v.dist >= 1000 ? `${(+v.dist / 1000).toLocaleString('et')} km` : `${v.dist} m`;
  const s = t(`adv_${a.code}` as Key).replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '');
  return +a.p.more ? `${s} ${t('advMore').replace('{n}', String(a.p.more))}` : s;
}

export function renderAdvice(o: { on: boolean; list: Advice[]; t: number; code: string; esc: (s: string) => string; pick: (unit: string) => void; off: () => void }) {
  let el = document.getElementById('advice');
  if (o.code !== game) { game = o.code; hidden = new Map(); }
  const show = o.on ? o.list.filter((a) => (hidden.get(a.id) ?? -Infinity) < o.t) : [];
  if (!show.length) { el?.remove(); return; }
  if (!el) { el = document.createElement('section'); el.id = 'advice'; document.getElementById('battle')!.appendChild(el); }
  el.setAttribute('aria-label', t('assist'));
  morph(el, `<header><b>${o.esc(t('assist'))}</b><button data-off title="${o.esc(t('assistOff'))}" aria-label="${o.esc(t('assistOff'))}">✕</button></header>
    ${show.slice(0, 3).map((a) => `<div class="adv ${a.warn ? 'warn' : ''}"><button class="tx" ${a.unit ? `data-u="${o.esc(a.unit)}"` : 'disabled'}>${o.esc(text(a))}</button><button data-ok="${o.esc(a.id)}">${o.esc(t('advOk'))}</button></div>`).join('')}`);
  el.onclick = (ev) => {
    const b = (ev.target as Element).closest('button');
    ev.stopPropagation();
    if (!b) return;
    if (b.dataset.off !== undefined) return o.off();
    if (b.dataset.u) o.pick(b.dataset.u);
    if (b.dataset.ok) { hidden.set(b.dataset.ok, o.t + HIDE); renderAdvice(o); }
  };
}

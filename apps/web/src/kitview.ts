/**
 * KIHT: FRONTEND. Üksuse varustuse näitamine ja muutmine: masinad, relvad, laskekaugus (vähim, optimaalne, maksimaalne)
 * ja mõju raadius sihtmärgi kaitse järgi (varjeta, varjes, kaevunult, soomuse taga). Andmete kuju: mängumootori equipment.ts.
 */
import { COVER_KEYS, KIT_CATALOG, KIT_LIMITS, type Kit, type KitItem, type KitKind, type Side } from '@tkm/engine';
import { t, type Key } from './i18n';
import { info } from './help';

type Esc = (s: unknown) => string;
const effText = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v === 0 ? t('effHit') : `${v} m`);

/** Ühe rea lühike kokkuvõte: "2× Carl-Gustaf · 15–300–1000 m". */
export const kitLine = (i: KitItem) => `${i.n}× ${i.name}${i.rng ? ` · ${i.rng.join('–')} m` : ''}`;

/** Lugemiseks: tabel masinatest ja relvadest koos kauguste ja mõjuga. */
export function kitTableHtml(k: { veh: KitItem[]; wpn: KitItem[]; note?: string }, esc: Esc): string {
  const rows = (kind: KitKind, list: KitItem[]) => list.length ? `<h5>${esc(t(kind === 'veh' ? 'kitVeh' : 'kitWpn'))}</h5>${list.map((i) => `<details class="kitr"><summary>${esc(kitLine(i))}</summary>
    ${i.rng ? `<div class="kitg"><span>${esc(t('rngMin'))}</span><span>${esc(t('rngOpt'))}</span><span>${esc(t('rngMax'))}</span>${i.rng.map((v) => `<b>${v} m</b>`).join('')}</div>` : ''}
    ${i.eff ? `<div class="kitg four">${COVER_KEYS.map((c) => `<span>${esc(t(`eff_${c}` as Key))}</span>`).join('')}${i.eff.map((v) => `<b>${esc(effText(v))}</b>`).join('')}</div>` : ''}
    ${i.cap ? `<p class="small">${esc(i.cap)}</p>` : ''}</details>`).join('')}` : '';
  const body = rows('veh', k.veh) + rows('wpn', k.wpn) + (k.note ? `<p class="small">${esc(k.note)}</p>` : '');
  return body || `<p class="small">${esc(t('kitNone'))}</p>`;
}

/** Muutmiseks (struktuuri redaktor). Väljad kannavad data-kit, data-i ja data-f; muutused loeb readKitField. */
export function kitEditHtml(k: Kit, side: Side, esc: Esc, open: Set<string>, picked: Record<KitKind, string>): string {
  const num = (kind: KitKind, i: number, f: string, v: number | null | undefined, ph = '') =>
    `<input type="number" min="0" max="${KIT_LIMITS.m}" data-kit="${kind}" data-i="${i}" data-f="${f}" value="${v ?? ''}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
  const list = (kind: KitKind) => {
    const items = k[kind], cat = KIT_CATALOG.filter((d) => d.kind === kind).sort((a, b) => Number(a.side && a.side !== side) - Number(b.side && b.side !== side));
    return `<h5>${esc(t(kind === 'veh' ? 'kitVeh' : 'kitWpn'))}</h5>
      ${items.map((it, i) => `<details class="kitr" data-open="${kind}${i}" ${open.has(`${kind}${i}`) ? 'open' : ''}><summary>${esc(kitLine(it))}</summary>
        <div class="kitrow"><input data-kit="${kind}" data-i="${i}" data-f="name" maxlength="${KIT_LIMITS.name}" value="${esc(it.name)}" aria-label="${esc(t('oeName'))}">
          <input type="number" min="1" max="${KIT_LIMITS.n}" data-kit="${kind}" data-i="${i}" data-f="n" value="${it.n}" aria-label="${esc(t('kitN'))}" title="${esc(t('kitN'))}">
          <button data-kitdel="${kind}" data-i="${i}" aria-label="${esc(t('del'))}" title="${esc(t('del'))}">✕</button></div>
        <label>${esc(t('kitRng'))}${info('kitRng')}</label>
        <div class="kitg">${(['rngMin', 'rngOpt', 'rngMax'] as const).map((x) => `<span>${esc(t(x))}</span>`).join('')}${[0, 1, 2].map((j) => num(kind, i, `rng${j}`, it.rng?.[j])).join('')}</div>
        <label>${esc(t('kitEff'))}${info('kitEff')}</label>
        <div class="kitg four">${COVER_KEYS.map((c) => `<span>${esc(t(`eff_${c}` as Key))}</span>`).join('')}${[0, 1, 2, 3].map((j) => num(kind, i, `eff${j}`, it.eff?.[j], '–')).join('')}</div>
        <p class="small">${esc(t('kitEffHelp'))}</p>
        <label>${esc(t('kitCap'))}${info('kitCap')}</label><textarea data-kit="${kind}" data-i="${i}" data-f="cap" maxlength="${KIT_LIMITS.cap}" rows="2">${esc(it.cap)}</textarea>
      </details>`).join('')}
      ${items.length < KIT_LIMITS.items ? `<div class="kitrow"><select data-kitpick="${kind}" aria-label="${esc(t('kitAdd'))}"><option value="">${esc(t('kitOwn'))}</option>${cat.map((d) => `<option value="${d.key}" ${picked[kind] === d.key ? 'selected' : ''}>${esc(d.name)}${d.side && d.side !== side ? ` (${esc(t('kitFoe'))})` : ''}</option>`).join('')}</select>
        <button data-kitadd="${kind}">+ ${esc(t('kitAdd'))}</button></div>` : ''}`;
  };
  return `${list('veh')}${list('wpn')}<label>${esc(t('kitNote'))}${info('kitNote')}</label><textarea data-kit="note" data-f="note" maxlength="${KIT_LIMITS.note}" rows="2">${esc(k.note)}</textarea>
    <p class="small">${esc(t('kitApprox'))}</p>`;
}

/** Kirjutab ühe muudetud välja varustusse. Tagastab false, kui väli polnud varustuse oma. */
export function readKitField(k: Kit, el: HTMLInputElement | HTMLTextAreaElement): boolean {
  const kind = el.dataset.kit, f = el.dataset.f;
  if (!kind || !f) return false;
  if (kind === 'note') { k.note = el.value.slice(0, KIT_LIMITS.note); return true; }
  const it = k[kind as KitKind]?.[+el.dataset.i!];
  if (!it) return false;
  const v = el.value.trim(), m = v === '' ? null : Math.max(0, Math.min(KIT_LIMITS.m, Math.round(+v) || 0));
  if (f === 'name') { if (v) it.name = v.slice(0, KIT_LIMITS.name); }
  else if (f === 'n') it.n = Math.max(1, Math.min(KIT_LIMITS.n, m ?? 1));
  else if (f === 'cap') it.cap = v.slice(0, KIT_LIMITS.cap);
  else if (f.startsWith('rng')) { const r = it.rng ?? [0, 0, 0]; r[+f.slice(3)] = m ?? 0; it.rng = r; }
  else if (f.startsWith('eff')) { const e = it.eff ?? [null, null, null, null]; e[+f.slice(3)] = m; it.eff = e; }
  else return false;
  return true;
}

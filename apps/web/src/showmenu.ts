/**
 * KIHT: FRONTEND. Kaks läbikumavat menüüd kaardil kompassist paremal, „Omad kaardil“ ja „VA kaardil“ (planeerimisel, mängus ja järelarutelus):
 * millised tasemed ja joonised on kaardil näha ning omade puhul ka kelle üksusi näidatakse. Valikud on seadetes (kasutaja kontol).
 * Vastase osa ainult peidab: see, mida server mängijale ei saada, ei tule siit ka nähtavale.
 */
import { chain, type OrgNode, type Side } from '@tkm/engine';
import { SHOW_KEYS, type ShowKey } from './aggregate';
import { foeStartOn } from './foestart';
import { info } from './help';
import { t } from './i18n';
import { codeHtml, sectionCode } from './labels';
import type { Section } from './panels';
import type { Settings } from './settings';

/** Kelle üksusi näidatakse: ainult minu üksus, minu üksus ja alluvad, või kõik omad. */
export const WHO_KEYS = ['me', 'sub', 'all'] as const;
export type WhoKey = (typeof WHO_KEYS)[number];
/** Vastase kihid: samad mis omadel (eesmärgid on ühised), lisaks viimati nähtud kohad ja kuuldud hääled. */
export const ENEMY_KEYS = ['sqd', 'plt', 'coy', 'contacts', 'sounds', 'works', 'tasks', 'graphics'] as const;
export type EnemyKey = (typeof ENEMY_KEYS)[number];

function showSections(s: Settings, me: OrgNode | null, esc: (x: unknown) => string): Section[] {
  // vastane on alati teine pool: punasena mängides on roodud omade all
  const own: Side = me?.side ?? 'b';
  const box = (attr: string, k: ShowKey | EnemyKey, on: boolean, side: Side) => `<label class="chk"><input type="checkbox" ${attr}="${k}" ${on ? 'checked' : ''}> ${esc(t(k === 'coy' && side === 'r' ? 'show_coy_r' : `show_${k}`))}</label>`;
  return [
    { id: 'showF', title: t('sec_showF'), body: `
      ${me ? `<div class="chips" role="group">${WHO_KEYS.map((k) => `<button data-who="${k}" class="${s.who === k ? 'on' : ''}">${esc(t(`who_${k}`))}</button>`).join('')}</div><p class="small">${esc(t('whoHelp').replace('{n}', me.name))}</p>` : ''}
      ${SHOW_KEYS.map((k) => box('data-showf', k, s.show[k], own)).join('')}<p class="small">${esc(t('showHelp'))}</p>` },
    { id: 'showH', title: t('sec_showH'), body: `${ENEMY_KEYS.map((k) => box('data-showh', k, s.showE[k], own === 'b' ? 'r' : 'b')).join('')}<p class="small">${esc(t('showHelpE'))}</p>` },
  ];
}

/** Lahti olev menüü. Korraga on lahti üks, et kaarti jääks rohkem näha; avaneb klõpsuga ja sulgub teise klõpsuga. */
let opened: string | null = null;
/** Joonistab menüüd kaardi peale; `foeStart` lisab nende järele lüliti „VA algpositsioon“ (foestart.ts). `change` kutsutakse, kui kasutaja muutis mõnda valikut. */
export function renderShowMenus(host: HTMLElement, s: Settings, me: OrgNode | null, esc: (x: unknown) => string, change: () => void, foeStart?: () => void) {
  let el = document.getElementById('mapshow');
  if (!el) { el = document.createElement('div'); el.id = 'mapshow'; host.appendChild(el); }
  // kursori all: kogu nimi suurelt rea all, et naabrid jääksid näha
  const big = (id: string, title: string) => `<span class="big" aria-hidden="true">${codeHtml(sectionCode(id))}${esc(title)}</span>`;
  const box = el, list = showSections(s, me, esc), scroll = box.querySelector('.msb')?.scrollTop ?? 0, now = list.find((x) => x.id === opened);
  box.innerHTML = `<div class="mst${me?.side === 'r' ? ' own-r' : ''}">${list.map((x) => `<div class="msh ${x.id}${x === now ? ' on' : ''}"><button type="button" data-ms="${x.id}" aria-expanded="${x === now}">${codeHtml(sectionCode(x.id))}<span class="tt">${esc(x.title.split(' ')[0])}<em> ${esc(x.title.split(' ').slice(1).join(' '))}</em></span></button>${info(`sec.${x.id}`, x.title)}${big(x.id, x.title)}</div>`).join('')}${foeStart ? `<div class="msh fs"><button type="button" data-foestart class="${foeStartOn() ? 'on' : ''}" aria-pressed="${foeStartOn()}" aria-label="${esc(t('foeStart'))}" title="${esc(t('foeStartH'))}">${codeHtml(sectionCode('foeStart'))}<span class="tt"><span class="l">${esc(t('foeStart'))}</span><span class="s">${esc(t('foeStartS'))}</span></span></button>${info('sec.foeStart', t('foeStart'))}${big('foeStart', t('foeStart'))}</div>` : ''}</div>${now ? `<div class="msb">${now.body}</div>` : ''}`;
  if (now) box.querySelector('.msb')!.scrollTop = scroll;
  const again = () => renderShowMenus(host, s, me, esc, change, foeStart);
  box.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ms],[data-who],[data-foestart]');
    if (b?.dataset.foestart !== undefined) { foeStart?.(); again(); return box.querySelector<HTMLElement>('[data-foestart]')?.focus(); }
    if (b?.dataset.ms) { opened = opened === b.dataset.ms ? null : b.dataset.ms; again(); box.querySelector<HTMLElement>(`[data-ms=${b.dataset.ms}]`)?.focus(); } else if (b && showChange(b, s)) change();
  };
  box.onchange = (e) => { if (showChange(e.target as HTMLElement, s)) change(); };
}

/** Muudab seadet vajutatud nupu või linnukese järgi. Tagastab, kas see kuulus siia. */
function showChange(el: HTMLElement, s: Settings): boolean {
  const d = el.dataset, on = (el as HTMLInputElement).checked;
  if (d.who) s.who = WHO_KEYS.find((k) => k === d.who) ?? 'all';
  else if (d.showf) s.show[d.showf as ShowKey] = on;
  else if (d.showh) s.showE[d.showh as EnemyKey] = on;
  else return false;
  return true;
}

/** Omad üksused valitud ringi järgi. `me` on struktuurisõlm, mida kasutaja juhib; ilma selleta näidatakse kõiki. */
export function ownScope<T extends { org?: string }>(units: T[], who: WhoKey, me: OrgNode | null, org: OrgNode[]): T[] {
  if (!me || who === 'all') return units;
  return units.filter((u) => chain(org, u.org).includes(me.id));
}

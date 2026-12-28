/**
 * KIHT: FRONTEND. Üksuse menüü kaardil: klõps ikoonil avab selle, mida üksusega teha saab, kolmes rühmas – planeerimine,
 * taktika ja haldus. Siin on ainult vorm; mida nupp teeb, otsustab main.ts (data-o = käsk, data-ms = missioon, data-um = muu tegevus,
 * data-qg = joonistamise tööriist, data-qf = vastase oletatav löök).
 */
import { MISSION_KINDS, type Side } from '@tkm/engine';
import { ORDERS, keyLabel, orderEnabled, type OrderContext, type OrderDef } from './orders';
import { t, type Key } from './i18n';
import type { GraphicType } from './plan';
import { TASKS, taskSvg } from './tasks';
import { nameOf } from './symbols';
import { ENEMY_ARROWS, OWN_ARROWS, arrowIcon } from './quickbar';

export const MENU_TABS = ['plan', 'tactic', 'admin'] as const;
export type MenuTab = (typeof MENU_TABS)[number];
type Esc = (s: unknown) => string;

const GROUPS: Record<'plan' | 'tactic', OrderDef['group'][]> = { plan: ['move', 'dig'], tactic: ['mode', 'pace', 'fire', 'support', 'drone', 'team', 'ride'] };
const tools = (label: string, body: string) => (body ? `<div class="grp">${label}</div><div class="tools">${body}</div>` : '');
const act = (id: string, label: Key, esc: Esc, off = false, cls = '') => `<button data-um="${id}" class="${cls}" ${off ? 'disabled' : ''}><span>${esc(t(label))}</span></button>`;
const missions = (esc: Esc) => tools(esc(t('mission')), MISSION_KINDS.map((m) => `<button data-ms="${m}" title="${esc(t(`msH_${m}`))}"><span>${esc(t(`ms_${m}`))}</span></button>`).join(''));

/** `about` on rida nime all: kas üksus on päris või oletatav (estimate.ts). */
export const unitMenuFrame = (title: string, tab: MenuTab, body: string, esc: Esc, about = '') => `<header><b>${esc(title)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header>${about}
  <div class="tabs" role="tablist">${MENU_TABS.map((k) => `<button role="tab" aria-selected="${k === tab}" data-umt="${k}" class="${k === tab ? 'on' : ''}">${esc(t(`um_${k}`))}</button>`).join('')}</div>${body}`;

/** Nime kirjutamine otse kaardil: üksuse tähis või joonise nimi. */
const nameRow = (value: string, can: boolean, esc: Esc) => `<label class="umname">${esc(t('label'))}<input id="umName" maxlength="60" value="${esc(value)}" placeholder="${esc(t('um_namePh'))}" ${can ? '' : 'disabled'}></label>`;

/** Joonise menüü: nimi, värv, painutamise õpetus ja kustutamine. */
export const graphicMenu = (title: string, s: { can: boolean; name: string; color: string; bend: boolean }, esc: Esc) =>
  `<header><b>${esc(title)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header>${nameRow(s.name, s.can, esc)}
  <div class="tools">${(['b', 'r', 'k'] as const).map((c) => `<button data-umc="${c}" class="${c === s.color ? 'on' : ''}" ${s.can ? '' : 'disabled'}><span>${esc(t(`c_${c}`))}</span></button>`).join('')}
  ${act('info', 'um_info', esc)}${act('delete', 'del', esc, !s.can, 'danger')}</div>${s.bend && s.can ? `<p class="small">${esc(t('bendHelp'))}</p>` : ''}`;

/** Mängu ajal: käsud samast loendist mis menüüdes. */
export function playUnitMenu(tab: MenuTab, c: OrderContext, esc: Esc): string {
  if (tab === 'admin') return `<div class="tools">${act('info', 'um_info', esc)}${act('center', 'um_center', esc)}${act('look', 'look', esc)}${act('unselect', 'um_unselect', esc)}</div>`;
  const orders = GROUPS[tab].map((g) => tools(esc(t(`og_${g}` as Key)), ORDERS.filter((o) => o.group === g && (o.visible?.(c) ?? true)).map((o) =>
    `<button data-o="${o.id}" class="${o.active?.(c) ? 'on' : ''}" title="${esc(keyLabel(o.key))}" ${orderEnabled(o, c) ? '' : 'disabled'}><span>${esc(o.label(c))}</span></button>`).join(''))).join('');
  return tab === 'plan' ? missions(esc) + orders : orders;
}

/** Planeerimisel. `can` = seda märki tohib muuta. */
export function planUnitMenu(tab: MenuTab, s: { can: boolean; side: Side; name: string; mission: boolean; route: boolean }, esc: Esc): string {
  if (tab === 'admin') return `<div class="tools">${act('info', 'um_info', esc)}${act('copy', 'um_copy', esc, !s.can)}${act('center', 'um_center', esc)}${act('delete', 'del', esc, !s.can, 'danger')}</div>`;
  if (tab === 'plan') return nameRow(s.name, s.can, esc) + (s.mission && s.can ? missions(esc) : '') + tools(esc(t('og_move')), act('route', 'route', esc, !s.can) + act('noroute', 'um_noroute', esc, !s.can || !s.route) + act('look', 'look', esc));
  const draw = (g: GraphicType, label: string, icon = '') => `<button data-qg="${g}" title="${esc(label)}" ${s.can ? '' : 'disabled'}>${icon}<span>${esc(label.replace(/ \(.*\)$/, ''))}</span></button>`;
  return tools(esc(t('ownArrows')), OWN_ARROWS.map((g) => draw(g, t(`g_${g}` as Key), arrowIcon(g, s.side, false))).join(''))
    + tools(esc(t('foeArrows')), ENEMY_ARROWS.map(([g, k]) => `<button data-qf="${g}" title="${esc(t('foeArrowsH'))}" ${s.can ? '' : 'disabled'}>${arrowIcon(g, s.side, true)}<span>${esc(t(k))}</span></button>`).join(''))
    + tools(esc(t('tasksGroup')), TASKS.map((k) => draw(k.key as GraphicType, nameOf(k), taskSvg(k))).join(''));
}

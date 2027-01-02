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
/** `here` = sihtkoht on juba teada (paremklõpsu koht). */
const missions = (esc: Esc, here = false) => tools(esc(t(here ? 'missionHere' : 'mission')), MISSION_KINDS.map((m) => `<button data-ms="${m}" title="${esc(t(`msH_${m}`))}"><span>${esc(t(`ms_${m}`))}</span></button>`).join(''));

/** `top` on read nime all: etapp, valikud ja kas üksus on päris või oletatav (estimate.ts). */
export const unitMenuFrame = (title: string, tab: MenuTab, body: string, esc: Esc, top = '') => `<header><b>${esc(title)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header>${top}
  <div class="tabs" role="tablist">${MENU_TABS.map((k) => `<button role="tab" aria-selected="${k === tab}" data-umt="${k}" class="${k === tab ? 'on' : ''}">${esc(t(`um_${k}`))}</button>`).join('')}</div>${body}`;

/** Terve rühma, kompanii või kõigi oma üksuste valimine ühe klõpsuga (data-mates = järjekorranumber). */
export const matesRow = (list: { name: string; n: number; on: boolean }[], esc: Esc) => (list.length ? `<div class="mates"><small>${esc(t('matesPick'))}</small>${list.map((x, i) =>
  `<button data-mates="${i}" class="${x.on ? 'on' : ''}">${esc(x.name)} (${x.n})</button>`).join('')}</div>` : '');

/** Mängu etapp menüü päise all: selle järgi on valitud ka menüü nupud. */
export const stageRow = (stage: string, esc: Esc) => `<small class="stage">${esc(stage)}</small>`;

/** Planeerimisel aktiivsete üksuste tegevused: rivistus, suund ja reserv (data-g nagu kiirribal). */
export const groupRow = (n: number, esc: Esc) => (n ? tools(esc(t('mqGroup')), ([...(n > 1 ? [['line', 'grpLine'], ['march', 'grpMarch']] : []), ['watch', 'grpWatch'], ['front', 'grpFront'], ['reserve', 'sitToRes'], ['none', 'grpNone']] as [string, Key][])
  .map(([id, k]) => `<button data-g="${id}"><span>${esc(t(k))}</span></button>`).join('')) : '');
/** Lahingus kõige sagedasemad käsud: liikumine, vaatlus ja tuli. */
const BATTLE = ['dropoff', 'stayon', 'waypoint', 'look', 'stop', 'roe-free', 'roe-return', 'roe-hold', 'fire-he', 'fire-smoke', 'smoke'];
export const battleRow = (c: OrderContext, esc: Esc) => tools(esc(t('mqBattle')), BATTLE.flatMap((id) => ORDERS.filter((o) => o.id === id && (o.visible?.(c) ?? true))).map((o) =>
  `<button data-o="${o.id}" class="${o.active?.(c) ? 'on' : ''}" title="${esc(keyLabel(o.key))}" ${orderEnabled(o, c) ? '' : 'disabled'}><span>${esc(o.label(c))}</span></button>`).join(''));
/** Mitu aktiivset üksust planeerimisel. */
export const planGroupMenu = (title: string, top: string, can: { mission: boolean; route: boolean; here: boolean }, esc: Esc) => `<header><b>${esc(title)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header>${top}
  ${can.mission ? missions(esc, can.here) : ''}${can.route ? tools(esc(t('og_move')), act('noroute', 'um_noroute', esc)) : ''}`;
/** Paremklõps tühjal kohal, kui ühtegi üksust pole valitud: etapile vastavad üldised tegevused. */
export const emptyMenu = (stage: string, list: [id: string, label: Key][], esc: Esc) => `<header><b>${esc(stage)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header><div class="tools">${list.map(([id, k]) => act(id, k, esc)).join('')}</div>`;

/** Nime kirjutamine otse kaardil: üksuse tähis või joonise nimi. */
const nameRow = (value: string, can: boolean, esc: Esc) => `<label class="umname">${esc(t('label'))}<input id="umName" maxlength="60" value="${esc(value)}" placeholder="${esc(t('um_namePh'))}" ${can ? '' : 'disabled'}></label>`;

/** Joonise menüü: nimi, värv, painutamise õpetus ja kustutamine. */
export const graphicMenu = (title: string, s: { can: boolean; name: string; color: string; bend: boolean; /** Vastutusala: pool on kohustuslik, musta värvi ei ole. */ sided?: boolean }, esc: Esc) =>
  `<header><b>${esc(title)}</b><button data-um="close" aria-label="${esc(t('close'))}">✕</button></header>${nameRow(s.name, s.can, esc)}
  <div class="tools">${(s.sided ? (['b', 'r'] as const) : (['b', 'r', 'k'] as const)).map((c) => `<button data-umc="${c}" class="${c === s.color ? 'on' : ''}" ${s.can ? '' : 'disabled'}><span>${esc(t(`c_${c}`))}</span></button>`).join('')}
  ${act('info', 'um_info', esc)}${act('delete', 'del', esc, !s.can, 'danger')}</div>${s.sided && s.color === 'k' ? `<p class="warnp">${esc(t('noSide'))}</p>` : ''}${s.bend && s.can ? `<p class="small">${esc(t('bendHelp'))}</p>` : ''}`;

/** Mängu ajal: käsud samast loendist mis menüüdes. */
export function playUnitMenu(tab: MenuTab, c: OrderContext, esc: Esc, here = false): string {
  if (tab === 'admin') return `<div class="tools">${act('info', 'um_info', esc)}${act('center', 'um_center', esc)}${act('look', 'look', esc)}${act('unselect', 'um_unselect', esc)}</div>`;
  const orders = GROUPS[tab].map((g) => tools(esc(t(`og_${g}` as Key)), ORDERS.filter((o) => o.group === g && (o.visible?.(c) ?? true)).map((o) =>
    `<button data-o="${o.id}" class="${o.active?.(c) ? 'on' : ''}" title="${esc(keyLabel(o.key))}" ${orderEnabled(o, c) ? '' : 'disabled'}><span>${esc(o.label(c))}</span></button>`).join(''))).join('');
  return tab === 'plan' ? missions(esc, here) + orders : orders;
}

/** Planeerimisel. `can` = seda märki tohib muuta. */
export function planUnitMenu(tab: MenuTab, s: { can: boolean; side: Side; name: string; mission: boolean; route: boolean; here: boolean }, esc: Esc): string {
  if (tab === 'admin') return `<div class="tools">${act('info', 'um_info', esc)}${act('copy', 'um_copy', esc, !s.can)}${act('center', 'um_center', esc)}${act('delete', 'del', esc, !s.can, 'danger')}</div>`;
  if (tab === 'plan') return nameRow(s.name, s.can, esc) + (s.mission && s.can ? missions(esc, s.here) : '') + tools(esc(t('og_move')), act('route', 'route', esc, !s.can) + act('noroute', 'um_noroute', esc, !s.can || !s.route) + act('look', 'look', esc));
  const draw = (g: GraphicType, label: string, icon = '') => `<button data-qg="${g}" title="${esc(label)}" ${s.can ? '' : 'disabled'}>${icon}<span>${esc(label.replace(/ \(.*\)$/, ''))}</span></button>`;
  return tools(esc(t('ownArrows')), OWN_ARROWS.map((g) => draw(g, t(`g_${g}` as Key), arrowIcon(g, s.side, false))).join(''))
    + tools(esc(t('foeArrows')), ENEMY_ARROWS.map(([g, k]) => `<button data-qf="${g}" title="${esc(t('foeArrowsH'))}" ${s.can ? '' : 'disabled'}>${arrowIcon(g, s.side, true)}<span>${esc(t(k))}</span></button>`).join(''))
    + tools(esc(t('tasksGroup')), TASKS.map((k) => draw(k.key as GraphicType, nameOf(k), taskSvg(k))).join(''));
}

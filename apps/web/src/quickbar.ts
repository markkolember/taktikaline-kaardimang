/**
 * KIHT: FRONTEND (ainult kuvamine). Andmebaasi otse ei kasuta: avatud või suletud olek on seadetes
 * (settings.ui.quick), mille server salvestab kasutaja kontole (tabel prefs).
 *
 * Kiirmenüü kaardi all: pikk rida liikumise ja taktikaliste tegevuste nuppe. Mängus tulevad nupud loendist
 * ORDERS (orders.ts), planeerimisel tööriistadest, tegevustest (tasks.ts) ja joonistest. Mida nupp teeb,
 * otsustab main.ts: data-o = käsk üksusele, data-qg = joonistamise tööriist, data-q = muu tegevus.
 */
import type { Side } from '@tkm/engine';
import type { GraphicType } from './plan';
import { TASKS, taskSvg } from './tasks';
import { ORDERS, ORDER_GROUPS, keyLabel, orderEnabled, type OrderContext } from './orders';
import { nameOf } from './symbols';
import { t, type Key } from './i18n';

type Esc = (s: unknown) => string;
const group = (title: string, body: string) => (body ? `<div class="qg" role="group" aria-label="${title}"><small>${title}</small><div>${body}</div></div>` : '');
const button = (attr: string, label: string, o: { on?: boolean; off?: boolean; title?: string; icon?: string; key?: string } = {}) =>
  `<button ${attr} class="${o.on ? 'on' : ''}" title="${o.title ?? label}" ${o.off ? 'disabled' : ''}>${o.icon ?? ''}<span>${label}</span>${o.key ? `<kbd>${o.key}</kbd>` : ''}</button>`;

/** Riba olek: 0 = ainult kiri, 1 = kõik ühes keritavas reas, 2 = kahes reas. Klõps kirjal või riba tühjal kohal viib järgmisse. */
export type QuickState = 0 | 1 | 2;
/** Nupud kahes osas: esimeses reas üksused, liikumine ja löögid, teises muud tegevused. */
export type QuickRows = [string, string];
/** Kui teist rida ei ole (näiteks plaani vaatajal), läheb üks rida kohe kinni. */
export const nextQuick = (now: QuickState, rows: QuickRows): QuickState => (now === 0 ? 1 : now === 1 && rows[0] && rows[1] ? 2 : 0);
/** Raam: kiri ja selle all üks või kaks nupurida. */
export const quickFrame = (state: QuickState, rows: QuickRows, esc: Esc) =>
  `<button class="handle" data-q="toggle" aria-expanded="${state > 0}" aria-controls="quickRow" title="${esc(t('quickHint'))}"><i></i>${esc(t('quick'))}</button>
  <div class="qwrap"><div id="quickRow">${(state === 2 ? rows.filter(Boolean) : [rows.join('')]).map((r) => `<div class="qrow">${r}</div>`).join('')}</div></div>`;

/** Mängu ajal: kes on valitud ja kõik talle sobivad käsud. */
export function quickPlayHtml(c: OrderContext, s: { paused: boolean; canPause: boolean; /** ENDEX-i nupp telefonile, kus ülaribal selleks ruumi ei ole. */ endex?: string; multi: boolean; pick: boolean }, esc: Esc): QuickRows {
  const n = c.units.length, who = n > 1 ? t('selectedN').replace('{n}', String(n)) : n ? c.units[0].name : t('quickNone');
  const orders = (list: typeof ORDER_GROUPS) => list.map((g) => group(esc(t(g.label)), ORDERS.filter((o) => o.group === g.id && (o.visible?.(c) ?? true)).map((o) =>
    button(`data-o="${o.id}"`, esc(o.label(c)), { on: !!o.active?.(c), off: !orderEnabled(o, c), key: esc(keyLabel(o.key)) })).join(''))).join('');
  const moves = (g: (typeof ORDER_GROUPS)[number]) => ['move', 'ride', 'pace'].includes(g.id);
  return [group(esc(who), button('data-q="pause"', esc(t(s.paused ? 'resume' : 'pause')), { on: !s.paused, off: !s.canPause }) + (s.endex ?? '') + button('data-q="all"', esc(t('selectAll')))
    + button('data-q="pick"', esc(t('pickArea')), { on: s.pick, title: esc(t('pickAreaH')) }) + button('data-q="multi"', esc(t('multi')), { on: s.multi, title: esc(t('multiH')) }))
    + orders(ORDER_GROUPS.filter(moves)), orders(ORDER_GROUPS.filter((g) => !moves(g)))];
}

/** Oma poole löögid: samad kolm nagu vastasel ja lisaks rünnakunool ning tiibmanööver. */
export const OWN_ARROWS: GraphicType[] = ['axis', 'supatk', 'reserve', 'flank', 'attack'];
/** Vastase oletatavad löögid teise poole heleda värviga: pealöök topelt nooleotsaga, kõrvallöök ühekordsega ja varulöök punktiiriga. */
export const ENEMY_ARROWS: [GraphicType, Key][] = [['axis', 'foe_axis'], ['supatk', 'foe_supatk'], ['reserve', 'foe_reserve']];

/** Löögi nimi selle järgi, kelle oma see on: „Minu pealöök“, „VA pealöök“ või ilma omanikuta „Pealöök“. Muul joonisel null. */
export function strikeName(g: GraphicType, whose: 'own' | 'foe' | 'any'): string | null {
  const foe = ENEMY_ARROWS.find(([k]) => k === g);
  return foe ? t(whose === 'foe' ? foe[1] : (`${whose === 'own' ? 'g' : 'a'}_${g}` as Key)) : null;
}

/** Noole pilt nupul selle poole värvi (style.css), kelle löök see on, nagu nool kaardilgi. `side` = kelle plaani joonistatakse. */
export function arrowIcon(g: GraphicType, side: Side, foe: boolean): string {
  const head = g === 'axis' ? '<path d="M13 2l6 5-6 5M18 2l6 5-6 5"/>' : g === 'attack' || g === 'flank' ? '<path fill="currentColor" d="M17 3l7 4-7 4z"/>' : '<path d="M18 2l6 5-6 5"/>';
  const shaft = g === 'flank' ? '<path d="M2 12Q6 7 17 7"/>' : `<path ${g === 'reserve' ? 'stroke-dasharray="4 3" ' : ''}d="M2 7h${g === 'axis' ? 16 : 20}"/>`;
  return `<svg class="arw c-${foe === (side === 'b') ? 'r' : 'b'}${foe ? ' foe' : ''}" viewBox="0 0 26 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">${shaft}${head}</svg>`;
}

/** Aktiivsed üksused planeerimisel: keda saab aktiveerida ja mida nendega teha (group.ts). */
export interface PlanGroup { n: number; sides: Side[]; multi: boolean; pick: boolean; aim: 'watch' | 'front' | null }
function groupButtons(g: PlanGroup | undefined, esc: Esc): string {
  if (!g?.sides.length) return '';
  const act = (id: string, k: Key, on = false) => button(`data-g="${id}"`, esc(t(k)), { on, off: !g.n });
  return group(esc(t('grpActive').replace('{n}', String(g.n))), g.sides.map((s) => button(`data-g="all-${s}"`, esc(t(s === 'b' ? 'grpAllB' : 'grpAllR')))).join('') + button('data-g="pick"', esc(t('pickArea')), { on: g.pick, title: esc(t('pickAreaH')) }) + button('data-g="multi"', esc(t('multi')), { on: g.multi, title: esc(t('multiH')) })
    + act('line', 'grpLine') + act('march', 'grpMarch') + act('watch', 'grpWatch', g.aim === 'watch') + act('front', 'grpFront', g.aim === 'front') + act('reserve', 'sitToRes') + act('none', 'grpNone'));
}

/** Planeerimisel. `edit` = kaarti tohib muuta (TOM-i lahtimõtlemise etapis ja vaatajal ei tohi); `ready` = TOM-i valmisoleku nupp. */
export function quickPlanHtml(s: { tool: string; foe: boolean; /** Kelle plaani joonistatakse; `both` = mängu juht saab poolt siinsamas vahetada. */ side: Side; both: boolean; edit: boolean; look: boolean; ready?: { on: boolean; label: string }; group?: PlanGroup }, esc: Esc): QuickRows {
  const act = (id: string, k: Key, tool = '') => button(`data-q="${id}"`, esc(t(k)), { on: !!tool && s.tool === tool });
  const draw = (...list: GraphicType[]) => list.map((g) => button(`data-qg="${g}"`, esc(t(`g_${g}` as Key)), { on: s.tool === `g:${g}` && !s.foe })).join('');
  const look = button('data-q="look"', esc(t('look')), { on: s.look });
  const tom = s.ready ? group('TOM', button('data-q="ready"', esc(s.ready.label), { on: s.ready.on })) : '';
  if (!s.edit) return [tom + group(esc(t('quickView')), look), ''];
  return [tom + groupButtons(s.group, esc)
    + group(esc(t('og_move')), act('select', 'select', 'select') + act('route', 'route', 'route'))
    + group(esc(t('drawAs')), (s.both ? ['b', 'r'] as Side[] : [s.side]).map((x) => { const name = esc(t(x === 'b' ? 'sideB' : 'sideR'));
      return s.both ? `<button data-qs="${x}" class="as as-${x}${x === s.side ? ' on' : ''}" aria-pressed="${x === s.side}"><span>${name}</span></button>` : `<b class="as as-${x} on">${name}</b>`; }).join(''))
    + group(esc(t('ownArrows')), OWN_ARROWS.map((g) => button(`data-qg="${g}"`, esc(t(`g_${g}` as Key)), { on: s.tool === `g:${g}` && !s.foe, title: esc(t('ownArrowsH')), icon: arrowIcon(g, s.side, false) })).join(''))
    + group(esc(t('foeArrows')), ENEMY_ARROWS.map(([g, k]) => button(`data-qf="${g}"`, esc(t(k)), { on: s.tool === `g:${g}` && s.foe, title: esc(t('foeArrowsH')), icon: arrowIcon(g, s.side, true) })).join('')),
    group(esc(t('tasksGroup')), TASKS.map((k) => {
      // ribal lühike nimi, sulgudes olev ingliskeelne vaste jääb vihjesse
      const full = nameOf(k);
      return button(`data-qg="${k.key}"`, esc(full.replace(/ \(.*\)$/, '')), { on: s.tool === `g:${k.key}`, title: esc(full), icon: taskSvg(k) });
    }).join(''))
    + group(esc(t('quickLines')), draw('objective', 'phase', 'boundary', 'area'))
    + group(esc(t('worksGroup')), draw('strongpoint', 'trench', 'minefield', 'wire', 'atditch'))
    + group(esc(t('sec_tools')), act('symbol', 'addSymbol', 'symbol') + act('delete', 'del', 'delete') + act('undo', 'undo') + act('redo', 'redo') + look)];
}

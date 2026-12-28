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

/** Raam: sang, mis avab ja sulgeb klõpsuga, ning keritav nupurida. */
export const quickFrame = (open: boolean, body: string, esc: Esc) =>
  `<button class="handle" data-q="toggle" aria-expanded="${open}" aria-controls="quickRow"><i></i>${esc(t('quick'))}</button>
  <div class="qwrap"><div class="qrow" id="quickRow">${body}</div></div>`;

/** Mängu ajal: kes on valitud ja kõik talle sobivad käsud. */
export function quickPlayHtml(c: OrderContext, s: { paused: boolean; canPause: boolean; multi: boolean; pick: boolean }, esc: Esc): string {
  const n = c.units.length, who = n > 1 ? t('selectedN').replace('{n}', String(n)) : n ? c.units[0].name : t('quickNone');
  return group(esc(who), button('data-q="pause"', esc(t(s.paused ? 'resume' : 'pause')), { on: !s.paused, off: !s.canPause }) + button('data-q="all"', esc(t('selectAll')))
    + button('data-q="pick"', esc(t('pickArea')), { on: s.pick, title: esc(t('pickAreaH')) }) + button('data-q="multi"', esc(t('multi')), { on: s.multi, title: esc(t('multiH')) }))
    + ORDER_GROUPS.map((g) => group(esc(t(g.label)), ORDERS.filter((o) => o.group === g.id && (o.visible?.(c) ?? true)).map((o) =>
      button(`data-o="${o.id}"`, esc(o.label(c)), { on: !!o.active?.(c), off: !orderEnabled(o, c), key: esc(keyLabel(o.key)) })).join(''))).join('');
}

/** Vastase löögid teise poole värviga: pealöök topelt nooleotsaga, kõrvallöök ühekordsega ja varulöök punktiiriga. */
export const ENEMY_ARROWS: [GraphicType, Key][] = [['axis', 'foe_axis'], ['supatk', 'foe_supatk'], ['reserve', 'foe_reserve']];

/** Aktiivsed üksused planeerimisel: keda saab aktiveerida ja mida nendega teha (group.ts). */
export interface PlanGroup { n: number; sides: Side[]; multi: boolean; pick: boolean; aim: 'watch' | 'front' | null }
function groupButtons(g: PlanGroup | undefined, esc: Esc): string {
  if (!g?.sides.length) return '';
  const act = (id: string, k: Key, on = false) => button(`data-g="${id}"`, esc(t(k)), { on, off: !g.n });
  return group(esc(t('grpActive').replace('{n}', String(g.n))), g.sides.map((s) => button(`data-g="all-${s}"`, esc(t(s === 'b' ? 'grpAllB' : 'grpAllR')))).join('') + button('data-g="pick"', esc(t('pickArea')), { on: g.pick, title: esc(t('pickAreaH')) }) + button('data-g="multi"', esc(t('multi')), { on: g.multi, title: esc(t('multiH')) })
    + act('line', 'grpLine') + act('march', 'grpMarch') + act('watch', 'grpWatch', g.aim === 'watch') + act('front', 'grpFront', g.aim === 'front') + act('reserve', 'sitToRes') + act('none', 'grpNone'));
}

/** Planeerimisel. `edit` = kaarti tohib muuta (TOM-i lahtimõtlemise etapis ja vaatajal ei tohi); `ready` = TOM-i valmisoleku nupp. */
export function quickPlanHtml(s: { tool: string; foe: boolean; edit: boolean; look: boolean; ready?: { on: boolean; label: string }; group?: PlanGroup }, esc: Esc): string {
  const act = (id: string, k: Key, tool = '') => button(`data-q="${id}"`, esc(t(k)), { on: !!tool && s.tool === tool });
  const draw = (...list: GraphicType[]) => list.map((g) => button(`data-qg="${g}"`, esc(t(`g_${g}` as Key)), { on: s.tool === `g:${g}` && !s.foe })).join('');
  const look = button('data-q="look"', esc(t('look')), { on: s.look });
  const tom = s.ready ? group('TOM', button('data-q="ready"', esc(s.ready.label), { on: s.ready.on })) : '';
  if (!s.edit) return tom + group(esc(t('quickView')), look);
  return tom + groupButtons(s.group, esc)
    + group(esc(t('og_move')), act('select', 'select', 'select') + act('route', 'route', 'route') + draw('attack', 'axis', 'supatk', 'reserve', 'flank'))
    + group(esc(t('foeArrows')), ENEMY_ARROWS.map(([g, k]) => button(`data-qf="${g}"`, esc(t(k)), { on: s.tool === `g:${g}` && s.foe, title: esc(t('foeArrowsH')), icon: '<i class="foe"></i>' })).join(''))
    + group(esc(t('tasksGroup')), TASKS.map((k) => {
      // ribal lühike nimi, sulgudes olev ingliskeelne vaste jääb vihjesse
      const full = nameOf(k);
      return button(`data-qg="${k.key}"`, esc(full.replace(/ \(.*\)$/, '')), { on: s.tool === `g:${k.key}`, title: esc(full), icon: taskSvg(k) });
    }).join(''))
    + group(esc(t('quickLines')), draw('objective', 'phase', 'boundary', 'area'))
    + group(esc(t('worksGroup')), draw('strongpoint', 'trench', 'minefield', 'wire', 'atditch'))
    + group(esc(t('sec_tools')), act('symbol', 'addSymbol', 'symbol') + act('delete', 'del', 'delete') + act('undo', 'undo') + act('redo', 'redo') + look);
}

/**
 * KIHT: FRONTEND. Masina koht ja pealeminek: kes on peal, mitu kohta on vaba ja kes lähedal olevatest üksustest peale läheb.
 * Juht on masina meeskonnas, kohti ta ei võta. Kontrollib ja täidab käsu mootor (packages/engine/src/transport.ts).
 */
import { UNITS, canSplit, men, type UnitView } from '@tkm/engine';
import { seatsText } from './forces';
import { info } from './help';
import { t } from './i18n';

/** Kui kaugel olevaid üksusi pakutakse (m): nii kaugelt jõuab jalgsi mõne minutiga. */
export const BOARD_LIST = 500;
const MAX_ROWS = 12;

export interface BoardRow { id: string; name: string; men: number; /** Mitu meest korraga peale mahub (0 = ei mahu). */ take: number; /** Kohad koosseisus, kui läheb ainult osa. */ slots?: number[]; far: number; coming: boolean }

/** Vabad kohad, millest on juba maha arvatud need, kes on teel. */
export function freeFor(v: UnitView, units: UnitView[]) {
  const on = (v.cargo ?? []).reduce((n, c) => n + c.men, 0), coming = units.filter((u) => u.boardTo === v.id).reduce((n, u) => n + men(u), 0);
  return { on, coming, seats: UNITS[v.type].seats, free: Math.max(0, UNITS[v.type].seats - on - coming) };
}

/** Jalgsi üksused masina lähedal, lähemad ees. `slotsOf` annab võitlejate kohad koosseisus. */
export function boardRows(v: UnitView, units: UnitView[], slotsOf: (u: UnitView) => number[]): BoardRow[] {
  const { free } = freeFor(v, units), dist = (u: UnitView) => Math.hypot(u.x - v.x, u.y - v.y);
  return units.filter((u) => u.side === v.side && UNITS[u.type].dismounted && dist(u) <= BOARD_LIST).sort((a, b) => dist(a) - dist(b)).slice(0, MAX_ROWS).map((u) => {
    const n = men(u), row = { id: u.id, name: u.name, men: n, far: Math.round(dist(u) / 10) * 10, coming: u.boardTo === v.id };
    if (n <= free) return { ...row, take: n };
    // kõik ei mahu: nii suur osa jaost, et rivis olevad mehed täidavad vabad kohad
    const all = slotsOf(u);
    let k = canSplit(u) ? all.length - 1 : 0;
    while (k > 0 && men({ hp: u.hp, strength: k }) > free) k--;
    return k > 0 ? { ...row, take: men({ hp: u.hp, strength: k }), slots: all.slice(0, k) } : { ...row, take: 0 };
  });
}

/** Masina plokk üksuse kaardil ja paremklõpsu menüüs. Nupu andmed: data-board = üksus, data-car = masin, data-slots = osa jaost. */
export function boardHtml(v: UnitView, units: UnitView[], slotsOf: (u: UnitView) => number[], esc: (s: unknown) => string): string {
  const s = freeFor(v, units), rows = boardRows(v, units, slotsOf);
  const row = (r: BoardRow) => {
    const far = `${r.far} m`;
    if (r.coming) return `<button disabled><span>${esc(r.name)}: ${esc(t('boardComing'))}</span></button>`;
    if (!r.take) return `<button disabled><span>${esc(r.name)} (${r.men}): ${esc(t('boardFull'))}</span></button>`;
    return `<button data-board="${esc(r.id)}" data-car="${esc(v.id)}" ${r.slots ? `data-slots="${r.slots.join()}"` : ''} title="${esc(far)}"><span>${esc(r.name)} (${r.slots ? esc(t('boardPart').replace('{n}', String(r.take)).replace('{m}', String(r.men))) : r.men}), ${far}</span></button>`;
  };
  return `<div class="board"><p class="small">${esc(seatsText(v))} · ${esc(t('boardFree').replace('{n}', String(s.free)))}${s.coming ? ` · ${esc(t('boardOnWay').replace('{n}', String(s.coming)))}` : ''}</p>
    ${v.drop ? `<p class="small">${esc(t('dropSet'))}</p>` : ''}${v.bags ? `<p class="small">${esc(t('bags'))}</p>` : ''}
    <div class="grp">${esc(t('boardWho'))} ${info('board')}</div><div class="tools">${rows.length ? rows.map(row).join('') : `<p class="small">${esc(t('boardNone').replace('{m}', String(BOARD_LIST)))}</p>`}</div></div>`;
}

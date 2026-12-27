import { armsOf, defaultArms, type Arms, type ArmsSet, type UnitType } from '@tkm/engine';
import { t } from './i18n';
import { esc } from './orderbook';

/** Relvastuse seadete tabel (parem menüü, R1). Näidatakse ainult plaanis olevaid üksuse liike. */
const COLS: (keyof Arms)[] = ['minRange', 'range', 'trees', 'refill', 'dos'];

export function armsHtml(arms: ArmsSet | undefined, used: UnitType[], can: boolean): string {
  const types = [...new Set(used)].filter((x) => x !== 'boat');
  if (!types.length) return '';
  const cell = (type: UnitType, k: keyof Arms) => `<label class="f">${esc(t(`arm_${k}`))}<input type="number" min="0" data-arm="${type}" data-k="${k}" value="${armsOf({ arms }, type)[k]}" placeholder="${defaultArms(type)[k]}" ${can ? '' : 'disabled'}></label>`;
  return `<p class="small">${esc(t('armsHelp'))}</p>
    ${types.map((type) => `<div class="card"><b>${esc(t(`ut_${type}`))}</b><div class="two">${COLS.map((k) => cell(type, k)).join('')}</div></div>`).join('')}`;
}

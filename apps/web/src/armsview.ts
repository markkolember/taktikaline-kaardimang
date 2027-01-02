/**
 * KIHT: FRONTEND. Relvastuse tabel (parem menüü, R1): iga plaanis oleva üksuse liigi kaugused, mõju, päevanorm ja täitmise aeg.
 * Väärtuste tähendus ja piirid on mootoris (packages/engine/src/arms.ts), siin on ainult vorm; muudatused salvestab main.ts plaani.
 */
import { UNITS, armsKeys, armsOf, defaultArms, type Arms, type ArmsSet, type UnitType } from '@tkm/engine';
import { info } from './help';
import { t, type Key } from './i18n';
import { codeHtml, infoCode } from './labels';
import { esc } from './orderbook';

/** Lahti olevad üksuse liigid: tabel joonistatakse iga muudatuse järel uuesti. */
const open = new Set<string>();
export const armsToggle = (type: string, on: boolean) => { if (on) open.add(type); else open.delete(type); };

export function armsHtml(arms: ArmsSet | undefined, used: UnitType[], can: boolean): string {
  const types = [...new Set(used)].filter((x) => x !== 'boat');
  if (!types.length) return '';
  // otsetulel mõõdetakse päevanormi minutites ja lõhkemise kõrgust ei ole
  const label = (type: UnitType, k: keyof Arms) => t(`arm_${k}${(k === 'dug' || k === 'norm' || k === 'range') && !UNITS[type].indirect ? 'D' : ''}` as Key);
  const cell = (type: UnitType, k: keyof Arms) => `<label class="f">${codeHtml(infoCode(`arm.${k}`))}${esc(label(type, k))}${info(`arm.${k}`, label(type, k))}<input type="number" min="0" data-arm="${type}" data-k="${k}" value="${armsOf({ arms }, type)[k]}" placeholder="${defaultArms(type)[k]}" ${can ? '' : 'disabled'}></label>`;
  return `<p class="small">${esc(t('armsHelp'))}</p>
    ${types.map((type) => `<details class="card" data-armt="${type}" ${open.has(type) ? 'open' : ''}><summary><b>${esc(t(`ut_${type}`))}</b>${arms?.[type] ? ' •' : ''}</summary><div class="two">${armsKeys(type).map((k) => cell(type, k)).join('')}</div></details>`).join('')}`;
}

/**
 * KIHT: FRONTEND. Kaks laia tabelit kaardi kohal: tuletoetuse maatriks (kes, mida, mille peale, millal, millega, miks, millal täidetud)
 * ja FPV/ISR plaan. Read on sama käsu `fires` ja `drones`; muutmine käib samade atribuutidega mis menüüs (orderbook.ts applyField).
 */
import { DRONE_FIELDS, UNITS, parseShell, type BriefTier, type FireTask, type DroneTask } from '@tkm/engine';
import { t, type Key } from './i18n';
import { esc, triggerText, type Tiers, type UnitName } from './orderbook';
import { SHELL_NAME } from './orders';
import type { Plan } from './plan';

export type SheetKind = 'fires' | 'drones';

function firesTable(p: Plan, tr: Tiers, units: UnitName[]): string {
  const name = (id: string) => units.find((u) => u.id === id)?.name ?? '–';
  const head = `<tr>${(['sheetNr', 'mWho', 'mWhat', 'mOn', 'mWhen', 'mWith', 'mWhy', 'mEnd'] as Key[]).map((k) => `<th>${esc(t(k))}</th>`).join('')}<th></th></tr>`;
  const read = (p.briefs[tr.read]?.fires ?? []).map((f) => `<tr class="up">${[f.name, name(f.unit), f.what, f.on ?? '', triggerText(f, p.startMin), `${t(SHELL_NAME[parseShell(f.shell)])} × ${f.rounds}`, f.why, f.end].map((x) => `<td>${esc(x)}</td>`).join('')}<td></td></tr>`).join('');
  const dis = tr.canEdit ? '' : 'disabled';
  const text = (f: FireTask, k: 'name' | 'what' | 'on' | 'why' | 'end', label: Key) => `<td><textarea rows="2" data-ft="${esc(f.id)}" data-tier="${tr.edit}" data-k="${k}" aria-label="${esc(t(label))}" ${dis}>${esc(f[k] ?? '')}</textarea></td>`;
  const mortars = units.filter((u) => u.type && UNITS[u.type as 'mor'].indirect);
  const rows = (p.briefs[tr.edit]?.fires ?? []).map((f) => `<tr>${text(f, 'name', 'sheetNr')}
    <td><select data-ft="${esc(f.id)}" data-tier="${tr.edit}" data-k="unit" aria-label="${esc(t('mWho'))}" ${dis}><option value="">–</option>${mortars.map((u) => `<option value="${esc(u.id)}" ${u.id === f.unit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></td>
    ${text(f, 'what', 'mWhat')}${text(f, 'on', 'mOn')}<td>${esc(triggerText(f, p.startMin))}</td><td>${esc(t(SHELL_NAME[parseShell(f.shell)]))} × ${f.rounds}</td>${text(f, 'why', 'mWhy')}${text(f, 'end', 'mEnd')}
    <td><button data-b="ftDel" data-id="${esc(f.id)}" aria-label="${esc(t('del'))}" ${dis}>✕</button></td></tr>`).join('');
  return `<table>${head}${read}${rows}</table>${read || rows ? '' : `<p class="small">${esc(t('sheetNone'))}</p>`}
    <p class="small">${esc(t(mortars.length ? 'firesHelp' : 'noMortar'))}</p><button data-b="ftAdd" ${dis || (mortars.length ? '' : 'disabled')}>+ ${esc(t('ftAdd'))}</button>`;
}

function dronesTable(p: Plan, tr: Tiers): string {
  const head = `<tr><th>${esc(t('dr_kind'))}</th>${DRONE_FIELDS.map((k) => `<th>${esc(t(`dr_${k}`))}</th>`).join('')}<th></th></tr>`;
  const read = (p.briefs[tr.read]?.drones ?? []).map((d) => `<tr class="up"><td>${d.kind.toUpperCase()}</td>${DRONE_FIELDS.map((k) => `<td>${esc(d[k])}</td>`).join('')}<td></td></tr>`).join('');
  const dis = tr.canEdit ? '' : 'disabled';
  const rows = (p.briefs[tr.edit]?.drones ?? []).map((d: DroneTask) => `<tr><td><b>${d.kind.toUpperCase()}</b></td>${DRONE_FIELDS.map((k) => `<td><textarea rows="2" data-dr="${esc(d.id)}" data-tier="${tr.edit}" data-k="${k}" aria-label="${esc(t(`dr_${k}`))}" ${dis}>${esc(d[k])}</textarea></td>`).join('')}
    <td><button data-b="drDel" data-id="${esc(d.id)}" aria-label="${esc(t('del'))}" ${dis}>✕</button></td></tr>`).join('');
  return `<table>${head}${read}${rows}</table>${read || rows ? '' : `<p class="small">${esc(t('sheetNone'))}</p>`}
    <button data-b="drAdd" data-id="fpv" ${dis}>+ FPV</button> <button data-b="drAdd" data-id="isr" ${dis}>+ ISR</button>`;
}

export function sheetHtml(kind: SheetKind, p: Plan, tr: Tiers, units: UnitName[]): string {
  const tier: BriefTier = tr.edit;
  return `<header><b>${esc(t(kind === 'fires' ? 'sheetFires' : 'sheetDrones'))}</b> <span class="t-${tier.endsWith('r') ? 'r' : 'b'}">${esc(t(`tier_${tier}`))}</span>
    <button data-close>${esc(t('sheetClose'))}</button></header><div class="scroll">${kind === 'fires' ? firesTable(p, tr, units) : dronesTable(p, tr)}</div>`;
}

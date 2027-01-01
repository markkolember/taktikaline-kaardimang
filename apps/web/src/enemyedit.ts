/**
 * KIHT: FRONTEND. Tüübi leht halduses (haldus.ts): koosseis, relvastus koos läbivusega ning taktika rännakul, rünnakul ja kaitses.
 * Kuju, vaikeväärtused ja piirid on mängumootoris (enemy.ts). Salvestatud lehed on serveris (tabel enemy_forces, /api/enemy); brauser
 * hoiab neist koopiat, et tüüpüksused ja valmis mängud tehtaks alati kehtiva lehe järgi. Plaani lisab lehe main.ts.
 */
import {
  LANDS, PHASES, PHASE_LIMITS, ROAD_KINDS, STRUCTURE_LIMITS, UNITS, defaultArms, defaultEnemy, defaultGo, goOf, marchSize, parseEnemy, sheetArms,
  type Arms, type EnemyKey, type SheetKey, type EnemySheet, type EnemyStructure, type Land, type Phase, type RoadUse, type UnitType,
} from '@tkm/engine';
import { api } from './account';
import { info } from './help';
import { t, type Key } from './i18n';

type Esc = (s: unknown) => string;
type Sheets = Record<SheetKey, { sheet: EnemySheet; changed: boolean }>;

// --- Kehtivad lehed brauseris ---

let saved: Sheets | null = null;
/** Kehtiv leht; kuni serverist pole loetud (või kasutaja pole sisse loginud), vaikeväärtused. */
export const enemySheet = (k: SheetKey): EnemySheet => saved?.[k]?.sheet ?? defaultEnemy(k);
/** Kas admin on lehte muutnud. */
export const sheetChanged = (k: SheetKey) => !!saved?.[k]?.changed;
/** Omade taktika, kui admin on selle salvestanud. Ilma selleta juhib arvuti omasid üldiste reeglitega. */
export const ownTactics = (): EnemySheet | undefined => (sheetChanged('own') ? enemySheet('own') : undefined);
/** Salvestab lehe või taastab vaikeväärtused. */
export async function sendSheet(act: 'save' | 'reset', key: SheetKey, sheet?: EnemySheet) {
  saved = (await api<{ enemy: Sheets }>(`/api/enemy/${act}`, { key, ...(act === 'save' ? { sheet } : {}) })).enemy;
}
export async function loadEnemies() { try { saved = (await api<{ enemy: Sheets }>('/api/enemy')).enemy; } catch { /* vanem server või ühendus puudub: vaikeväärtused */ } }

// --- Väljad: Klõpsud ja salvestamine on haldus.ts-is ---

const GROUPS: [Key, (keyof EnemyStructure)[]][] = [['enBase', ['coys', 'plts', 'sqds', 'men', 'tanks', 'ags']], ['enSup', ['coyTubes', 'coyCal', 'bnMor', 'bnTubes', 'bnCal', 'guns']], ['enExtra', ['hq', 'tankCoy', 'at', 'recon']]];
const PHASE_CODE: Record<Phase, string> = { march: 'enMarch', attack: 'enAttack', defend: 'enDefend' };

const head = (esc: Esc, code: string, title: string) => `<h4>${esc(title)} ${info(code, title)}</h4>`;
/** Arvulahter: `k` on tee lehel (nt attack.width). Vaikeväärtusest erinev on märgitud. */
const num = (esc: Esc, k: string, label: string, v: number, def: number, [min, max]: [number, number]) => `<label class="f ${v === def ? '' : 'chg'}">${esc(label)}<input type="number" data-k="${k}" min="${min}" max="${max}" value="${v}" placeholder="${def}" title="${def}"></label>`;
const pick = (esc: Esc, k: string, label: string, v: number, def: number, opts: [number, string][]) => `<label class="f ${v === def ? '' : 'chg'}">${esc(label)}<select data-k="${k}">${opts.map(([n, l]) => `<option value="${n}" ${n === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

/** Koosseis arvudega (ainult vastase liikidel). */
export const structureHtml = (esc: Esc, key: EnemyKey, x: EnemySheet) => {
  const s = x.structure, d = defaultEnemy(key).structure, squads = s.coys * s.plts * s.sqds;
  const cell = (k: keyof EnemyStructure) => {
    const label = t(`es_${k === 'guns' && key === 'airborne' ? 'nona' : k}` as Key), limit: [number, number] = k === 'men' ? [STRUCTURE_LIMITS.men[0], UNITS[key === 'motor' ? 'mtlb' : 'bmd2'].seats] : STRUCTURE_LIMITS[k];
    if (k === 'coyCal' || k === 'bnCal') return pick(esc, `structure.${k}`, label, s[k], d[k], [[81, '81 mm'], [120, '120 mm']]);
    if (k === 'hq') return pick(esc, `structure.${k}`, label, s[k], d[k], [[1, t('enYes')], [0, t('enNo')]]);
    return num(esc, `structure.${k}`, label, s[k], d[k], limit);
  };
  const sum = t('enSum').replace('{inf}', String(squads)).replace('{car}', String(squads)).replace('{tank}', String(s.tanks * s.coys + s.tankCoy)).replace('{tube}', String(s.coyTubes * s.coys + s.bnMor * s.bnTubes)).replace('{ags}', String(s.ags * s.coys * s.plts));
  return `${head(esc, 'enStr', t('enStrT'))}<div class="enc">${GROUPS.map(([g, keys]) => `<div class="card"><b>${esc(t(g))}</b>${keys.map(cell).join('')}</div>`).join('')}</div><p class="small" id="enSum">${esc(sum)}</p>`;
};
/** Rännak, rünnak ja kaitse. `sum`: kas koosseisu arvud kehtivad, et kolonni pikkust näidata. */
export const tacticsHtml = (esc: Esc, key: SheetKey, x: EnemySheet, sum = true) => `<div class="enc">${PHASES.map((p) => {
  const v = x[p] as any, d = defaultEnemy(key)[p] as any, m = marchSize(x);
  const uses = (group: 'roads' | 'land', keys: readonly string[], word: string) => keys.map((k) => `<div class="row rd"><span class="${v[group][k] === d[group][k] ? '' : 'chg'}">${esc(t(`${word}_${k}` as Key))}</span>${([0, 1, 2] as RoadUse[]).map((n) => `<button data-use="${p}.${group}.${k}" data-v="${n}" class="${v[group][k] === n ? 'on' : ''}" aria-pressed="${v[group][k] === n}">${esc(t(`roadUse_${n}`))}</button>`).join('')}</div>`).join('');
  return `<div class="card" data-ph="${p}">${head(esc, PHASE_CODE[p], t(`ph_${p}`))}
    ${Object.entries(PHASE_LIMITS[p] as Record<string, [number, number]>).map(([k, l]) => num(esc, `${p}.${k}`, t(`ep_${k}${p === 'defend' && (k === 'depth' || k === 'echelons') ? 'D' : ''}` as Key), v[k], d[k], l)).join('')}
    ${p === 'march' && sum ? `<p class="small">${esc(t('enSumMarch').replace('{w}', m.width ? `${m.width} m` : t('enOneCar')).replace('{d}', String(m.depth)))}</p>` : ''}
    <b>${esc(t('enRoads'))}</b>${uses('roads', ROAD_KINDS, 'road')}<b>${esc(t('enLand'))}</b>${uses('land', LANDS, 'land')}</div>`;
}).join('')}</div>`;
/** Relvastus ja läbivus maastikul üksuse liigi kaupa. */
export const armsHtml = (esc: Esc, x: EnemySheet, types: UnitType[]) => `${head(esc, 'enArms', t('enArmsT'))}<p class="small">${esc(t('enTypes'))}</p><div class="enc">${types.map((type) => {
  const a = sheetArms(x, type), d = defaultArms(type), go = goOf(x.go, type), dg = defaultGo(type), i = UNITS[type].indirect;
  const cell = (k: keyof Arms, label: string, max = 40000) => num(esc, `arms.${type}.${k}`, label, a[k], d[k], [0, max]);
  return `<div class="card" data-type="${type}"><b>${esc(t(`ut_${type}`))}</b><small>${esc(t(`enWpn_${type}` as Key))}</small><div class="two">${cell('range', t(i ? 'enRangeI' : 'enRange'))}${i ? cell('minRange', t('arm_minRange')) : cell('far', t('enFar'))}${UNITS[type].lob ? cell('lob', t('enLob')) : ''}${cell('effect', t('arm_effect'), 500)}${cell('harass', t('arm_harass'), 500)}</div>
    <small>${esc(t('enGo'))} ${info('enGo', t('enGo'))}</small><div class="three">${LANDS.map((l) => num(esc, `go.${type}.${l}`, t(`land_${l}`), go[l], dg[l], [0, 150])).join('')}</div></div>`;
}).join('')}</div>`;
/** Muudab ühe välja (`data-k`) ja viib väärtuse piiridesse. Tühi lahter taastab vaikeväärtuse. */
export function setField(key: SheetKey, x: EnemySheet, path: string, raw: string): EnemySheet {
  const [group, a, b] = path.split('.'), d = defaultEnemy(key) as any, v = raw === '' ? undefined : +raw, y = structuredClone(x) as any;
  if (group === 'arms' || group === 'go') { const own = { ...y[group][a as UnitType] }; if (v === undefined) delete own[b as Land]; else own[b as Land] = v; y[group][a] = own; } else y[group][a] = v ?? d[group][a];
  return parseEnemy(key, y);
}
/** Teede ja maastiku nupp (`data-use`). */
export function setUse(x: EnemySheet, b: HTMLElement) { const [p, group, k] = b.dataset.use!.split('.'); (x as any)[p][group][k] = +b.dataset.v!; }

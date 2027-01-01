/**
 * KIHT: FRONTEND. Admini leht „Vastane“: vastase liigi struktuur, relvastus koos läbivusega ning taktika rännakul, rünnakul ja kaitses.
 * Kuju, vaikeväärtused ja piirid on mängumootoris (enemy.ts). Salvestatud lehed on serveris (tabel enemy_forces, /api/enemy); brauser
 * hoiab neist koopiat, et tüüpüksused ja valmis mängud tehtaks alati kehtiva lehe järgi. Plaani lisab lehe main.ts.
 */
import {
  ENEMY_KEYS, LANDS, PHASES, PHASE_LIMITS, ROAD_KINDS, STRUCTURE_LIMITS, UNITS, defaultArms, defaultEnemy, defaultGo, enemyTypes, goOf, marchSize, parseEnemy, sheetArms,
  type Arms, type EnemyKey, type SheetKey, type EnemySheet, type EnemyStructure, type Land, type Phase, type RoadUse, type Side, type UnitType,
} from '@tkm/engine';
import { api, errText } from './account';
import { info } from './help';
import { t, type Key } from './i18n';
import { morph } from './morph';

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

// --- Väljad: samad aknas ja halduse lehel (haldus.ts) ---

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
/** Muudab ühe välja (`data-k`) ja viib väärtuse piiridesse. Tühi lahter taastab vaikeväärtuse. */
export function setField(key: SheetKey, x: EnemySheet, path: string, raw: string): EnemySheet {
  const [group, a, b] = path.split('.'), d = defaultEnemy(key) as any, v = raw === '' ? undefined : +raw, y = structuredClone(x) as any;
  if (group === 'arms' || group === 'go') { const own = { ...y[group][a as UnitType] }; if (v === undefined) delete own[b as Land]; else own[b as Land] = v; y[group][a] = own; } else y[group][a] = v ?? d[group][a];
  return parseEnemy(key, y);
}
/** Teede ja maastiku nupp (`data-use`). */
export function setUse(x: EnemySheet, b: HTMLElement) { const [p, group, k] = b.dataset.use!.split('.'); (x as any)[p][group][k] = +b.dataset.v!; }

// --- Aken ---

interface Opts { esc: Esc; toast: (s: string) => void; key?: EnemyKey; sides: Side[]; /** Kas avatud plaani reegleid tohib muuta. */ plan: boolean; use: (key: EnemyKey, side: Side, org: boolean) => void | Promise<void>; onSaved: () => void }
const TABS = ['str', 'arms', 'tac'] as const;
export async function openEnemyEditor({ esc, toast, key: first, sides, plan, use, onSaved }: Opts) {
  await loadEnemies();
  let key: EnemyKey = first ?? 'motor', x = structuredClone(enemySheet(key)), tab: (typeof TABS)[number] = 'str', dirty = false, sure = '', busy = false, org = false, side: Side = sides.includes('r') ? 'r' : sides[0];
  const arms = () => `${head(esc, 'enArms', t('enArmsT'))}<p class="small">${esc(t('enTypes'))}</p><div class="enc">${enemyTypes(key, x.structure).map((type) => {
    const a = sheetArms(x, type), d = defaultArms(type), go = goOf(x.go, type), dg = defaultGo(type), i = UNITS[type].indirect;
    const cell = (k: keyof Arms, label: string, max = 40000) => num(esc, `arms.${type}.${k}`, label, a[k], d[k], [0, max]);
    return `<div class="card" data-type="${type}"><b>${esc(t(`ut_${type}`))}</b><small>${esc(t(`enWpn_${type}` as Key))}</small><div class="two">${cell('range', t(i ? 'enRangeI' : 'enRange'))}${i ? cell('minRange', t('arm_minRange')) : cell('far', t('enFar'))}${UNITS[type].lob ? cell('lob', t('enLob')) : ''}${cell('effect', t('arm_effect'), 500)}${cell('harass', t('arm_harass'), 500)}</div>
      <small>${esc(t('enGo'))} ${info('enGo', t('enGo'))}</small><div class="three">${LANDS.map((l) => num(esc, `go.${type}.${l}`, t(`land_${l}`), go[l], dg[l], [0, 150])).join('')}</div></div>`;
  }).join('')}</div>`;
  const dlg = document.createElement('dialog');
  dlg.className = 'plans orged tactic enemy';
  const draw = () => morph(dlg, `<h2>${esc(t('enTitle'))} ${info('enemy', t('enTitle'))}</h2>
    <div class="acts kinds">${ENEMY_KEYS.map((k) => `<button data-key="${k}" class="${k === key ? 'on' : ''}">${esc(t(sure === `key:${k}` ? 'oeDrop' : `en_${k}`))}</button>`).join('')}</div>
    <div class="acts tabs">${TABS.map((k) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${esc(t(({ str: 'enStrT', arms: 'enArmsT', tac: 'enTacT' } as const)[k]))}</button>`).join('')}</div>
    <div class="tbody" id="en_${tab}">${tab === 'str' ? structureHtml(esc, key, x) : tab === 'arms' ? arms() : tacticsHtml(esc, key, x)}</div>
    ${plan ? `<div class="card use"><div class="acts"><button data-do="use" ${busy ? 'disabled' : ''}>${esc(t('enUse'))}</button><select data-side aria-label="${esc(t('mySideShort'))}">${sides.map((s) => `<option value="${s}" ${s === side ? 'selected' : ''}>${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</option>`).join('')}</select><label class="chk"><input type="checkbox" data-org ${org ? 'checked' : ''}> ${esc(t('enUseOrg'))}</label></div><small>${esc(t('enUseHelp'))}</small></div>` : ''}
    <div class="acts end"><button data-do="reset" ${busy ? 'disabled' : ''}>${esc(t(sure === 'reset' ? 'deleteSure' : 'enReset'))}</button><span class="grow"></span><button data-do="close">${esc(t(sure === 'close' ? 'oeDrop' : 'close'))}</button><button data-do="save" ${dirty && !busy ? 'class="on"' : 'disabled'}>${esc(t('enSave'))}</button></div>`);

  const send = async (act: 'save' | 'reset', done: Key): Promise<boolean> => {
    busy = true; draw();
    try {
      await sendSheet(act, key, x);
      x = structuredClone(enemySheet(key)); dirty = false; toast(t(done)); onSaved(); return true;
    } catch (e) { toast(errText(e)); return false; } finally { busy = false; draw(); }
  };
  const set = (path: string, raw: string) => { x = setField(key, x, path, raw); dirty = true; };

  dlg.addEventListener('click', async (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>('button');
    if (!b || b.closest('.info') || busy) return;
    const act = b.dataset.do, was = sure;
    sure = '';
    if (b.dataset.key) {
      const k = b.dataset.key as EnemyKey;
      if (k !== key) { if (dirty && was !== `key:${k}`) sure = `key:${k}`; else { key = k; x = structuredClone(enemySheet(k)); dirty = false; } }
    } else if (b.dataset.t) tab = b.dataset.t as typeof tab;
    else if (b.dataset.use) { setUse(x, b); dirty = true; }
    else if (act === 'save') { await send('save', 'enSaved'); return; }
    else if (act === 'reset') { if (was !== 'reset') sure = 'reset'; else { await send('reset', 'enResetDone'); return; } }
    else if (act === 'use') { if (dirty && !(await send('save', 'enSaved'))) return; dlg.close(); await use(key, side, org); return; }
    else if (act === 'close') { if (dirty && was !== 'close') sure = 'close'; else return dlg.close(); }
    else return;
    draw();
  });
  dlg.addEventListener('change', (ev) => {
    const f = ev.target as HTMLInputElement;
    if (f.dataset.k) set(f.dataset.k, f.value);
    else if ('side' in f.dataset) side = f.value as Side;
    else if ('org' in f.dataset) org = f.checked;
    draw();
    // piiridesse viidud väärtus kohe lahtrisse
    if (f.dataset.k) { const again = dlg.querySelector<HTMLInputElement>(`[data-k="${f.dataset.k}"]`); if (again) again.value = again.getAttribute('value') ?? again.value; }
  });
  dlg.addEventListener('cancel', (ev) => { if (dirty) { ev.preventDefault(); sure = 'close'; draw(); } });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg);
  draw();
  dlg.showModal();
}

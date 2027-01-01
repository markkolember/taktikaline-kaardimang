/**
 * KIHT: FRONTEND. Halduse leht eraldi brauseri vahekaardis (haldus.html), ainult adminile: kummagi poole struktuurid, relvastus ja taktika.
 * Vasakul pool, tüüp ja üksuste puu, paremal struktuur pildina (orgpic.ts) koos valitud üksuse väljadega või tüübi taktika. Mõlemal poolel on samad lehed ja väljad.
 *  - Mängu struktuur: puu, mis praegu kehtib (tabel org).
 *  - Valmis tüüp: puu tuleb koodist (forces.ts), muuta saab taktikat ja vastasel koosseisu arve (tabel enemy_forces). Puu muutmiseks tehakse koopia.
 *  - Koopia ehk salvestatud struktuur: puu on tabelis org_templates, taktika tabelis force_sheets.
 * Plaanid ja mängud hoiavad taktikast koopiat, seega siin muutmine neid ei muuda enne, kui vajutatakse „Kasuta avatud plaanis“.
 */
import './style.css';
import { FORCES, RIDE_UNIT, defaultEnemy, enemyTypes, forceOf, forceOrg, isEnemyKey, orgToSide, sheetSide, type EnemySheet, type OrgNode, type SheetKey, type Side, type UnitType } from '@tkm/engine';
import { api, errText, type Me } from './account';
import { armsHtml, enemySheet, loadEnemies, sendSheet, setField, setUse, sheetChanged, structureHtml, tacticsHtml } from './enemyedit';
import type { SavedTemplate } from './forces';
import { info, initHelp } from './help';
import { t, type Key } from './i18n';
import { openLink, type MapTab } from './link';
import { morph } from './morph';
import { orgPanel, type OrgPanel } from './orgedit';
import { roodNames } from './rood';
import { nameOf } from './symbols';
import { openTacticEditor } from './tacticedit';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const el = document.getElementById('hal')!, toastEl = document.getElementById('toast')!;
let toastTimer = 0;
function toast(s: string) {
  toastEl.textContent = s; toastEl.style.display = 'block';
  // taktikalehtede akna kohale
  if (toastEl.showPopover) { toastEl.popover = 'manual'; if (toastEl.matches(':popover-open')) toastEl.hidePopover(); toastEl.showPopover(); }
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (toastEl.style.display = 'none'), 3500);
}

// --- Mis on lahti ---

/** `live`, `key:<tüüp>` või `tpl:<number>`. */
type Pick = string;
interface Open { pick: Pick; name: string; panel: OrgPanel; /** Taktika; mängu struktuuril puudub. */ sheet: EnemySheet | null; base: SheetKey; /** Kas struktuur või taktika on siin lehel muudetav. */ mine: boolean }

/** Kummal poolel struktuur või leht kasutusele läheb: tavaliselt tüübi enda pool, aga sama tüüpi saab mängida ka teisel poolel. */
let target: Side = 'b';
let side: Side = 'b', tab: 'str' | 'arms' | 'tac' = 'str', cur: Open | null = null, dirty = false, sure = '', busy = false;
let saved: SavedTemplate[] = [], maps: MapTab[] = [];

const firstBase = (s: Side): SheetKey => (s === 'b' ? 'own' : 'motor');
const keysOf = (s: Side) => FORCES.filter((f) => f.side === s).map((f) => f.key as SheetKey);
/** Salvestatud struktuurid sellel poolel; vanemal struktuuril poolt ei ole ja see paistab mõlemal. */
const savedOf = (s: Side) => saved.filter((x) => !x.base || sheetSide(x.base) === s);
const isDirty = () => dirty || !!cur?.panel.dirty;
const kindOf = (p: Pick) => p.split(':')[0] as 'live' | 'key' | 'tpl';
const keyOf = (p: Pick) => (kindOf(p) === 'key' ? (p.slice(4) as SheetKey) : null);

async function load(pick: Pick): Promise<Open> {
  const key = keyOf(pick), s = side;
  if (key) { const f = forceOf(key)!, sheet = structuredClone(enemySheet(key)); return { pick, name: nameOf(f), sheet, base: key, mine: true, panel: orgPanel(esc, roodNames(forceOrg(f, s, sheet)), s) }; }
  if (pick === 'live') { const { nodes } = await api<{ nodes: OrgNode[] }>('/api/org'); return { pick, name: t('halLive'), sheet: null, base: firstBase(s), mine: true, panel: orgPanel(esc, roodNames(nodes).filter((n) => n.side === s), s) }; }
  const id = +pick.slice(4), r = await api<{ nodes: OrgNode[]; name: string; base?: SheetKey; sheet?: EnemySheet }>('/api/org/templates/get', { id }), base = r.base ?? firstBase(s);
  return { pick, name: r.name, sheet: r.sheet ?? defaultEnemy(base), base, mine: saved.some((x) => x.id === id && x.mine), panel: orgPanel(esc, roodNames(orgToSide(r.nodes, s)), s) };
}
async function go(pick: Pick) {
  busy = true; draw();
  try { cur = await load(pick); dirty = false; target = side; } catch (e) { toast(errText(e)); } finally { busy = false; draw(); }
}

// --- Vaade ---

const btn = (act: string, label: string, o: { off?: boolean; on?: boolean; danger?: boolean } = {}) => `<button data-do="${act}" class="${o.on ? 'on' : ''}${o.danger ? ' danger' : ''}" ${o.off || busy ? 'disabled' : ''}>${esc(label)}</button>`;
function draw() {
  if (!cur) return;
  const k = kindOf(cur.pick), key = keyOf(cur.pick), p = cur.panel, here = maps[0];
  const item = (pick: Pick, name: string, note = '') => `<button data-p="${esc(pick)}" class="${pick === cur!.pick ? 'on' : ''}" ${busy ? 'disabled' : ''}>${esc(sure === `p:${pick}` ? t('oeDrop') : name)}${note ? ` <small>${esc(note)}</small>` : ''}</button>`;
  const list = savedOf(side);
  const fixed = k === 'key' ? t('halFixed') : !cur.mine ? t('halNotMine') : '';
  const structure = () => `${fixed ? `<p class="note">${esc(fixed)}</p>` : ''}<div class="strcols">${p.picHtml(!fixed && !busy)}
    <div>${key && isEnemyKey(key) && p.root ? structureHtml(esc, key, cur!.sheet!) : ''}
    ${k === 'tpl' && p.root ? `<label for="halName">${esc(t('tplName'))}</label><input id="halName" maxlength="60" value="${esc(cur!.name)}" ${cur!.mine ? '' : 'disabled'}>` : ''}
    <fieldset class="side" ${fixed ? 'disabled' : ''}>${p.toolsHtml()}</fieldset>${p.postsHtml()}</div></div>`;
  const ownNote = () => (cur!.base === 'own' && (k === 'key' ? !sheetChanged('own') : !saved.find((x) => cur!.pick === `tpl:${x.id}`)?.base) ? `<p class="note" id="halOwn">${esc(t('halOwn'))}</p>` : '');
  /** Liigid, mida tüüp kaardile toob, ja masinad, mis struktuuris lisaks on. */
  const types = (): UnitType[] => [...new Set([...enemyTypes(cur!.base, cur!.sheet!.structure), ...p.list().flatMap((n) => n.kit?.veh ?? []).flatMap((i) => RIDE_UNIT[i.key ?? ''] ?? [])])];
  const arms = () => (!cur!.sheet ? `<p class="note">${esc(t('halNoArms'))}</p>` : `<p class="small">${esc(t('halArmsFor'))}</p>${ownNote()}${cur!.mine ? '' : `<p class="note">${esc(t('halNotMine'))}</p>`}<fieldset ${cur!.mine ? '' : 'disabled'}>${armsHtml(esc, cur!.sheet, types())}</fieldset>`);
  const tactics = () => (!cur!.sheet ? `<p class="note">${esc(t('halNoTac'))}</p>` : `<p class="small">${esc(t('halTacFor'))}</p>
    ${ownNote()}
    ${cur!.mine ? '' : `<p class="note">${esc(t('halNotMine'))}</p>`}<fieldset ${cur!.mine ? '' : 'disabled'}>${tacticsHtml(esc, cur!.base, cur!.sheet, !!key && isEnemyKey(key))}</fieldset>
    <div class="acts">${btn('sheets', t('tacTitle'))}<small>${esc(t('halSheets'))}</small></div>`);
  morph(el, `<header><h1>${esc(t('halTitle'))} ${info('haldus', t('halTitle'))}</h1><span id="halMap" class="small">${esc(here ? t(here.sides.length ? 'halMap' : 'halMapBusy').replace('{n}', here.plan || '–') : t('halNoMap'))}</span><a href="/" target="tkm-kaart">${esc(t('halToMap'))}</a></header>
    <div class="hcols"><nav class="hleft" aria-label="${esc(t('halPick'))}">
      <div class="hside">${(['b', 'r'] as Side[]).map((s) => `<button data-hs="${s}" class="p-${s}${side === s ? ' on' : ''}" aria-pressed="${side === s}" ${busy ? 'disabled' : ''}>${esc(sure === `s:${s}` ? t('oeDrop') : t(s === 'b' ? 'sideB' : 'sideR'))}</button>`).join('')}</div>
      <div class="hlist">${item('live', t('halLive'), t('halLiveN'))}
        <b>${esc(t('halTypes'))}</b>${keysOf(side).map((x) => item(`key:${x}`, nameOf(forceOf(x)!), sheetChanged(x) ? t('halChanged') : '')).join('')}
        <b>${esc(t('halCopies'))}</b>${list.map((x) => item(`tpl:${x.id}`, x.name, x.base ? (x.mine ? '' : x.by ?? '') : t('halNoSide'))).join('') || `<p class="small">${esc(t('halNone'))}</p>`}${btn('fresh', t('halNew'), { off: isDirty() })}</div>
      <div class="acts"><button data-do="all">${esc(t('oeOpen'))}</button><button data-do="none">${esc(t('oeFold'))}</button></div>
      <div class="tree">${p.treeHtml()}</div></nav>
    <section class="hright"><div class="acts tabs">${(['str', 'arms', 'tac'] as const).map((x) => `<button data-t="${x}" class="${tab === x ? 'on' : ''}" aria-pressed="${tab === x}">${esc(t(({ str: 'enStrT', arms: 'enArmsT', tac: 'enTacT' } as const)[x]))}</button>`).join('')}<b class="hname">${esc(cur.name)}</b></div>
      <div class="hbody" id="h_${tab}">${tab === 'str' ? structure() : tab === 'arms' ? arms() : tactics()}</div>
      <div class="acts end">${btn('copyAll', t('um_copy'), { off: isDirty() })}
        ${k === 'tpl' && cur.mine ? btn('delAll', t(sure === 'delAll' ? 'deleteSure' : 'del'), { danger: true }) : ''}${key ? btn('reset', t(sure === 'reset' ? 'deleteSure' : 'enReset'), { off: !sheetChanged(key) && !isDirty() }) : ''}
        ${p.undo ? btn('undo', t('undo')) : ''}<span class="grow"></span>
        ${k !== 'live' ? `<select id="halFor" aria-label="${esc(t('halFor'))}" title="${esc(t('halFor'))}">${(['b', 'r'] as Side[]).map((s) => `<option value="${s}" ${s === target ? 'selected' : ''}>${esc(t(s === 'b' ? 'halForB' : 'halForR'))}</option>`).join('')}</select>` : ''}
        ${tab === 'str' && k !== 'live' ? btn('live', t(sure === 'live' ? 'halLiveSure' : 'halToLive')) : ''}${tab !== 'str' && cur.sheet ? btn('use', t('enUse'), { off: !here?.sides.includes(target) }) : ''}
        ${btn('save', t('enSave'), { off: !isDirty() || !cur.mine, on: isDirty() })}</div></section></div>`);
}

// --- Salvestamine ja kasutamine ---

const link = openLink((m) => {
  if (m.act === 'here') { maps = [...maps.filter((x) => x.id !== m.id), m].sort((a, b) => b.at - a.at); draw(); }
  else if (m.act === 'done' && m.id === maps[0]?.id) toast(t(m.ok ? 'halUsed' : 'halUseFail'));
});
/** Küsib uuesti, millised kaardid on lahti: suletud vahekaart ei vasta. */
function look() { maps = []; link.send({ act: 'who' }); setTimeout(draw, 300); }

async function save(): Promise<boolean> {
  const c = cur!, k = kindOf(c.pick), key = keyOf(c.pick);
  busy = true; draw();
  try {
    if (key) await sendSheet('save', key, c.sheet!);
    else if (k === 'live') {
      // server asendab mõlema poole puu korraga: teine pool võetakse vahetult enne, et vahepeal tehtu ei kaoks
      const { nodes } = await api<{ nodes: OrgNode[] }>('/api/org');
      await api('/api/org/import', { nodes: [...nodes.filter((n) => n.side !== side), ...c.panel.list()] });
    } else {
      if (!c.name.trim()) throw new Error('noName');
      saved = (await api<{ templates: SavedTemplate[] }>('/api/org/templates/put', { id: +c.pick.slice(4), name: c.name, nodes: orgToSide(c.panel.list(), 'b'), base: c.base, sheet: c.sheet })).templates;
    }
    dirty = false; c.panel.touch(false); link.send({ act: 'saved' }); toast(t('halSaved')); return true;
  } catch (e) { toast(errText(e)); return false; } finally { busy = false; draw(); }
}
/** Koopia salvestub kohe omaette struktuurina ja avaneb muutmiseks. */
async function copyAll() {
  const c = cur!, used = new Set(saved.map((x) => x.name));
  let name = '', i = 1;
  do name = `${c.name.slice(0, 46)} (${t('tplCopy')}${i > 1 ? ` ${i}` : ''})`; while (i++ < 99 && used.has(name));
  busy = true; draw();
  try {
    const r = await api<{ id: number; templates: SavedTemplate[] }>('/api/org/templates/put', { id: null, name, nodes: orgToSide(c.panel.list(), 'b'), base: c.base, sheet: c.sheet ?? structuredClone(enemySheet(c.base)) });
    saved = r.templates; link.send({ act: 'saved' }); await go(`tpl:${r.id}`); toast(t('halCopied'));
  } catch (e) { toast(errText(e)); } finally { busy = false; draw(); }
}
/** Uus tühi pataljon: salvestub kohe ja avaneb ehitamiseks. */
async function fresh() {
  const used = new Set(saved.map((x) => x.name)), base = firstBase(side);
  let name = t('halNewName'), i = 1;
  while (used.has(name)) name = `${t('halNewName')} ${++i}`;
  const nodes: OrgNode[] = [{ id: 'b', side: 'b', parent: null, kind: 'bn', name: `1. ${t('k_bn').toLowerCase()}`, lead: false, sort: 0 }, { id: 'b.u', side: 'b', parent: 'b', kind: 'pos', name: t('lead_bn'), lead: true, sort: 0 }];
  busy = true; draw();
  try {
    const r = await api<{ id: number; templates: SavedTemplate[] }>('/api/org/templates/put', { id: null, name, nodes, base, sheet: structuredClone(enemySheet(base)) });
    saved = r.templates; link.send({ act: 'saved' }); tab = 'str'; await go(`tpl:${r.id}`);
  } catch (e) { toast(errText(e)); } finally { busy = false; draw(); }
}
async function run(act: string, was: string) {
  const c = cur!, key = keyOf(c.pick);
  if (act === 'save') await save();
  else if (act === 'copyAll') await copyAll();
  else if (act === 'fresh') await fresh();
  else if (act === 'sheets') {
    try {
      const { nodes } = await api<{ nodes: OrgNode[] }>('/api/org');
      await openTacticEditor({ esc, toast, org: nodes, sides: [side], place: (tactic, s) => { if (maps[0]?.sides.includes(s)) link.send({ act: 'place', to: maps[0].id, side: s, tactic }); else toast(t('halNoMap')); } });
    } catch (e) { toast(errText(e)); }
  } else if (act === 'use') {
    if (isDirty() && c.mine && !(await save())) return;
    const to = maps[0];
    if (to) link.send({ act: 'use', to: to.id, side: target, key: c.base, sheet: c.sheet! });
  } else if (act === was) {
    // teine vajutus: kustutamine, vaikeväärtused või struktuuri kasutuselevõtt
    busy = true; draw();
    try {
      if (act === 'delAll') { saved = (await api<{ templates: SavedTemplate[] }>('/api/org/templates/delete', { id: +c.pick.slice(4) })).templates; dirty = false; await go(`key:${firstBase(side)}`); }
      else if (act === 'reset') { await sendSheet('reset', key!); await go(c.pick); toast(t('enResetDone')); }
      else if (act === 'live') { if (isDirty() && c.mine && !(await save())) return; await api('/api/org/templates/apply', { ...(key ? { key } : { id: +c.pick.slice(4) }), side: target }); toast(t('forceOrgDone')); }
      link.send({ act: 'saved' });
    } catch (e) { toast(errText(e)); } finally { busy = false; }
  } else sure = act;
  draw();
}

// --- Klõpsud ja väljad ---

el.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || !cur || busy || b.closest('.info')) return;
  const was = sure;
  sure = '';
  if (b.dataset.hs) {
    const s = b.dataset.hs as Side;
    if (s === side) return draw();
    if (isDirty() && was !== `s:${s}`) { sure = `s:${s}`; return draw(); }
    side = s; return void go(`key:${firstBase(s)}`);
  }
  if (b.dataset.p) {
    if (b.dataset.p === cur.pick) return draw();
    if (isDirty() && was !== `p:${b.dataset.p}`) { sure = `p:${b.dataset.p}`; return draw(); }
    return void go(b.dataset.p);
  }
  if (b.dataset.t) { tab = b.dataset.t as typeof tab; return draw(); }
  if (b.dataset.use) { setUse(cur.sheet!, b); dirty = true; return draw(); }
  // puus üksuse valimine viib selle struktuuri juurde
  if (b.dataset.n) tab = 'str';
  if (cur.panel.click(b)) { also(); return draw(); }
  if (b.dataset.do) void run(b.dataset.do, was);
});
el.addEventListener('change', (e) => {
  const x = e.target as HTMLInputElement, c = cur;
  if (!c) return;
  sure = ''; c.panel.calm();
  if (x.id === 'halFor') { target = x.value as Side; return draw(); }
  if (x.dataset.k) {
    c.sheet = setField(c.base, c.sheet!, x.dataset.k, x.value); dirty = true;
    if (x.dataset.k.startsWith('structure.')) c.panel.replace(roodNames(forceOrg(forceOf(c.base)!, side, c.sheet)));
    draw();
    // piiridesse viidud väärtus kohe lahtrisse
    const again = el.querySelector<HTMLInputElement>(`[data-k="${x.dataset.k}"]`);
    if (again) again.value = again.getAttribute('value') ?? again.value;
  } else if (x.id === 'halName') { c.name = x.value.trim(); dirty = true; draw(); }
  else if (c.panel.input(x)) { also(); draw(); }
});
/** Kui muudatus läks ka samasugustesse üksustesse, öeldakse, mitmesse. */
function also() { const n = cur?.panel.also ?? 0; if (n) toast(t('bldAlso').replace('{n}', String(n))); }
// tekst struktuuriks: eelvaade muutub kirjutamise ajal
el.addEventListener('input', (e) => { const x = e.target as HTMLInputElement; if (x.dataset.orgtext !== undefined && cur?.panel.input(x)) draw(); });
// lohistamine pildil ja puus: teise üksuse alla või samasuguse ette
let drag = '';
const over = (e: DragEvent) => (drag ? (e.target as HTMLElement).closest?.<HTMLElement>('[data-drop]') ?? null : null), unmark = () => el.querySelectorAll('.over').forEach((x) => x.classList.remove('over'));
el.addEventListener('dragstart', (e) => { const g = (e.target as HTMLElement).closest?.<HTMLElement>('[data-drag]'); drag = g?.dataset.drag ?? ''; if (drag) { e.dataTransfer!.setData('text/plain', drag); e.dataTransfer!.effectAllowed = 'move'; } });
el.addEventListener('dragover', (e) => { const o = over(e); if (!o) return; e.preventDefault(); if (!o.classList.contains('over')) { unmark(); o.classList.add('over'); } });
el.addEventListener('drop', (e) => { const o = over(e); if (!o || !cur) return; e.preventDefault(); unmark(); if (drag !== o.dataset.drop && !cur.panel.drop(drag, o.dataset.drop!)) toast(t('bldNoDrop')); drag = ''; also(); draw(); });
el.addEventListener('dragend', () => { drag = ''; unmark(); });
el.addEventListener('toggle', (e) => cur?.panel.toggle(e.target as HTMLDetailsElement), true);
addEventListener('focus', look);
addEventListener('beforeunload', (e) => { if (isDirty()) e.preventDefault(); });

// --- Algus: ainult admin ---

async function start() {
  document.title = t('halTitle');
  initHelp();
  let me: Me | null = null, why: Key = 'halLogin';
  try { me = (await api<{ user: Me | null }>('/api/me')).user; } catch { why = 'err_noServer'; }
  if (!me?.admin) { el.innerHTML = `<div class="hstop"><h1>${esc(t('halTitle'))}</h1><p>${esc(t(me ? 'halAdminOnly' : why))}</p><a href="/">${esc(t('halToMap'))}</a></div>`; return; }
  await loadEnemies();
  try { saved = (await api<{ templates: SavedTemplate[] }>('/api/org/templates')).templates; } catch (e) { toast(errText(e)); }
  cur = await load(`key:${firstBase(side)}`);
  draw(); look();
}
void start();

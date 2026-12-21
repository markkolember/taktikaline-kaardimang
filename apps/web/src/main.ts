import './style.css';
import type { Feature } from 'geojson';
import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import * as mgrs from 'mgrs';
import {
  CONTROL_RADIUS, UNITS, decodeTerrain, toLngLat, toLocal, type Roe, type Side, type UnitType,
} from '@tkm/engine';
import { LANGS, lang, setLang, t, type Key } from './i18n';
import {
  BRANCHES, CATALOG, ECHELONS, ROLES, app6Sidc, entry, loadApp6, nameOf, sidcFor, symbolImage, symbolSvg, unitSidc,
  type Aff, type RoleKey,
} from './symbols';
import {
  GRAPHIC_TYPES, IS_AREA, MIN_POINTS, PlanStore, emptyPlan, uid, validatePlan,
  type GraphicFeature, type GraphicType, type LngLat, type SymbolFeature,
} from './plan';
import { loadSettings, saveSettings, splitUnit } from './settings';
import { COLORS, bboxRing, graphicToGeoJSON } from './geometry';
import { applyBasemap, circle, createMap, ensureImage, setData } from './mapview';
import { BASEMAPS, OVERLAYS } from './maplayers';
import { MAX_AREA_M, scanTerrain, terrainCanvas } from './terrainScan';
import {
  LocalSession, NetSession, gameUnits, nextSpeed, rosterMap, scenarioFromPlan, type Peers, type Session, type StateMsg,
} from './session';
import {
  api, currentRole, currentUser, errText, logout, orgNodes, orgOptions, roleLabel, showLobby, sideOfRole, startAccount,
} from './account';

// ---------------------------------------------------------------- olek
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const store = new PlanStore();
const settings = loadSettings();
const map = createMap($('map'), settings);

type Tool = 'select' | 'symbol' | 'route' | 'delete' | `g:${GraphicType}`;
let mode: 'plan' | 'play' = 'plan';
let tool: Tool = 'select';
let selected: string | null = null;
let rightTab: 'props' | 'layers' | 'config' | 'game' = 'props';
let gal = { key: 'inf', aff: 'F' as Aff, echelon: 'B', q: '', tab: 'nato' as 'main' | 'nato', svc: 'land' as string, set: '10', app6: '', mod1: '00', mod2: '00' };
/** Kogu NATO kataloog (APP-6D), laetakse alles siis, kui seda vaja on. */
let app6: typeof import('./app6') | null = null;
function needApp6(after: () => void) {
  if (app6) return;
  loadApp6().then(async () => { app6 = await import('./app6'); after(); }).catch(() => toast(t('app6Fail')));
}
const app6Name = (code: string) => {
  const set = app6?.APP6_SETS.find((s) => s.code === code.slice(0, 2));
  return set?.items.find((i) => i[0] === code.slice(2, 8))?.[1] ?? code;
};
let draft: LngLat[] = [];
let cursor: LngLat | null = null;
let busy = '';

let session: Session | null = null;
let state: StateMsg | null = null;
let gameSel: string | null = null;
let waypointMode = false;
let rosters: Record<string, string[]> = {};
let peers: Peers = { b: 0, r: 0, a: 0 };
/** Kas teisel poolel on keegi (mängu looja ootab teist mängijat). */
const peerConnected = () => !session || session.role.kind === 'admin' || peers[session.side === 'b' ? 'r' : 'b'] > 0;

// ---------------------------------------------------------------- abi
function toast(text: string) {
  const el = $('toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout((toast as any).t);
  (toast as any).t = setTimeout(() => (el.style.display = 'none'), 3500);
}
const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const toMgrs = (p: LngLat) => { try { return mgrs.forward(p, 5).replace(/^(\d+[A-Z])([A-Z]{2})(\d{5})(\d{5})$/, '$1 $2 $3 $4'); } catch { return ''; } };
const fromMgrs = (s: string): LngLat | null => { try { const p = mgrs.toPoint(s.replace(/\s+/g, '')); return [p[0], p[1]]; } catch { return null; } };
const affColor = (a: Aff) => (a === 'F' ? COLORS.b : a === 'H' ? COLORS.r : '#2a9d3a');
const layerVisible = (id: string) => store.plan.layers.find((l) => l.id === id)?.visible !== false;
const GAME_KEY: Record<UnitType, string> = { inf: 'inf', mech: 'mechinf', rec: 'recon', mor: 'mortar', boat: 'patrol' };

const ICON = {
  select: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 2l9 6-4 1 2 5-2 1-2-5-3 3z" fill="currentColor"/></svg>',
  dot: '<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>',
};

// ---------------------------------------------------------------- ülemine riba
function renderTop() {
  $('top').innerHTML = `
    <h1>${esc(t('appTitle'))}</h1>
    <div class="tabs">
      <button id="mPlan" class="${mode === 'plan' ? 'on' : ''}">${esc(t('plan'))}</button>
      <button id="mPlay" class="${mode === 'play' ? 'on' : ''}">${esc(t('play'))}</button>
    </div>
    <input id="planName" value="${esc(store.plan.name)}" aria-label="Plaani nimi" ${mode === 'play' ? 'disabled' : ''}>
    <span class="grow small">${esc(busy)}</span>
    ${currentUser() ? `<button id="roleBtn" class="role" title="${esc(t('switchRole'))}" ${mode === 'play' ? 'disabled' : ''}>${esc(currentUser()!.username)} · ${esc(roleLabel())}</button>
    <button id="logoutBtn">${esc(t('logout'))}</button>` : ''}
    <label for="langSel" class="small" style="margin:0">${esc(t('lang'))}</label>
    <select id="langSel">${LANGS.map((l) => `<option value="${l.code}" ${l.code === lang() ? 'selected' : ''}>${l.name}</option>`).join('')}</select>`;
  $('mPlan').onclick = () => { if (mode === 'play') quitGame(); };
  $('mPlay').onclick = () => { rightTab = 'game'; renderRight(); };
  $<HTMLInputElement>('planName').onchange = (e) => store.change((p) => (p.name = (e.target as HTMLInputElement).value.slice(0, 80)));
  $<HTMLSelectElement>('langSel').onchange = (e) => { setLang((e.target as HTMLSelectElement).value); renderAll(); };
  document.getElementById('roleBtn')?.addEventListener('click', () => showLobby());
  document.getElementById('logoutBtn')?.addEventListener('click', () => { quitGame(); logout(); });
}

// ---------------------------------------------------------------- vasak serv: tegevusmenüü
function btn(id: string, label: string, on = false, icon = ICON.dot, disabled = false) {
  return `<button id="${id}" class="${on ? 'on' : ''}" ${disabled ? 'disabled' : ''}>${icon}<span>${esc(label)}</span></button>`;
}

function renderLeft() {
  const el = $('left');
  if (mode === 'plan') {
    el.innerHTML = [
      btn('tSelect', t('select'), tool === 'select', ICON.select),
      btn('tSymbol', t('addSymbol'), tool === 'symbol', symbolSvg(sidcFor('inf', 'F', '-'), 12)),
      btn('tRoute', t('route'), tool === 'route'),
      btn('tDelete', t('del'), tool === 'delete'),
      `<div class="grp">${esc(t('drawGroup'))}</div>`,
      ...GRAPHIC_TYPES.map((g) => btn('g_' + g, t(('g_' + g) as Key), tool === `g:${g}`)),
      `<div class="grp">${esc(t('planGroup'))}</div>`,
      btn('aArea', t('area')),
      btn('aUndo', t('undo')),
      btn('aRedo', t('redo')),
      `<div class="grp">${esc(t('fileGroup'))}</div>`,
      btn('fNew', t('newPlan')), btn('fSrvSave', t('srvSave')), btn('fSrvList', t('srvList')), btn('fSave', t('save')), btn('fOpen', t('open')), btn('fPng', t('exportPng')), btn('fPrint', t('print')),
    ].join('');
    const setTool = (x: Tool) => () => { tool = x; draft = []; renderLeft(); renderFlyout(); renderDraft(); };
    $('tSelect').onclick = setTool('select');
    $('tSymbol').onclick = setTool('symbol');
    $('tRoute').onclick = () => {
      const f = store.find(selected);
      if (!f || f.kind !== 'symbol') return toast(t('nothingSelected'));
      setTool('route')();
    };
    $('tDelete').onclick = setTool('delete');
    for (const g of GRAPHIC_TYPES) $('g_' + g).onclick = setTool(`g:${g}`);
    $('aArea').onclick = () => { rightTab = 'game'; renderRight(); setArea(); };
    $('aUndo').onclick = () => store.undo();
    $('aRedo').onclick = () => store.redo();
    $('fNew').onclick = () => { store.replace(emptyPlan()); selected = null; setServerPlan(null); };
    $('fSrvSave').onclick = () => saveToServer(false);
    $('fSrvList').onclick = showPlans;
    $('fSave').onclick = savePlanFile;
    $('fOpen').onclick = () => $('fileInput').click();
    $('fPng').onclick = exportPng;
    $('fPrint').onclick = () => window.print();
    return;
  }
  // mängus: käsud ja oma üksused
  // ainult üksused, mida mängija roll lubab käsutada (struktuuri järgi)
  const v = state?.view;
  const own = v && session ? v.units.filter((u) => session!.cmd.has(u.id)) : [];
  const sel = own.find((u) => u.id === gameSel);
  const roe = sel?.roe;
  el.innerHTML = [
    `<div class="grp">${esc(t('orders'))}</div>`,
    btn('oMove', t('move'), !waypointMode, ICON.select, !sel),
    btn('oWay', t('waypoint'), waypointMode, ICON.dot, !sel),
    btn('oStop', t('stop'), false, ICON.dot, !sel),
    btn('oFree', t('roe_free'), roe === 'free', ICON.dot, !sel),
    btn('oRet', t('roe_return'), roe === 'return', ICON.dot, !sel),
    btn('oHold', t('roe_hold'), roe === 'hold', ICON.dot, !sel),
    btn('oSmoke', `${t('smoke')} (${sel?.smoke ?? 0})`, false, ICON.dot, !sel || !sel.smoke),
    `<p class="small">${esc(t('orderHelp'))}</p>`,
    `<div class="grp">${esc(t('myUnits'))}</div>`,
    `<div class="units">${own.map((u) => `<button data-u="${esc(u.id)}" class="${u.id === gameSel ? 'on' : ''}"><span style="flex:1">${esc(u.name)}<div class="hpbar" style="width:${Math.max(0, u.hp)}%"></div></span></button>`).join('')}</div>`,
  ].join('');
  if (!sel) return;
  const send = (o: Parameters<Session['order']>[0]) => session?.order(o);
  $('oMove').onclick = () => { waypointMode = false; renderLeft(); };
  $('oWay').onclick = () => { waypointMode = true; renderLeft(); };
  $('oStop').onclick = () => send({ kind: 'stop', unitId: sel.id });
  const setRoe = (r: Roe) => () => send({ kind: 'roe', unitId: sel.id, roe: r });
  $('oFree').onclick = setRoe('free'); $('oRet').onclick = setRoe('return'); $('oHold').onclick = setRoe('hold');
  $('oSmoke').onclick = () => send({ kind: 'smoke', unitId: sel.id });
}

$('left').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-u]') as HTMLElement | null;
  if (!b || !state) return;
  gameSel = b.dataset.u!;
  const u = state.view.units.find((x) => x.id === gameSel);
  if (u && session) map.easeTo({ center: toLngLat(session.scenario.bbox, u.x, u.y) });
  renderLeft(); renderRight(); renderGame();
});

// ---------------------------------------------------------------- tingmärkide galerii
function renderFlyout() {
  const el = $('flyout');
  el.hidden = !(mode === 'plan' && tool === 'symbol');
  if (el.hidden) return;
  const tabs = `<div class="tabs">${(['main', 'nato'] as const).map((k) => `<button data-gt="${k}" class="${gal.tab === k ? 'on' : ''}">${esc(t(k === 'main' ? 'galMain' : 'galNato'))}</button>`).join('')}</div>`;
  if (gal.tab === 'nato') return renderNatoGallery(el, tabs);
  const q = gal.q.trim().toLowerCase();
  const groups = (Object.keys(BRANCHES) as (keyof typeof BRANCHES)[]).map((b) => {
    const items = CATALOG.filter((c) => c.branch === b && (!q || nameOf(c).toLowerCase().includes(q)));
    if (!items.length) return '';
    return `<h3>${esc(nameOf(BRANCHES[b]))}</h3><div class="gal">${items.map((c) =>
      `<button data-k="${c.key}" class="${c.key === gal.key ? 'on' : ''}" title="${esc(nameOf(c))}">${symbolSvg(sidcFor(c.key, gal.aff, c.echelon ?? gal.echelon), 22)}<span>${esc(nameOf(c))}</span></button>`).join('')}</div>`;
  }).join('');
  el.innerHTML = `
    ${tabs}
    <div class="svc">${(['F', 'H'] as Aff[]).map((a) => `<button data-gaff="${a}" class="${a === gal.aff ? 'on' : ''} aff-${a}">${esc(t(a === 'F' ? 'galOwn' : 'galEnemy'))}</button>`).join('')}</div>
    <input id="galQ" placeholder="${esc(t('search'))}" value="${esc(gal.q)}">
    <label>${esc(t('affiliation'))}</label>
    <select id="galAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === gal.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select>
    <label>${esc(t('echelon'))}</label>
    <select id="galEch">${ECHELONS.map((e) => `<option value="${e.code}" ${e.code === gal.echelon ? 'selected' : ''}>${esc(nameOf(e))}</option>`).join('')}</select>
    ${groups}`;
  const qEl = $<HTMLInputElement>('galQ');
  qEl.oninput = () => { gal.q = qEl.value; renderFlyout(); const n = $<HTMLInputElement>('galQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  $<HTMLSelectElement>('galAff').onchange = (e) => { gal.aff = (e.target as HTMLSelectElement).value as Aff; renderFlyout(); };
  $<HTMLSelectElement>('galEch').onchange = (e) => { gal.echelon = (e.target as HTMLSelectElement).value; renderFlyout(); };
  el.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => (b.onclick = () => { gal.key = b.dataset.k!; renderFlyout(); }));
  bindGalTabs(el);
  el.querySelectorAll<HTMLElement>('[data-gaff]').forEach((b) => (b.onclick = () => { gal.aff = b.dataset.gaff as Aff; renderFlyout(); }));
}

function bindGalTabs(el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('[data-gt]').forEach((b) => (b.onclick = () => { gal.tab = b.dataset.gt as typeof gal.tab; renderFlyout(); }));
}

const NATO_LIMIT = 150;
function renderNatoGallery(el: HTMLElement, tabs: string) {
  if (!app6) {
    el.innerHTML = `${tabs}<p class="small">${esc(t('loading'))}</p>`;
    bindGalTabs(el);
    needApp6(() => { renderFlyout(); renderPlanMap(); renderRight(); });
    return;
  }
  const svc = app6.SERVICES.find((x) => x.key === gal.svc) ?? app6.SERVICES[0];
  const sets = app6.APP6_SETS.filter((s) => (svc.sets as readonly string[]).includes(s.code));
  const set = sets.find((s) => s.code === gal.set) ?? sets[0];
  const setName = (code: string) => { const n = app6!.SET_NAMES[code]; return n ? nameOf(n) : code; };
  const q = gal.q.trim().toLowerCase();
  // otsing käib kõigis komplektides, ilma otsinguta näidatakse valitud komplekti
  const found = (q ? app6.APP6_SETS : [set]).flatMap((s) => s.items.filter((i) => !q || i[1].toLowerCase().includes(q) || i[0].startsWith(q)).map((i) => ({ s, i })));
  const mods = (list: [string, string][], cur: string, id: string, label: Key) => list.length
    ? `<label>${esc(t(label))}</label><select id="${id}"><option value="00">–</option>${list.map(([c, n]) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '';
  const codeOf = (setCode: string, ent: string) => setCode + ent + (setCode === set.code ? gal.mod1 + gal.mod2 : '0000');
  el.innerHTML = `
    ${tabs}
    <input id="galQ" placeholder="${esc(t('search'))}" value="${esc(gal.q)}">
    <div class="svc">${app6.SERVICES.map((x) => `<button data-svc="${x.key}" class="${x.key === svc.key ? 'on' : ''}">${esc(nameOf(x))}</button>`).join('')}</div>
    <div class="svc">${(['F', 'H'] as Aff[]).map((a) => `<button data-gaff="${a}" class="${a === gal.aff ? 'on' : ''} aff-${a}">${esc(t(a === 'F' ? 'galOwn' : 'galEnemy'))}</button>`).join('')}</div>
    <label>${esc(t('symbolSet'))}</label>
    <select id="galSet">${sets.map((s) => `<option value="${s.code}" ${s.code === set.code ? 'selected' : ''}>${esc(setName(s.code))} (${s.items.length})</option>`).join('')}</select>
    <div class="row"><div><label>${esc(t('affiliation'))}</label><select id="galAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === gal.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select></div>
    <div><label>${esc(t('echelon'))}</label><select id="galEch">${ECHELONS.map((e) => `<option value="${e.code}" ${e.code === gal.echelon ? 'selected' : ''}>${esc(nameOf(e))}</option>`).join('')}</select></div></div>
    ${mods(set.mod1, gal.mod1, 'galM1', 'mod1')}${mods(set.mod2, gal.mod2, 'galM2', 'mod2')}
    <p class="small">${esc(t('natoNote'))}</p>
    ${found.length > NATO_LIMIT ? `<p class="small">${esc(t('shownOf').replace('{n}', String(NATO_LIMIT)).replace('{m}', String(found.length)))}</p>` : ''}
    ${found.length ? '' : `<p class="small">${esc(t('nothingFound'))}</p>`}
    <div class="gal">${found.slice(0, NATO_LIMIT).map(({ s, i }) => {
      const code = codeOf(s.code, i[0]);
      return `<button data-a6="${code}" class="${gal.app6.slice(0, 8) === code.slice(0, 8) ? 'on' : ''}" title="${esc(setName(s.code))}: ${esc(i[1])}">${symbolSvg(app6Sidc(code, gal.aff, gal.echelon), 22)}<span>${esc(i[1])}</span></button>`;
    }).join('')}</div>`;
  bindGalTabs(el);
  const qEl = $<HTMLInputElement>('galQ');
  qEl.oninput = () => { gal.q = qEl.value; renderFlyout(); const n = $<HTMLInputElement>('galQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  el.querySelectorAll<HTMLElement>('[data-svc]').forEach((b) => (b.onclick = () => {
    gal.svc = b.dataset.svc!;
    const first = app6!.SERVICES.find((x) => x.key === gal.svc)!.sets[0];
    gal.set = first; gal.mod1 = gal.mod2 = '00';
    renderFlyout();
  }));
  el.querySelectorAll<HTMLElement>('[data-gaff]').forEach((b) => (b.onclick = () => { gal.aff = b.dataset.gaff as Aff; renderFlyout(); }));
  $<HTMLSelectElement>('galSet').onchange = (e) => { gal.set = (e.target as HTMLSelectElement).value; gal.mod1 = gal.mod2 = '00'; gal.q = ''; renderFlyout(); };
  $<HTMLSelectElement>('galAff').onchange = (e) => { gal.aff = (e.target as HTMLSelectElement).value as Aff; renderFlyout(); };
  $<HTMLSelectElement>('galEch').onchange = (e) => { gal.echelon = (e.target as HTMLSelectElement).value; renderFlyout(); };
  const upMods = () => { if (gal.app6.slice(0, 2) === set.code) gal.app6 = gal.app6.slice(0, 8) + gal.mod1 + gal.mod2; renderFlyout(); };
  document.getElementById('galM1')?.addEventListener('change', (e) => { gal.mod1 = (e.target as HTMLSelectElement).value; upMods(); });
  document.getElementById('galM2')?.addEventListener('change', (e) => { gal.mod2 = (e.target as HTMLSelectElement).value; upMods(); });
  el.querySelectorAll<HTMLElement>('[data-a6]').forEach((b) => (b.onclick = () => {
    const code = b.dataset.a6!;
    if (code.slice(0, 2) !== gal.set) { gal.set = code.slice(0, 2); gal.mod1 = gal.mod2 = '00'; }
    gal.app6 = code;
    renderFlyout();
  }));
}

// ---------------------------------------------------------------- parem serv
function renderRight() {
  const el = $('right');
  const tabs = (['props', 'layers', 'config', 'game'] as const).map((k) => `<button data-tab="${k}" class="${rightTab === k ? 'on' : ''}">${esc(t(k))}</button>`).join('');
  el.innerHTML = `<div class="tabs">${tabs}</div><div class="body" id="rbody"></div>`;
  el.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => (b.onclick = () => { rightTab = b.dataset.tab as typeof rightTab; renderRight(); }));
  const body = $('rbody');
  if (rightTab === 'props') (mode === 'play' ? renderUnitInfo : renderProps)(body);
  else if (rightTab === 'layers') renderLayers(body);
  else if (rightTab === 'config') renderConfig(body);
  else renderGamePanel(body);
}

function renderProps(body: HTMLElement) {
  const f = store.find(selected);
  if (!f) { body.innerHTML = `<p class="small">${esc(t('nothingSelected'))}</p>`; return; }
  const upd = (fn: (x: any) => void) => store.change((p) => { const x = p.features.find((y) => y.id === f.id); if (x) fn(x); });
  if (f.kind === 'symbol') {
    const e = entry(f.key);
    body.innerHTML = `
      <div style="text-align:center">${symbolSvg(unitSidc(f), 40)}</div>
      <label>${esc(t('type'))}</label>
      <select id="pKey">${f.app6 ? `<option value="nato" selected>NATO: ${esc(app6Name(f.app6))}</option>` : ''}${CATALOG.map((c) => `<option value="${c.key}" ${c.key === f.key ? 'selected' : ''}>${esc(nameOf(BRANCHES[c.branch]))}: ${esc(nameOf(c))}</option>`).join('')}</select>
      <div class="row"><div><label>${esc(t('affiliation'))}</label><select id="pAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === f.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select></div>
      <div><label>${esc(t('echelon'))}</label><select id="pEch">${ECHELONS.map((x) => `<option value="${x.code}" ${x.code === f.echelon ? 'selected' : ''}>${esc(nameOf(x))}</option>`).join('')}</select></div></div>
      <label><input type="checkbox" id="pHq" ${f.hq ? 'checked' : ''}> ${esc(t('hq'))}</label>
      <label>${esc(t('designation'))}</label><input id="pDes" value="${esc(f.designation)}">
      <label>${esc(t('higher'))}</label><input id="pHigh" value="${esc(f.higher)}">
      <label>${esc(t('info'))}</label><input id="pInfo" value="${esc(f.info)}">
      <label>${esc(t('coords'))}</label><input id="pPos" value="${esc(toMgrs(f.pos))}">
      <p class="small">${esc(f.pos[1].toFixed(5))}, ${esc(f.pos[0].toFixed(5))}</p>
      <p class="small">${e.game ? `${esc(t('inGame'))}: ${esc(UNITS[e.game].name)}` : esc(t('notInGame'))}</p>
      ${e.game && (f.aff === 'F' || f.aff === 'H') ? `<label>${esc(t('orgUnit'))}</label>
        <select id="pOrg"><option value="">${esc(t('orgNone'))}</option>${orgOptions(f.aff === 'F' ? 'b' : 'r').map(({ node, depth }) =>
          `<option value="${esc(node.id)}" ${node.id === f.org ? 'selected' : ''}>${'\u00a0\u00a0'.repeat(depth)}${esc(node.name)}</option>`).join('')}</select>` : ''}
      ${e.game ? `<label>${esc(t('routePoints'))}: ${f.route.length}</label><div class="row"><button id="pRoute">${esc(t('route'))}</button><button id="pClr" ${f.route.length ? '' : 'disabled'}>${esc(t('clearRoute'))}</button></div>
        <label>${esc(t('roe_free'))} / ${esc(t('roe_return'))} / ${esc(t('roe_hold'))}</label>
        <select id="pRoe">${(['free', 'return', 'hold'] as Roe[]).map((r) => `<option value="${r}" ${r === f.roe ? 'selected' : ''}>${esc(t(('roe_' + r) as Key))}</option>`).join('')}</select>` : ''}
      <h3>${esc(t('strength'))}: ${f.roster.length} ${esc(t('men'))}</h3>
      <div class="roster">${f.roster.map((r, i) => `<div class="row"><select data-ri="${i}">${(Object.keys(ROLES) as RoleKey[]).map((k) => `<option value="${k}" ${k === r ? 'selected' : ''}>${esc(nameOf(ROLES[k]))} (${ROLES[k].abbr})</option>`).join('')}</select><button data-rdel="${i}" aria-label="Eemalda">✕</button></div>`).join('')}</div>
      <div class="row" style="margin-top:6px"><button id="pAddMan">+ ${esc(t('l_ind'))}</button><button id="pDefRoster">↺</button></div>`;
    $<HTMLSelectElement>('pKey').onchange = (ev) => upd((x: SymbolFeature) => { x.key = (ev.target as HTMLSelectElement).value; if (x.key === 'nato') return; delete x.app6; const ne = entry(x.key); x.echelon = ne.echelon ?? x.echelon; x.roster = [...(ne.roster ?? [])]; });
    $<HTMLSelectElement>('pAff').onchange = (ev) => upd((x: SymbolFeature) => (x.aff = (ev.target as HTMLSelectElement).value as Aff));
    $<HTMLSelectElement>('pEch').onchange = (ev) => upd((x: SymbolFeature) => (x.echelon = (ev.target as HTMLSelectElement).value));
    $<HTMLInputElement>('pHq').onchange = (ev) => upd((x: SymbolFeature) => (x.hq = (ev.target as HTMLInputElement).checked));
    $<HTMLInputElement>('pDes').onchange = (ev) => upd((x: SymbolFeature) => (x.designation = (ev.target as HTMLInputElement).value.slice(0, 30)));
    $<HTMLInputElement>('pHigh').onchange = (ev) => upd((x: SymbolFeature) => (x.higher = (ev.target as HTMLInputElement).value.slice(0, 30)));
    $<HTMLInputElement>('pInfo').onchange = (ev) => upd((x: SymbolFeature) => (x.info = (ev.target as HTMLInputElement).value.slice(0, 60)));
    $<HTMLInputElement>('pPos').onchange = (ev) => {
      const p = fromMgrs((ev.target as HTMLInputElement).value);
      if (!p) return toast('MGRS?');
      upd((x: SymbolFeature) => (x.pos = p));
      map.easeTo({ center: p });
    };
    document.getElementById('pOrg')?.addEventListener('change', (ev) => upd((x: SymbolFeature) => {
      const v = (ev.target as HTMLSelectElement).value;
      if (v) x.org = v; else delete x.org;
    }));
    if (e.game) {
      $('pRoute').onclick = () => { tool = 'route'; renderLeft(); renderFlyout(); };
      $('pClr').onclick = () => upd((x: SymbolFeature) => (x.route = []));
      $<HTMLSelectElement>('pRoe').onchange = (ev) => upd((x: SymbolFeature) => (x.roe = (ev.target as HTMLSelectElement).value as Roe));
    }
    body.querySelectorAll<HTMLSelectElement>('[data-ri]').forEach((s) => (s.onchange = () => upd((x: SymbolFeature) => (x.roster[+s.dataset.ri!] = s.value as RoleKey))));
    body.querySelectorAll<HTMLElement>('[data-rdel]').forEach((b) => (b.onclick = () => upd((x: SymbolFeature) => x.roster.splice(+b.dataset.rdel!, 1))));
    $('pAddMan').onclick = () => upd((x: SymbolFeature) => x.roster.push('rifle'));
    $('pDefRoster').onclick = () => upd((x: SymbolFeature) => (x.roster = [...(entry(x.key).roster ?? [])]));
    return;
  }
  body.innerHTML = `
    <label>${esc(t('type'))}</label>
    <select id="gType">${GRAPHIC_TYPES.filter((g) => IS_AREA[g] === IS_AREA[f.gtype] && (g === 'text') === (f.gtype === 'text')).map((g) => `<option value="${g}" ${g === f.gtype ? 'selected' : ''}>${esc(t(('g_' + g) as Key))}</option>`).join('')}</select>
    <label>${esc(t('label'))}</label><input id="gLabel" value="${esc(f.label)}">
    <label>${esc(t('color'))}</label>
    <select id="gColor">${(['b', 'r', 'k'] as const).map((c) => `<option value="${c}" ${c === f.color ? 'selected' : ''}>${esc(t(('c_' + c) as Key))}</option>`).join('')}</select>
    <h3>${esc(t('vertices'))} (MGRS)</h3>
    ${f.coords.map((p, i) => `<input data-vi="${i}" value="${esc(toMgrs(p))}" style="margin-bottom:3px">`).join('')}`;
  $<HTMLSelectElement>('gType').onchange = (ev) => upd((x: GraphicFeature) => (x.gtype = (ev.target as HTMLSelectElement).value as GraphicType));
  $<HTMLInputElement>('gLabel').onchange = (ev) => upd((x: GraphicFeature) => (x.label = (ev.target as HTMLInputElement).value.slice(0, 60)));
  $<HTMLSelectElement>('gColor').onchange = (ev) => upd((x: GraphicFeature) => (x.color = (ev.target as HTMLSelectElement).value as 'b'));
  body.querySelectorAll<HTMLInputElement>('[data-vi]').forEach((inp) => (inp.onchange = () => {
    const p = fromMgrs(inp.value);
    if (!p) return toast('MGRS?');
    upd((x: GraphicFeature) => (x.coords[+inp.dataset.vi!] = p));
  }));
}

function renderLayers(body: HTMLElement) {
  const p = store.plan;
  body.innerHTML = `<div class="list">${p.layers.map((l) => `
    <div class="item ${l.id === p.activeLayer ? 'on' : ''}">
      <input type="checkbox" data-lv="${esc(l.id)}" ${l.visible ? 'checked' : ''} aria-label="Nähtav">
      <input type="text" data-ln="${esc(l.id)}" value="${esc(l.name)}">
      <button data-la="${esc(l.id)}" title="${esc(t('active'))}">${l.id === p.activeLayer ? '●' : '○'}</button>
      <button data-ld="${esc(l.id)}" ${p.layers.length < 2 ? 'disabled' : ''} aria-label="Kustuta">✕</button>
    </div>`).join('')}</div>
    <button id="addLayer">+ ${esc(t('addLayer'))}</button>`;
  const q = (s: string) => body.querySelectorAll<HTMLInputElement>(s);
  q('[data-lv]').forEach((c) => (c.onchange = () => store.change((pl) => { const l = pl.layers.find((x) => x.id === c.dataset.lv); if (l) l.visible = c.checked; })));
  q('[data-ln]').forEach((c) => (c.onchange = () => store.change((pl) => { const l = pl.layers.find((x) => x.id === c.dataset.ln); if (l) l.name = c.value.slice(0, 60); })));
  q('[data-la]').forEach((c) => (c.onclick = () => store.change((pl) => (pl.activeLayer = c.dataset.la!))));
  q('[data-ld]').forEach((c) => (c.onclick = () => store.change((pl) => {
    pl.layers = pl.layers.filter((l) => l.id !== c.dataset.ld);
    pl.features = pl.features.filter((f) => f.layer !== c.dataset.ld);
    if (pl.activeLayer === c.dataset.ld) pl.activeLayer = pl.layers[0].id;
  })));
  $('addLayer').onclick = () => store.change((pl) => { const l = { id: uid(), name: `${t('layerName')} ${pl.layers.length + 1}`, visible: true }; pl.layers.push(l); pl.activeLayer = l.id; });
}

function renderConfig(body: HTMLElement) {
  const s = settings;
  body.innerHTML = `
    <label>${esc(t('basemap'))}</label>
    <select id="cBase">${BASEMAPS.map((b) => `<option value="${b.id}" ${b.id === s.basemap ? 'selected' : ''}>${esc(nameOf(b))}</option>`).join('')}</select>
    <label>${esc(t('overlays'))}</label>
    ${OVERLAYS.slice().reverse().map((o) => `<label><input type="checkbox" data-ov="${o.id}" ${s.overlays.includes(o.id) ? 'checked' : ''}> ${esc(nameOf(o))}</label>
      ${s.overlays.includes(o.id) ? `<input type="range" data-op="${o.id}" min="0.1" max="1" step="0.05" value="${s.opacity[o.id] ?? o.opacity ?? 1}" style="width:100%" aria-label="${esc(t('opacity'))}" title="${esc(t('opacity'))}">` : ''}`).join('')}
    <label><input type="checkbox" id="cTer" ${s.showTerrain ? 'checked' : ''}> ${esc(t('showTerrain'))}</label>
    <label for="cSize">${esc(t('symbolSize'))}: <b id="cSizeV">${s.symbolSize}</b> px</label>
    <input type="range" id="cSize" min="12" max="64" step="1" value="${s.symbolSize}" style="width:100%">
    <h3>${esc(t('levels'))}</h3>
    <p class="small">${esc(t('levelsHelp'))}</p>
    <p class="small">${esc(t('zoomNow'))}: <b id="zoomNow">${map.getZoom().toFixed(1)}</b></p>
    <table class="levels"><tbody>${s.levels.map((l, i) => `<tr>
      <td><input type="checkbox" data-le="${i}" ${l.enabled ? 'checked' : ''} aria-label="Sees"></td>
      <td>${esc(t(l.label))}</td>
      <td><input type="number" data-ls="${i}" value="${l.size}" min="1" max="20" title="${esc(t('men'))}" aria-label="${esc(t('men'))}"></td>
      <td><input type="number" data-lz="${i}" value="${l.minZoom}" min="10" max="22" step="0.1" title="${esc(t('fromZoom'))}" aria-label="${esc(t('fromZoom'))}"></td>
    </tr>`).join('')}</tbody></table>
    <p class="small">☐ · ${esc(t('label'))} · ${esc(t('men'))} · ${esc(t('fromZoom'))}</p>`;
  const changed = () => { saveSettings(s); applyBasemap(map, s); renderPlanMap(); renderGame(); renderTerrainOverlay(); };
  $<HTMLSelectElement>('cBase').onchange = (e) => { s.basemap = (e.target as HTMLSelectElement).value; changed(); };
  body.querySelectorAll<HTMLInputElement>('[data-ov]').forEach((c) => (c.onchange = () => {
    s.overlays = s.overlays.filter((x) => x !== c.dataset.ov);
    if (c.checked) s.overlays.push(c.dataset.ov!);
    changed();
    renderRight();
  }));
  body.querySelectorAll<HTMLInputElement>('[data-op]').forEach((c) => (c.oninput = () => { s.opacity[c.dataset.op!] = +c.value; saveSettings(s); applyBasemap(map, s); }));
  $<HTMLInputElement>('cTer').onchange = (e) => { s.showTerrain = (e.target as HTMLInputElement).checked; changed(); };
  $<HTMLInputElement>('cSize').oninput = (e) => { s.symbolSize = +(e.target as HTMLInputElement).value; $('cSizeV').textContent = String(s.symbolSize); changed(); };
  body.querySelectorAll<HTMLInputElement>('[data-le]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.le!].enabled = c.checked; changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-ls]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.ls!].size = Math.max(1, Math.min(20, Math.round(+c.value || 1))); changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-lz]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.lz!].minZoom = Math.max(10, Math.min(22, +c.value || 16)); changed(); }));
}

function renderGamePanel(body: HTMLElement) {
  if (!session) {
    const p = store.plan;
    const n = gameUnits(p);
    body.innerHTML = `
      <h3>${esc(t('area'))}</h3>
      <p class="small">${esc(t('areaHelp'))}</p>
      <button id="gArea" style="width:100%" ${busy ? 'disabled' : ''}>${esc(t('setArea'))}</button>
      <p class="small">${p.area ? `✓ ${esc(t('areaReady'))} · ${n.filter((x) => x.f.aff === 'F').length} / ${n.filter((x) => x.f.aff === 'H').length}` : esc(t('needArea'))}</p>
      <label>${esc(t('duration'))}</label><input type="number" id="gDur" min="1" max="240" value="${p.durationMin}">
      <label>${esc(t('mySide'))}</label>
      ${currentRole()?.kind === 'admin'
        ? `<select id="gSide"><option value="b">${esc(t('sideB'))} (${esc(t('aff_F'))})</option><option value="r">${esc(t('sideR'))} (${esc(t('aff_H'))})</option></select>`
        : `<p class="role-now">${esc(roleLabel())}</p>`}
      <h3>${esc(t('game'))}</h3>
      <button id="gAI" class="on" style="width:100%;margin-bottom:6px">${esc(t('vsAI'))}</button>
      <button id="gHost" style="width:100%">${esc(t('host'))}</button>
      <h3>${esc(t('join'))}</h3>
      <div class="row"><input id="gCode" placeholder="${esc(t('joinCode'))}" maxlength="6" style="text-transform:uppercase"><button id="gJoin" style="flex:none">${esc(t('join'))}</button></div>`;
    $('gArea').onclick = setArea;
    $<HTMLInputElement>('gDur').onchange = (e) => store.change((pl) => (pl.durationMin = Math.max(1, Math.min(240, +(e.target as HTMLInputElement).value || 30))));
    const side = (): Side => (document.getElementById('gSide') as HTMLSelectElement | null)?.value as Side ?? sideOfRole(currentRole());
    $('gAI').onclick = () => startGame('ai', side());
    $('gHost').onclick = () => startGame('host', side());
    $('gJoin').onclick = () => joinGame($<HTMLInputElement>('gCode').value.trim().toUpperCase());
    return;
  }
  const v = state?.view;
  const net = session instanceof NetSession ? session : null;
  body.innerHTML = `
    ${net ? `<h3>${esc(t('joinCode'))}</h3><div class="code">${esc(net.code)}</div><p class="small">${esc(peerConnected() ? t('peerJoined') : t('waiting'))}</p>
      <p class="small">${esc(t('players'))}: <span style="color:var(--blue)">${esc(t('sideB'))} ${peers.b}</span> · <span style="color:var(--red)">${esc(t('sideR'))} ${peers.r}</span>${peers.a ? ` · ${esc(t('roleAdmin'))} ${peers.a}` : ''}</p>` : ''}
    <p class="small">${esc(roleLabel(session.role))}</p>
    <div class="score"><div class="b">${esc(t('sideB'))} ${v?.score.b ?? 0}</div><div class="r">${esc(t('sideR'))} ${v?.score.r ?? 0}</div></div>
    <div class="row" style="margin-top:8px">
      <button id="gPause" ${session.isHost ? '' : 'disabled'}>${esc(state?.paused ? t('resume') : t('pause'))}</button>
      <button id="gSpeed" ${session.isHost ? '' : 'disabled'}>${esc(t('speed'))} ${state?.speed ?? 1}×</button>
    </div>
    <button id="gQuit" style="width:100%;margin-top:6px">${esc(t('quit'))}</button>
    <h3>${esc(t('events'))}</h3>
    <div id="events">${(v?.events ?? []).slice().reverse().map((e) => `<p>${fmtTime(e.t)} ${esc(e.text)}</p>`).join('')}</div>`;
  $('gPause').onclick = () => session?.control({ paused: !state?.paused });
  $('gSpeed').onclick = () => session?.control({ speed: nextSpeed(state?.speed ?? 1) });
  $('gQuit').onclick = quitGame;
}

function renderUnitInfo(body: HTMLElement) {
  const u = state?.view.units.find((x) => x.id === gameSel);
  if (!u) { body.innerHTML = `<p class="small">${esc(t('orderHelp'))}</p>`; return; }
  const own = u.side === state!.view.side || !!state!.view.all;
  const alive = Math.max(0, Math.ceil((u.strength * u.hp) / 100));
  body.innerHTML = `
    <div style="text-align:center">${symbolSvg(sidcFor(GAME_KEY[u.type], u.side === state!.view.side ? 'F' : 'H'), 40)}</div>
    <h3>${esc(u.name)}</h3>
    <p>${esc(t('hp'))}: ${Math.round(u.hp)}% · ${alive}/${u.strength} ${esc(t('men'))}</p>
    ${own ? `<p class="small">${esc(t(('roe_' + u.roe) as Key))} · ${esc(t('smoke'))}: ${u.smoke}</p>` : ''}
    <p class="small">${esc(UNITS[u.type].name)}: ${UNITS[u.type].vision} m / ${UNITS[u.type].range} m</p>`;
}

// ---------------------------------------------------------------- kaardi joonistamine (planeerimine)
function symbolFeatures(list: { id: string; key: string; aff: Aff; echelon: string; hq: boolean; pos: LngLat; designation: string; higher?: string; info?: string; roster: RoleKey[]; alive?: number; hp?: number }[], selId: string | null): Feature[] {
  const z = map.getZoom();
  const out: Feature[] = [];
  for (const u of list) {
    const parts = splitUnit(u, z, settings, u.alive);
    parts.forEach((d, i) => {
      const img = symbolImage(d.sidc, settings.symbolSize, d.whole ? { designation: d.designation, higher: u.higher, info: u.info } : { designation: d.designation });
      ensureImage(map, img);
      out.push({
        type: 'Feature', geometry: { type: 'Point', coordinates: d.pos },
        properties: {
          fid: u.id, icon: img.id, off: img.offset, sel: u.id === selId && (d.whole || i === 0) ? 1 : 0, r: settings.symbolSize * 0.9, z: u.id === selId ? 1 : 0,
          ...(u.hp !== undefined && d.whole ? { hp: `${Math.round(u.hp)}%` } : {}),
        },
      });
    });
  }
  return out;
}

function renderPlanMap() {
  if (!map.getSource('graphics') || mode !== 'plan') return;
  const p = store.plan;
  if (!app6 && p.features.some((f) => f.kind === 'symbol' && f.app6)) needApp6(() => { renderPlanMap(); renderRight(); });
  const vis = p.features.filter((f) => layerVisible(f.layer));
  const graphics = vis.filter((f): f is GraphicFeature => f.kind === 'graphic');
  const symbols = vis.filter((f): f is SymbolFeature => f.kind === 'symbol');
  setData(map, 'graphics', graphics.flatMap((g) => graphicToGeoJSON(g, g.id === selected)));
  setData(map, 'symbols', symbolFeatures(symbols, selected));
  setData(map, 'routes', symbols.filter((s) => s.route.length).flatMap((s) => [
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [s.pos, ...s.route] }, properties: { color: affColor(s.aff) } },
    ...s.route.map((r) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: r }, properties: { color: affColor(s.aff) } })),
  ]));
  setData(map, 'area', p.area ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: bboxRing(p.area.bbox) }, properties: {} }] : []);
  const sel = store.find(selected);
  setData(map, 'handles', sel?.kind === 'graphic'
    ? sel.coords.map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: sel.id, vi: i } }))
    : sel?.kind === 'symbol' ? sel.route.map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: sel.id, ri: i } })) : []);
  renderDraft();
}

function renderDraft() {
  if (!map.getSource('draft')) return;
  const pts = cursor && draft.length ? [...draft, cursor] : draft;
  const feats: Feature[] = draft.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} }));
  if (pts.length > 1) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: {} });
  if (tool === 'route' && cursor) {
    const s = store.find(selected);
    if (s?.kind === 'symbol') feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [s.route.at(-1) ?? s.pos, cursor] }, properties: {} });
  }
  setData(map, 'draft', feats);
}

let terrainShown: string | null = null;
function renderTerrainOverlay() {
  if (!map.getLayer('area-line')) return;
  const area = mode === 'play' && session ? { bbox: session.scenario.bbox, key: session.scenario.id } : store.plan.area ? { bbox: store.plan.area.bbox, key: store.plan.area.terrain.rle.slice(0, 40) + store.plan.area.bbox.join() } : null;
  const want = settings.showTerrain && area ? area.key : null;
  if (want === terrainShown) return;
  if (map.getLayer('terrain')) map.removeLayer('terrain');
  if (map.getSource('terrain')) map.removeSource('terrain');
  terrainShown = want;
  if (!want || !area) return;
  const grid = mode === 'play' && session ? session.scenario.terrain : decodeTerrain(store.plan.area!.terrain);
  const b = area.bbox;
  map.addSource('terrain', { type: 'canvas', canvas: terrainCanvas(grid), coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]], animate: false });
  map.addLayer({ id: 'terrain', type: 'raster', source: 'terrain', paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest' } }, 'area-line');
}

// ---------------------------------------------------------------- hiir ja klaviatuur
const HIT_LAYERS = ['sym', 'g-label', 'g-line', 'g-dash', 'g-fill'];
function hit(e: MapMouseEvent, layers = HIT_LAYERS): string | null {
  const box: [[number, number], [number, number]] = [[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]];
  const fs = map.queryRenderedFeatures(box, { layers: layers.filter((l) => map.getLayer(l)) });
  return (fs[0]?.properties?.fid as string) ?? null;
}

let drag: null | { kind: 'sym' | 'vertex' | 'route'; fid: string; idx: number; moved: boolean; start: LngLat; orig: LngLat } = null;
let suppressClick = false;

map.on('mousedown', (e) => {
  if (mode !== 'plan' || (tool !== 'select' && tool !== 'route')) return;
  const h = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['handles'] })[0];
  let target: typeof drag = null;
  if (h) {
    const fid = h.properties!.fid as string, f = store.find(fid);
    if (f?.kind === 'graphic' && h.properties!.vi !== undefined) target = { kind: 'vertex', fid, idx: +h.properties!.vi, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.coords[+h.properties!.vi] };
    if (f?.kind === 'symbol' && h.properties!.ri !== undefined) target = { kind: 'route', fid, idx: +h.properties!.ri, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.route[+h.properties!.ri] };
  } else if (tool === 'select') {
    const fid = hit(e, ['sym']);
    const f = store.find(fid);
    if (f?.kind === 'symbol') target = { kind: 'sym', fid: f.id, idx: 0, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.pos };
  }
  if (!target) return;
  e.preventDefault();
  drag = target;
  map.dragPan.disable();
});
map.on('mousemove', (e) => {
  cursor = [e.lngLat.lng, e.lngLat.lat];
  if (drag) {
    const d = drag;
    if (!d.moved) { store.checkpoint(); d.moved = true; }
    const np: LngLat = [d.orig[0] + cursor[0] - d.start[0], d.orig[1] + cursor[1] - d.start[1]];
    store.live((p) => {
      const f = p.features.find((x) => x.id === d.fid);
      if (!f) return;
      if (d.kind === 'sym' && f.kind === 'symbol') f.pos = np;
      if (d.kind === 'vertex' && f.kind === 'graphic') f.coords[d.idx] = np;
      if (d.kind === 'route' && f.kind === 'symbol') f.route[d.idx] = np;
    });
    return;
  }
  if (draft.length || tool === 'route') renderDraft();
});
map.on('mouseup', () => {
  if (!drag) return;
  if (drag.moved) suppressClick = true;
  selected = drag.fid;
  drag = null;
  map.dragPan.enable();
  renderRight(); renderPlanMap();
});

map.on('click', (e) => {
  if (suppressClick) { suppressClick = false; return; }
  const ll: LngLat = [e.lngLat.lng, e.lngLat.lat];
  if (mode === 'play') return playClick(e, ll);
  if (tool === 'select') { selected = hit(e); rightTab = 'props'; renderRight(); renderPlanMap(); renderLeft(); return; }
  if (tool === 'delete') {
    const fid = hit(e);
    if (fid) store.change((p) => (p.features = p.features.filter((f) => f.id !== fid)));
    return;
  }
  if (tool === 'symbol' && gal.tab === 'nato') {
    if (!gal.app6) return toast(t('pickSymbol'));
    const f: SymbolFeature = {
      id: uid(), kind: 'symbol', layer: store.plan.activeLayer, key: 'nato', app6: gal.app6, aff: gal.aff, echelon: gal.echelon, hq: false,
      pos: ll, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free',
    };
    selected = f.id;
    rightTab = 'props';
    store.change((p) => p.features.push(f));
    return;
  }
  if (tool === 'symbol') {
    const e2 = entry(gal.key);
    const f: SymbolFeature = {
      id: uid(), kind: 'symbol', layer: store.plan.activeLayer, key: gal.key, aff: gal.aff, echelon: e2.echelon ?? gal.echelon, hq: false,
      pos: ll, designation: '', higher: '', info: '', roster: [...(e2.roster ?? [])], route: [], roe: 'free',
    };
    selected = f.id;
    rightTab = 'props';
    store.change((p) => p.features.push(f));
    return;
  }
  if (tool === 'route') {
    const s = store.find(selected);
    if (s?.kind !== 'symbol') return;
    store.change((p) => { const x = p.features.find((y) => y.id === s.id) as SymbolFeature; x.route.push(ll); });
    return;
  }
  if (tool.startsWith('g:')) {
    const g = tool.slice(2) as GraphicType;
    draft.push(ll);
    if (g === 'text') finishDraft();
    else renderDraft();
  }
});
map.on('dblclick', (e) => {
  if (mode !== 'plan') return;
  e.preventDefault();
  if (tool.startsWith('g:')) {
    // topeltklõps lisab sama punkti kaks korda
    draft = draft.filter((p, i) => i === 0 || p[0] !== draft[i - 1][0] || p[1] !== draft[i - 1][1]);
    finishDraft();
  } else if (tool === 'route') { tool = 'select'; renderLeft(); renderDraft(); }
});

function finishDraft() {
  if (!tool.startsWith('g:')) return;
  const g = tool.slice(2) as GraphicType;
  if (draft.length < MIN_POINTS[g]) { draft = []; renderDraft(); return; }
  const f: GraphicFeature = { id: uid(), kind: 'graphic', layer: store.plan.activeLayer, gtype: g, color: g === 'objective' || g === 'minefield' ? 'k' : 'b', label: '', coords: draft };
  draft = [];
  selected = f.id;
  rightTab = 'props';
  store.change((p) => p.features.push(f));
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (mode === 'play') {
    if (e.code === 'Space' && session?.isHost) { e.preventDefault(); session.control({ paused: !state?.paused }); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); }
  else if (e.key === 'Enter') { if (tool === 'route') { tool = 'select'; renderLeft(); renderDraft(); } else finishDraft(); }
  else if (e.key === 'Escape') { draft = []; tool = 'select'; renderLeft(); renderFlyout(); renderDraft(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    const id = selected;
    selected = null;
    store.change((p) => (p.features = p.features.filter((f) => f.id !== id)));
  }
});

map.on('zoom', () => {
  const z = $('zoomNow');
  if (z) z.textContent = map.getZoom().toFixed(1);
});
map.on('zoomend', () => { renderPlanMap(); renderGame(); });

// ---------------------------------------------------------------- fail, eksport, mänguala
function download(name: string, url: string) {
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function savePlanFile() {
  const blob = new Blob([JSON.stringify(store.plan)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  download((store.plan.name || 'plaan').replace(/[^\w\-äöüõÄÖÜÕ ]+/g, '_') + '.json', url);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
$<HTMLInputElement>('fileInput').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (!file) return;
  try {
    store.replace(validatePlan(JSON.parse(await file.text())));
    selected = null;
    setServerPlan(null);
    const b = store.plan.area?.bbox;
    if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40 });
  } catch (err) { toast((err as Error).message); }
};
// ---------------------------------------------------------------- plaanid serveris (konto all)
interface PlanMeta { id: number; name: string; updated: number; size: number }
/** Millise serveris oleva plaaniga praegune plaan seotud on (salvestamine kirjutab selle üle). */
let serverPlanId: number | null = Number(localStorage.getItem('tkm-plan-srv')) || null;
function setServerPlan(id: number | null) {
  serverPlanId = id;
  if (id) localStorage.setItem('tkm-plan-srv', String(id)); else localStorage.removeItem('tkm-plan-srv');
}
async function saveToServer(asNew: boolean) {
  try {
    const r = await api<{ plan: PlanMeta }>('/api/plans/save', { id: asNew ? null : serverPlanId, name: store.plan.name || t('newPlan'), data: store.plan });
    setServerPlan(r.plan.id);
    toast(t('srvSaved'));
  } catch (e) {
    // plaan kustutati vahepeal serverist: salvestame uuena
    if ((e as Error).message === 'noPlan' && !asNew) return saveToServer(true);
    toast(errText(e));
  }
}
async function showPlans() {
  let plans: PlanMeta[];
  try { plans = (await api<{ plans: PlanMeta[] }>('/api/plans')).plans; } catch (e) { return toast(errText(e)); }
  const dlg = document.createElement('dialog');
  dlg.className = 'plans';
  const when = (ms: number) => new Date(ms).toLocaleString(lang() === 'en' ? 'en-GB' : 'et-EE', { dateStyle: 'short', timeStyle: 'short' });
  dlg.innerHTML = `<h2>${esc(t('srvList'))}</h2>
    <p class="small">${esc(t('srvHelp'))}</p>
    ${plans.length ? `<table>${plans.map((p) => `<tr class="${p.id === serverPlanId ? 'cur' : ''}"><td>${esc(p.name)}</td><td class="small">${esc(when(p.updated))}</td>
      <td><button data-po="${p.id}">${esc(t('openBtn'))}</button> <button data-pd="${p.id}">${esc(t('del'))}</button></td></tr>`).join('')}</table>`
      : `<p>${esc(t('srvEmpty'))}</p>`}
    <div class="row"><button id="pSaveNew">${esc(t('srvSaveNew'))}</button><button id="pClose" class="on">${esc(t('close'))}</button></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  dlg.querySelector<HTMLElement>('#pClose')!.onclick = () => dlg.close();
  dlg.querySelector<HTMLElement>('#pSaveNew')!.onclick = async () => { await saveToServer(true); dlg.close(); };
  dlg.querySelectorAll<HTMLElement>('[data-po]').forEach((b) => (b.onclick = async () => {
    try {
      const r = await api<{ plan: PlanMeta & { data: unknown } }>('/api/plans/get', { id: +b.dataset.po! });
      store.replace(validatePlan(r.plan.data));
      selected = null;
      setServerPlan(r.plan.id);
      const bb = store.plan.area?.bbox;
      if (bb) map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 40 });
      dlg.close();
    } catch (e) { toast(errText(e)); }
  }));
  dlg.querySelectorAll<HTMLElement>('[data-pd]').forEach((b) => (b.onclick = async () => {
    // kaheastmeline kinnitus
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); return; }
    try {
      await api('/api/plans/delete', { id: +b.dataset.pd! });
      if (+b.dataset.pd! === serverPlanId) setServerPlan(null);
      dlg.close(); showPlans();
    } catch (e) { toast(errText(e)); }
  }));
}

function exportPng() {
  map.once('render', () => download((store.plan.name || 'kaart') + '.png', map.getCanvas().toDataURL('image/png')));
  map.triggerRepaint();
}

async function setArea() {
  const b = map.getBounds();
  const bbox: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const w = (bbox[2] - bbox[0]) * 111320 * Math.cos((((bbox[1] + bbox[3]) / 2) * Math.PI) / 180), h = (bbox[3] - bbox[1]) * 110540;
  if (w > MAX_AREA_M || h > MAX_AREA_M) return toast(t('areaTooBig'));
  busy = t('scanning'); renderTop(); renderRight();
  const res = await scanTerrain(bbox);
  busy = ''; renderTop();
  store.change((p) => (p.area = { bbox, terrain: res.encoded }));
  toast(res.ok ? t('areaReady') : t('scanFailed'));
}

// ---------------------------------------------------------------- mäng
/** Mängu alustamine valitud rollis. Arvutivastase vastu mängides valib admin poole ise. */
async function startGame(kind: 'ai' | 'host', side: Side) {
  const role = currentRole();
  if (!role) return showLobby();
  let scn;
  try { scn = scenarioFromPlan(store.plan); } catch (e) { return toast(t((e as Error).message as Key)); }
  rosters = rosterMap(store.plan);
  try {
    session = kind === 'ai' ? new LocalSession(scn, side, role, orgNodes()) : await NetSession.host(scn, role);
  } catch (e) { return toast(netError(e)); }
  enterPlay();
}
async function joinGame(code: string) {
  const role = currentRole();
  if (!role) return showLobby();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) return toast(t('joinCode'));
  try { session = await NetSession.join(code, role); } catch (e) { return toast(netError(e)); }
  rosters = {};
  enterPlay();
}
const netError = (e: unknown) => ((e as Error).message === 'noServer' ? t('noServer') : errText(e));

/**
 * Mängu ajal tuleb uus seis mitu korda sekundis. Paneeli uuesti joonistamine vahetab nupud välja, seega
 * ei tohi seda teha siis, kui nuppu parajasti all hoitakse: brauser ei annaks siis klõpsu edasi.
 */
let pressing = false, panelsStale = false;
for (const id of ['left', 'right']) $(id).addEventListener('pointerdown', () => { pressing = true; });
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => {
  if (!pressing) return;
  // klõps tuleb pärast nupu lahti laskmist
  setTimeout(() => { pressing = false; if (panelsStale) refreshPanels(); }, 50);
});
function refreshPanels() {
  if (pressing) { panelsStale = true; return; }
  panelsStale = false;
  if (mode !== 'play') return;
  const focus = document.activeElement?.id;
  const scrolls = ['left', 'right', 'rbody', 'events'].map((id) => [id, document.getElementById(id)?.scrollTop ?? 0] as const);
  renderLeft();
  if (rightTab === 'game' || rightTab === 'props') renderRight();
  for (const [id, top] of scrolls) { const el = document.getElementById(id); if (el && top) el.scrollTop = top; }
  if (focus && document.activeElement?.id !== focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function enterPlay() {
  if (!session) return;
  mode = 'play'; gameSel = null; state = null; selected = null; tool = 'select'; draft = [];
  session.onState = (m) => {
    const wasOver = state?.view.over;
    state = m;
    renderGame(); refreshPanels();
    if (m.view.over && !wasOver) showOver();
  };
  peers = { b: 0, r: 0, a: 0 };
  session.onInfo = (k, text, p) => {
    if (k === 'peers' && p) {
      const before = peerConnected();
      peers = p;
      if (!before && peerConnected()) toast(t('peerJoined'));
      if (before && !peerConnected()) toast(t('peerLeft'));
    }
    if (k === 'error' && text) toast(errText(new Error(text)));
    if (k === 'reconnecting') toast(t('reconnecting'));
    if (k === 'reconnected') toast(t('reconnected'));
    renderRight();
  };
  const b = session.scenario.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 600 });
  setupFog();
  rightTab = 'game';
  setData(map, 'handles', []); setData(map, 'draft', []);
  renderAll();
}

function quitGame() {
  session?.close();
  session = null; state = null; mode = 'plan'; peers = { b: 0, r: 0, a: 0 };
  removeFog();
  document.getElementById('banner')?.remove();
  document.getElementById('hud')?.remove();
  for (const s of ['smoke', 'shots', 'rings'] as const) setData(map, s, []);
  renderAll();
}

function showOver() {
  const o = state!.view.over!;
  const title = state!.view.all
    ? (o.winner ? t(o.winner === 'b' ? 'sideB' : 'sideR') : t('draw'))
    : o.winner === state!.view.side ? t('win') : o.winner ? t('lose') : t('draw');
  const el = document.createElement('div');
  el.id = 'banner';
  el.innerHTML = `<div><h2>${esc(title)}</h2><p>${esc(o.reason)}</p><button id="bnOk" class="on">${esc(t('quit'))}</button></div>`;
  $('map').appendChild(el);
  $('bnOk').onclick = quitGame;
}

function playClick(e: MapMouseEvent, ll: LngLat) {
  if (!session || !state) return;
  const fid = hit(e, ['sym']);
  const v = state.view;
  const u = fid ? v.units.find((x) => x.id === fid) : null;
  if (u) { gameSel = u.id; renderLeft(); renderRight(); renderGame(); return; }
  const sel = v.units.find((x) => x.id === gameSel && session!.cmd.has(x.id));
  if (!sel) return;
  const to = toLocal(session.scenario.bbox, ll[0], ll[1]);
  session.order({ kind: 'move', unitId: sel.id, to, append: waypointMode || e.originalEvent.shiftKey });
}

let fogCanvas: HTMLCanvasElement | null = null;
function setupFog() {
  removeFog();
  if (!session) return;
  const g = session.scenario.terrain, b = session.scenario.bbox;
  fogCanvas = document.createElement('canvas');
  fogCanvas.width = Math.min(1024, g.w); fogCanvas.height = Math.round(fogCanvas.width * (g.h / g.w));
  map.addSource('fog', { type: 'canvas', canvas: fogCanvas, coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]], animate: true });
  map.addLayer({ id: 'fog', type: 'raster', source: 'fog', paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } }, 'smoke');
}
function removeFog() {
  if (map.getLayer('fog')) map.removeLayer('fog');
  if (map.getSource('fog')) map.removeSource('fog');
  fogCanvas = null;
}

function renderGame() {
  if (mode !== 'play' || !session || !state || !map.getSource('symbols')) return;
  const v = state.view, scn = session.scenario, b = scn.bbox;
  const ll = (x: number, y: number) => toLngLat(b, x, y);
  // üksused
  const list = v.units.map((u) => {
    const own = u.side === v.side;
    const full = own || !!v.all; // admin näeb ka vastase tähiseid
    const key = GAME_KEY[u.type];
    const roster = (full && rosters[u.id]?.length ? rosters[u.id] : entry(key).roster ?? []) as RoleKey[];
    return {
      id: u.id, key, aff: (own ? 'F' : 'H') as Aff, echelon: entry(key).echelon ?? 'B', hq: false, pos: ll(u.x, u.y),
      designation: full ? u.name.split(' ')[0] : '', roster, alive: Math.ceil((roster.length * Math.max(0, u.hp)) / 100), hp: full ? u.hp : undefined,
    };
  });
  setData(map, 'symbols', symbolFeatures(list, gameSel));
  // oma marsruudid
  setData(map, 'routes', v.units.filter((u) => (u.side === v.side || v.all) && ((u.path?.length ?? 0) + (u.route?.length ?? 0)) > 0).map((u) => ({
    type: 'Feature', geometry: { type: 'LineString', coordinates: [ll(u.x, u.y), ...(u.path ?? []).map((p) => ll(p[0], p[1])), ...(u.route ?? []).map((p) => ll(p[0], p[1]))] },
    properties: { color: u.id === gameSel ? '#f2b631' : u.side === 'b' ? COLORS.b : COLORS.r },
  })));
  // tulistamine
  const byId = new Map(v.units.map((u) => [u.id, u]));
  setData(map, 'shots', v.shots.flatMap((s) => {
    const a = byId.get(s.from), c = byId.get(s.to);
    return a && c ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: [ll(a.x, a.y), ll(c.x, c.y)] }, properties: { color: a.side === v.side ? COLORS.b : COLORS.r } }] : [];
  }));
  setData(map, 'smoke', v.smokes.map((s) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(ll(s.x, s.y), s.r)] }, properties: {} })));
  // valitud üksuse nähtavus- ja tuleulatus, eesmärgid
  const sel = v.units.find((u) => u.id === gameSel);
  const rings: Feature[] = [];
  if (sel && (sel.side === v.side || v.all)) {
    rings.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(sel.x, sel.y), UNITS[sel.type].vision, 64) }, properties: { color: '#ffffff' } });
    rings.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(sel.x, sel.y), UNITS[sel.type].range, 64) }, properties: { color: '#f2b631' } });
  }
  setData(map, 'rings', rings);
  const objs: Feature[] = scn.objectives.flatMap((o) => {
    const c = v.control[o.id];
    const color = c ? (c === v.side ? COLORS.b : COLORS.r) : '#111111';
    return [
      { type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(o.x, o.y), CONTROL_RADIUS) }, properties: { role: 'line', color, width: 3, dash: 1, sel: 0 } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: ll(o.x, o.y) }, properties: { role: 'label', color, text: `OBJ ${o.name}`, size: 14, sel: 0 } },
    ];
  });
  const planGraphics = session.isHost || session instanceof LocalSession
    ? store.plan.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.gtype !== 'objective' && layerVisible(f.layer)).flatMap((g) => graphicToGeoJSON(g))
    : [];
  setData(map, 'graphics', [...planGraphics, ...objs]);
  setData(map, 'area', [{ type: 'Feature', geometry: { type: 'LineString', coordinates: bboxRing(b) }, properties: {} }]);
  drawFog();
  renderHud();
}

function drawFog() {
  if (!fogCanvas || !session || !state) return;
  const v = state.view, scn = session.scenario;
  const ctx = fogCanvas.getContext('2d')!;
  const kx = fogCanvas.width / scn.width, ky = fogCanvas.height / scn.height;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
  if (v.all) { (map.getSource('fog') as any)?.play?.(); return; } // admin näeb kõike, udu pole
  ctx.fillStyle = 'rgba(8,12,16,0.5)';
  ctx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
  ctx.globalCompositeOperation = 'destination-out';
  for (const u of v.units) {
    if (u.side !== v.side) continue;
    const r = UNITS[u.type].vision;
    const g = ctx.createRadialGradient(u.x * kx, u.y * ky, 0, u.x * kx, u.y * ky, r * kx);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.85, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(u.x * kx, u.y * ky, r * kx, r * ky, 0, 0, Math.PI * 2); ctx.fill();
  }
  (map.getSource('fog') as any)?.play?.();
}

function renderHud() {
  let el = document.getElementById('hud');
  if (!el) { el = document.createElement('div'); el.id = 'hud'; el.className = 'hud'; $('map').appendChild(el); }
  const v = state!.view;
  el.innerHTML = `<div>${fmtTime(Math.max(0, v.duration - v.t))}${state!.paused ? ' · ' + esc(t('pause')) : ''}</div><div style="color:var(--blue)">${v.score.b}</div><div style="color:var(--red)">${v.score.r}</div><div>${state!.speed}×</div>`;
}

// ---------------------------------------------------------------- käivitus
function renderAll() {
  renderTop(); renderLeft(); renderFlyout(); renderRight();
  if (mode === 'plan') renderPlanMap(); else renderGame();
  renderTerrainOverlay();
}

store.onChange(() => {
  if (mode !== 'plan') return;
  renderPlanMap(); renderTerrainOverlay();
  if (!drag) { renderRight(); renderTop(); }
});

map.on('load', () => {
  const b = store.plan.area?.bbox;
  if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 0 });
  renderAll();
});
renderAll();
// Sisselogimine ja rolli valik katavad äpi, kuni kasutaja on sisse loginud ja rolli valinud.
startAccount(() => { if (rightTab === 'props' && !selected) rightTab = 'game'; renderAll(); });

// kursori kuju
map.on('mousemove', (e) => {
  if (mode === 'plan' && tool === 'select') map.getCanvas().style.cursor = hit(e, ['sym', 'handles']) ? 'move' : '';
  else map.getCanvas().style.cursor = 'crosshair';
});

// Vite arendusserveris ei taha me kaarti iga muudatuse peale nullist luua
if (import.meta.hot) import.meta.hot.accept();
void (map.getSource as unknown as GeoJSONSource);

// brauseri konsoolist uurimiseks: window.tkm.map, window.tkm.store
(window as any).tkm = { map, store, settings, renderAll };

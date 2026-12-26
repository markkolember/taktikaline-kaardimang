import { TROOP_LEVELS, troopsAt, troopsHtml, type TroopLevel, type TroopUnit } from './troops';
import { info, initHelp } from './help';
import { initMgrsGrid } from './mgrsgrid';
import { kitTableHtml } from './kitview';
import { LayerPicker } from './layerpicker';
import './style.css';
import type { Feature } from 'geojson';
import type { GeoJSONSource, ImageSource, MapMouseEvent } from 'maplibre-gl';
import * as mgrs from 'mgrs';
import {
  CONTROL_RADIUS, DOCTRINES, DRONE_RANGE, FORCES, ISR_SEE, JUMP_MINUTES, MAX_DRONES, MODES, PINNED, SPEEDS, UNITS, clockMin, decodeTerrain, encodeTerrain, digLeft, digMinutes, firesOf, copyBrief, emptyBrief, tierSide, isWork, CLEAR, lightAt, localMin, men, parseWeather, otherSide, parseDigMin, parseDrones, seeRange, tiersOf, toLngLat, toLocal, tomPlanning, viewshed, HIDDEN,
  type AiLevel, type BriefTier, type PointId, type DigLevel, type Doctrine, type OrgNode, type SchemeKey, type Tactic, type GameEvent, type Graphic, type Mode, type Pt, type Role, type Roe, type Side, type UnitType, type UnitView, type Vision, type TerrainGrid, type Viewshed,
  MISSION_KINDS, PART_ORDERS, crewOf, partSlots, rootOf, type MissionKind, type Order,
} from '@tkm/engine';
import { LANGS, lang, setLang, t, type Key } from './i18n';
import {
  BRANCHES, CATALOG, ECHELONS, ROLES, app6Sidc, entry, loadApp6, nameOf, sidcFor, symbolImage, symbolSvg, unitSidc,
  type Aff, type RoleKey,
} from './symbols';
import {
  GRAPHIC_TYPES, WORK_GRAPHICS, PlanStore, isArea, maxPoints, minPoints, emptyPlan, uid, validatePlan,
  type GraphicFeature, type GraphicType, type LngLat, type Plan, type SymbolFeature,
  type GameArea,
} from './plan';
import {
  BOTTOM_TABS, DEFAULT_SETTINGS, REL_KEYS, SIZE_MAX, SIZE_MIN, TOP_TABS, loadSettings, onSettingsSave, parseSettings, saveSettings, sizeFor, splitUnit,
  type BottomTab, type RelKey, type TopTab,
} from './settings';
import { quickFrame, quickPlanHtml, quickPlayHtml } from './quickbar';
import { openOrgEditor } from './orgedit';
import { pickRole, roleBarHtml } from './rolepick';
import { openTacticEditor } from './tacticedit';
import { renderAdvice } from './adviser';
import { applyRelief, loadOwnMaps } from './relief';
import { panelClick, sectionsHtml, type Section } from './panels';
import {
  applyButton, applyField, briefOf, briefReadHtml, coordinationHtml, copyBarHtml, environmentHtml, executionHtml, firesHtml, hasPoint, orderTextHtml, newFire, planLight, pointHtml, pts, sideUnits, solutionHtml,
  hhmm, triggerText, weatherText, type Tiers,
} from './orderbook';
import { loadOrder, phaseLines, samePts, storeOrder, type OrderClip } from './orderclip';
import { timelineHtml } from './timeline';
import { canEdit, canPlace, canSaveOp, composeOp, listOps, openOp, ownerOf, publishOp, saveSide, sidePayload, type OpenGame, type OpMeta } from './ops';
import { columnFeatures, forceFeatures, forcePick, forcesHtml, seatsText, type SavedTemplate } from './forces';
import { SAMPLE_BBOX, clampPos, leftNow, samplePlan, tomBarHtml, tomSectionHtml, tomSettingsHtml, tomWaitHtml } from './tom';
import { fixHtml, snapHtml, snapsHtml, visionHtml, visionSelect, type Snap } from './admin';
import { attachHtml, nodeSymbols, sitSidesHtml, spareNodes, type SitSide } from './situation';
import { presetPlan, presetsHtml } from './presets';
import { ReplaySession, compareHtml, damageListHtml, loadReplay, ordersLogHtml, planStepsHtml, scrubHtml, watchHtml, type Who } from './aar';
import { SHOW_KEYS, mergeUnits, tierOf, type ShowKey } from './aggregate';
import { TASKS, isTask, task, taskSvg } from './tasks';
import { ORDERS, ORDER_GROUPS, canAim, canFireAt, isFireAim, keyLabel, orderEnabled, type Aim, type OrderContext } from './orders';
import { morph } from './morph';
import { damageHtml, reportLevel, reportText } from './reports';
import { COLORS, bboxRing, graphicToGeoJSON } from './geometry';
import { applyBasemap, circle, createMap, ensureImage, setData, setLight } from './mapview';
import { BASEMAPS, OVERLAYS } from './maplayers';
import { loadElevation } from './elevation';
import { FOV, TURN, areaImage, drawSketch, eyeIcon, lookArea, lookBoxHtml, seenShare, type Lookout } from './lookout';
import { MAX_AREA_M, scanTerrain, terrainCanvas } from './terrainScan';
import {
  GAME_KEY, LocalSession, NetSession, gameTypeOf, gameUnits, scenarioFromPlan, type Peers, type Session, type StateMsg, type TomEvent,
} from './session';
import {
  api, currentRole, currentUser, errText, logout, orgNodes, orgOptions, roleLabel, setOrg, setRole, describe, showLobby, sideOfRole, startAccount,
} from './account';

// ---------------------------------------------------------------- olek
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const store = new PlanStore();
const settings = loadSettings();
initHelp();
const map = createMap($('map'), settings);
/** Kaardikihtide nupp üleval paremal, suuminuppudest vasakul (Markko soov). */
/** Uuendab MGRS-võrku pärast sisse/välja lülitamist (määratakse kaardi laadimisel). */
let refreshGrid = () => {};
const layerPicker = new LayerPicker(() => settings, (v) => {
  settings.basemap = v.basemap; settings.overlays = v.overlays; settings.mgrs = v.mgrs; refreshGrid();
  saveSettings(settings); applyBasemap(map, settings); renderPlanMap(); renderGame(); renderTerrainOverlay();
  layerPicker.render();
  if (document.getElementById('cBase')) renderRight();
});
map.addControl(layerPicker, 'top-right');

type Tool = 'select' | 'force' | 'symbol' | 'route' | 'delete' | `g:${GraphicType}`;
let mode: 'plan' | 'play' = 'plan';
let tool: Tool = 'select';
let selected: string | null = null;
const ui = settings.ui;
/** Kelle käsku admin parajasti kirjutab. */
let briefSide: Side = 'b';
/** Enda plaanis (ilma ühise mänguta) saab kirjutada mõlemat kihti: kas praegu on lahti enda plaan või kõrgema üksuse käsk. */
let briefOwn: boolean | null = null;
/** Kaardile joonistatava ala nimi (koondtuleala). */
let drawLabel = '';
/** Tuleülesanne, mille sihtkohta kaardil oodatakse ('new' = uus). */
let placing: string | null = null;
/** Uue mängu aegumistähtaeg tundides. */
let keepH = 24;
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
/** Avatud joonise galerii: tegevused või kaitserajatised. */
let fly: null | 'tasks' | 'works' = null;
let draft: LngLat[] = [];
let cursor: LngLat | null = null;
let busy = '';
/** Parema serva lehe avamine: üleval vähemtähtis, all seadistused. */
function showTab(k: TopTab | BottomTab) { if ((TOP_TABS as readonly string[]).includes(k)) ui.top = k as TopTab; else ui.bottom = k as BottomTab; }
/** Valitud märgi või üksuse andmed on vasakul, sest neid on vaja kohe. */
function showProps() { if (!ui.open.includes('props')) ui.open.push('props'); }

let session: Session | null = null;
let state: StateMsg | null = null;
let gameSel: string | null = null;
/** Kõik valitud üksused (gameSel on neist viimati valitud, selle andmeid näidatakse paremal). */
let gameSet = new Set<string>();
let aim: Aim = 'move';
/** Väikesel ekraanil (ilma klahvideta) mitme üksuse valimine. */
let multiSelect = false;
/** Kõik selle mängu ettekanded: server saadab iga ettekande üks kord. */
let reports: GameEvent[] = [];
/** Struktuur ja missioon (troops.ts): valitud tase, jao osa, missioon, millele näidatakse sihtkohta, ja plaanis valitud üksused. */
let troopLevel: TroopLevel = 'sqd';
let part: { id: string; root: string; slots: number[] } | null = null;
let missionAim: MissionKind | null = null;
let planTroops: string[] = [];
let peers: Peers = { b: 0, r: 0, a: 0 };
/** Kas teisel poolel on keegi (mängu looja ootab teist mängijat). */
const peerConnected = () => !session || session.role.kind === 'admin' || peers.ai !== undefined || session instanceof LocalSession || peers[session.side === 'b' ? 'r' : 'b'] > 0;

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
const isNarrow = () => window.innerWidth <= 900;
const graphicName = (g: GraphicType) => { const k = task(g); return k ? nameOf(k) : t(('g_' + g) as Key); };
const showKeyOf = (gtype: string): ShowKey => (isWork(gtype) ? 'works' : isTask(gtype) ? 'tasks' : gtype === 'objective' ? 'objectives' : 'graphics');

const workSvg = (inner: string) => `<svg width="74" height="40" viewBox="0 0 74 40" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">${inner}</svg>`;
const WORK_SVG: Record<(typeof WORK_GRAPHICS)[number], string> = {
  trench: workSvg('<path d="M6 26h62M14 26v-8M26 26v-8M38 26v-8M50 26v-8M62 26v-8"/>'),
  bunker: workSvg('<rect x="25" y="9" width="24" height="22" fill="currentColor" fill-opacity=".5"/>'),
  strongpoint: workSvg('<rect x="17" y="10" width="40" height="20"/><path d="M25 10V4M37 10V4M49 10V4M25 30v6M37 30v6M49 30v6M17 20h-6M57 20h6"/>'),
  wire: workSvg('<path d="M6 20h62M14 15l9 10M23 15l-9 10M33 15l9 10M42 15l-9 10M52 15l9 10M61 15l-9 10"/>'),
  atditch: workSvg('<path d="M6 28h62M10 28l7-12 7 12M28 28l7-12 7 12M46 28l7-12 7 12"/>'),
  minefield: workSvg('<rect x="9" y="8" width="56" height="24" stroke-dasharray="5 3"/><g fill="currentColor"><circle cx="23" cy="20" r="3.5"/><circle cx="37" cy="20" r="3.5"/><circle cx="51" cy="20" r="3.5"/></g>'),
};

const ICON = {
  select: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 2l9 6-4 1 2 5-2 1-2-5-3 3z" fill="currentColor"/></svg>',
  dot: '<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>',
};

// ---------------------------------------------------------------- ülemine riba
// --- Kella väli: mängu aeg või päris kohalik kellaaeg, klõps vahetab ---
let realClock = localStorage.getItem('tkm-clock') === 'real';
/** Mängus käiv aeg, planeerimisel lahingu algusaeg. Enne TOM-i kella käivitamist pole algusaeg veel teada. */
const gameClock = () => (mode === 'play' && session && state ? clockAt(state.view.t) : session?.tom?.phase === 'wait' ? '--:--' : hhmm(store.plan.startMin));
const clockHtml = () => `<small>${esc(t(realClock ? 'clockReal' : 'clockGame'))}</small> <b>${realClock ? hhmm(localMin()) : gameClock()}</b>`;
function renderClock() {
  const el = document.getElementById('clockBtn'), html = clockHtml();
  if (el && el.innerHTML !== html) el.innerHTML = html;
}
setInterval(renderClock, 500);

function renderTop() {
  $('top').innerHTML = `
    <h1>${esc(t('appTitle'))}</h1>
    <div class="tabs">
      <button id="mPlan" class="${mode === 'plan' ? 'on' : ''}">${esc(t('plan'))}</button>
      <button id="mPlay" class="${mode === 'play' ? 'on' : ''}">${esc(t('play'))}</button>
    </div>
    <button id="clockBtn" title="${esc(t('clockSwitch'))}">${clockHtml()}</button>
    <input id="planName" value="${esc(store.plan.name)}" aria-label="Plaani nimi" ${mode === 'play' || session ? 'disabled' : ''}>
    <span class="grow small">${esc(busy)}</span>
    ${store.plan.op && mode === 'plan' && !session ? `<span class="opnow" title="${esc(t('opNow'))}">${esc(t('opNow'))}: ${esc(store.plan.op.name)} (${esc(t(`own_${store.plan.op.as}`))})</span>` : ''}
    <button id="tlBtn" class="${ui.timeline ? 'on' : ''}" aria-pressed="${ui.timeline}">${esc(t('timeline'))}</button>
    ${currentUser() ? `<button id="roleBtn" class="role" title="${esc(t('switchRole'))}" ${mode === 'play' || session ? 'disabled' : ''}>${esc(currentUser()!.username)} · ${esc(roleLabel())}</button>
    <button id="logoutBtn">${esc(t('logout'))}</button>` : ''}
    <label for="langSel" class="small" style="margin:0">${esc(t('lang'))}</label>
    <select id="langSel">${LANGS.map((l) => `<option value="${l.code}" ${l.code === lang() ? 'selected' : ''}>${l.name}</option>`).join('')}</select>`;
  $('clockBtn').onclick = () => { realClock = !realClock; try { localStorage.setItem('tkm-clock', realClock ? 'real' : 'game'); } catch { /* */ } renderClock(); };
  $('mPlan').onclick = () => { if (mode === 'play') quitGame(); };
  $('mPlay').onclick = () => { showTab('game'); if (document.body.classList.contains('hide-right')) togglePanel('right', true); renderRight(); };
  $('tlBtn').onclick = () => { ui.timeline = !ui.timeline; saveSettings(settings); renderTop(); renderTimeline(); };
  $<HTMLInputElement>('planName').onchange = (e) => store.change((p) => (p.name = (e.target as HTMLInputElement).value.slice(0, 80)));
  $<HTMLSelectElement>('langSel').onchange = (e) => { setLang((e.target as HTMLSelectElement).value); renderAll(); };
  document.getElementById('roleBtn')?.addEventListener('click', () => showLobby());
  document.getElementById('logoutBtn')?.addEventListener('click', () => { quitGame(); logout(); });
}

// ---------------------------------------------------------------- vasak serv: tegevusmenüü
function btn(id: string, label: string, on = false, icon = ICON.dot, disabled = false) {
  return `<button id="${id}" class="${on ? 'on' : ''}" ${disabled ? 'disabled' : ''}>${icon}<span>${esc(label)}</span></button>`;
}

// --- Kelle käsku praegune kasutaja kirjutab ja kelle oma ta selle kohal näeb ---
const soloPlan = () => !session && !store.plan.op;
function tiers(): Tiers {
  const as = store.plan.op?.as ?? (currentRole()?.kind === 'side' ? sideOfRole(currentRole()) : 'a');
  if (soloPlan()) {
    const side = as === 'a' ? briefSide : as, adm: BriefTier = side === 'b' ? 'ab' : 'ar', own = briefOwn ?? as !== 'a';
    return { edit: own ? side : adm, read: own ? adm : side, canEdit: !store.locked, canWeather: true };
  }
  const side = as === 'a' ? briefSide : as, adm: BriefTier = side === 'b' ? 'ab' : 'ar';
  return { edit: as === 'a' ? adm : side, read: as === 'a' ? side : adm, canEdit: !store.locked, canWeather: !session && (!store.plan.op || as === 'a') };
}
const planSide = (): Side => (tiers().edit.endsWith('r') ? 'r' : 'b');

/** Planeerimise menüü: tööriistad, kõrgema üksuse lahinguplaan (punktid 0–5) ülevalt alla ja selle järel lahenduskäik. Joonistamise nupud on selle punkti all, mille juurde nad kuuluvad. */
function planSections(): Section[] {
  const p = store.plan, tr = tiers(), units = sideUnits(p, planSide()), solo = soloPlan(), isAdm = tr.edit.startsWith('a');
  const own = planSide(), adm: BriefTier = own === 'b' ? 'ab' : 'ar', canOwn = tr.canEdit && (solo || tr.edit === own), clip = loadOrder();
  const draw = (...g: GraphicType[]) => g.map((k) => btn('g_' + k, t(('g_' + k) as Key), tool === `g:${k}`)).join('');
  // kelle käsku kirjutatakse: admin valib poole, enda plaanis saab valida ka kõrgema üksuse käsu ja oma plaani vahel
  const sides: Side[] = store.plan.op || currentRole()?.kind !== 'side' ? ['b', 'r'] : [own];
  const who = isAdm || solo ? `<div class="row side2">${sides.flatMap((x) => (solo ? [`a${x}`, x] : [`a${x}`]) as BriefTier[]).map((k) => `<button data-bs="${k}" class="${tr.edit === k ? 'on' : ''}">${esc(t(`tier_${k}`))}</button>`).join('')}</div>` : '';
  // iga punkti all kopeerimise nupud: kõrgema üksuse käsust oma plaani, lõikelauale ja sealt siia
  const has = (k: BriefTier, id: PointId | 'all') => hasPoint(p.briefs[k], id) || ((id === 'time' || id === 'all') && phaseLines(p, k, solo).length > 0);
  const cp = (id: PointId | 'all') => copyBarHtml(id, { mine: canOwn && hasPoint(p.briefs[adm], id) || canOwn && !solo && has(adm, id), copy: has(tr.edit, id) || has(tr.read, id),
    paste: tr.canEdit && !!clip && (hasPoint(clip.brief, id) || ((id === 'time' || id === 'all') && clip.lines.length > 0)) });
  const point = (id: PointId, body: string, tools = ''): Section => ({ id, title: t(`sec_${id}`), body: `${who}${cp(id)}${tools && `<div class="tools">${tools}</div>`}${body}` });
  // TOM: kõigepealt etapp ja valmisolek; lahtimõtlemise ajal ainult olukord ja ülesanne, sest kaarti see etapp ei muuda
  const s = inTom() ? session!.tom! : null;
  const tom = s ? [{ id: 'tom', title: t('tomTitle'), body: tomSectionHtml(s, session!.role.kind === 'side' ? session!.side : null, session!.isHost, !!currentUser()?.admin) }] : [];
  if (s?.phase === 'wait') return tom;
  // TOM-is näeb pool admini käsku ainult lugemiseks; enda plaanis (ilma ühise mänguta) saab kirjutada mõlemad
  const names = new Map(units.map((u) => [u.id, u.name]));
  const text = orderTextHtml(p, adm, own, tr, solo, (id) => names.get(id) ?? '–');
  const ord = { id: 'ord', title: t('sec_ord'), body: who + cp('all') + text.higher }, mine = { id: 'own', title: t('sec_own'), body: text.own };
  const env = point('env', environmentHtml(p, tr)), sit = point('sit', pointHtml(p, 'sit', tr) + planSitHtml());
  const mark = (g: GraphicType, label: Key, lab = '') => `<button data-draw="${g}" data-lab="${esc(lab)}" class="${tool === `g:${g}` && drawLabel === lab ? 'on' : ''}">${ICON.dot}<span>${esc(t(label))}</span></button>`;
  const sol = (draw: boolean): Section => ({ id: 'sol', title: t('sec_sol'), body: (isAdm ? who : '') + solutionHtml(p, own, tr, canOwn, units, draw ? {
    sPos: mark('trench', 'g_trench') + mark('strongpoint', 'g_strongpoint'), sHeavy: mark('bunker', 'g_bunker'), sKill: mark('area', 'solveKill', t('solveKillAbbr')),
    sEng: mark('wire', 'g_wire') + mark('minefield', 'g_minefield') + mark('atditch', 'g_atditch'),
  } : {}) });
  if (s?.phase === 'think') return [...tom, ord, sol(false), mine, env, sit, point('up', pointHtml(p, 'up', tr))];
  return [
    ...tom, troopsSection(), ord, sol(true), mine,
    env, sit,
    point('up', pointHtml(p, 'up', tr), draw('objective')),
    point('bat', executionHtml(p, tr, units), `${draw('attack', 'axis', 'supatk', 'flank', 'boundary', 'area')}${btn('fTasks', `${t('tasksGroup')} ▸`, fly === 'tasks')}${btn('fWorks', `${t('worksGroup')} ▸`, fly === 'works')}`),
    point('time', coordinationHtml(p, tr), draw('phase')),
    point('fire', firesHtml(p, tr, units, placing)),
    point('sup', pointHtml(p, 'sup', tr)), point('sig', pointHtml(p, 'sig', tr)),
  ];
}

/** Lahingu lõpetamine enne aega: mängu looja, TOM-is mängija vastu ainult admin (sama reegel on serveris). */
let endSure = false;
const canEnd = () => !!session?.isHost && !(session instanceof ReplaySession) && mode === 'play' && !!state && !state.view.over && (!session.tom || !!currentUser()?.admin || !!peers.ai);

/** Aega juhib mängu looja; TOM-is saab lahingut peatada ainult admin. */
const canPause = () => !!session?.isHost && !(session.tom && !state?.paused && !currentUser()?.admin);

// --- Struktuur ja missioon: taseme ja üksuse valik ning missioon kaardile (sama osa plaanis ja mängus) ---

/** Üksused, mida selles menüüs juhtida saab: mängus enda käsutada olevad, plaanis oma poole muudetavad märgid. */
function troopUnits(): TroopUnit[] {
  if (mode === 'play') return commandedUnits().map((u) => ({
    id: u.id, root: rootOf(u), name: u.name, org: session!.scenario.units.find((x) => x.id === rootOf(u))?.org,
    ...(UNITS[u.type].dismounted && !UNITS[u.type].indirect ? { slots: u.part?.slots ?? Array.from({ length: u.strength }, (_, i) => i) } : {}),
  }));
  const aff = planSide() === 'b' ? 'F' : 'H';
  return gameUnits(store.plan).filter(({ f }) => f.aff === aff && canPlace(store.plan, f)).map(({ f, type }) => ({
    id: f.id, root: f.id, name: [f.designation, t(`ut_${type}`)].filter(Boolean).join(' '), org: f.org,
    ...(UNITS[type].dismounted && !UNITS[type].indirect ? { slots: f.roster.map((_, i) => i) } : {}),
  }));
}
/** Plaanis valitud üksused: puust valitud või üks kaardilt valitud märk. */
const plannedSel = () => { const ids = selected && !planTroops.includes(selected) ? [selected] : selected ? planTroops : [], ok = new Set(troopUnits().map((u) => u.id)); return ids.filter((id) => ok.has(id)); };
function troopsSection(): Section {
  const play = mode === 'play', sel = play ? selectedUnits().map((u) => u.id) : plannedSel();
  const kinds = new Set(sel.map((id) => { const f = play ? null : store.find(id); return play ? state!.view.units.find((u) => u.id === id)?.mission?.kind : f?.kind === 'symbol' ? f.task : undefined; }));
  return { id: 'troops', title: t('sec_troops'), body: troopsHtml(orgNodes(), {
    level: troopLevel, units: troopUnits(), sel: new Set(sel), slots: play ? part?.slots : undefined, aim: missionAim, now: kinds.size === 1 && !part ? [...kinds][0] : undefined,
    plan: !play, can: play || !store.locked,
  }, esc) };
}
// --- 1. Olukord: vastase ja omade positsioonid, reserv ja ajutine allutamine (situation.ts) ---

/** Kumma poole positsioonid on lahti ja millist kasutamata üksust oodatakse kaardile ("s:märk" või "n:struktuuri üksus"). */
const sitOpen = new Set<Side>();
let sitPut: { key: string; side: Side } | null = null;
const affSide = (a: Aff): Side | null => (a === 'F' ? 'b' : a === 'H' ? 'r' : null);
const nodeName = (id?: string) => orgNodes().find((n) => n.id === id)?.name;
/** Struktuurist tohib uusi üksusi lisada enda plaanis ja admin; poole mängija saab lisada ainult vastast (oma hinnang). */
const mayAdd = (side: Side) => !store.locked && !store.plan.op?.stage && (!store.plan.op || store.plan.op.as === 'a' || store.plan.op.as !== side);
const unplaced = (side: Side) => spareNodes(orgNodes(), side, store.plan.features.flatMap((f) => (f.kind === 'symbol' && affSide(f.aff) === side ? [f.org] : [])));

function planSitHtml(): string {
  const p = store.plan, me = planSide(), on = new Set(plannedSel());
  const side = (s: Side): SitSide => {
    const mine = (r: boolean) => gameUnits(p, r).filter(({ f }) => affSide(f.aff) === s).map(({ f, type }) => ({
      id: f.id, name: [f.designation, t(`ut_${type}`)].filter(Boolean).join(' '), on: on.has(f.id) || selected === f.id, can: !store.locked && canPlace(p, f),
      sub: f.att ? `${t('attNow')}: ${nodeName(f.att) ?? '–'}` : nodeName(f.org),
    }));
    return { side: s, label: t(s === me ? 'sitOwn' : 'sitFoe'), open: sitOpen.has(s), map: mine(false), reserve: mine(true), spare: mayAdd(s) ? unplaced(s).list : [], placing: sitPut?.key ?? '', help: t('sitHelp') };
  };
  const f = store.find(selected), can = f?.kind === 'symbol' && affSide(f.aff) === me && !store.locked && canPlace(p, f) && !!gameTypeOf(f);
  return `<h4>${esc(t('sitPos'))}</h4>${sitSidesHtml([side(me === 'b' ? 'r' : 'b'), side(me)], esc)}
    ${sitOpen.has(me) && can ? attachHtml({ name: [(f as SymbolFeature).designation, t(`ut_${gameTypeOf(f as SymbolFeature)!}`)].filter(Boolean).join(' '), now: (f as SymbolFeature).att, nodes: orgOptions(me), give: true, take: false }, esc) : ''}`;
}
function gameSitHtml(): string {
  const v = state?.view;
  if (!v || !session) return '';
  const me = session.side, sc = session.scenario, foe: Side = me === 'b' ? 'r' : 'b';
  const orgOf = (u: UnitView) => sc.units.find((x) => x.id === rootOf(u))?.org;
  const row = (u: UnitView) => ({ id: u.id, name: u.name || t(`ut_${u.type}`), on: gameSet.has(u.id), sub: u.att ? `${t('attNow')}: ${nodeName(u.att) ?? '–'}` : [nodeName(orgOf(u)), unitStatus(u)].filter(Boolean).join(' · ') });
  const res = (s: Side) => (sc.reserve ?? []).filter((u) => u.side === s).map((u) => ({ id: u.id, name: u.name }));
  const list: SitSide[] = [
    { side: foe, label: t('sitFoe'), open: sitOpen.has(foe), placing: '', spare: [], reserve: res(foe),
      map: [...v.units.filter((u) => u.side === foe).map(row), ...v.contacts.map((c) => ({ id: `c:${c.id}`, name: t(`ut_${c.type}`), sub: `${t('lastSeen')} ${clockAt(c.t)}` }))] },
    { side: me, label: t('sitOwn'), open: sitOpen.has(me), placing: '', spare: [], reserve: res(me), map: v.units.filter((u) => u.side === me).map(row), help: t('sitGameHelp') },
  ];
  const u = v.units.find((x) => x.id === gameSel && x.side === me), take = session.role.kind === 'side' && !!u && !session.cmd.has(u.id);
  const what = u && (part?.id === u.id ? `${u.name} (${part.slots.length} ${t('men')})` : u.name);
  return `${sitSidesHtml(list, esc)}${sitOpen.has(me) && u && !v.over && session.attach ? attachHtml({ name: what!, now: part ? undefined : u.att, nodes: orgOptions(me), give: session.cmd.has(u.id), take }, esc) : ''}`;
}
function sitClick(b: HTMLElement): boolean {
  const d = b.dataset;
  if (d.sitside) { const s = d.sitside as Side; if (!sitOpen.delete(s)) sitOpen.add(s); renderLeft(); return true; }
  if (d.sitgo) {
    if (mode === 'plan') {
      const f = store.find(d.sitgo);
      if (f?.kind !== 'symbol') return true;
      selected = f.id; planTroops = []; showProps(); renderLeft(); renderPlanMap();
      if (!f.reserve) map.easeTo({ center: f.pos });
      return true;
    }
    const v = state!.view, u = v.units.find((x) => x.id === d.sitgo) ?? v.contacts.find((c) => `c:${c.id}` === d.sitgo);
    if (!u) return true;
    if ('hp' in u) selectUnits([u.id], false);
    map.easeTo({ center: toLngLat(session!.scenario.bbox, u.x, u.y) });
    return true;
  }
  if (d.sitres) { store.change((p) => { const f = p.features.find((x) => x.id === d.sitres); if (f?.kind === 'symbol') { f.reserve = true; f.route = []; } }); return true; }
  if (d.sitput) {
    sitPut = sitPut?.key === d.sitput ? null : { key: d.sitput, side: d.side as Side };
    tool = 'select'; placing = null; missionAim = null;
    renderLeft(); renderFlyout();
    if (sitPut && isNarrow()) togglePanel('left', false);
    return true;
  }
  if (d.attake !== undefined && gameSel) { session?.attach?.({ unitId: gameSel, ...(part ? { slots: part.slots } : {}), to: null }, true); return true; }
  return false;
}
/** Paneb valitud reservi või kasutamata üksuse klõpsatud kohta. */
function putSpare(ll: LngLat) {
  const { key, side } = sitPut!, id = key.slice(2);
  sitPut = null;
  if (key.startsWith('s:')) store.change((p) => { const f = p.features.find((x) => x.id === id); if (f?.kind === 'symbol') { delete f.reserve; f.pos = ll; } });
  else store.change((p) => { p.features.push(...nodeSymbols(orgNodes(), unplaced(side).free, id, side, p.activeLayer, ll)); });
  if (isNarrow()) togglePanel('left', true);
}
$('left').addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  if (el.id !== 'attTo') return;
  if (mode === 'play') { if (gameSel) session?.attach?.({ unitId: gameSel, ...(part ? { slots: part.slots } : {}), to: el.value || null }); return; }
  store.change((p) => { const f = p.features.find((x) => x.id === selected); if (f?.kind === 'symbol') { if (el.value) f.att = el.value; else delete f.att; } });
});

/** Klõps selles osas. Tagastab, kas nupp kuulus siia. */
function troopsClick(b: HTMLElement): boolean {
  if (b.dataset.trl) { troopLevel = TROOP_LEVELS.find((l) => l === b.dataset.trl) ?? 'sqd'; renderLeft(); return true; }
  if (b.dataset.tr) {
    const x = troopsAt(orgNodes(), troopLevel, troopUnits()).find((k) => k.key === b.dataset.tr);
    if (!x) return true;
    let at: LngLat[];
    if (mode === 'play') {
      selectUnits(x.units, false);
      if (x.slots) { part = { id: x.units[0], root: rootOf(state!.view.units.find((u) => u.id === x.units[0])!), slots: x.slots }; renderLeft(); renderGame(); }
      at = state!.view.units.filter((u) => x.units.includes(u.id)).map((u) => toLngLat(session!.scenario.bbox, u.x, u.y));
    } else {
      planTroops = x.units; selected = x.units[0];
      renderLeft(); renderPlanMap();
      at = x.units.flatMap((id) => { const f = store.find(id); return f?.kind === 'symbol' ? [f.pos] : []; });
    }
    if (at.length) map.easeTo({ center: [at.reduce((n, p) => n + p[0], 0) / at.length, at.reduce((n, p) => n + p[1], 0) / at.length] });
    return true;
  }
  if (b.dataset.ms === undefined) return false;
  const m = MISSION_KINDS.find((k) => k === b.dataset.ms) ?? null;
  if (!m) { const ids = plannedSel(); store.change((p) => { for (const f of p.features) if (f.kind === 'symbol' && ids.includes(f.id)) delete f.task; }); return true; }
  missionAim = missionAim === m ? null : m;
  if (mode === 'play') aim = 'move'; else { tool = 'select'; placing = null; draft = []; }
  renderLeft(); renderFlyout();
  if (missionAim && isNarrow()) togglePanel('left', false);
  return true;
}
/** Sihtkoht iga üksuse jaoks: rühm hoiab oma paigutust, aga mitte laiemalt kui 150 m keskpunktist. */
function spread<T extends { x: number; y: number }>(list: T[], to: Pt): [T, Pt][] {
  const cx = list.reduce((n, u) => n + u.x, 0) / list.length, cy = list.reduce((n, u) => n + u.y, 0) / list.length;
  const k = Math.min(1, 150 / Math.max(1, ...list.map((u) => Math.hypot(u.x - cx, u.y - cy))));
  return list.map((u) => [u, [to[0] + (u.x - cx) * k, to[1] + (u.y - cy) * k]]);
}
/** Plaanis: missioon ja marsruut valitud üksustele. Tõstuklahviga jääb seni joonistatud marsruut alles ja koht lisatakse lõppu. */
function planMission(kind: MissionKind, ll: LngLat, keep: boolean) {
  const ids = plannedSel(), box = store.plan.area?.bbox, tr = tiers();
  if (!box || !ids.length) return;
  const list = ids.flatMap((id) => { const f = store.find(id); if (f?.kind !== 'symbol') return []; const [x, y] = toLocal(box, ...f.pos); return [{ id, x, y }]; });
  const to = new Map(spread(list, toLocal(box, ...ll)).map(([u, p]) => [u.id, toLngLat(box, ...p)]));
  const names = new Set(MISSION_KINDS.map((k) => t(`ms_${k}`)));
  store.change((p) => {
    for (const f of p.features) if (f.kind === 'symbol' && to.has(f.id)) { f.task = kind; f.route = [...(keep ? f.route : []), to.get(f.id)!]; }
    // sama ülesanne läheb käsu punkti 3, kui seal pole juba oma sõnadega kirjutatud
    if (tr.canEdit) for (const id of ids) {
      const b = briefOf(p, tr.edit), x = b.tasks.find((k) => k.unit === id);
      if (!x) b.tasks.push({ unit: id, what: t(`ms_${kind}`), with: '', why: '', end: '' }); else if (!x.what || names.has(x.what)) x.what = t(`ms_${kind}`);
    }
  });
}
/** Missiooni nimi sihtkoha juures kaardil. Sama koha ja missiooniga üksustel üks kord. */
const missionMarks = (list: { kind: MissionKind; to: LngLat }[]): Feature[] => list.filter((x, i) => list.findIndex((y) => y.kind === x.kind && Math.hypot(y.to[0] - x.to[0], (y.to[1] - x.to[1]) * 2) < 0.006) === i)
  .map((x) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: x.to }, properties: { role: 'label', color: '#9a6a00', text: t(`ms_${x.kind}`), size: 13, sel: 0 } }));
/** Käsk serverile. Kui valitud on ainult osa jaost, läheb käsk sellele osale. */
const give = (o: Order) => session?.order(part && o.unitId === part.id && PART_ORDERS.includes(o.kind) ? { ...o, slots: part.slots } : o);

/** Mängu menüü: aeg, valitud üksus, käsud, üksused, tuletoetus, ettekanded ja kirjalik käsk. */
function playSections(): Section[] {
  if (session instanceof ReplaySession) return replaySections(session);
  const own = commandedUnits(), c = orderContext(), host = session!.isHost, v = state?.view, off = host ? '' : 'disabled';
  const noPause = canPause() ? '' : 'disabled';
  const sides: Side[] = v?.all && session!.role.kind === 'admin' ? ['b', 'r'] : [session!.side], sc = session!.scenario;
  const nameOfUnit = (id: string) => v?.units.find((u) => u.id === id)?.name || sc.units.find((u) => u.id === id)?.name || '–';
  const fires = sides.flatMap((x) => firesOf(sc, x));
  return [
    { id: 'run', title: t('sec_run'), body: `<div class="clock"><b>${v ? clockAt(v.t) : ''}</b><button id="gPause" class="${state?.paused ? '' : 'on'}" ${noPause}>${esc(state?.paused ? t('resume') : t('pause'))}</button></div>
      <div class="chips" role="group" aria-label="${esc(t('speed'))}">${SPEEDS.map((x) => `<button data-sp="${x}" class="${state?.speed === x ? 'on' : ''}" ${off}>${x.toLocaleString(lang() === 'en' ? 'en' : 'et')}×</button>`).join('')}</div>
      <div class="chips" role="group" aria-label="${esc(t('jump'))}">${JUMP_MINUTES.map((x) => `<button data-jp="${x}" ${host && !state?.jumping && !v?.over ? '' : 'disabled'}>+${x < 60 ? `${x} min` : `${x / 60} h`}</button>`).join('')}</div>
      <p class="small">${esc(state?.jumping ? t('jumping') : t('jumpHelp'))}</p>` },
    ...adminSection(),
    { id: 'sit', title: t('sec_sit'), body: gameSitHtml() },
    troopsSection(),
    { id: 'orders', title: t('sec_orders'), body: `${ordersHtml(c)}<div class="tools">${lookButton()}</div><p class="small">${esc(isFireAim(aim) ? t('aimHelp') : own.length ? t('orderHelp') : t('nothingCommand'))}</p>` },
    { id: 'units', title: t('sec_units'), body: `${own.length > 1 ? `<div class="row"><button id="uAll">${esc(t('selectAll'))}</button><button id="uMulti" class="${multiSelect ? 'on' : ''}">${esc(t('multi'))}</button></div>` : ''}
      <div class="units">${own.map((u) => `<button data-u="${esc(u.id)}" class="${gameSet.has(u.id) ? 'on' : ''}"><span class="u"><b>${esc(u.name)}</b><small>${esc(unitStatus(u))}</small>
      <span class="bars"><i class="hp" style="width:${Math.max(0, u.hp)}%"></i><i class="am" style="width:${u.ammo ?? 0}%"></i><i class="su" style="width:${u.supp ?? 0}%"></i></span></span></button>`).join('')}</div>` },
    { id: 'fir', title: t('sec_fir'), body: fires.length ? fires.map((x) => {
      const done = v?.fired.includes(x.id);
      return `<div class="card"><b>${esc(x.name)}</b> <span class="small">${esc(triggerText(x, sc.startMin ?? 600))}</span><p>${esc(nameOfUnit(x.unit))}: ${x.rounds} × ${esc(t(x.shell === 'smoke' ? 'smoke' : 'shellHe').toLowerCase())}. ${esc(x.what)}</p>
        ${x.why || x.end ? `<p class="small">${esc([x.why, x.end].filter(Boolean).join('. '))}</p>` : ''}
        <button data-fire="${esc(x.id)}" data-unit="${esc(x.unit)}" ${done || !session!.cmd.has(x.unit) || !v?.units.some((u) => u.id === x.unit) ? 'disabled' : ''}>${esc(t(done ? 'fireDoneT' : 'fireNow'))}</button></div>`;
    }).join('') : `<p class="small">${esc(t('noFires'))}</p>` },
    { id: 'dmg', title: t('sec_dmg'), body: v ? damageHtml(reports, !!v.all, v.side, esc) : '' },
    { id: 'rep', title: t('sec_rep'), body: `<div id="events">${reports.slice(-80).reverse().map(reportRow).join('')}</div>` },
    { id: 'brief', title: t('sec_brief'), body: briefReadHtml(sides.flatMap(tiersOf).map((k) => [k, sc.briefs?.[k]]), nameOfUnit) },
  ];
}

// --- Admini osa mängu ajal (admin.ts): nähtavus, korrektuurid ja hetkeseisu salvestamine; salvestada saab ka mängu looja ---

/** Kas korrektuurid on käsil: siis valib klõps kaardil üksuse ja klõps tühjal kohal viib selle sinna. */
let fixing = false;
const canFix = () => fixing && !!state?.paused && !!currentUser()?.admin && !!session?.fix;
function adminSection(): Section[] {
  const adm = !!state?.eye, over = !!state?.view.over, save = !!session?.isHost && session instanceof NetSession && !over;
  if (!state || (!adm && !save)) return [];
  const u = state.view.units.find((x) => x.id === gameSel);
  return [{ id: 'adm', title: t(adm ? 'sec_adm' : 'snapTitle'), body: `${adm ? visionHtml(state.view.vision, state.eye!, session!.role.kind === 'admin', esc) : ''}
    ${adm && !over && session!.isHost ? fixHtml({ paused: state.paused, on: fixing, unit: u, host: true }, esc) : ''}${save ? snapHtml(esc) : ''}` }];
}
function adminClick(b: HTMLElement): boolean {
  const k = b.dataset.ad, val = (id: string) => Number((document.getElementById(id) as HTMLInputElement | null)?.value);
  if (b.dataset.eyes) { session?.control({ eye: { vision: state!.eye!.vision, side: b.dataset.eyes as Side } }); return true; }
  if (!k) return false;
  if (k === 'stop') { fixing = true; session?.control({ paused: true }); }
  if (k === 'fix') { fixing = true; renderLeft(); }
  if (k === 'go') { fixing = false; session?.control({ paused: false }); }
  if (k === 'save' && gameSel) session?.fix?.({ unitId: gameSel, hp: val('fixHp'), ammo: val('fixAmmo') });
  if (k === 'out' && gameSel) { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); } else session?.fix?.({ unitId: gameSel, out: true }); }
  if (k === 'snap') {
    const el = document.getElementById('snapName') as HTMLInputElement, name = el.value.trim();
    if (!name) { toast(t('err_noName')); el.focus(); } else { (session as NetSession).snapshot(name); el.value = ''; }
  }
  return true;
}
$('left').addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  if (mode !== 'play') return;
  if (el.id === 'gVision') session?.control({ vision: el.value as Vision });
  if (el.id === 'gEye') session?.control({ eye: { vision: el.value as Vision, side: state?.eye?.side ?? session.side } });
});

/** Järelarutelu menüü: kelle silmadega vaadata, plaan ja tegelikkus, pöördepunktid ning mõlema poole käsk. */
function replaySections(s: ReplaySession): Section[] {
  const nameOfUnit = (id: string) => s.scenario.units.find((u) => u.id === id)?.name || '–';
  return [
    { id: 'aar', title: t('aarTitle'), body: watchHtml(s, state?.speed ?? 0) },
    ...(s.plan.length ? [{ id: 'aarplan', title: t('aarPlanT'), body: planStepsHtml(s) }] : []),
    { id: 'aarord', title: t('aarOrders'), body: ordersLogHtml(s, clockAt) },
    { id: 'aarcmp', title: t('aarCompare'), body: compareHtml(s, clockAt) },
    { id: 'aardmg', title: t('aarDmgT'), body: damageListHtml(s, clockAt) },
    { id: 'rep', title: t('sec_rep'), body: `<div id="events">${reports.slice(-80).reverse().map(reportRow).join('')}</div>` },
    { id: 'brief', title: t('sec_brief'), body: briefReadHtml(s.sides.flatMap(tiersOf).map((k) => [k, s.scenario.briefs?.[k]]), nameOfUnit) },
  ];
}

// --- Tööriista valik: samad funktsioonid on vasakul menüül ja kiirmenüül ---
function setTool(x: Tool) {
  const had = tool === 'force';
  if (x !== 'force') tacticPick = null;
  fly = null; placing = null; tool = x; draft = []; drawLabel = '';
  renderLeft(); renderFlyout(); renderDraft();
  if (had) renderRight();
}
function routeTool() {
  const f = store.find(selected);
  if (!f || f.kind !== 'symbol') return toast(t('nothingSelected'));
  if (!canPlace(store.plan, f)) return toast(t('opLocked'));
  setTool('route');
}
function tomReady() {
  const net = session as NetSession;
  sendDraft();
  net.sendReady(!net.tom!.ready[net.side]);
}

// --- Kiirmenüü kaardi all (nupurea teeb quickbar.ts) ---
function renderQuick() {
  const el = $('quick'), s = inTom() ? session!.tom! : null;
  el.hidden = s?.phase === 'wait' || session instanceof ReplaySession;
  if (el.hidden) return;
  const ready = s?.write ? { on: s.ready[session!.side], label: t(s.ready[session!.side] ? 'tomReadyOn' : s.phase === 'think' ? 'tomReadyThink' : 'tomReadyPlan') } : undefined;
  const body = mode === 'play'
    ? quickPlayHtml(orderContext(), { paused: state?.paused !== false, canPause: canPause() }, esc)
    : quickPlanHtml({ tool, edit: !store.locked && s?.phase !== 'think', look: !!look, ready }, esc);
  el.classList.toggle('shut', !ui.quick);
  morph(el, quickFrame(ui.quick, body, esc));
}
$('quick').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  const q = b.dataset.q;
  if (q === 'toggle') { ui.quick = !ui.quick; saveSettings(settings); return renderQuick(); }
  if (q === 'look') return look || lookPicking ? closeLook() : openLook();
  if (mode === 'play') {
    if (b.dataset.o) runOrder(b.dataset.o);
    if (q === 'pause') session?.control({ paused: !state?.paused });
    if (q === 'all') selectUnits(commandedUnits().map((u) => u.id), false);
    return;
  }
  // teine klõps samal nupul lõpetab tööriista
  if (b.dataset.qg) { const g: Tool = `g:${b.dataset.qg as GraphicType}`; return setTool(tool === g ? 'select' : g); }
  if (q === 'select' || q === 'symbol' || q === 'delete') return setTool(tool === q ? 'select' : q);
  if (q === 'route') return tool === 'route' ? setTool('select') : routeTool();
  if (q === 'undo') store.undo();
  if (q === 'redo') store.redo();
  if (q === 'ready') tomReady();
});
// hiireratas kerib pikka rida külgsuunas
$('quick').addEventListener('wheel', (e) => {
  const row = (e.target as HTMLElement).closest('.qrow');
  if (row && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaMode ? e.deltaY * 30 : e.deltaY; e.preventDefault(); }
}, { passive: false });

function renderLeft() {
  const el = $('left');
  if (mode === 'play' && !session) return;
  const list = mode === 'plan' ? planSections() : playSections();
  document.body.classList.toggle('pins-left', list.some((x) => ui.pins.includes(x.id)));
  const bar = session instanceof ReplaySession ? '' : roleBarHtml(orgNodes(), session?.role ?? currentRole(), { admin: !!currentUser()?.admin, locked: !!session, about: describe, esc });
  morph(el, `<div>${bar}</div>${sectionsHtml(list, ui, { pin: t('pin') }, esc)}`);
  renderQuick();
  renderSide();
  renderWho();
  if (mode === 'play') { const b = document.getElementById('gPause'); if (b) b.onclick = () => session?.control({ paused: !state?.paused }); return; }
  // planeerimise nupud (avatud osades)
  const on = (id: string, fn: () => void) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  for (const [id, k] of [['fTasks', 'tasks'], ['fWorks', 'works']] as const) on(id, () => {
    fly = fly === k ? null : k;
    if (tool === 'symbol') tool = 'select';
    renderLeft(); renderFlyout();
  });
  for (const g of GRAPHIC_TYPES) on('g_' + g, () => setTool(`g:${g}`));
  if (inTom()) {
    const net = session as NetSession, s = net.tom!;
    on('tomReady', tomReady);
    on('tomNext', () => net.control({ next: true }));
    on('tomPause', () => net.control({ paused: !s.paused }));
  }
  on('aArea', () => { showTab('game'); renderRight(); setArea(); });
}

/** Käsunupud rühmade kaupa: sama loend on vasakus menüüs ja üksuse enda menüüs kaardil. */
const ordersHtml = (c: OrderContext) => ORDER_GROUPS.map((g) => {
  const list = ORDERS.filter((o) => o.group === g.id && (o.visible?.(c) ?? true));
  return list.length ? `<div class="grp">${esc(t(g.label))}</div><div class="tools">${list.map((o) =>
    `<button data-o="${o.id}" class="${o.active?.(c) ? 'on' : ''}" ${orderEnabled(o, c) ? '' : 'disabled'}><span>${esc(o.label(c))}</span><kbd>${esc(keyLabel(o.key))}</kbd></button>`).join('')}</div>` : '';
}).join('');

/** Käsumenüü otse üksusel: paremklõps või pikk vajutus. Kui valitud on mitu üksust, kehtib käsk neile kõigile. */
function openUnitMenu(fid: string, x: number, y: number) {
  closeUnitMenu();
  if (mode !== 'play' || !session || !state) return;
  const ids = (mergedMembers.get(fid) ?? [fid]).filter((id) => session!.cmd.has(id));
  if (!ids.length) return;
  if (!ids.every((id) => gameSet.has(id))) selectUnits(ids, false);
  const units = selectedUnits();
  const el = document.createElement('div');
  el.id = 'unitMenu';
  el.innerHTML = `<b>${esc(units.length > 1 ? t('selectedN').replace('{n}', String(units.length)) : units[0]?.name)}</b><div class="cols">${ordersHtml(orderContext())}</div><button data-lookout>${eyeIcon} ${esc(t('look'))}</button>`;
  $('map').appendChild(el);
  const box = $('map').getBoundingClientRect();
  el.style.left = `${Math.max(4, Math.min(x + 8, box.width - el.offsetWidth - 4))}px`;
  el.style.top = `${Math.max(4, Math.min(y + 8, box.height - el.offsetHeight - 4))}px`;
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-o]');
    if (b) { runOrder(b.dataset.o!); closeUnitMenu(); }
    if ((e.target as HTMLElement).closest('[data-lookout]')) { closeUnitMenu(); openLook(); }
  };
}
const closeUnitMenu = () => document.getElementById('unitMenu')?.remove();

/** Üksused, mida mängija võib käsutada. */
const commandedUnits = (): UnitView[] => (state && session ? state.view.units.filter((u) => session!.cmd.has(u.id)) : []);
const selectedUnits = () => commandedUnits().filter((u) => gameSet.has(u.id));

function orderContext(): OrderContext {
  return {
    units: selectedUnits(), aim,
    setAim: (a) => { aim = a; renderLeft(); renderGame(); },
    send: give,
  };
}

/** Lühike seisund üksuste nimekirjas ja omadustes. */
function unitStatus(u: UnitView): string {
  const moving = (u.path?.length ?? 0) > 0;
  const what = (u.supp ?? 0) >= PINNED ? 'st_pinned' : u.fire ? 'st_mission' : u.firing ? 'st_fire' : moving ? 'st_moving' : u.shelter ? 'st_shelter' : (u.dug ?? 0) >= 100 ? (UNITS[u.type].dismounted ? 'st_dug' : 'st_hull') : 'st_idle';
  return t(what) + (u.auto ? ` · ${t('st_auto')}` : '');
}

/** Valib üksused. `add` lisab valikule või eemaldab sealt. */
function selectUnits(ids: string[], add: boolean) {
  part = null;
  if (!add) gameSet = new Set(ids);
  else if (ids.every((id) => gameSet.has(id))) for (const id of ids) gameSet.delete(id);
  else for (const id of ids) gameSet.add(id);
  gameSel = gameSet.has(ids[0]) ? ids[0] : [...gameSet].at(-1) ?? null;
  // kaudtule sihtimine lõpeb, kui valitud pole ühtegi miinipildujat
  if (isFireAim(aim) && !selectedUnits().some((u) => canAim(u, aim))) aim = 'move';
  renderLeft(); renderRight(); renderGame();
}

// --- Vasaku menüü ühised kuulajad: osade avamine ja kinnitamine, käsu väljad ja nupud ---
for (const id of ['left', 'right']) $(id).addEventListener('click', (e) => {
  if (!panelClick(e.target as HTMLElement, ui)) return;
  saveSettings(settings);
  renderLeft(); renderRight();
});
$('left').addEventListener('change', (e) => { if (mode === 'plan') applyField(e.target as HTMLInputElement, tiers().edit, (fn) => store.change(fn)); });
$('left').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || mode !== 'plan' || sitClick(b) || troopsClick(b)) return;
  if (b.dataset.bs) { const k = b.dataset.bs as BriefTier; briefSide = tierSide(k); briefOwn = !k.startsWith('a'); placing = null; renderLeft(); renderPlanMap(); return renderTimeline(); }
  if (b.dataset.b === 'weather') return void fetchWeather();
  if (b.dataset.cp) return copyOrder(b.dataset.cp as 'mine', b.dataset.pt as PointId | 'all');
  if (b.dataset.draw) { setTool(`g:${b.dataset.draw as GraphicType}`); drawLabel = b.dataset.lab ?? ''; return renderLeft(); }
  if (b.dataset.b === 'ftAdd' || b.dataset.b === 'ftPlace') {
    const want = b.dataset.b === 'ftAdd' ? 'new' : b.dataset.id!;
    placing = placing === want ? null : want; tool = 'select';
    if (placing && isNarrow()) togglePanel('left', false);
    return renderLeft();
  }
  if (b.dataset.b) applyButton(b.dataset.b, b.dataset.id ?? '', tiers().edit, (fn) => store.change(fn));
});

// --- Kellena mängin: poole, ametikoha ja üksuse valik vasaku menüü alguses (rolepick.ts) ---
let roleBusy = false;
async function changeRole(what: 'side' | 'post' | 'unit', value: string) {
  const cur = currentRole(), next = pickRole(orgNodes(), cur, what, value);
  if (session || roleBusy || !next || JSON.stringify(next) === JSON.stringify(cur)) return renderLeft();
  roleBusy = true;
  try {
    // poole vahetusel laaditakse ühine plaan uuesti: enne salvestatakse senise poole töö, et see kaotsi ei läheks
    const op = store.plan.op;
    if (op && op.as !== (next.kind === 'admin' ? 'a' : next.side) && canSaveOp(store.plan) && !(await saveOp(false))) return renderLeft();
    setRole(next);
  } finally { roleBusy = false; }
}
$('left').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-rp]'); if (b) void changeRole('side', b.dataset.v!); });
$('left').addEventListener('change', (e) => { const x = e.target as HTMLSelectElement; if (x.matches('select[data-rp]')) void changeRole(x.dataset.rp as 'post', x.value); });

// --- Käsu kopeerimine ühe klikiga: oma plaani, lõikelauale või lõikelaualt avatud plaani ---
function copyOrder(act: 'mine' | 'copy' | 'paste', id: PointId | 'all') {
  const p = store.plan, tr = tiers(), solo = soloPlan(), own = planSide(), adm: BriefTier = own === 'b' ? 'ab' : 'ar', units = sideUnits(p, own);
  const lined = id === 'time' || id === 'all';
  const take = (k: BriefTier): OrderClip => ({ brief: p.briefs[k] ?? emptyBrief(), lines: lined ? phaseLines(p, k, solo) : [], units: Object.fromEntries(units.map((u) => [u.id, u.name])) });
  if (act === 'copy') {
    // kopeeritakse see käsk, mida praegu kirjutatakse; kui see punkt on seal tühi, siis kõrval nähtav
    const filled = (k: BriefTier) => hasPoint(p.briefs[k], id) || (lined && phaseLines(p, k, solo).length > 0), c = take(filled(tr.edit) ? tr.edit : tr.read);
    const { brief } = copyBrief(c.brief, emptyBrief(), { points: pts(id), uid, unit: (x) => x, name: (x) => c.units[x] ?? '–', link: false });
    toast(t(storeOrder({ ...c, brief }) ? 'cpDone' : 'cpFail'));
    return renderLeft();
  }
  const clip = act === 'mine' ? take(adm) : loadOrder(), to = act === 'mine' ? own : tr.edit;
  if (!clip) return;
  // teises plaanis on samal üksusel teine id: siis leitakse ta nime järgi
  const ids = new Set(units.map((u) => u.id)), unit = (x: string) => (ids.has(x) ? x : units.find((u) => u.name === clip.units[x])?.id ?? null);
  const r = copyBrief(clip.brief, p.briefs[to] ?? emptyBrief(), { points: pts(id), uid, unit, name: (x) => clip.units[x] ?? '–', link: act === 'mine' });
  const color = own, layer = p.activeLayer, had = p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.gtype === 'phase' && canEdit(p, f.layer));
  const lines = lined && canEdit(p, layer) ? clip.lines.filter((l) => !had.some((f) => samePts(f.coords, l.coords))) : [];
  if (r.added || lines.length) store.change((x) => {
    x.briefs[to] = r.brief;
    for (const l of lines) x.features.push({ id: uid(), kind: 'graphic', layer, gtype: 'phase', color, label: l.label, coords: l.coords });
  });
  toast(t(r.cut ? 'cpCut' : r.added || lines.length ? (act === 'mine' ? 'cpMineDone' : 'cpPasted') : 'cpSame'));
}
$('left').addEventListener('click', playMenuClick);
/** Mängu menüü klõpsud: vasak serv ja paremal valitud üksuse kaart. */
function playMenuClick(e: Event) {
  if (mode !== 'play' || !state || !session) return;
  const rep = (e.target as HTMLElement).closest<HTMLElement>('[data-ev]');
  if (rep) return gotoReport(+rep.dataset.ev!);
  if (session instanceof ReplaySession) {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-at],[data-who],[data-aar],[data-step]');
    if (at?.dataset.step) return session.showStep(at.dataset.step === 'end' ? null : +at.dataset.step);
    if (at?.dataset.at) return session.seek(+at.dataset.at);
    if (at?.dataset.who) return session.watch(at.dataset.who as Who);
    if (at?.dataset.aar) { const k = at.dataset.aar as 'plan'; session.show[k] = !session.show[k]; return session.emit(); }
  }
  const b = (e.target as HTMLElement).closest('button');
  if (!b || adminClick(b) || sitClick(b) || troopsClick(b)) return;
  if (b.dataset.sp) return session.control({ speed: +b.dataset.sp });
  if (b.dataset.jp) return session.control({ jump: +b.dataset.jp });
  if (b.dataset.fire) return session.order({ kind: 'fireTask', unitId: b.dataset.unit!, task: b.dataset.fire });
  if (b.id === 'uAll') return selectUnits(commandedUnits().map((u) => u.id), false);
  if (b.id === 'uMulti') { multiSelect = !multiSelect; return renderLeft(); }
  if (b.dataset.o) return runOrder(b.dataset.o);
  if (!b.dataset.u) return;
  const add = multiSelect || (e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey;
  selectUnits([b.dataset.u], add);
  const u = state.view.units.find((x) => x.id === b.dataset.u);
  if (u && !add) map.easeTo({ center: toLngLat(session.scenario.bbox, u.x, u.y) });
}

function runOrder(id: string) {
  const o = ORDERS.find((x) => x.id === id), c = orderContext();
  if (!o || !(o.visible?.(c) ?? true) || !orderEnabled(o, c)) return;
  o.run(c);
  if (isNarrow()) togglePanel('left', false);
}

// ---------------------------------------------------------------- tingmärkide galerii
function renderFlyout() {
  const el = $('flyout');
  el.hidden = !(mode === 'plan' && (tool === 'symbol' || fly));
  if (el.hidden) return;
  if (fly) return renderDrawGallery(el);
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

/** Tegevuste ja kaitserajatiste galerii: valik muudab joonistamise tööriista. */
function renderDrawGallery(el: HTMLElement) {
  const items: { key: GraphicType; name: string; svg: string }[] = fly === 'tasks'
    ? TASKS.map((k) => ({ key: k.key as GraphicType, name: nameOf(k), svg: taskSvg(k) }))
    : WORK_GRAPHICS.map((k) => ({ key: k, name: graphicName(k), svg: WORK_SVG[k] }));
  el.innerHTML = `<h3>${esc(t(fly === 'tasks' ? 'tasksGroup' : 'worksGroup'))}</h3><p class="small">${esc(t(fly === 'tasks' ? 'tasksHelp' : 'worksHelp'))}</p>
    <div class="gal draw">${items.map((i) => `<button data-g="${i.key}" class="${tool === `g:${i.key}` ? 'on' : ''}" title="${esc(i.name)}">${i.svg}<span>${esc(i.name)}</span></button>`).join('')}</div>`;
  el.querySelectorAll<HTMLElement>('[data-g]').forEach((b) => (b.onclick = () => {
    tool = `g:${b.dataset.g as GraphicType}`; draft = [];
    if (isNarrow()) { fly = null; togglePanel('left', false); }
    renderLeft(); renderFlyout(); renderDraft();
  }));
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

// ---------------------------------------------------------------- parem serv: üleval vähemtähtis (struktuur, kihid, fail), all seadistused
/**
 * Parem serv, ülemine osa (Markko paigutus): planeerimise tööriistad kiirvalikuna ja valitud üksuse andmed.
 * Vasakule jääb ainult käsk ja käsu planeerimine.
 */
function renderSide() {
  const right = $('right');
  let top = document.getElementById('rtop');
  if (!top) {
    top = document.createElement('div'); top.id = 'rtop';
    top.addEventListener('click', playMenuClick);
    top.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-lookout]')) { if (look) closeLook(); else openLook(); } });
    top.innerHTML = `<div id="rtools"></div><div id="rprops" hidden><div class="rph"></div>${info('sec.props')}<div id="lprops"></div></div>`;
  }
  if (top.parentElement !== right || right.firstElementChild !== top) right.prepend(top);
  const tr = mode === 'plan' ? tiers() : null, tl = $('rtools');
  tl.hidden = !tr;
  if (tr) {
    const html = `<div class="rph">${esc(t('sec_tools'))}${info('tools')}</div><div class="tools">${[
      btn('tSelect', t('select'), tool === 'select', ICON.select), btn('tSymbol', t('addSymbol'), tool === 'symbol', symbolSvg(sidcFor('inf', 'F', '-'), 12)),
      btn('tRoute', t('route'), tool === 'route'), btn('tDelete', t('del'), tool === 'delete'), btn('aUndo', t('undo')), btn('aRedo', t('redo')),
      btn('aArea', t('area'), false, ICON.dot, !tr.canWeather), btn('g_text', t('g_text'), tool === 'g:text'), lookButton()].join('')}</div>`;
    morph(tl, html);
    const on = (id: string, fn: () => void) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
    on('tSelect', () => setTool('select'));
    on('tSymbol', () => setTool('symbol'));
    on('tRoute', routeTool);
    on('tDelete', () => setTool('delete'));
    on('aUndo', () => store.undo());
    on('aRedo', () => store.redo());
    on('g_text', () => setTool('g:text'));
    on('aArea', () => { showTab('game'); renderRight(); setArea(); });
  }
  const sel = mode === 'plan' ? !!store.find(selected) : !!(session && gameSel);
  const box = $('rprops');
  box.hidden = !sel;
  box.querySelector('.rph')!.textContent = t('sec_props');
  if (sel) (mode === 'play' ? renderUnitInfo : renderProps)($('lprops'));
}

function renderRight() {
  const el = $('right');
  const zone = (name: string, tabs: readonly (TopTab | BottomTab)[], cur: string) => {
    const shown = tabs.filter((k) => k === cur || ui.pins.includes(k));
    return `<div class="zone ${name}${shown.length ? ' has' : ''}"><div class="tabs">${tabs.map((k) => `<button data-tab="${k}" class="${cur === k ? 'on' : ''}" aria-expanded="${cur === k}">${esc(t(k))}</button>`).join('')}</div>
      <div class="zbody">${sectionsHtml(shown.map((k) => ({ id: k, title: t(k), body: `<div id="rb_${k}"></div>` })), { ...ui, open: shown }, { pin: t('pin') }, esc)}</div></div>`;
  };
  const scroll = [...el.querySelectorAll('.zbody')].map((x) => x.scrollTop);
  const keep = document.getElementById('rtop');
  el.innerHTML = zone('ztop', TOP_TABS, ui.top) + zone('zbot', BOTTOM_TABS, ui.bottom);
  if (keep) el.prepend(keep);
  document.body.classList.toggle('pins-right', [...TOP_TABS, ...BOTTOM_TABS].some((k) => ui.pins.includes(k)));
  el.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.tab!, z = (TOP_TABS as readonly string[]).includes(k) ? 'top' : 'bottom';
    (ui as Record<string, unknown>)[z] = ui[z] === k ? '' : k;
    saveSettings(settings); renderRight();
  }));
  const draw = { org: renderOrg, layers: renderLayers, file: renderFile, config: renderConfig, game: renderGamePanel };
  for (const k of [...TOP_TABS, ...BOTTOM_TABS]) { const b = document.getElementById('rb_' + k); if (b) draw[k](b); }
  el.querySelectorAll('.zbody').forEach((x, i) => (x.scrollTop = scroll[i] ?? 0));
}

/** Üksuste struktuur vaatamiseks. Muutmine käib rolli valiku ekraanil, kus on ka õiguste kontroll. */
function renderOrg(body: HTMLElement) {
  const nodes = orgNodes(), role = currentRole(), side = role?.kind === 'side' ? role.side : null;
  const tree = (parent: string | null, s: Side): string => {
    const kids = nodes.filter((n) => n.side === s && n.parent === parent && n.kind !== 'pos').sort((a, b) => a.sort - b.sort);
    // varustus (masinad, relvad, kaugused ja mõju) on kõigile näha oma poole üksuste juures
    const kit = (n: OrgNode) => (n.kit ? `<details class="kitbox"><summary>${esc(t('kitTitle'))}</summary>${kitTableHtml(n.kit, esc)}</details>` : '');
    return kids.length ? `<ul>${kids.map((n) => { const sub = tree(n.id, s); return `<li>${sub ? `<details ${n.kind === 'sqd' || n.kind === 'half' || n.kind === 'plt' ? '' : 'open'}><summary>${esc(n.name)}</summary>${kit(n)}${sub}</details>` : esc(n.name) + kit(n)}</li>`; }).join('')}</ul>` : '';
  };
  // tüüpüksused enne puud, sest puu on pikk
  body.innerHTML = `<button id="oEdit" class="wide" ${mode === 'play' || session ? 'disabled' : ''}>${esc(t(currentUser()?.admin ? 'oeTitle' : 'switchRole'))}</button>
    ${role?.kind === 'admin' && !session ? `<button id="oTac" class="wide" ${mode === 'play' ? 'disabled' : ''}>${esc(t('tacTitle'))}</button>${tacticPick ? `<p class="small">${esc(t('tacClick').replace('{t}', tacticPick.tactic.name))}</p>` : ''}` : ''}
    ${session ? '' : forcesHtml(esc, { sides: forceSides(), plan: mode === 'plan', placing: tool === 'force' && !tacticPick, admin: role?.kind === 'admin', saved: templates })}${(['b', 'r'] as Side[]).filter((s) => !side || s === side).map((s) => `<h4 class="s-${s}">${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</h4><div class="orgt">${tree(null, s)}</div>`).join('')}`;
  $('oEdit').onclick = () => (currentUser()?.admin ? void openOrgEditor(esc, (n) => { setOrg(n); renderAll(); }, toast, side ?? 'b') : showLobby());
  const tac = document.getElementById('oTac');
  if (tac) tac.onclick = openTactics;
  if (!session) bindForces(body);
}

// --- Tüüpüksused ja struktuurimallid (forces.ts) ---

/** Enda salvestatud struktuurimallid serverist (ainult admin). */
let templates: SavedTemplate[] | null = null;
/** Ühises operatsioonis paigutab pool ainult oma üksusi. */
const forceSides = (): Side[] => { const as = store.plan.op?.as ?? 'a'; return as === 'a' ? ['r', 'b'] : [as]; };

function bindForces(body: HTMLElement) {
  const on = (id: string, fn: (v: string) => void) => { const x = document.getElementById(id) as HTMLSelectElement | null; if (x) x.onchange = () => { fn(x.value); renderRight(); }; };
  on('fcKey', (v) => { const f = FORCES.find((x) => x.key === v)!; forcePick.key = f.key; if (forceSides().includes(f.side)) forcePick.side = f.side; });
  on('fcSide', (v) => { forcePick.side = v as Side; });
  on('fcSize', (v) => { forcePick.size = v as 'plt' | 'coy'; });
  on('fcScheme', (v) => { forcePick.scheme = v as SchemeKey | ''; });
  on('fcCoy', (v) => { forcePick.coy = +v; });
  $('fcPlace').onclick = () => {
    if (!canEdit(store.plan, store.plan.activeLayer)) return toast(t('forceLocked'));
    tool = tool === 'force' && !tacticPick ? 'select' : 'force'; tacticPick = null; fly = null; placing = null; draft = [];
    if (tool === 'force' && isNarrow()) togglePanel('right', false);
    renderLeft(); renderFlyout(); renderDraft(); renderRight();
  };
  if (currentRole()?.kind !== 'admin') return;
  // mallide nimekiri loetakse serverist üks kord
  if (!templates) { templates = []; void tplCall('', undefined); }
  $('fcOrg').onclick = () => void tplCall('apply', { key: forcePick.key, side: forcePick.side }, t('forceOrgDone'));
  $('fcSave').onclick = () => void tplCall('save', { name: $<HTMLInputElement>('fcName').value, side: forcePick.side }, t('templateSaved'));
  body.querySelectorAll<HTMLElement>('[data-tpl]').forEach((b) => (b.onclick = () => void tplCall('apply', { id: +b.dataset.tpl!, side: forcePick.side }, t('forceOrgDone'))));
  // tüüpstruktuuri muutmine: salvestamise järel loetakse mallide nimekiri uuesti
  const reload = () => void tplCall('', undefined);
  $('fcTplEdit').onclick = () => { const f = FORCES.find((x) => x.key === forcePick.key)!; void openOrgEditor(esc, reload, toast, 'b', { id: null, key: f.key, name: `${nameOf(f)} (${t('tplCopy')})`.slice(0, 60) }); };
  body.querySelectorAll<HTMLElement>('[data-tpledit]').forEach((b) => (b.onclick = () => void openOrgEditor(esc, reload, toast, 'b', { id: +b.dataset.tpledit!, name: b.dataset.name ?? '' })));
  body.querySelectorAll<HTMLElement>('[data-tpldel]').forEach((b) => (b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); return; }
    void tplCall('delete', { id: +b.dataset.tpldel! });
  }));
}
async function tplCall(act: string, data?: object, done = '') {
  try {
    const r = await api<{ templates?: SavedTemplate[]; nodes?: OrgNode[] }>(`/api/org/templates${act ? '/' + act : ''}`, data);
    if (r.templates) templates = r.templates;
    if (r.nodes) setOrg(r.nodes);
    if (done) toast(done);
  } catch (e) { toast(errText(e)); }
  renderRight(); renderLeft();
}

/** Paneb valitud tüüpüksused klõpsatud kohta. Arvuti taktika läheb kaasa, kui mängu seadeid tohib muuta. */
// --- Taktikalehed (tacticedit.ts): kolonn ja lahingurivi ---
/** Leht, mille kolonn pannakse järgmise klõpsuga kaardile. */
let tacticPick: { tactic: Tactic; side: Side } | null = null;
const openTactics = () => void openTacticEditor({ esc, toast, org: orgNodes(), sides: forceSides(), place: (tactic, side) => {
  if (!canEdit(store.plan, store.plan.activeLayer)) return toast(t('forceLocked'));
  if (!store.plan.area) return toast(t('needArea'));
  tacticPick = { tactic, side }; tool = 'force'; fly = null; placing = null; draft = [];
  if (isNarrow()) togglePanel('right', false);
  toast(t('tacClick').replace('{t}', tactic.name));
  renderLeft(); renderFlyout(); renderDraft(); renderRight();
} });

/** Kolonn kaardile. Sama poole varasem kolonn asendatakse ja leht läheb mänguga koopiana kaasa. */
function placeColumn(ll: LngLat) {
  const { tactic, side } = tacticPick!, p0 = store.plan, b = p0.area?.bbox;
  if (!b || ll[0] < b[0] || ll[0] > b[2] || ll[1] < b[1] || ll[1] > b[3]) return toast(t('tacOutside'));
  const aff = side === 'b' ? 'F' : 'H', r = columnFeatures(p0, tactic, side, ll, p0.activeLayer), goal = p0.features.some((f) => f.kind === 'graphic' && f.gtype === 'objective');
  store.change((p) => {
    p.features = [...p.features.filter((f) => !(f.kind === 'symbol' && f.el && f.aff === aff && canEdit(p, f.layer))), ...r.features];
    p.doctrine = { ...p.doctrine, [side]: 'custom' }; p.tactics = { ...p.tactics, [side]: tactic };
  });
  tacticPick = null; tool = 'select';
  toast([t('forcePlaced').replace('{n}', String(r.features.length)), r.fit < 1 ? t('tacShort') : '', goal ? '' : t('tacNoGoal')].filter(Boolean).join(' '));
  renderLeft(); renderRight();
}

function placeForce(ll: LngLat) {
  if (tacticPick) return placeColumn(ll);
  const p0 = store.plan, list = forceFeatures(p0, forcePick, ll, p0.activeLayer), f = FORCES.find((x) => x.key === forcePick.key)!;
  store.change((p) => { p.features.push(...list); if (tiers().canWeather) p.doctrine = { ...p.doctrine, [forcePick.side]: f.doctrine }; });
  tool = 'select';
  toast(t('forcePlaced').replace('{n}', String(list.filter((x) => x.kind === 'symbol').length)));
  renderLeft(); renderRight();
}

/** Failid, plaanid serveris, ühised operatsioonid ja tulemused. */
function renderFile(body: HTMLElement) {
  const plan = mode === 'plan' && !session, op = session ? undefined : store.plan.op, adm = currentRole()?.kind === 'admin';
  const b = (id: string, label: Key, ok = plan) => `<button id="${id}" ${ok ? '' : 'disabled'}>${esc(t(label))}</button>`;
  body.innerHTML = `<h4>${esc(t('opsT'))}</h4><p class="small">${esc(t('opsHelp'))}</p>
    ${op ? `<p><b>${esc(op.name)}</b> (${esc(t(`own_${op.as}`))})</p>` : ''}
    <div class="col">${b('fOps', 'opsT')}${op ? b('fOpSave', 'opUpdate', plan && canSaveOp(store.plan)) + b('fOpLeave', 'opLeave') : ''}</div>
    <h4>${esc(t('planGroup'))}</h4><div class="col">${b('fNew', 'newPlan')}${b('fSrvSave', 'srvSave')}${b('fSrvList', 'srvList')}${b('fSave', 'save')}${b('fOpen', 'open')}</div>
    <h4>${esc(t('fileGroup'))}</h4><div class="col">${b('fPng', 'exportPng', true)}${b('fPrint', 'print', true)}${b('fRes', 'results', true)}</div>`;
  const on = (id: string, fn: () => void) => { const x = document.getElementById(id); if (x) x.onclick = fn; };
  on('fOps', showOps);
  on('fOpSave', () => void saveOp(false));
  on('fOpLeave', () => { store.change((p) => { delete p.op; for (const l of p.layers) delete l.owner; }); });
  on('fNew', () => { store.reset(emptyPlan()); selected = null; setServerPlan(null); });
  on('fSrvSave', () => void saveToServer(false));
  on('fSrvList', () => void showPlans());
  on('fSave', savePlanFile);
  on('fOpen', () => $('fileInput').click());
  on('fPng', exportPng);
  on('fPrint', () => window.print());
  on('fRes', () => void showResults());
}

function renderProps(body: HTMLElement) {
  const f = store.find(selected);
  if (!f) { body.innerHTML = `<p class="small">${esc(t('nothingSelected'))}</p>`; return; }
  const upd = (fn: (x: any) => void) => store.change((p) => { const x = p.features.find((y) => y.id === f.id); if (x) fn(x); });
  fillProps(body, f, upd);
  // teise plaanikihi märk: oma üksuse asukohta, marsruuti ja tulereegleid tohib muuta, muud mitte
  if (canEdit(store.plan, f.layer)) return;
  const place = canPlace(store.plan, f);
  body.querySelectorAll<HTMLInputElement>('input,select,button').forEach((x) => { if (!place || !['pPos', 'pRoute', 'pClr', 'pRoe', 'pDig'].includes(x.id)) x.disabled = true; });
  body.insertAdjacentHTML('afterbegin', `<p class="warnp">${esc(t(place ? 'opMove' : 'opLocked'))}</p>`);
}

function fillProps(body: HTMLElement, f: SymbolFeature | GraphicFeature, upd: (fn: (x: any) => void) => void) {
  if (f.kind === 'symbol') {
    const game = gameTypeOf(f);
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
      <label>${esc(t('gameUnit'))}</label>
      <select id="pGame">${(['none', ...Object.keys(UNITS)] as (UnitType | 'none')[]).map((k) => `<option value="${k}" ${k === (game ?? 'none') ? 'selected' : ''}>${esc(t(`ut_${k}`))}</option>`).join('')}</select>
      ${game && (f.aff === 'F' || f.aff === 'H') ? `<label>${esc(t('orgUnit'))}</label>
        <select id="pOrg"><option value="">${esc(t('orgNone'))}</option>${orgOptions(f.aff === 'F' ? 'b' : 'r').map(({ node, depth }) =>
          `<option value="${esc(node.id)}" ${node.id === f.org ? 'selected' : ''}>${'\u00a0\u00a0'.repeat(depth)}${esc(node.name)}</option>`).join('')}</select>` : ''}
      ${game ? `<label>${esc(t('routePoints'))}: ${f.route.length}</label><div class="row"><button id="pRoute">${esc(t('route'))}</button><button id="pClr" ${f.route.length ? '' : 'disabled'}>${esc(t('clearRoute'))}</button></div>
        <label>${esc(t('roe_free'))} / ${esc(t('roe_return'))} / ${esc(t('roe_hold'))}</label>
        <select id="pRoe">${(['free', 'return', 'hold'] as Roe[]).map((r) => `<option value="${r}" ${r === f.roe ? 'selected' : ''}>${esc(t(('roe_' + r) as Key))}</option>`).join('')}</select>
        ${UNITS[game].dismounted ? `<label>${esc(t('digPlan'))}</label>
        <select id="pDig">${([1, 2, 3] as DigLevel[]).map((k) => `<option value="${k}" ${k === (f.dig ?? 1) ? 'selected' : ''}>${esc(t(`dig_${k}`))}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" id="pDug" ${f.dugIn ? 'checked' : ''}> ${esc(t('digReady'))}</label>
        <p class="small">${esc(digPlanText(f))}</p>` : ''}
        <h3>${esc(t('drones'))}</h3>
        <div class="row"><div><label>${esc(t('nFpv'))}</label><input type="number" id="pFpv" min="0" max="${MAX_DRONES}" value="${f.drones?.fpv ?? 0}"></div>
        <div><label>${esc(t('nIsr'))}</label><input type="number" id="pIsr" min="0" max="${MAX_DRONES}" value="${f.drones?.isr ?? 0}"></div></div>` : ''}
      <h3>${esc(t('strength'))}: ${f.roster.length} ${esc(t('men'))}</h3>
      <div class="roster">${f.roster.map((r, i) => `<div class="row"><select data-ri="${i}">${(Object.keys(ROLES) as RoleKey[]).map((k) => `<option value="${k}" ${k === r ? 'selected' : ''}>${esc(nameOf(ROLES[k]))} (${ROLES[k].abbr})</option>`).join('')}</select><button data-rdel="${i}" aria-label="Eemalda">✕</button></div>`).join('')}</div>
      <div class="row" style="margin-top:6px"><button id="pAddMan">+ ${esc(t('l_ind'))}</button><button id="pDefRoster">↺</button></div>`;
    $<HTMLSelectElement>('pKey').onchange = (ev) => upd((x: SymbolFeature) => { x.key = (ev.target as HTMLSelectElement).value; delete x.game; if (x.key === 'nato') return; delete x.app6; const ne = entry(x.key); x.echelon = ne.echelon ?? x.echelon; x.roster = [...(ne.roster ?? [])]; });
    $<HTMLSelectElement>('pAff').onchange = (ev) => upd((x: SymbolFeature) => (x.aff = (ev.target as HTMLSelectElement).value as Aff));
    $<HTMLSelectElement>('pEch').onchange = (ev) => upd((x: SymbolFeature) => (x.echelon = (ev.target as HTMLSelectElement).value));
    $<HTMLInputElement>('pHq').onchange = (ev) => upd((x: SymbolFeature) => (x.hq = (ev.target as HTMLInputElement).checked));
    $<HTMLInputElement>('pDes').onchange = (ev) => upd((x: SymbolFeature) => (x.designation = (ev.target as HTMLInputElement).value.slice(0, 30)));
    $<HTMLInputElement>('pHigh').onchange = (ev) => upd((x: SymbolFeature) => (x.higher = (ev.target as HTMLInputElement).value.slice(0, 30)));
    $<HTMLInputElement>('pInfo').onchange = (ev) => upd((x: SymbolFeature) => (x.info = (ev.target as HTMLInputElement).value.slice(0, 60)));
    $<HTMLInputElement>('pPos').onchange = (ev) => {
      const p = fromMgrs((ev.target as HTMLInputElement).value);
      if (!p) return toast('MGRS?');
      const q = tomClamp(f.id, p);
      upd((x: SymbolFeature) => (x.pos = q));
      map.easeTo({ center: q });
    };
    document.getElementById('pOrg')?.addEventListener('change', (ev) => upd((x: SymbolFeature) => {
      const v = (ev.target as HTMLSelectElement).value;
      if (v) x.org = v; else delete x.org;
    }));
    $<HTMLSelectElement>('pGame').onchange = (ev) => upd((x: SymbolFeature) => (x.game = (ev.target as HTMLSelectElement).value as UnitType | 'none'));
    if (game) {
      $('pRoute').onclick = () => { tool = 'route'; renderLeft(); renderFlyout(); };
      $('pClr').onclick = () => upd((x: SymbolFeature) => (x.route = []));
      $<HTMLSelectElement>('pRoe').onchange = (ev) => upd((x: SymbolFeature) => (x.roe = (ev.target as HTMLSelectElement).value as Roe));
      document.getElementById('pDig')?.addEventListener('change', (ev) => upd((x: SymbolFeature) => { x.dig = +(ev.target as HTMLSelectElement).value as DigLevel; }));
      document.getElementById('pDug')?.addEventListener('change', (ev) => upd((x: SymbolFeature) => { if ((ev.target as HTMLInputElement).checked) x.dugIn = true; else delete x.dugIn; }));
      for (const id of ['pFpv', 'pIsr']) $(id).onchange = () => upd((x: SymbolFeature) => {
        const d = parseDrones({ fpv: $<HTMLInputElement>('pFpv').value, isr: $<HTMLInputElement>('pIsr').value });
        if (d) x.drones = d; else delete x.drones;
      });
    }
    body.querySelectorAll<HTMLSelectElement>('[data-ri]').forEach((s) => (s.onchange = () => upd((x: SymbolFeature) => (x.roster[+s.dataset.ri!] = s.value as RoleKey))));
    body.querySelectorAll<HTMLElement>('[data-rdel]').forEach((b) => (b.onclick = () => upd((x: SymbolFeature) => x.roster.splice(+b.dataset.rdel!, 1))));
    $('pAddMan').onclick = () => upd((x: SymbolFeature) => x.roster.push('rifle'));
    $('pDefRoster').onclick = () => upd((x: SymbolFeature) => (x.roster = [...(entry(x.key).roster ?? [])]));
    return;
  }
  // liiki saab vahetada nende vahel, mida joonistatakse samamoodi
  const sameShape = [...GRAPHIC_TYPES, ...WORK_GRAPHICS, ...TASKS.map((x) => x.key as GraphicType)]
    .filter((g) => isArea(g) === isArea(f.gtype) && maxPoints(g) === maxPoints(f.gtype) && (g === 'text') === (f.gtype === 'text'));
  body.innerHTML = `
    <label>${esc(t('type'))}</label>
    <select id="gType">${sameShape.map((g) => `<option value="${g}" ${g === f.gtype ? 'selected' : ''}>${esc(graphicName(g))}</option>`).join('')}</select>
    <label>${esc(t('label'))}</label><input id="gLabel" value="${esc(f.label)}">
    <label>${esc(t('color'))}</label>
    <select id="gColor">${(['b', 'r', 'k'] as const).map((c) => `<option value="${c}" ${c === f.color ? 'selected' : ''}>${esc(t(('c_' + c) as Key))}</option>`).join('')}</select>
    ${isWork(f.gtype) ? `<p class="small">${esc(t('worksColor'))}</p>` : ''}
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
  const may = (l: { id: string }) => canEdit(p, l.id), adm = currentRole()?.kind === 'admin';
  body.innerHTML = `<div class="list">${p.layers.map((l) => `
    <div class="item ${l.id === p.activeLayer ? 'on' : ''}">
      <input type="checkbox" data-lv="${esc(l.id)}" ${l.visible ? 'checked' : ''} aria-label="Nähtav">
      <input type="text" data-ln="${esc(l.id)}" value="${esc(l.name)}" ${may(l) ? '' : 'disabled'}>
      ${p.op ? `<small>${esc(t(`own_${ownerOf(l)}`))}</small>` : ''}
      <button data-la="${esc(l.id)}" title="${esc(t('active'))}" ${may(l) ? '' : 'disabled'}>${l.id === p.activeLayer ? '●' : '○'}</button>
      <button data-ld="${esc(l.id)}" ${p.layers.filter(may).length < 2 || !may(l) ? 'disabled' : ''} aria-label="Kustuta">✕</button>
    </div>${adm && ownerOf(l) === 'a' ? `<label class="f">${esc(t('laySee'))}<select data-lsh="${esc(l.id)}">${([['', 'laySeeOwn'], ['1', 'laySeeAll'], ['b', 'laySeeB'], ['r', 'laySeeR']] as const).map(([v, k]) => `<option value="${v}" ${v === (l.shared === true ? '1' : l.shared ?? '') ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}</select></label>` : ''}`).join('')}</div>
    <button id="addLayer">+ ${esc(t('addLayer'))}</button>`;
  const q = (s: string) => body.querySelectorAll<HTMLInputElement>(s);
  q('[data-lv]').forEach((c) => (c.onchange = () => store.change((pl) => { const l = pl.layers.find((x) => x.id === c.dataset.lv); if (l) l.visible = c.checked; })));
  q('[data-ln]').forEach((c) => (c.onchange = () => store.change((pl) => { const l = pl.layers.find((x) => x.id === c.dataset.ln); if (l) l.name = c.value.slice(0, 60); })));
  q('[data-lsh]').forEach((c) => (c.onchange = () => store.change((pl) => { const l = pl.layers.find((x) => x.id === c.dataset.lsh), v = c.value; if (l) l.shared = v === '1' ? true : v === 'b' || v === 'r' ? v : undefined; })));
  q('[data-la]').forEach((c) => (c.onclick = () => store.change((pl) => (pl.activeLayer = c.dataset.la!))));
  q('[data-ld]').forEach((c) => (c.onclick = () => store.change((pl) => {
    pl.layers = pl.layers.filter((l) => l.id !== c.dataset.ld);
    pl.features = pl.features.filter((f) => f.layer !== c.dataset.ld);
    if (pl.activeLayer === c.dataset.ld) pl.activeLayer = (pl.layers.find((l) => canEdit(pl, l.id)) ?? pl.layers[0]).id;
  })));
  $('addLayer').onclick = () => store.change((pl) => { const l = { id: uid(), name: `${t('layerName')} ${pl.layers.length + 1}`, visible: true, ...(pl.op ? { owner: pl.op.as } : {}) }; pl.layers.push(l); pl.activeLayer = l.id; });
}

function renderConfig(body: HTMLElement) {
  const s = settings;
  body.innerHTML = `
    <label>${esc(t('basemap'))}${info('basemap')}</label>
    <select id="cBase">${BASEMAPS.map((b) => `<option value="${b.id}" ${b.id === s.basemap ? 'selected' : ''}>${esc(nameOf(b))}</option>`).join('')}</select>
    <label>${esc(t('overlays'))}${info('overlays')}</label>
    ${OVERLAYS.slice().reverse().map((o) => `<label><input type="checkbox" data-ov="${o.id}" ${s.overlays.includes(o.id) ? 'checked' : ''}> ${esc(nameOf(o))}</label>
      ${s.overlays.includes(o.id) ? `<input type="range" data-op="${o.id}" min="0.1" max="1" step="0.05" value="${s.opacity[o.id] ?? o.opacity ?? 1}" style="width:100%" aria-label="${esc(t('opacity'))}" title="${esc(t('opacity'))}">` : ''}`).join('')}
    <label><input type="checkbox" id="cMgrs" ${s.mgrs ? 'checked' : ''}> ${esc(t('mgrsGrid'))}</label>${info('mgrs')}
    <label><input type="checkbox" id="cTer" ${s.showTerrain ? 'checked' : ''}> ${esc(t('showTerrain'))}${info('showTerrain')}</label>
    <label><input type="checkbox" id="c3d" ${s.relief ? 'checked' : ''}> ${esc(t('relief'))}${info('relief')}</label>
    ${s.relief ? `<label>${esc(t('exag'))}: <b id="cExV">${s.exag}×</b>${info('exag')}</label><input type="range" id="cEx" min="1" max="6" step="0.5" value="${s.exag}" style="width:100%" aria-label="${esc(t('exag'))}">` : ''}
    ${s.relief ? `<label><input type="checkbox" id="cBld" ${s.buildings3d ? 'checked' : ''}> ${esc(t('buildings3d'))}${info('buildings3d')}</label>` : ''}
    <label><input type="checkbox" id="cAss" ${s.assist ? 'checked' : ''}> ${esc(t('assistOn'))}${info('assist')}</label>
    <h3>${esc(t('showLayers'))}</h3>
    ${SHOW_KEYS.map((k) => `<label class="chk"><input type="checkbox" data-sh="${k}" ${s.show[k] ? 'checked' : ''}> ${esc(t(`show_${k}`))}</label>`).join('')}
    <p class="small">${esc(t('showHelp'))}</p>
    <h3>${esc(t('symbolSize'))}: <b id="cSizeV">${s.symbolSize}</b> px${info('symbolSize')}</h3>
    <input type="range" id="cSize" min="${SIZE_MIN}" max="${SIZE_MAX}" step="1" value="${s.symbolSize}" style="width:100%" aria-label="${esc(t('symbolSize'))}">
    <label>${esc(t('relSize'))}</label>
    ${REL_KEYS.map((k) => `<div class="row rel"><span>${esc(t(`rel_${k}`))}</span><input type="range" data-rel="${k}" min="0.4" max="2.5" step="0.05" value="${s.rel[k]}" aria-label="${esc(t(`rel_${k}`))}"><b data-relv="${k}">${Math.round(s.rel[k] * 100)}%</b></div>`).join('')}
    <button id="cSizeReset">${esc(t('resetSizes'))}</button>
    <h3>${esc(t('levels'))}</h3>
    <p class="small">${esc(t('levelsHelp'))}</p>
    <p class="small">${esc(t('zoomNow'))}: <b id="zoomNow">${map.getZoom().toFixed(1)}</b></p>
    <table class="levels"><tbody>${s.levels.map((l, i) => `<tr>
      <td><input type="checkbox" data-le="${i}" ${l.enabled ? 'checked' : ''} aria-label="Sees"></td>
      <td>${esc(t(l.label))}</td>
      <td><input type="number" data-ls="${i}" value="${l.size}" min="1" max="20" title="${esc(t('men'))}" aria-label="${esc(t('men'))}"></td>
      <td><input type="number" data-lz="${i}" value="${l.minZoom}" min="10" max="22" step="0.1" title="${esc(t('fromZoom'))}" aria-label="${esc(t('fromZoom'))}"></td>
    </tr>`).join('')}</tbody></table>
    <p class="small">☐ · ${esc(t('label'))} · ${esc(t('men'))} · ${esc(t('fromZoom'))}${info('levels')}</p>`;
  const changed = () => { saveSettings(s); applyBasemap(map, s); renderPlanMap(); renderGame(); renderTerrainOverlay(); layerPicker.render(); };
  $<HTMLSelectElement>('cBase').onchange = (e) => { s.basemap = (e.target as HTMLSelectElement).value; changed(); };
  body.querySelectorAll<HTMLInputElement>('[data-ov]').forEach((c) => (c.onchange = () => {
    s.overlays = s.overlays.filter((x) => x !== c.dataset.ov);
    if (c.checked) s.overlays.push(c.dataset.ov!);
    changed();
    renderRight();
  }));
  body.querySelectorAll<HTMLInputElement>('[data-op]').forEach((c) => (c.oninput = () => { s.opacity[c.dataset.op!] = +c.value; saveSettings(s); applyBasemap(map, s); }));
  $<HTMLInputElement>('c3d').onchange = () => $('mb3d').click();
  $<HTMLInputElement>('cMgrs').onchange = (e) => { s.mgrs = (e.target as HTMLInputElement).checked; saveSettings(s); refreshGrid(); layerPicker.render(); };
  const ex = document.getElementById('cEx') as HTMLInputElement | null;
  if (ex) ex.oninput = () => { s.exag = +ex.value; $('cExV').textContent = `${s.exag}×`; saveSettings(s); applyRelief(map, s, false); };
  const bld = document.getElementById('cBld') as HTMLInputElement | null;
  if (bld) bld.onchange = () => { s.buildings3d = bld.checked; saveSettings(s); applyRelief(map, s, false); };
  $<HTMLInputElement>('cAss').onchange = (e) => { s.assist = (e.target as HTMLInputElement).checked; saveSettings(s); renderAdvisor(); };
  $<HTMLInputElement>('cTer').onchange = (e) => { s.showTerrain = (e.target as HTMLInputElement).checked; changed(); };
  $<HTMLInputElement>('cSize').oninput = (e) => { s.symbolSize = +(e.target as HTMLInputElement).value; $('cSizeV').textContent = String(s.symbolSize); changed(); };
  body.querySelectorAll<HTMLInputElement>('[data-sh]').forEach((c) => (c.onchange = () => { s.show[c.dataset.sh as ShowKey] = c.checked; changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-rel]').forEach((c) => (c.oninput = () => {
    const k = c.dataset.rel as RelKey;
    s.rel[k] = +c.value;
    body.querySelector(`[data-relv="${k}"]`)!.textContent = `${Math.round(s.rel[k] * 100)}%`;
    changed();
  }));
  $('cSizeReset').onclick = () => { s.symbolSize = DEFAULT_SETTINGS.symbolSize; s.rel = { ...DEFAULT_SETTINGS.rel }; changed(); renderRight(); };
  body.querySelectorAll<HTMLInputElement>('[data-le]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.le!].enabled = c.checked; changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-ls]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.ls!].size = Math.max(1, Math.min(20, Math.round(+c.value || 1))); changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-lz]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.lz!].minZoom = Math.max(10, Math.min(22, +c.value || 16)); changed(); }));
}

function renderGamePanel(body: HTMLElement) {
  if (!session) {
    const p = store.plan;
    const n = gameUnits(p), lock = !tiers().canWeather, dis = lock ? 'disabled' : '';
    body.innerHTML = `
      <button id="gGames" style="width:100%">${esc(t('opsT'))}…</button>
      <h3>${esc(t('area'))}</h3>
      <p class="small">${esc(t('areaHelp'))}</p>
      <button id="gArea" style="width:100%" ${busy || lock ? 'disabled' : ''}>${esc(t('setArea'))}</button>
      ${p.area ? `<button id="gScan" style="width:100%;margin-top:6px" ${busy || lock ? 'disabled' : ''}>${esc(t('rescan'))}</button><p class="small">${esc(t('rescanHelp'))}</p>` : ''}
      <p class="small">${p.area ? `✓ ${esc(t('areaReady'))} · ${n.filter((x) => x.f.aff === 'F').length} / ${n.filter((x) => x.f.aff === 'H').length}` : esc(t('needArea'))}</p>
      <label>${esc(t('duration'))}</label><input type="number" id="gDur" min="1" max="1440" ${dis} value="${p.durationMin}">
      <label>${esc(t('digTime'))}</label><input type="number" id="gDig" min="0.5" max="12" step="0.5" ${dis} value="${p.digMin / 60}">
      <p class="small">${esc(t('digTimeHelp'))}</p>
      <div class="row"><div><label>${esc(t('startTime'))}</label><input type="time" id="gStart" ${dis} value="${hhmm(p.startMin)}"></div>
      <div><label>${esc(t('month'))}</label><select id="gMonth" ${dis}>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === p.month ? 'selected' : ''}>${esc(monthName(i))}</option>`).join('')}</select></div></div>
      <label>${esc(t('aiLevel'))}</label><select id="gLevel" ${dis}>${(['easy', 'normal', 'hard'] as AiLevel[]).map((k) => `<option value="${k}" ${k === p.aiLevel ? 'selected' : ''}>${esc(t(`ai_${k}`))}</option>`).join('')}</select>
      <label>${esc(t('doctrine'))}</label><div class="row">${(['b', 'r'] as Side[]).filter((x) => store.plan.op === undefined || store.plan.op.as === 'a' || store.plan.op.as === x).map((x) => `<div><small>${esc(t(x === 'b' ? 'sideB' : 'sideR'))}</small><select data-doc="${x}" ${dis}>${DOCTRINES.filter((k) => k !== 'custom' || p.tactics?.[x]).map((k) => `<option value="${k}" ${k === (p.doctrine?.[x] ?? 'general') ? 'selected' : ''}>${esc(k === 'custom' ? `${t('doc_custom')}: ${p.tactics![x]!.name}` : t(`doc_${k}`))}</option>`).join('')}</select>${p.doctrine?.[x] === 'custom' && p.tactics?.[x] ? `<select data-sty="${x}" ${dis} aria-label="${esc(t('tacStyle'))}">${(['book', 'free'] as const).map((k) => `<option value="${k}" ${k === p.tactics![x]!.style ? 'selected' : ''}>${esc(t(`style_${k}`))}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>
      <label>${esc(t('defaultMode'))}</label><select id="gMode" ${dis}>${MODES.map((k) => `<option value="${k}" ${k === p.defaultMode ? 'selected' : ''}>${esc(t(`mode_${k}`))}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="gFriendly" ${dis} ${p.friendlyAi ? 'checked' : ''}> ${esc(t('friendlyAi'))}</label>
      ${currentRole()?.kind === 'admin' ? `<label>${esc(t('visTitle'))}</label>${visionSelect('gVision', p.vision, esc, dis)}` : ''}
      ${currentRole()?.kind === 'admin' && !lock ? tomSettingsHtml(p) : ''}
      <label>${esc(t('mySide'))}</label>
      ${currentRole()?.kind === 'admin'
        ? `<select id="gSide"><option value="b">${esc(t('sideB'))} (${esc(t('aff_F'))})</option><option value="r">${esc(t('sideR'))} (${esc(t('aff_H'))})</option></select>`
        : `<p class="role-now">${esc(roleLabel())}</p>`}
      <h3>${esc(t('game'))}</h3>
      <label>${esc(t('keep'))}</label><select id="gKeep">${[2, 24, 168, 720, 2160].map((h) => `<option value="${h}" ${h === keepH ? 'selected' : ''}>${esc(t(`keep_${h}` as Key))}</option>`).join('')}</select>
      <p class="small">${esc(t('keepHelp'))}</p>
      <button id="gAI" class="on" style="width:100%;margin-bottom:6px">${esc(t(p.tom.on ? 'tomVsAI' : 'vsAI'))}</button>
      <button id="gHost" style="width:100%">${esc(t(p.tom.on ? 'tomHost' : 'host'))}</button>
      <h3>${esc(t('join'))}</h3>
      <div class="row"><input id="gCode" placeholder="${esc(t('joinCode'))}" maxlength="6" value="${esc(sessionStorage.getItem('tkm-code') ?? '')}" style="text-transform:uppercase"><button id="gJoin" style="flex:none">${esc(t('join'))}</button></div>`;
    $('gArea').onclick = setArea;
    document.getElementById('gScan')?.addEventListener('click', () => void readArea(store.plan.area!.bbox));
    $<HTMLInputElement>('gDig').onchange = (e) => store.change((pl) => (pl.digMin = parseDigMin(60 * +(e.target as HTMLInputElement).value || undefined)));
    $<HTMLInputElement>('gDur').onchange = (e) => store.change((pl) => (pl.durationMin = Math.max(1, Math.min(1440, +(e.target as HTMLInputElement).value || 30))));
    $<HTMLInputElement>('gStart').onchange = (e) => {
      const [h, m] = (e.target as HTMLInputElement).value.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) store.change((pl) => (pl.startMin = h * 60 + m));
    };
    $<HTMLSelectElement>('gMonth').onchange = (e) => store.change((pl) => (pl.month = +(e.target as HTMLSelectElement).value));
    $<HTMLSelectElement>('gLevel').onchange = (e) => store.change((pl) => (pl.aiLevel = (e.target as HTMLSelectElement).value as AiLevel));
    body.querySelectorAll<HTMLSelectElement>('[data-doc]').forEach((x) => (x.onchange = () => store.change((pl) => (pl.doctrine = { ...pl.doctrine, [x.dataset.doc!]: x.value as Doctrine }))));
    body.querySelectorAll<HTMLSelectElement>('[data-sty]').forEach((x) => (x.onchange = () => store.change((pl) => { const s = x.dataset.sty as Side; pl.tactics = { ...pl.tactics, [s]: { ...pl.tactics![s]!, style: x.value as Tactic['style'] } }; })));
    $<HTMLSelectElement>('gMode').onchange = (e) => store.change((pl) => (pl.defaultMode = (e.target as HTMLSelectElement).value as Mode));
    $<HTMLInputElement>('gFriendly').onchange = (e) => store.change((pl) => (pl.friendlyAi = (e.target as HTMLInputElement).checked));
    $('gGames').onclick = () => void showOps();
    document.getElementById('tomOn')?.addEventListener('change', (e) => store.change((pl) => (pl.tom.on = (e.target as HTMLInputElement).checked)));
    body.querySelectorAll<HTMLInputElement>('[data-tom]').forEach((x) => (x.onchange = () => store.change((pl) => {
      pl.tom = { ...pl.tom, [x.dataset.tom!]: Math.max(+x.min, Math.min(+x.max, Math.round(+x.value || +x.min))) };
    })));
    document.getElementById('gVision')?.addEventListener('change', (e) => store.change((pl) => (pl.vision = (e.target as HTMLSelectElement).value as Vision)));
    body.querySelectorAll<HTMLSelectElement>('[data-tomsel]').forEach((x) => (x.onchange = () => store.change((pl) => { pl.tom = { ...pl.tom, [x.dataset.tomsel!]: x.value }; })));
    document.getElementById('tomSample')?.addEventListener('click', (e) => void loadSample(e.target as HTMLElement));
    $<HTMLSelectElement>('gKeep').onchange = (e) => { keepH = +(e.target as HTMLSelectElement).value; };
    const side = (): Side => (document.getElementById('gSide') as HTMLSelectElement | null)?.value as Side ?? sideOfRole(currentRole());
    $('gAI').onclick = () => startGame('ai', side());
    $('gHost').onclick = () => startGame('host', side());
    $('gJoin').onclick = () => joinGame($<HTMLInputElement>('gCode').value.trim().toUpperCase());
    return;
  }
  const v = state?.view;
  const net = session instanceof NetSession ? session : null;
  morph(body, `
    ${net ? `<h3>${esc(t('joinCode'))}</h3><div class="code">${esc(net.code)}</div><p class="small">${esc(peers.ai ? t('aiPlays') : (session.role.kind === 'admin' ? peers.b + peers.r > 0 : peerConnected()) ? t('peerJoined') : t('waiting'))}</p>
      <p class="small">${esc(t('players'))}: <span style="color:var(--blue)">${esc(t('sideB'))} ${peers.b}</span> · <span style="color:var(--red)">${esc(t('sideR'))} ${peers.r}</span>${peers.a ? ` · ${esc(t('roleAdmin'))} ${peers.a}` : ''}</p>` : ''}
    ${session instanceof ReplaySession ? '' : `<p class="small">${esc(roleLabel(session.role))}</p>`}
    <div class="score"><div class="b">${esc(t('sideB'))} ${v?.score.b ?? 0}</div><div class="r">${esc(t('sideR'))} ${v?.score.r ?? 0}</div></div>
    ${canEnd() ? `<button id="gEnd" style="width:100%;margin-top:6px">${esc(t(endSure ? 'deleteSure' : 'endNow'))}</button>` : ''}
    <button id="gQuit" style="width:100%;margin-top:6px">${esc(t(session instanceof ReplaySession ? 'aarClose' : 'quit'))}</button>
    ${v ? `<h3>${esc(t('weather'))}</h3><p class="small">${esc(weatherText(v.weather))}</p>` : ''}`);
  const end = document.getElementById('gEnd');
  if (end) end.onclick = () => { if (!endSure) { endSure = true; end.textContent = t('deleteSure'); setTimeout(() => { endSure = false; renderRight(); }, 4000); return; } endSure = false; session?.control({ end: true }); };
  $('gQuit').onclick = quitGame;
}

const monthName = (i: number) => new Date(2024, i, 1).toLocaleString(lang() === 'en' ? 'en-GB' : 'et-EE', { month: 'long' });
const clockAt = (sec: number) => hhmm(clockMin(session!.scenario, sec));

/** Üks ettekanne nimekirjas. Kui sellel on asukoht, viib klõps kaardi sinna. */
const reportRow = (e: GameEvent) => {
  const text = `<time>${clockAt(e.t)}</time> ${esc(reportText(e))}`;
  const side = state?.view.all && e.to ? ` side-${e.to}` : '';
  return e.at ? `<button class="rep ${reportLevel(e)}${side}" data-ev="${e.n}">${text}</button>` : `<p class="rep ${reportLevel(e)}${side}">${text}</p>`;
};
function gotoReport(n: number) {
  const e = reports.find((x) => x.n === n);
  if (e?.at && session) map.easeTo({ center: toLngLat(session.scenario.bbox, e.at[0], e.at[1]), zoom: Math.max(map.getZoom(), 14) });
}

/** Viimased ettekanded kaardi nurgas nagu raadiosõnumid. */
let radioShown = '';
function renderRadio() {
  renderAdvisor();
  let el = document.getElementById('radio');
  if (mode !== 'play' || !session || !state) { el?.remove(); radioShown = ''; return; }
  const last = reports.filter((e) => state!.view.t - e.t < 90).slice(-(isNarrow() ? 2 : 4));
  const key = last.map((e) => e.n).join() + lang();
  if (el && key === radioShown) return;
  if (!el) {
    el = document.createElement('div');
    el.id = 'radio';
    el.onclick = (ev) => { const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-ev]'); if (b) gotoReport(+b.dataset.ev!); };
    $('map').appendChild(el);
  }
  radioShown = key;
  el.innerHTML = last.map(reportRow).join('');
}

/** Abilise vihjed mängu ajal (adviser.ts); järelarutelus ja admini vaates neid ei ole. */
function renderAdvisor() {
  const live = mode === 'play' && !!session && !(session instanceof ReplaySession);
  renderAdvice({ on: live && settings.assist, list: live ? state?.advice ?? [] : [], t: state?.view.t ?? 0, code: session?.scenario.id ?? '', esc,
    pick: (id) => { const u = state?.view.units.find((k) => k.id === id); if (!u) return; selectUnits([id], false); const at = toLngLat(session!.scenario.bbox, u.x, u.y); map.easeTo({ center: at }); },
    off: () => { settings.assist = false; saveSettings(settings); renderAdvisor(); toast(t('assistOffDone')); } });
}

/** Aeg tundides ja minutites, näiteks "2 h 30 min". */
const hoursText = (min: number) => { const m = Math.max(1, Math.round(min)), h = Math.floor(m / 60); return [h ? `${h} h` : '', m % 60 || !h ? `${m % 60} min` : ''].filter(Boolean).join(' '); };

/** Kui suur osa kaevamise ajast on tehtud (protsentides). */
const digDone = (u: UnitView) => { const m = session!.scenario.digMin, to = u.digTo ?? 1; return 100 * (1 - digLeft((u.dug ?? 0) / 100, to, m) / digLeft(0, to, m)); };

/** Kaevumise seis: praegune tase ja millal soovitud tase valmis saab. */
function digText(u: UnitView): string {
  const dug = (u.dug ?? 0) / 100, to = u.digTo ?? 1, lvl = Math.floor(dug);
  const now = `${t('dugLevel')}: ${t(lvl ? (`dig_${lvl}` as Key) : 'dug_0').toLowerCase()}`;
  return dug >= to ? now : `${now}. ${t('digLeftT').replace('{lvl}', t(`dig_${to}`)).replace('{h}', hoursText(digLeft(dug, to, session!.scenario.digMin)))}`;
}
function droneText(u: UnitView): string {
  const d = state!.view.drones.find((x) => x.from === u.id && x.kind === 'isr');
  const isr = d ? t('isrAir').replace('{n}', String(d.left)).replace('{d}', String(d.drops)) : u.isrIn ? t('isrCharge').replace('{n}', String(Math.ceil(u.isrIn / 60))) : '';
  return `FPV: ${u.drones!.fpv} · ${t('dr_isr')}: ${u.drones!.isr}${isr ? ` (${isr})` : ''}`;
}

/** Plaanis: millal kaevumine valmis saab, arvestamata teekonda. */
function digPlanText(f: SymbolFeature): string {
  if (f.dugIn) return '';
  const p = store.plan, min = digMinutes(p.digMin)[(f.dig ?? 1) - 1], at = (p.startMin + Math.round(min)) % 1440;
  const clock = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
  return t('digAfter').replace('{h}', hoursText(min)).replace('{t}', clock) + (min > p.durationMin ? ` ${t('digLate')}` : '');
}

function renderUnitInfo(body: HTMLElement) {
  const v = state?.view;
  const u = v?.units.find((x) => x.id === gameSel);
  if (!u || !v || !session) { body.innerHTML = `<p class="small">${esc(t('orderHelp'))}</p>`; return; }
  const own = u.side === v.side || !!v.all;
  const spec = UNITS[u.type];
  const meter = (label: string, val: number, cls: string) => `<div class="meter"><span>${esc(label)}</span><b>${Math.round(val)}%</b><i class="${cls}" style="width:${Math.max(0, Math.min(100, val))}%"></i></div>`;
  morph(body, `
    <div style="text-align:center">${symbolSvg(lookSidc(u), 40)}</div>
    <h3>${esc(u.name || t(`ut_${u.type}`))}</h3>
    ${gameSet.size > 1 ? `<p class="small">${esc(t('selectedN').replace('{n}', String(gameSet.size)))}</p>` : ''}
    ${meter(t('hp'), u.hp, 'hp')}
    ${own ? `<p>${men(u)}/${u.strength} ${esc(t('men'))}</p>
      ${meter(t('ammo'), u.ammo ?? 0, 'am')}${meter(t('supp'), u.supp ?? 0, 'su')}${spec.dismounted ? meter(t('dug'), digDone(u), 'du') : ''}
      <p class="small">${esc(t('task'))}: ${esc(unitStatus(u))}</p>
      ${spec.dismounted ? `<p class="small">${esc(digText(u))}</p>` : spec.armored && u.type !== 'boat' && (u.dug ?? 0) < 100 ? `<p class="small">${esc(t('hullHelp'))}</p>` : ''}
      ${spec.seats ? `<p class="small">${esc(seatsText(u))}</p>` : ''}${u.drones ? `<p class="small">${esc(droneText(u))}</p>` : ''}
      <p class="small">${esc(t(`roe_${u.roe!}`))} · ${esc(t(`pace_${u.pace!}`))} · ${esc(t(`mode_${u.mode!}`))} · ${esc(t('smoke'))}: ${u.smoke}</p>` : ''}
    <p class="small">${esc(t('range'))}: ${spec.minRange ? `${spec.minRange}–` : ''}${spec.range} m${own ? ` · ${esc(t('vision'))}: ${Math.round(seeRange(spec.vision, lightAt(session.scenario, v.t), v.weather) / 10) * 10} m` : ''}</p>`);
}

// ---------------------------------------------------------------- kaardi joonistamine (planeerimine)
interface MapUnit {
  id: string; key: string; app6?: string; aff: Aff; echelon: string; hq: boolean; pos: LngLat; designation: string; higher?: string; info?: string;
  roster: RoleKey[]; slots?: number[]; alive?: number; org?: string;
  /** Tekst märgi all (tugevus, seisund või kui kaua aega tagasi nähti). */
  note?: string;
  /** Läbipaistvus: viimati nähtud vastane on poolläbipaistev. */
  opacity?: number;
  /** Seda üksust näidatakse alati, kihtide valik ei peida seda (vastane mängus). */
  always?: boolean;
}
/** Koondatud rühma või kompanii märk kaardil: id on "grp:<struktuurisõlm>". */
let mergedMembers = new Map<string, string[]>();
/** Sellest suumist lähemal on iga jagu eraldi märk ja eraldi juhitav ka siis, kui jaod on muidu rühmaks koondatud. */
const SQUAD_ZOOM = 15;
/** Jooned struktuuris seotud lahingpaaride vahel, kui üksikvõitlejad on kaardil näha. */
let pairLinks: Feature[] = [];

function symbolFeatures(list: MapUnit[], sel: Set<string>): Feature[] {
  const z = map.getZoom();
  const out: Feature[] = [];
  mergedMembers = new Map(); pairLinks = [];
  const add = (u: MapUnit, d: { pos: LngLat; sidc: string; designation: string; whole: boolean; slots?: number[] }, size: number, selected: boolean) => {
    const img = symbolImage(d.sidc, size, d.whole ? { designation: d.designation, higher: u.higher, info: u.info } : { designation: d.designation });
    ensureImage(map, img);
    out.push({
      type: 'Feature', geometry: { type: 'Point', coordinates: d.pos },
      properties: {
        fid: u.id, ...(d.slots ? { slots: d.slots.join() } : {}), icon: img.id, off: img.offset, sel: selected ? 1 : 0, r: size * 0.9, z: selected ? 1 : 0, op: u.opacity ?? 1,
        ...(u.note && d.whole ? { hp: u.note, hpo: [0, (size * 0.65) / 11 + 0.2] } : {}),
      },
    });
  };
  const draw = (u: MapUnit) => {
const parts = splitUnit(u, z, settings, u.alive, orgNodes());
    const on = (d: { slots?: number[] }) => sel.has(u.id) && (!part || part.id !== u.id || !d.slots || d.slots.every((k) => part!.slots.includes(k)));
    for (const d of parts) add(u, d, sizeFor(settings, d.whole ? tierOf(u.echelon) : 'part'), on(d));
    if (parts[0].slots?.length !== 1) return;
    const crew = crewOf(orgNodes(), u.org), at = new Map(parts.map((d) => [d.slots![0], d.pos]));
    for (const [k, pos] of at) {
      const m = crew[k]?.pair ? crew.findIndex((n) => n.id === crew[k].pair) : -1, to = m > k ? at.get(m) : undefined;
      if (to) pairLinks.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [pos, to] }, properties: { color: '#f2b631' } });
    }
  };
  for (const u of list) if (u.always) draw(u);
  for (const aff of ['F', 'H', 'N', 'U'] as Aff[]) {
    const units = list.filter((u) => !u.always && u.aff === aff);
    if (!units.length) continue;
    const { single, merged } = mergeUnits(units, z >= SQUAD_ZOOM && (settings.show.plt || settings.show.coy) ? { ...settings.show, sqd: true, plt: true } : settings.show, orgNodes());
    single.forEach(draw);
    for (const g of merged) {
      const id = `grp:${g.node.id}`;
      mergedMembers.set(id, g.members.map((m) => m.id));
      // relvaliik on see, mida koondatud üksuste seas on kõige rohkem
      const count = new Map<string, number>();
      for (const m of g.members) if (!m.app6) count.set(m.key, (count.get(m.key) ?? 0) + 1);
      const key = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'inf';
      const u: MapUnit = { id, key, aff, echelon: g.tier === 'plt' ? 'D' : 'E', hq: false, pos: g.pos, designation: g.node.name, roster: [], note: `×${g.members.length}` };
      add(u, { pos: g.pos, sidc: unitSidc(u), designation: u.designation, whole: true }, sizeFor(settings, g.tier), g.members.some((m) => sel.has(m.id)));
    }
  }
  return out;
}

function renderPlanMap() {
  if (!map.getSource('graphics') || mode !== 'plan') return;
  const p = store.plan;
  if (!app6 && p.features.some((f) => f.kind === 'symbol' && f.app6)) needApp6(() => { renderPlanMap(); renderRight(); });
  // reservis olevat märki kaardil ei ole
  const vis = p.features.filter((f) => layerVisible(f.layer) && !(f.kind === 'symbol' && f.reserve));
  const graphics = vis.filter((f): f is GraphicFeature => f.kind === 'graphic');
  const symbols = vis.filter((f): f is SymbolFeature => f.kind === 'symbol');
  const tr = tiers();
  setData(map, 'graphics', [...graphics.filter((g) => settings.show[showKeyOf(g.gtype)]).flatMap((g) => graphicToGeoJSON(g, g.id === selected)),
    ...(settings.show.tasks ? [...fireMarks(firesOf(p, planSide())), ...missionMarks(symbols.flatMap((x) => (x.task && x.route.length ? [{ kind: x.task, to: x.route.at(-1)! }] : [])))] : [])]);
  setData(map, 'symbols', symbolFeatures(symbols, new Set(selected && planTroops.includes(selected) ? planTroops : selected ? [selected] : [])));
  setData(map, 'routes', [...pairLinks, ...symbols.filter((s) => s.route.length).flatMap((s): Feature[] => [
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [s.pos, ...s.route] }, properties: { color: affColor(s.aff) } },
    ...s.route.map((r) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: r }, properties: { color: affColor(s.aff) } })),
  ])]);
  setData(map, 'area', p.area ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: bboxRing(p.area.bbox) }, properties: {} }] : []);
  const sel = store.find(selected);
  // TOM: kui kaugele valitud üksust algkohast nihutada tohib
  const from = tomFrom(sel?.id), lim = session?.tom?.set.moveM;
  setData(map, 'rings', from && lim && inTom() && canPlace(p, sel!) ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(from, lim, 64) }, properties: { color: '#f2b631' } }] : []);
  setData(map, 'handles', sel?.kind === 'graphic'
    ? sel.coords.map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: sel.id, vi: i } }))
    : sel?.kind === 'symbol' ? sel.route.map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: sel.id, ri: i } })) : []);
  renderDraft();
  renderLook();
}

/** Tuletoetuse sihtkohad kaardil. */
const fireMarks = (list: { to: LngLat; name: string }[]): Feature[] => list.flatMap((f) => [
  { type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: circle(f.to, 70, 32) }, properties: { role: 'line', color: '#d96b00', width: 3, dash: 1, sel: 0 } },
  { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: f.to }, properties: { role: 'label', color: '#d96b00', text: `✕ ${f.name}`, size: 13, sel: 0 } },
]);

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
    if (!f || !canPlace(store.plan, f)) return;
    if (f?.kind === 'graphic' && h.properties!.vi !== undefined) target = { kind: 'vertex', fid, idx: +h.properties!.vi, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.coords[+h.properties!.vi] };
    if (f?.kind === 'symbol' && h.properties!.ri !== undefined) target = { kind: 'route', fid, idx: +h.properties!.ri, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.route[+h.properties!.ri] };
  } else if (tool === 'select') {
    const fid = hit(e, ['sym']);
    const f = store.find(fid);
    if (f?.kind === 'symbol' && canPlace(store.plan, f)) target = { kind: 'sym', fid: f.id, idx: 0, moved: false, start: [e.lngLat.lng, e.lngLat.lat], orig: f.pos };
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
      if (d.kind === 'sym' && f.kind === 'symbol') f.pos = tomClamp(f.id, np);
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
  showProps(); renderLeft(); renderPlanMap();
});

map.on('click', (e) => {
  if (suppressClick) { suppressClick = false; return; }
  const ll: LngLat = [e.lngLat.lng, e.lngLat.lat];
  if (lookPicking) return lookFrom(ll);
  if (mode === 'play') return playClick(e, ll);
  if (sitPut) return putSpare(ll);
  if (placing) {
    // tuleülesande sihtkoht
    const tr = tiers(), id = placing;
    placing = null;
    store.change((p) => {
      const b = briefOf(p, tr.edit), old = b.fires.find((x) => x.id === id);
      if (old) old.to = ll;
      else b.fires.push(newFire(p, tr.edit, sideUnits(p, planSide()).find((u) => u.type && UNITS[u.type as UnitType].indirect)?.id ?? '', ll));
    });
    if (isNarrow()) togglePanel('left', true);
    return;
  }
  if (missionAim && plannedSel().length) { const m = missionAim; missionAim = null; return planMission(m, ll, e.originalEvent.shiftKey); }
  if (tool === 'select') { selected = hit(e); planTroops = []; if (selected) showProps(); renderPlanMap(); renderLeft(); return; }
  if (tool === 'delete') {
    const fid = hit(e);
    const f = store.find(fid);
    if (f && !canEdit(store.plan, f.layer)) return toast(t('opLocked'));
    if (fid) store.change((p) => (p.features = p.features.filter((x) => x.id !== fid)));
    return;
  }
  if (tool === 'force') return placeForce(ll);
  if (tool === 'symbol' && gal.tab === 'nato') {
    if (!gal.app6) return toast(t('pickSymbol'));
    const f: SymbolFeature = {
      id: uid(), kind: 'symbol', layer: store.plan.activeLayer, key: 'nato', app6: gal.app6, aff: gal.aff, echelon: gal.echelon, hq: false,
      pos: ll, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free',
    };
    const gt = gameTypeOf(f);
    if (gt) f.roster = [...(entry(GAME_KEY[gt]).roster ?? [])];
    selected = f.id;
    showProps();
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
    showProps();
    store.change((p) => p.features.push(f));
    return;
  }
  if (tool === 'route') {
    const s = store.find(selected);
    if (s?.kind !== 'symbol' || !canPlace(store.plan, s)) return;
    store.change((p) => { const x = p.features.find((y) => y.id === s.id) as SymbolFeature; x.route.push(ll); });
    return;
  }
  if (tool.startsWith('g:')) {
    const g = tool.slice(2) as GraphicType;
    draft.push(ll);
    if (draft.length >= maxPoints(g)) finishDraft();
    else renderDraft();
  }
});
map.on('contextmenu', (e) => { const fid = mode === 'play' ? hit(e, ['sym']) : null; if (fid) openUnitMenu(fid, e.point.x, e.point.y); });
map.on('movestart', () => closeUnitMenu());
let longPress = 0;
map.on('touchstart', (e) => {
  clearTimeout(longPress);
  if (mode !== 'play' || e.points.length > 1) return;
  const { x, y } = e.point;
  longPress = window.setTimeout(() => {
    const fid = hit(e as unknown as MapMouseEvent, ['sym']);
    if (fid) { suppressClick = true; setTimeout(() => (suppressClick = false), 700); openUnitMenu(fid, x, y); }
  }, 550);
});
for (const ev of ['touchend', 'touchmove', 'touchcancel'] as const) map.on(ev, () => clearTimeout(longPress));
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
  if (draft.length < minPoints(g)) { draft = []; renderDraft(); return; }
  const f: GraphicFeature = { id: uid(), kind: 'graphic', layer: store.plan.activeLayer, gtype: g, color: g === 'objective' || (g === 'minefield' && !store.plan.op) ? 'k' : planSide(), label: drawLabel && `${drawLabel} ${1 + store.plan.features.filter((x) => x.kind === 'graphic' && x.label.startsWith(`${drawLabel} `)).length}`, coords: draft };
  draft = [];
  selected = f.id;
  showProps();
  store.change((p) => p.features.push(f));
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.key === 'Escape' && lookPicking) { lookPicking = false; return; }
  if (mode === 'play') {
    if (e.code === 'Space' && session?.isHost) { e.preventDefault(); session.control({ paused: !state?.paused }); return; }
    if (e.code === 'Escape' && document.getElementById('unitMenu')) return closeUnitMenu();
    if (e.code === 'Escape' && missionAim) { missionAim = null; return renderLeft(); }
    if (e.code === 'Escape') { if (aim !== 'move') { aim = 'move'; renderLeft(); renderGame(); } else selectUnits([], false); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); return selectUnits(commandedUnits().map((u) => u.id), false); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const o = ORDERS.find((x) => x.key === e.code);
    if (o) { e.preventDefault(); runOrder(o.id); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); }
  else if (e.key === 'Enter') { if (tool === 'route') { tool = 'select'; renderLeft(); renderDraft(); } else finishDraft(); }
  else if (e.key === 'Escape') { draft = []; missionAim = null; const had = tool === 'force'; tool = 'select'; tacticPick = null; fly = null; placing = null; renderLeft(); renderFlyout(); renderDraft(); if (had) renderRight(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    const id = selected, f = store.find(id);
    if (f && !canEdit(store.plan, f.layer)) return toast(t('opLocked'));
    selected = null;
    store.change((p) => (p.features = p.features.filter((f) => f.id !== id)));
  }
});

map.on('zoom', () => {
  const z = $('zoomNow');
  if (z) z.textContent = map.getZoom().toFixed(1);
});
// suum valib ka juhtimise taseme: jao sisse suumides juhitakse jagu, lähemal pooljagu ja kõige lähemal lahingpaar
let zoomTier: TroopLevel | null = null;
map.on('zoomend', () => {
  const z = map.getZoom(), from = (k: string) => settings.levels.find((l) => l.key === k)?.minZoom ?? 99;
  const tier: TroopLevel | null = z >= Math.min(from('pair'), from('ind')) ? 'pair' : z >= from('half') ? 'half' : z >= SQUAD_ZOOM ? 'sqd' : null;
  if (tier !== zoomTier) {
    const back = !tier && (troopLevel === 'half' || troopLevel === 'pair');
    zoomTier = tier;
    if (tier && (mode === 'play' || tier === 'sqd')) troopLevel = tier; else if (back) troopLevel = 'sqd';
    renderLeft();
  }
  renderPlanMap(); renderGame();
});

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
    store.reset(validatePlan(JSON.parse(await file.text())));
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
      store.reset(validatePlan(r.plan.data));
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

// ---------------------------------------------------------------- ühised operatsioonid, ilm, tulemused ja aegunud mängud
/** Dialoogi raam: sulgemisel eemaldatakse. */
function dialog(html: string) {
  const dlg = document.createElement('dialog');
  dlg.className = 'plans';
  dlg.innerHTML = html;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  dlg.querySelector<HTMLElement>('[data-x]')?.addEventListener('click', () => dlg.close());
  return dlg;
}
const dateText = (ms: number) => new Date(ms).toLocaleString(lang() === 'en' ? 'en-GB' : 'et-EE', { dateStyle: 'short', timeStyle: 'short' });
const closeRow = () => `<div class="row"><button data-x class="on">${esc(t('close'))}</button></div>`;

async function loadOp(id: number) {
  const p = await openOp(id);
  store.reset(p);
  selected = null; placing = null; setServerPlan(null);
  if (p.area) map.fitBounds([[p.area.bbox[0], p.area.bbox[1]], [p.area.bbox[2], p.area.bbox[3]]], { padding: 40 });
}

async function showOps() {
  let ops: OpMeta[], open: OpenGame[];
  let snaps: Snap[];
  try { [{ ops, open }, snaps] = await Promise.all([listOps(), api<{ snaps: Snap[] }>('/api/snaps').then((x) => x.snaps)]); } catch (e) { return toast(errText(e)); }
  const adm = currentRole()?.kind === 'admin', p = store.plan;
  const orgText = (o: OpMeta) => esc(t(o.org === 'same' ? 'gmOrgSame' : o.org === 'other' ? 'gmOrgOther' : 'gmOrgNone'));
  const card = (o: OpMeta) => `<div class="card game${o.id === p.op?.id ? ' cur' : ''}"><b>${esc(o.name)}</b> ${o.tom ? '<span class="tag">TOM</span> ' : ''}${adm ? `<span class="tag${o.shared ? '' : ' off'}">${esc(t(o.shared ? 'gmShared' : 'gmDraft'))}</span> ` : ''}<span class="small">${esc(dateText(o.updated))}</span>
    ${open.filter((g) => g.op === o.id).map((g) => `<p class="small openg">${esc(t(g.started ? 'opRuns' : 'opWaits'))}: ${esc(t('sideB'))} ${g.ai === 'b' ? esc(t('resAi')) : g.b}, ${esc(t('sideR'))} ${g.ai === 'r' ? esc(t('resAi')) : g.r} <button data-oj="${esc(g.code)}" ${session ? 'disabled' : ''}>${esc(t('join'))} (${esc(g.code)})</button></p>`).join('')}
    ${o.about ? `<p class="about">${esc(o.about)}</p>` : ''}
    <div class="acts">${o.tom && !adm ? '' : `<button data-po="${o.id}" class="on">${esc(t('openBtn'))}</button>`}<button data-ta="${o.id}" ${session ? 'disabled' : ''}>${esc(t(o.tom ? 'tomVsAI' : 'opVsAI'))}</button><button data-th="${o.id}" ${session ? 'disabled' : ''}>${esc(t(o.tom ? 'tomHost' : 'opWith'))}</button>
      ${adm ? `<button data-gs="${o.id}" data-on="${o.shared ? '' : '1'}">${esc(t(o.shared ? 'gmUnshare' : 'gmShare'))}</button>` : ''}</div>
    ${adm ? `<details><summary class="small">${esc(t('gmEdit'))}</summary><label>${esc(t('gmName'))}</label><input data-gn maxlength="80" value="${esc(o.name)}"><label>${esc(t('gmAbout'))}</label><textarea data-gb rows="3" maxlength="1000">${esc(o.about)}</textarea>
      <div class="acts"><button data-gm="${o.id}">${esc(t('saveBtn'))}</button><button data-pd="${o.id}">${esc(t('del'))}</button></div>
      <p class="small">${orgText(o)}</p><div class="acts">${o.org === 'other' ? `<button data-go="${o.id}">${esc(t('gmOrgUse'))}</button>` : ''}${o.org === 'same' ? '' : `<button data-gk="${o.id}">${esc(t('gmOrgKeep'))}</button>`}</div></details>` : ''}</div>`;
  const dlg = dialog(`<h2>${esc(t('opsT'))}</h2><p class="small">${esc(t(adm ? 'gmHelpAdmin' : 'opsHelp'))}</p>
    ${adm ? `<details class="card" ${ops.length ? '' : 'open'}><summary><b>${esc(t('gmNew'))}</b></summary><label for="gmN">${esc(t('gmName'))}</label><input id="gmN" maxlength="80" value="${esc(p.name)}"><label for="gmA">${esc(t('gmAbout'))}</label><textarea id="gmA" rows="3" maxlength="1000"></textarea><div class="acts"><button id="gmAdd" class="on">${esc(t('gmCreate'))}</button></div></details>` : ''}
    ${ops.map(card).join('') || `<p>${esc(t('opsEmpty'))}</p>`}${snapsHtml(snaps, dateText, !!session, esc)}${presetsHtml(adm, !!session, esc)}${closeRow()}`);
  dlg.classList.add('games');
  const all = (sel: string, fn: (b: HTMLElement) => void) => dlg.querySelectorAll<HTMLElement>(sel).forEach((b) => (b.onclick = () => fn(b)));
  const again = () => { dlg.close(); void showOps(); };
  const post = async (path: string, body: object) => { try { const r = await api(path, body); if (r.nodes) setOrg(r.nodes); again(); } catch (e) { toast(errText(e)); } };
  // tagasivõtmatu tegevus küsib teist vajutust
  const sure = (b: HTMLElement) => { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = t('deleteSure'); return false; };
  dlg.querySelector<HTMLElement>('#gmAdd')?.addEventListener('click', async () => {
    const name = $<HTMLInputElement>('gmN').value.trim();
    if (!name) return toast(t('err_noName'));
    store.change((x) => (x.name = name));
    if (await saveOp(true, $<HTMLTextAreaElement>('gmA').value)) { renderAll(); again(); }
  });
  for (const [k, kind] of [['ta', 'ai'], ['th', 'host']] as const) all(`[data-${k}]`, (b) => {
    const id = +b.dataset[k]!, role = currentRole();
    dlg.close();
    // teine pool juba ootab samas mängus: liitutakse temaga, mitte ei tehta uut mängu
    const wait = kind === 'host' && role?.kind === 'side' ? open.find((g) => g.op === id && !g.started && !g.ai && !g[role.side] && g[otherSide(role.side)]) : undefined;
    if (wait) void joinGame(wait.code); else void startOp(id, kind, sideOfRole(role), !!ops.find((o) => o.id === id)?.tom);
  });
  all('[data-oj]', (b) => { dlg.close(); void joinGame(b.dataset.oj!); });
  all('[data-pr]', async (b) => { if (store.plan.features.length && !sure(b)) return; dlg.close(); const p = await presetOn(b.dataset.pr!); store.reset(p); selected = null; setServerPlan(null); map.fitBounds([[p.area!.bbox[0], p.area!.bbox[1]], [p.area!.bbox[2], p.area!.bbox[3]]], { padding: 40 }); });
  all('[data-pradd]', async (b) => {
    dlg.close();
    try {
      const p = await presetOn(b.dataset.pradd!), op = await publishOp(p, true, t(`pr_${b.dataset.pradd}_b` as Key));
      await api('/api/ops/meta', { id: op.id, shared: true });
    } catch (e) { return toast(errText(e)); }
    toast(t('prAdded'));
    void showOps();
  });
  all('[data-so]', (b) => { dlg.close(); void startSnap(+b.dataset.so!); });
  all('[data-sd]', (b) => { if (sure(b)) void post('/api/snaps/delete', { id: +b.dataset.sd! }); });
  all('[data-po]', async (b) => { try { await loadOp(+b.dataset.po!); dlg.close(); } catch (e) { toast(errText(e)); } });
  all('[data-gs]', (b) => void post('/api/ops/meta', { id: +b.dataset.gs!, shared: !!b.dataset.on }));
  all('[data-gk]', (b) => { if (sure(b)) void post('/api/ops/meta', { id: +b.dataset.gk!, org: true }); });
  all('[data-go]', (b) => { if (sure(b)) void post('/api/ops/org', { id: +b.dataset.go! }); });
  all('[data-gm]', (b) => {
    const box = b.closest('details')!, id = +b.dataset.gm!, name = box.querySelector<HTMLInputElement>('[data-gn]')!.value.trim();
    // avatud mängu nimi muutub ka plaanis, muidu paneks järgmine salvestus vana nime tagasi
    if (name && store.plan.op?.id === id) store.change((x) => { x.name = name; x.op!.name = name; });
    void post('/api/ops/meta', { id, name, about: box.querySelector<HTMLTextAreaElement>('[data-gb]')!.value });
  });
  all('[data-pd]', async (b) => {
    if (!sure(b)) return;
    const id = +b.dataset.pd!;
    if (store.plan.op?.id === id) store.live((x) => { delete x.op; });
    void post('/api/ops/delete', { id });
  });
}

/** Salvestab oma kihi: admin algplaani, pool oma plaani. Tagastab, kas õnnestus. */
async function saveOp(asNew: boolean, about?: string): Promise<boolean> {
  const p = store.plan;
  if (!p.area) { toast(t('opNeedArea')); return false; }
  try {
    const link = asNew || p.op!.as === 'a' ? await publishOp(p, asNew, about) : await saveSide(p);
    store.live((x) => { x.op = link; for (const l of x.layers) l.owner ??= 'a'; });
    toast(t('opSaved'));
    return true;
  } catch (e) { toast(errText(e)); return false; }
}

/** Päris ilm serverist (mänguala keskpunkti lähim vaatlusjaam). */
async function fetchWeather() {
  const b = store.plan.area?.bbox, c = b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : map.getCenter().toArray();
  try {
    const { weather } = await api('/api/weather', { lon: c[0], lat: c[1] });
    store.change((p) => (p.weather = weather));
    toast(t('wGot'));
  } catch (e) { toast(errText(e)); }
}

interface Result { aar?: string; tom?: number; id: number; ended: number; name: string; winner: Side | null; minutes: number; ai: Side[]; players: { name: string; side: string }[]; summary?: Record<Side, { score: number; unitsLost: number; units: number }> }
async function showResults() {
  let list: Result[];
  try { list = (await api<{ results: Result[] }>('/api/results')).results; } catch (e) { return toast(errText(e)); }
  const who = (r: Result, s: Side) => r.players.filter((p) => p.side === s).map((p) => p.name).join(', ') || (r.ai.includes(s) ? t('resAi') : '–');
  const dlg = dialog(`<h2>${esc(t('results'))}</h2>${list.length ? `<table><tr><td></td><td></td><td class="s-b">${esc(t('sideB'))}</td><td class="s-r">${esc(t('sideR'))}</td></tr>${list.map((r) => `<tr>
    <td>${r.tom !== undefined ? '<span class="tag">TOM</span> ' : ''}${esc(r.name)}<br><span class="small">${esc(dateText(r.ended))} · ${r.minutes} ${esc(t('resMin'))}</span></td><td>${esc(r.winner ? t(r.winner === 'b' ? 'sideB' : 'sideR') : t('draw'))}</td>
    ${(['b', 'r'] as Side[]).map((s) => `<td>${esc(who(r, s))}<br><span class="small">${r.summary?.[s].score ?? 0} · −${r.summary?.[s].unitsLost ?? 0}/${r.summary?.[s].units ?? 0}</span></td>`).join('')}<td>${r.aar ? `<button data-aar="${esc(r.aar)}" ${mode === 'play' || session ? 'disabled' : ''}>${esc(t('aarTitle'))}</button>` : ''}</td></tr>`).join('')}</table>` : `<p>${esc(t('resEmpty'))}</p>`}${closeRow()}`);
  dlg.querySelectorAll<HTMLElement>('[data-aar]').forEach((b) => (b.onclick = () => { dlg.close(); void openReplay(b.dataset.aar!); }));
}

/** Admin: 7 päeva pärast mängu aegumist küsitakse, kas see kustutada. Ise midagi ei kustutata. */
async function askExpired() {
  if (!currentUser()?.admin || session || document.querySelector('dialog')) return;
  type Game = { code: string; name: string; expires: number };
  let games: Game[];
  try { games = (await api<{ games: Game[] }>('/api/admin/expired')).games; } catch { return; }
  if (!games.length) return;
  const dlg = dialog(`<h2>${esc(t('expTitle'))}</h2><p>${esc(t('expAsk'))}</p><table>${games.map((g) => `<tr><td>${esc(g.name)} (${esc(g.code)})</td><td class="small">${esc(t('expAt'))} ${esc(dateText(g.expires))}</td>
    <td><button data-gk="${esc(g.code)}">${esc(t('expKeep'))}</button> <button data-gd="${esc(g.code)}">${esc(t('del'))}</button></td></tr>`).join('')}</table>${closeRow()}`);
  const act = (b: HTMLElement, code: string, del: boolean) => async () => {
    if (del && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); return; }
    try { await api('/api/admin/expired', { code, delete: del }); b.closest('tr')!.remove(); if (!dlg.querySelector('tr')) dlg.close(); } catch (e) { toast(errText(e)); }
  };
  dlg.querySelectorAll<HTMLElement>('[data-gk]').forEach((b) => (b.onclick = act(b, b.dataset.gk!, false)));
  dlg.querySelectorAll<HTMLElement>('[data-gd]').forEach((b) => (b.onclick = act(b, b.dataset.gd!, true)));
}
setInterval(() => { if (mode === 'plan') void askExpired(); }, 3600_000);

// --- Kasutaja vaate seaded: loetakse sisselogimisel ja saadetakse serverisse mõni sekund pärast viimast muudatust ---
let prefsUser = 0, prefsTimer = 0;
onSettingsSave((s) => {
  if (!prefsUser) return;
  clearTimeout(prefsTimer);
  prefsTimer = window.setTimeout(() => { if (prefsUser === currentUser()?.id) api('/api/prefs', { prefs: s }).catch(() => { /* järgmine muudatus proovib uuesti */ }); }, 4000);
});
/** Pärast sisselogimist või rolli vahetust. */
async function afterRole() {
  const u = currentUser();
  if (u && prefsUser !== u.id) {
    try {
      const { prefs } = await api('/api/prefs');
      if (prefs) {
        const n = parseSettings(prefs);
        Object.assign(ui, n.ui);
        Object.assign(settings, n, { ui });
        applyBasemap(map, settings);
        placePanels();
        renderAll();
      }
    } catch { /* jäävad brauseri seaded */ }
    prefsUser = u.id;
  }
  // roll muutus: operatsioonist tuleb laadida selle rolli vaade, muidu jääks teise poole plaan nähtavale
  const op = store.plan.op, role = currentRole();
  if (op && role && op.as !== (role.kind === 'admin' ? 'a' : role.side)) {
    try { await loadOp(op.id); } catch (e) { store.reset(emptyPlan()); toast(errText(e)); }
  }
  void askExpired();
}

// --- Ajagraafik kaardi all: planeerimisel ja mängu ajal ---
function renderTimeline() {
  const el = $('timeline');
  el.hidden = !ui.timeline;
  if (el.hidden) return;
  if (mode === 'play' && session && state) morph(el, timelineHtml({ sc: session.scenario, durationMin: session.scenario.durationMin, side: session.side, briefs: session.scenario.briefs ?? {}, now: state.view.t }));
  else if (mode === 'plan') morph(el, timelineHtml({ sc: planLight(store.plan), durationMin: store.plan.durationMin, side: planSide(), briefs: store.plan.briefs }));
}

function exportPng() {
  map.once('render', () => download((store.plan.name || 'kaart') + '.png', map.getCanvas().toDataURL('image/png')));
  map.triggerRepaint();
}

async function setArea() {
  // kallutatud vaate servad ulatuvad silmapiirini: ala võetakse pealtvaates
  if (map.getPitch() > 1 || map.getBearing()) map.jumpTo({ pitch: 0, bearing: 0 });
  const b = map.getBounds();
  const bbox: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const w = (bbox[2] - bbox[0]) * 111320 * Math.cos((((bbox[1] + bbox[3]) / 2) * Math.PI) / 180), h = (bbox[3] - bbox[1]) * 110540;
  if (w > MAX_AREA_M || h > MAX_AREA_M) return toast(t('areaTooBig'));
  await readArea(bbox);
}

/** Loeb ala maastiku, teed ja kõrgused; üksused ja joonised jäävad alles. */
async function readArea(bbox: [number, number, number, number]) {
  busy = t('scanning'); renderTop(); renderRight();
  const res = await scanTerrain(bbox);
  busy = ''; renderTop();
  store.change((p) => (p.area = { bbox, terrain: res.encoded }));
  toast(!res.ok ? t('scanFailed') : res.elevOk ? t('areaReady') : t('noElev'));
}

// ---------------------------------------------------------------- mäng
/** Admin mängib arvuti vastu valitud poole pataljoniülemana, et udu kehtiks ka temale. */
/**
 * Admin jääb mängus adminiks ja näeb mõlemat poolt. Ainult TOM-is arvuti vastu mängib ta valitud poole ülemana, sest keegi peab selle
 * poole plaani kirjutama; lahingu ajal näeb ta ka siis vaikimisi kõike.
 */
const commander = (role: Role, side: Side): Role => (role.kind === 'admin' ? { kind: 'side', side, node: orgNodes().find((n) => n.side === side && !n.parent)?.id ?? side } : role);

/** Mängu alustamine valitud rollis. Arvutivastase vastu mängides valib admin poole ise. */
async function startGame(kind: 'ai' | 'host', side: Side) {
  const role = currentRole();
  if (!role) return showLobby();
  // TOM käib alati serveris oleva olukorra järgi, sest server hoiab olukorda kuni kella käivitumiseni peidus
  if (store.plan.tom.on && !store.plan.op && !(await saveOp(true))) return;
  if (store.plan.op) {
    // ühine operatsioon: enne salvestatakse oma osa, stsenaariumi paneb kokku server
    if (canSaveOp(store.plan) && !(await saveOp(false))) return;
    return startOp(store.plan.op.id, kind, side, store.plan.tom.on);
  }
  if (store.plan.weatherMode === 'real') await fetchWeather();
  let scn;
  try { scn = scenarioFromPlan(store.plan); } catch (e) { return toast(t((e as Error).message as Key)); }
  try {
    if (kind === 'host') session = await NetSession.host(scn, role, undefined, keepH);
    else {
      try {
        session = await NetSession.host(scn, role, otherSide(side), keepH);
      } catch (e) {
        if ((e as Error).message !== 'noServer') throw e;
        session = new LocalSession(scn, side, role, orgNodes());
        toast(t('localGame'));
      }
    }
  } catch (e) { return toast(netError(e)); }
  enterGame();
}
/** Mäng serveris olevast operatsioonist. */
async function startOp(op: number, kind: 'ai' | 'host', side: Side, tom: boolean) {
  const role = currentRole();
  if (!role) return showLobby();
  const as = kind === 'ai' && tom ? commander(role, side) : role;
  try { session = await NetSession.hostOp(op, as, kind === 'ai' ? otherSide(side) : undefined, keepH); } catch (e) { return toast(netError(e)); }
  if (as !== role) { session.control({ eye: { vision: 'all', side } }); toast(t('adminPlays')); }
  enterGame();
}
/** Uus mäng salvestatud olukorrast. */
async function startSnap(id: number) {
  const role = currentRole();
  if (!role) return showLobby();
  try { session = await NetSession.hostSnap(id, role, keepH); } catch (e) { return toast(netError(e)); }
  enterGame();
}
async function joinGame(code: string) {
  const role = currentRole();
  if (!role) return showLobby();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) return toast(t('joinCode'));
  try { session = await NetSession.join(code, role); } catch (e) { return toast(netError(e)); }
  enterGame();
}
const netError = (e: unknown) => ((e as Error).message === 'noServer' ? t('noServer') : errText(e));

// --- TOM: olukorra avanemine, plaani kirjutamine mängutoas ja lukustus ---

/** Kas mängutuba on veel lahingueelses etapis. */
const inTom = () => !!session?.tom && tomPlanning(session.tom.phase);
/** Kasutaja enda plaan, mis pannakse mängu ajaks kõrvale ja pärast tagasi. */
let ownPlan: Plan | null = null;
/** Algplaan ja mustandid serverist. */
let tomData: { data: any; sides: Partial<Record<Side, any>> } | null = null;
let draftTimer = 0, tomFill = false;

function enterGame() {
  const net = session as NetSession;
  // lehe uuesti laadimisel jääb kood alles, et kohe tagasi saaks
  if (net.code) sessionStorage.setItem('tkm-code', net.code);
  if (!inTom()) return enterPlay();
  enterTom();
}

function enterTom() {
  if (!session) return;
  ownPlan ??= store.plan;
  closeLook();
  mode = 'plan'; state = null; tomData = null; selected = null; placing = null; fly = null; tool = 'select'; draft = [];
  bindInfo();
  session.onTom = onTom;
  store.temp = true; store.locked = true;
  showTomPlan();
  for (const k of ['tom', 'sit', 'up']) if (!ui.open.includes(k)) ui.open.push(k);
  const b = session.scenario.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 600 });
  togglePanel('left', session.tom!.phase !== 'wait');
  renderAll();
}

/** Paneb serverist saadud plaani redaktorisse. Enne kella käivitumist on redaktor tühi. */
function showTomPlan() {
  const s = session!.tom!, as = session!.role.kind === 'admin' ? 'a' : session!.side;
  const p = tomData ? composeOp({ id: 0, name: s.name }, as, tomData.data, Object.fromEntries(Object.entries(tomData.sides).map(([k, data]) => [k, { data, rev: null }]))) : { ...emptyPlan(), name: s.name };
  store.locked = !tomData || !s.write;
  if (p.op) { if (store.locked) p.op.stage = 'view'; else if (s.phase === 'think') p.op.stage = 'think'; }
  tomFill = true;
  store.reset(p);
  tomFill = false;
}

function onTom(e: TomEvent) {
  const s = session?.tom;
  if (!s) return;
  if (e.kind === 'plan') {
    // taastunud ühenduse järel on kirjutaja enda töö uuem kui serveri oma
    const keep = !!tomData && !store.locked && s.write;
    tomData = { data: e.data, sides: e.sides };
    if (keep) queueDraft(); else { showTomPlan(); renderAll(); }
  } else if (e.kind === 'side') {
    if (tomData) tomData.sides[e.side] = e.data;
    if (store.locked) showTomPlan();
  } else if (e.kind === 'scenario') {
    if (!tomPlanning(s.phase)) { if (mode === 'plan') { clearTimeout(draftTimer); draftTimer = 0; toast(t('tomLocked')); enterPlay(); } }
    else renderAll();
  } else if (inTom()) {
    // olukord avanes: seda loetakse vasakust menüüst
    if (s.phase !== e.before.phase && s.phase === 'think') togglePanel('left', true);
    if (s.phase !== e.before.phase && s.phase === 'plan') {
      if (store.plan.op?.stage === 'think') delete store.plan.op.stage;
      for (const k of ['tools', 'bat', 'sol']) if (!ui.open.includes(k)) ui.open.push(k);
      toast(t('tomNowPlan'));
      renderPlanMap();
    }
    if (s.write !== e.before.write && tomData) {
      // kirjutaja vahetus: senine kirjutaja andis oma töö serverile, uus jätkab sealt
      if (!s.write) tomData.sides[session!.side] = sidePayload(store.plan).data;
      showTomPlan();
    }
    renderLeft(); renderRight();
  }
  renderTomBar();
}

/** Mustand läheb serverisse hiljemalt poole sekundi pärast, et lukustamisel oleks seal viimane seis. */
function queueDraft() {
  if (!draftTimer) draftTimer = window.setTimeout(sendDraft, 500);
}
function sendDraft() {
  clearTimeout(draftTimer); draftTimer = 0;
  if (!inTom() || store.locked || !(session instanceof NetSession)) return;
  // pooleli olev tekstiväli läheb kaasa ka siis, kui kasutaja pole sealt veel välja klõpsanud
  const el = document.activeElement as HTMLInputElement | null;
  if (el && $('left').contains(el) && el.matches('textarea,input:not([type=time]):not([type=number]):not([type=checkbox])')) { applyField(el, tiers().edit, (fn) => { fn(store.plan); }); }
  session.sendPlan(sidePayload(store.plan));
}
store.onChange(() => { if (inTom() && !tomFill && !store.locked) queueDraft(); });
$('left').addEventListener('input', () => { if (inTom() && !store.locked) queueDraft(); });

/** Üksuse admini antud koht, millest nihutamise kaugust mõõdetakse. */
const tomFrom = (id?: string): LngLat | undefined => (id && inTom() ? tomData?.data.features.find((f: any) => f.id === id && f.kind === 'symbol' && !f.reserve)?.pos : undefined);
function tomClamp(id: string, to: LngLat): LngLat {
  const from = tomFrom(id), b = store.plan.area?.bbox;
  return from && b ? clampPos(b, from, to, session!.tom!.set.moveM) : to;
}

/** Etapp ja kell kaardi kohal, enne algust ootamise ekraan. */
function renderTomBar() {
  let bar = document.getElementById('tombar'), wait = document.getElementById('tomwait');
  const s = session?.tom, waiting = s?.phase === 'wait' && inTom();
  if (!waiting) wait?.remove();
  if (!s || !inTom() || waiting) bar?.remove();
  if (!s || !inTom()) return;
  if (waiting) {
    if (!wait) { wait = document.createElement('div'); wait.id = 'tomwait'; $('app').appendChild(wait); }
    morph(wait, tomWaitHtml(s, (session as NetSession).code, session!.isHost));
    const on = (id: string, fn: () => void) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
    on('tomStart', () => session?.control({ paused: false }));
    on('tomLeave', quitGame);
    return;
  }
  if (!bar) { bar = document.createElement('div'); bar.id = 'tombar'; bar.setAttribute('role', 'timer'); $('map').appendChild(bar); }
  bar.classList.toggle('late', leftNow(s) <= 60);
  morph(bar, tomBarHtml(s));
}
setInterval(() => { if (inTom()) renderTomBar(); }, 250);

/** Näidisolukord praegusesse mänguala; kui ala pole, siis näidise enda alasse. */
/** Mänguala näidismängu jaoks: praegune, kui see on olemas, muidu näidise enda ala. */
async function sampleArea(): Promise<GameArea> {
  if (store.plan.area) return store.plan.area;
  busy = t('scanning'); renderTop(); renderRight();
  const res = await scanTerrain(SAMPLE_BBOX);
  busy = ''; renderTop();
  if (!res.ok) toast(t('scanFailed'));
  return { bbox: SAMPLE_BBOX, terrain: res.encoded };
}
const presetOn = async (key: string) => presetPlan(key, await sampleArea());
async function loadSample(b: HTMLElement) {
  if (store.plan.features.length && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('tomSampleSure'); return; }
  const area = await sampleArea();
  store.reset(samplePlan(area));
  selected = null; setServerPlan(null);
  map.fitBounds([[area.bbox[0], area.bbox[1]], [area.bbox[2], area.bbox[3]]], { padding: 40 });
}

// --- Järelarutelu: lõppenud mängu salvestis ---

async function openReplay(code: string) {
  let s: ReplaySession;
  try { s = await loadReplay(code); } catch (e) { return toast(errText(e)); }
  if (session) quitGame();
  session = s;
  for (const k of ['aar', 'aarplan', 'aarord', 'rep']) if (!ui.open.includes(k)) ui.open.push(k);
  enterPlay();
  // TOM-i puhul algab esitus planeerimisest
  if (s.plan.length) s.showStep(0); else s.seek(0);
}

/** Kerimise riba kaardi all. Lohistamise ajal välja ei muudeta (morph jätab aktiivse välja puutumata). */
function renderScrub() {
  let el = document.getElementById('aarbar');
  if (!(session instanceof ReplaySession)) { el?.remove(); return; }
  const s = session;
  if (!el) { el = document.createElement('div'); el.id = 'aarbar'; $('timeline').before(el); }
  morph(el, scrubHtml(s, state?.paused !== false, clockAt));
  $('aarPlay').onclick = () => s.control({ paused: !state?.paused });
  $('aarPrev').onclick = () => s.jumpKey(-1);
  $('aarNext').onclick = () => s.jumpKey(1);
  const r = $<HTMLInputElement>('aarSeek');
  r.oninput = () => s.seek(+r.value);
  r.onchange = () => r.blur();
}

/**
 * Mängu ajal tuleb uus seis mitu korda sekundis. Paneele ei uuendata siis, kui nuppu parajasti all hoitakse:
 * kui nupp selle ajal välja vahetuks, ei annaks brauser klõpsu edasi.
 */
let pressing = false, panelsStale = false;
for (const id of ['left', 'right', 'quick']) $(id).addEventListener('pointerdown', () => { pressing = true; });
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => {
  if (!pressing) return;
  // klõps tuleb pärast nupu lahti laskmist
  setTimeout(() => { pressing = false; if (panelsStale) refreshPanels(); }, 50);
});
function refreshPanels() {
  if (pressing) { panelsStale = true; return; }
  panelsStale = false;
  if (mode !== 'play') return;
  renderLeft();
  const body = document.getElementById('rb_game');
  if (body) renderGamePanel(body);
}

function enterPlay() {
  if (!session) return;
  mode = 'play'; gameSel = null; gameSet = new Set(); aim = 'move'; multiSelect = false; part = null; missionAim = null; planTroops = []; reports = []; fly = null; state = null; selected = null; tool = 'select'; draft = [];
  session.onState = (m) => {
    const wasOver = state?.view.over, wasJump = state?.jumping;
    state = m;
    const lastN = reports.at(-1)?.n ?? 0;
    const fresh = m.view.events.filter((x) => x.n > lastN);
    // järelarutelus sisaldab iga seis kõiki ettekandeid kuni selle hetkeni, ka tagasi kerides
    if (session instanceof ReplaySession) reports = m.view.events;
    else if (fresh.length) reports = [...reports, ...fresh].slice(-400);
    for (const id of gameSet) if (!m.view.units.some((u) => u.id === id)) gameSet.delete(id);
    if (gameSel && !m.view.units.some((u) => u.id === gameSel)) gameSel = [...gameSet].at(-1) ?? null;
    // eraldunud jao osa sai omaette üksuseks: valik jääb sellele
    if (part) {
      const p = part, u = m.view.units.find((x) => rootOf(x) === p.root && x.part?.slots.join() === [...p.slots].sort((a, b) => a - b).join());
      if (u) { part = null; gameSet = new Set([u.id]); gameSel = u.id; } else if (!gameSet.has(p.id)) part = null;
    }
    renderGame(); refreshPanels(); renderScrub();
    if (m.view.over && !wasOver) showOver();
    else if (wasJump && !m.jumping && reports.length && m.view.t - reports.at(-1)!.t < 1) toast(`${t('jumpStop')} ${clockAt(m.view.t)}. ${reportText(reports.at(-1)!)}`);
  };
  bindInfo();
  const b = session.scenario.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 600 });
  setupFog(); closeLook();
  showTab('game');
  if (isNarrow()) { togglePanel('left', false); togglePanel('right', false); }
  setData(map, 'handles', []); setData(map, 'draft', []);
  renderAll();
}

/** Teated serverist: mängijad, vead ja ühenduse katkemine. */
function bindInfo() {
  peers = { b: 0, r: 0, a: 0 };
  session!.onInfo = (k, text, p) => {
    if (k === 'peers' && p) {
      const before = peerConnected();
      peers = p;
      if (!before && peerConnected() && !p.ai) toast(t('peerJoined'));
      if (before && !peerConnected()) toast(t('peerLeft'));
    }
    if (k === 'error' && text) toast(errText(new Error(text)));
    if (k === 'saved') toast(t('snapSaved').replace('{n}', text ?? ''));
    if (k === 'reconnecting') toast(t('reconnecting'));
    if (k === 'reconnected') {
      // server võis taastuda veidi varasemast seisust ja saadab kõik ettekanded uuesti
      reports = [];
      toast(t('reconnected'));
    }
    renderRight();
  };
}

function quitGame() {
  session?.close();
  if (session) sessionStorage.removeItem('tkm-code');
  clearTimeout(draftTimer); draftTimer = 0; tomData = null;
  session = null; state = null; mode = 'plan'; peers = { b: 0, r: 0, a: 0 };
  removeFog(); closeLook();
  document.getElementById('banner')?.remove();
  document.getElementById('hud')?.remove();
  fixing = false; renderWho();
  closeUnitMenu();
  renderRadio();
  setLight(map, 1);
  for (const s of ['smoke', 'shots', 'rings', 'blasts', 'sounds', 'trails'] as const) setData(map, s, []);
  renderTomBar(); renderScrub();
  // pärast TOM-i tuleb kasutaja enda plaan tagasi
  store.temp = false; store.locked = false;
  if (ownPlan) { const p = ownPlan; ownPlan = null; selected = null; store.reset(p); }
  renderAll();
}

function showOver() {
  const v = state!.view, o = v.over!;
  // lõppenud mängus on kogu kaart avatud; ainult admini rollil pole oma poolt, kelle võitu näidata
  const title = session!.role.kind === 'admin'
    ? (o.winner ? t(o.winner === 'b' ? 'sideB' : 'sideR') : t('draw'))
    : o.winner === v.side ? t('win') : o.winner ? t('lose') : t('draw');
  const m = v.summary;
  const row = (k: Key, f: (x: NonNullable<typeof m>['b']) => string) => (m ? `<tr><th>${esc(t(k))}</th><td>${f(m.b)}</td><td>${f(m.r)}</td></tr>` : '');
  document.getElementById('banner')?.remove();
  const el = document.createElement('div');
  el.id = 'banner';
  el.innerHTML = `<div><h2>${esc(title)}</h2><p>${esc(t(`over_${o.reason}`))}</p>
    ${m ? `<table class="sum"><tr><td></td><td class="b">${esc(t('sideB'))}</td><td class="r">${esc(t('sideR'))}</td></tr>
      ${row('score', (x) => String(x.score))}${row('unitsLost', (x) => `${x.unitsLost}/${x.units}`)}${row('menLost', (x) => `${x.menLost}/${x.men}`)}</table>` : ''}
    <div class="row">${session instanceof NetSession ? `<button id="bnAar">${esc(t('aarTitle'))}</button>` : ''}<button id="bnMap">${esc(t('lookMap'))}</button><button id="bnOk" class="on">${esc(t('quit'))}</button></div></div>`;
  $('map').appendChild(el);
  $('bnMap').onclick = () => el.remove();
  $('bnOk').onclick = quitGame;
  const code = session instanceof NetSession ? session.code : '';
  document.getElementById('bnAar')?.addEventListener('click', () => void openReplay(code));
}

/** Jao osa, mille märgil klõpsati. Väikseim juhitav osa on lahingpaar, seega üksikvõitleja annab oma paari. */
function partAt(e: MapMouseEvent, u: UnitView): number[] | null {
  const f = map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ['sym'] }).find((x) => x.properties?.fid === u.id);
  const slots = f?.properties?.slots ? String(f.properties.slots).split(',').map(Number) : null, all = lookOf(u).slots;
  if (!slots || slots.length >= all.length) return null;
  if (slots.length > 1) return slots;
  const pair = partSlots(orgNodes(), lookOf(u).org, all, 2).find((p) => p.includes(slots[0]));
  return pair && pair.length < all.length ? pair : null;
}
function playClick(e: MapMouseEvent, ll: LngLat) {
  if (!session || !state) return;
  if (document.getElementById('unitMenu')) return closeUnitMenu();
  const to = toLocal(session.scenario.bbox, ll[0], ll[1]);
  const sel = selectedUnits();
  // admini korrektuur: klõps üksusel valib selle (ka vastase), klõps mujal viib valitud üksuse sinna
  if (canFix()) {
    const id = hit(e, ['sym']);
    if (id && state.view.units.some((u) => u.id === id)) return selectUnits([id], false);
    if (gameSel) session.fix!({ unitId: gameSel, to });
    return;
  }
  if (missionAim && sel.length) {
    for (const [u, p] of spread(sel, to)) give({ kind: 'mission', unitId: u.id, mission: missionAim, to: p });
    missionAim = null;
    return renderLeft();
  }
  if (aim === 'fpv' || aim === 'isr') return flyTo(sel, to, aim);
  if (isFireAim(aim)) return fireAt(sel, to, aim);
  const oe = e.originalEvent;
  const add = multiSelect || oe.ctrlKey || oe.metaKey;
  const fid = hit(e, ['sym']);
  // koondatud märk valib kõik selle all olevad üksused, mida mängija käsutab
  const group = fid ? mergedMembers.get(fid)?.filter((id) => session!.cmd.has(id)) : null;
  if (group?.length) return selectUnits(group, add);
  const u0 = fid ? state.view.units.find((x) => x.id === fid) : null;
  if (u0 && fid) {
    // juba valitud jao märgil klõpsates valitakse see osa: pooljagu või lahingpaar, teine klõps samal osal valib jälle terve jao
    const slots = gameSet.size === 1 && gameSet.has(fid) && session.cmd.has(fid) && !add ? partAt(e, u0) : null, was = part?.slots.join();
    selectUnits([fid], add && session.cmd.has(fid));
    if (slots && slots.join() !== was) { part = { id: fid, root: rootOf(u0), slots }; renderLeft(); renderGame(); }
    return;
  }
  if (!sel.length) return;
  // mitu üksust liigub sama paigutust hoides
  for (const [u, p] of spread(sel, to)) give({ kind: 'move', unitId: u.id, to: p, append: aim === 'waypoint' || oe.shiftKey });
}

/** Saadab droonid valitud kohta. Mitme üksuse korral läheb teele üks: lähim, kes ulatub. */
function flyTo(sel: UnitView[], to: Pt, kind: 'fpv' | 'isr') {
  const far = (u: UnitView) => Math.hypot(u.x - to[0], u.y - to[1]);
  const busy = (u: UnitView) => state!.view.drones.some((d) => d.from === u.id && d.kind === kind && (kind === 'fpv' || d.back));
  const u = sel.filter((x) => canAim(x, kind) && !busy(x) && far(x) <= DRONE_RANGE[kind] && (kind === 'fpv' || !x.isrIn)).sort((a, b) => far(a) - far(b))[0];
  if (!u) return toast(t('outOfRange'));
  session!.order({ kind, unitId: u.id, to });
  aim = 'move';
  renderLeft(); renderGame();
}

function fireAt(sel: UnitView[], to: Pt, shell: 'he' | 'smoke') {
  const able = sel.filter((u) => {
    const d = Math.hypot(u.x - to[0], u.y - to[1]), s = UNITS[u.type];
    return canFireAt(u) && (u.ammo ?? 0) > 0 && d <= s.range && d >= s.minRange;
  });
  if (!able.length) return toast(t('outOfRange'));
  for (const u of able) session!.order({ kind: 'fire', unitId: u.id, to, shell });
  aim = 'move';
  renderLeft(); renderGame();
}

let fogCanvas: HTMLCanvasElement | null = null;
function setupFog() {
  removeFog();
  fogShown = ''; viewCache.clear();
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

/** Üksuse tingmärk plaanist (look) või mängu tüübi järgi. Nähtud vastasel on ainult tüübi märk. */
function lookOf(u: UnitView) {
  // meeskond kasutab oma jao märki ja koosseisu vastavat osa
  const plan = session!.scenario.units.find((x) => x.id === (u.part?.of ?? u.id));
  const full = u.side === state!.view.side || !!state!.view.all;
  const look = full ? plan?.look : undefined;
  const key = look?.key ?? GAME_KEY[u.type];
  const crew = ((full && plan?.roster?.length ? plan.roster : entry(GAME_KEY[u.type]).roster ?? []) as RoleKey[]);
  const seats = (u.part?.slots ?? crew.map((_, i) => i)).filter((i) => crew[i] in ROLES);
  const known = look?.app6 || CATALOG.some((c) => c.key === key);
  return {
    key: known ? key : GAME_KEY[u.type], app6: look?.app6, echelon: u.part ? 'A' : look?.echelon ?? entry(GAME_KEY[u.type]).echelon ?? 'B', hq: false,
    designation: full ? (look?.designation || u.name.split(' ')[0]) + (u.part?.letter ?? '') : '', org: plan?.org,
    roster: seats.map((i) => crew[i]), slots: seats,
  };
}
/** Mängus on oma pool alati sinine märk; järelarutelus jäävad värvid samaks, kelle silmadega ka ei vaadataks. */
const affOf = (side: Side): Aff => (side === (session instanceof ReplaySession ? 'b' : state!.view.side) ? 'F' : 'H');
const lookSidc = (u: UnitView) => unitSidc({ ...lookOf(u), aff: affOf(u.side) });

function renderGame() {
  if (mode !== 'play' || !session || !state || !map.getSource('symbols')) return;
  const v = state.view, scn = session.scenario, b = scn.bbox;
  const ll = (x: number, y: number) => toLngLat(b, x, y);
  const light = lightAt(scn, v.t);
  setLight(map, light);
  if (!app6 && scn.units.some((u) => u.look?.app6)) needApp6(() => { renderGame(); renderRight(); });
  // üksused ja viimati nähtud vastased
  const list: MapUnit[] = v.units.map((u) => {
    const own = u.side === v.side || !!v.all, look = lookOf(u);
    return {
      id: u.id, ...look, aff: affOf(u.side), pos: ll(u.x, u.y), always: u.side !== v.side && !v.all,
      alive: Math.ceil((look.roster.length * Math.max(0, u.hp)) / 100),
      note: own ? `${Math.round(u.hp)}%${(u.supp ?? 0) >= PINNED ? ` · ${t('st_pinned')}` : ''}` : undefined,
    };
  });
  for (const c of v.contacts) {
    const key = GAME_KEY[c.type];
    list.push({
      id: `seen:${c.id}`, key, aff: affOf(otherSide(v.side)), echelon: entry(key).echelon ?? 'B', hq: false, pos: ll(c.x, c.y), designation: '', roster: [], always: true, opacity: 0.45,
      note: `−${Math.max(1, Math.round((v.t - c.t) / 60))} min`,
    });
  }
  // droonid: oma droonid ja lähedal kuuldud vastase omad
  for (const d of v.drones) {
    list.push({ id: `drone:${d.id}`, key: 'uav', aff: affOf(d.side), echelon: '-', hq: false, pos: ll(d.x, d.y), designation: d.kind.toUpperCase(), roster: [], always: true,
      note: d.kind === 'isr' && d.left !== undefined ? `${d.left} min` : undefined });
  }
  setData(map, 'symbols', symbolFeatures(list, gameSet));
  // järelarutelu: planeeritud marsruudid katkendjoonega ja tegelikud teekonnad
  const lines = session instanceof ReplaySession ? session.lines() : [];
  const line = (l: Pt[], side: Side): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.map((p) => ll(p[0], p[1])) }, properties: { color: affColor(affOf(side)) } });
  setData(map, 'trails', lines.flatMap((x) => x.actual.map((l) => line(l, x.side))));
  // oma marsruudid
  setData(map, 'routes', session instanceof ReplaySession ? [...lines.flatMap((x) => x.planned.map((l) => line(l, x.side))),
    ...session.orderLines().map((l): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.map((p) => ll(p[0], p[1])) }, properties: { color: '#f2b631' } }))] : [...pairLinks, ...v.units.filter((u) => (u.path?.length ?? 0) + (u.route?.length ?? 0) > 0).map((u): Feature => ({
    type: 'Feature', geometry: { type: 'LineString', coordinates: [ll(u.x, u.y), ...[...u.path!, ...u.route!].map((p) => ll(p[0], p[1]))] },
    properties: { color: gameSet.has(u.id) ? '#f2b631' : affColor(affOf(u.side)) },
  }))]);
  // tulistamine
  const byId = new Map(v.units.map((u) => [u.id, u]));
  const shots: Feature[] = v.shots.flatMap((s) => {
    const a = byId.get(s.from), c = byId.get(s.to);
    return a && c ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: [ll(a.x, a.y), ll(c.x, c.y)] }, properties: { color: affColor(affOf(a.side)) } }] : [];
  });
  for (const d of v.drones) if (d.kind === 'fpv' && d.to) shots.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [ll(d.x, d.y), ll(d.to[0], d.to[1])] }, properties: { color: '#ff9d2e' } });
  for (const u of v.units) if (u.fire) shots.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [ll(u.x, u.y), ll(u.fire.x, u.fire.y)] }, properties: { color: '#ff9d2e' } });
  setData(map, 'shots', shots);
  setData(map, 'blasts', v.blasts.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: ll(s.x, s.y) }, properties: { eta: s.eta } })));
  setData(map, 'sounds', v.sounds.map((x) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: ll(x.x, x.y) }, properties: { text: t(x.kind === 'fire' ? 'heardFire' : 'heardEngine') } })));
  setData(map, 'smoke', v.smokes.map((s) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(ll(s.x, s.y), s.r)] }, properties: {} })));
  // valitud üksuste nähtavus- ja tuleulatus (valguse järgi)
  const ring = (u: UnitView, r: number, color: string): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(u.x, u.y), r, 64) }, properties: { color } });
  const ringed = selectedOrInfo();
  setData(map, 'rings', (ringed.length > 3 ? ringed.filter((u) => u.id === gameSel) : ringed).flatMap((u) => {
    const s = UNITS[u.type];
    return [ring(u, seeRange(s.vision, light, v.weather), '#ffffff'), ring(u, s.range, '#f2b631'), ...(s.minRange ? [ring(u, s.minRange, '#f2b631')] : [])];
  }));
  const objs: Feature[] = settings.show.objectives ? scn.objectives.flatMap((o) => {
    const c = v.control[o.id];
    const color = c ? affColor(affOf(c)) : '#111111';
    return [
      { type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(o.x, o.y), CONTROL_RADIUS) }, properties: { role: 'line', color, width: 3, dash: 1, sel: 0 } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: ll(o.x, o.y) }, properties: { role: 'label', color, text: `OBJ ${o.name}`, size: 14, sel: 0 } },
    ];
  }) : [];
  // oma poole ja ühised joonised plaanist ning leitud vastase kaitserajatised
  const known = new Map<string, Graphic>();
  for (const g of scn.graphics ?? []) if (v.all || g.color === v.side || g.color === 'k') known.set(g.id, g);
  for (const g of v.works) known.set(g.id, g);
  const drawings = [...known.values()].filter((g) => g.pts.length && settings.show[showKeyOf(g.gtype)]).flatMap((g) =>
    graphicToGeoJSON({ id: g.id, kind: 'graphic', layer: '', gtype: g.gtype as GraphicType, color: g.color, label: g.label, coords: g.pts.map((p) => ll(p[0], p[1])) }));
  const mine: Side[] = v.all && session.role.kind === 'admin' ? ['b', 'r'] : [v.side];
  const targets = settings.show.tasks ? fireMarks(mine.flatMap((x) => firesOf(scn, x)).filter((x) => !v.fired.includes(x.id)).map((x) => ({ name: x.name, to: ll(x.to[0], x.to[1]) }))) : [];
  setData(map, 'graphics', [...drawings, ...objs, ...targets, ...(settings.show.tasks ? missionMarks(v.units.flatMap((u) => (u.mission && !u.mission.done ? [{ kind: u.mission.kind, to: ll(...u.mission.to) }] : []))) : [])]);
  setData(map, 'area', [{ type: 'Feature', geometry: { type: 'LineString', coordinates: bboxRing(b) }, properties: {} }]);
  drawFog(light);
  renderLook();
  renderHud(light);
  renderRadio();
  renderTimeline();
}

/** Valitud oma üksused, või üksus, mille andmeid vaadatakse (vaatleja rollis). */
function selectedOrInfo(): UnitView[] {
  const v = state!.view;
  return v.units.filter((u) => (gameSet.has(u.id) || u.id === gameSel) && (u.side === v.side || v.all));
}

/** Nähtav ala üksuse kaupa: arvutatakse uuesti alles siis, kui üksus liigub teise ruutu või valgus muutub. */
const viewCache = new Map<string, { key: string; view: Viewshed }>();
let fogShown = '';
function drawFog(light: number) {
  if (!fogCanvas || !session || !state) return;
  const v = state.view, scn = session.scenario, cell = scn.terrain.cell;
  const own = v.all ? [] : v.units.filter((u) => u.side === v.side);
  const open = !!v.all || !!v.noFog;
  const areas = own.map((u) => {
    const r = Math.round(seeRange(UNITS[u.type].vision, light, v.weather) / 25) * 25;
    const key = `${scn.id}|${Math.floor(u.x / cell)}|${Math.floor(u.y / cell)}|${r}`;
    let c = viewCache.get(u.id);
    if (c?.key !== key) { c = { key, view: viewshed(scn.terrain, u.x, u.y, r) }; viewCache.set(u.id, c); }
    return c;
  });
  // luuredrooni all on kaart avatud
  const eyes = v.all ? [] : v.drones.filter((d) => d.side === v.side && d.kind === 'isr').map((d) => ({ x: Math.round(d.x / 25) * 25, y: Math.round(d.y / 25) * 25 }));
  const shown = open ? 'all' : [...areas.map((a) => a.key), ...eyes.map((d) => `${d.x}/${d.y}`)].join();
  if (shown === fogShown) return;
  fogShown = shown;
  const ctx = fogCanvas.getContext('2d')!;
  const kx = fogCanvas.width / scn.width, ky = fogCanvas.height / scn.height;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
  if (!open) {
    ctx.fillStyle = 'rgba(8,12,16,0.5)';
    ctx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    // järjestikused nähtavad ruudud ühe ribana
    for (const { view } of areas) for (let j = 0; j < view.h; j++) for (let i = 0; i < view.w; i++) {
      const from = i;
      while (i < view.w && view.data[j * view.w + i] !== HIDDEN && view.data[j * view.w + i] !== 255) i++;
      if (i > from) ctx.fillRect(Math.floor((view.cx + from) * cell * kx), Math.floor((view.cy + j) * cell * ky), Math.ceil((i - from) * cell * kx), Math.ceil(cell * ky));
    }
    for (const d of eyes) { ctx.beginPath(); ctx.ellipse(d.x * kx, d.y * ky, ISR_SEE * kx, ISR_SEE * ky, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  (map.getSource('fog') as any)?.play?.();
}

/** Silt kaardi kohal: kas ma olen selles mängus admin või mängija ja mida ma näen. Mängu ajal alati ees. */
function renderWho() {
  let el = document.getElementById('whoami');
  if (!session || session instanceof ReplaySession || session.tom?.phase === 'wait') { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'whoami'; $('map').appendChild(el); }
  const r = session.role, eye = state?.eye, adm = r.kind === 'admin';
  const sees = eye && mode === 'play' ? ` · ${t('youSee')}: ${t(`eye_${eye.vision}`)}${adm && eye.vision !== 'all' ? ` (${t(eye.side === 'b' ? 'sideB' : 'sideR')})` : ''}` : '';
  const text = (adm ? t('whoAdmin') : `${t(eye ? 'whoBoth' : 'whoPlayer')} · ${roleLabel(r)}`) + sees;
  el.className = adm ? 'adm' : r.kind === 'side' ? `p-${r.side}` : '';
  if (el.textContent !== text) el.textContent = text;
}
function renderHud(light: number) {
  let el = document.getElementById('hud');
  if (!el) { el = document.createElement('div'); el.id = 'hud'; el.className = 'hud'; $('map').appendChild(el); }
  const v = state!.view;
  const html = `<div>${clockAt(v.t)} <small>${esc(t(light > 0.95 ? 'day' : light > 0.05 ? 'dusk' : 'night'))}</small></div><div>${fmtTime(Math.max(0, v.duration - v.t))}${state!.paused ? ' · ' + esc(t('pause')) : ''}</div><div style="color:var(--blue)">${v.score.b}</div><div style="color:var(--red)">${v.score.r}</div><div>${state!.jumping ? '»' : `${state!.speed}×`}</div><div class="wx">${esc(weatherText(v.weather))}</div>`;
  if (el.innerHTML !== html) el.innerHTML = html;
}

// ---------------------------------------------------------------- mida siit näeb
/** Kust vaadatakse: üksus (vaade liigub temaga kaasa) või punkt kaardil. */
let look: { unit?: string; pt?: LngLat } | null = null;
/** Järgmine klõps kaardil valib vaatluskoha. */
let lookPicking = false;
let lookDir = 0, lookKey = '', lookImgKey = '', lookShare = 0;
/** Plaani maastik lahti pakituna, et seda iga joonistamisega uuesti ei loetaks. */
let planGrid: { key: string; grid: TerrainGrid } | null = null;
/** Mängualad, mille puuduvaid kõrgusi on juba proovitud laadida. */
const elevTried = new Set<string>();

const lookButton = () => `<button data-lookout class="${look ? 'on' : ''}">${eyeIcon}<span>${esc(t('look'))}</span></button>`;

/** Valitud üksus, mille kohalt tohib vaadata: plaanis iga kaardil olev märk, mängus ainult oma üksus. */
function lookUnit(): string | null {
  if (mode === 'plan') return store.find(selected)?.kind === 'symbol' ? selected : null;
  const v = state?.view, u = v?.units.find((x) => x.id === gameSel);
  return u && v && (u.side === v.side || v.all) ? u.id : null;
}

function openLook() {
  if (mode === 'plan' && !store.plan.area) return toast(t('needArea'));
  const id = lookUnit();
  if (isNarrow()) { togglePanel('left', false); togglePanel('right', false); }
  if (!id) { lookPicking = true; return toast(t('lookPickHelp')); }
  startLook({ unit: id });
}
function lookFrom(ll: LngLat) {
  const b = mode === 'play' ? session?.scenario.bbox : store.plan.area?.bbox;
  if (!b || ll[0] < b[0] || ll[0] > b[2] || ll[1] < b[1] || ll[1] > b[3]) return toast(t('lookOutside'));
  lookPicking = false;
  startLook({ pt: ll });
}
function startLook(from: NonNullable<typeof look>) {
  look = from; lookKey = lookImgKey = '';
  const at = lookout();
  if (!at) return closeLook();
  // alguses vaadatakse sinna, kuhu üksus liigub, muidu lähima eesmärgi või mänguala keskpaiga poole
  const aimAt = at.aim ?? [at.grid.w * at.grid.cell / 2, at.grid.h * at.grid.cell / 2];
  lookDir = Math.round(Math.atan2(aimAt[0] - at.x, at.y - aimAt[1]) / TURN) * TURN;
  void addElevation();
  if (mode === 'plan') renderPlanMap(); else renderGame();
  renderLeft();
  // kast katab kaardi alumise osa: vaatluskoht tuuakse selle kohale jääva kaardi keskele
  const box = document.getElementById('lookbox'), H = $('map').clientHeight;
  if (box && map.project(toLngLat(at.bbox, at.x, at.y)).y > box.offsetTop - 60) map.easeTo({ center: toLngLat(at.bbox, at.x, at.y), offset: [0, (box.offsetTop - H) / 2], duration: 400 });
}
function closeLook() {
  const was = look;
  look = null; lookPicking = false; lookKey = lookImgKey = '';
  renderLook();
  if (was) renderLeft();
}

/** Vanemal plaanil pole maapinna kõrgusi: need lisatakse esimesel vaatamisel, kui kasutaja tohib mänguala muuta. */
async function addElevation() {
  const area = store.plan.area;
  if (mode !== 'plan' || !area || area.terrain.elev || store.locked || !tiers().canWeather || elevTried.has(area.bbox.join())) return;
  elevTried.add(area.bbox.join());
  const elev = await loadElevation(area.bbox, area.terrain);
  if (!elev) return toast(t('noElev'));
  if (store.plan.area?.bbox.join() !== area.bbox.join() || store.locked) return;
  const terrain = encodeTerrain({ ...decodeTerrain(area.terrain), elev });
  store.live((p) => { p.area = { ...p.area!, terrain }; });
}

/** Vaatleja andmed plaanist või mängust. Märkide seas on ainult see, mis on sellele kasutajale kaardil näha. */
function lookout(): (Lookout & { bbox: [number, number, number, number]; aim?: Pt }) | null {
  if (!look) return null;
  const near = (x: number, y: number, list: { x: number; y: number }[]): Pt | undefined => {
    const o = [...list].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return o && Math.hypot(o.x - x, o.y - y) > 50 ? [o.x, o.y] : undefined;
  };
  if (mode === 'play') {
    if (!session || !state) return null;
    const v = state.view, sc = session.scenario, u = look.unit ? v.units.find((x) => x.id === look!.unit) : undefined;
    if (look.unit && !u) return null;
    const [x, y] = u ? [u.x, u.y] : toLocal(sc.bbox, look.pt![0], look.pt![1]);
    const marks = [
      ...v.units.filter((k) => k !== u).map((k) => ({ x: k.x, y: k.y, name: (k.side === v.side || v.all ? k.name : '') || t(`ut_${k.type}`), color: affColor(affOf(k.side)) })),
      ...v.contacts.map((c) => ({ x: c.x, y: c.y, name: `${t(`ut_${c.type}`)}?`, color: affColor(affOf(otherSide(v.side))) })),
      ...sc.objectives.map((o) => ({ x: o.x, y: o.y, name: `OBJ ${o.name}`, color: '#f2b631' })),
    ];
    return { bbox: sc.bbox, grid: sc.terrain, x, y, name: u ? u.name || t(`ut_${u.type}`) : t('lookPoint'), vision: UNITS[u?.type ?? 'inf'].vision, light: lightAt(sc, v.t), weather: v.weather, smokes: v.smokes,
      marks, aim: u?.path?.at(-1) ?? near(x, y, sc.objectives) };
  }
  const p = store.plan, f = look.unit ? store.find(look.unit) : null;
  if (!p.area || (look.unit && f?.kind !== 'symbol')) return null;
  const bbox = p.area.bbox, pos = f?.kind === 'symbol' ? f.pos : look.pt!, type = f?.kind === 'symbol' ? gameTypeOf(f) : null;
  if (pos[0] < bbox[0] || pos[0] > bbox[2] || pos[1] < bbox[1] || pos[1] > bbox[3]) return null;
  const key = p.area.terrain.rle.length + p.area.terrain.rle.slice(0, 60) + (p.area.terrain.elev?.length ?? 0) + bbox.join();
  if (planGrid?.key !== key) planGrid = { key, grid: decodeTerrain(p.area.terrain) };
  const at = (ll: LngLat) => { const [x, y] = toLocal(bbox, ll[0], ll[1]); return { x, y }; };
  const { x, y } = at(pos);
  const vis = p.features.filter((k) => layerVisible(k.layer) && !(k.kind === 'symbol' && k.reserve));
  const objs = vis.flatMap((k) => (k.kind === 'graphic' && k.gtype === 'objective' && k.coords.length ? [{ ...at([0, 1].map((i) => k.coords.reduce((n, c) => n + c[i] / k.coords.length, 0)) as LngLat), name: `OBJ ${k.label}`, color: '#f2b631' }] : []));
  const nameOfSymbol = (k: SymbolFeature) => [k.designation, k.app6 ? '' : nameOf(entry(k.key))].filter(Boolean).join(' ');
  return { bbox, grid: planGrid.grid, x, y, name: (f?.kind === 'symbol' && nameOfSymbol(f)) || t('lookPoint'), vision: UNITS[type ?? 'inf'].vision, light: lightAt(planLight(p), 0),
    // juhuslikku ilma enne mängu algust ei tea, siis arvestatakse selge ilmaga
    weather: p.weatherMode === 'random' ? CLEAR : parseWeather(p.weather), smokes: [],
    marks: [...vis.flatMap((k) => (k.kind === 'symbol' && k !== f ? [{ ...at(k.pos), name: nameOfSymbol(k), color: affColor(k.aff) }] : [])), ...objs],
    aim: f?.kind === 'symbol' && f.route.length ? toLocal(bbox, ...f.route.at(-1)!) : near(x, y, objs) };
}

/** Nähtav ala kaardil, vaate suund ja kast. Arvutatakse uuesti ainult siis, kui midagi olulist muutus. */
function renderLook() {
  if (!map.getSource('look')) return;
  // teise üksuse valimisel läheb vaade selle juurde
  const id = look?.unit ? lookUnit() : null;
  if (look && id) look.unit = id;
  const o = lookout();
  let box = document.getElementById('lookbox');
  document.body.classList.toggle('looking', !!o);
  document.getElementById('mbLook')?.classList.toggle('on', !!o);
  if (map.getLayer('fog')) map.setLayoutProperty('fog', 'visibility', o ? 'none' : 'visible');
  if (!o) {
    look = null; box?.remove(); setData(map, 'look', []);
    if (map.getLayer('lookimg')) map.removeLayer('lookimg');
    if (map.getSource('lookimg')) map.removeSource('lookimg');
    return;
  }
  const c = o.grid.cell, r25 = (v: number) => Math.round(v / 25);
  const imgKey = [o.bbox, o.grid.elev ? 1 : 0, Math.floor(o.x / c), Math.floor(o.y / c), o.vision, o.light.toFixed(2), JSON.stringify(o.weather), o.smokes.map((s) => `${r25(s.x)}/${r25(s.y)}`)].join('|');
  const key = [imgKey, lookDir, o.name, lang(), $('map').clientWidth, o.marks.map((m) => `${r25(m.x)}/${r25(m.y)}/${m.name}`)].join('|');
  if (key === lookKey) return;
  lookKey = key;
  const ll = (x: number, y: number) => toLngLat(o.bbox, x, y);
  if (imgKey !== lookImgKey) {
    lookImgKey = imgKey;
    const v = lookArea(o), [w, n] = ll(v.cx * c, v.cy * c), [e, s] = ll((v.cx + v.w) * c, (v.cy + v.h) * c);
    lookShare = seenShare(v);
    const img = { url: areaImage(v), coordinates: [[w, n], [e, n], [e, s], [w, s]] as [LngLat, LngLat, LngLat, LngLat] };
    const src = map.getSource('lookimg') as ImageSource | undefined;
    if (src) src.updateImage(img);
    else {
      map.addSource('lookimg', { type: 'image', ...img });
      map.addLayer({ id: 'lookimg', type: 'raster', source: 'lookimg', paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } }, 'area-line');
    }
  }
  const ray = (a: number): Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [ll(o.x, o.y), ll(o.x + Math.sin(a) * 500, o.y - Math.cos(a) * 500)] } });
  setData(map, 'look', [ray(lookDir - FOV / 2), ray(lookDir + FOV / 2), { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: ll(o.x, o.y) } }]);
  if (!box) {
    box = document.createElement('div');
    box.id = 'lookbox';
    box.onclick = (ev) => {
      const k = (ev.target as HTMLElement).closest<HTMLElement>('[data-look]')?.dataset.look;
      if (k === 'close') return closeLook();
      if (k === 'pick') { lookPicking = true; return toast(t('lookPickHelp')); }
      if (k) { lookDir += k === 'left' ? -TURN : TURN; renderLook(); }
    };
    $('map').appendChild(box);
  }
  morph(box, lookBoxHtml(o, lookDir, lookShare, esc));
  drawSketch(box.querySelector('canvas')!, o, lookDir);
}
$('left').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-lookout]')) { if (look) closeLook(); else openLook(); } });
window.addEventListener('resize', () => renderLook());

// ---------------------------------------------------------------- paneelid ja märkide suurus kaardil
/** Küljemenüü liigub servast sisse ja välja. Väikesel ekraanil on menüüd kaardi peal ja lahti on korraga üks. */
function togglePanel(side: 'left' | 'right', open = document.body.classList.contains(`hide-${side}`)) {
  document.body.classList.toggle(`hide-${side}`, !open);
  if (open && isNarrow()) document.body.classList.add(`hide-${side === 'left' ? 'right' : 'left'}`);
  renderHandles();
}
/** Sang menüü serval: klõps avab, klõps sulgeb. Laial ekraanil jääb valik kasutaja kontole meelde. */
function renderHandles() {
  for (const side of ['left', 'right'] as const) {
    let b = document.getElementById(`h_${side}`) as HTMLButtonElement | null;
    if (!b) {
      b = document.createElement('button');
      b.id = `h_${side}`; b.className = `handle side ${side}`;
      b.setAttribute('aria-controls', side);
      b.onclick = () => {
        togglePanel(side);
        if (isNarrow()) return;
        ui.hidden = (['left', 'right'] as const).filter((x) => document.body.classList.contains(`hide-${x}`));
        saveSettings(settings);
      };
      $('app').appendChild(b);
    }
    b.title = t(side === 'left' ? 'toggleLeft' : 'toggleRight');
    b.setAttribute('aria-expanded', String(!document.body.classList.contains(`hide-${side}`)));
    b.innerHTML = `<i></i><span>${esc(t(side === 'left' ? 'handleLeft' : 'handleRight'))}</span>`;
  }
}
/** Laial ekraanil salvestatud olek, väikesel jääb esimesena näha kaart (planeerimisel ka vasak menüü). */
function placePanels() {
  for (const s of ['right', 'left'] as const) togglePanel(s, isNarrow() ? s === 'left' && mode === 'plan' : !ui.hidden.includes(s));
}
function renderMapButtons() {
  let el = document.getElementById('mapBtns');
  if (!el) { el = document.createElement('div'); el.id = 'mapBtns'; $('app').appendChild(el); }
  const b = (id: string, label: Key, text: string) => `<button id="${id}" title="${esc(t(label))}" aria-label="${esc(t(label))}">${text}</button>`;
  el.innerHTML = b('mbSmall', 'smaller', 'A−') + b('mbBig', 'larger', 'A+') + b('mbLook', 'look', eyeIcon) + b('mb3d', 'relief', '3D');
  $('mb3d').classList.toggle('on', settings.relief);
  $('mb3d').onclick = () => { settings.relief = !settings.relief; saveSettings(settings); applyRelief(map, settings, true); renderMapButtons(); if (settings.relief) toast(t('reliefHelp')); if (document.getElementById('rb_config')) renderRight(); };
  $('mbLook').onclick = () => (look || lookPicking ? closeLook() : openLook());
  const size = (d: number) => () => {
    settings.symbolSize = Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(settings.symbolSize * d)));
    saveSettings(settings);
    renderPlanMap(); renderGame();
    if (document.getElementById('rb_config')) renderRight();
  };
  $('mbSmall').onclick = size(1 / 1.15); $('mbBig').onclick = size(1.15);
}
// ekraani kitsaks muutudes (või väikesel ekraanil alustades) jääb esimesena näha kaart
let wasNarrow = false;
function fitPanels() {
  if (isNarrow() !== wasNarrow) placePanels();
  wasNarrow = isNarrow();
}
window.addEventListener('resize', fitPanels);
wasNarrow = isNarrow();
placePanels();

// ---------------------------------------------------------------- käivitus
function renderAll() {
  renderTop(); renderLeft(); renderFlyout(); renderRight(); renderMapButtons(); renderHandles(); renderTimeline();
  if (mode === 'plan') renderPlanMap(); else renderGame();
  renderTerrainOverlay(); renderTomBar(); renderScrub();
}

store.onChange(() => {
  if (mode !== 'plan') return;
  renderPlanMap(); renderTerrainOverlay();
  if (!drag) { renderLeft(); renderRight(); renderTop(); renderTimeline(); }
});

map.on('load', () => {
  refreshGrid = initMgrsGrid(map, () => settings.mgrs, 'night');
  const b = store.plan.area?.bbox;
  if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 0 });
  applyRelief(map, settings, settings.relief);
  renderAll();
});
renderAll();
// Sisselogimine ja rolli valik katavad äpi, kuni kasutaja on sisse loginud ja rolli valinud.
startAccount(() => { renderAll(); void afterRole().then(ownMaps); });

/** Enda kaardid serverist: lisatakse aluskaartide valikusse ja kõrgusmudel 3D-vaatesse. */
async function ownMaps() {
  if (!map.loaded()) await new Promise((r) => map.once('idle', r));
  if (await loadOwnMaps(map)) applyBasemap(map, settings);
  applyRelief(map, settings, settings.relief && map.getPitch() < 1);
  if (document.getElementById('rb_config')) renderRight();
}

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

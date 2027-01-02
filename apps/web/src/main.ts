import { info, initHelp } from './help';
import { guideHtml, guideWhere, type GuideCtx, type Where } from './guide';
import { initMgrsGrid } from './mgrsgrid';
import { kitTableHtml } from './kitview';
import { ENEMY_ARROWS, OWN_ARROWS, arrowIcon, strikeName } from './quickbar';
import { pickMark } from './firemark';
import { LayerPicker } from './layerpicker';
import { Kiled } from './kiled';
import { PlaceSearch } from './placesearch';
import './style.css';
import type { Feature } from 'geojson';
import type { GeoJSONSource, MapMouseEvent, MapTouchEvent } from 'maplibre-gl';
import * as mgrs from 'mgrs';
import {
  canBag, slide, AI_LEVELS, AI_MODES, type AiMode, isSideMark, antiTank, gunFactor, seesMark, sumKits, CONTROL_RADIUS, DOCTRINES, DRONE_RANGE, FORCES, ISR_SEE, JUMP_MINUTES, MAX_DRONES, MODES, PINNED, SPEEDS, UNITS, specOf, fireRange, parseArms, clockMin, applyEnemy, isEnemyKey, isSheetKey, parseEnemy, parseTactic, sheetOf, withGo, decodeTerrain, encodeTerrain, digLeft, digMinutes, firesOf, briefEmpty, copyBrief, canEmulate, emulate, SOLVE_TO, emptyBrief, gameDate, parseDate, parseSched, SCHED_KEYS, tierSide, isWork, CLEAR, lightAt, localMin, men, parseWeather, otherSide, parseDigMin, parseDrones, seeRange, tiersOf, toLngLat, toLocal, tomPlanning,
  type AiLevel, type BBox, type Shell, type BriefTier, type PointId, type DigLevel, type Doctrine, type OrgNode, type SchemeKey, type Tactic, type GameEvent, type Graphic, type Mode, type Pt, type Role, type Roe, type Side, type UnitType, type UnitView, type Vision, type TerrainGrid,
  MISSION_KINDS, orderFor, postOf, commandNode, squadOf, PART_ORDERS, HEAR, type SideView, POST_RADIUS, MILS, milsRad, milsTo, crewOf, type Formation, partSlots, rootOf, type MissionKind, type Order, type Stance, lineTime,
} from '@tkm/engine';
import { LANGS, lang, setLang, t, type Key } from './i18n';
import { armsHtml, armsToggle } from './armsview';
import {
  BRANCHES, CATALOG, ECHELONS, ROLES, type CatalogEntry, app6Sidc, entry, loadApp6, nameOf, sidcFor, symbolImage, symbolSvg, unitSidc,
  type Aff, type RoleKey,
} from './symbols';
import {
  GRAPHIC_TYPES, WORK_GRAPHICS, PlanStore, areaTerrain, onArea, isArea, maxPoints, minPoints, emptyPlan, uid, validatePlan,
  type GraphicFeature, type GraphicType, type LngLat, type Plan, type SymbolFeature,
  type GameArea,
} from './plan';
import {
  DEFAULT_SETTINGS, REL_KEYS, SIZE_MAX, SIZE_MIN, loadSettings, onSettingsSave, parseSettings, saveSettings, sizeFor, manSize, partSize, ALL_MEN_ZOOM, splitUnit,
  type RelKey,
} from './settings';
import { ownScope, renderShowMenus } from './showmenu';
import { foeArrows, toggleFoeStart, type FoeStart } from './foestart';
import { battleRow, emptyMenu, graphicMenu, groupRow, matesRow, planGroupMenu, stageRow, planUnitMenu, playUnitMenu, unitMenuFrame, type MenuTab } from './unitmenu';
import { areaHandles, areaLine, areaSize, boxOf, dragArea, edgeAt, outside, settleArea, tooSmall, type AreaHandle, type Shape } from './areabox';
import { canBend, canDrop, graphicHandles, mergesWith } from './bend';
import { tagNear } from './unittag';
import { renderCompass, type CompassInfo } from './compass';
import { renderEventLog } from './eventlog';
import { bubbleImage, placeNoise, playNoises, wakeAudio, type Noise, type NoiseKind } from './sounds';
import { renderAnalysis, type AnalysisKey, type Situation } from './analysis';
import { nextQuick, quickFrame, quickPlanHtml, quickPlayHtml, type QuickRows } from './quickbar';
import { openOrgEditor } from './orgedit';
import { pickRole, roleBarHtml, roleLine } from './rolepick';
import { enemySheet, loadEnemies, ownTactics } from './enemyedit';
import { openLink } from './link';
import { assistUrgent, renderAssist, type AssistState } from './adviser';
import { battleTodo, planTips, planTodo, tomTodo } from './nextstep';
import { applyRelief, loadOwnMaps } from './relief';
import { createSky, skyText } from './sky';
import { anyPin, pairScroll, panelClick, sectionsHtml, type Section } from './panels';
import {
  applyButton, applyField, briefOf, briefReadHtml, coordinationHtml, copyBarHtml, environmentHtml, filledFields, firesHtml, hasPoint, higherOf, higherPointHtml, intentHtml, mainField, orderTextHtml, ownBarHtml, newFire, planLight, pointHtml, pts, sideUnits, solutionHtml, tasksHtml, textFields,
  hhmm, triggerText, weatherText, type CopyBar, type Tiers,
} from './orderbook';
import { higherHtml, higherTag } from './higher';
import { markDone, pageBlocks, pageHtml, pageText, pageTitle, printPage } from './orderpage';
import { estMarks, estUnits, middle, timeField, upEstimate, upMarks, upUnits, upMenuParts, whenInput } from './upmap';
import { openOrderLog, type Book, type OrderQuery } from './orderlog';
import { sheetHtml, type SheetKind } from './sheets';
import { timeLines } from './timelines';
import { loadOrder, phaseLines, samePts, storeOrder, type OrderClip } from './orderclip';
import { timelineHtml } from './timeline';
import { areaWaitHtml, arrangeGroup, arrangedText, frontMark, keepShape, matesOf, placeStructure, placeTemplate, structureHtml, structureOptions, structureShown, waitsArea, withCrewRides } from './group';
import { shortName } from './orgpic';
import { countUse, frequent, type FreqTab } from './freqsym';
import { Picker, adding, farEnough, inside } from './picker';
import { DirRing, type RingKind, type RingState } from './dirring';
import { actsHtml, watchAskHtml, watchBoxHtml } from './watch';
import { copyText, isWatchCode, formHtml as newGameHtml, gamesHtml, joinCodeHtml, loadView, saveView, type Draft as GameDraft, type JoinGame, type PlanRow } from './newgame';
import { DraftSync, type Link } from './draft';
import { baseOf, getBases, freeName, markSaved, planNameOf, renamed, retitle, nextName, saveState, setBases } from './saved';
import { estimateHtml, estimated, foeAff, foeReal, ownAff, realHtml } from './estimate';
import { givenNow, canChange, canEdit, canPlace, canSetUp, concealed, sideNow, canSaveOp, composeOp, listOps, openOp, ownerOf, publishOp, saveSide, sidePayload, type OpenGame, type OpMeta } from './ops';
import type { OpLink } from './plan';
import { boardHtml } from './board';
import { columnFeatures, forceFeatures, forcePick, forcesHtml, seatsText, type SavedTemplate } from './forces';
import { SAMPLE_BBOX, clampPos, leftNow, samplePlan, tomSectionHtml, tomSettingsHtml, tomWaitHtml } from './tom';
import { eyeHtml, fixHtml, snapHtml, snapsHtml, visionHtml, visionSelect, type Snap } from './admin';
import { attachHtml, nodeSymbols, sitSideHtml, spareNodes, type SitSide } from './situation';
import { oddsChange, oddsHtml } from './oddsview';
import { echelonName } from './rood';
import { presetPlan, presetsHtml } from './presets';
import { Linger, actionFeatures, actionsOf, groupActions } from './actionmarks';
import { countdown, elapsed, passed, prepAct, prepLeft, remember, resume, type PrepAct } from './planclock';
import { overHtml, trimReports } from './endex';
import { ReplaySession, commandHtml, compareHtml, damageListHtml, loadReplay, ordersLogHtml, planStepsHtml, scrubHtml, watchHtml, type Who } from './aar';
import { centreUnits, manImage, metersPerPixel, moveArrow, watchArrow } from './soldierview';
import { heapUnits, mergeUnits, tierOf, tiersAt, type ShowKey } from './aggregate';
import { ZoomLevel, fromSelect, xText, zoomToX } from './zoomlevel';
import { pushApart } from './declutter';
import { ammoNote, supplyHtml, supplyLines, supplyNote, supplyOf } from './supply';
import { TASKS, isTask, task, taskSvg } from './tasks';
import { ORDERS, ORDER_GROUPS, canAim, canFireAt, SHELL_NAME, isFireAim, keyLabel, orderEnabled, type Aim, type OrderContext } from './orders';
import { morph } from './morph';
import { damageHtml, reportLevel, reportText } from './reports';
import { COLORS, EST_COLORS, bboxRing, graphicToGeoJSON, isArrow } from './geometry';
import { hardCanvas } from './hardground';
import { moverOf, passCanvas, passProbe, renderPassBox, type PassArea, type PassState } from './passability';
import { isObstacle } from './plan';
import { applyBasemap, circle, createMap, ensureImage, miniMap, setData, setLight } from './mapview';
import type { MiniData } from './mapview';
import { gameList } from './gamelist';
import { BASEMAPS, OVERLAYS } from './maplayers';
import { loadElevation } from './elevation';
import { FogLayer, GridLayer } from './gridlayer';
import { FOV, TURN, areaGrid, drawSketch, eyeIcon, lookArea, lookBoxHtml, seenShare, type Lookout } from './lookout';
import { MAX_AREA_M, scanTerrain, terrainCanvas } from './terrainScan';
import {
  planFromScenario,
  GAME_KEY, LocalSession, NetSession, gameTypeOf, gameUnits, scenarioFromPlan, type Peers, type Session, type StateMsg, type TomEvent,
  type NewGame,
} from './session';
import {
  api, currentRole, currentUser, errText, leaveGuest, logout, orgNodes, orgOptions, roleLabel, setOrg, setRole, describe, showLobby, sideOfRole, startAccount, showWatchLobby,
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
  settings.bases = v.bases; settings.overlays = v.overlays; settings.opacity = v.opacity; settings.mgrs = v.mgrs; const more = v.analysis.some((k) => k.startsWith('foe') && !settings.analysis.includes(k)); settings.analysis = v.analysis; settings.showTerrain = v.showTerrain; settings.pass = v.pass; refreshGrid();
  saveSettings(settings); applyBasemap(map, settings); renderPlanMap(); renderGame(); renderTerrainOverlay();
  layerPicker.render();
  if (more && !situation()?.foes.length) toast(t('an_noFoe'));
}, (v) => { settings.opacity = v.opacity; applyBasemap(map, settings); });
map.addControl(layerPicker, 'top-right');
/** Kasutaja oma kaardikiled: ainult selles brauseris, plaani ega serverisse need ei lähe. */
const kiled = new Kiled(map, (s) => toast(s));
layerPicker.extra = kiled; kiled.render = () => layerPicker.render(); kiled.close = () => layerPicker.close();
/** Suumi näit (0,25x, 1x, 2x …) suuminuppude kõrval ja tasemete aken selle taga. */
const zoomLevel = new ZoomLevel(() => settings, () => { saveSettings(settings); drawShowMenus(); renderPlanMap(); renderGame(); if (document.getElementById('rb_config')) renderRight(); });
map.addControl(zoomLevel, 'top-right');
/** Koha ja aadressi otsing kihtide nupust vasakul. */
map.addControl(new PlaceSearch(), 'top-right');

type Tool = 'select' | 'force' | 'area' | 'symbol' | 'route' | 'delete' | `g:${GraphicType}`;
let mode: 'plan' | 'play' = 'plan';
let tool: Tool = 'select';
let selected: string | null = null;
const ui = settings.ui;
/** Kelle käsku admin parajasti kirjutab. */
let briefSide: Side = 'b';
/** Enda plaanis (ilma ühise mänguta) saab kirjutada mõlemat kihti: kas praegu on lahti enda plaan või kõrgema üksuse käsk. */
const briefOwn: Record<Side, boolean | null> = { b: null, r: null };
/** Kaardile joonistatava ala nimi (koondtuleala). */
let drawLabel = '';
/** Joonistatakse vastase tegevust (teise poole värviga). */
let drawFoe = false;
/** Joonistatav märk on ülevalt määratud (menüü D2.6) või oma poole vastase analüüs (D1.1b ja D1.1c). */
let drawUp = false;
let drawEst = false;
/** Järgmine tingmärk on oletatav vastase üksus (menüü D1.1b). */
let drawEstSym = false;
/** Järgmine tingmärk läheb kõrgema ülema käsu juurde (menüü B1.2 ja B1.3); `upNode` on struktuurist valitud üksus. */
let drawUpSym: 'own' | 'foe' | null = null, upNode: OrgNode | null = null;
/** Märge, mille saab kõik B osas tehtu: mängijast 1 aste kõrgem ülem. Mängu juhil märget ei ole. */
const byNow = (): string | undefined => { const r = session?.role ?? currentRole(); return r?.kind === 'side' ? higherTag(orgNodes(), r) : undefined; };
const upFields = () => { const by = byNow(); return { up: true as const, ...(by ? { by } : {}) }; };
/** Järgmise etapijoone aeg (väli „Aeg“). */
let drawWhen = '';
/** Tuleülesanne, mille sihtkohta kaardil oodatakse ('new' = uus). */
let placing: string | null = null;
/** Kaardil valitud tuleülesanne: selle vorm on menüüs esile tõstetud ja sihtkohta saab lohistada. */
let selFire: string | null = null;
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
/** Pooleli mänguala joonistamine: kas valitud struktuuriüksused lähevad kaardile ja mis avaneb pärast. */
let areaDraw: { place: boolean; back?: () => void } = { place: false };
/** Kas mänguala käepidemed on näha, ja venitatav või alles loetav ala, mis pole veel plaanis. */
let areaSel = false, areaBox: Shape | null = null, areaDrag: { h: AreaHandle; moved: boolean; start: Shape; from: LngLat; px: { x: number; y: number } } | null = null;
let busy = '';
/** Avab menüü osa (ka alammenüü korral tuleb nimetada mõlemad). */
function openSec(...ids: string[]) { for (const id of ids) if (!ui.open.includes(id)) ui.open.push(id); }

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
/** Valitud jao osa ja missioon (üksuse menüüst kaardil), millele näidatakse sihtkohta. */
let part: { id: string; root: string; slots: number[] } | null = null;
/** Üksikvõitleja, keda kõige lähemal suumil eraldi juhitakse. */
let man: { id: string; slot: number } | null = null;
let missionAim: MissionKind | null = null;
let peers: Peers = { b: 0, r: 0, a: 0 };
/** Kas teisel poolel on keegi (mängu looja ootab teist mängijat). */
const peerConnected = () => !session || session.role.kind === 'admin' || peers.ai !== undefined || session instanceof LocalSession || peers[session.side === 'b' ? 'r' : 'b'] > 0;

// ---------------------------------------------------------------- abi
function toast(text: string) {
  const el = $('toast');
  el.textContent = text;
  el.style.display = 'block';
  // avatud akna (dialog) kohale: muidu jääks teade akna taha peitu
  if (el.showPopover) { el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); }
  clearTimeout((toast as any).t);
  (toast as any).t = setTimeout(() => (el.style.display = 'none'), 3500);
}
/** Kui kaua mäng on kestnud: minutid ja sekundid, tunni täitudes ka tunnid. */
const fmtTime = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : String(Math.floor(s / 60)).padStart(2, '0')) + `:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const toMgrs = (p: LngLat) => { try { return mgrs.forward(p, 5).replace(/^(\d+[A-Z])([A-Z]{2})(\d{5})(\d{5})$/, '$1 $2 $3 $4'); } catch { return ''; } };
const fromMgrs = (s: string): LngLat | null => { try { const p = mgrs.toPoint(s.replace(/\s+/g, '')); return [p[0], p[1]]; } catch { return null; } };
const affColor = (a: Aff) => (a === 'F' ? COLORS.b : a === 'H' ? COLORS.r : '#2a9d3a');
const layerVisible = (id: string) => store.plan.layers.find((l) => l.id === id)?.visible !== false;
const isNarrow = () => window.innerWidth <= 900;
const graphicName = (g: GraphicType) => { const k = task(g); return k ? nameOf(k) : t(('g_' + g) as Key); };
/** Joonise liigi nimi selle järgi, kelle oma joonis on. Mängu juhi jaoks on teise poole tegelik löök lihtsalt „Pealöök“. */
const graphicTitle = (g: GraphicType, f: GraphicFeature) => strikeName(g, f.est ? (f.est === planSide() ? 'foe' : 'any') : f.color === planSide() ? 'own' : 'any') ?? graphicName(g);
const showKeyOf = (gtype: string): ShowKey => (isWork(gtype) ? 'works' : isTask(gtype) ? 'tasks' : gtype === 'objective' ? 'objectives' : 'graphics');

/** Kas joonis on näha: vastase värviga joonised käivad vastase linnukeste järgi. */
const shows = (gtype: string, color: string, side: Side) => { const k = showKeyOf(gtype); return color === otherSide(side) && k !== 'objectives' && k !== 'sky' ? settings.showE[k] : settings.show[k]; };

const workSvg = (inner: string) => `<svg width="74" height="40" viewBox="0 0 74 40" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">${inner}</svg>`;
const WORK_SVG: Record<(typeof WORK_GRAPHICS)[number], string> = {
  trench: workSvg('<path d="M6 26h62M14 26v-8M26 26v-8M38 26v-8M50 26v-8M62 26v-8"/>'),
  bunker: workSvg('<rect x="25" y="9" width="24" height="22" fill="currentColor" fill-opacity=".5"/>'),
  strongpoint: workSvg('<rect x="17" y="10" width="40" height="20"/><path d="M25 10V4M37 10V4M49 10V4M25 30v6M37 30v6M49 30v6M17 20h-6M57 20h6"/>'),
  wire: workSvg('<path d="M6 20h62M14 15l9 10M23 15l-9 10M33 15l9 10M42 15l-9 10M52 15l9 10M61 15l-9 10"/>'),
  atditch: workSvg('<path d="M6 28h62M10 28l7-12 7 12M28 28l7-12 7 12M46 28l7-12 7 12"/>'),
  minefield: workSvg('<rect x="9" y="8" width="56" height="24" stroke-dasharray="5 3"/><g fill="currentColor"><circle cx="23" cy="20" r="3.5"/><circle cx="37" cy="20" r="3.5"/><circle cx="51" cy="20" r="3.5"/></g>'),
};

/** Tööriista joonikoon nupu teksti värviga. */
const line = (d: string) => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  select: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 2l9 6-4 1 2 5-2 1-2-5-3 3z" fill="currentColor"/></svg>',
  route: line('<path d="M3 13c0-5 9-3 9-8"/><path d="M9.5 6.5 12 3.5l2.5 3"/><circle cx="3" cy="13" r="1"/>'),
  del: line('<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 8.5h5.600l.7-8.5"/>'),
  undo: line('<path d="M6 3 3 6l3 3"/><path d="M3 6h6a3.5 3.5 0 0 1 0 7H6"/>'),
  redo: line('<path d="m10 3 3 3-3 3"/><path d="M13 6H7a3.5 3.5 0 0 0 0 7h3"/>'),
  area: line('<rect x="2.5" y="3.5" width="11" height="9" stroke-dasharray="2.5 1.800"/>'),
  text: line('<path d="M3.5 5V3.5h9V5M8 3.5v9M6.5 12.5h3"/>'),
};

// ---------------------------------------------------------------- ülemine riba
// --- Kella väli: planeerimisel etapi tagasilugemine, lahingus kulunud aeg ja mängu kellaaeg. Klõps näitab kohalikku aega ---
// Kohaliku aja valik ei jää meelde: lehte avades või etappi alustades on alati näha õige kell.
let realClock = false;
/** Mida taevas näidata: mängus mängu kell ja ilm, planeerimisel algusaeg. Enne TOM-i kella ja juhusliku ilma puhul pole vastav osa veel teada. */
const sky = createSky(map, $('map'), () => {
  if (!settings.show.sky || session?.tom?.phase === 'wait') return null;
  if (mode === 'play') return session && state ? { sc: session.scenario, t: state.view.t, cloud: state.view.weather.cloud } : null;
  return { sc: planLight(store.plan), t: 0, cloud: store.plan.weatherMode === 'random' ? 0 : store.plan.weather.cloud };
});
/** Mida kell praegu näitab: silt, aeg ja kas aeg on üle läinud. */
function clockNow(): { html: string; late: boolean } {
  const say = (label: string, time: string) => `<small>${esc(label)}</small> <b>${time}</b>`;
  if (realClock) return { html: say(t('clockReal'), hhmm(localMin())), late: false };
  if (mode === 'play') return { html: session && state ? `${say(t('hudElapsed'), elapsed(state.view.t))} ${say(t('hudClock'), clockAt(state.view.t))}` : say(t('hudElapsed'), '--:--'), late: false };
  const s = session?.tom, left = s ? leftNow(s) : prepLeft(store.plan), c = countdown(left);
  const stage = s ? s.phase === 'plan' : store.plan.prep?.stage === 'plan', still = s ? s.paused && s.phase !== 'wait' : !!store.plan.prep && !store.plan.prep.run;
  return { html: `${say(t(stage ? 'clkPlan' : 'clkThink'), c.text)}${still ? ` <small>${esc(t('pause'))}</small>` : ''}`, late: c.late };
}
/** Kas läbi saanud mängu saab kerida: salvestis on serveris ja külaline seda avada ei saa. */
const canRewind = () => session instanceof ReplaySession || (session instanceof NetSession && !!state?.view.over && !currentUser()?.guest && !session.observer);
/**
 * Lahingu ajal kella kõrval: paus, aeglasemalt, praegune kiirus, kiiremini ja ENDEX (Markko 2026-12-30). Kui mäng on läbi,
 * kerivad samad nupud mängu tagasi ja edasi. i-täht selgitab mõlemat.
 */
function speedCtl(): string {
  if (!session || !state) return '';
  const b = (attr: string, text: string, title: string, on: boolean) => `<button ${attr} title="${esc(title)}" aria-label="${esc(title)}" ${on ? '' : 'disabled'}>${text}</button>`;
  const help = info('clockrun', t('runHelpT'));
  if (session instanceof ReplaySession || state.view.over) {
    if (!canRewind()) return againBtns() + help;
    const still = !(session instanceof ReplaySession) || state.paused;
    return b('data-rw="play"', still ? '▶' : '❚❚', t(still ? 'aarPlay' : 'pause'), true)
      + b('data-rw="-1"', '◀◀', t('rwBack'), true) + `<b class="spd">1 min</b>` + b('data-rw="1"', '▶▶', t('rwOn'), true) + againBtns() + help;
  }
  const i = SPEEDS.indexOf(state.speed), now = `${state.speed.toLocaleString(lang() === 'en' ? 'en' : 'et')}×`, host = session.isHost;
  return b('data-run="pause"', state.paused ? '▶' : '❚❚', t(state.paused ? 'resume' : 'pause'), canPause())
    + b(`data-run="${SPEEDS[i - 1]}"`, '◀◀', t('slower'), host && i > 0) + `<b class="spd" title="${esc(t(host ? 'speed' : 'speedHost'))}">${now}</b>` + b(`data-run="${SPEEDS[i + 1]}"`, '▶▶', t('faster'), host && i < SPEEDS.length - 1)
    + (canEnd() ? endexBtn() : '') + help;
}
const endexBtn = () => `<button data-endex class="${endSure ? 'sure' : ''}" title="${esc(t('endexH'))}">${endSure ? esc(t('endexSure')) : 'ENDEX'}</button>`;
document.addEventListener('click', (e) => {
  const d = (e.target as HTMLElement).closest?.<HTMLElement>('[data-run],[data-rw],[data-endex],[data-again]')?.dataset;
  if (!d || mode !== 'play') return;
  if (d.run) session?.control(d.run === 'pause' ? { paused: !state?.paused } : { speed: +d.run });
  if (d.rw) void rewind(d.rw);
  if (d.endex !== undefined) askEnd();
  if (d.again) void (d.again === 'plan' ? planAgain() : startOver());
});
/** Läbi saanud mängust uuesti (Markko 2026-12-30): tagasi plaani juurde või sama algseis kohe uueks mänguks. Külaline ise mänge ei tee. */
const againBtns = () => (currentUser()?.guest || session?.observer ? '' : `<button data-again="plan" title="${esc(t('planAgainH'))}">${esc(t('planAgain'))}</button><button data-again="game" title="${esc(t('gameAgainH'))}">${esc(t('gameAgain'))}</button>`);
/** Läbi saanud mängu kerimine ülaribalt. Esimene vajutus avab mängu salvestise lõpuseisust, sealt edasi käib kõik selle peal. */
let rewinding = false;
async function rewind(what: string) {
  if (rewinding) return;
  if (session instanceof NetSession && canRewind()) {
    rewinding = true;
    try { await openReplay(session.code, true); } finally { rewinding = false; }
  }
  const s = session;
  if (!(s instanceof ReplaySession)) return;
  if (what === 'play') s.control({ paused: !state?.paused }); else s.skip(+what as 1 | -1);
}
/** Kella nupud oma plaani juures, ainult ülaribal; mängutoas juhib aega TOM-i osa vasakus menüüs. Teises etapis on järgmise etapi nupu asemel algusesse viimine. */
function clockCtl(): string {
  if (mode === 'play') return speedCtl();
  if (mode !== 'plan' || session) return '';
  const p = store.plan.prep, b = (act: PrepAct, text: string, title: string) => `<button data-clk="${act}" title="${esc(title)}" aria-label="${esc(title)}">${text}</button>`;
  const go = p?.run ? 'clkOff' : p ? 'clkOn' : 'clkGo';
  return b('go', `${p?.run ? '❚❚' : '▶'}${p ? '' : ` ${esc(t(go))}`}`, t(p ? go : 'clkGoH')) + (p?.stage === 'think' ? b('next', `${esc(t('clkNext'))} ▸`, t('clkNextH')) : p ? b('again', '↺', t('clkAgain')) : '');
}
function renderClock() {
  const el = document.getElementById('clockBtn'), ctl = document.getElementById('clockCtl'), now = clockNow();
  if (!el || !ctl) return;
  if (el.dataset.html !== now.html) { el.innerHTML = now.html; el.dataset.html = now.html; }
  el.classList.toggle('late', now.late); el.classList.toggle('play', mode === 'play' && !realClock);
  // nupud vahetuvad ainult siis, kui kella seis muutub, muidu läheks klõps kaduma
  const html = clockCtl();
  if (ctl.dataset.html !== html) { morph(ctl, html); ctl.dataset.html = html; }
}

// --- Planeerimise kella käik. Aeg läheb plaani sisse ja iga paari sekundi järel ka brauserisse eraldi ---
let prepAt = Date.now(), prepSaved = 0;
resume(store.plan.prep, prepAt);
function tickPrep() {
  const now = Date.now(), p = store.plan.prep;
  if (p?.run && !session) {
    p.used += passed(prepAt, now);
    if (now - prepSaved > 2000) { prepSaved = now; remember(p, now); }
  }
  prepAt = now;
}
function setPrep(act: PrepAct) {
  if (session) return;
  tickPrep(); realClock = false;
  store.clock(prepAct(store.plan.prep, act, uid()));
  if (store.plan.prep) remember(store.plan.prep, prepAt);
  renderClock();
}
window.addEventListener('pagehide', () => { tickPrep(); if (store.plan.prep?.run) remember(store.plan.prep, prepAt); });
document.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-clk]'); if (b) setPrep(b.dataset.clk as PrepAct); });
setInterval(() => { tickPrep(); renderClock(); }, 500);

/** Poole värv ülariba sildil: sinine, punane või mängu juhi kollane. */
const roleTint = () => { const r = session?.role ?? currentRole(); return r?.kind === 'side' ? `t-${r.side}` : 't-a'; };
/** Rolli nimi sildil: mängu juht sama nimega nagu väljal A. */
const roleName = (r: Role | null) => (r?.kind === 'admin' ? t('playAdmin') : roleLabel(r));
function renderTop() {
  const todo = mode === 'plan' && !session ? planTodo(store.plan, planCtx()) : [];
  $('top').innerHTML = `
    <h1>${esc(t('appTitle'))}</h1>
    <div class="tabs">
      <button id="mPlan" class="${mode === 'plan' ? 'on' : ''}">${esc(t('plan'))}</button>
      <button id="mPlay" class="${mode === 'play' ? 'on' : todo.length ? 'notyet' : ''}" ${todo.length ? `title="${esc(t('nxTodo').replace('{n}', String(todo.length)))}"` : ''}>${esc(t('play'))}</button>
    </div>
    <button id="clockBtn" title="${esc(t('clockSwitch'))}"></button><span id="clockCtl"></span>
    <label for="planName" class="small pn">${esc(t('planNameL'))}</label><input id="planName" value="${esc(store.plan.name)}" title="${esc(t('planNameH'))}" ${mode === 'play' || session ? 'disabled' : ''}>
    <span class="grow small">${esc(busy)}</span>
    ${mode === 'plan' && !session ? `<button id="saveNow" class="savenow ${savedKind()}" title="${esc(savedText().join(' '))}">${esc(savedShort())}</button>` : ''}
    <button id="tlBtn" class="${ui.timeline ? 'on' : ''}" aria-pressed="${ui.timeline}">${esc(t('timeline'))}</button>
    ${currentUser() ? `<button id="roleBtn" class="role" title="${esc(t('switchRole'))}" ${session instanceof ReplaySession ? 'disabled' : ''}>${esc(t('youAre'))}: <b class="${roleTint()}">${esc(session?.observer ? t('roleWatch') : roleName(session?.role ?? currentRole()))}</b><span class="un"> · ${esc(currentUser()!.username)}</span></button>
    <button id="logoutBtn">${esc(t('logout'))}</button>` : ''}
    <label for="langSel" class="small" style="margin:0">${esc(t('lang'))}</label>
    <select id="langSel">${LANGS.map((l) => `<option value="${l.code}" ${l.code === lang() ? 'selected' : ''}>${l.name}</option>`).join('')}</select>`;
  $('helpBtn').title = t('guideT'); $('helpBtn').setAttribute('aria-label', t('guideT'));
  $('clockBtn').onclick = () => { realClock = !realClock; renderClock(); };
  renderClock();
  $('mPlan').onclick = () => { if (mode === 'play') quitGame(); };
  $('mPlay').onclick = () => { if (todo.length) openAssist(true); joinAt = 0; openSec('players'); if (document.body.classList.contains('hide-right')) togglePanel('right', true); renderRight(); };
  document.getElementById('saveNow')?.addEventListener('click', () => { openSec('games'); if (document.body.classList.contains('hide-right')) togglePanel('right', true); renderRight(); $('right').querySelector('#saveInfo')?.scrollIntoView({ block: 'center' }); });
  $('tlBtn').onclick = () => { ui.timeline = !ui.timeline; saveSettings(settings); renderTop(); renderTimeline(); };
  $<HTMLInputElement>('planName').onchange = (e) => store.change((p) => (p.name = (e.target as HTMLInputElement).value.slice(0, 80)));
  $<HTMLSelectElement>('langSel').onchange = (e) => { setLang((e.target as HTMLSelectElement).value); renderAll(); };
  document.getElementById('roleBtn')?.addEventListener('click', () => openRoles());
  document.getElementById('logoutBtn')?.addEventListener('click', async () => { quitGame(); if (currentUser()?.guest) return; await soon(drafts.flush()); logout(); });
}

// --- Mängujuhend küsimärgi taga (guide.ts). Küsimärk on ülariba kõrval omaette, et see oleks alati näha ega kataks midagi ---
const guideCtx = (): GuideCtx => ({
  at: session instanceof ReplaySession ? 'replay' : inTom() ? (session!.tom!.phase === 'wait' ? 'wait' : 'tom') : session ? 'play' : 'plan',
  guest: !!currentUser()?.guest, admin: canSwitchLive(), areaLock: rulesLock(),
});
/** Viimati näidatud samm: juhendit uuesti avades jätkub lugemine sealt. */
let guideAt = '';
function openGuide() {
  if (document.querySelector('dialog.guide[open]')) return;
  const dlg = dialog('');
  dlg.classList.add('guide');
  // mängu klahvikäsud (tühik = paus jt) ei tohi juhendit lugedes tööle minna
  dlg.addEventListener('keydown', (e) => e.stopPropagation());
  const draw = () => {
    dlg.innerHTML = guideHtml(guideCtx(), esc);
    dlg.querySelector<HTMLElement>('[data-x]')!.onclick = () => dlg.close();
    dlg.querySelectorAll<HTMLElement>('[data-show]').forEach((b) => (b.onclick = () => {
      const w = guideWhere(b.dataset.show!, guideCtx());
      // mäng võis vahepeal alata või lõppeda: siis näidatakse uut seisu
      if (!w) return draw();
      guideAt = b.dataset.show!;
      dlg.close(); showPlace(w);
    }));
  };
  draw();
  (dlg.querySelector('li.now') ?? dlg.querySelector(`[data-step="${guideAt}"]`))?.scrollIntoView({ block: 'nearest' });
}
$('helpBtn').onclick = openGuide;
/** Avab menüüs õige koha ja tõstab selle hetkeks esile. Esiletõst on eraldi stiilireeglina, sest menüüd joonistatakse mängu ajal pidevalt uuesti. */
function showPlace(w: Where) {
  openSec(...w.open);
  if (w.side === 'left' || w.side === 'right') togglePanel(w.side, true);
  if (w.side === 'quick') { ui.quick ||= 1; renderQuick(); }
  else if (w.side === 'left') { if (twoMenus() && colShut('b') && colShut('r')) toggleCol('b'); renderLeft(); } else renderRight();
  // menüü liugub enne kohale
  setTimeout(() => {
    const el = [...document.querySelectorAll<HTMLElement>(`#${w.side} ${w.find}`)].find((x) => x.offsetParent);
    el?.scrollIntoView({ block: 'start', inline: 'nearest' });
    document.getElementById('spot')?.remove();
    const mark = document.createElement('style');
    mark.id = 'spot'; mark.textContent = `#${w.side} ${w.find} { outline: 3px solid var(--acc); outline-offset: -3px; }`;
    document.head.append(mark);
    setTimeout(() => mark.remove(), 3000);
  }, 260);
}

// ---------------------------------------------------------------- vasak serv: tegevusmenüü
function btn(id: string, label: string, on = false, icon = '', disabled = false) {
  return `<button id="${id}" class="${on ? 'on' : ''}" ${disabled ? 'disabled' : ''}>${icon}<span>${esc(label)}</span></button>`;
}

// --- Kelle käsku praegune kasutaja kirjutab ja kelle oma ta selle kohal näeb ---
const soloPlan = () => !session && !store.plan.op;
function tiers(): Tiers {
  const as = store.plan.op?.as ?? (currentRole()?.kind === 'side' ? sideOfRole(currentRole()) : 'a');
  if (soloPlan()) {
    const side = as === 'a' ? briefSide : as, adm: BriefTier = side === 'b' ? 'ab' : 'ar', own = briefOwn[side] ?? as !== 'a';
    return { edit: own ? side : adm, read: own ? adm : side, canEdit: !store.locked, canWeather: true, both: twoMenus() };
  }
  const side = as === 'a' ? briefSide : as, adm: BriefTier = side === 'b' ? 'ab' : 'ar';
  return { edit: as === 'a' ? adm : side, read: as === 'a' ? side : adm, canEdit: !store.locked, canWeather: !session && (!store.plan.op || as === 'a'), both: twoMenus() };
}
/** Sama teise poole kohta; `briefSide` jääb nii, nagu oli. */
function tiersFor(s: Side): Tiers {
  const was = briefSide; briefSide = s;
  try { return tiers(); } finally { briefSide = was; }
}
const planSide = (): Side => (tiers().edit.endsWith('r') ? 'r' : 'b');

// --- Mängu juhi kaks menüüd kõrvuti: sinise käsk vasakul, punase käsk paremal ---

/** Kaks menüüd on ainult mängu juhil (admini rollis); mängija näeb alati ainult oma poole menüüd. */
function twoMenus(): boolean {
  if (session) return !(session instanceof ReplaySession) && session.role.kind === 'admin' && session.tom?.phase !== 'wait';
  return currentRole()?.kind === 'admin' && (store.plan.op?.as ?? 'a') === 'a';
}
/** Väikesel ekraanil mahub korraga lahti üks menüü. */
let narrowCol: Side = 'b';
const colShut = (s: Side) => (isNarrow() ? s !== narrowCol : ui.hidden.includes(`col-${s}`));
/** Mõlemale poolele ühised osad (mängu käik, admin, ettekanded, TOM-i kell) on esimeses lahtises menüüs. */
const mainCol = (): Side => (colShut('b') && !colShut('r') ? 'r' : 'b');
function toggleCol(s: Side) {
  if (isNarrow()) narrowCol = colShut(s) ? s : otherSide(s);
  else { ui.hidden = colShut(s) ? ui.hidden.filter((x) => x !== `col-${s}`) : [...ui.hidden, `col-${s}`]; saveSettings(settings); }
  renderLeft();
}
/** Plaani menüü ühe poole kohta: read tulevad mõlemale ühest kirjeldusest (planSections), ainult andmed on poole omad. Joonistamise nupud on esile tõstetud ainult selles menüüs, mille käsku praegu kirjutatakse. */
function sideSections(s: Side): Section[] {
  if (mode === 'play') return playSections(s);
  const was = { briefSide, tool, placing, fly };
  if (s !== briefSide) { briefSide = s; tool = '' as typeof tool; placing = null; fly = null; }
  try { return planSections(s); } finally { ({ briefSide, tool, placing, fly } = was); }
}
function twoMenusHtml(): string {
  // osa avamine, sulgemine ja kinnitamine kehtib mõlemas menüüs korraga (Markko 2026-12-31)
  return (['b', 'r'] as Side[]).map((s) => {
    const shut = colShut(s), name = esc(t(s === 'b' ? 'sideB' : 'sideR')), act = mode === 'plan' && s === briefSide;
    return `<div class="lcol c-${s}${shut ? ' shut' : ''}${act ? ' act' : ''}" data-side="${s}"><button class="lhead" data-col="${s}" aria-expanded="${!shut}" title="${esc(t('colToggle'))}"><i></i><span>${name}</span>${act && !shut && !store.locked ? `<small>${esc(t('colActive'))}</small>` : ''}</button>${
      shut ? '' : `<div class="lbody">${sectionsHtml(withLog(sideSections(s), s), ui, { pin: t('pin') }, esc)}</div>`}</div>`;
  }).join('');
}
// --- Käskude arhiiv (orderlog.ts): nupp käsu, lahenduskäigu ja minu käsu juures; mängu ajal käsu lugemise all ---

const LOG_BOOK: Record<string, Book> = { ord: 'ord', sol: 'sol', own: 'own', brief: 'own' };
const hasLog = () => (session ? !!session.orderLog && !(session instanceof ReplaySession) : !!currentUser() && !currentUser()!.guest);
const withLog = (list: Section[], side: Side): Section[] => (!hasLog() ? list : list.map((x) => (LOG_BOOK[x.id] && (mode === 'plan' || x.id === 'brief')
  ? { ...x, body: `${x.body}<div class="cpbar"><button data-olog="${LOG_BOOK[x.id]}" data-side="${side}">${esc(t('olBtn'))}</button></div>` } : x)));
async function showOrderLog(book: Book, side: Side) {
  const op = session ? null : store.plan.op;
  // mustand serverisse: nimekirjas on siis ka viimane muudatus
  if (!session && !op) await soon(drafts.flush());
  const plan = serverPlanId, role = currentRole();
  const ask: OrderQuery = session ? (id) => session!.orderLog!(id) : (id) => api('/api/orders', { ...(op ? { op: op.id } : { plan }), role, id });
  const names = new Map((session && !inTom() ? session.scenario.units : [...sideUnits(store.plan, 'b'), ...sideUnits(store.plan, 'r')]).map((u) => [u.id, u.name]));
  await openOrderLog(ask, side, book, !!op, { dialog, date: dateText, unit: (id) => names.get(id) ?? '–', fail: (e) => toast(errText(e)),
    mark: (m) => (m.kind === 'graphic' ? strikeName(m.gtype, m.est ? 'foe' : 'own') ?? graphicName(m.gtype) : `${m.app6 ? app6Name(m.app6) : nameOf(entry(m.key))} (${t('estShort')})`) });
}
$('left').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-olog]');
  if (b) void showOrderLog(b.dataset.olog as Book, b.dataset.side as Side);
});

/** Menüü, mida kasutaja puudutab, määrab poole enne, kui klõps või tekst ise käsitletakse: nii läheb iga muudatus õigesse käsku. */
function activateCol(s: Side) {
  if (mode !== 'plan' || s === briefSide || !twoMenus()) return;
  briefSide = s; placing = null;
  // lahti olev tingmärkide aken läheb kaasa
  if (tool === 'symbol') { gal.aff = drawEstSym ? foeAff(s) : ownAff(s); setTimeout(renderFlyout); }
  setTimeout(() => { renderLeft(); renderPlanMap(); renderTimeline(); });
}
for (const ev of ['focusin', 'click', 'input', 'change']) $('left').addEventListener(ev, (e) => {
  const s = (e.target as HTMLElement).closest<HTMLElement>('.lcol')?.dataset.side as Side | undefined;
  if (s) activateCol(s);
}, true);
$('left').addEventListener('click', (e) => { const s = (e.target as HTMLElement).closest<HTMLElement>('[data-col]')?.dataset.col as Side | undefined; if (s) toggleCol(s); });

/** Kõrgema ülema käsu read B0–B5 (Markko 2026-12-31) ja käsu punkt, mille tekst seal on. */
const HIGHER_ROWS = [['ordEnv', 'env'], ['ordSit', 'sit'], ['ordUp', 'up'], ['ordBat', 'bat'], ['ordSup', 'sup'], ['ordSig', 'sig']] as const;
/** Planeerimise menüü: tööriistad, kõrgema üksuse lahinguplaan (punktid 0–5) ülevalt alla ja selle järel lahenduskäik. Joonistamise nupud on selle punkti all, mille juurde nad kuuluvad. */
function planSections(col?: Side): Section[] {
  const p = store.plan, tr = tiers(), units = sideUnits(p, planSide()), solo = soloPlan(), isAdm = tr.edit.startsWith('a');
  const own = planSide(), adm: BriefTier = own === 'b' ? 'ab' : 'ar', canOwn = tr.canEdit && (solo || tr.edit === own), clip = loadOrder();
  const draw = (...g: GraphicType[]) => g.map((k) => btn('g_' + k, t(('g_' + k) as Key), tool === `g:${k}` && !drawFoe)).join('');
  // kelle käsku kirjutatakse: admin valib poole, enda plaanis saab valida ka kõrgema üksuse käsu ja oma plaani vahel
  const sides: Side[] = col ? [col] : store.plan.op || currentRole()?.kind !== 'side' ? ['b', 'r'] : [own];
  const who = solo || (isAdm && !col) ? `<div class="row side2">${sides.flatMap((x) => (solo ? [`a${x}`, x] : [`a${x}`]) as BriefTier[]).map((k) => `<button data-bs="${k}" class="${tr.edit === k ? 'on' : ''}">${esc(t(`tier_${k}`))}</button>`).join('')}</div>` : '';
  // iga punkti all kopeerimise nupud: kõrgema üksuse käsust oma plaani, lõikelauale ja sealt siia
  const has = (k: BriefTier, id: PointId | 'all') => hasPoint(p.briefs[k], id) || ((id === 'time' || id === 'all') && phaseLines(p, k, solo).length > 0);
  const cpOf = (id: PointId | 'all', tr: Tiers, own: Side): CopyBar => {
    const adm: BriefTier = own === 'b' ? 'ab' : 'ar', canOwn = tr.canEdit && (solo || tr.edit === own);
    return { mine: canOwn && hasPoint(higherOf(p, own, tr, solo).brief, id) || canOwn && !solo && has(adm, id), copy: has(tr.edit, id) || has(tr.read, id),
      paste: tr.canEdit && !!clip && (hasPoint(clip.brief, id) || ((id === 'time' || id === 'all') && clip.lines.length > 0)) };
  };
  // mängu juhi kaks menüüd on ridahaaval ühesugused: nupp, mida vajab üks pool, on teisel samas kohas hallina
  const cp = (id: PointId | 'all') => copyBarHtml(id, cpOf(id, tr, own), col && cpOf(id, tiersFor(otherSide(own)), otherSide(own)));
  /** Rea tööriistad on kolmnurga taga ning avanevad ja sulguvad. Lahtimõtlemise ajal kaarti ei muudeta: siis on seal ainult `layer`, kaardikihi loend vaatamiseks. */
  const drop = (x: string, layer = '') => ((x && !still) || layer ? { label: t('dropOpen'), html: `${x && !still ? `<div class="tools">${x}</div>` : ''}${layer ? `<div class="uptools">${layer}</div>` : ''}` } : undefined);
  const point = (id: PointId, body: string, tools = '', kids?: Section[], layer = ''): Section => ({ id, title: t(`sec_${id}`), body: `${cp(id)}${body}`, kids, drop: drop(tools, layer) });
  // TOM: kõigepealt etapp ja valmisolek; lahtimõtlemise ajal ainult olukord ja ülesanne, sest kaarti see etapp ei muuda
  const s = inTom() ? session!.tom! : null;
  const tom: Section[] = s && (!col || col === mainCol()) ? [{ id: 'tom', title: t('tomTitle'), body: tomSectionHtml(s, session!.role.kind === 'side' ? session!.side : null, session!.isHost, !!currentUser()?.admin && !session!.observer, session!.observer) }] : [];
  if (s?.phase === 'wait') return tom;
  const think = s?.phase === 'think', still = think || p.op?.stage === 'think';
  // TOM-is näeb pool admini käsku ainult lugemiseks; enda plaanis (ilma ühise mänguta) saab kirjutada mõlemad
  const names = new Map(units.map((u) => [u.id, u.name]));
  const higher = higherOf(p, own, tr, solo), text = orderTextHtml(p, higher, own, tr, solo, (u) => names.get(u) ?? nodeName(u) ?? '–'), mayHigher = higher.can;
  // --- iga käsu punkti taga on selle etapi tööriistad; lahtimõtlemise ajal kaarti ei muudeta ja joonistamise nuppe ei ole ---
  const when = (x: string) => (still ? '' : x), foe = otherSide(own);
  const mark = (g: GraphicType, label: Key, lab = '') => `<button data-draw="${g}" data-lab="${esc(lab)}" class="${tool === `g:${g}` && !drawFoe && drawLabel === lab ? 'on' : ''}"><span>${esc(t(label))}</span></button>`;
  const foeArrows = (lab: Key) => ENEMY_ARROWS.map(([g, k]) => `<button data-foe="${g}" data-lab="${esc(t(lab))}" class="${tool === `g:${g}` && drawFoe && drawLabel === t(lab) ? 'on' : ''}">${arrowIcon(g, own, true)}<span>${esc(t(k))}</span></button>`).join('');
  const ownArrows = OWN_ARROWS.map((g) => btn('g_' + g, t(('g_' + g) as Key), tool === `g:${g}` && !drawFoe, arrowIcon(g, own, false))).join('');
  const layer = (k: 'foeLikely' | 'foeDanger') => `<label class="chk"><input type="checkbox" data-an="${k}" ${settings.analysis.includes(k) ? 'checked' : ''}> ${esc(t('an_title'))}: ${esc(t(`an_${k}`))}</label>`;
  const passable = `<label class="chk"><input type="checkbox" data-pass ${settings.pass.on ? 'checked' : ''}> ${esc(t('trafic'))}${info('pass')}</label>`;
  const add = (side: Side, label: Key) => { const aff = side === 'b' ? 'F' : 'H'; return `<button data-add="${aff}" class="${tool === 'symbol' && gal.aff === aff ? 'on' : ''}">${symbolSvg(sidcFor('inf', aff, '-'), 12)}<span>${esc(t(label))}</span></button>`; };
  const kid = (id: string, title: Key, body: string, tools = '', layer = ''): Section => ({ id, title: t(title), body, drop: drop(tools, layer) });
  const sign = (g: GraphicType, label: Key, lab: Key, extra = '') => `<button data-draw="${g}" data-lab="${esc(t(lab) + extra)}" class="${tool === `g:${g}` && !drawFoe && drawLabel === t(lab) + extra ? 'on' : ''}"><span>${esc(t(label))}${label === 'g_firepos' ? esc(extra) : ''}</span></button>`;
  const plain = (...g: GraphicType[]) => g.map((k) => sign(k, `g_${k}` as Key, 'noLabel')).join('');
  const sheetButton = (k: SheetKind) => `<button data-sheet="${k}" class="${sheet === k ? 'on' : ''}"><span>${esc(t(k === 'fires' ? 'sheetFires' : 'sheetDrones'))}</span></button>`;
  const fireTools = [' 81', ' 120', ' 155'].map((c) => sign('firepos', 'g_firepos', 'abTp', c)).join('') + sign('firepos', 'mkRocket', 'abTp', ' RS') + plain('tgt', 'tgtline', 'tgtarea') + sheetButton('fires');
  const droneTools = sign('firepos', 'mkFpvPos', 'abTp', ' FPV') + sign('firepos', 'mkIsrPos', 'abTp', ' ISR') + sign('fireline', 'g_fireline', 'abTaj') + sheetButton('drones');
  const sit = planSit(), unitRow = (f: SymbolFeature) => ({ id: f.id, name: [f.designation, f.app6 ? app6Name(f.app6) : nameOf(entry(f.key)), f.by && `· ${f.by}`].filter(Boolean).join(' ') });
  const structRows = (x: Side, parent: string | null = null, depth = 0): { id: string; name: string }[] => orgNodes().filter((n) => n.side === x && n.kind !== 'pos' && n.parent === parent).sort((a, b) => a.sort - b.sort)
    .flatMap((n) => [{ id: n.id, name: '\u00a0\u00a0'.repeat(depth) + n.name }, ...structRows(x, n.id, depth + 1)]);
  // kaardikihid, mis enne 2026-12-31 olid B all: igaüks on nüüd oma punkti tööriistade juures
  const layers = upMenuParts({
      side: own, marks: upMarks(p, own), estimate: estMarks(p, own), foeUnits: estUnits(p, own).map(unitRow), placingUnit: drawEstSym && !drawUpSym && tool === 'symbol', edit: !still && mayHigher, can: (id) => { const f = p.features.find((x) => x.id === id); return !!f && canEdit(p, f.layer); },
      higher: { own: upUnits(p, own, false).map(unitRow), foe: upUnits(p, own, true).map(unitRow), estimate: upEstimate(p, own), pickOwn: structRows(own), pickFoe: structRows(foe), placing: tool === 'symbol' ? drawUpSym : null, node: upNode?.id ?? '' }, canEstimate: !still && canOwn, estShown: settings.estMap, hardShown: settings.showHard, hasTerrain: !!store.plan.area,
      active: drawUp || drawEst ? { g: tool.slice(2), foe: drawEst, up: drawUp, lab: drawLabel } : null, tasksOpen: fly === 'tasks' && drawUp, units: orgNodes().filter((n) => n.side === own).map((n) => n.name), name: (g) => graphicName(g), esc });
  const env = point('env', when(passable) + environmentHtml(p, tr), btn('aArea', t('area'), false, ICON.area, !tr.canWeather) + btn('aArea2', t('area2'), tool === 'area', ICON.area, !tr.canWeather) + lookButton(), undefined, layers.hard);
  const situation = point('sit', mainField(p, 'sit', tr), '', [
    kid('foe', 'sec_foe', textFields(p, tr, 'enemy') + sit.foe, add(foe, 'addFoe'), layers.foe),
    kid('coa', 'sec_coa', layer('foeLikely') + textFields(p, tr, 'enemyCoa'), foeArrows('labCoa')),
    kid('dng', 'sec_dng', layer('foeDanger') + textFields(p, tr, 'enemyDng'), foeArrows('labDng')),
    kid('ours', 'sec_ours', textFields(p, tr, 'own', 'attach') + sit.ours, add(own, 'addOwn')),
  ]);
  const up = point('up', intentHtml(p, tr, higher.brief, higher.self), draw('objective'), undefined, layers.above);
  const rows = (list: string[]) => (list.length ? list.map((x) => `<p class="small">${x}</p>`).join('') : '');
  const battle = point('bat', mainField(p, 'bat', tr) + textFields(p, tr, 'intent', 'info'), '', [
    kid('troops', 'sec_troops', tasksHtml(p, tr, units), add(own, 'addOwn') + btn('fTasks', `${t('tasksGroup')} ▸`, fly === 'tasks')),
    kid('pos', 'sec_pos', `${passable}${filledFields(p, tr, 'posPlan')}${textFields(p, tr, 'reserve')}`, `${draw('boundary', 'area')}${add(own, 'addOwn')}${btn('fWorks', `${t('worksGroup')} ▸`, fly === 'works')}${mark('area', 'solveKill', t('solveKillAbbr'))}${lookButton()}`, layers.areas),
    kid('man', 'sec_man', textFields(p, tr, 'concept'), `${ownArrows}${btn('tRoute', t('route'), tool === 'route', ICON.route)}${btn('fTasks', `${t('tasksGroup')} ▸`, fly === 'tasks')}`),
    point('time', coordinationHtml(p, tr) + (tr.canEdit && !still ? p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.gtype === 'phase' && !f.up && f.color === own && canEdit(p, f.layer)).map((f) => whenInput(esc, f)).join('') : ''), timeField(esc, tool === 'g:phase' && !drawUp)),
    point('fire', `<div class="tools">${sheetButton('fires')}</div>${filledFields(p, tr, 'firePlan')}${firesHtml(p, tr, units, placing, selFire)}`, fireTools),
    kid('drones', 'sec_drones', `<div class="tools">${sheetButton('drones')}</div>${filledFields(p, tr, 'dronePlan')}${rows((p.briefs[tr.edit]?.drones ?? []).map((d) => `<b>${d.kind.toUpperCase()}</b> ${esc([d.task, d.pos, d.time].filter(Boolean).join(' · ') || '–')}`))}`, droneTools),
  ]);
  const sol = solutionHtml(p, own, tr, canOwn, units);
  // käskude järjekord on alati sama: kõrgema ülema käsk (B), lahenduskäik (C), minu käsk punktide 0–6 järgi (D)
  return markDone([
    roleSection(), ...tom,
    { id: 'ord', title: t('sec_ord'), body: who + higherHtml(orgNodes(), session?.role ?? currentRole(), higher.self, esc, !isAdm && p.op?.given ? timeText(p.op.given.at) : undefined) + cp('all') + text.higher, kids: [...HIGHER_ROWS.map(([id, pt]) => kid(id, `sec_${id}` as Key, higherPointHtml(pt, higher, (u) => names.get(u) ?? '–'), '', pt === 'sit' ? layers.b1 : pt === 'bat' ? layers.b3 : ''))] },
    { id: 'sol', title: t('sec_sol'), body: isAdm ? who : '', kids: [kid('make', 'sec_make', sol.make), kid('tell', 'sec_tell', sol.tell)] },
    { id: 'own', title: t('sec_own'), drop: drop(btn('g_text', t('g_text'), tool === 'g:text' && !drawUp && !drawEst, ICON.text)), body: `${who}${ownBarHtml(canOwn && canEmulate(higher.brief, p.briefs[own]), !briefEmpty(p.briefs[tr.edit]))}${when(editBar())}${text.own}`,
      kids: think ? [env, situation, up] : [env, situation, up, battle, point('sup', pointHtml(p, 'sup', tr), sign('point', 'mkAid', 'abAid') + sign('point', 'mkAmmo', 'abAmmo') + sign('point', 'mkSupply', 'abSupply') + sign('point', 'mkEvac', 'abEvac')), point('sig', pointHtml(p, 'sig', tr), sign('point', 'mkCp', 'abCp') + sign('point', 'mkSig', 'abSig') + sign('point', 'mkOp', 'abOp')), point('coo', pointHtml(p, 'coo', tr), '', undefined, layers.coord)] },
  ], higher.brief, p.briefs[own], p.briefs[tr.edit], HIGHER_ROWS);
}

/** A. Kes ma olen: pool, ametikoht ja üksus (rolepick.ts). */
const roleSection = (role = session?.role ?? currentRole()): Section => (session?.observer ? { id: 'role', title: t('sec_role'), note: t('roleWatch'), body: `<div class="rolebar"><b class="rh">${esc(t('roleWatch'))}</b><p class="small">${esc(t('rolesWatch'))}</p></div>` } : { id: 'role', title: t('sec_role'), note: roleLine(orgNodes(), role), ...(role?.kind === 'side' ? { noteSide: role.side } : {}), body: roleBarHtml(orgNodes(), role, { admin: !!currentUser()?.admin, watch: !currentUser()?.guest, locked: !!session, about: describe, esc }) });

/** Kõigi käsu punktide ühine rida: valimine, kustutamine, tagasivõtmine ja tekst kaardil. Etapi enda tööriistad on punkti all. */
const editBar = () => `<div class="tools tbar">${[
  btn('tSelect', t('select'), tool === 'select', ICON.select), btn('tDelete', t('del'), tool === 'delete', ICON.del), btn('g_text', t('g_text'), tool === 'g:text', ICON.text),
  btn('aUndo', t('undo'), false, ICON.undo), btn('aRedo', t('redo'), false, ICON.redo)].join('')}</div>`;

/** Lahingu lõpetab mängu looja või admin, sest ajapiirangut ei ole (sama reegel on serveris). */
let endSure = false, endAt = 0;
/** Lõpetamist tagasi võtta ei saa, seega küsib esimene vajutus üle. Topeltklõps ei loe kinnituseks. */
function askEnd() {
  const show = () => { renderClock(); renderQuick(); refreshPanels(); };
  if (!canEnd()) return;
  if (!endSure) {
    endSure = true; endAt = Date.now(); show();
    const at = endAt;
    setTimeout(() => { if (endSure && endAt === at) { endSure = false; show(); } }, 5000);
  } else if (Date.now() - endAt > 600) { endSure = false; session?.control({ end: true }); }
}
const canEnd = () => !!session?.isHost && !(session instanceof ReplaySession) && mode === 'play' && !!state && !state.view.over;

/** Aega juhib mängu looja; TOM-is saab lahingut peatada ainult admin. */
const canPause = () => !!session?.isHost && !state?.view.over && !(session.tom && !state?.paused && !currentUser()?.admin);

// --- Mida kaardil näidatakse (showmenu.ts): omad ja vastane eraldi ---

/** Struktuurisõlm, mida kasutaja praegu juhib (tavalisel võitlejal tema jagu); adminil puudub. */
function myNode(): OrgNode | null {
  const role = session?.role ?? currentRole();
  return role && role.kind === 'side' ? commandNode(orgNodes(), role) ?? squadOf(orgNodes(), role) : null;
}
/** Üks rida kaardi ülaservas: S1, S2, kell, kestus, punktid, ilm, kes ma olen ja paremas servas kiirus (Markko 2026-12-29). */
function topRow(): HTMLElement {
  let el = document.getElementById('maprow');
  if (!el) { el = document.createElement('div'); el.id = 'maprow'; $('map').appendChild(el); }
  return el;
}
/** Rea aken: real lühike tekst, kursori all kasvab ainult see aken ja näitab kogu teksti suurelt. Teised ei liigu. */
const rowTile = (small: string, big = small, cls = '') => `<div class="tile ${cls}"><span class="sm">${small}</span><span class="big" aria-hidden="true">${big}</span></div>`;
const drawShowMenus = () => renderShowMenus(topRow(), settings, session instanceof ReplaySession ? null : myNode(), esc, () => { saveSettings(settings); drawShowMenus(); zoomLevel.render(); renderPlanMap(); renderGame(); }, canFoeStart() ? () => toggleFoeStart(map, loadFoeStart, () => (session ? 1000 : store.plan.op ? 5000 : 500), toast) : undefined);

// --- Lüliti „VA algpositsioon“ (foestart.ts) ---
const canFoeStart = () => !(session instanceof ReplaySession) && session?.tom?.phase !== 'wait';
/** Vastase alguspunktid ja suunad praegu. Jagatud plaanis ja mängus tulevad punktid serverist, sest brauseris teise poole plaani ei ole. */
async function loadFoeStart(): Promise<FoeStart> {
  if (!canFoeStart()) return { side: 'r', points: [], arrows: [], routes: [], real: false };
  const p = store.plan, inPlay = mode === 'play' && !!session, me = session?.role ?? currentRole();
  // tegelikku suunda näeb ainult mängu juht, ka siis, kui mängija enda tehtud plaanis on mõlemad pooled
  const real = inPlay ? me?.kind === 'admin' || state?.eye?.vision === 'all' : !sideNow(p);
  const own = inPlay ? state?.view.side ?? session!.side : planSide(), side = otherSide(own), sc = inPlay ? session!.scenario : null;
  const foe = p.features.filter((f): f is SymbolFeature => !sc && f.kind === 'symbol' && f.aff === foeAff(own) && !f.est && !f.reserve && !!gameTypeOf(f));
  const graphics = sc ? (sc.graphics ?? []).map((g) => ({ id: g.id, kind: 'graphic', layer: '', gtype: g.gtype as GraphicType, color: g.color, ...(g.est ? { est: g.est } : {}), label: g.label, coords: g.pts.map((x) => toLngLat(sc.bbox, x[0], x[1])) }) as GraphicFeature)
    : p.features.filter((f): f is GraphicFeature => f.kind === 'graphic');
  const routes = !real ? [] : sc ? sc.units.filter((u) => u.side === side && u.route.length).map((u) => [[u.x, u.y] as Pt, ...u.route].map((x) => toLngLat(sc.bbox, x[0], x[1])))
    : foe.filter((f) => f.route.length).map((f) => [f.pos, ...f.route]);
  const points = session ? await session.foeStart!(own) : p.op && p.op.as !== 'a' ? (await api<{ points: LngLat[] }>('/api/ops/start', { id: p.op.id, role: currentRole() })).points : foe.map((f) => f.pos);
  return { side, points, arrows: foeArrows(graphics, side, real), routes, real };
}
// kaardikihi linnukesed käsu punktide sees: analüüs ja maastiku läbitavus
$('left').addEventListener('change', (e) => {
  const x = e.target as HTMLInputElement, k = x.dataset.an as AnalysisKey | undefined;
  if (x.dataset.gwhen) {
    const id = x.dataset.gwhen, v = x.value.trim().slice(0, 30);
    if (v && lineTime(v, store.plan.startMin, store.plan.date) === null) return toast(t('upWhenBad'));
    return store.change((p) => { const f = p.features.find((y) => y.id === id); if (f?.kind === 'graphic' && canEdit(p, f.layer)) { if (v) f.when = v; else delete f.when; } });
  }
  if (x.dataset.sched) {
    const key = x.dataset.sched as (typeof SCHED_KEYS)[number], id = x.dataset.id, v = x.value.trim().slice(0, 60);
    if ((key === 'from' || key === 'until') && v && lineTime(v, store.plan.startMin, store.plan.date) === null) return toast(t('upWhenBad'));
    return store.change((p) => { const f = p.features.find((y) => y.id === id); if (f?.kind === 'graphic' && canEdit(p, f.layer)) { const next = parseSched({ ...f.sched, [key]: v }); if (next) f.sched = next; else delete f.sched; } });
  }
  if (x.dataset.gname) {
    const id = x.dataset.gname, v = x.value.trim().slice(0, 40);
    return store.change((p) => { const f = p.features.find((y) => y.id === id); if (f?.kind === 'graphic' && canEdit(p, f.layer)) f.label = v; });
  }
  if (x.dataset.upwho) {
    const key = x.dataset.upwho as 'resp' | 'outer', id = x.dataset.id, v = x.value.trim().slice(0, 60);
    return store.change((p) => { const f = p.features.find((y) => y.id === id); if (f?.kind === 'graphic' && canEdit(p, f.layer)) { if (v) f[key] = v; else delete f[key]; } });
  }
  if (x.dataset.upunit) { const n = orgNodes().find((y) => y.id === x.value) ?? null; return placeHigher(x.dataset.upunit as 'own' | 'foe', n); }
  if (k) settings.analysis = x.checked ? [...settings.analysis, k] : settings.analysis.filter((y) => y !== k);
  else if (x.dataset.upfoe !== undefined) { settings.estMap = x.checked; saveSettings(settings); renderPlanMap(); return renderLeft(); }
  else if (x.dataset.hard !== undefined) { settings.showHard = x.checked; saveSettings(settings); renderPlanMap(); renderTerrainOverlay(); if (session) renderGame(); return renderLeft(); }
  else if (x.dataset.pass !== undefined) return setPass({ ...settings.pass, on: x.checked }); else return;
  saveSettings(settings); drawAnalysis(); renderTerrainOverlay(); layerPicker.render();
});

/** Plaanis valitud oma üksus, millele saab missiooni anda; tühi, kui valitud märk selleks ei sobi. */
const plannedSel = () => { const ids = activeIds(); return gameUnits(store.plan).filter(({ f }) => (f.id === selected || ids.includes(f.id)) && affSide(f.aff) === planSide() && canPlace(store.plan, f)).map(({ f }) => f.id); };
// --- Aktiivsed üksused planeerimisel: koos liigutamine, reserv, suund ja rivistus (group.ts) ---

/** Klõpsuga, alaga või terve poole nupuga aktiivseks tehtud märgid. `selected` on neist viimane. */
let active = new Set<string>();
/** „Vali mitu“: klõps ja ala lisavad valikule ka ilma Ctrl-klahvita (puuteekraanil klahvi pole). */
let planMulti = false;
/** Millist suunda järgmine klõps kaardil annab. */
let dirAim: 'watch' | 'front' | null = null;
/** Viimane rivistus: sama rühma liigutamisel või pööramisel tehakse see uue koha maastiku järgi uuesti. */
let lastForm: { kind: Formation; key: string } | null = null;
const groupKey = (ids: string[]) => [...ids].sort().join();
/** Üksused, mida praegune kasutaja tohib paigutada. */
const movable = (s?: Side) => (store.locked ? [] : store.plan.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && !f.reserve && !!gameTypeOf(f) && !!affSide(f.aff) && (!s || affSide(f.aff) === s) && canPlace(store.plan, f)));
function activeIds(): string[] {
  // mujal valitud üksus (loend, uus märk) asendab rühma
  const only = selected && !active.has(selected) ? new Set([selected]) : active;
  return movable().filter((f) => only.has(f.id)).map((f) => f.id);
}
/** Mitme üksuse valimise järel ütleb, mida nendega teha saab. */
const pickedNote = (n: number) => { if (n > 1) toast(t(mode === 'play' ? 'pickedPlay' : 'pickedPlan').replace('{n}', String(n))); };
/** Märgi taga olevad üksused: koondatud rühma või kompanii märgil kõik selle liikmed. */
const membersOf = (fid: string) => mergedMembers.get(fid) ?? [fid];
function setActive(ids: string[]) {
  active = new Set(ids); dirAim = null; selFire = null;
  selected = ids.at(-1) ?? null;
  closeUnitMenu(); renderPlanMap(); renderLeft(); renderRight();
}
const formed = (ids: string[], kind: Formation, laid: { text: string }[]) => { lastForm = { kind, key: groupKey(ids) }; if (laid.length) toast(laid.map((x) => x.text).join(' ')); };
/** Teeb rivistuse; `step` = false jätab selle eelmise muudatuse osaks (tagasivõtmine võtab mõlemad korraga). */
function formUp(ids: string[], kind: Formation, step = true) {
  if (!store.plan.area) return toast(t('needArea'));
  let laid: { text: string }[] = [];
  const go = (p: Plan) => { laid = arrangeGroup(p, ids, kind, tomClamp).map((a) => ({ text: arrangedText(kind, a) })); };
  if (step) store.change(go); else store.live(go);
  formed(ids, kind, laid);
}
function groupAct(k: string) {
  const ids = activeIds();
  if (k === 'all-b' || k === 'all-r') return setActive(movable(k === 'all-b' ? 'b' : 'r').map((f) => f.id));
  if (k === 'pick') return armPick();
  if (k === 'multi') { planMulti = !planMulti; if (planMulti && tool !== 'select') setTool('select'); return renderQuick(); }
  if (k === 'none') { planMulti = false; return setActive([]); }
  if (!ids.length) return;
  if (k === 'line' || k === 'march') return formUp(ids, k);
  if (k === 'watch' || k === 'front') { dirAim = dirAim === k ? null : k; if (dirAim) { if (tool !== 'select') setTool('select'); toast(t(k === 'watch' ? 'grpAimWatch' : 'grpAimFront')); } return renderQuick(); }
  if (k === 'reserve') { store.change((p) => { for (const f of p.features) if (f.kind === 'symbol' && ids.includes(f.id)) { f.reserve = true; f.route = []; } }); setActive([]); }
}
/** Suund rühma keskelt klõpsatud kohta: kõigil aktiivsetel sama. */
function aimAt(ll: LngLat) {
  const k = dirAim!;
  dirAim = null;
  face(k, ll);
}
function face(k: 'watch' | 'front', ll: LngLat) {
  const ids = activeIds(), list = movable().filter((f) => ids.includes(f.id));
  if (!list.length) return renderQuick();
  const c = [0, 1].map((i) => list.reduce((n, f) => n + f.pos[i], 0) / list.length), mils = milsTo((ll[0] - c[0]) * Math.cos((c[1] * Math.PI) / 180), c[1] - ll[1]);
  store.change((p) => { for (const f of p.features) if (f.kind === 'symbol' && ids.includes(f.id)) f[k] = mils; });
  if (k === 'front' && lastForm && lastForm.key === groupKey(ids)) formUp(ids, lastForm.kind, false);
}
/** Struktuuriüksuse valik mängijate valikus: üksused lähevad oma poole serva ja jäävad aktiivseks. */
function pickStructure(s: Side, node: string) {
  // valik jääb aknasse ka siis, kui üksusi kohe kaardile panna ei saa
  const keep = (p: Plan) => { p.structure = { ...p.structure, [s]: node || undefined }; };
  if (!node) return store.change(keep);
  // ilma mängualata oodatakse: valiku all on püsiv selgitus ja mänguala nupp (areaWaitHtml), üksused paneb kaardile readArea
  if (!store.plan.area) return store.change(keep);
  const got: { r: ReturnType<typeof placeStructure> } = { r: 'empty' };
  store.change((p) => { keep(p); got.r = placeStructure(p, orgNodes(), s, node, { add: mayAdd(s), move: (f) => canSetUp(p, f), ...estPlacing(p, s) }); });
  const done = got.r;
  // vigase valiku korral plaan ei muutunud: tühi samm võetakse tagasi
  if (typeof done === 'string') { store.undo(); store.change(keep); return toast(t(done === 'tooMany' ? 'strMany' : done === 'needArea' ? 'needArea' : 'strEmpty')); }
  setActive(done.ids);
  formed(done.ids, 'line', [{ text: arrangedText('line', done.laid) }]);
  const b = store.plan.area.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30 });
}

// --- 1. Olukord: vastase ja omade positsioonid, reserv ja ajutine allutamine (situation.ts) ---

/** Millist kasutamata üksust oodatakse kaardile ("s:märk" või "n:struktuuri üksus"). */
let sitPut: { key: string; side: Side } | null = null;
const affSide = (a: Aff): Side | null => (a === 'F' ? 'b' : a === 'H' ? 'r' : null);
const nodeName = (id?: string) => orgNodes().find((n) => n.id === id)?.name;
/** Struktuurist tohib uusi üksusi lisada enda plaanis ja admin; poole mängija saab lisada ainult vastast (oma hinnang). */
const mayAdd = (side: Side) => !store.locked && !store.plan.op?.stage && (!store.plan.op || store.plan.op.as === 'a' || store.plan.op.as !== side);
/** Valmis mängus on poole pandud vastase struktuur oletus, enda plaanis (osa K) mängu päris vastane. */
const estPlacing = (p: Plan, s: Side) => (p.op && p.op.as !== 'a' && s !== p.op.as ? { est: p.op.as } : {});
const unplaced = (side: Side) => spareNodes(orgNodes(), side, store.plan.features.flatMap((f) => (f.kind === 'symbol' && affSide(f.aff) === side ? [f.org] : [])));

function planSit(): { foe: string; ours: string } {
  const p = store.plan, me = planSide(), on = new Set(plannedSel());
  const side = (s: Side): SitSide => {
    const mine = (r: boolean) => gameUnits(p, r).filter(({ f }) => affSide(f.aff) === s).map(({ f, type }) => ({
      id: f.id, name: [f.designation, t(`ut_${type}`)].filter(Boolean).join(' '), on: on.has(f.id) || selected === f.id, can: !store.locked && canPlace(p, f),
      sub: f.att ? `${t('attNow')}: ${nodeName(f.att) ?? '–'}` : nodeName(f.org),
    }));
    return { side: s, map: mine(false), reserve: mine(true), spare: mayAdd(s) ? unplaced(s).list : [], placing: sitPut?.key ?? '', help: t('sitHelp') };
  };
  // oma oletused on vastase loendis eraldi märkega
  const guess = estUnits(p, me).map((x) => ({ id: x.id, name: [x.designation, x.app6 ? app6Name(x.app6) : nameOf(entry(x.key))].filter(Boolean).join(' '), on: selected === x.id, sub: t('estShort') }));
  const f = store.find(selected), can = f?.kind === 'symbol' && affSide(f.aff) === me && !store.locked && canPlace(p, f) && !!gameTypeOf(f);
  const attach = can ? attachHtml({ name: [(f as SymbolFeature).designation, t(`ut_${gameTypeOf(f as SymbolFeature)!}`)].filter(Boolean).join(' '), now: (f as SymbolFeature).att, nodes: orgOptions(me), give: true, take: false }, esc) : '';
  const foe = side(otherSide(me));
  return { foe: sitSideHtml({ ...foe, map: [...foe.map.map((x) => (sideNow(p) ? { ...x, sub: [t('realFoe'), x.sub].filter(Boolean).join(' · ') } : x)), ...guess] }, esc), ours: sitSideHtml(side(me), esc) + attach };
}
function gameSit(me: Side = session?.side ?? 'b'): Section[] {
  const v = state?.view;
  if (!v || !session) return [];
  const sc = session.scenario, foe: Side = me === 'b' ? 'r' : 'b';
  const orgOf = (u: UnitView) => sc.units.find((x) => x.id === rootOf(u))?.org;
  const row = (u: UnitView) => ({ id: u.id, name: u.name || t(`ut_${u.type}`), on: gameSet.has(u.id), sub: u.att ? `${t('attNow')}: ${nodeName(u.att) ?? '–'}` : [nodeName(orgOf(u)), unitStatus(u)].filter(Boolean).join(' · ') });
  const res = (s: Side) => (sc.reserve ?? []).filter((u) => u.side === s).map((u) => ({ id: u.id, name: u.name }));
  const list: SitSide[] = [
    { side: foe, placing: '', spare: [], reserve: res(foe),
      map: [...v.units.filter((u) => u.side === foe).map(row), ...v.contacts.map((c) => ({ id: `c:${c.id}`, name: t(`ut_${c.type}`), sub: `${t('lastSeen')} ${clockAt(c.t)}` }))] },
    { side: me, placing: '', spare: [], reserve: res(me), map: v.units.filter((u) => u.side === me).map(row), help: t('sitGameHelp') },
  ];
  const u = v.units.find((x) => x.id === gameSel && x.side === me), take = session.role.kind === 'side' && !!u && !session.cmd.has(u.id);
  const what = u && (part?.id === u.id ? `${u.name} (${part.slots.length} ${t('men')})` : u.name);
  const attach = u && !v.over && session.attach ? attachHtml({ name: what!, now: part ? undefined : u.att, nodes: orgOptions(me), give: session.cmd.has(u.id), take }, esc) : '';
  return [{ id: 'foe', title: t('sec_foe'), body: sitSideHtml(list[0], esc) }, { id: 'ours', title: t('sec_ours'), body: sitSideHtml(list[1], esc) + attach }];
}
function sitClick(b: HTMLElement): boolean {
  const d = b.dataset;
  if (d.sitgo) {
    if (mode === 'plan') {
      const f = store.find(d.sitgo);
      if (f?.kind !== 'symbol') return true;
      selected = f.id; renderLeft(); renderPlanMap();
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
  else store.change((p) => { p.features.push(...withCrewRides(orgNodes(), nodeSymbols(orgNodes(), unplaced(side).free, id, side, p.activeLayer, ll), side, p.activeLayer).map((f) => ({ ...f, ...estimated(f.aff, sideNow(p)) }))); });
  if (isNarrow()) togglePanel('left', true);
}
$('left').addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  if (el.id !== 'attTo') return;
  if (mode === 'play') { if (gameSel) session?.attach?.({ unitId: gameSel, ...(part ? { slots: part.slots } : {}), to: el.value || null }); return; }
  store.change((p) => { const f = p.features.find((x) => x.id === selected); if (f?.kind === 'symbol') { if (el.value) f.att = el.value; else delete f.att; } });
});

/** Missioon üksuse menüüst: järgmine klõps kaardil näitab sihtkoha, sama missiooni teine valik loobub sellest. */
function pickMission(name: string) {
  const m = MISSION_KINDS.find((k) => k === name) ?? null;
  missionAim = missionAim === m ? null : m;
  if (mode === 'play') aim = 'move'; else { tool = 'select'; placing = null; draft = []; }
  renderLeft(); renderFlyout();
  if (!missionAim) return;
  toast(t('trAim').replace('{m}', t(`ms_${missionAim}`).toLowerCase()));
  if (isNarrow()) togglePanel('left', false);
}
/** Mängus: missioon valitud üksustele antud kohta. */
function playMission(kind: MissionKind, to: Pt) {
  for (const [u, p] of spread(selectedUnits(), to)) give({ kind: 'mission', unitId: u.id, mission: kind, to: p });
}
/** Missioon paremklõpsu kohta: sihtkohta teist korda ei klõpsata. */
function missionHere(name: string, ll: LngLat) {
  const m = MISSION_KINDS.find((k) => k === name);
  if (!m) return;
  missionAim = null;
  if (mode === 'play') { aim = 'move'; playMission(m, toLocal(session!.scenario.bbox, ...ll)); } else planMission(m, ll, false);
  toast(t('msGiven').replace('{m}', t(`ms_${m}`).toLowerCase()));
  renderLeft();
}
/** Missiooni sihtkoht iga üksuse jaoks: rühm hoiab oma paigutust, aga mitte laiemalt kui 150 m keskpunktist. */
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
function playSections(col?: Side): Section[] {
  if (session instanceof ReplaySession) return replaySections(session);
  const own = commandedUnits().filter((u) => !col || u.side === col), c = orderContext(), host = session!.isHost, v = state?.view, off = host ? '' : 'disabled';
  const noPause = canPause() ? '' : 'disabled';
  const sides: Side[] = col ? [col] : v?.all && session!.role.kind === 'admin' ? ['b', 'r'] : [session!.side], sc = session!.scenario;
  const nameOfUnit = (id: string) => v?.units.find((u) => u.id === id)?.name || sc.units.find((u) => u.id === id)?.name || '–';
  const fires = sides.flatMap((x) => firesOf(sc, x));
  const run: Section = { id: 'run', title: t('sec_run'), body: `<p class="small">${esc(t('hudClock'))} <b>${v ? clockAt(v.t) : ''}</b> · ${esc(t('hudElapsed'))} <b>${v ? fmtTime(v.t) : ''}</b></p><div class="clock"><button id="gPause" class="${state?.paused ? '' : 'on'}" ${noPause}>${esc(state?.paused ? t('resume') : t('pause'))}</button></div>
      <div class="chips" role="group" aria-label="${esc(t('speed'))}">${SPEEDS.map((x) => `<button data-sp="${x}" class="${state?.speed === x ? 'on' : ''}" ${off}>${x.toLocaleString(lang() === 'en' ? 'en' : 'et')}×</button>`).join('')}</div>
      <div class="chips" role="group" aria-label="${esc(t('jump'))}">${JUMP_MINUTES.map((x) => `<button data-jp="${x}" ${host && !state?.jumping && !v?.over ? '' : 'disabled'}>+${x < 60 ? `${x} min` : `${x / 60} h`}</button>`).join('')}</div>
      <div class="tools wide">${state?.jumping ? `<button data-jx="stop" class="on" ${off}>${esc(t('jumpCancel'))}</button>` : `<button data-jx="toggle" role="switch" aria-checked="${!state?.jumpThrough}" class="${state?.jumpThrough ? '' : 'on'}" ${off}>${state?.jumpThrough ? '☐' : '☑'} ${esc(t('jumpStopBtn'))}</button>`}</div>
      <p class="small">${esc(state?.jumping ? t('jumping') : t(state?.jumpThrough ? 'jumpThroughH' : 'jumpHelp'))}</p>` };
  const orders: Section = { id: 'orders', title: t('sec_orders'), body: `${ordersHtml(c)}<div class="tools">${lookButton()}</div><p class="small">${esc(isFireAim(aim) ? t('aimHelp') : own.length ? t('orderHelp') : t('nothingCommand'))}</p>` };
  const mine: Section = { id: 'units', title: t('sec_units'), body: `${own.length > 1 ? `<div class="row"><button id="uAll">${esc(t('selectAll'))}</button><button id="uMulti" class="${multiSelect ? 'on' : ''}">${esc(t('multi'))}</button></div>` : ''}
      <div class="units">${own.map((u) => `<button data-u="${esc(u.id)}" class="${gameSet.has(u.id) ? 'on' : ''}"><span class="u"><b>${esc(u.name)}</b><small>${esc(unitStatus(u))}</small>
      <span class="bars"><i class="hp" style="width:${Math.max(0, u.hp)}%"></i><i class="am" style="width:${u.ammo ?? 0}%"></i><i class="su" style="width:${u.supp ?? 0}%"></i></span></span></button>`).join('')}</div>` };
  const fir: Section = { id: 'fir', title: t('sec_fir'), body: fires.length ? fires.map((x) => {
      const done = v?.fired.includes(x.id);
      return `<div class="card"><b>${esc(x.name)}</b> <span class="small">${esc(triggerText(x, sc.startMin ?? 600))}</span><p>${esc(nameOfUnit(x.unit))}: ${x.rounds} × ${esc(t(SHELL_NAME[x.shell]).toLowerCase())}. ${esc(x.what)}</p>
        ${x.why || x.end ? `<p class="small">${esc([x.why, x.end].filter(Boolean).join('. '))}</p>` : ''}
        <button data-fire="${esc(x.id)}" data-unit="${esc(x.unit)}" ${done || !session!.cmd.has(x.unit) || !v?.units.some((u) => u.id === x.unit) ? 'disabled' : ''}>${esc(t(done ? 'fireDoneT' : 'fireNow'))}</button></div>`;
    }).join('') : `<p class="small">${esc(t('noFires'))}</p>` };
  const ammo: Section = { id: 'ammo', title: t('sec_ammo'), note: supplyNote(sc, own), body: supplyHtml(sc, own, esc) };
  const dmg: Section = { id: 'dmg', title: t('sec_dmg'), body: v ? damageHtml(reports, !!v.all, v.side, esc) : '' };
  const rep: Section = { id: 'rep', title: t('sec_rep'), body: `<div id="events">${reports.slice(-80).reverse().map(reportRow).join('')}</div>` };
  const brief: Section = { id: 'brief', title: t('sec_brief'), body: briefReadHtml(sides.flatMap(tiersOf).map((k) => [k, sc.briefs?.[k]]), nameOfUnit) };
  const common = !col || col === mainCol();
  return [
    roleSection(), ...(common ? [run, ...adminSection()] : []), brief,
    { id: 'own', title: t('sec_own'), body: '', kids: [{ id: 'sit', title: t('sec_sit'), body: '', kids: gameSit(col) }, { id: 'bat', title: t('sec_bat'), body: '', kids: [fir, orders, mine, ammo] }] },
    ...(common ? [{ id: 'log', title: t('sec_log'), body: '', kids: [rep, dmg, ...(session!.observer ? [{ id: 'acts', title: t('sec_acts'), body: actsHtml((session as NetSession).acts, sc, clockAt, esc) }] : [])] }] : []),
  ];
}

// --- Admini osa mängu ajal (admin.ts): nähtavus, korrektuurid ja hetkeseisu salvestamine; salvestada saab ka mängu looja ---

/** Kas korrektuurid on käsil: siis valib klõps kaardil üksuse ja klõps tühjal kohal viib selle sinna. */
let fixing = false;
const canFix = () => fixing && !!state?.paused && !!state?.eye && !!currentUser()?.admin && !!session?.fix;
function adminSection(): Section[] {
  const adm = !!state?.eye, over = !!state?.view.over, save = !!session?.isHost && session instanceof NetSession && !over;
  // poole valinud admin näeb ainult oma poolt, aga mängijate nähtavuse reegel jääb tema muuta
  const rule = !adm && !over && session instanceof NetSession && !!currentUser()?.admin;
  if (!state || (!adm && !save && !rule)) return [];
  // vaatleja muudab ainult seda, kelle silmadega ta ise vaatab
  if (session!.observer) return state.eye ? [{ id: 'adm', title: t('wtEye'), body: eyeHtml(state.eye, true, esc, 'wtEye') }] : [];
  const u = state.view.units.find((x) => x.id === gameSel);
  return [{ id: 'adm', title: t(adm || rule ? 'sec_adm' : 'snapTitle'), body: `${adm ? visionHtml(state.view.vision, state.eye!, session!.role.kind === 'admin', esc) : rule ? `<label for="gVision">${esc(t('visTitle'))}</label>${visionSelect('gVision', state.view.vision, esc)}` : ''}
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
    ...(s.replay.command ? [{ id: 'aarcmd', title: t('aarCmdT'), body: commandHtml(s) }] : []),
    ...(s.plan.length ? [{ id: 'aarplan', title: t('aarPlanT'), body: planStepsHtml(s) }] : []),
    { id: 'aarord', title: t('aarOrders'), body: ordersLogHtml(s, clockAt) },
    { id: 'aarcmp', title: t('aarCompare'), body: compareHtml(s, clockAt) },
    { id: 'aardmg', title: t('aarDmgT'), body: damageListHtml(s, clockAt) },
    { id: 'rep', title: t('sec_rep'), body: `<div id="events">${reports.slice(-80).reverse().map(reportRow).join('')}</div>` },
    { id: 'brief', title: t('sec_brief'), body: briefReadHtml(s.sides.flatMap(tiersOf).map((k) => [k, s.scenario.briefs?.[k]]), nameOfUnit) },
  ];
}

// --- Tööriista valik: samad funktsioonid on vasakul menüül ja kiirmenüül ---
/** Tingmärkide aken avaneb selle poole märkidega, kelle plaani tehakse, või antud poolega. */
function openSymbols(aff: Aff = ownAff(planSide())) { gal.aff = aff; setTool('symbol'); }
function setTool(x: Tool) {
  closeUnitMenu(); picker.cancel();
  const had = tool === 'force';
  if (x !== 'force') tacticPick = null;
  fly = null; placing = null; tool = x; draft = []; drawLabel = ''; drawFoe = false; drawUp = false; drawEst = false; drawEstSym = false; drawUpSym = null; upNode = null; drawWhen = '';
  renderLeft(); renderFlyout(); renderDraft();
  if (had) renderRight();
}
/** Üksuse märk ülema käsu juurde: jalaväe märk või struktuurist valitud üksus oma nime ja suurusega. */
function placeHigher(who: 'own' | 'foe', node: OrgNode | null = null) {
  gal.tab = 'main'; gal.key = 'inf';
  if (node) gal.echelon = { bde: 'H', bn: 'F', coy: 'E', plt: 'D', sqd: 'B', half: 'A', pos: 'A' }[node.kind];
  openSymbols((who === 'foe' ? foeAff : ownAff)(planSide()));
  drawUpSym = who; drawEstSym = who === 'foe'; upNode = node;
  if (who === 'foe' && !settings.estMap) { settings.estMap = true; saveSettings(settings); renderPlanMap(); }
  if (isNarrow()) togglePanel('left', false);
  renderLeft(); renderFlyout();
}
/** Vastase oletatav löök: poole enda hinnang, mis peab joonistades kohe ka näha olema. */
function foeTool(g: GraphicType, label = '') {
  setTool(`g:${g}`); drawFoe = true; drawLabel = label;
  if (!settings.estMap || !settings.showE.graphics) { settings.estMap = settings.showE.graphics = true; saveSettings(settings); renderPlanMap(); }
  renderLeft();
}
function routeTool() {
  const f = store.find(selected);
  if (!f || f.kind !== 'symbol') return toast(t('nothingSelected'));
  if (!canPlace(store.plan, f)) return toast(t(lockedText(f)));
  setTool('route');
}
function tomReady() {
  const net = session as NetSession;
  sendDraft();
  net.sendReady(!net.tom!.ready[net.side]);
}

// --- Kiirmenüü kaardi all (nupurea teeb quickbar.ts) ---
let quickRows: QuickRows = ['', ''];
function renderQuick() {
  const el = $('quick'), s = inTom() ? session!.tom! : null;
  el.hidden = s?.phase === 'wait' || session instanceof ReplaySession;
  if (el.hidden) return;
  const ready = s?.write ? { on: s.ready[session!.side], label: t(s.ready[session!.side] ? 'tomReadyOn' : s.phase === 'think' ? 'tomReadyThink' : 'tomReadyPlan') } : undefined;
  quickRows = mode === 'play'
    ? quickPlayHtml(orderContext(), { paused: state?.paused !== false, canPause: canPause(), endex: canEnd() ? endexBtn() : '', multi: multiSelect, pick: picker.armed }, esc)
    : quickPlanHtml({ tool, foe: drawFoe, side: planSide(), both: twoMenus(), edit: !store.locked && s?.phase !== 'think' && !store.plan.op?.stage, look: !!look, ready, group: { n: activeIds().length, sides: (['b', 'r'] as Side[]).filter((x) => movable(x).length), multi: planMulti, pick: picker.armed, aim: dirAim } }, esc);
  el.classList.toggle('shut', !ui.quick);
  morph(el, quickFrame(ui.quick, quickRows, esc));
}
$('quick').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'), q = b?.dataset.q;
  // kirjal ja riba tühjal kohal vahetab klõps ridu; keelatud nupu klõps jõuab brauserist siia ilma nuputa
  if (q === 'toggle' || (!b && !document.elementFromPoint(e.clientX, e.clientY)?.closest('button'))) { ui.quick = nextQuick(ui.quick, quickRows); saveSettings(settings); return renderQuick(); }
  if (!b || b.disabled) return;
  if (q === 'look') return look || lookPicking ? closeLook() : openLook();
  if (mode === 'play') {
    if (b.dataset.o) runOrder(b.dataset.o);
    if (q === 'pause') session?.control({ paused: !state?.paused });
    if (q === 'all') selectUnits(commandedUnits().map((u) => u.id), false);
    if (q === 'pick') armPick();
    if (q === 'multi') { multiSelect = !multiSelect; renderLeft(); }
    return;
  }
  if (b.dataset.g) return groupAct(b.dataset.g);
  // teine klõps samal nupul lõpetab tööriista
  if (b.dataset.qs) return activateCol(b.dataset.qs as Side);
  if (b.dataset.qf) return tool === `g:${b.dataset.qf}` && drawFoe ? setTool('select') : foeTool(b.dataset.qf as GraphicType);
  if (b.dataset.qg) { const g: Tool = `g:${b.dataset.qg as GraphicType}`; return setTool(tool === g && !drawFoe ? 'select' : g); }
  if (q === 'symbol' && tool !== q) return openSymbols();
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
  const two = twoMenus(), list = two ? sideSections('b') : mode === 'plan' ? planSections() : playSections(), shut = two ? (['b', 'r'] as Side[]).filter(colShut).length : 0;
  document.body.classList.toggle('pins-left', anyPin(list, ui.pins) || (two && anyPin(sideSections('r'), ui.pins)));
  document.body.classList.toggle('duo', two);
  document.body.classList.toggle('shut1', shut === 1);
  document.body.classList.toggle('shut2', shut === 2);
  morph(el, two ? twoMenusHtml() : sectionsHtml(withLog(list, mode === 'plan' ? planSide() : state?.view.side ?? session?.side ?? planSide()), ui, { pin: t('pin') }, esc));
  renderQuick();
  renderSide();
  renderWho();
  renderSheet();
  if (mode === 'play') { const b = document.getElementById('gPause'); if (b) b.onclick = () => session?.control({ paused: !state?.paused }); return; }
  // planeerimise nupud (avatud osades)
  const on = (id: string, fn: () => void) => { for (const b of document.querySelectorAll<HTMLElement>(`[id="${id}"]`)) b.onclick = fn; };
  for (const [id, k] of [['fTasks', 'tasks'], ['fWorks', 'works']] as const) on(id, () => {
    const open = fly === k && !drawUp;
    if (drawUp) setTool('select'); // ülema käsu valik jääb pooleli: siit joonistatakse enda käsku
    fly = open ? null : k;
    if (tool === 'symbol') tool = 'select';
    renderLeft(); renderFlyout();
  });
  on('tSelect', () => setTool('select'));
  on('tRoute', routeTool);
  on('tDelete', () => setTool('delete'));
  on('aUndo', () => store.undo());
  on('aRedo', () => store.redo());
  for (const g of GRAPHIC_TYPES) on('g_' + g, () => setTool(`g:${g}`));
  if (inTom()) {
    const net = session as NetSession, s = net.tom!;
    on('tomReady', tomReady);
    on('tomNext', () => { sendDraft(); net.control({ next: true }); });
    on('tomPause', () => net.control({ paused: !s.paused }));
  }
  on('aArea', () => void setArea());
  on('aArea2', () => (tool === 'area' ? setTool('select') : drawArea()));
}

// --- Tuletoetuse maatriks ja FPV/ISR plaan laia tabelina (sheets.ts) ---
let sheet: SheetKind | null = null;
function renderSheet() {
  let el = document.getElementById('sheet');
  if (!sheet || mode !== 'plan') { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'sheet';
    document.body.appendChild(el);
    el.addEventListener('change', (e) => applyField(e.target as HTMLInputElement, tiers().edit, (fn) => store.change(fn), byNow()));
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.close !== undefined) { sheet = null; return renderLeft(); }
      // uus tuleülesanne vajab sihtkohta kaardil: tabel läheb eest ära
      if (b.dataset.b === 'ftAdd') { sheet = null; placing = 'new'; tool = 'select'; return renderLeft(); }
      if (b.dataset.b) applyButton(b.dataset.b, b.dataset.id ?? '', tiers().edit, (fn) => store.change(fn));
    });
  }
  morph(el, sheetHtml(sheet, store.plan, tiers(), sideUnits(store.plan, planSide())));
}

/** Käsunupud rühmade kaupa: sama loend on vasakus menüüs ja üksuse enda menüüs kaardil. */
const ordersHtml = (c: OrderContext) => ORDER_GROUPS.map((g) => {
  const list = ORDERS.filter((o) => o.group === g.id && (o.visible?.(c) ?? true));
  return list.length ? `<div class="grp">${esc(t(g.label))}</div><div class="tools">${list.map((o) =>
    `<button data-o="${o.id}" class="${o.active?.(c) ? 'on' : ''}" ${orderEnabled(o, c) ? '' : 'disabled'}><span>${esc(o.label(c))}</span><kbd>${esc(keyLabel(o.key))}</kbd></button>`).join('')}</div>` : '';
}).join('');

// --- Üksuse menüü kaardil (unitmenu.ts): klõps ikoonil, paremklõps või pikk vajutus ---
let menuTab: MenuTab = 'plan';
let menuAt = { x: 0, y: 0 };
let menuFor: string | null = null;
/** Mängu etapp kiirmenüü päises. */
function stage(): Key {
  if (mode === 'play') return state?.view.over ? 'stOver' : state?.paused ? 'stPaused' : 'stBattle';
  if (inTom() && session!.tom!.phase === 'think') return 'stThink';
  return !store.plan.area ? 'stArea' : movable().length ? 'stPlan' : 'stPlace';
}
/** Paremklõpsu koht kaardil, kui menüü ei avanenud oma üksuse märgil: sinna läheb menüüst valitud missioon. */
let menuTo: LngLat | null = null;
/** `fid` = null: menüü aktiivsetele üksustele või, kui neid pole, etapi üldised tegevused. */
function openUnitMenu(fid: string | null, x: number, y: number) {
  closeUnitMenu();
  if (mode === 'play') {
    if (!session || !state || session instanceof ReplaySession) return;
    const ids = fid ? membersOf(fid).filter((id) => session!.cmd.has(id)) : [];
    // võõral märgil käib menüü valitud üksuste kohta ja see koht on missiooni siht
    if (fid && !ids.length) { if (!selectedUnits().length) return; fid = null; }
    if (!ids.every((id) => gameSet.has(id))) selectUnits(ids, false);
  } else if (fid && mergedMembers.has(fid)) {
    const all = membersOf(fid), ids = movable().filter((f) => all.includes(f.id)).map((f) => f.id), was = activeIds();
    if (!ids.length) return;
    if (!ids.every((id) => was.includes(id))) setActive(ids);
  } else if (fid && !store.find(fid)) return;
  menuFor = fid;
  menuTo = fid ? null : map.unproject([x, y]).toArray() as LngLat;
  const el = document.createElement('div');
  el.id = 'unitMenu';
  $('map').appendChild(el);
  menuAt = { x, y };
  el.onclick = (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) unitMenuClick(b); };
  fillUnitMenu();
}
function fillUnitMenu() {
  const el = document.getElementById('unitMenu');
  if (!el) return;
  if (mode === 'play') {
    const units = selectedUnits();
    const over = !!state?.view.over, top = stageRow(t(stage()), esc) + (over ? '' : matesHtml() + battleRow(orderContext(), esc) + (units.length === 1 && UNITS[units[0].type].seats ? boardOf(units[0]) : ''));
    if (!units.length) el.innerHTML = emptyMenu(t(stage()), over ? [] : [['all', 'selectAll'], ['pick', 'pickArea'], ['look', 'look'], ...(canPause() ? [['pause', state?.paused ? 'resume' : 'pause'] as [string, Key]] : [])], esc);
    else el.innerHTML = unitMenuFrame(units.length > 1 ? t('selectedN').replace('{n}', String(units.length)) : units[0].name, over ? 'admin' : menuTab, playUnitMenu(over ? 'admin' : menuTab, orderContext(), esc, !!menuTo), esc, top);
  } else {
    const ids = activeIds(), f = menuFor || ids.length ? store.find(selected) : undefined, st = stageRow(t(stage()), esc);
    if (!f) {
      const sides = (['b', 'r'] as Side[]).filter((x) => movable(x).length);
      el.innerHTML = emptyMenu(t(stage()), store.locked ? [['look', 'look']] : [...(store.plan.area ? [] : [['setarea', 'setArea'] as [string, Key]]), ...sides.map((x): [string, Key] => [`all-${x}`, x === 'b' ? 'grpAllB' : 'grpAllR']),
        ...(sides.length ? [['pick', 'pickArea'] as [string, Key]] : []), ['symbol', 'addSymbol'], ['undo', 'undo'], ['redo', 'redo'], ...(store.plan.area ? [['look', 'look'] as [string, Key]] : [])], esc);
    } else if (ids.length > 1) {
      el.innerHTML = planGroupMenu(t('selectedN').replace('{n}', String(ids.length)), st + matesHtml() + groupRow(ids.length, esc), { mission: plannedSel().length > 0, route: movable().some((x) => ids.includes(x.id) && x.route.length > 0), here: !!menuTo }, esc);
    } else if (f.kind === 'graphic') el.innerHTML = graphicMenu(graphicTitle(f.gtype, f), { can: canChange(store.plan, f) && !store.locked, name: f.label, color: f.color, bend: canBend(f), sided: isSideMark(f.gtype) }, esc);
    else el.innerHTML = unitMenuFrame([f.designation, f.app6 ? app6Name(f.app6) : nameOf(entry(f.key))].filter(Boolean).join(' '), menuTab,
      planUnitMenu(menuTab, { can: canPlace(store.plan, f) && !store.locked, side: planSide(), name: f.designation, mission: plannedSel().length > 0, route: f.route.length > 0, here: !!menuTo }, esc), esc, realHtml(f, sideNow(store.plan), esc) + (menuTab === 'plan' ? estimateHtml(store.plan, f, orgNodes(), canPlace(store.plan, f) && !store.locked, esc) : '') + st + matesHtml() + groupRow(ids.length, esc));
  }
  // nimi läheb kaardile kohe kirjutamise ajal; tagasi võetakse see ühe sammuga
  const inp = el.querySelector<HTMLInputElement>('#umName');
  let first = true;
  // minu hinnang vastase üksuse kohta: salvestub samuti kirjutamise ajal
  el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-est]').forEach((x) => (x.oninput = () => {
    if (first) { store.checkpoint(); first = false; }
    store.live((p) => { const s = p.features.find((k) => k.id === selected); if (s?.kind === 'symbol' && s.est) s[x.dataset.est as 'info'] = x.value; });
  }));
  if (inp) {
    inp.oninput = () => {
      if (first) { store.checkpoint(); first = false; }
      store.live((p) => { const x = p.features.find((k) => k.id === selected); if (x?.kind === 'graphic') x.label = inp.value; else if (x) x.designation = inp.value.slice(0, 30); });
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { closeUnitMenu(); } };
  }
  // ikooni kõrvale, aga mitte üle kaardi serva; ikoon ise jääb nähtavale, kui ruumi on
  const box = $('map').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, gap = 30;
  const left = menuAt.x + gap + w < box.width ? menuAt.x + gap : menuAt.x - gap - w > 0 ? menuAt.x - gap - w : box.width - w - 4;
  el.style.left = `${Math.max(4, left)}px`;
  el.style.top = `${Math.max(4, Math.min(menuAt.y - 40, box.height - h - 4))}px`;
}
/** Joonise värv. Kui pool värvib oma plaanis joonise vastase värviks, on see tema hinnang vastasest. */
function recolour(p: Plan, x: GraphicFeature, c: GraphicFeature['color']) {
  const me = sideNow(p);
  x.color = c;
  if (x.est === c || c === 'k') delete x.est;
  else if (me && c !== me) x.est = me;
}
/** Kelle saab ühe klõpsuga koos valida: sama rühm, sama kompanii ja kõik, keda kasutaja juhib. */
function mates(): { name: string; ids: string[] }[] {
  const id = mode === 'play' ? gameSel : selected;
  const units = mode === 'play' ? commandedUnits().map((u) => ({ id: u.id, org: u.att ?? session!.scenario.units.find((x) => x.id === (u.part?.of ?? u.id))?.org }))
    : movable(affSide((store.find(id) as SymbolFeature).aff) ?? undefined);
  if (!id || !units.some((u) => u.id === id)) return [];
  const list = matesOf(units, orgNodes(), id).map((m) => ({ name: m.node.name, ids: m.ids }));
  return units.length > 1 && !list.some((m) => m.ids.length === units.length) ? [...list, { name: t('matesAll'), ids: units.map((u) => u.id) }] : list;
}
const matesHtml = () => { const now = mode === 'play' ? [...gameSet] : activeIds(); return matesRow(mates().map((m) => ({ name: m.name, n: m.ids.length, on: groupKey(m.ids) === groupKey(now) })), esc); };
function unitMenuClick(b: HTMLButtonElement) {
  const d = b.dataset;
  if (d.mates) {
    const { ids } = mates()[+d.mates];
    if (mode === 'play') { selectUnits(ids, false); closeUnitMenu(); } else setActive(ids);
    return pickedNote(ids.length);
  }
  if (d.umt) { menuTab = d.umt as MenuTab; return fillUnitMenu(); }
  if (d.umc) {
    const c = d.umc as GraphicFeature['color'];
    store.change((p) => { const x = p.features.find((k) => k.id === selected); if (x?.kind === 'graphic') recolour(p, x, c); });
    return fillUnitMenu();
  }
  closeUnitMenu();
  if (d.board) return boardClick(b);
  if (d.o) return runOrder(d.o);
  if (d.ms !== undefined) return menuTo ? missionHere(d.ms, menuTo) : pickMission(d.ms);
  if (d.g) return groupAct(d.g);
  if (d.qf) return foeTool(d.qf as GraphicType);
  if (d.qg) return setTool(`g:${d.qg as GraphicType}`);
  const f = store.find(selected), u = mode === 'play' ? state?.view.units.find((k) => k.id === gameSel) : undefined;
  switch (d.um) {
    case 'look': return openLook();
    case 'all': return selectUnits(commandedUnits().map((k) => k.id), false);
    case 'all-b': case 'all-r': return groupAct(d.um);
    case 'pick': return armPick();
    case 'pause': return void session?.control({ paused: !state?.paused });
    case 'setarea': return void setArea();
    case 'symbol': return openSymbols();
    case 'undo': return void store.undo();
    case 'redo': return void store.redo();
    case 'unselect': return selectUnits([], false);
    case 'info': openSec('props'); togglePanel('right', true); renderSide(); return void document.getElementById('rprops')?.scrollIntoView({ block: 'nearest' });
    case 'center': { const at = u ? toLngLat(session!.scenario.bbox, u.x, u.y) : f?.kind === 'symbol' ? f.pos : null; if (at) map.easeTo({ center: at }); return; }
    case 'route': return routeTool();
    case 'noroute': { const ids = new Set([...activeIds(), selected]); return void store.change((p) => { for (const x of p.features) if (x.kind === 'symbol' && ids.has(x.id)) { x.route = []; delete x.task; } }); }
    case 'copy':
      if (f?.kind !== 'symbol') return;
      return store.change((p) => { const id = uid(); p.features.push({ ...structuredClone(f), id, pos: [f.pos[0] + 0.0012, f.pos[1]], route: [] }); selected = id; });
    case 'delete': if (f) { selected = null; store.change((p) => (p.features = p.features.filter((k) => k.id !== f.id))); } return;
  }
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
  const what = (u.supp ?? 0) >= PINNED ? 'st_pinned' : u.fire ? 'st_mission' : u.firing ? 'st_fire' : moving ? 'st_moving' : u.shelter ? 'st_shelter' : u.ring ? 'st_ring' : (u.dug ?? 0) >= 100 ? (UNITS[u.type].dismounted ? 'st_dug' : 'st_hull') : 'st_idle';
  return t(what) + (u.auto ? ` · ${t('st_auto')}` : '');
}

/** Valib üksused. `add` lisab valikule või eemaldab sealt. */
function selectUnits(ids: string[], add: boolean) {
  part = null; man = null;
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
$('left').addEventListener('change', (e) => { if (mode === 'plan') applyField(e.target as HTMLInputElement, tiers().edit, (fn) => store.change(fn), byNow()); });
$('left').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || mode !== 'plan' || sitClick(b)) return;
  if (b.dataset.bs) { const k = b.dataset.bs as BriefTier; briefSide = tierSide(k); for (const x of twoMenus() ? ['b', 'r'] as Side[] : [briefSide]) briefOwn[x] = !k.startsWith('a'); placing = null; renderLeft(); renderPlanMap(); return renderTimeline(); }
  if (b.dataset.b === 'weather') return void fetchWeather();
  if (b.dataset.emu !== undefined) return emulateOrder();
  if (b.dataset.page !== undefined) return showOrderPage();
  if (b.dataset.cp) return copyOrder(b.dataset.cp as 'mine', b.dataset.pt as PointId | 'all');
  // tingmärgi valik avaneb kohe õige poolega; telefonis läheb menüü eest ära, et valik ja kaart oleksid korraga näha
  if (b.dataset.add) { openSymbols(b.dataset.add as Aff); if (isNarrow()) togglePanel('left', false); return; }
  if (b.dataset.foe) { if (isNarrow()) togglePanel('left', false); return foeTool(b.dataset.foe as GraphicType, b.dataset.lab); }
  if (b.dataset.whendraw !== undefined) {
    const when = b.parentElement!.querySelector<HTMLInputElement>('[data-whenin]')!.value.trim();
    if (when && lineTime(when, store.plan.startMin, store.plan.date) === null) return toast(t('upWhenBad'));
    // D2.6 all joonistatud joon on ülevalt määratud, D3.4 all oma
    const up = !!b.closest('.uptools');
    setTool('g:phase'); drawUp = up; drawWhen = when;
    if (isNarrow()) togglePanel('left', false);
    return renderLeft();
  }
  if (b.dataset.uptasks !== undefined) { const open = fly === 'tasks' && drawUp; setTool('select'); if (!open) { fly = 'tasks'; drawUp = true; } renderLeft(); return renderFlyout(); }
  if (b.dataset.upsym) return placeHigher(b.dataset.upsym as 'own' | 'foe');
  if (b.dataset.estsym !== undefined) {
    // kohe on valitud jalavägi, et klõps kaardil märgi paneks; muu märgi saab galeriist
    gal.tab = 'main'; gal.key = 'inf';
    openSymbols(foeAff(planSide())); drawEstSym = true;
    if (!settings.estMap) { settings.estMap = true; saveSettings(settings); renderPlanMap(); }
    if (isNarrow()) togglePanel('left', false);
    return renderLeft();
  }
  if (b.dataset.sheet) { sheet = sheet === b.dataset.sheet ? null : b.dataset.sheet as SheetKind; return renderLeft(); }
  if (b.dataset.upg) {
    const foe = b.dataset.upf === '1';
    setTool(`g:${b.dataset.upg as GraphicType}`); drawUp = b.dataset.upb === '1'; drawEst = drawFoe = foe; drawLabel = b.dataset.lab ?? '';
    if (isObstacle(b.dataset.upg) && !settings.showHard) { settings.showHard = true; saveSettings(settings); renderTerrainOverlay(); renderPlanMap(); }
    if (foe && !settings.estMap) { settings.estMap = true; saveSettings(settings); renderPlanMap(); }
    if (isNarrow()) togglePanel('left', false);
    return renderLeft();
  }
  if (b.dataset.upgo) { const f = store.find(b.dataset.upgo); if (!f) return; selected = f.id; map.easeTo({ center: f.kind === 'symbol' ? f.pos : middle(f.coords) }); renderPlanMap(); return renderRight(); }
  if (b.dataset.updel) { const id = b.dataset.updel; return store.change((p) => (p.features = p.features.filter((f) => f.id !== id || !canEdit(p, f.layer)))); }
  if (b.dataset.draw) { setTool(`g:${b.dataset.draw as GraphicType}`); drawLabel = b.dataset.lab ?? ''; return renderLeft(); }
  if (b.dataset.b === 'ftAdd' || b.dataset.b === 'ftPlace') {
    const want = b.dataset.b === 'ftAdd' ? 'new' : b.dataset.id!;
    placing = placing === want ? null : want; tool = 'select';
    if (placing && isNarrow()) togglePanel('left', false);
    return renderLeft();
  }
  if (b.dataset.b) applyButton(b.dataset.b, b.dataset.id ?? '', tiers().edit, (fn) => store.change(fn));
});

// --- A. Mängija valik: poole, ametikoha ja üksuse valik vasaku menüü alguses (rolepick.ts) ---
let roleBusy = false;
async function changeRole(what: 'side' | 'post' | 'unit', value: string) {
  const cur = currentRole(), next = pickRole(orgNodes(), cur, what, value);
  if (session || roleBusy || !next || JSON.stringify(next) === JSON.stringify(cur)) return renderLeft();
  roleBusy = true;
  try {
    // poole vahetusel laaditakse ühine plaan uuesti: salvestamata töö kohta küsitakse enne, algseisu ise üle ei kirjutata
    // sama kehtib ametikoha vahetusel: igal ülemal on oma käsk
    if (store.plan.op && !fitsRole(store.plan.op, next) && !(await settle('role'))) return renderLeft();
    const op = store.plan.op;
    // kui server teist poolt ei luba (mängija on selles mängus juba ühe poole eest), jääb roll ja plaan alles
    if (op && next.kind === 'side' && op.as !== next.side) try { await api('/api/ops/get', { id: op.id, role: next }); } catch (e) { toast(errText(e)); return renderLeft(); }
    setRole(next);
  } finally { roleBusy = false; }
}
/** Käivas mängus vahetab rolli ainult admini konto, kes on ise mängija (mitte vaatleja). */
function canSwitchLive() { return !!currentUser()?.admin && session instanceof NetSession && !session.observer; }
/**
 * Silt „Oled: …“ ülaribal: siit saab rollist välja. Planeerimisel on vahetus vaba. Käimasolevas mängus saab seda teha ainult admini konto,
 * sest mängu juhina näeb mõlemat poolt; mängijal jääb pool lukku.
 */
function openRoles() {
  const live = !!session, admin = !!currentUser()?.admin, can = !live || canSwitchLive(), cur = session?.role ?? currentRole();
  const now = session?.observer ? 'watch' : cur?.kind === 'side' ? cur.side : cur ? 'admin' : '';
  const b = (v: string, label: Key) => `<button data-to="${v}" class="p-${v}${v === now ? ' on' : ''}" ${can && v !== now ? '' : 'disabled'}>${esc(t(label))}</button>`;
  const dlg = dialog(`<h2>${esc(t('youAre'))}: ${esc(session?.observer ? t('roleWatch') : roleName(cur))}</h2><p>${esc(t(session?.observer ? 'rolesWatch' : !can ? 'rolesLocked' : live ? 'rolesLive' : admin ? 'rolesPlan' : 'rolesPlanP'))}</p>
    <div class="row rolepick">${b('b', 'playOwn')}${b('r', 'playFoe')}${admin ? b('admin', 'playAdmin') : ''}${currentUser()?.guest ? '' : `<button data-watchgo class="p-watch${session?.observer ? ' on' : ''}" ${live ? 'disabled' : ''}>${esc(t('roleWatch'))}</button>`}</div>
    <div class="row">${live ? '' : `<button data-post>${esc(t('rolesPost'))}</button>`}<button data-x>${esc(t('close'))}</button></div>`);
  dlg.querySelectorAll<HTMLElement>('[data-to]').forEach((x) => (x.onclick = () => { dlg.close(); void (live ? switchLive(x.dataset.to!) : changeRole('side', x.dataset.to!)); }));
  dlg.querySelector<HTMLElement>('[data-post]')?.addEventListener('click', async () => { dlg.close(); if (!store.plan.op || await settle('role')) showLobby(); });
}
/** Admini rolli vahetus käimasolevas mängus: liitub sama koodiga uues rollis ja alles siis lahkub vanast, et mäng ei jääks pausile. */
async function switchLive(value: string) {
  const old = session, own = currentRole();
  if (!(old instanceof NetSession) || roleBusy) return;
  // oma ametikoht jääb alles, kui sama pool oli valitud juba enne mängu
  const next = own?.kind === 'side' && own.side === value ? own : pickRole(orgNodes(), old.role, 'side', value);
  if (!next) return;
  roleBusy = true;
  if (inTom()) sendDraft();
  try {
    const fresh = await NetSession.join(old.code, next);
    old.close(); fixing = false; session = fresh;
    enterGame();
    toast(`${t('youAre')}: ${roleName(next)}`);
  } catch (e) { toast(netError(e)); } finally { roleBusy = false; }
}
$('left').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-rp]'); if (b) void changeRole('side', b.dataset.v!); });
$('left').addEventListener('change', (e) => { const x = e.target as HTMLSelectElement; if (x.matches('select[data-rp]')) void changeRole(x.dataset.rp as 'post', x.value); });

// --- Käsu kopeerimine ühe klikiga: oma plaani, lõikelauale või lõikelaualt avatud plaani ---
function copyOrder(act: 'mine' | 'copy' | 'paste', id: PointId | 'all') {
  const p = store.plan, tr = tiers(), solo = soloPlan(), own = planSide(), adm: BriefTier = own === 'b' ? 'ab' : 'ar', units = sideUnits(p, own);
  const lined = id === 'time' || id === 'all';
  const take = (k: BriefTier): OrderClip => ({ brief: (k === adm ? higherOf(p, own, tr, solo).brief : p.briefs[k]) ?? emptyBrief(), lines: lined ? phaseLines(p, k, solo) : [], units: Object.fromEntries(units.map((u) => [u.id, u.name])) });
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
/** „Emuleeri“: ülema käsk (B) ja lahenduskäik (C) minu käsu (D) väljadele. Üks muudatus: tagasi võtta saab ühe klõpsuga. */
function emulateOrder() {
  const p = store.plan, tr = tiers(), solo = soloPlan(), own = planSide(), units = sideUnits(p, own), ids = new Set(units.map((u) => u.id));
  if (!tr.canEdit || !(solo || tr.edit === own)) return;
  const r = emulate(higherOf(p, own, tr, solo).brief, p.briefs[own], { uid, unit: (x) => (ids.has(x) ? x : null), name: (x) => units.find((u) => u.id === x)?.name ?? nodeName(x) ?? '–', mark: t('emuB'), label: (k) => { const n = t(`bt_${k}`); return n === t(`bt_${SOLVE_TO[k as 'sFire']}`) ? t('emuC') : `${t('emuC')}, ${n}`; } });
  // D näitab kohe seda käsku, kuhu kopeeriti
  if (solo) for (const x of twoMenus() ? ['b', 'r'] as Side[] : [own]) briefOwn[x] = true;
  if (r.added) store.change((x) => { x.briefs[own] = r.brief; }); else renderLeft();
  toast(t(r.cut ? 'cpCut' : r.added ? 'emuDone' : 'cpSame'));
}
/** Minu käsk ühel lehel: ainult lugemiseks, kopeerimiseks ja printimiseks. */
function showOrderPage() {
  const p = store.plan, tr = tiers(), side = planSide(), own = p.briefs[tr.edit], up = higherOf(p, side, tr, soloPlan()).brief?.text.pUp;
  if (!own) return;
  // D2 näitab ülema tahet osast B2: see on ka lehel, kui seda ei ole kopeeritud
  const b = up && !own.text.pUp ? { ...own, text: { ...own.text, pUp: `${t('emuB')}: ${up}` } } : own;
  const names = new Map(sideUnits(p, side).map((u) => [u.id, u.name])), l = pageBlocks(b, (x) => names.get(x) ?? nodeName(x) ?? '–', p.startMin), title = pageTitle(orgNodes(), session?.role ?? currentRole(), side, new Date()), html = pageHtml(l);
  const dlg = dialog(`<h2>${esc(title)}</h2><div class="page" tabindex="0">${html}</div><div class="row"><button data-opcopy>${esc(t('cpCopy'))}</button><button data-opprint>${esc(t('opPrint'))}</button><button data-x autofocus class="on">${esc(t('close'))}</button></div>`);
  dlg.classList.add('orderpage');
  dlg.querySelector<HTMLElement>('[data-opcopy]')!.onclick = async () => toast(t(await copyText(pageText(title, l)) ? 'opCopied' : 'cpFail'));
  dlg.querySelector<HTMLElement>('[data-opprint]')!.onclick = () => printPage(title, html);
}

/** Mängu juhi kaks menüüd kerivad koos: samad read on kõrvuti ka siis, kui ühe poole tekst on pikem. */
let rolled: HTMLElement | null = null, rolledTo = 0;
$('left').addEventListener('scroll', (e) => {
  const el = e.target as HTMLElement;
  if (!el.matches?.('.lcol .lbody')) return;
  if (el === rolled && Math.abs(el.scrollTop - rolledTo) < 2) return; // selle tõi siia teise menüü kerimine
  const other = [...document.querySelectorAll<HTMLElement>('#left .lcol .lbody')].find((x) => x !== el);
  if (!other) return;
  const tops = (x: HTMLElement) => { const y = x.getBoundingClientRect().top - x.scrollTop; return [0, ...[...x.querySelectorAll<HTMLElement>('[data-s] > header')].map((h) => h.getBoundingClientRect().top - y), x.scrollHeight]; };
  rolled = other; rolledTo = pairScroll(tops(el), tops(other), el.scrollTop, other.scrollHeight - other.clientHeight);
  other.scrollTop = rolledTo; rolledTo = other.scrollTop;
}, true);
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
  if (!b || adminClick(b) || sitClick(b)) return;
  if (b.dataset.sp) return session.control({ speed: +b.dataset.sp });
  if (b.dataset.jx) return session.control(b.dataset.jx === 'stop' ? { paused: true } : { jumpStop: !!state?.jumpThrough });
  if (b.dataset.jp) return session.control({ jump: +b.dataset.jp });
  if (b.dataset.board) return boardClick(b);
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
/** Enamkasutatavate järjekord ei muutu, kuni galerii on lahti: muidu hüppaks märk järgmise klõpsu eest ära. */
let freqNow = new Map<string, string[]>();
function freqHtml(tab: FreqTab, known: (id: string) => boolean, button: (id: string) => string): string {
  if (gal.q.trim()) return '';
  const k = `${tab}${gal.aff}`, ids = freqNow.get(k) ?? frequent(settings.used, tab, gal.aff, known);
  freqNow.set(k, ids);
  return `<div class="freq"><h3>${esc(t('galFreq'))}</h3><div class="gal">${ids.map(button).join('')}</div></div><hr>`;
}
function renderFlyout() {
  const el = $('flyout');
  el.hidden = !(mode === 'plan' && (tool === 'symbol' || fly));
  if (el.hidden) return void freqNow.clear();
  if (fly) return renderDrawGallery(el);
  const tabs = `<div class="tabs">${(['main', 'nato'] as const).map((k) => `<button data-gt="${k}" class="${gal.tab === k ? 'on' : ''}">${esc(t(k === 'main' ? 'galMain' : 'galNato'))}</button>`).join('')}</div>`;
  if (gal.tab === 'nato') return renderNatoGallery(el, tabs);
  const q = gal.q.trim().toLowerCase();
  const button = (c: CatalogEntry) => `<button data-k="${c.key}" class="${c.key === gal.key ? 'on' : ''}" title="${esc(nameOf(c))}">${symbolSvg(sidcFor(c.key, gal.aff, c.echelon ?? gal.echelon), 22)}<span>${esc(nameOf(c))}</span></button>`;
  const groups = (Object.keys(BRANCHES) as (keyof typeof BRANCHES)[]).map((b) => {
    const items = CATALOG.filter((c) => c.branch === b && (!q || nameOf(c).toLowerCase().includes(q)));
    if (!items.length) return '';
    return `<h3>${esc(nameOf(BRANCHES[b]))}</h3><div class="gal">${items.map(button).join('')}</div>`;
  }).join('');
  el.innerHTML = `
    ${tabs}
    <div class="svc">${(['F', 'H'] as Aff[]).map((a) => `<button data-gaff="${a}" class="${a === gal.aff ? 'on' : ''} aff-${a}">${esc(t(a === 'F' ? 'galOwn' : 'galEnemy'))}</button>`).join('')}</div>
    <input id="galQ" placeholder="${esc(t('search'))}" value="${esc(gal.q)}">
    ${freqHtml('main', (id) => CATALOG.some((c) => c.key === id), (id) => button(entry(id)))}
    <label>${esc(t('affiliation'))}</label>
    <select id="galAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === gal.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select>
    <label>${esc(t('echelon'))}</label>
    <select id="galEch">${ECHELONS.map((e) => `<option value="${e.code}" ${e.code === gal.echelon ? 'selected' : ''}>${esc(echelonName(e, gal.aff))}</option>`).join('')}</select>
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
  const natoItem = (id: string) => app6!.APP6_SETS.find((s) => s.code === id.slice(0, 2))?.items.find((i) => i[0] === id.slice(2));
  // enamkasutataval on nimest ainult lõpp („Infantry“, mitte „Movement and Manoeuvre – Infantry“)
  const button = (setCode: string, i: [string, string], short = false) => {
    const code = codeOf(setCode, i[0]);
    return `<button data-a6="${code}" class="${gal.app6.slice(0, 8) === code.slice(0, 8) ? 'on' : ''}" title="${esc(setName(setCode))}: ${esc(i[1])}">${symbolSvg(app6Sidc(code, gal.aff, gal.echelon), 22)}<span>${esc(short ? i[1].replace(/^[^–]+ – /, '') : i[1])}</span></button>`;
  };
  el.innerHTML = `
    ${tabs}
    <div class="svc">${(['F', 'H'] as Aff[]).map((a) => `<button data-gaff="${a}" class="${a === gal.aff ? 'on' : ''} aff-${a}">${esc(t(a === 'F' ? 'galOwn' : 'galEnemy'))}</button>`).join('')}</div>
    <input id="galQ" placeholder="${esc(t('search'))}" value="${esc(gal.q)}">
    ${freqHtml('nato', (id) => !!natoItem(id), (id) => button(id.slice(0, 2), natoItem(id)!, true))}
    <div class="svc">${app6.SERVICES.map((x) => `<button data-svc="${x.key}" class="${x.key === svc.key ? 'on' : ''}">${esc(nameOf(x))}</button>`).join('')}</div>
    <label>${esc(t('symbolSet'))}</label>
    <select id="galSet">${sets.map((s) => `<option value="${s.code}" ${s.code === set.code ? 'selected' : ''}>${esc(setName(s.code))} (${s.items.length})</option>`).join('')}</select>
    <div class="row"><div><label>${esc(t('affiliation'))}</label><select id="galAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === gal.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select></div>
    <div><label>${esc(t('echelon'))}</label><select id="galEch">${ECHELONS.map((e) => `<option value="${e.code}" ${e.code === gal.echelon ? 'selected' : ''}>${esc(echelonName(e, gal.aff))}</option>`).join('')}</select></div></div>
    ${mods(set.mod1, gal.mod1, 'galM1', 'mod1')}${mods(set.mod2, gal.mod2, 'galM2', 'mod2')}
    <p class="small">${esc(t('natoNote'))}</p>
    ${found.length > NATO_LIMIT ? `<p class="small">${esc(t('shownOf').replace('{n}', String(NATO_LIMIT)).replace('{m}', String(found.length)))}</p>` : ''}
    ${found.length ? '' : `<p class="small">${esc(t('nothingFound'))}</p>`}
    <div class="gal">${found.slice(0, NATO_LIMIT).map(({ s, i }) => button(s.code, i)).join('')}</div>`;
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
    // ülemisest reast valimine ei vaheta komplekti, mida all vaadatakse
    if (code.slice(0, 2) !== gal.set && !b.closest('.freq')) { gal.set = code.slice(0, 2); gal.mod1 = gal.mod2 = '00'; }
    gal.app6 = code;
    renderFlyout();
  }));
}

// ---------------------------------------------------------------- parem serv: üleval vähemtähtis (struktuur, kihid, fail), all seadistused
/**
 * Parem serv, ülemine osa: valitud tingmärgi või üksuse andmed. Tööriistad on vasakus menüüs (toolsSection) ja kiirmenüüs.
 */
function renderSide() {
  const right = $('right');
  let top = document.getElementById('rtop');
  if (!top) {
    top = document.createElement('div'); top.id = 'rtop';
    top.addEventListener('click', playMenuClick);
  }
  if (top.parentElement !== right || right.firstElementChild !== top) right.prepend(top);
  const sel = mode === 'plan' ? !!store.find(selected) : !!(session && gameSel);
  top.hidden = !sel;
  if (!sel) return;
  const open = ui.open.includes('props') || ui.pins.includes('props'), was = document.getElementById('lprops');
  // päis joonistatakse uuesti ainult siis, kui osa avatakse või suletakse, et vormi väljad ei kaotaks fookust
  if (!was === open || !top.firstElementChild || top.dataset.lang !== lang()) {
    top.dataset.lang = lang();
    top.innerHTML = sectionsHtml([{ id: 'props', title: t('sec_props'), body: '<div id="lprops"></div>' }], ui, { pin: t('pin') }, esc);
  }
  if (open) (mode === 'play' ? renderUnitInfo : renderProps)($('lprops'));
}

/** Parema serva osad ülevalt alla: mängijad, mängud, struktuurid, relvad, kuvamine ja kõige all seadistused. */
function rightSections(): Section[] {
  const box = (id: string, title: Key, kids?: Section[]): Section => ({ id, title: t(title), body: kids ? '' : `<div id="rb_${id}"></div>`, kids });
  const adm = currentRole()?.kind === 'admin', free = !session;
  // külalisel ei ole plaane, salvestusi ega struktuuri muutmist
  if (currentUser()?.guest) return [box('players', 'sec_players'), box('arms', 'armsT'), box('shown', 'sec_shown', [box('layers', 'layers')]), box('config', 'config')];
  return [
    box('players', 'sec_players'), box('games', 'sec_games'), box('replay', 'sec_replay'), box('templates', 'sec_templates'), box('org', 'sec_org'), box('kits', 'sec_kits', [box('arms', 'armsT'), box('kitlist', 'sec_kitlist'), box('odds', 'oddsT')]),
    box('shown', 'sec_shown', [box('layers', 'layers')]),
    box('setup', 'sec_setup', [...(free ? [box('area', 'sec_area'), box('rules', 'sec_rules'), ...(adm && tiers().canWeather ? [box('tomset', 'sec_tomset')] : [])] : []), box('config', 'config'), box('file', 'file')]),
  ];
}
const RIGHT: Record<string, (body: HTMLElement) => void> = {
  players: (b) => renderPlayers(b), games: (b) => renderGames(b), replay: (b) => renderReplays(b), templates: (b) => renderTemplates(b), org: (b) => renderOrg(b), arms: (b) => renderArms(b), odds: (b) => renderOdds(b), kitlist: (b) => renderKits(b),
  layers: (b) => renderLayers(b), area: (b) => renderArea(b), rules: (b) => renderRules(b), tomset: (b) => renderTomSet(b), config: (b) => renderConfig(b), file: (b) => renderFile(b),
};
function renderRight() {
  const el = $('right'), keep = document.getElementById('rtop'), list = rightSections();
  const scroll = document.getElementById('rlist')?.scrollTop ?? 0;
  // haldus avaneb omaette vahekaardis ja teine vajutus toob sama vahekaardi ette
  const hal = currentUser()?.admin ? `<a id="rHal" class="halbtn" href="/haldus.html" target="tkm-haldus">${esc(t('halOpen'))}</a>` : '';
  el.innerHTML = `<div id="rlist">${hal}${sectionsHtml(list, ui, { pin: t('pin') }, esc)}</div>`;
  if (keep) el.prepend(keep);
  document.body.classList.toggle('pins-right', anyPin(list, ui.pins));
  for (const k in RIGHT) { const b = document.getElementById('rb_' + k); if (b) RIGHT[k](b); }
  $('rlist').scrollTop = scroll;
  drawShowMenus();
}

/** Üksuste struktuur vaatamiseks. Muutmine käib rolli valiku ekraanil, kus on ka õiguste kontroll. */
function renderOrg(body: HTMLElement) {
  const nodes = orgNodes(), role = currentRole(), side = role?.kind === 'side' ? role.side : null;
  const tree = (parent: string | null, s: Side): string => {
    const kids = nodes.filter((n) => n.side === s && n.parent === parent && n.kind !== 'pos').sort((a, b) => a.sort - b.sort);
    // varustus (masinad, relvad, kaugused ja mõju) on kõigile näha oma poole üksuste juures
    const kit = (n: OrgNode) => {
      const men = nodes.filter((x) => x.parent === n.id && x.kind === 'pos' && x.kit).sort((a, b) => a.sort - b.sort).map((x) => `<p class="small">${esc(x.name)}: ${esc([...x.kit!.wpn, ...x.kit!.veh].map(shortName).join(', '))}</p>`).join('');
      return n.kit || men ? `<details class="kitbox"><summary>${esc(t('kitTitle'))}</summary>${n.kit ? kitTableHtml(n.kit, esc) : ''}${men}</details>` : '';
    };
    return kids.length ? `<ul>${kids.map((n) => { const sub = tree(n.id, s); return `<li>${sub ? `<details ${n.kind === 'sqd' || n.kind === 'half' || n.kind === 'plt' ? '' : 'open'}><summary>${esc(n.name)}</summary>${kit(n)}${sub}</details>` : esc(n.name) + kit(n)}</li>`; }).join('')}</ul>` : '';
  };
  // admin muudab struktuuri, relvastust ja taktikat halduse lehel (haldus.ts), nupp on menüü ülaservas
  body.innerHTML = `${currentUser()?.admin ? '' : `<button id="oEdit" class="wide" ${mode === 'play' || session ? 'disabled' : ''}>${esc(t('switchRole'))}</button>`}
    ${tacticPick ? `<p class="small">${esc(t('tacClick').replace('{t}', tacticPick.tactic.name))}</p>` : ''}
    ${(['b', 'r'] as Side[]).filter((s) => !side || s === side).map((s) => `<h4 class="s-${s}">${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</h4><div class="orgt">${tree(null, s)}</div>`).join('')}`;
  const sw = document.getElementById('oEdit');
  if (sw) sw.onclick = () => showLobby();
}
/** Tüüpüksused ja varem salvestatud struktuurid (forces.ts). */
function renderTemplates(body: HTMLElement) {
  if (session) { body.innerHTML = `<p class="small">${esc(t('lockedInGame'))}</p>`; return; }
  body.innerHTML = forcesHtml(esc, { sides: forceSides(), plan: mode === 'plan', placing: tool === 'force' && !tacticPick, coys: isEnemyKey(forcePick.key) ? enemySheet(forcePick.key).structure.coys : 3 });
  bindForces(body);
}
/** R1. Relvastuse tabel üksuse liigi kaupa (armsview.ts). Muuta tohib see, kes määrab mängu reeglid; mängu ajal on see lugemiseks. */
function renderArms(body: HTMLElement) {
  const arms = session ? session.scenario.arms : store.plan.arms;
  const used = session ? state?.view.units.map((u) => u.type) ?? [] : gameUnits(store.plan).map((x) => x.type);
  body.innerHTML = armsHtml(arms, used, !session && !rulesLock()) || `<p class="small">${esc(t('armsNone'))}</p>`;
  body.querySelectorAll<HTMLDetailsElement>('[data-armt]').forEach((d) => (d.ontoggle = () => armsToggle(d.dataset.armt!, d.open)));
  // tühi lahter taastab vaikeväärtuse
  body.querySelectorAll<HTMLInputElement>('[data-arm]').forEach((x) => (x.onchange = () => store.change((pl) => {
    const type = x.dataset.arm as UnitType, own = { ...pl.arms?.[type], [x.dataset.k!]: x.value === '' ? undefined : +x.value };
    pl.arms = parseArms({ ...pl.arms, [type]: own });
  })));
}
/** R3. Jõudude suhe rünnakul (oddsview.ts). Plaanis muudab see, kes määrab mängu reeglid, pooleli mängus ainult admin. */
function renderOdds(body: HTMLElement) {
  const live = !!state?.odds && !state.view.over, cur = () => (session ? state?.odds ?? session.scenario.odds : store.plan.odds);
  body.innerHTML = oddsHtml(cur(), esc, (session ? live : !rulesLock()) ? '' : 'disabled');
  body.querySelectorAll<HTMLElement>('[data-odds]').forEach((x) => (x.onchange = () => {
    const o = oddsChange(x, cur());
    if (!o) return;
    if (session) session.control({ odds: o }); else store.change((pl) => (pl.odds = o));
  }));
}
/** R2. Poole kõik masinad ja relvad kokku koos kauguste ja mõjuga. Mängija näeb ainult oma poolt. */
function renderKits(body: HTMLElement) {
  const role = currentRole(), side = role?.kind === 'side' ? role.side : null;
  body.innerHTML = `${(['b', 'r'] as Side[]).filter((s) => !side || s === side).map((s) => {
    const kit = sumKits(orgNodes().filter((n) => n.side === s).map((n) => n.kit));
    return `<h4 class="s-${s}">${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</h4>${kit.veh.length + kit.wpn.length ? kitTableHtml(kit, esc) : `<p class="small">${esc(t('kitsNone'))}</p>`}`;
  }).join('')}`;
}

// --- Tüüpüksused (forces.ts) ---

/** Salvestatud struktuurid serverist uue mängu akna jaoks; neid hallatakse halduse lehel. */
let templates: SavedTemplate[] | null = null;
/** Ühises operatsioonis paigutab pool ainult oma üksusi. */
const forceSides = (): Side[] => { const as = store.plan.op?.as ?? 'a'; return as === 'a' ? ['r', 'b'] : [as]; };

function bindForces(body: HTMLElement) {
  const on = (id: string, fn: (v: string) => void) => { const x = document.getElementById(id) as HTMLSelectElement | null; if (x) x.onchange = () => { fn(x.value); renderRight(); }; };
  on('fcKey', (v) => { const f = FORCES.find((x) => x.key === v)!; forcePick.key = f.key; forcePick.coy = 1; if (forceSides().includes(f.side)) forcePick.side = f.side; });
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
}

/** Paneb valitud tüüpüksused klõpsatud kohta. Arvuti taktika läheb kaasa, kui mängu seadeid tohib muuta. */
// --- Taktikalehed (tacticedit.ts): kolonn ja lahingurivi ---
/** Leht, mille kolonn pannakse järgmise klõpsuga kaardile. */
let tacticPick: { tactic: Tactic; side: Side } | null = null;
/** Leht valitakse halduse vahekaardil. */
function pickColumn(tactic: Tactic, side: Side) {
  if (!canEdit(store.plan, store.plan.activeLayer)) return toast(t('forceLocked'));
  if (!store.plan.area) return toast(t('needArea'));
  tacticPick = { tactic, side }; tool = 'force'; fly = null; placing = null; draft = [];
  if (isNarrow()) togglePanel('right', false);
  toast(t('tacClick').replace('{t}', tactic.name));
  renderLeft(); renderFlyout(); renderDraft(); renderRight();
}

// --- Halduse leht teises vahekaardis (haldus.ts) ---
const tabId = Math.random().toString(36).slice(2);
let tabUsed = Date.now();
addEventListener('focus', () => { tabUsed = Date.now(); });
/** Pooled, mille taktikat haldusest tohib avatud plaani panna: ainult admin, plaanimise ajal. */
const halSides = (): Side[] => (currentUser()?.admin && mode === 'plan' && !session && !rulesLock() ? forceSides() : []);
const halLink = openLink(async (m) => {
  if (!currentUser()?.admin) return;
  if (m.act === 'who') halLink.send({ act: 'here', id: tabId, plan: store.plan.name, sides: halSides(), at: tabUsed });
  else if (m.act === 'saved') {
    await loadEnemies();
    if (templates) try { templates = (await api<{ templates: SavedTemplate[] }>('/api/org/templates')).templates; } catch { /* nimekiri jääb vanaks */ }
    if (!session) try { setOrg((await api<{ nodes: OrgNode[] }>('/api/org')).nodes); } catch { /* struktuur jääb vanaks */ }
    renderLeft(); renderRight();
  } else if (m.act === 'use' && m.to === tabId) {
    const ok = halSides().includes(m.side) && isSheetKey(m.key);
    if (ok) { const sheet = parseEnemy(m.key, m.sheet); store.change((p) => { Object.assign(p, applyEnemy(p, m.side, m.key, sheet)); }); toast(t('halUsed')); renderLeft(); renderRight(); }
    halLink.send({ act: 'done', id: tabId, ok });
  } else if (m.act === 'place' && m.to === tabId && halSides().includes(m.side)) pickColumn(parseTactic(m.tactic), m.side);
});

/** Kolonn kaardile. Sama poole varasem kolonn asendatakse ja leht läheb mänguga koopiana kaasa. */
function placeColumn(ll: LngLat) {
  const { tactic, side } = tacticPick!, p0 = store.plan;
  if (!p0.area || !onArea(p0.area, ll)) return toast(t('tacOutside'));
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
  // vastane tehakse admini lehe järgi; kes mängu reegleid muuta ei tohi, sellel kehtib plaanis olev leht
  const p0 = store.plan, foe = isEnemyKey(forcePick.key) ? forcePick.key : null, had = foe && p0.enemy?.[forcePick.side]?.key === foe ? sheetOf(p0, forcePick.side) : undefined;
  const sheet = foe ? (tiers().canWeather ? undefined : had) ?? enemySheet(foe) : undefined;
  const list = forceFeatures(p0, { ...forcePick, sheet }, ll, p0.activeLayer), f = FORCES.find((x) => x.key === forcePick.key)!;
  // varitsuse skeemi märk saab üksuse nime ja suuruse
  for (const x of list) if (x.kind === 'graphic' && x.gtype === 't_ambush' && !x.label) x.label = tagNear(orgNodes(), list.filter((k): k is SymbolFeature => k.kind === 'symbol'), x.coords[0], null);
  store.change((p) => { p.features.push(...list); if (!tiers().canWeather) return; const own = forcePick.key === 'own' ? ownTactics() : undefined; if (foe) Object.assign(p, applyEnemy(p, forcePick.side, foe, sheet!)); else if (own) Object.assign(p, applyEnemy(p, forcePick.side, 'own', own)); else p.doctrine = { ...p.doctrine, [forcePick.side]: f.doctrine }; });
  tool = 'select';
  toast(t('forcePlaced').replace('{n}', String(list.filter((x) => x.kind === 'symbol').length)));
  renderLeft(); renderRight();
}

/** Salvestatud mängud (ühised operatsioonid) ja plaanid serveris. */
function renderGames(body: HTMLElement) {
  const plan = mode === 'plan' && !session, op = session ? undefined : store.plan.op;
  const b = (id: string, label: Key, ok = plan) => `<button id="${id}" ${ok ? '' : 'disabled'}>${esc(t(label))}</button>`;
  body.innerHTML = `<p class="small">${esc(t('opsHelp'))}</p><p class="small"><b>${esc(t('svLevels'))}</b>${info('saving', t('svLevels'))}</p>
    ${op ? `<p><b>${esc(op.name)}</b> (${esc(t(`own_${op.as}`))})</p>` : ''}
    ${plan ? `<div id="saveInfo" class="saveinfo ${savedKind()}">${savedHtml()}</div>` : ''}
    <div class="col">${b('fOps', 'opsT')}${op ? b('fOpSave', 'opUpdate', plan && canSaveOp(store.plan)) + b('fOpLeave', 'opLeave') : ''}</div>
    <h4>${esc(t('planGroup'))}</h4><div class="col">${b('fNew', 'newPlan')}<label class="chk" title="${esc(t(op ? 'err_opPlanPublic' : 'shHelp'))}"><input type="checkbox" id="fShared" ${planShared && !op ? 'checked' : ''} ${plan && !op ? '' : 'disabled'}>${esc(t('shPublicL'))}</label>${b('fSrvSave', 'srvSave')}${b('fSrvList', 'srvList')}${b('fStates', 'drStates')}</div>`;
  bindFiles();
}
/** Mängitud mängud ja uus mäng salvestatud olukorrast. */
function renderReplays(body: HTMLElement) {
  const again = session instanceof ReplaySession ? session : null, admin = currentRole()?.kind === 'admin';
  if (again && playMode === 'aa' && !admin) playMode = 'ah';
  body.innerHTML = `${again ? `<h4>${esc(t('againT'))}</h4><p class="small">${esc(t('againH'))}</p>
    <div class="chips pm" role="group">${PLAY_MODES.filter((k) => k !== 'hha' && (admin || k !== 'aa')).map((k) => `<button data-am="${k}" class="${(playMode === 'hha' ? 'hh' : playMode) === k ? 'on' : ''}">${esc(t(`pm_${k}`))}</button>`).join('')}</div>
    ${admin && playMode === 'ah' ? `<label for="amSide">${esc(t('mySide'))}</label><select id="amSide"><option value="b">${esc(t('sideB'))}</option><option value="r" ${againSide === 'r' ? 'selected' : ''}>${esc(t('sideR'))}</option></select>` : ''}
    <button id="amGo" class="on wide">${esc(t('againGo').replace('{t}', clockAt(state?.view.t ?? 0)))}</button>` : ''}<div class="col"><button id="fRes">${esc(t('replayBtn'))}</button><button id="fSnaps" ${session ? 'disabled' : ''}>${esc(t('snaps'))}</button></div>`;
  bindFiles();
  if (!again) return;
  body.querySelectorAll<HTMLElement>('[data-am]').forEach((b) => (b.onclick = () => { playMode = b.dataset.am as typeof playMode; renderRight(); }));
  document.getElementById('amSide')?.addEventListener('change', (e) => { againSide = (e.target as HTMLSelectElement).value as Side; });
  $('amGo').onclick = () => void playAgain(again.game, state?.view.t ?? 0);
}
/** Kumba poolt admin uuesti mängides juhib. */
let againSide: Side = 'b';
/** Uus mäng järelarutelu praegusest hetkest: algab pausil samade kohtade, kaotuste ja laskemoonaga. */
async function playAgain(game: string, at: number, name?: string) {
  const role = currentRole();
  if (!role) return showLobby();
  const me = role.kind === 'side' ? role.side : againSide;
  let next: NetSession;
  try { next = await NetSession.hostReplay(game, at, role, playMode === 'aa' ? 'both' : playMode === 'ah' ? otherSide(me) : undefined, keepH, name); } catch (e) { return toast(netError(e)); }
  quitGame();
  session = next;
  enterGame();
  toast(t('againDone').replace('{t}', clockAt(at)));
}
// --- Uuesti pärast mängu lõppu: mängitud mäng ja selle salvestis jäävad alles ---

/** Mäng, mis alustati praegu redaktoris olevast plaanist. Kohe, kui plaani muudetakse, see enam ei kehti. */
const PLAN_OF = 'tkm-planof';
const gameCode = () => (session instanceof ReplaySession ? session.game : session instanceof NetSession ? session.code : '');
/** Sama algseis ja plaan algusest peale uueks mänguks. Peidetud plaani reeglit kontrollib server. */
async function startOver() {
  const old = session, role = currentRole();
  if (!old || !role || rewinding) return;
  if (old instanceof LocalSession) {
    const next = new LocalSession(structuredClone(old.scenario), old.side, old.role, orgNodes());
    quitGame(); session = next; return enterGame();
  }
  const code = gameCode(), was = old instanceof ReplaySession ? old.replay.ai : peers.ai === 'both' ? (['b', 'r'] as Side[]) : peers.ai ? [peers.ai] : [];
  const ai = !was.length ? undefined : role.kind === 'side' ? otherSide(role.side) : was.length > 1 ? 'both' : was[0], same = sessionStorage.getItem(PLAN_OF) === code;
  rewinding = true;
  try {
    const next = await NetSession.hostReplay(code, 0, role, ai, keepH);
    quitGame(); session = next;
    if (same) sessionStorage.setItem(PLAN_OF, next.code);
    enterGame();
    toast(ai ? t('gameAgainDone') : t('gameAgainCode').replace('{c}', next.code));
  } catch (e) { toast(netError(e)); } finally { rewinding = false; }
}
/** Tagasi planeerima. Redaktoris olev algplaan jääb sinna; teise inimese või vana mängu algseisust tehakse uus nimeta salvestamata plaan. */
async function planAgain() {
  if (!session || rewinding) return;
  const code = gameCode();
  if (session instanceof LocalSession || sessionStorage.getItem(PLAN_OF) === code) { quitGame(); return toast(t('planAgainDone')); }
  rewinding = true;
  try {
    const s = session instanceof ReplaySession ? session : await loadReplay(code), me = currentRole();
    if (s !== session) s.close();
    const plan = planFromScenario(s.scenario, me?.kind === 'side' ? me.side : null);
    quitGame();
    if (!(await settle('open'))) return;
    setServerPlan(null); selected = null;
    store.reset({ ...plan, name: `${plan.name} ${t('planAgainName')}`.slice(0, 80) });
    toast(t(s.replay.hide?.length ? 'planAgainHid' : 'planAgainNew'));
  } catch (e) { toast(errText(e)); } finally { rewinding = false; }
}

/** Plaani failid, pilt ja printimine. */
function renderFile(body: HTMLElement) {
  const b = (id: string, label: Key, ok: boolean) => `<button id="${id}" ${ok ? '' : 'disabled'}>${esc(t(label))}</button>`, plan = mode === 'plan' && !session;
  body.innerHTML = `<div class="col">${b('fSave', 'save', plan)}${b('fOpen', 'open', plan)}${b('fPng', 'exportPng', true)}${b('fPrint', 'print', true)}</div>`;
  bindFiles();
}
function bindFiles() {
  const on = (id: string, fn: () => void) => { const x = document.getElementById(id); if (x) x.onclick = fn; };
  on('fOps', showOps);
  on('fSnaps', () => void showSnaps());
  on('fOpSave', () => void askSaveOp());
  on('fOpLeave', () => { store.change((p) => { delete p.op; for (const l of p.layers) delete l.owner; }); });
  on('fNew', async () => { if (!(await settle('open'))) return; setServerPlan(null); selected = null; store.reset(emptyPlan()); });
  document.getElementById('fShared')?.addEventListener('change', async (e) => {
    const x = e.target as HTMLInputElement;
    if (!serverPlanId) setShared(x.checked); else if (!(await sharePlan(serverPlanId, x.checked))) x.checked = !x.checked;
  });
  on('fSrvSave', () => void askSavePlan());
  on('fStates', () => void showDraftStates());
  on('fSrvList', () => void showPlans());
  on('fSave', savePlanFile);
  on('fOpen', () => $('fileInput').click());
  on('fPng', exportPng);
  on('fPrint', () => window.print());
  on('fRes', () => void showResults());
}

/** Miks seda märki muuta ei saa: teise poole päris üksus või teise plaanikihi märk. */
const lockedText = (f: Plan['features'][number]): Key => (foeReal(store.plan, f, sideNow(store.plan)) ? 'foeLocked' : 'opLocked');
function renderProps(body: HTMLElement) {
  const f = store.find(selected);
  if (!f) { body.innerHTML = `<p class="small">${esc(t('nothingSelected'))}</p>`; return; }
  const upd = (fn: (x: any) => void) => store.change((p) => { const x = p.features.find((y) => y.id === f.id); if (x) fn(x); });
  fillProps(body, f, upd);
  if (f.kind === 'symbol' && f.est) $<HTMLSelectElement>('pAff').disabled = true;
  if (f.kind === 'symbol') body.insertAdjacentHTML('afterbegin', realHtml(f, sideNow(store.plan), esc));
  // teise plaanikihi märk: oma üksuse asukohta, marsruuti ja tulereegleid tohib muuta, muud mitte
  if (canChange(store.plan, f)) return;
  const place = canPlace(store.plan, f);
  body.querySelectorAll<HTMLInputElement>('input,select,button').forEach((x) => { if (!place || !['pPos', 'pRoute', 'pClr', 'pRoe', 'pDig'].includes(x.id)) x.disabled = true; });
  body.insertAdjacentHTML('afterbegin', `<p class="warnp">${esc(t(place ? 'opMove' : lockedText(f)))}</p>`);
}

function fillProps(body: HTMLElement, f: SymbolFeature | GraphicFeature, upd: (fn: (x: any) => void) => void) {
  if (f.kind === 'symbol') {
    const game = gameTypeOf(f);
    body.innerHTML = `
      <div style="text-align:center">${symbolSvg(unitSidc(f), 40)}</div>
      <label>${esc(t('type'))}</label>
      <select id="pKey">${f.app6 ? `<option value="nato" selected>NATO: ${esc(app6Name(f.app6))}</option>` : ''}${CATALOG.map((c) => `<option value="${c.key}" ${c.key === f.key ? 'selected' : ''}>${esc(nameOf(BRANCHES[c.branch]))}: ${esc(nameOf(c))}</option>`).join('')}</select>
      <div class="row"><div><label>${esc(t('affiliation'))}</label><select id="pAff">${(['F', 'H', 'N', 'U'] as Aff[]).map((a) => `<option value="${a}" ${a === f.aff ? 'selected' : ''}>${esc(t(('aff_' + a) as Key))}</option>`).join('')}</select></div>
      <div><label>${esc(t('echelon'))}</label><select id="pEch">${ECHELONS.map((x) => `<option value="${x.code}" ${x.code === f.echelon ? 'selected' : ''}>${esc(echelonName(x, f.aff))}</option>`).join('')}</select></div></div>
      <label class="chk"><input type="checkbox" id="pHq" ${f.hq ? 'checked' : ''}> ${esc(t('hq'))}</label>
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
        ${canBag(game) ? `<label class="chk"><input type="checkbox" id="pBags" ${f.bags ? 'checked' : ''}> ${esc(t('bags'))}</label>` : ''}
        <h3>${esc(t('drones'))}</h3>
        <div class="row"><div><label>${esc(t('nFpv'))}</label><input type="number" id="pFpv" min="0" max="${MAX_DRONES}" value="${f.drones?.fpv ?? 0}"></div>
        <div><label>${esc(t('nIsr'))}</label><input type="number" id="pIsr" min="0" max="${MAX_DRONES}" value="${f.drones?.isr ?? 0}"></div></div>` : ''}
      <h3>${esc(t('strength'))}: ${f.roster.length} ${esc(t('men'))}</h3>
      <div class="roster">${f.roster.map((r, i) => `<div class="row"><select data-ri="${i}">${(Object.keys(ROLES) as RoleKey[]).map((k) => `<option value="${k}" ${k === r ? 'selected' : ''}>${esc(nameOf(ROLES[k]))} (${ROLES[k].abbr})</option>`).join('')}</select><button data-rdel="${i}" aria-label="Eemalda">✕</button></div>`).join('')}</div>
      <div class="row" style="margin-top:6px"><button id="pAddMan">+ ${esc(t('l_ind'))}</button><button id="pDefRoster">↺</button></div>`;
    $<HTMLSelectElement>('pKey').onchange = (ev) => upd((x: SymbolFeature) => { x.key = (ev.target as HTMLSelectElement).value; delete x.game; if (x.key === 'nato') return; delete x.app6; const ne = entry(x.key); x.echelon = ne.echelon ?? x.echelon; x.roster = [...(ne.roster ?? [])]; delete x.guns; });
    $<HTMLSelectElement>('pAff').onchange = (ev) => upd((x: SymbolFeature) => { x.aff = (ev.target as HTMLSelectElement).value as Aff; Object.assign(x, estimated(x.aff, sideNow(store.plan))); });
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
      document.getElementById('pBags')?.addEventListener('change', (ev) => upd((x: SymbolFeature) => { if ((ev.target as HTMLInputElement).checked) x.bags = true; else delete x.bags; }));
      for (const id of ['pFpv', 'pIsr']) $(id).onchange = () => upd((x: SymbolFeature) => {
        const d = parseDrones({ fpv: $<HTMLInputElement>('pFpv').value, isr: $<HTMLInputElement>('pIsr').value });
        if (d) x.drones = d; else delete x.drones;
      });
    }
    body.querySelectorAll<HTMLSelectElement>('[data-ri]').forEach((s) => (s.onchange = () => upd((x: SymbolFeature) => (x.roster[+s.dataset.ri!] = s.value as RoleKey))));
    body.querySelectorAll<HTMLElement>('[data-rdel]').forEach((b) => (b.onclick = () => upd((x: SymbolFeature) => { x.roster.splice(+b.dataset.rdel!, 1); x.guns?.men.splice(+b.dataset.rdel!, 1); })));
    $('pAddMan').onclick = () => upd((x: SymbolFeature) => { x.roster.push('rifle'); x.guns?.men.push({ fire: 1, norm: 1, reach: 0, anti: 0 }); });
    $('pDefRoster').onclick = () => upd((x: SymbolFeature) => { x.roster = [...(entry(x.key).roster ?? [])]; delete x.guns; });
    return;
  }
  // liiki saab vahetada nende vahel, mida joonistatakse samamoodi
  const sameShape = [...GRAPHIC_TYPES, ...WORK_GRAPHICS, ...TASKS.map((x) => x.key as GraphicType)]
    .filter((g) => isArea(g) === isArea(f.gtype) && maxPoints(g) === maxPoints(f.gtype) && (g === 'text') === (f.gtype === 'text'));
  body.innerHTML = `
    <label>${esc(t('type'))}</label>
    <select id="gType">${sameShape.map((g) => `<option value="${g}" ${g === f.gtype ? 'selected' : ''}>${esc(graphicTitle(g, f))}</option>`).join('')}</select>
    <label>${esc(t('label'))}</label><input id="gLabel" value="${esc(f.label)}">
    <label>${esc(t('color'))}</label>
    <select id="gColor">${(!isSideMark(f.gtype) ? ['b', 'r', 'k'] as const : f.color === 'k' ? ['k', 'b', 'r'] as const : ['b', 'r'] as const).map((c) => `<option value="${c}" ${c === f.color ? 'selected' : ''}>${esc(t(c === 'k' && isSideMark(f.gtype) ? 'noSideS' : ('c_' + c) as Key))}</option>`).join('')}</select>
    ${isSideMark(f.gtype) && f.color === 'k' ? `<p class="warnp">${esc(t('noSide'))}</p>` : ''}
    ${isWork(f.gtype) ? `<p class="small">${esc(t('worksColor'))}</p>` : ''}
    <h3>${esc(t('vertices'))} (MGRS)</h3>
    ${f.coords.map((p, i) => `<input data-vi="${i}" value="${esc(toMgrs(p))}" style="margin-bottom:3px">`).join('')}`;
  $<HTMLSelectElement>('gType').onchange = (ev) => upd((x: GraphicFeature) => { x.gtype = (ev.target as HTMLSelectElement).value as GraphicType; if (x.color === 'k' && isSideMark(x.gtype)) x.color = planSide(); });
  $<HTMLInputElement>('gLabel').onchange = (ev) => upd((x: GraphicFeature) => (x.label = (ev.target as HTMLInputElement).value.slice(0, 60)));
  $<HTMLSelectElement>('gColor').onchange = (ev) => upd((x: GraphicFeature) => recolour(store.plan, x, (ev.target as HTMLSelectElement).value as 'b'));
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
    <label><input type="checkbox" id="c3d" ${s.relief ? 'checked' : ''}> ${esc(t('relief'))}${info('relief')}</label>
    ${s.relief ? `<label>${esc(t('exag'))}: <b id="cExV">${s.exag}×</b>${info('exag')}</label><input type="range" id="cEx" min="1" max="6" step="0.5" value="${s.exag}" style="width:100%" aria-label="${esc(t('exag'))}">` : ''}
    ${s.relief ? `<label><input type="checkbox" id="cBld" ${s.buildings3d ? 'checked' : ''}> ${esc(t('buildings3d'))}${info('buildings3d')}</label>` : ''}
    <h3>${esc(t('symbolSize'))}: <b id="cSizeV">${s.symbolSize}</b> px${info('symbolSize')}</h3>
    <input type="range" id="cSize" min="${SIZE_MIN}" max="${SIZE_MAX}" step="1" value="${s.symbolSize}" style="width:100%" aria-label="${esc(t('symbolSize'))}">
    <label>${esc(t('relSize'))}</label>
    ${REL_KEYS.map((k) => `<div class="row rel"><span>${esc(t(`rel_${k}`))}</span><input type="range" data-rel="${k}" min="0.4" max="2.5" step="0.05" value="${s.rel[k]}" aria-label="${esc(t(`rel_${k}`))}"><b data-relv="${k}">${Math.round(s.rel[k] * 100)}%</b></div>`).join('')}
    <button id="cSizeReset">${esc(t('resetSizes'))}</button>
    <h3>${esc(t('levels'))}</h3>
    <p class="small">${esc(t('levelsHelp'))}</p>
    <p class="small">${esc(t('zoomNow'))}: <b id="zoomNow">${xText(zoomToX(map.getZoom()))}</b></p>
    <table class="levels"><tbody>${s.levels.map((l, i) => `<tr>
      <td><input type="checkbox" data-le="${i}" ${l.enabled ? 'checked' : ''} aria-label="Sees"></td>
      <td>${esc(t(l.label))}</td>
      <td><input type="number" data-ls="${i}" value="${l.size}" min="1" max="20" title="${esc(t('men'))}" aria-label="${esc(t('men'))}"></td>
      <td>${fromSelect(`data-lz="${i}"`, l.minZoom, esc(t('fromZoom')))}</td>
    </tr>`).join('')}</tbody></table>
    <p class="small">☐ · ${esc(t('label'))} · ${esc(t('men'))} · ${esc(t('fromZoom'))}${info('levels')}</p>`;
  const changed = () => { saveSettings(s); applyBasemap(map, s); renderPlanMap(); renderGame(); renderTerrainOverlay(); layerPicker.render(); zoomLevel.render(); };
  $<HTMLInputElement>('c3d').onchange = () => $('mb3d').click();
  const ex = document.getElementById('cEx') as HTMLInputElement | null;
  if (ex) ex.oninput = () => { s.exag = +ex.value; $('cExV').textContent = `${s.exag}×`; saveSettings(s); applyRelief(map, s, false); };
  const bld = document.getElementById('cBld') as HTMLInputElement | null;
  if (bld) bld.onchange = () => { s.buildings3d = bld.checked; saveSettings(s); applyRelief(map, s, false); };
  $<HTMLInputElement>('cSize').oninput = (e) => { s.symbolSize = +(e.target as HTMLInputElement).value; $('cSizeV').textContent = String(s.symbolSize); changed(); };
  body.querySelectorAll<HTMLInputElement>('[data-rel]').forEach((c) => (c.oninput = () => {
    const k = c.dataset.rel as RelKey;
    s.rel[k] = +c.value;
    body.querySelector(`[data-relv="${k}"]`)!.textContent = `${Math.round(s.rel[k] * 100)}%`;
    changed();
  }));
  $('cSizeReset').onclick = () => { s.symbolSize = DEFAULT_SETTINGS.symbolSize; s.rel = { ...DEFAULT_SETTINGS.rel }; s.levels.forEach((l) => (l.rel = 1)); changed(); renderRight(); };
  body.querySelectorAll<HTMLInputElement>('[data-le]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.le!].enabled = c.checked; changed(); }));
  body.querySelectorAll<HTMLInputElement>('[data-ls]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.ls!].size = Math.max(1, Math.min(20, Math.round(+c.value || 1))); changed(); }));
  body.querySelectorAll<HTMLSelectElement>('[data-lz]').forEach((c) => (c.onchange = () => { s.levels[+c.dataset.lz!].minZoom = +c.value; changed(); }));
}

/** Mängu alustaja valitud vastase raskusaste; null = plaanis olev. */
let aiPick: AiLevel | null = null;
/** Mängu alustamisel valitud viis, mille järgi arvuti juhitav pool tegutseb; null = nagu plaanis või valmis mängus. */
let modePick: AiMode | null = null;
/** Mängijate valik: arvuti arvuti vastu (vaatab ainult admin), arvuti vastu, inimese vastu või inimese vastu nii, et arvuti juhib mängijata üksusi. */
const PLAY_MODES = ['aa', 'ah', 'hh', 'hha'] as const;
let playMode: (typeof PLAY_MODES)[number] = 'ah';
/** Kas mängu seadeid tohib muuta: ühises operatsioonis ainult admin. */
const rulesLock = () => !tiers().canWeather;

/** T1. Mänguala, algus ja planeeritud kestus (mängu see ei lõpeta). */
function renderArea(body: HTMLElement) {
  const p = store.plan, n = gameUnits(p), lock = rulesLock(), dis = lock ? 'disabled' : '';
  body.innerHTML = `<p class="small">${esc(t('areaHelp'))}</p>
    <button id="gArea" class="wide" ${busy || lock ? 'disabled' : ''}>${esc(t('setArea'))}</button>
    <button id="gArea2" class="wide${tool === 'area' ? ' on' : ''}" ${busy || lock ? 'disabled' : ''}>${esc(t('setArea2'))}</button>
    ${p.area ? `<button id="gAreaEdit" class="wide${areaSel && !selected ? ' on' : ''}" ${busy || lock ? 'disabled' : ''}>${esc(t('areaEdit'))}</button><p class="small">${esc(t('areaEditH'))}</p>${p.area.ring ? `<button id="gAreaRect" class="wide" ${busy || lock ? 'disabled' : ''}>${esc(t('areaRect'))}</button>` : ''}${areaOutHtml()}<button id="gScan" class="wide" ${busy || lock ? 'disabled' : ''}>${esc(t('rescan'))}</button><p class="small">${esc(t('rescanHelp'))}</p>` : ''}
    <p class="small">${p.area ? `✓ ${esc(t('areaReady'))} · ${esc(areaSize(p.area))} · ${n.filter((x) => x.f.aff === 'F').length} / ${n.filter((x) => x.f.aff === 'H').length}` : esc(t('needArea'))}</p>
    <div class="row"><div><label for="gStart">${esc(t('startTime'))}</label><input type="time" id="gStart" ${dis} value="${hhmm(p.startMin)}"></div>
    <div><label for="gDate">${esc(t('gameDate'))}</label><input type="date" id="gDate" min="1900-01-01" max="2099-12-31" ${dis} value="${gameDate(p)}"></div></div>
    <label for="gDur">${esc(t('duration'))}</label><input type="number" id="gDur" min="1" max="1440" ${dis} value="${p.durationMin}"><p class="small">${esc(t('durationH'))}</p>`;
  $('gArea').onclick = () => void setArea();
  $('gArea2').onclick = () => (tool === 'area' ? setTool('select') : drawArea());
  document.getElementById('gAreaEdit')?.addEventListener('click', () => editArea(!areaSel || !!selected));
  document.getElementById('gScan')?.addEventListener('click', () => void readArea(store.plan.area!));
  document.getElementById('gAreaRect')?.addEventListener('click', () => { if (canArea()) void saveArea({ bbox: store.plan.area!.bbox }); });
  $<HTMLInputElement>('gDur').onchange = (e) => store.change((pl) => (pl.durationMin = Math.max(1, Math.min(1440, +(e.target as HTMLInputElement).value || 30))));
  $<HTMLInputElement>('gStart').onchange = (e) => {
    const [h, m] = (e.target as HTMLInputElement).value.split(':').map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) store.change((pl) => (pl.startMin = h * 60 + m));
  };
  $<HTMLInputElement>('gDate').onchange = (e) => {
    const d = parseDate((e.target as HTMLInputElement).value);
    if (d) store.change((pl) => { pl.date = d; pl.month = +d.slice(5, 7); }); else renderRight();
  };
}
/** Mille järgi arvuti juhitav pool tegutseb. `asIs` lisab valiku jätta nii, nagu mäng ette valmistati. */
const aiModeSelect = (id: string, now: AiMode | '', asIs: boolean, dis = '') => `<label for="${id}">${esc(t('aiMode'))}</label><select id="${id}" ${dis}>${([...(asIs ? [''] : []), ...AI_MODES] as (AiMode | '')[]).map((k) => `<option value="${k}" ${k === now ? 'selected' : ''}>${esc(t(k ? `aiMode_${k}` : 'aiMode_asis'))}</option>`).join('')}</select><p class="small">${esc(t(now ? `aiModeH_${now}` : 'aiModeH_asis'))}</p>`;
/** T2. Mängu reeglid: kaevumise aeg, taktika, vaikekäsk, arvuti abi ja nähtavus. */
function renderRules(body: HTMLElement) {
  const p = store.plan, dis = rulesLock() ? 'disabled' : '';
  body.innerHTML = `<label for="gDig">${esc(t('digTime'))}</label><input type="number" id="gDig" min="0.5" max="12" step="0.5" ${dis} value="${p.digMin / 60}">
    <p class="small">${esc(t('digTimeHelp'))}</p>
    <label>${esc(t('doctrine'))}</label><div class="row">${(['b', 'r'] as Side[]).filter((x) => p.op === undefined || p.op.as === 'a' || p.op.as === x).map((x) => `<div><small>${esc(t(x === 'b' ? 'sideB' : 'sideR'))}</small><select data-doc="${x}" ${dis}>${DOCTRINES.filter((k) => (k !== 'custom' || p.tactics?.[x]) && (k !== 'own' || p.doctrine?.[x] === 'own' || (x === 'b' && ownTactics()))).map((k) => `<option value="${k}" ${k === (p.doctrine?.[x] ?? 'general') ? 'selected' : ''}>${esc(k === 'custom' ? `${t('doc_custom')}: ${p.tactics![x]!.name}` : t(`doc_${k}`))}</option>`).join('')}</select>${p.doctrine?.[x] === 'custom' && p.tactics?.[x] ? `<select data-sty="${x}" ${dis} aria-label="${esc(t('tacStyle'))}">${(['book', 'free'] as const).map((k) => `<option value="${k}" ${k === p.tactics![x]!.style ? 'selected' : ''}>${esc(t(`style_${k}`))}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>
    ${p.op === undefined || p.op.as === 'a' ? aiModeSelect('gAiMode2', p.aiMode ?? 'both', false, dis) : ''}
    <label for="gMode">${esc(t('defaultMode'))}</label><select id="gMode" ${dis}>${MODES.map((k) => `<option value="${k}" ${k === p.defaultMode ? 'selected' : ''}>${esc(t(`mode_${k}`))}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" id="gFriendly" ${dis} ${p.friendlyAi ? 'checked' : ''}> ${esc(t('friendlyAi'))}</label>
    ${currentRole()?.kind === 'admin' ? `<label>${esc(t('visTitle'))}</label>${visionSelect('gVision', p.vision, esc, dis)}` : ''}`;
  $<HTMLInputElement>('gDig').onchange = (e) => store.change((pl) => (pl.digMin = parseDigMin(60 * +(e.target as HTMLInputElement).value || undefined)));
  body.querySelectorAll<HTMLSelectElement>('[data-doc]').forEach((x) => (x.onchange = () => store.change((pl) => {
    const s = x.dataset.doc as Side;
    if (isSheetKey(x.value)) Object.assign(pl, applyEnemy(pl, s, x.value, enemySheet(x.value))); else pl.doctrine = { ...pl.doctrine, [s]: x.value as Doctrine };
  })));
  body.querySelectorAll<HTMLSelectElement>('[data-sty]').forEach((x) => (x.onchange = () => store.change((pl) => { const s = x.dataset.sty as Side; pl.tactics = { ...pl.tactics, [s]: { ...pl.tactics![s]!, style: x.value as Tactic['style'] } }; })));
  document.getElementById('gAiMode2')?.addEventListener('change', (e) => { store.change((pl) => (pl.aiMode = (e.target as HTMLSelectElement).value as AiMode)); modePick = null; renderRight(); });
  $<HTMLSelectElement>('gMode').onchange = (e) => store.change((pl) => (pl.defaultMode = (e.target as HTMLSelectElement).value as Mode));
  $<HTMLInputElement>('gFriendly').onchange = (e) => store.change((pl) => (pl.friendlyAi = (e.target as HTMLInputElement).checked));
  document.getElementById('gVision')?.addEventListener('change', (e) => store.change((pl) => (pl.vision = (e.target as HTMLSelectElement).value as Vision)));
}
/** T3. TOM-i seaded (ainult admin). */
function renderTomSet(body: HTMLElement) {
  body.innerHTML = tomSettingsHtml(store.plan);
  document.getElementById('tomOn')?.addEventListener('change', (e) => store.change((pl) => (pl.tom.on = (e.target as HTMLInputElement).checked)));
  body.querySelectorAll<HTMLInputElement>('[data-tom]').forEach((x) => (x.onchange = () => store.change((pl) => {
    pl.tom = { ...pl.tom, [x.dataset.tom!]: Math.max(+x.min, Math.min(+x.max, Math.round(+x.value || +x.min))) };
  })));
  body.querySelectorAll<HTMLSelectElement>('[data-tomsel]').forEach((x) => (x.onchange = () => store.change((pl) => { pl.tom = { ...pl.tom, [x.dataset.tomsel!]: x.value }; })));
  document.getElementById('tomSample')?.addEventListener('click', (e) => void loadSample(e.target as HTMLElement));
}
/** Mitu mängijat, admini ja vaatlejat on mängus. */
const peersHtml = () => `<p class="small">${esc(t('players'))}: <span style="color:var(--blue)">${esc(t('sideB'))} ${peers.b}</span> · <span style="color:var(--red)">${esc(t('sideR'))} ${peers.r}</span>${peers.a ? ` · ${esc(t('roleAdmin'))} ${peers.a}` : ''}${peers.v ? ` · ${esc(t('wtCount'))} ${peers.v}` : ''}</p>`;
/** K. Uue mängu alustamine (openNewGame) ja liitumine; mängu ajal mängukood, mängijad, skoor ja lõpetamine. */
function renderPlayers(body: HTMLElement) {
  if (!session) {
    const ids = new Set(activeIds()), count = (s: Side): [number, number] => { const l = movable(s); return [l.filter((f) => ids.has(f.id)).length, l.length]; }, act = { b: count('b'), r: count('r') };
    body.innerHTML = `
      <button id="gStart" class="on wide">${esc(t('startGame'))}</button>
      <label for="gCode">${esc(t('ngJoinCode'))}${info('joincode', t('ngJoinCode'))}</label><div class="row"><input id="gCode" maxlength="8" autocomplete="off" value="${esc(sessionStorage.getItem('tkm-code') ?? '')}" style="text-transform:uppercase"><button id="gJoin" style="flex:none">${esc(t('join'))}</button></div>
      <div id="gOpen">${openGamesHtml()}</div>
      ${structureHtml(store.plan, orgNodes(), { sides: ['b', 'r'].filter((s) => mayAdd(s as Side) || movable(s as Side).length) as Side[], can: !store.locked, active: act, area: areaState() }, esc)}`;
    body.querySelector<HTMLElement>('[data-strarea]')?.addEventListener('click', () => void setArea(true));
    body.querySelector<HTMLElement>('[data-strarea2]')?.addEventListener('click', () => drawArea(true));
    body.querySelectorAll<HTMLSelectElement>('[data-str]').forEach((x) => (x.onchange = () => pickStructure(x.dataset.str as Side, x.value)));
    body.querySelectorAll<HTMLElement>('[data-stredge]').forEach((x) => (x.onclick = () => pickStructure(x.dataset.stredge as Side, structureShown(store.plan, orgNodes(), x.dataset.stredge as Side))));
    body.querySelectorAll<HTMLElement>('[data-stract]').forEach((x) => (x.onclick = () => groupAct(`all-${x.dataset.stract}`)));
    $('gStart').onclick = () => void openNewGame();
    $('gJoin').onclick = () => void joinAs($<HTMLInputElement>('gCode').value.trim().toUpperCase());
    $('gCode').onkeydown = (e) => { if (e.key === 'Enter') $('gJoin').click(); };
    if (Date.now() - joinAt > 15_000) void loadJoin();
    return;
  }
  const v = state?.view;
  const net = session instanceof NetSession ? session : null;
  morph(body, `
    ${net?.observer ? `<h3>${esc(t('roleWatch'))}${info('watch', t('roleWatch'))}</h3><p class="small">${esc(t('rolesWatch'))}</p>${peersHtml()}` : net ? `<h3>${esc(t('joinCode'))}${info('joincode', t('ngJoinCode'))}</h3>${joinCodeHtml(net.code, esc)}<p class="small">${esc(peers.ai === 'both' ? t('aiBoth') : peers.ai ? t('aiPlays') : (session.role.kind === 'admin' ? peers.b + peers.r > 0 : peerConnected()) ? t('peerJoined') : t('waiting'))}</p>
      ${peersHtml()}${currentUser()?.admin ? watchBoxHtml(net.code, net.watchCode, esc) : ''}` : ''}
    ${session instanceof ReplaySession ? '' : `<p class="small">${esc(session.observer ? t('roleWatch') : roleLabel(session.role))}</p>`}
    <div class="score"><div class="b">${esc(t('sideB'))} ${v?.score.b ?? 0}</div><div class="r">${esc(t('sideR'))} ${v?.score.r ?? 0}</div></div>
    ${canEnd() ? `<button data-endex id="gEnd" style="width:100%;margin-top:6px">${esc(t(endSure ? 'deleteSure' : 'endNow'))}</button>` : ''}
    <button id="gQuit" style="width:100%;margin-top:6px">${esc(t(session instanceof ReplaySession ? 'aarClose' : currentUser()?.guest || session.observer ? 'gsLeave' : 'quit'))}</button>
    ${v ? `<h3>${esc(t('weather'))}</h3><p class="small">${esc(weatherText(v.weather))}</p><p class="small">${esc(skyText(session.scenario, v.t))}</p>` : ''}`);
  $('gQuit').onclick = quitGame;
}

const clockAt = (sec: number) => hhmm(clockMin(session!.scenario, sec));

/** Üks ettekanne nimekirjas. Kui sellel on asukoht, viib klõps kaardi sinna. */
const reportRow = (e: GameEvent) => {
  const text = `<time>${clockAt(e.t)}</time> ${esc(reportText(e))}`;
  const lv = reportLevel(e, state?.view.all && session?.role.kind === 'admin' ? null : state?.view.side ?? null), level = lv === 'info' ? '' : lv;
  const side = state?.view.all && e.to ? ` side-${e.to}` : '';
  return e.at ? `<button class="rep ${level}${side}" data-ev="${e.n}">${text}</button>` : `<p class="rep ${level}${side}">${text}</p>`;
};
function gotoReport(n: number) {
  const e = reports.find((x) => x.n === n);
  if (e?.at && session) map.easeTo({ center: toLngLat(session.scenario.bbox, e.at[0], e.at[1]), zoom: Math.max(map.getZoom(), 14) });
}

/** Ettekanded on läbipaistvas aknas kaardi vasakus servas (Markko 2026-12-29), abilise vihjed ribal kaardi all. */
let logOpen = false;
function renderRadio() {
  const open = isNarrow() ? logOpen : settings.ui.log !== false, bar = $('battle');
  const battle = mode === 'play' && !!session && !!state;
  bar.hidden = !ui.assist;
  bar.classList.toggle('plan', !battle);
  renderAdvisor();
  // telefonis on logi kinni (näha on viimane sündmus ja kaotused), kuni mängija selle avab
  renderEventLog($('map'), battle ? { view: state!.view, reports, open, box: ui.logBox } : null, reportRow, {
    size: (b) => { ui.logBox = b; saveSettings(settings); renderRadio(); },
    open: () => { if (isNarrow()) logOpen = !logOpen; else { settings.ui.log = settings.ui.log === false; saveSettings(settings); } renderRadio(); },
    pick: gotoReport,
  }, esc);
}

/** Mida analüüs (analysis.ts) teab: mängus ainult nähtud, viimati nähtud ja kuuldud vastane, plaanis kaardil olevad märgid. */
function situation(): Situation | null {
  if (mode === 'play' && session && state) {
    const v = state.view, scn = session.scenario, known = (u: { x: number; y: number; type: UnitType }) => ({ x: u.x, y: u.y, type: u.type });
    return {
      side: v.side, area: scn.id, grid: scn.terrain, ll: (x, y) => toLngLat(scn.bbox, x, y), goals: scn.objectives.map((o): Pt => [o.x, o.y]),
      foes: [...v.units.filter((u) => u.side !== v.side), ...v.contacts].map(known),
      own: v.units.filter((u) => u.side === v.side).map((u) => ({ ...known(u), route: [...(u.path ?? []), ...(u.route ?? [])] })),
    };
  }
  const p = store.plan, a = p.area, side = planSide();
  if (mode !== 'plan' || !a) return null;
  const at = (q: LngLat) => toLocal(a.bbox, q[0], q[1]), list = (x: Side) => sideUnits(p, x).flatMap((u) => { const f = store.find(u.id); const [px, py] = at(u.pos); return u.type && u.type in UNITS && f?.kind === 'symbol' ? [{ x: px, y: py, type: u.type as UnitType, route: f.route.map(at) }] : []; });
  const { key: area, grid } = planTerrain(a);
  return {
    side, area, grid, ll: (x, y) => toLngLat(a.bbox, x, y), foes: list(otherSide(side)), own: list(side),
    goals: p.features.flatMap((f) => (f.kind === 'graphic' && f.gtype === 'objective' && f.coords.length && !concealed(p, f) ? [at([f.coords.reduce((n, c) => n + c[0], 0) / f.coords.length, f.coords.reduce((n, c) => n + c[1], 0) / f.coords.length])] : [])),
  };
}
const drawAnalysis = () => renderAnalysis(map, settings.analysis, settings.analysis.length ? situation() : null, () => { renderPlanMap(); renderGame(); });

/** Nähtava masina eelmine koht ja millal ta viimati liikus (vastase käske brauser ei tea). */
let moved = new Map<string, { x: number; y: number; at: number }>();
/** Lahingu helid (sounds.ts). Kuulaja on valitud üksus, muidu kaardi keskkoht; kaugust mõõdetakse lähimast oma üksusest. */
function playBattle(v: SideView | null) {
  if (!v || !session || !settings.sound || state!.paused || state!.jumping || v.over || session instanceof ReplaySession || document.hidden) return playNoises([]);
  const own = v.units.filter((u) => u.side === v.side), c = map.getCenter(), mid = toLocal(session.scenario.bbox, c.lng, c.lat);
  const me = own.find((u) => u.id === gameSel), at: Pt = me ? [me.x, me.y] : mid, bearing = map.getBearing(), out: Noise[] = [];
  const add = (key: string, kind: NoiseKind, x: number, y: number, reach: number) => {
    // valjus lähima oma üksuse järgi (see kuulis heli), suund kuulaja järgi
    const d = Math.min(...own.map((u) => Math.hypot(u.x - x, u.y - y)), Math.hypot(at[0] - x, at[1] - y));
    out.push({ key, kind, right: placeNoise(x - at[0], y - at[1], bearing, reach).right, near: Math.max(0, 1 - d / reach) });
  };
  for (const s of v.sounds) add(`h${s.kind}${s.x}/${s.y}`, s.kind, s.x, s.y, HEAR[s.kind] * 1.6);
  const was = moved, now = performance.now();
  moved = new Map(v.units.map((u) => { const p = was.get(u.id); return [u.id, { x: u.x, y: u.y, at: p && (p.x !== u.x || p.y !== u.y) ? now : p?.at ?? -1e9 }]; }));
  for (const u of v.units) {
    if (u.firing) add(`f${u.id}`, 'fire', u.x, u.y, HEAR.fire * 1.5);
    // oma masin kostab vaiksemalt, et vastast oleks kuulda
    if (UNITS[u.type].speed >= 4 && now - moved.get(u.id)!.at < 1500) { add(`m${u.id}`, 'engine', u.x, u.y, HEAR.engine); if (u.side === v.side) out[out.length - 1].near *= 0.35; }
  }
  for (const b of v.blasts) if (!b.eta) add(`b${b.x}/${b.y}`, 'blast', b.x, b.y, 6000);
  playNoises(out);
}

/** Kompass (compass.ts): valitud üksuse või võitleja vaatlus- ja liikumissuund ning suund kursorini. */
function drawCompass() {
  const box = session?.scenario.bbox, info: CompassInfo = { bearing: map.getBearing() };
  let from: LngLat | null = null;
  if (mode === 'play' && state && box) {
    const u = state.view.units.find((x) => x.id === gameSel);
    if (u) {
      from = toLngLat(box, u.x, u.y);
      info.watch = (man?.id === u.id ? u.looks?.[man.slot] : undefined) ?? u.watch;
      const to = u.path?.[0];
      if (to) info.move = milsTo(to[0] - u.x, to[1] - u.y);
    }
  } else if (mode === 'plan') {
    const f = store.find(selected);
    if (f?.kind === 'symbol') { from = f.pos; if (f.route.length) info.watch = info.move = planStance(f).watch; }
  }
  // „Mida siit näeb“ on lahti: vaatlussuund on silmapiirivaate suund
  if (look) info.watch = ((Math.round((lookDir * MILS) / (2 * Math.PI)) % MILS) + MILS) % MILS;
  if (from && cursor) {
    const dx = (cursor[0] - from[0]) * 111320 * Math.cos((from[1] * Math.PI) / 180), dy = (from[1] - cursor[1]) * 110540;
    if (Math.hypot(dx, dy) > 5) info.cursor = { mils: milsTo(dx, dy), m: Math.round(Math.hypot(dx, dy)) };
  }
  renderCompass($('map'), info, () => map.easeTo({ bearing: 0 }));
}

// --- Abiline (adviser.ts, nextstep.ts): nupust avanev soovitus, millega järgmisena tegeleda ---

const planCtx = () => ({ side: sideOfPlan(), areaLock: rulesLock(), canAdd: mayAdd, saved: !!store.plan.op || savedKind() === 'saved' });
/** Pool, kellena planeeritakse; mängu juhil puudub. */
const sideOfPlan = (): Side | null => { const as = store.plan.op?.as; if (as) return as === 'a' ? null : as; const r = currentRole(); return r?.kind === 'side' ? r.side : null; };
function assistState(): AssistState {
  if (inTom()) return { code: session!.scenario.id, t: 0, advice: [], todo: null, items: tomTodo(store.plan, session!.tom!, session!.role.kind === 'side' ? session!.side : null, session!.isHost) };
  if (session) {
    const v = state?.view, replay = session instanceof ReplaySession, side = session.role.kind === 'side';
    const items = v ? battleTodo({ over: !!v.over, paused: !!state!.paused, canPause: canPause(), replay, own: side ? commandedUnits() : [] }) : [];
    return { code: session.scenario.id, t: v?.t ?? 0, advice: v && !v.over && !replay ? state!.advice ?? [] : [], todo: null, items };
  }
  const p = store.plan, c = planCtx(), todo = planTodo(p, c);
  return { code: `plan:${p.op?.id ?? ''}:${p.name}`, t: 0, advice: [], todo, items: todo.length ? [] : [...planTips(p, c), { id: 'start', text: 'nxStart', start: true }] };
}
function openAssist(on: boolean) {
  if (ui.assist === on) return;
  ui.assist = on; saveSettings(settings);
  renderRadio();
}
function renderAdvisor() {
  const b = $('assistBtn'), s = assistState(), urgent = !ui.assist && assistUrgent(s);
  b.innerHTML = `<i aria-hidden="true">💡</i><span>${esc(t('assist'))}</span>`;
  b.title = t(urgent ? 'assistNew' : ui.assist ? 'assistOff' : 'assistOn');
  b.setAttribute('aria-label', `${t('assist')}. ${b.title}`); b.setAttribute('aria-expanded', String(ui.assist));
  b.classList.toggle('on', ui.assist); b.classList.toggle('new', urgent);
  renderAssist(ui.assist ? s : null, esc, { close: () => openAssist(false), go: ({ item, unit }) => {
    if (item?.start) return void openNewGame();
    if (item?.where) return showPlace(item.where);
    if (!unit) return;
    if (mode === 'play') {
      const u = state?.view.units.find((k) => k.id === unit);
      if (u) { selectUnits([unit], false); map.easeTo({ center: toLngLat(session!.scenario.bbox, u.x, u.y) }); }
      return;
    }
    const f = store.find(unit);
    if (f?.kind === 'symbol') { setActive([unit]); if (isNarrow()) { togglePanel('left', false); togglePanel('right', false); } map.easeTo({ center: f.pos }); }
  } });
}
$('assistBtn').onclick = () => openAssist(!ui.assist);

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
  return t('digAfter').replace('{h}', hoursText(min)).replace('{t}', clock);
}

/** Masina kohad ja pealeminek: käske saab anda ainult see, kes masinat ja jagu juhib. */
const boardOf = (u: UnitView) => (session!.cmd.has(u.id) && !state!.view.over && !(session instanceof ReplaySession) ? boardHtml(u, commandedUnits(), (x) => lookOf(x).slots, esc) : `<p class="small">${esc(seatsText(u))}</p>`);
function boardClick(b: HTMLButtonElement) {
  const d = b.dataset;
  session!.order({ kind: 'mount', unitId: d.board!, on: d.car!, ...(d.slots ? { slots: d.slots.split(',').map(Number) } : {}) });
}
function renderUnitInfo(body: HTMLElement) {
  const v = state?.view;
  const u = v?.units.find((x) => x.id === gameSel);
  if (!u || !v || !session) { body.innerHTML = `<p class="small">${esc(t('orderHelp'))}</p>`; return; }
  const own = u.side === v.side || !!v.all;
  const spec = specOf(session.scenario, u.type);
  // valitud võitleja relv ja sõiduk struktuuri järgi (jao masinal on oma meeskond)
  const who = own && man?.id === u.id && spec.dismounted ? crewOf(orgNodes(), lookOf(u).org)[man.slot] : undefined;
  // jao tuli võitlejate relvade järgi, praeguste kaotustega
  const plan0 = own ? session.scenario.units.find((x) => x.id === (u.part?.of ?? u.id)) : undefined, armed = plan0?.guns ? { guns: plan0.guns, type: u.type, hp: u.hp, part: u.part, drivers: u.drivers } : undefined;
  const meter = (label: string, val: number, cls: string) => `<div class="meter"><span>${esc(label)}</span><b>${Math.round(val)}%</b><i class="${cls}" style="width:${Math.max(0, Math.min(100, val))}%"></i></div>`;
  morph(body, `
    <div style="text-align:center">${symbolSvg(lookSidc(u), 40)}</div>
    <h3>${esc(u.name || t(`ut_${u.type}`))}</h3>
    ${gameSet.size > 1 ? `<p class="small">${esc(t('selectedN').replace('{n}', String(gameSet.size)))}</p>` : ''}
    ${meter(t('hp'), u.hp, 'hp')}
    ${who?.kit ? `<p class="small" id="manKit"><b>${esc(who.name)}</b>: ${esc([...who.kit.wpn, ...who.kit.veh].map(shortName).join(', '))}</p>` : ''}
    ${armed ? `<p class="small" id="gunFire">${esc(t('gunFire').replace('{n}', String(Math.round(gunFactor(armed) * 100))).replace('{a}', antiTank(armed)!.reach ? `${antiTank(armed)!.reach} m` : t('gunNoAt')))}</p>` : ''}
    ${own ? `<p>${men(u)}/${u.strength} ${esc(t('men'))}</p>
      ${meter(t('ammo'), u.ammo ?? 0, 'am')}${u.dos10 === undefined ? '' : `<p class="small">${supplyLines(supplyOf(session.scenario, u)).map(esc).join('<br>')}</p>`}${meter(t('supp'), u.supp ?? 0, 'su')}${spec.dismounted ? meter(t('dug'), digDone(u), 'du') : ''}
      <p class="small">${esc(t('task'))}: ${esc(unitStatus(u))}</p>
      ${spec.dismounted ? `<p class="small">${esc(digText(u))}</p>` : spec.armored && u.type !== 'boat' && (u.dug ?? 0) < 100 ? `<p class="small">${esc(t('hullHelp'))}</p>` : ''}
      ${u.drivers ? `<p class="small">${esc(t('driverIn').replace('{n}', String(u.drivers.length)))}</p>` : ''}${spec.seats ? boardOf(u) : ''}${u.drones ? `<p class="small">${esc(droneText(u))}</p>` : ''}
      <p class="small">${esc(t(`roe_${u.roe!}`))} · ${esc(t(`pace_${u.pace!}`))} · ${esc(t(`mode_${u.mode!}`))} · ${esc(t('smoke'))}: ${u.smoke}</p>` : ''}
    <p class="small">${esc(t('range'))}: ${spec.minRange ? `${spec.minRange}–` : ''}${spec.range} m${own ? ` · ${esc(t('vision'))}: ${Math.round(seeRange(spec.vision, lightAt(session.scenario, v.t), v.weather) / 10) * 10} m` : ''}</p>`);
}

// ---------------------------------------------------------------- kaardi joonistamine (planeerimine)
interface MapUnit {
  id: string; key: string; app6?: string; aff: Aff; echelon: string; hq: boolean; pos: LngLat; designation: string; higher?: string; info?: string;
  roster: RoleKey[]; slots?: number[]; alive?: number; org?: string; /** Kaotused 0–1 kümnendiku täpsusega. */ loss?: number;
  /** Oma üksuse vaatlussuund ja võitlejate kohad (mängus). */
  stance?: Stance;
  /** Ülema käsu märge (nt „1k kü“). */
  by?: string;
  /** Tekst märgi all (tugevus, seisund või kui kaua aega tagasi nähti). */
  note?: string;
  /** Läbipaistvus: viimati nähtud vastane on poolläbipaistev. */
  opacity?: number;
  /** Mängija oletus, mitte päris üksus: katkendlik raam ja küsimärk. */
  est?: Side;
  /** Seda üksust näidatakse alati, kihtide valik ei peida seda (vastane mängus). */
  always?: boolean;
}
/** Koondatud rühma või kompanii märk kaardil: id on "grp:<struktuurisõlm>". */
let mergedMembers = new Map<string, string[]>();
/** Jooned struktuuris seotud lahingpaaride vahel, kui üksikvõitlejad on kaardil näha. */
let pairLinks: Feature[] = [];
/** Vaatlussuunad: sinine punktiir igal lahti oleval võitlejal ja oma üksusel. */
let watchLines: Feature[] = [];
/** Sellest suumist lähemal on vaatlussuund kõigil oma üksustel, kaugemal ainult valitutel. */
const WATCH_ZOOM = 15;

/** Üksused, mille nimi kataks lähedal oleva üksuse nime või märki: nende märk joonistatakse nimeta. Valitud üksus jääb alati nimega. */
function crowded(list: MapUnit[], sel: Set<string>): Set<string> {
  const out = new Set<string>(), kept: { x: number; y: number; s: number }[] = [];
  if (mode === 'play') {
    // lahingus on märgid lahku lükatud: nimi on märgist vasakul ja jääb ära, kui seal on teise üksuse märk
    const box = list.map((u) => { const q = map.project(u.pos); return { x: q.x, y: q.y, size: sizeFor(settings, tierOf(u.echelon)) }; }), by = pushApart(box);
    const at = box.map((b, i) => ({ x: b.x + by[i][0], y: b.y + by[i][1], s: b.size }));
    list.forEach((u, i) => { if (!sel.has(u.id) && at.some((b, j) => j !== i && b.x < at[i].x && at[i].x - b.x < at[i].s * 2.6 && Math.abs(b.y - at[i].y) < at[i].s)) out.add(u.id); });
    return out;
  }
  for (const u of [...list].sort((a, b) => +sel.has(b.id) - +sel.has(a.id))) {
    const p = map.project(u.pos), s = sizeFor(settings, tierOf(u.echelon));
    if (!sel.has(u.id) && kept.some((k) => Math.abs(k.x - p.x) < Math.max(k.s, s) * 1.8 && Math.abs(k.y - p.y) < Math.max(k.s, s) * 0.7)) out.add(u.id);
    else kept.push({ x: p.x, y: p.y, s });
  }
  return out;
}

function symbolFeatures(list: MapUnit[], sel: Set<string>): Feature[] {
  const z = map.getZoom();
  const out: Feature[] = [];
  mergedMembers = new Map(); pairLinks = []; watchLines = [];
  const centre = z >= ALL_MEN_ZOOM ? new Set(list.map((u) => u.id)) : centreUnits(map, list.filter((u) => u.roster.length > 1)), noName = crowded(list, sel);
  const add = (u: MapUnit, d: { pos: LngLat; sidc: string; designation: string; whole: boolean; slots?: number[]; role?: RoleKey }, size: number, selected: boolean) => {
    const img = d.role ? manImage(d.role, u.aff, size) : symbolImage(d.sidc, size, d.whole ? { ...(noName.has(u.id) ? {} : { designation: d.designation, higher: u.higher, info: [u.by, u.info].filter(Boolean).join(' ') }), loss: u.loss, est: !!u.est } : { designation: d.designation });
    ensureImage(map, img);
    out.push({
      type: 'Feature', geometry: { type: 'Point', coordinates: d.pos },
      properties: {
        fid: u.id, ...(d.slots ? { slots: d.slots.join() } : {}), icon: img.id, ox: img.offset[0], oy: img.offset[1], sel: selected ? 1 : 0, r: size * 0.9, z: selected ? 1 : 0, op: u.opacity ?? 1,
        ...(d.whole && !u.id.startsWith('drone:') ? { whole: size } : {}),
        ...(u.note && d.whole ? { hp: u.note, keep: sel.has(u.id) ? 1 : 0, hy: (size * 0.65) / 11 + 0.2 } : {}),
      },
    });
  };
  const draw = (u: MapUnit) => {
    const parts = splitUnit(u, z, settings, u.alive, orgNodes(), centre.has(u.id) || !settings.show.sqd);
    const on = (d: { slots?: number[] }) => sel.has(u.id) && (man?.id === u.id && d.slots ? d.slots.includes(man.slot) : !part || part.id !== u.id || !d.slots || d.slots.every((k) => part!.slots.includes(k)));
    for (const d of parts) add(u, d, d.role ? manSize(settings, u.pos[1], z) : d.whole ? sizeFor(settings, tierOf(u.echelon)) : partSize(settings, d.rel), on(d));
    const w = u.stance?.watch;
    if (w !== undefined) {
      if (parts[0].look !== undefined) for (const d of parts) watchLines.push(...watchArrow(d.pos, d.look!, z, sizeFor(settings, 'part') / 2 + 4, on(d) && man ? 60 : 22));
      else if (z >= WATCH_ZOOM || sel.has(u.id)) watchLines.push(...watchArrow(u.pos, w, z, sizeFor(settings, tierOf(u.echelon)) * 0.9, 55));
    }
    // osadeks jagatud üksuse nimi ja seis jäävad märkide alla
    if (!parts[0].whole) out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [u.pos[0], Math.min(...parts.map((d) => d.pos[1]))] },
      properties: { fid: u.id, sel: 0, keep: sel.has(u.id) ? 1 : 0, hp: [u.designation, u.note].filter(Boolean).join(' · '), hy: sizeFor(settings, 'part') / 11 } });
    if (parts[0].slots?.length !== 1) return;
    const crew = crewOf(orgNodes(), u.org), at = new Map(parts.map((d) => [d.slots![0], d.pos]));
    for (const [k, pos] of at) {
      const m = crew[k]?.pair ? crew.findIndex((n) => n.id === crew[k].pair) : -1, to = m > k ? at.get(m) : undefined;
      if (to) pairLinks.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [pos, to] }, properties: { color: '#f2b631' } });
    }
  };
  // vastase kihid: mängus peidetakse need tasemed, mille kasutaja ise välja lülitas
  const E = settings.showE, foe = mode === 'plan' && planSide() === 'r' ? 'F' : 'H';
  // nii lähedal, et jao osad on lahti: iga üksus on eraldi märk
  const near = settings.levels.some((l) => l.enabled && z >= l.minZoom);
  /** Koondatud märk; relvaliik on see, mida koondatud üksuste seas on kõige rohkem. */
  const addGroup = (id: string, name: string, tier: 'plt' | 'coy', pos: LngLat, members: MapUnit[], aff: Aff) => {
    mergedMembers.set(id, members.map((m) => m.id));
    const count = new Map<string, number>();
    for (const m of members) if (!m.app6) count.set(m.key, (count.get(m.key) ?? 0) + 1);
    const key = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'inf', est = members.every((m) => m.est) ? members[0].est : undefined;
    const u: MapUnit = { id, key, aff, echelon: tier === 'plt' ? 'D' : 'E', hq: false, pos, designation: name, roster: [], note: `×${members.length}`, est, opacity: Math.max(...members.map((m) => m.opacity ?? 1)) };
    add(u, { pos, sidc: unitSidc(u), designation: name, whole: true }, sizeFor(settings, tier), members.some((m) => sel.has(m.id)));
  };
  /** Üksused, mille struktuuri ei teata: kaugemal koondatakse lähestikku olevad, üksik jääb oma märgiks ilma suurusmärgita. */
  const loose = (units: MapUnit[], eff: ReturnType<typeof tiersAt>) => {
    const small = (u: MapUnit) => { const k = tierOf(u.echelon); return k !== 'coy' && !eff[k]; };
    units.filter((u) => !small(u)).forEach(draw);
    const { single, heaps } = heapUnits(units.filter(small), (p) => map.project(p), eff.plt ? 'plt' : 'coy');
    single.forEach((u) => draw({ ...u, echelon: '-', roster: [] }));
    for (const h of heaps) addGroup(`grp:near:${h.members[0].id}`, '', h.tier, h.pos, h.members, h.members[0].aff);
  };
  const seen: MapUnit[] = [], old: MapUnit[] = [];
  for (const u of list) if (u.always) {
    if (u.id.startsWith('drone:')) draw(u);
    else if (u.id.startsWith('seen:')) { if (E.contacts) old.push(u); }
    else if (u.aff !== foe || E[tierOf(u.echelon)]) seen.push(u);
  }
  loose(seen, tiersAt(E, settings.from, z, near)); loose(old, tiersAt({ sqd: true, plt: true, coy: true }, settings.from, z, near));
  for (const aff of ['F', 'H', 'N', 'U'] as Aff[]) {
    const all = list.filter((u) => !u.always && u.aff === aff), own = aff !== foe && (aff === 'F' || aff === 'H'), node = myNode();
    const units = own ? ownScope(all, settings.who, node, orgNodes()) : all;
    if (!units.length) continue;
    const show = aff === foe ? { ...settings.show, ...E } : settings.show, eff = tiersAt(show, settings.from, z, near);
    // „ainult minu üksus“: kõik alluvad ühe märgina, kuni suumitakse jagudeni
    const one = own && node && settings.who === 'me' && units.length > 1 && z < settings.from.sqd;
    const { single, merged } = one ? { single: [], merged: [{ node, tier: node.kind === 'plt' ? 'plt' as const : 'coy' as const, members: units, pos: [0, 1].map((i) => units.reduce((n, u) => n + u.pos[i], 0) / units.length) as LngLat }] }
      : mergeUnits(units, { ...show, ...eff }, orgNodes());
    loose(single, eff);
    for (const g of merged) {
      addGroup(`grp:${g.node.id}`, g.node.name, g.tier === 'plt' ? 'plt' : 'coy', g.pos, g.members, aff);
    }
  }
  if (mode === 'play') separate(out);
  return out;
}

/** Lahingus: kattuvad üksuste märgid lahku (declutter.ts), joon ja täpp näitavad tegelikku kohta. */
function separate(list: Feature[]) {
  const whole = list.filter((f) => f.properties!.whole), at = whole.map((f) => map.project((f.geometry as GeoJSON.Point).coordinates as LngLat));
  pushApart(whole.map((f, i) => ({ x: at[i].x, y: at[i].y, size: f.properties!.whole }))).forEach(([dx, dy], i) => {
    if (Math.hypot(dx, dy) < 3) return;
    const p = whole[i].geometry as GeoJSON.Point, from = p.coordinates, to = map.unproject([at[i].x + dx, at[i].y + dy]).toArray();
    whole[i].geometry = { type: 'Point', coordinates: to };
    pairLinks.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [from, to] }, properties: { color: '#333333', solid: 1, lead: 1 } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: from }, properties: { color: '#333333' } });
  });
}

/** Plaanis vaatavad võitlejad sinna, kuhu üksus läheb. */
const planStance = (s: SymbolFeature): Stance => ({ watch: milsTo((s.route[0][0] - s.pos[0]) * Math.cos((s.pos[1] * Math.PI) / 180), s.pos[1] - s.route[0][1]) });

function renderPlanMap() {
  if (!map.getSource('graphics') || mode !== 'plan') return;
  sky.update();
  const p = store.plan;
  if (!app6 && p.features.some((f) => f.kind === 'symbol' && f.app6)) needApp6(() => { renderPlanMap(); renderRight(); });
  // reservis olevat märki kaardil ei ole
  const me = currentRole(), isEst = (f: Plan['features'][number]) => !!f.est;
  // mängija ei näe teise poole vastase analüüsi ka siis, kui samas brauseris on mõlema poole plaan
  const vis = p.features.filter((f) => layerVisible(f.layer) && !(f.kind === 'symbol' && f.reserve) && !concealed(p, f)
    && !(f.est && ((me?.kind === 'side' && f.est !== me.side) || (!settings.estMap && f.est === planSide()))));
  const graphics = vis.filter((f): f is GraphicFeature => f.kind === 'graphic').sort((a, b) => +isEst(a) - +isEst(b));
  const symbols = vis.filter((f): f is SymbolFeature => f.kind === 'symbol');
  const tr = tiers();
  setData(map, 'graphics', [...graphics.filter((g) => shows(g.gtype, g.color, planSide()) && (settings.showHard || !isObstacle(g.gtype))).flatMap((g) => graphicToGeoJSON(g, g.id === selected, { start: store.plan.startMin, date: store.plan.date, lines: graphics })),
    ...(settings.show.tasks ? [...fireMarks(firesOf(p, planSide()), selFire), ...missionMarks(symbols.flatMap((x) => (x.task && x.route.length ? [{ kind: x.task, to: x.route.at(-1)! }] : [])))] : [])]);
  // NATO kataloogi märgil pole koosseisu kaasas: siis kehtib selle relvaliigi tavaline koosseis
  const crewed = symbols.map((s): MapUnit => ({ ...s, ...(s.est ? { opacity: 0.8, org: undefined } : {}), roster: s.est ? [] : s.roster.length ? s.roster : [...(entry(GAME_KEY[gameTypeOf(s) ?? 'inf']).roster ?? [])].filter(() => !!gameTypeOf(s)),
    ...(s.watch !== undefined || s.front !== undefined ? { stance: { watch: s.watch ?? s.front } } : s.route.length ? { stance: planStance(s) } : {}) }));
  setData(map, 'symbols', symbolFeatures(crewed, new Set([...activeIds(), ...(selected ? [selected] : [])])));
  const mpp = metersPerPixel(p.area ? (p.area.bbox[1] + p.area.bbox[3]) / 2 : map.getCenter().lat, map.getZoom());
  setData(map, 'routes', [...pairLinks, ...symbols.filter((s) => s.front !== undefined).map((s) => frontMark(s.pos, s.front!, mpp, affColor(s.aff))), ...symbols.filter((s) => s.route.length).flatMap((s): Feature[] => [
    ...moveArrow([s.pos, ...s.route], s.aff === 'H' ? 'r' : 'k', s.id === selected),
    ...s.route.map((r) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: r }, properties: { color: affColor(s.aff) } })),
  ])]);
  setData(map, 'watch', symbols.filter((s) => s.watch !== undefined).flatMap((s) => watchArrow(s.pos, s.watch!, map.getZoom(), sizeFor(settings, tierOf(s.echelon)) * 0.9, 45)));
  const frame = areaBox ?? p.area;
  setData(map, 'area', frame ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: areaLine(frame) }, properties: {} }] : []);
  const found = store.find(selected), sel = found && !concealed(p, found) ? found : null;
  // TOM: kui kaugele valitud üksust algkohast nihutada tohib
  const from = tomFrom(sel?.id), lim = session?.tom?.set.moveM;
  setData(map, 'rings', from && lim && inTom() && canPlace(p, sel!) ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(from, lim, 64) }, properties: { color: '#f2b631' } }] : []);
  setData(map, 'handles', sel?.kind === 'graphic'
    ? graphicHandles(sel)
    : sel?.kind === 'symbol' ? sel.route.map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { fid: sel.id, ri: i } })) : areaSel && frame && canArea() ? areaHandles(frame) : []);
  renderDraft();
  dirRing.set(ringState());
  renderLook();
  drawCompass();
  drawAnalysis();
  renderPass();
}

/** Tuletoetuse sihtkohad kaardil. */
const fireMarks = (list: { id?: string; to: LngLat; name: string }[], sel: string | null = null): Feature[] => list.flatMap((f) => [
  { type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: circle(f.to, 70, 32) }, properties: { role: 'line', color: '#d96b00', width: sel && f.id === sel ? 6 : 3, dash: 1, sel: 0 } },
  { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: f.to }, properties: { role: 'label', color: '#d96b00', text: `✕ ${f.name}`, size: 13, sel: 0 } },
]);

function renderDraft() {
  renderAreaHint();
  if (!map.getSource('draft')) return;
  // mänguala: esimesest nurgast hiireni ulatuv ristkülik
  if (tool === 'area') return setData(map, 'draft', draft.length ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: draft[0] }, properties: {} }, ...(cursor ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: bboxRing(boxOf(draft[0], cursor)) }, properties: {} }] : [])] : []);
  const pts = cursor && draft.length ? [...draft, cursor] : draft;
  // löögi punktid ja joon on juba joonistades selle poole värvi, kelle löök see on
  const properties = tool.startsWith('g:') && isArrow(tool.slice(2)) ? { color: drawFoe ? EST_COLORS[otherSide(planSide())] : COLORS[planSide()] } : {};
  const feats: Feature[] = draft.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties }));
  if (pts.length > 1) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties });
  if (tool === 'route' && cursor) {
    const s = store.find(selected);
    if (s?.kind === 'symbol') feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [s.route.at(-1) ?? s.pos, cursor] }, properties: {} });
  }
  setData(map, 'draft', feats);
}

let terrainShown: string | null = null;
let hardShown: string | null = null;
// --- Läbitavus (passability.ts): kiht kaardil ja selle aken ---
let passShown = '';
/** Mänguala ja maastik koos selles plaanis või mängus muudetud läbivusega. */
function passArea(): PassArea | null {
  if (mode === 'play' && session) { const s = session.scenario; return { bbox: s.bbox, grid: s.terrain, key: s.id + JSON.stringify(s.go ?? '') }; }
  const a = store.plan.area;
  return a ? { bbox: a.bbox, ...planTerrain(a) } : null;
}
/** Kaardil valitud üksuse liik: selle järgi saab läbitavust vaadata. */
function pickedType(): UnitType | null {
  if (mode === 'play') return state?.view.units.find((u) => u.id === gameSel)?.type ?? null;
  const f = store.find(selected);
  return f?.kind === 'symbol' ? gameTypeOf(f) : null;
}
function setPass(s: PassState) {
  settings.pass = s; saveSettings(settings);
  renderPass(); renderLeft(); layerPicker.render();
}
/** Kutsutakse ka iga kaardi joonistamisega (valitud üksus võis muutuda): kui midagi ei muutunud, ei tehta midagi. */
function renderPass() {
  const s = settings.pass;
  if (!s.on && !passShown) return renderPassBox($('map'), { state: s, area: null, picked: null, esc, change: setPass });
  const area = passArea(), picked = pickedType(), type = moverOf(s, picked), want = s.on && area ? [area.key, type, s.kinds.join()].join('|') : '';
  renderPassBox($('map'), { state: s, area, picked, esc, change: setPass });
  if (want === passShown || !map.getLayer('area-line')) return;
  if (map.getLayer('pass')) map.removeLayer('pass');
  if (map.getSource('pass')) map.removeSource('pass');
  passShown = want;
  if (!want || !area) return;
  const b = area.bbox;
  map.addSource('pass', { type: 'canvas', canvas: passCanvas(area.grid, type, s.kinds), coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]], animate: false });
  map.addLayer({ id: 'pass', type: 'raster', source: 'pass', paint: { 'raster-resampling': ['step', ['zoom'], 'linear', 13, 'nearest'], 'raster-fade-duration': 0 } }, 'area-line');
}
for (const ev of ['mousemove', 'click'] as const) map.on(ev, (e) => { if (settings.pass.on) passProbe([e.lngLat.lng, e.lngLat.lat]); });

function renderHardOverlay() {
  const area = mode === 'play' && session ? { bbox: session.scenario.bbox, key: session.scenario.id } : store.plan.area ? { bbox: store.plan.area.bbox, key: store.plan.area.terrain.rle.slice(0, 40) + store.plan.area.bbox.join() + (store.plan.area.ring?.join() ?? '') } : null;
  const want = settings.showHard && area ? area.key : null;
  if (want === hardShown) return;
  if (map.getLayer('hard')) map.removeLayer('hard');
  if (map.getSource('hard')) map.removeSource('hard');
  hardShown = want;
  if (!want || !area) return;
  const b = area.bbox, grid = mode === 'play' && session ? session.scenario.terrain : areaTerrain(store.plan.area!);
  map.addSource('hard', { type: 'canvas', canvas: hardCanvas(grid), coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]], animate: false });
  map.addLayer({ id: 'hard', type: 'raster', source: 'hard', paint: { 'raster-resampling': 'nearest' } }, 'area-line');
}

function renderTerrainOverlay() {
  if (!map.getLayer('area-line')) return;
  renderHardOverlay();
  renderPass();
  const area = mode === 'play' && session ? { bbox: session.scenario.bbox, key: session.scenario.id } : store.plan.area ? { bbox: store.plan.area.bbox, key: store.plan.area.terrain.rle.slice(0, 40) + store.plan.area.bbox.join() + (store.plan.area.ring?.join() ?? '') } : null;
  const want = settings.showTerrain && area ? area.key : null;
  if (want === terrainShown) return;
  if (map.getLayer('terrain')) map.removeLayer('terrain');
  if (map.getSource('terrain')) map.removeSource('terrain');
  terrainShown = want;
  if (!want || !area) return;
  const grid = mode === 'play' && session ? session.scenario.terrain : areaTerrain(store.plan.area!);
  const b = area.bbox;
  map.addSource('terrain', { type: 'canvas', canvas: terrainCanvas(grid), coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]], animate: false });
  map.addLayer({ id: 'terrain', type: 'raster', source: 'terrain', paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest' } }, 'area-line');
}

// ---------------------------------------------------------------- hiir ja klaviatuur
const HIT_LAYERS = ['sym', 'g-icon', 'g-end', 'g-along', 'g-label', 'g-line', 'g-dash', 'g-fill'];
function hit(e: { point: { x: number; y: number } }, layers = HIT_LAYERS): string | null {
  const box: [[number, number], [number, number]] = [[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]];
  const fs = map.queryRenderedFeatures(box, { layers: layers.filter((l) => map.getLayer(l)) });
  return (fs[0]?.properties?.fid as string) ?? null;
}

/** Mis oli valitud enne hiirenupu vajutust: vajutus ise juba valib üksuse. */
let downSel: string | null = null;
/** Tuleülesanne kaardi punktis (plaanis). Kui selle peal on üksus, valib esimene klõps üksuse ja järgmine sihtmärgi. */
function fireHit(e: { point: { x: number; y: number } }, r = 14): string | null {
  if (!settings.show.tasks || mode !== 'plan') return null;
  const list = firesOf(store.plan, planSide()).map((x) => { const q = map.project(x.to); return { id: x.id, x: q.x, y: q.y }; });
  return pickMark(list, e.point.x, e.point.y, r, hit(e, ['sym']), downSel, selFire);
}
/** Sihtkohta saab muuta ainult selles käsus, mida praegu kirjutatakse. */
const ownFire = (id: string | null) => (tiers().canEdit ? store.plan.briefs[tiers().edit]?.fires.find((x) => x.id === id) : undefined);
function selectFire(id: string) {
  selFire = id; selected = null; active = new Set(); areaSel = false;
  if (twoMenus() && colShut(planSide())) toggleCol(planSide());
  openSec('own', 'bat', 'fire');
  if (!ownFire(id)) toast(t('fireOther'));
  renderLeft(); renderPlanMap();
  document.getElementById(`ft-${id}`)?.scrollIntoView({ block: 'nearest' });
}

let drag: null | { kind: 'sym' | 'vertex' | 'route' | 'fire'; fid: string; idx: number; moved: boolean; /** Vajutuse koht ekraanil. */ px: { x: number; y: number }; start: LngLat; orig: LngLat; add?: boolean; /** Koos liikuvad aktiivsed üksused ja nende algkohad. */ group?: Map<string, LngLat> } = null;
let suppressClick = false;

/** Kas kaardil vedamine ja klõpsud tühjal kohal valivad praegu üksusi. Joonistamise ja muude tööriistade ajal ei vali. */
const canPick = () => !lookPicking && !missionAim && (mode === 'play' ? !!session && !!state && !state.view.over && !(session instanceof ReplaySession) && !canFix() && (aim === 'move' || aim === 'waypoint' || aim === 'dropoff')
  : tool === 'select' && !store.locked && !sitPut && !dirAim && !placing);
/** Valimine alaga (picker.ts): aktiivseks saavad ainult üksused, keda kasutaja juhib, Ctrl või „Vali mitu“ jätab varem aktiivsed alles. */
const picker = new Picker(map, {
  // kui valida pole kedagi (näiteks enne üksuste paigutamist), liigutab vasak nupp kaarti nagu tavaliselt
  can: () => canPick() && (mode === 'play' ? commandedUnits() : movable()).length > 0,
  empty: (at, touch) => {
    const fid = hit({ point: at }, ['sym']);
    if (map.queryRenderedFeatures([[at.x - 6, at.y - 6], [at.x + 6, at.y + 6]], { layers: areaSel && mode === 'plan' ? ['handles', 'area-line'] : ['handles'] }).length) return false;
    // tuleülesande sihtmärki lohistatakse, mitte ei joonistata
    if (fireHit({ point: at }, touch ? 20 : 14)) return false;
    // mängus märke ei lohistata: hiirega võib kontuur alata ka ikoonilt, sõrmega avab ikoonil hoidmine menüü
    if (mode === 'play' || touch) return !fid || !touch;
    return !fid || !movable().some((f) => membersOf(fid).includes(f.id));
  },
  done: (ring, ctrl) => {
    suppressClick = true; setTimeout(() => (suppressClick = false), 300);
    closeUnitMenu();
    const play = mode === 'play', may = new Set(play ? [...session!.cmd] : movable().map((f) => f.id)), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const seen = map.queryRenderedFeatures([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { layers: ['sym'] }).filter((f) => { const p = map.project((f.geometry as GeoJSON.Point).coordinates as LngLat); return inside([p.x, p.y], ring); });
    const ids = [...new Set(seen.flatMap((f) => membersOf(f.properties!.fid as string)))].filter((id) => may.has(id));
    if (!ids.length) { toast(t('pickNone')); return renderQuick(); }
    const all = [...new Set([...(ctrl || (play ? multiSelect : planMulti) ? (play ? gameSet : activeIds()) : []), ...ids])];
    if (play) selectUnits(all, false); else setActive(all);
    pickedNote(all.length);
  },
  held: (at) => { suppressClick = true; setTimeout(() => (suppressClick = false), 700); menuHere(at); },
});
/** Nupp „Vali ala“: järgmised klõpsud on ristküliku nurgad ka siis, kui klõps muidu annaks käsu. Teine vajutus loobub. */
function armPick() {
  const on = !picker.armed;
  if (on && mode === 'plan' && tool !== 'select') setTool('select');
  picker.cancel(); picker.armed = on;
  if (on) { if (mode === 'play') aim = 'move'; toast(t('pickAreaH')); }
  renderQuick();
}

/** Ring aktiivsete üksuste ümber (dirring.ts): liikumis- ja vaatlemissuund. */
const dirRing = new DirRing(map, (kind, to, add) => (mode === 'play' ? ringOrder(kind, to, add) : ringPlan(kind, to, add)));
const degrees = (from: LngLat, to: LngLat) => (milsRad(milsTo((to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180), from[1] - to[1])) * 180) / Math.PI;
function ringState(): RingState | null {
  if (!canPick()) return null;
  const look = (m: number | undefined, other: number) => (m === undefined ? other : (milsRad(m) * 180) / Math.PI);
  if (mode === 'play') {
    const sel = selectedUnits(), b = session!.scenario.bbox;
    if (!sel.length || man) return null;
    const pts = sel.map((u) => toLngLat(b, u.x, u.y)), i = sel.findIndex((u) => u.path?.length || u.route?.length), end = i < 0 ? null : sel[i].route?.at(-1) ?? sel[i].path!.at(-1)!;
    const move = end ? degrees(pts[i], toLngLat(b, end[0], end[1])) : sel[0].side === 'b' ? 90 : 270;
    return { pts, move, look: look(sel.find((u) => u.watch !== undefined)?.watch, move) };
  }
  const ids = new Set(activeIds()), list = movable().filter((f) => ids.has(f.id)), go = list.find((f) => f.route.length);
  if (!list.length) return null;
  const move = go ? degrees(go.pos, go.route.at(-1)!) : affSide(list[0].aff) === 'b' ? 90 : 270;
  return { pts: list.map((f) => f.pos), move, look: look(list.find((f) => f.watch !== undefined)?.watch, move) };
}
/** Mängus: liikumiskäsk sama paigutusega või vaatlussuund, kõigil üksustel sama. */
function ringOrder(kind: RingKind, ll: LngLat, add: boolean) {
  const sel = selectedUnits(), to = toLocal(session!.scenario.bbox, ll[0], ll[1]);
  if (!sel.length) return;
  if (kind === 'move') return moveAll(sel, to, add);
  for (const [u, p] of keepShape(sel, to)) session!.order({ kind: 'look', unitId: u.id, to: p });
}
/** Planeerimisel: marsruut sama paigutusega või vaatlussuund. */
function ringPlan(kind: RingKind, ll: LngLat, add: boolean) {
  if (kind === 'look') return face('watch', ll);
  const ids = new Set(activeIds()), b = store.plan.area?.bbox, o = b ?? [0, 0, 0, 0];
  const list = movable().filter((f) => ids.has(f.id)).map((f) => ({ id: f.id, x: f.pos[0] - o[0], y: f.pos[1] - o[1] }));
  if (!list.length) return;
  const ring = store.plan.area?.ring?.map((c): Pt => [c[0] - o[0], c[1] - o[1]]);
  const ends = new Map(keepShape(list, [ll[0] - o[0], ll[1] - o[1]], b && { width: b[2] - b[0], height: b[3] - b[1], ring }).map(([u, p]) => [u.id, [p[0] + o[0], p[1] + o[1]] as LngLat]));
  store.change((p) => { for (const f of p.features) if (f.kind === 'symbol' && ends.has(f.id)) f.route = [...(add ? f.route : []), ends.get(f.id)!]; });
}

// Kaardi liigutamine käib teisiti kui varem: vihje jääb kaardile, kuni kasutaja selle sulgeb.
if (!localStorage.getItem('tkm-maphint')) {
  const el = document.createElement('div');
  el.id = 'maphint';
  el.innerHTML = `<span>${esc(t(matchMedia('(pointer: coarse)').matches ? 'mapHintTouch' : 'mapHint'))}</span><button aria-label="${esc(t('close'))}">✕</button>`;
  el.querySelector('button')!.onclick = () => { el.remove(); try { localStorage.setItem('tkm-maphint', '1'); } catch { /* */ } };
  $('map').append(el);
}

/** Lohistamise algus hiire või sõrmega. Sõrmega liigub ainult juba valitud märk, et kaardi nihutamine üksusi ei liigutaks. */
function startDrag(e: MapMouseEvent | MapTouchEvent, touch = false) {
  // parem nupp avab menüü ega lohista; pika vajutuse järel saadab brauser ka hiire vajutuse, mis menüüd sulgeda ei tohi
  if (!touch && ((e.originalEvent as MouseEvent).button || suppressClick)) return;
  if (mode === 'plan') closeUnitMenu();
  downSel = selected;
  if (picker.busy || picker.panning || mode !== 'plan' || (tool !== 'select' && tool !== 'route')) return;
  const r = touch ? 16 : 6, at: LngLat = [e.lngLat.lng, e.lngLat.lat];
  const hs = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['handles'] });
  const h = hs.find((x) => x.properties!.mi === undefined) ?? hs[0];
  let target: Omit<NonNullable<typeof drag>, 'px'> | null = null;
  // täppide vahelt haarates liigub ala terve serv; seal olev märk on enne
  const side = !h && areaSel && canArea() && !hit(e as MapMouseEvent, ['sym']) ? edgeAt(store.plan.area!, e.point, (c) => map.project(c), r) : null;
  if (h?.properties!.ah || side) {
    if (!canArea()) return;
    e.preventDefault();
    const { bbox, ring } = store.plan.area!;
    areaDrag = { h: side ?? (h.properties!.ah as AreaHandle), moved: false, start: { bbox, ring }, from: at, px: { x: e.point.x, y: e.point.y } };
    return map.dragPan.disable() as unknown as void;
  }
  if (h) {
    const q = h.properties!, fid = q.fid as string, f = store.find(fid);
    if (!f || !canPlace(store.plan, f)) return;
    if (f.kind === 'graphic' && q.vi !== undefined) target = { kind: 'vertex', fid, idx: +q.vi, moved: false, start: at, orig: f.coords[+q.vi] };
    // täpp joone keskel: lohistamisel tekib sinna uus punkt ja nool paindub
    if (f.kind === 'graphic' && q.mi !== undefined) target = { kind: 'vertex', fid, idx: +q.mi, moved: false, start: at, orig: (h.geometry as GeoJSON.Point).coordinates as LngLat, add: true };
    if (f.kind === 'symbol' && q.ri !== undefined) target = { kind: 'route', fid, idx: +q.ri, moved: false, start: at, orig: f.route[+q.ri] };
  } else if (tool === 'select') {
    // sõrmega liigub ainult juba valitud sihtmärk, nagu üksusedki
    const mark = ownFire(fireHit(e, touch ? 20 : 14));
    const fid = hit(e as MapMouseEvent, ['sym']);
    // koondatud rühma või kompanii märk: lohistades liiguvad kõik selle üksused, aktiivse märgi juures kõik aktiivsed
    const whole = !mark && fid && mergedMembers.has(fid) ? movable().filter((x) => membersOf(fid).includes(x.id)) : [];
    if (whole.length) {
      const act = new Set(activeIds()), on = whole.some((x) => act.has(x.id));
      if (touch && !on) return;
      target = { kind: 'sym', fid: whole[0].id, idx: 0, moved: false, start: at, orig: whole[0].pos, group: new Map((on ? movable().filter((x) => act.has(x.id) || whole.includes(x)) : whole).map((x) => [x.id, x.pos])) };
    }
    const f = mark ? undefined : store.find(fid);
    if (f?.kind === 'symbol' && canPlace(store.plan, f) && (!touch || fid === selected || active.has(f.id))) {
      const ids = activeIds();
      target = { kind: 'sym', fid: f.id, idx: 0, moved: false, start: at, orig: f.pos, ...(ids.length > 1 && ids.includes(f.id) ? { group: new Map(movable().filter((x) => ids.includes(x.id)).map((x) => [x.id, x.pos])) } : {}) };
    }
    if (mark && (!touch || mark.id === selFire)) target = { kind: 'fire', fid: mark.id, idx: 0, moved: false, start: at, orig: mark.to };
  }
  if (!target) return;
  e.preventDefault();
  drag = { ...target, px: { x: e.point.x, y: e.point.y } };
  map.dragPan.disable();
}
function moveDrag(e: MapMouseEvent | MapTouchEvent) {
  cursor = [e.lngLat.lng, e.lngLat.lat];
  if (areaDrag) {
    const a = areaDrag;
    if (!a.moved && !farEnough(a.px, e.point)) return;
    a.moved = true;
    areaBox = dragArea(a.start, a.h, a.from, cursor) ?? areaBox;
    return renderPlanMap();
  }
  if (drag) {
    const d = drag;
    if (!d.moved) { if (!farEnough(d.px, e.point)) return; store.checkpoint(); d.moved = true; }
    const np: LngLat = [d.orig[0] + cursor[0] - d.start[0], d.orig[1] + cursor[1] - d.start[1]];
    if (d.kind === 'fire') {
      store.live((p) => { const f = p.briefs[tiers().edit]?.fires.find((x) => x.id === d.fid); if (f) f.to = np; });
      return;
    }
    if (d.group) {
      // terve rühm liigub korraga ja jääb mängualale: serva jõudnud üksus peatab ka teised
      const b = store.plan.area?.bbox, from = [...d.group.values()], lim = (i: 0 | 1, v: number) => (!b ? v : Math.max(Math.min(0, b[i] - Math.min(...from.map((c) => c[i]))), Math.min(Math.max(0, b[i + 2] - Math.max(...from.map((c) => c[i]))), v)));
      const dx = lim(0, cursor[0] - d.start[0]), dy = lim(1, cursor[1] - d.start[1]);
      const by = slide(store.plan.area?.ring, from, dx, dy);
      store.live((p) => { for (const x of p.features) { const o = x.kind === 'symbol' && d.group!.get(x.id); if (o) (x as SymbolFeature).pos = tomClamp(x.id, [o[0] + by[0], o[1] + by[1]]); } });
      return;
    }
    store.live((p) => {
      const f = p.features.find((x) => x.id === d.fid);
      if (!f) return;
      if (d.kind === 'sym' && f.kind === 'symbol') f.pos = tomClamp(f.id, np);
      if (d.kind === 'vertex' && f.kind === 'graphic') { if (d.add) { f.coords.splice(d.idx, 0, np); d.add = false; } else f.coords[d.idx] = np; }
      if (d.kind === 'route' && f.kind === 'symbol') f.route[d.idx] = np;
    });
    return;
  }
  if (draft.length || tool === 'route') renderDraft();
}
function endDrag() {
  if (areaDrag) {
    const { moved, h } = areaDrag;
    areaDrag = null; map.dragPan.enable();
    if (moved) { suppressClick = true; setTimeout(() => (suppressClick = false), 300); }
    // maastik loetakse uuesti alles siis, kui serv on paigas
    if (moved && areaBox) void saveArea(settleArea(areaBox, h, (c) => map.project(c)));
    return;
  }
  if (!drag) return;
  const d = drag;
  if (d.moved) { suppressClick = true; setTimeout(() => (suppressClick = false), 300); }
  // naabri peale lohistatud punkt kaob
  const f = store.find(d.fid);
  if (d.moved && d.kind === 'vertex' && f?.kind === 'graphic' && mergesWith(f, d.idx, (c) => map.project(c))) store.live(() => f.coords.splice(d.idx, 1));
  drag = null;
  map.dragPan.enable();
  // liigutamata vajutus on klõps: valiku teeb klõpsu kuulaja, muidu kaoksid Ctrl-klõpsu ajal juba aktiivsed üksused
  if (!d.moved) return;
  if (d.kind === 'fire') return selectFire(d.fid);
  selected = d.fid;
  if (d.group) active = new Set(d.group.keys());
  // rivistus sõltub maastikust: uues kohas tehakse see uuesti
  if (d.moved && d.group && lastForm?.key === groupKey([...d.group.keys()])) formUp([...d.group.keys()], lastForm.kind, false);
  renderLeft(); renderPlanMap();
}
map.on('mousedown', (e) => startDrag(e));
map.on('mousemove', (e) => { moveDrag(e); drawCompass(); });
map.on('rotate', drawCompass);
map.on('mouseup', endDrag);
map.on('touchstart', (e) => { if (e.points.length === 1) startDrag(e, true); });
map.on('touchmove', (e) => { if (drag || areaDrag) moveDrag(e); });
for (const ev of ['touchend', 'touchcancel'] as const) map.on(ev, endDrag);

map.on('click', (e) => {
  if (suppressClick) { suppressClick = false; return; }
  if (picker.dragged(e.originalEvent)) return;
  const ll: LngLat = [e.lngLat.lng, e.lngLat.lat];
  if (lookPicking) return lookFrom(ll);
  // ristküliku teine nurk, ka siis, kui see langeb ikoonile
  if ((picker.waiting || picker.armed) && canPick()) { closeUnitMenu(); picker.click(ll, e.point, adding(e.originalEvent)); return renderQuick(); }
  if (mode === 'play') return playClick(e, ll);
  if (tool === 'area') return void areaClick(ll);
  if (sitPut) return putSpare(ll);
  if (dirAim) return aimAt(ll);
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
  closeUnitMenu();
  // tuleülesande sihtmärk; mitme üksuse valimise ajal klõps sihtmärke ei vali
  const mark = tool === 'select' && !planMulti && !e.originalEvent.ctrlKey && !e.originalEvent.metaKey ? fireHit(e) : null;
  if (mark) return selectFire(mark);
  selFire = null;
  if (tool === 'select') {
    const id = hit(e), was = activeIds(), add = planMulti || adding(e.originalEvent);
    areaSel = false;
    // koondatud rühma või kompanii märk teeb aktiivseks kõik selle üksused
    const whole = id && mergedMembers.has(id) ? movable().filter((f) => membersOf(id).includes(f.id)).map((f) => f.id) : [];
    if (whole.length) {
      const on = whole.every((x) => was.includes(x));
      setActive(!add ? whole : on ? was.filter((x) => !whole.includes(x)) : [...new Set([...was, ...whole])]);
      return pickedNote(activeIds().length);
    }
    // klõps ikoonil valib ainult selle; Ctrl all hoides lisab valikule või võtab sealt ära
    const own = id ? movable().find((f) => f.id === id) : undefined;
    if (own) {
      if (affSide(own.aff)) activateCol(affSide(own.aff)!);
      setActive(!add ? [own.id] : was.includes(own.id) ? was.filter((x) => x !== own.id) : [...was, own.id]);
      return pickedNote(activeIds().length);
    }
    // tühi koht: valik kaob (Ctrl jätab alles) ja sinna tuleb ristküliku esimene nurk
    if (!id) {
      if (selected && (!add || !was.includes(selected))) setActive(add ? was : []);
      // klõps mänguala joonel toob nähtavale käepidemed, nagu vastutusalal; klõps mujal peidab need
      areaSel = canArea() && map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['area-line'] }).length > 0;
      renderPlanMap(); renderLeft(); renderRight();
      if (areaSel) return;
      return canPick() && movable().length ? picker.click(ll, e.point, add) : undefined;
    }
    selected = id; active = new Set(id ? [id] : []);
    // mängu juhil läheb kirjutamine selle poole menüüsse, kelle märgi ta valis
    const f = store.find(selected), s = f?.kind === 'symbol' ? affSide(f.aff) : null;
    if (s) activateCol(s);
    renderPlanMap(); renderLeft(); renderRight(); if (selected) openUnitMenu(selected, e.point.x, e.point.y); return; }
  if (tool === 'delete') {
    const fid = hit(e);
    const f = store.find(fid);
    if (f && !canChange(store.plan, f)) return toast(t(lockedText(f)));
    if (fid) store.change((p) => (p.features = p.features.filter((x) => x.id !== fid)));
    return;
  }
  if (tool === 'force') return placeForce(ll);
  if (tool === 'symbol' && gal.tab === 'nato') {
    if (!gal.app6) return toast(t('pickSymbol'));
    const f: SymbolFeature = {
      id: uid(), kind: 'symbol', layer: store.plan.activeLayer, key: 'nato', app6: gal.app6, aff: estAff() ?? gal.aff, ...estSym(estAff() ?? gal.aff), echelon: gal.echelon, hq: false,
      pos: ll, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free',
    };
    const gt = gameTypeOf(f);
    if (gt) f.roster = [...(entry(GAME_KEY[gt]).roster ?? [])];
    selected = f.id;
    store.change((p) => p.features.push(f));
    countUse(settings.used, f.app6?.slice(0, 8) ?? f.key, f.aff); saveSettings(settings);
    return;
  }
  if (tool === 'symbol') {
    const e2 = entry(gal.key);
    const f: SymbolFeature = {
      id: uid(), kind: 'symbol', layer: store.plan.activeLayer, key: gal.key, aff: estAff() ?? gal.aff, ...estSym(estAff() ?? gal.aff), echelon: upNode ? gal.echelon : e2.echelon ?? gal.echelon, hq: false,
      pos: ll, designation: upNode?.name.slice(0, 30) ?? '', higher: orgNodes().find((n) => n.id === upNode?.parent)?.name.slice(0, 30) ?? '', info: '', roster: [...(e2.roster ?? [])], route: [], roe: 'free',
    };
    selected = f.id;
    store.change((p) => p.features.push(f));
    countUse(settings.used, f.app6?.slice(0, 8) ?? f.key, f.aff); saveSettings(settings);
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
/** Paremklõps või pikk vajutus: menüü märgile, aktiivsetele üksustele või etapile. */
function menuHere(at: { x: number; y: number }) {
  if (picker.waiting || picker.armed) { picker.cancel(); return renderQuick(); }
  const fid = hit({ point: at }, mode === 'play' ? ['sym'] : HIT_LAYERS), own = fid ? hit({ point: at }, ['sym']) ?? fid : null;
  if (own && mode === 'plan' && !mergedMembers.has(own) && !activeIds().includes(own)) { selected = own; active = new Set([own]); renderPlanMap(); renderLeft(); renderRight(); }
  // joonise kohal, aga üksused on aktiivsed: menüü käib üksuste kohta
  openUnitMenu(own, at.x, at.y);
}
map.on('contextmenu', (e) => { e.preventDefault(); if (!picker.busy && !picker.panning && (mode === 'play' || tool === 'select')) menuHere(e.point); });
map.on('movestart', () => closeUnitMenu());
let longPress = 0;
map.on('touchstart', (e) => {
  clearTimeout(longPress);
  if ((mode === 'plan' && tool !== 'select') || e.points.length > 1 || picker.busy) return;
  const { x, y } = e.point;
  longPress = window.setTimeout(() => {
    const fid = hit(e as unknown as MapMouseEvent, ['sym']);
    if (fid) { suppressClick = true; setTimeout(() => (suppressClick = false), 700); endDrag(); menuHere({ x, y }); }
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
  else if (tool === 'select') {
    // topeltklõps tipul võtab selle ära
    const h = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['handles'] }).find((x) => x.properties!.vi !== undefined);
    const f = store.find(h?.properties!.fid ?? null), i = +(h?.properties!.vi ?? -1);
    if (h && f?.kind === 'graphic' && canPlace(store.plan, f) && canDrop(f, i)) { closeUnitMenu(); store.change((p) => (p.features.find((x) => x.id === f.id) as GraphicFeature).coords.splice(i, 1)); }
  }
});

/** Poole mängija pandud vastase üksus on alati oletus; päris vastase paneb enda plaanis kaardile osa K. */
const estSym = (aff: Aff) => {
  if (drawUpSym) return { ...(drawEstSym ? { est: planSide() } : {}), ...upFields() };
  if (drawEstSym) return { est: planSide() };
  const e = estimated(aff, sideNow(store.plan));
  if (e.est) {
    if (!settings.estMap) { settings.estMap = true; saveSettings(settings); }
    toast(t('estPlaced'));
  }
  return e;
};
const estAff = (): Aff | null => (drawEstSym ? foeAff(planSide()) : drawUpSym ? ownAff(planSide()) : null);

function finishDraft() {
  if (!tool.startsWith('g:')) return;
  const g = tool.slice(2) as GraphicType;
  if (draft.length < minPoints(g)) { draft = []; renderDraft(); return; }
  const f: GraphicFeature = { id: uid(), kind: 'graphic', layer: store.plan.activeLayer, gtype: g, color: drawFoe ? otherSide(planSide()) : !drawUp && (g === 'objective' || (g === 'minefield' && !store.plan.op)) ? 'k' : planSide(), label: drawLabel && `${drawLabel} ${1 + store.plan.features.filter((x) => x.kind === 'graphic' && x.label.startsWith(`${drawLabel} `)).length}`, coords: draft, ...(drawUp ? upFields() : {}), ...(g === 'phase' && drawWhen ? { when: drawWhen } : {}) };
  // vastase löök on selle poole hinnang, kelle plaani joonistatakse (ka mängu juhil): vastase poolele seda ei saadeta
  if (drawFoe) f.est = planSide();
  // varitsuse juures on üksuse nimi ja suurus
  if (g === 't_ambush' && !f.label) f.label = tagNear(orgNodes(), store.plan.features.filter((x): x is SymbolFeature => x.kind === 'symbol' && x.aff === (planSide() === 'b' ? 'F' : 'H')), draft[0], selected);
  const at = map.project(draft[draft.length - 1]);
  draft = [];
  selected = f.id;
 
  store.change((p) => p.features.push(f));
  // nime saab kirjutada kohe
  openUnitMenu(f.id, at.x, at.y);
  if (g === 'text') document.querySelector<HTMLInputElement>('#umName')?.focus();
}

// tühik paneb mängu pausile lahti lastes: hoides ja vasaku nupuga vedades nihutab see kaarti
window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !picker.spaceDown) return;
  e.preventDefault();
  if (!picker.spaceKey(false) && mode === 'play' && session?.isHost) session.control({ paused: !state?.paused });
});
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.code === 'Space') { e.preventDefault(); picker.spaceKey(true); return; }
  if (e.key === 'Escape' && (picker.armed || picker.busy || picker.waiting)) { picker.cancel(); return renderQuick(); }
  if (e.key === 'Escape' && dirRing.cancel()) return;
  if (e.key === 'Escape' && lookPicking) { lookPicking = false; return; }
  if (mode === 'play') {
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
  else if (e.key === 'Escape') { closeUnitMenu(); draft = []; drawEstSym = false; drawUpSym = null; upNode = null; dirAim = null; planMulti = false; missionAim = null; const had = tool === 'force'; tool = 'select'; tacticPick = null; fly = null; placing = null; renderLeft(); renderFlyout(); renderDraft(); if (had) renderRight(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    const id = selected, f = store.find(id);
    if (f && !canChange(store.plan, f)) return toast(t(lockedText(f)));
    selected = null;
    store.change((p) => (p.features = p.features.filter((f) => f.id !== id)));
  }
});

// kaarti liigutades vahetub, milline üksus on ekraani keskel ja üksikvõitlejateni lahti
map.on('moveend', () => { if (map.getZoom() >= Math.min(...settings.levels.filter((l) => l.enabled).map((l) => l.minZoom))) { renderPlanMap(); renderGame(); } });
map.on('zoom', () => {
  const z = $('zoomNow');
  if (z) z.textContent = xText(zoomToX(map.getZoom()));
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
    const p = validatePlan(JSON.parse(await file.text()));
    if (!(await settle('open'))) return;
    setServerPlan(null);
    selected = null;
    store.reset(p);
    const b = store.plan.area?.bbox;
    if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40 });
  } catch (err) { toast((err as Error).message); }
};
// ---------------------------------------------------------------- plaanid serveris (konto all)
interface PlanMeta { id: number; name: string; updated: number; size: number; shared: boolean }
interface PublicPlan { id: number; name: string; updated: number; by: string; copy: number | null }
/** Millise serveris oleva plaaniga praegune plaan seotud on (salvestamine kirjutab selle üle). */
let serverPlanId: number | null = Number(localStorage.getItem('tkm-plan-srv')) || null;
/** Avatud plaani salvestuse aeg: server ei kirjuta üle seisu, mis on vahepeal mujal salvestatud. */
let planRev: number | null = Number(localStorage.getItem('tkm-plan-rev')) || null;
/** Linnuke „Avalik“: avatud plaani praegune olek, salvestamata plaanil see, kuidas esimene kord salvestatakse. Vaikimisi privaatne. */
let planShared = localStorage.getItem('tkm-plan-shared') === '1';
function setShared(on: boolean) { planShared = on; if (on) localStorage.setItem('tkm-plan-shared', '1'); else localStorage.removeItem('tkm-plan-shared'); drafts.touch(); }
function setServerPlan(id: number | null, rev: number | null = null, shared = false) {
  setShared(shared);
  serverPlanId = id; planRev = rev;
  if (rev) localStorage.setItem('tkm-plan-rev', String(rev)); else localStorage.removeItem('tkm-plan-rev');
  queueSaved();
  drafts.touch();
  if (id) localStorage.setItem('tkm-plan-srv', String(id)); else localStorage.removeItem('tkm-plan-srv');
}
async function saveToServer(asNew: boolean, shared = false): Promise<boolean> {
  try {
    const p = structuredClone(store.plan), id = asNew ? null : serverPlanId;
    const r = await api<{ plan: PlanMeta }>('/api/plans/save', { id, ...(id ? { rev: planRev } : { shared }), name: p.name || t('newPlan'), data: p });
    setServerPlan(r.plan.id, r.plan.updated, r.plan.shared);
    // salvestamise ajal tehtud muudatus jääb salvestamata
    markSaved('plan', p, r.plan.id, r.plan.updated);
    renderSaved(); renderRight();
    toast(`${t('srvSaved')} ${t(r.plan.shared ? 'shOnH' : 'shOffH')}`);
    return true;
  } catch (e) {
    // plaan kustutati vahepeal serverist: salvestame uuena
    if ((e as Error).message === 'noPlan' && !asNew) return saveToServer(true, planShared);
    toast(errText(e));
    return false;
  }
}
/** Teeb serveris oleva plaani avalikuks või privaatseks. */
async function sharePlan(id: number, shared: boolean): Promise<boolean> {
  try { await api('/api/plans/share', { id, shared }); } catch (e) { toast(errText(e)); return false; }
  if (id === serverPlanId) setShared(shared);
  toast(t(shared ? 'shOnH' : 'shOffH'));
  renderRight();
  return true;
}
/** Paneb serverist tulnud plaani redaktorisse. */
function openPlan(meta: PlanMeta & { data: unknown }) {
  setServerPlan(meta.id, meta.updated, meta.shared);
  selected = null;
  const p = validatePlan(meta.data);
  markSaved('plan', p, meta.id, meta.updated);
  store.reset(p);
  const bb = p.area?.bbox;
  if (bb) map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 40 });
}
/** Oma plaan serverist redaktorisse. false = kasutaja jäi praeguse plaani juurde. */
async function openMine(id: number): Promise<boolean> {
  const r = await api<{ plan: PlanMeta & { data: unknown } }>('/api/plans/get', { id });
  if (!(await settle('open'))) return false;
  openPlan(r.plan);
  return true;
}
/** Teise kasutaja avalikust plaanist tehakse oma koopia ja avatakse see. */
async function openShared(id: number, fresh = false): Promise<boolean> {
  if (!(await settle('open'))) return false;
  const r = await api<{ plan: PlanMeta & { data: unknown }; created: boolean }>('/api/plans/copy', { id, fresh, role: currentRole() });
  // koopia ei võta kaasa looja planeerimise kella
  openPlan(r.created ? { ...r.plan, data: { ...(r.plan.data as object), prep: undefined } } : r.plan);
  toast(t(r.created ? 'shCopied' : 'shOpened').replace('{n}', r.plan.name));
  return true;
}
/** Küsib nime. null = kasutaja loobus. */
function askName(title: string, text: string, name: string, go: string): Promise<string | null> {
  return new Promise((done) => {
    const dlg = dialog(`<h2>${esc(title)}</h2>${text ? `<p class="small">${esc(text)}</p>` : ''}<label for="askName">${esc(t('nmNew'))}</label><input id="askName" maxlength="80" value="${esc(name)}"><div class="ask"><button data-ok class="on">${esc(go)}</button><button data-x>${esc(t('svBack'))}</button></div>`);
    const input = dlg.querySelector<HTMLInputElement>('#askName')!;
    let got: string | null = null;
    const ok = () => { if (!input.value.trim()) return toast(t('err_noName')); got = input.value.trim(); dlg.close(); };
    dlg.querySelector<HTMLElement>('[data-ok]')!.onclick = ok;
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    dlg.addEventListener('close', () => done(got));
    input.focus(); input.select();
  });
}
/** Salvestatud plaani uus nimi. Kui plaan on lahti, muutub nimi ka siin ja salvestamata muudatused jäävad alles. */
async function renamePlan(p: PlanMeta): Promise<boolean> {
  const name = await askName(t('nmRenT').replace('{n}', p.name), '', p.name, t('nmRename'));
  if (!name || name === p.name) return false;
  try {
    const { plan } = await api<{ plan: PlanMeta }>('/api/plans/rename', { id: p.id, name });
    if (serverPlanId === p.id) {
      store.rename([p.name, store.plan.name], plan.name, (x) => renamed(x, p.id, plan.name, plan.updated));
      setServerPlan(plan.id, plan.updated, plan.shared);
      renderTop(); renderSaved(); renderRight();
    }
    toast(t('nmRenamed').replace('{n}', plan.name));
    return true;
  } catch (e) { toast(errText(e)); return false; }
}
/** Koopia salvestatud plaanist. Redaktoris olev plaan jääb lahti. */
async function copyPlan(p: PlanMeta, taken: string[]): Promise<boolean> {
  const name = await askName(t('nmCopyT').replace('{n}', p.name), t('nmCopyH'), freeName(p.name, taken), t('nmCopyGo'));
  if (!name) return false;
  try { const { plan } = await api<{ plan: PlanMeta }>('/api/plans/duplicate', { id: p.id, name }); toast(t('nmCopied').replace('{n}', plan.name)); return true; } catch (e) { toast(errText(e)); return false; }
}
/**
 * Mängu algne plaan uueks nimega plaaniks, mis avatakse redaktoris: sellega saab uute mängijatega uue mängu teha. Mäng ise ei muutu.
 * Kumba poolt kasutaja näha tohib, otsustab server mängu avamisel (`load`).
 */
async function planFromGame(name: string, load: () => Promise<{ plan: Plan; hidden?: boolean }>): Promise<boolean> {
  const as = await askName(t('nmPlanT').replace('{n}', name), t('nmPlanH'), name, t('nmPlan'));
  if (!as || !(await settle('open'))) return false;
  try {
    const { plan, hidden } = await load(), { op: _op, prep: _prep, ...rest } = plan;
    const data = { ...rest, name: as, layers: plan.layers.map(({ owner: _owner, ...l }) => l) };
    const r = await api<{ plan: PlanMeta }>('/api/plans/save', { id: null, shared: false, name: as, data });
    openPlan({ ...r.plan, data: { ...data, name: r.plan.name } });
    toast(t(hidden ? 'planAgainHid' : 'nmPlanDone').replace('{n}', r.plan.name));
    return true;
  } catch (e) { toast(errText(e)); return false; }
}
async function showPlans() {
  let plans: PlanMeta[], publics: PublicPlan[];
  try { ({ plans, publics } = await api<{ plans: PlanMeta[]; publics: PublicPlan[] }>('/api/plans')); } catch (e) { return toast(errText(e)); }
  const dlg = document.createElement('dialog');
  dlg.className = 'plans';
  const when = (ms: number) => new Date(ms).toLocaleString(lang() === 'en' ? 'en-GB' : 'et-EE', { dateStyle: 'short', timeStyle: 'short' });
  dlg.innerHTML = `<h2>${esc(t('srvList'))}</h2>
    <p class="small">${esc(t('srvHelp'))}</p>
    ${plans.length ? `<table class="mine">${plans.map((p) => `<tr class="${p.id === serverPlanId ? 'cur' : ''}"><td>${esc(p.name)}</td><td class="small">${esc(when(p.updated))}</td>
      <td><label class="chk small"><input type="checkbox" data-psh="${p.id}" ${p.shared ? 'checked' : ''}>${esc(t('shPublic'))}</label></td><td><button data-po="${p.id}">${esc(t('openBtn'))}</button> <button data-pn="${p.id}">${esc(t('nmRename'))}</button> <button data-pc="${p.id}">${esc(t('nmCopy'))}</button> <button data-pd="${p.id}">${esc(t('del'))}</button></td></tr>`).join('')}</table>`
      : `<p>${esc(t('srvEmpty'))}</p>`}
    <h3>${esc(t('shTitle'))}</h3><p class="small">${esc(t('shHelp'))}</p>
    ${publics.length ? `<table class="pub">${publics.map((p) => `<tr><td>${esc(p.name)}<br><span class="small">${esc(p.by)}</span></td><td class="small">${esc(when(p.updated))}</td>
      <td><button data-pp="${p.id}">${esc(t(p.copy ? 'shMine' : 'openBtn'))}</button>${p.copy ? ` <button data-pp="${p.id}" data-fresh="1">${esc(t('shFresh'))}</button>` : ''}</td></tr>`).join('')}</table>` : `<p>${esc(t('shEmpty'))}</p>`}
    ${store.plan.op ? '' : `<label class="chk"><input type="checkbox" id="pNewSh">${esc(t('shPublicL'))}</label>`}
    <div class="row"><button id="pSaveNew">${esc(t('srvSaveNew'))}</button><button id="pClose" class="on">${esc(t('close'))}</button></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  dlg.querySelector<HTMLElement>('#pClose')!.onclick = () => dlg.close();
  dlg.querySelector<HTMLElement>('#pSaveNew')!.onclick = async () => { await saveToServer(true, !!dlg.querySelector<HTMLInputElement>('#pNewSh')?.checked); dlg.close(); };
  dlg.querySelectorAll<HTMLInputElement>('[data-psh]').forEach((b) => (b.onchange = async () => { if (!(await sharePlan(+b.dataset.psh!, b.checked))) b.checked = !b.checked; }));
  dlg.querySelectorAll<HTMLElement>('[data-pp]').forEach((b) => (b.onclick = async () => { try { if (await openShared(+b.dataset.pp!, !!b.dataset.fresh)) dlg.close(); } catch (e) { toast(errText(e)); } }));
  dlg.querySelectorAll<HTMLElement>('[data-po]').forEach((b) => (b.onclick = async () => { try { if (await openMine(+b.dataset.po!)) dlg.close(); } catch (e) { toast(errText(e)); } }));
  const row = (id: string) => plans.find((p) => p.id === +id)!, again = (ok: boolean) => { if (ok) { dlg.close(); void showPlans(); } };
  dlg.querySelectorAll<HTMLElement>('[data-pn]').forEach((b) => (b.onclick = async () => again(await renamePlan(row(b.dataset.pn!)))));
  dlg.querySelectorAll<HTMLElement>('[data-pc]').forEach((b) => (b.onclick = async () => again(await copyPlan(row(b.dataset.pc!), plans.map((p) => p.name)))));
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
  // poolel, kes pole veel midagi salvestanud, on salvestuse aeg 0
  markSaved('op', p, id, p.op!.rev ?? 0);
  selected = null; placing = null; setServerPlan(null);
  store.reset(p);
  if (p.area) map.fitBounds([[p.area.bbox[0], p.area.bbox[1]], [p.area.bbox[2], p.area.bbox[3]]], { padding: 40 });
}

/** Salvestatud olukorrad: vali hetk, millest uuesti mängida. */
async function showSnaps() {
  let snaps: Snap[];
  try { ({ snaps } = await api<{ snaps: Snap[] }>('/api/snaps')); } catch (e) { return toast(errText(e)); }
  const dlg = dialog(`${snapsHtml(snaps, dateText, !!session, esc)}${closeRow()}`);
  dlg.classList.add('games');
  dlg.querySelectorAll<HTMLElement>('[data-so]').forEach((b) => (b.onclick = () => { dlg.close(); void startSnap(+b.dataset.so!); }));
  dlg.querySelectorAll<HTMLElement>('[data-sd]').forEach((b) => (b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); return; }
    try { await api('/api/snaps/delete', { id: +b.dataset.sd! }); dlg.close(); void showSnaps(); } catch (e) { toast(errText(e)); }
  }));
}

/** Viimati eelvaates olnud valmis mäng ja mängitud mäng. */
let pickedOp = '', pickedRes = '';
/** Mänguala ja üksuste algkohad serverist. Server jätab välja selle, mida kasutaja näha ei tohi. */
async function gamePreview(what: { op: number } | { code: string }): Promise<MiniData & { note?: string }> {
  try {
    const d = await api<MiniData & { sides: Side[] }>('/api/preview', { ...what, role: currentRole() });
    const n = (s: Side) => d.units.filter((u) => u[0] === s).length;
    return { ...d, note: d.sides.length ? d.sides.map((s) => `${t(s === 'b' ? 'sideB' : 'sideR')}: ${n(s)}`).join(', ') + ` (${t('glUnits')})` + (d.sides.length < 2 ? `. ${t('glHid')}` : '') : t('glNoSide') };
  } catch (e) { throw new Error(errText(e)); }
}
/** Tagasivõtmatu kustutamine: näitab nimesid ja küsib üle. */
const sureDelete = async (names: string[], text: string) => (await choose(t('glDelT').replace('{n}', String(names.length)), `${names.slice(0, 8).map((n) => `„${n}“`).join(', ')}${names.length > 8 ? ` +${names.length - 8}` : ''}. ${text}`, [['yes', t('del')]])) === 'yes';

async function showOps() {
  let ops: OpMeta[], open: OpenGame[];
  try { ({ ops, open } = await listOps()); } catch (e) { return toast(errText(e)); }
  const adm = currentRole()?.kind === 'admin', p = store.plan;
  const orgText = (o: OpMeta) => esc(t(o.org === 'same' ? 'gmOrgSame' : o.org === 'other' ? 'gmOrgOther' : 'gmOrgNone'));
  /** Mängu juht: kood, millega mängijad liituvad, on näha kohe valmis mängu juures, ka enne mängu käivitamist. */
  const codesHtml = (o: OpMeta) => {
    const wait = open.filter((g) => g.op === o.id && !g.started);
    return `<div class="opcode"><h4>${esc(t('joinCode'))}</h4>${wait.map((g) => `${joinCodeHtml(g.code, esc)}<p class="small">${esc(t('opWaits'))}: ${esc(t('sideB'))} ${g.b}, ${esc(t('sideR'))} ${g.r} · ${esc(t('ocUntil').replace('{d}', dateText(g.expires)))}</p><div class="acts"><button data-oj="${esc(g.code)}" class="on" ${session ? 'disabled' : ''}>${esc(t('ocEnter'))}</button></div>${watchBoxHtml(g.code, g.watch, esc)}`).join('')}
      <p class="small">${esc(t(wait.length ? 'ocHave' : 'ocNone'))}</p><div class="acts"><button data-ocode="${o.id}" class="${wait.length ? '' : 'on'}">${esc(t(wait.length ? 'ocNew' : 'ocMake'))}</button></div></div>`;
  };
  const card = (o: OpMeta) => `<h3>${esc(o.name)}</h3><p>${o.tom ? '<span class="tag">TOM</span> ' : ''}${adm ? `<span class="tag${o.shared ? '' : ' off'}">${esc(t(o.shared ? 'gmShared' : 'gmDraft'))}</span> ` : ''}<span class="small">${esc(dateText(o.updated))}</span></p>
    ${adm ? codesHtml(o) : ''}
    ${open.filter((g) => g.op === o.id && !(adm && !g.started)).map((g) => `<p class="small openg">${esc(t(g.started ? 'opRuns' : 'opWaits'))}: ${esc(t('sideB'))} ${g.ai === 'b' || g.ai === 'both' ? esc(t('resAi')) : g.b}, ${esc(t('sideR'))} ${g.ai === 'r' || g.ai === 'both' ? esc(t('resAi')) : g.r} <button data-oj="${esc(g.code)}" ${session ? 'disabled' : ''}>${esc(t('join'))} (${esc(g.code)})</button></p>${adm ? watchBoxHtml(g.code, g.watch, esc) : ''}`).join('')}
    ${o.about ? `<p class="about">${esc(o.about)}</p>` : ''}
    <div class="acts">${o.tom && !adm ? '' : `<button data-po="${o.id}" class="on">${esc(t('openBtn'))}</button>`}<button data-ng="${o.id}" ${session ? 'disabled' : ''}>${esc(t('startGame'))}</button>
      ${o.tom && !adm ? '' : `<button data-gp="${o.id}" ${session ? 'disabled' : ''}>${esc(t('nmPlan'))}</button>`}${adm ? `<button data-gr="${o.id}">${esc(t('nmRename'))}</button><button data-gc="${o.id}">${esc(t('nmCopy'))}</button>` : ''}
      ${adm ? `<button data-gs="${o.id}" data-on="${o.shared ? '' : '1'}">${esc(t(o.shared ? 'gmUnshare' : 'gmShare'))}</button><button data-pd="${o.id}">${esc(t('del'))}</button>` : ''}</div>
    ${adm ? `<details><summary class="small">${esc(t('gmEdit'))}</summary><label>${esc(t('gmName'))}</label><input data-gn maxlength="80" value="${esc(o.name)}"><label>${esc(t('gmAbout'))}</label><textarea data-gb rows="3" maxlength="1000">${esc(o.about)}</textarea>
      <div class="acts"><button data-gm="${o.id}">${esc(t('saveBtn'))}</button><button data-gf="${o.id}">${esc(t('gmFree'))}</button></div>
      <p class="small">${orgText(o)}</p><div class="acts">${o.org === 'other' ? `<button data-go="${o.id}">${esc(t('gmOrgUse'))}</button>` : ''}${o.org === 'same' ? '' : `<button data-gk="${o.id}">${esc(t('gmOrgKeep'))}</button>`}</div></details>` : ''}`;
  const live = (o: OpMeta) => open.filter((g) => g.op === o.id && (g.started || g.b + g.r + g.a)).map((g) => `<span class="tag">${esc(t(g.started ? 'opRuns' : 'opWaits'))}</span>`).join(' ');
  const dlg = dialog(`<h2>${esc(t('opsT'))}</h2><p class="small">${esc(t(adm ? 'gmHelpAdmin' : 'opsHelp'))}</p>
    ${adm ? `<details class="card" ${ops.length ? '' : 'open'}><summary><b>${esc(t('gmNew'))}</b></summary><label for="gmN">${esc(t('gmName'))}</label><input id="gmN" maxlength="80" value="${esc(p.name)}"><label for="gmA">${esc(t('gmAbout'))}</label><textarea id="gmA" rows="3" maxlength="1000"></textarea><div class="acts"><button id="gmAdd" class="on">${esc(t('gmCreate'))}</button></div></details>` : ''}
    ${ops.length ? '<div id="opList"></div>' : `<p>${esc(t('opsEmpty'))}</p>`}${presetsHtml(adm, !!session, esc)}${closeRow()}`);
  dlg.classList.add('games', 'wide');
  let root: HTMLElement = dlg;
  const all = (sel: string, fn: (b: HTMLElement) => void) => root.querySelectorAll<HTMLElement>(sel).forEach((b) => (b.onclick = () => fn(b)));
  const again = () => { dlg.close(); void showOps(); };
  const makeCode = async (id: number) => { try { await api('/api/ops/code', { id }); } catch (e) { toast(errText(e)); } };
  const post = async (path: string, body: object) => { try { const r = await api(path, body); if (r.nodes) setOrg(r.nodes); again(); } catch (e) { toast(errText(e)); } };
  // tagasivõtmatu tegevus küsib teist vajutust
  const sure = (b: HTMLElement) => { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = t('deleteSure'); return false; };
  dlg.querySelector<HTMLElement>('#gmAdd')?.addEventListener('click', async () => {
    const name = $<HTMLInputElement>('gmN').value.trim();
    if (!name) return toast(t('err_noName'));
    store.change((x) => (x.name = name));
    if (!(await saveOp(true, $<HTMLTextAreaElement>('gmA').value))) return;
    renderAll();
    // uus valmis mäng saab liitumiskoodi kohe ja on loendis ees
    const id = store.plan.op?.id;
    if (id) { pickedOp = String(id); await makeCode(id); }
    again();
  });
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
  const rows = ops.map((o) => ({ key: String(o.id), name: o.name, at: o.updated, del: adm, o, note: `${esc(dateText(o.updated))}${adm && !o.shared ? ` · ${esc(t('gmDraft'))}` : ''} ${live(o)}` }));
  const removeOps = async (list: typeof rows) => {
    if (!(await sureDelete(list.map((r) => r.name), t('glOpDelH')))) return;
    try {
      for (const r of list) {
        await api('/api/ops/delete', { id: r.o.id });
        if (store.plan.op?.id === r.o.id) store.live((x) => { delete x.op; });
      }
    } catch (e) { toast(errText(e)); }
    again();
  };
  const bind = (pane: HTMLElement) => {
    root = pane;
    all('[data-ng]', (b) => { const o = ops.find((x) => x.id === +b.dataset.ng!)!; dlg.close(); void openNewGame({ id: o.id, name: o.name, tom: !!o.tom }); });
    all('[data-ocode]', async (b) => { await makeCode(+b.dataset.ocode!); again(); });
    all('[data-wcode]', async (b) => { if (await setWatchCode(b)) again(); });
    all('[data-oj]', (b) => { dlg.close(); void joinAs(b.dataset.oj!); });
    all('[data-po]', async (b) => { try { if (!(await settle('open'))) return; await loadOp(+b.dataset.po!); dlg.close(); } catch (e) { toast(errText(e)); } });
    all('[data-gs]', (b) => void post('/api/ops/meta', { id: +b.dataset.gs!, shared: !!b.dataset.on }));
    all('[data-gk]', (b) => { if (sure(b)) void post('/api/ops/meta', { id: +b.dataset.gk!, org: true }); });
    all('[data-go]', (b) => { if (sure(b)) void post('/api/ops/org', { id: +b.dataset.go! }); });
    // poole valiku vabastamine: mängija saab siis näha ka teise poole plaani, seega küsitakse üle
    all('[data-gf]', async (b) => { if (!sure(b)) return; try { await api('/api/ops/free', { id: +b.dataset.gf! }); toast(t('gmFreed')); } catch (e) { toast(errText(e)); } });
    const named = (id: number, name: string) => {
      // avatud mängu nimi muutub ka plaanis, muidu paneks järgmine salvestus vana nime tagasi
      if (name && store.plan.op?.id === id) {
        const base = saveState(store.plan, null) === 'saved' ? baseOf(store.plan, null) : null;
        store.change((x) => { x.name = name; x.op!.name = name; });
        // nimi läheb serverisse kohe: ainult selle pärast ei ole algseis veel muudetud
        if (base) markSaved('op', store.plan, id, base.at);
      }
    };
    all('[data-gr]', async (b) => {
      const o = ops.find((x) => x.id === +b.dataset.gr!)!, name = await askName(t('nmRenT').replace('{n}', o.name), '', o.name, t('nmRename'));
      if (!name || name === o.name) return;
      named(o.id, name);
      void post('/api/ops/meta', { id: o.id, name });
    });
    all('[data-gc]', async (b) => {
      const o = ops.find((x) => x.id === +b.dataset.gc!)!, name = await askName(t('nmCopyT').replace('{n}', o.name), t('nmOpCopyH'), freeName(o.name, ops.map((x) => x.name)), t('nmCopyGo'));
      if (!name) return;
      try { pickedOp = String((await api<{ op: OpMeta }>('/api/ops/copy', { id: o.id, name })).op.id); again(); } catch (e) { toast(errText(e)); }
    });
    all('[data-gp]', async (b) => { const o = ops.find((x) => x.id === +b.dataset.gp!)!; if (await planFromGame(o.name, async () => { const plan = await openOp(o.id); return { plan, hidden: plan.op!.as !== 'a' }; })) dlg.close(); });
    all('[data-gm]', (b) => {
      const box = b.closest('details')!, id = +b.dataset.gm!, name = box.querySelector<HTMLInputElement>('[data-gn]')!.value.trim();
      named(id, name);
      void post('/api/ops/meta', { id, name, about: box.querySelector<HTMLTextAreaElement>('[data-gb]')!.value });
    });
    all('[data-pd]', (b) => void removeOps(rows.filter((r) => r.key === b.dataset.pd)));
  };
  if (ops.length) dlg.addEventListener('close', gameList(dlg.querySelector<HTMLElement>('#opList')!, {
    rows, esc, detail: (r) => card(r.o), bind, remove: (list) => void removeOps(list), map: (box) => miniMap(box, settings), picked: pickedOp, onPick: (k) => { pickedOp = k; },
    preview: (r) => gamePreview({ op: r.o.id }),
  }));
}

/** Salvestab oma kihi: admin algplaani, pool oma plaani. Tagastab, kas õnnestus. */
async function saveOp(asNew: boolean, about?: string): Promise<boolean> {
  const p = store.plan;
  if (!p.area) { toast(t('opNeedArea')); return false; }
  try {
    const was = structuredClone(p), { link, fresh } = asNew || p.op!.as === 'a' ? { link: await publishOp(p, asNew, about), fresh: false } : await saveSide(p);
    if (fresh) {
      const now = await openOp(link.id);
      markSaved('op', now, link.id, now.op!.rev!);
      store.reset(now);
      toast(t('opFresh'));
      return true;
    }
    markSaved('op', { ...was, op: link }, link.id, link.rev!);
    store.live((x) => { x.op = link; for (const l of x.layers) l.owner ??= 'a'; });
    toast(t('opSaved'));
    return true;
  } catch (e) { toast(errText(e)); return false; }
}

// --- Algseisu kaitse: üle kirjutatakse ainult kasutaja kinnitusel ja ekraanil on näha, mis on salvestatud ---

/** Viimati arvutatud seis; plaani sisu võrreldakse salvestatuga väikese viivitusega, et joonistamine ei aeglustuks. */
let savedNow: ReturnType<typeof saveState> | null = null, savedTimer = 0;
const savedKind = () => (store.draftFail ? 'bad' : (savedNow ??= saveState(store.plan, serverPlanId)));
function queueSaved() {
  clearTimeout(savedTimer);
  savedTimer = window.setTimeout(renderSaved, 300);
}
/** Uuendab ainult salvestuse teksti, et pooleli kirjutamine ei katkeks. */
function renderSaved() {
  savedNow = null;
  const chip = document.getElementById('saveNow'), info = document.getElementById('saveInfo');
  if (chip) { chip.className = `savenow ${savedKind()}`; chip.textContent = savedShort(); chip.title = savedText().join(' '); }
  if (info) { info.className = `saveinfo ${savedKind()}`; info.innerHTML = savedHtml(); }
}
const savedShort = () => {
  const k = savedKind();
  if (k === 'saved' || k === 'bad') return t(`sv_${k}`).replace('{t}', baseWhen());
  return drafts.status === 'clash' ? t('sv_clash') : drafts.at ? t('sv_draft').replace('{t}', timeText(drafts.at)) : t(`sv_${k}`);
};
const timeText = (ms: number) => new Date(ms).toLocaleTimeString('et-EE', { hour: '2-digit', minute: '2-digit' });
const baseWhen = () => { const b = baseOf(store.plan, serverPlanId); return b?.at ? dateText(b.at) : '–'; };
/** Mida muudetakse, mis on serveris ja mis ainult selles brauseris. */
function savedText(): string[] {
  const k = savedKind(), p = store.plan, name = p.op?.name ?? p.name;
  return [
    t(p.op ? 'svEditGame' : 'svEditPlan').replace('{n}', name),
    firstSave() ? t('svNoSide') : serverPlanId || p.op ? t('svBase').replace('{t}', baseWhen()) : t('svNoBase'),
    k === 'bad' ? t('svDraftBad') : k === 'saved' || (k === 'none' && p.op) ? t('svSame') : drafts.status === 'clash' ? t('drClashS') : drafts.at ? t('svDraftSrv').replace('{t}', timeText(drafts.at)) : t('svDraft').replace('{t}', store.draftAt ? timeText(store.draftAt) : t('svEarlier')),
  ];
}
const savedHtml = () => savedText().map((x) => `<p>${esc(x)}</p>`).join('') + (drafts.status === 'clash' ? `<button data-drpick>${esc(t('drPick'))}</button>` : '');
document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest?.('[data-drpick]')) void drafts.resolve(); });

// --- Mustand serveris (draft.ts): saatmine, võtmine teisest arvutist ja varasemad seisud ---

const draftLink = (): Link => ({ planId: serverPlanId, planRev, shared: planShared, bases: getBases() });
/** Ootab salvestust, aga mitte kauem kui 4 sekundit: aeglane ühendus ei tohi kasutajat kinni hoida. */
const soon = (p: Promise<boolean>) => Promise.race([p, new Promise<false>((r) => setTimeout(() => r(false), 4000))]);
const drafts = new DraftSync({
  plan: () => store.plan, link: draftLink, busy: () => store.temp || inTom(), changed: () => renderSaved(), renamed: () => void freshTitle(),
  take: (p, l) => {
    setBases(l?.bases);
    setServerPlan(l?.planId ?? null, l?.planRev ?? null, l?.shared ?? false);
    selected = null;
    store.reset(p);
    const b = p.area?.bbox;
    if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40 });
  },
  ask: (mine, server, at) => {
    const n = (p: Plan) => `„${p.name}“, ${p.features.length}`;
    return choose(t('drClashT'), t('drClashH').replace('{m}', n(mine)).replace('{s}', n(server)).replace('{t}', dateText(at)), [['mine', t('drMine')], ['server', t('drServer')]]);
  },
});
async function showDraftStates() {
  let list: Awaited<ReturnType<typeof drafts.states>>;
  try { list = await drafts.states(); } catch (e) { return toast(errText(e)); }
  const dlg = dialog(`<h2>${esc(t('drStates'))}</h2><p class="small">${esc(t('drStatesH'))}</p>${list.length ? `<table>${list.map((s) => `<tr><td>${esc(dateText(s.at))}</td><td>${esc(s.name ?? '')}<br><span class="small">${esc(t('drCount').replace('{n}', String(s.count)))}</span></td><td><button data-ds="${s.id}">${esc(t('openBtn'))}</button></td></tr>`).join('')}</table>` : `<p>${esc(t('drNone'))}</p>`}${closeRow()}`);
  dlg.querySelectorAll<HTMLButtonElement>('[data-ds]').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { if (await drafts.restore(+b.dataset.ds!)) { dlg.close(); checkOpRole(); return toast(t('drBack')); } toast(t('drOffline')); } catch (e) { toast(errText(e)); }
    b.disabled = false;
  }));
}

/** Küsimus mitme vastusega. Akna sulgemine tähendab „Tagasi“ (null). */
function choose<T extends string>(title: string, text: string, options: [T, string][]): Promise<T | null> {
  return new Promise((done) => {
    const dlg = dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="ask">${options.map(([k, label], i) => `<button data-ask="${k}" class="${i ? '' : 'on'}">${esc(label)}</button>`).join('')}<button data-x>${esc(t('svBack'))}</button></div>`);
    let got: T | null = null;
    dlg.querySelectorAll<HTMLElement>('[data-ask]').forEach((b) => (b.onclick = () => { got = b.dataset.ask as T; dlg.close(); }));
    dlg.addEventListener('close', () => done(got));
  });
}

/** Salvestab praeguse seisu uue nimega; vana algseis jääb puutumata. Ebaõnnestumisel tuleb vana nimi tagasi. */
async function saveCopy(kind: 'op' | 'plan'): Promise<boolean> {
  const old = store.plan.name;
  store.live((p) => { p.name = nextName(p.name || t('newPlan')); });
  const ok = kind === 'op' ? await saveOp(true) : await saveToServer(true);
  if (!ok) store.live((p) => { p.name = old; });
  renderTop();
  return ok;
}
/** Mitte kunagi varem salvestatud osa: midagi üle kirjutada ei ole. */
const firstSave = () => !!store.plan.op && store.plan.op.as !== 'a' && !store.plan.op.rev;

/** Nupp „Salvesta mäng“. */
async function askSaveOp() {
  const p = store.plan;
  if (firstSave()) return void saveOp(false);
  if (saveState(p, null) === 'saved') return toast(t('svNothing'));
  const a = await choose(t('svOverT').replace('{n}', p.op!.name), t('svOverH').replace('{t}', baseWhen()), [...(p.op!.as === 'a' ? [['copy', t('svCopy')] as ['copy', string]] : []), ['over', t('svOver')] as ['over', string]]);
  if (a === 'copy') await saveCopy('op'); else if (a) await saveOp(false);
}
/** Nupp „Salvesta serverisse“. */
async function askSavePlan() {
  if (!serverPlanId) return void saveToServer(true, planShared && !store.plan.op);
  const base = baseOf({ ...store.plan, op: undefined }, serverPlanId);
  if (base && saveState({ ...store.plan, op: undefined }, serverPlanId) === 'saved') return toast(t('svNothing'));
  const a = await choose(t('svOverT').replace('{n}', store.plan.name), t('svOverH').replace('{t}', base ? dateText(base.at) : '–'), [['copy', t('svCopy')], ['over', t('svOver')]]);
  if (a === 'copy') await saveCopy('plan'); else if (a) await saveToServer(false);
}

/**
 * Enne mängu alustamist (play), poole vahetamist (role) või millegi muu avamist (open): mida teha salvestamata muudatustega.
 * false = kasutaja jäi siia, 'ok' = kõik on salvestatud, 'asis' = salvestatud algseis jääb nagu oli.
 */
async function settle(why: 'play' | 'role' | 'open'): Promise<false | 'ok' | 'asis'> {
  const p = store.plan, st = saveState(p, serverPlanId), mine = !!p.op && canSaveOp(p);
  if (st === 'saved' || (st === 'none' && p.op) || (why === 'open' && !p.op && !serverPlanId && !p.features.length && !Object.keys(p.briefs).length)) return 'ok';
  // praegune seis serverisse: siis jääb see teise plaani avamisel varasemate seisude hulka
  const kept = why !== 'play' && await soon(drafts.flush());
  if (why === 'open') {
    const a = await choose(t('svLoseT'), t(kept ? 'svKeptH' : st === 'none' ? 'svLoseNew' : 'svLoseH').replace('{t}', baseWhen()), [['copy', t('svCopy')], ['drop', t(kept ? 'svDropKept' : 'svDrop')]]);
    return a === 'copy' ? (await saveCopy(mine && p.op!.as === 'a' ? 'op' : 'plan')) && 'ok' : a ? 'asis' : false;
  }
  // vaataja ei saa midagi salvestada
  if (!mine) return 'asis';
  if (firstSave()) return (await saveOp(false)) && 'ok';
  const asis: ['asis', string] = ['asis', t(why === 'play' ? 'svPlayBase' : kept ? 'svDropKept' : 'svDrop')], copy: ['copy', string][] = p.op!.as === 'a' ? [['copy', t('svCopy')]] : [];
  const a = await choose(t('svChangedT').replace('{n}', p.op!.name), t(why === 'play' ? 'svPlayH' : 'svRoleH').replace('{t}', baseWhen()), [...(why === 'play' ? [asis, ...copy] : [...copy]), ['over', t('svOver')] as ['over', string], ...(why === 'play' ? [] : [asis])]);
  if (!a || a === 'asis') return a ?? false;
  return (await (a === 'copy' ? saveCopy('op') : saveOp(false))) && 'ok';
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

interface Result { /** Mängu kood, kui kasutaja tohib salvestust ümber nimetada. */ renames?: string; /** Mäng ei ole lõppenud. */ running?: boolean; aar?: string; tom?: number; id: number; ended: number; name: string; winner: Side | null; minutes: number; ai: Side[]; players: { name: string; side: string }[]; summary?: Record<Side, { score: number; unitsLost: number; units: number }> }
async function showResults() {
  let list: Result[];
  try { list = (await api<{ results: Result[] }>('/api/results')).results; } catch (e) { return toast(errText(e)); }
  const who = (r: Result, s: Side) => r.players.filter((p) => p.side === s).map((p) => p.name).join(', ') || (r.ai.includes(s) ? t('resAi') : '–');
  const off = mode === 'play' || session ? 'disabled' : '', won = (r: Result) => esc(r.running ? t('resRunning') : r.winner ? t(r.winner === 'b' ? 'sideB' : 'sideR') : t('draw'));
  const detail = (r: Result) => `<h3>${r.tom !== undefined ? '<span class="tag">TOM</span> ' : ''}${esc(r.name)}</h3>
    <p class="small">${esc(dateText(r.ended))} · ${r.minutes} ${esc(t('resMin'))}</p><p>${r.running || !r.winner ? '' : `${esc(t('glWon'))}: `}<b>${won(r)}</b></p>
    <table>${(['b', 'r'] as Side[]).map((s) => `<tr><td class="s-${s}">${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</td><td>${esc(who(r, s))}</td><td class="small">${r.summary ? esc(t('glSum').replace('{p}', String(r.summary[s].score)).replace('{l}', String(r.summary[s].unitsLost)).replace('{n}', String(r.summary[s].units))) : ''}</td></tr>`).join('')}</table>
    <div class="acts">${r.aar ? `<button data-aar="${esc(r.aar)}" class="on" ${off}>${esc(t('aarTitle'))}</button><button data-ag="${esc(r.aar)}" ${off}>${esc(t('resAgain'))}</button><button data-ap="${esc(r.aar)}" ${off}>${esc(t('nmPlan'))}</button>` : ''}${r.renames ? `<button data-an="${esc(r.renames)}">${esc(t('nmRename'))}</button><button data-ad>${esc(t('del'))}</button>` : ''}</div>`;
  const dlg = dialog(`<h2>${esc(t('results'))}</h2><p class="small">${esc(t('resHelp'))}</p>${list.length ? '<div id="resList"></div>' : `<p>${esc(t('resEmpty'))}</p>`}${closeRow()}`);
  dlg.classList.add('games', 'wide');
  if (!list.length) return;
  const rows = list.map((r) => ({ key: String(r.id), name: r.name, at: r.ended, del: !!r.renames, r, note: `${esc(dateText(r.ended))} · ${r.running || !r.winner ? '' : `${esc(t('glWon'))}: `}${won(r)}` }));
  const remove = async (del: typeof rows) => {
    if (!(await sureDelete(del.map((x) => x.name), t('glResDelH')))) return;
    try { await api('/api/results/delete', { codes: del.map((x) => x.r.renames) }); } catch (e) { toast(errText(e)); }
    dlg.close(); void showResults();
  };
  const bind = (pane: HTMLElement, row: (typeof rows)[number]) => {
    pane.querySelector<HTMLElement>('[data-ad]')?.addEventListener('click', () => void remove([row]));
    const plain = (r: Result) => planNameOf(r.name, r.players.map((p) => p.name));
    pane.querySelectorAll<HTMLElement>('[data-ag]').forEach((b) => (b.onclick = async () => {
      const r = list.find((x) => x.aar === b.dataset.ag)!, name = await askName(t('resAgain'), t('nmAgainH'), plain(r), t('startGame'));
      if (name) { dlg.close(); void playAgain(r.aar!, 0, name); }
    }));
    pane.querySelectorAll<HTMLElement>('[data-ap]').forEach((b) => (b.onclick = async () => {
      const r = list.find((x) => x.aar === b.dataset.ap)!;
      if (await planFromGame(plain(r), async () => {
        const s = await loadReplay(r.aar!), me = currentRole();
        s.close();
        return { plan: planFromScenario(s.scenario, me?.kind === 'side' ? me.side : null), hidden: !!s.replay.hide?.length };
      })) dlg.close();
    }));
    pane.querySelectorAll<HTMLElement>('[data-an]').forEach((b) => (b.onclick = async () => {
      const r = list.find((x) => x.renames === b.dataset.an)!, name = await askName(t('nmRenT').replace('{n}', r.name), t('nmGameH'), r.name, t('nmRename'));
      if (!name || name === r.name) return;
      try { await api('/api/results/rename', { code: r.renames, name }); dlg.close(); void showResults(); } catch (e) { toast(errText(e)); }
    }));
  };
  dlg.addEventListener('close', gameList(dlg.querySelector<HTMLElement>('#resList')!, {
    rows, esc, detail: (x) => detail(x.r), bind, remove: (x) => void remove(x), map: (box) => miniMap(box, settings), picked: pickedRes, onPick: (k) => { pickedRes = k; },
    preview: async (x) => { if (!x.r.aar) throw new Error(t(x.r.running ? 'err_aarRunning' : 'glNoMap')); return gamePreview({ code: x.r.aar }); },
  }));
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
  prefsTimer = window.setTimeout(() => { if (!currentUser()?.guest && prefsUser === currentUser()?.id) api('/api/prefs', { prefs: s }).catch(() => { /* järgmine muudatus proovib uuesti */ }); }, 4000);
});
/** Kasutajanime vahetamise järel võib siin aknas lahti oleva plaani pealkirjas olla vana nimi: server annab praeguse. */
async function freshTitle() {
  const { name, op } = store.plan, was = op?.name ?? '';
  if (store.temp || ![name, was].some((x) => / \d{8} \d{4}/.test(x))) return;
  try {
    const r = await api<{ name: string; op: string }>('/api/titles', { name, op: was }), p = store.plan;
    // vahepeal avati või muudeti midagi muud
    if (store.temp || p.name !== name || (p.op?.name ?? '') !== was || (r.name === name && r.op === was)) return;
    store.live((x) => retitle(x, serverPlanId, () => { x.name = r.name; if (x.op) x.op.name = r.op; }));
    renderTop();
  } catch { /* järgmine salvestus proovib uuesti */ }
}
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
    await drafts.start(u.id);
  }
  await freshTitle();
  await checkOpRole();
  void askExpired();
}
/** Kas avatud mäng on laaditud selle rolli jaoks: pool ja ametikoht. */
const fitsRole = (op: OpLink, role: Role) => op.as === (role.kind === 'admin' ? 'a' : role.side) && (op.as === 'a' || op.post === undefined || op.post === postOf(orgNodes(), role));
/** Roll muutus või avanes teises rollis tehtud mustand: mängust tuleb laadida praeguse rolli vaade, muidu jääks teise poole plaan nähtavale. */
async function checkOpRole() {
  const op = store.plan.op, role = currentRole();
  if (op && role && !fitsRole(op, role)) {
    try { await loadOp(op.id); } catch (e) { store.reset(emptyPlan()); toast(errText(e)); }
  }
}

/**
 * Otsese ülema käsk tuleb osasse B ise ka siis, kui mäng on alluval juba lahti. Alluva enda tekst, kaart ja salvestuse seis ei muutu.
 * TOM-is tuleb sama kohe serverist (onTom).
 */
const GIVEN_MS = 15_000;
async function askGiven() {
  const op = store.plan.op;
  if (session || mode !== 'plan' || document.hidden || !currentUser() || !op || op.as === 'a' || op.post === undefined) return;
  try {
    const { order } = await givenNow(op.id), now = store.plan.op;
    if (session || now?.id !== op.id || now.post !== op.post || (order?.at ?? 0) === (now.given?.at ?? 0)) return;
    retitle(store.plan, null, () => store.give(order));
    if (order) toast(t('byNew'));
  } catch { /* järgmine kord */ }
}
setInterval(() => void askGiven(), GIVEN_MS);
document.addEventListener('visibilitychange', () => void askGiven());

// --- Timeline kaardi all: planeerimisel ja mängu ajal. Kolmnurk avab sündmused, klõps sündmusel näitab selle tervet teksti ---
$('timeline').addEventListener('click', (e) => {
  const x = e.target as HTMLElement, ev = x.closest<HTMLElement>('[data-ev]');
  if (ev) toast(ev.dataset.ev!);
  if (x.closest('#tlToggle')) { ui.tlOpen = !ui.tlOpen; saveSettings(settings); renderTimeline(); }
});
window.addEventListener('resize', () => { if (ui.tlOpen) renderTimeline(); });
function renderTimeline() {
  const el = $('timeline');
  el.hidden = !ui.timeline;
  if (el.hidden) return;
  // mängu juht näeb mõlema poole sündmusi, mängija ainult oma poole omi (teise poole käsku server talle ei saada)
  const sides = (one: Side): Side[] => (twoMenus() ? ['b', 'r'] : [one]), open = ui.tlOpen, width = Math.max(120, el.clientWidth - 118);
  if (mode === 'play' && session && state) {
    const sc = session.scenario, now = state.view.t;
    morph(el, timelineHtml({ sc, durationMin: Math.max(sc.durationMin, now / 60), sides: sides(session.side), briefs: sc.briefs ?? {}, lines: timeLines(sc.graphics ?? [], sc.startMin ?? 600, sc.date), now, clock: (sc.startMin ?? 600) + now / 60, open, width,
      unitName: (id) => sc.units.find((u) => u.id === id)?.name || '–' }));
  } else if (mode === 'plan') {
    const names = new Map(open ? (['b', 'r'] as Side[]).flatMap((s) => sideUnits(store.plan, s)).map((u) => [u.id, u.name]) : []);
    morph(el, timelineHtml({ sc: planLight(store.plan), durationMin: store.plan.durationMin, sides: sides(planSide()), briefs: store.plan.briefs, lines: timeLines(store.plan.features.filter((f): f is GraphicFeature => f.kind === 'graphic'), store.plan.startMin, store.plan.date), clock: session?.tom?.phase === 'wait' ? undefined : store.plan.startMin, open, width,
      unitName: (id) => names.get(id) || '–' }));
  }
}

function exportPng() {
  kiled.without(() => download((store.plan.name || 'kaart') + '.png', map.getCanvas().toDataURL('image/png')));
}

/** Miks mänguala määramine viimati ebaõnnestus: näidatakse nupu juures, kuni ala on määratud. */
let areaNote = '';
const areaState = () => ({ busy: !!busy, lock: rulesLock(), note: areaNote });
/** `place`: nupp oli struktuuriüksuse valiku all, seega lähevad valitud üksused kaardile ka siis, kui seal juba midagi on. */
async function setArea(place = false) {
  // kallutatud vaate servad ulatuvad silmapiirini: ala võetakse pealtvaates
  if (map.getPitch() > 1 || map.getBearing()) map.jumpTo({ pitch: 0, bearing: 0 });
  const b = map.getBounds();
  const bbox: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const w = (bbox[2] - bbox[0]) * 111320 * Math.cos((((bbox[1] + bbox[3]) / 2) * Math.PI) / 180), h = (bbox[3] - bbox[1]) * 110540;
  if (w > MAX_AREA_M || h > MAX_AREA_M) { areaNote = t('areaTooBig'); renderRight(); return toast(areaNote); }
  areaNote = '';
  await readArea({ bbox }, place);
}

// --- Mänguala kahe klõpsuga ja selle muutmine kaardil (kuju: areabox.ts) ---

const canArea = () => mode === 'plan' && !session && !store.locked && !rulesLock() && !busy;
function drawArea(place = false, back?: () => void) {
  if (!canArea()) return;
  // kallutatud või pööratud kaardil ei oleks ristkülik ekraaniga sirge
  if (map.getPitch() > 1 || map.getBearing()) map.jumpTo({ pitch: 0, bearing: 0 });
  sitPut = null; dirAim = null; missionAim = null; areaSel = false; selected = null; active = new Set();
  setTool('area');
  areaDraw = { place, back };
  if (isNarrow()) { togglePanel('left', false); togglePanel('right', false); }
  renderPlanMap(); renderRight();
}
async function areaClick(ll: LngLat) {
  if (!draft.length) { draft = [ll]; return renderDraft(); }
  const box = boxOf(draft[0], ll), { place, back } = areaDraw;
  if (tooSmall(box)) return toast(t('areaTooSmall'));
  setTool('select');
  areaNote = '';
  await saveArea({ bbox: box }, place);
  back?.();
}
/** Uus või muudetud ala: raam jääb maastiku lugemise ajaks näha; välja jäänud üksuste kohta tuleb teade. */
async function saveArea(box: Shape, place = false) {
  areaBox = box; areaSel = true;
  const old = store.plan.area;
  // ümbritsev ristkülik jäi samaks: maastik on juba loetud, muutub ainult kuju
  if (old && old.bbox.join() === box.bbox.join()) {
    areaBox = null;
    if ((old.ring ?? []).join() !== (box.ring ?? []).join()) store.change((p) => (p.area = areaOf(box, old.terrain)));
  } else try { await readArea(box, place); } finally { areaBox = null; }
  renderPlanMap(); renderRight();
  const n = outside(store.plan).length;
  if (n) toast(t('areaOut').replace('{n}', String(n)));
}
/** Käepidemed peale või maha; peale pannes tuuakse terve ala vaatesse. */
function editArea(on: boolean) {
  const b = store.plan.area?.bbox;
  if (!b || (on && !canArea())) return;
  areaSel = on;
  if (on) { setTool('select'); selected = null; active = new Set(); if (isNarrow()) togglePanel('right', false); map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 50 }); }
  renderPlanMap(); renderLeft(); renderRight();
}
/** Püsiv hoiatus: need üksused on kaardil, aga mängu ei lähe. */
const areaOutHtml = () => { const n = outside(store.plan).length; return n ? `<p class="warnp areaout">${esc(t('areaOut').replace('{n}', String(n)))}</p>` : ''; };
/** Juhis kaardi ülaservas, kuni ala joonistatakse. Telefonis ei ole Esc klahvi, seega on siin loobumise nupp. */
function renderAreaHint() {
  let el = document.getElementById('areaHint');
  if (tool !== 'area') return el?.remove();
  if (!el) { el = document.createElement('div'); el.id = 'areaHint'; el.setAttribute('role', 'status'); $('map').appendChild(el); }
  const text = t(draft.length ? 'areaStep2' : 'areaStep1');
  if (el.dataset.text === text) return;
  el.dataset.text = text;
  el.innerHTML = `<span>${esc(text)}</span><button>${esc(t('cancel'))}</button>`;
  el.onclick = (e) => e.stopPropagation();
  el.querySelector('button')!.onclick = () => { const { back } = areaDraw; setTool('select'); renderRight(); back?.(); };
}

/** Loeb ala maastiku, teed ja kõrgused; üksused ja joonised jäävad alles. */
const areaOf = ({ bbox, ring }: Shape, terrain: GameArea['terrain']): GameArea => ({ bbox, ...(ring ? { ring } : {}), terrain });
async function readArea(shape: Shape, place = false) {
  busy = t('scanning'); renderTop(); renderRight();
  const res = await scanTerrain(shape.bbox);
  busy = ''; renderTop();
  const first = !store.plan.area;
  store.change((p) => (p.area = areaOf(shape, res.encoded)));
  toast(!res.ok ? t('scanFailed') : res.elevOk ? t('areaReady') : t('noElev'));
  // enne mänguala määramist valitud struktuuriüksused lähevad nüüd kaardi serva
  if (first) for (const s of ['b', 'r'] as Side[]) if (store.plan.structure?.[s] && (place || !movable(s).length)) pickStructure(s, store.plan.structure[s]!);
}

// ---------------------------------------------------------------- uus mäng ja liitumine (newgame.ts)

/** Pooleli täidetud „Alusta mängu“ aken: jääb alles, kui vahepeal tehakse kaardil plaani. `named` = nimi on ise kirjutatud. */
let ng: GameDraft & { named: boolean; saveSet: boolean } = { name: '', keepH: 24, pub: false, saveAs: true, named: false, saveSet: false };
const unitsOn = (s: Side) => movable(s).length;

/** „Alusta mängu“: nimi ja tähtaeg, plaan, struktuuriüksused ja mängijad ühes aknas. `op` = valmis mäng. */
async function openNewGame(op?: GameDraft['op']) {
  const role = currentRole();
  if (!role) return showLobby();
  if (session) return;
  if (op) ng = { ...ng, op, named: false };
  const admin = role.kind === 'admin', me = currentUser()!.username, dlg = dialog('');
  dlg.classList.add('games', 'newgame');
  let plans: PlanRow[] = [], ops: OpMeta[] = [], open: OpenGame[] = [], view = loadView();
  // ilma serverita jäävad loendid tühjaks, arvuti vastu saab ka siis mängida
  const load = async () => {
    const [a, b, c] = await Promise.allSettled([api<{ plans: PlanMeta[]; publics: PublicPlan[] }>('/api/plans'), listOps(), api<{ templates: SavedTemplate[] }>('/api/org/templates')]);
    if (b.status === 'fulfilled') ({ ops, open } = b.value);
    if (c.status === 'fulfilled') templates = c.value.templates;
    if (a.status === 'fulfilled') plans = [
      ...a.value.plans.map((p) => ({ key: `my:${p.id}`, name: p.name, updated: p.updated, by: me, mine: true })),
      ...a.value.publics.map((p) => ({ key: `pub:${p.id}`, name: p.name, updated: p.updated, by: p.by, mine: false }))];
    plans.push(...ops.map((o) => ({ key: `op:${o.id}`, name: o.name, updated: o.updated, by: t('ngReady'), mine: false })));
  };
  const draw = () => {
    if (!dlg.isConnected) return;
    if (!ng.named) ng.name = ng.op?.name ?? store.plan.op?.name ?? store.plan.name;
    if (playMode === 'aa' && !admin) playMode = 'ah';
    const saved = !!store.plan.op || savedKind() === 'saved', watch = playMode === 'aa', ai = watch || playMode === 'ah', level = aiPick ?? store.plan.aiLevel, tom = ng.op ? ng.op.tom : store.plan.tom.on;
    if (!ng.saveSet) ng.saveAs = !serverPlanId && !!store.plan.features.length;
    const lists = [...dlg.querySelectorAll<HTMLDetailsElement>('details[open]')].map((x) => x.id), scroll = dlg.scrollTop, side = document.getElementById('gSide') as HTMLSelectElement | null, was = side?.value;
    const tree = (s: Side) => ({ options: structureOptions(orgNodes(), s), now: structureShown(store.plan, orgNodes(), s), can: !store.locked && mayAdd(s) });
    dlg.innerHTML = newGameHtml({ draft: ng, me, view, plans, structures: templates ?? [], tree: { b: tree('b'), r: tree('r') },
      plan: { name: store.plan.name, area: !!store.plan.area, wait: waitsArea(store.plan, orgNodes()).length ? areaWaitHtml(areaState(), esc) : '', note: areaNote, saved, units: { b: unitsOn('b'), r: unitsOn('r') } },
      start: t(tom && !watch ? (ai ? 'tomVsAI' : 'tomHost') : 'startGame'),
      players: `<div class="chips pm" role="group">${PLAY_MODES.filter((k) => admin || k !== 'aa').map((k) => `<button data-pm="${k}" class="${playMode === k ? 'on' : ''}" aria-pressed="${playMode === k}">${esc(t(`pm_${k}`))}</button>`).join('')}</div>
        <p class="small">${esc(t(`pmH_${playMode}`))}</p>
        ${watch ? '' : `<label for="gSide">${esc(t('mySide'))}</label>${admin ? `<select id="gSide"><option value="b">${esc(t('sideB'))} (${esc(t('aff_F'))})</option><option value="r" ${was === 'r' ? 'selected' : ''}>${esc(t('sideR'))} (${esc(t('aff_H'))})</option></select>` : `<p class="role-now">${esc(roleLabel())}</p>`}`}
        ${ai || playMode === 'hha' ? `<label for="gLevel">${esc(t('aiLevel'))}</label><select id="gLevel">${AI_LEVELS.map((k) => `<option value="${k}" ${k === level ? 'selected' : ''}>${esc(t(`ai_${k}`))}</option>`).join('')}</select><p class="small">${esc(t(`aiHelp_${level}`))}</p>` : ''}
        ${ai ? aiModeSelect('gAiMode', modePick ?? (ng.op || store.plan.op ? '' : store.plan.aiMode ?? 'both'), !!(ng.op || store.plan.op)) : ''}
        ${ai ? '' : `<p class="small">${esc(t('ngCodeH'))}</p>`}` }, esc, dateText, info);
    for (const id of lists) (document.getElementById(id) as HTMLDetailsElement | null)?.setAttribute('open', '');
    dlg.scrollTop = scroll;
    bind();
  };
  const bind = () => {
    const all = (sel: string, ev: 'onclick' | 'onchange', fn: (b: any) => void) => dlg.querySelectorAll<HTMLElement>(sel).forEach((b) => { b[ev] = () => fn(b); });
    all('[data-x]', 'onclick', () => dlg.close());
    dlg.querySelector<HTMLInputElement>('#ngName')!.oninput = (e) => { ng.name = (e.target as HTMLInputElement).value; ng.named = true; };
    all('#ngKeep', 'onchange', (x) => { ng.keepH = +x.value; });
    all('[data-ngpub]', 'onclick', (x) => { ng.pub = !!x.dataset.ngpub; draw(); });
    all('#ngSave', 'onchange', (x) => { ng.saveAs = x.checked; ng.saveSet = true; });
    all('#ngArea', 'onclick', async (x) => { x.disabled = true; await setArea(); draw(); });
    // kahe klõpsuga tegemiseks läheb aken eest ära ja tuleb pärast tagasi
    all('#ngArea2, [data-strarea2]', 'onclick', (x) => { dlg.close(); drawArea('strarea2' in x.dataset, () => { savedNow = null; void openNewGame(); }); });
    all('[data-strarea]', 'onclick', async (x) => { x.disabled = true; x.textContent = t('scanning'); await setArea(true); savedNow = null; draw(); });
    all('#ngBack', 'onclick', () => { ng.op = undefined; draw(); });
    all('#ngOwn', 'onclick', async () => {
      if (!(await settle('open'))) return;
      ng.op = undefined; ng.saveSet = false; dlg.close();
      store.reset(emptyPlan()); selected = null; setServerPlan(null);
      toast(t('ngOwnH'));
    });
    all('[data-ngplan]', 'onclick', async (x) => {
      const [kind, id] = x.dataset.ngplan.split(':');
      if (kind === 'op') { const o = ops.find((k) => k.id === +id)!; ng.op = { id: o.id, name: o.name, tom: !!o.tom }; return draw(); }
      try { if (await (kind === 'my' ? openMine(+id) : openShared(+id))) { ng.op = undefined; ng.saveSet = false; } } catch (e) { toast(errText(e)); }
      savedNow = null; draw();
    });
    all('[data-ngsort]', 'onchange', (x) => { view = { ...view, sort: x.value }; saveView(view); draw(); });
    all('[data-maker]', 'onchange', (x) => { view = { ...view, hide: x.checked ? view.hide.filter((m) => m !== x.dataset.maker) : [...view.hide, x.dataset.maker] }; saveView(view); draw(); });
    // struktuuriüksused: üldisest struktuurist või salvestatud mallist
    all('[data-ngstr]', 'onchange', (x) => { pickStructure(x.dataset.ngstr, x.value); savedNow = null; draw(); });
    all('[data-ngput]', 'onclick', async (x) => { await putTemplate(+x.dataset.ngput, x.dataset.side); savedNow = null; draw(); });
    const tpl = async (act: string, body: object) => { try { templates = (await api<{ templates: SavedTemplate[] }>(`/api/org/templates/${act}`, body)).templates; } catch (e) { toast(errText(e)); } draw(); };
    const edit = (x: { id: number | null; key?: string; name: string }) => void openOrgEditor(esc, async () => { await load(); draw(); }, toast, x);
    all('#ngStrNew', 'onclick', () => edit({ id: null, key: 'own', name: '' }));
    all('[data-ngedit]', 'onclick', (x) => edit({ id: +x.dataset.ngedit, name: templates!.find((k) => k.id === +x.dataset.ngedit)!.name }));
    all('[data-ngshare]', 'onchange', (x) => void tpl('share', { id: +x.dataset.ngshare, shared: x.checked }));
    all('[data-ngdel]', 'onclick', (x) => { if (!x.dataset.sure) { x.dataset.sure = '1'; x.textContent = t('deleteSure'); return; } void tpl('delete', { id: +x.dataset.ngdel }); });
    // mängijad
    all('[data-pm]', 'onclick', (x) => { playMode = x.dataset.pm; draw(); });
    all('#gLevel', 'onchange', (x) => {
      // valik kehtib alustatava mängu kohta; oma plaani jääb see ka kirja, aga valmis mängu algseisu ei muuda
      aiPick = x.value as AiLevel;
      if (!ng.op && !rulesLock() && !store.plan.op) store.change((pl) => (pl.aiLevel = aiPick!));
      draw();
    });
    all('#gAiMode', 'onchange', (x) => {
      modePick = x.value || null;
      if (modePick && !ng.op && !rulesLock() && !store.plan.op) store.change((pl) => (pl.aiMode = modePick!));
      draw();
    });
    all('#ngGo', 'onclick', async (x) => { x.disabled = true; if (await go()) dlg.close(); else x.disabled = false; });
  };
  const go = async (): Promise<boolean> => {
    const name = ng.name.trim(), side = (document.getElementById('gSide') as HTMLSelectElement | null)?.value as Side ?? sideOfRole(currentRole());
    if (!name) { toast(t('err_noName')); return false; }
    const miss = ng.op ? [] : planTodo(store.plan, planCtx());
    if (miss.length) { toast(t(miss[0].text)); return false; }
    const kind = playMode === 'aa' ? 'watch' : playMode === 'ah' ? 'ai' : 'host', help = playMode === 'hha', own = { name, pub: ng.pub, ...(kind !== 'host' && modePick ? { aiMode: modePick } : {}) };
    keepH = ng.keepH;
    if (ng.op) {
      // teine pool juba ootab samas valmis mängus: liitutakse temaga, mitte ei tehta uut mängu
      const { id, tom } = ng.op, wait = kind === 'host' && role.kind === 'side' ? open.find((g) => g.op === id && !g.started && !g.ai && !g[role.side] && g[otherSide(role.side)]) : undefined;
      if (wait) { await joinGame(wait.code); if (session) toast(t('ngJoined')); } else await startOp(id, kind, side, tom && kind !== 'watch', kind === 'host' ? help : undefined, own);
    } else {
      // plaan jääb alles ka siis, kui mäng kustutatakse. Varem salvestatud plaani üle ei kirjutata
      const box = dlg.querySelector<HTMLInputElement>('#ngSave');
      if (box?.checked && !store.plan.op && !(await (serverPlanId ? saveCopy('plan') : saveToServer(true)))) return false;
      if (kind === 'host' && !rulesLock() && !store.plan.op && store.plan.friendlyAi !== help) store.change((pl) => (pl.friendlyAi = help));
      await startGame(kind, side, kind === 'host' ? help : undefined, own);
    }
    if (!session) return false;
    ng = { ...ng, op: undefined, named: false, saveSet: false };
    joinAt = 0;
    if (kind === 'host' && session instanceof NetSession) showCode(session.code);
    return true;
  };
  draw();
  await load();
  draw();
}
/** Salvestatud struktuuriüksus kaardi serva, sama moodi nagu üldise struktuuri üksus. */
async function putTemplate(id: number, s: Side) {
  if (!store.plan.area) return toast(t('needArea'));
  let nodes: OrgNode[];
  try { ({ nodes } = await api<{ nodes: OrgNode[] }>('/api/org/templates/get', { id })); } catch (e) { return toast(errText(e)); }
  const got: { r: ReturnType<typeof placeStructure> } = { r: 'empty' };
  store.change((p) => { p.structure = { ...p.structure, [s]: undefined }; got.r = placeTemplate(p, id, nodes, s, { add: mayAdd(s), move: (f) => canSetUp(p, f), ...estPlacing(p, s) }); });
  const done = got.r;
  if (typeof done === 'string') { store.undo(); return toast(t(done === 'tooMany' ? 'strMany' : done === 'needArea' ? 'needArea' : 'strEmpty')); }
  setActive(done.ids);
  toast(t('ngPut').replace('{n}', String(done.ids.length)));
}
/** Pärast mängu loomist: kood suurelt ja link teisele mängijale saatmiseks. */
function showCode(code: string) {
  dialog(`<h2>${esc(t('cdT'))}</h2>${joinCodeHtml(code, esc)}<p>${esc(t('cdH'))}</p>${closeRow()}`).classList.add('codebox');
}
document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-copy]');
  if (b) toast(t((await copyText(b.dataset.copy!)) ? 'cdDone' : 'cdFail'));
});

/** Avalikud ja enda pooleli mängud, millega saab kohe liituda. */
let joinList: JoinGame[] = [], joinAt = 0;
const openGamesHtml = () => `<h4>${esc(t('ngOpen'))} <button id="gFresh" class="mini">${esc(t('ngFresh'))}</button></h4>${gamesHtml(joinList, esc, dateText) || `<p class="small">${esc(t('ngOpenNone'))}</p>`}`;
async function loadJoin() {
  joinAt = Date.now();
  try { joinList = (await api<{ games: JoinGame[] }>('/api/games')).games; } catch { return; }
  const box = document.getElementById('gOpen');
  if (box) box.innerHTML = openGamesHtml();
}
// loend uueneb ise, kuni see on ekraanil näha
setInterval(() => { if (!session && !document.hidden && document.getElementById('gOpen')?.offsetParent) void loadJoin(); }, 15_000);
document.addEventListener('click', (e) => {
  const x = e.target as HTMLElement, j = x.closest?.<HTMLElement>('[data-joing]');
  if (j) void joinAs(j.dataset.joing!); else if (x.id === 'gFresh') void loadJoin();
});

/** Mängu link (#join=KOOD): kood jääb meelde, kuni kasutaja on sisse loginud ja poole valinud. */
function takeJoinLink() {
  const m = location.hash.match(/^#join=([A-Za-z0-9]{4,8})$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  sessionStorage.setItem('tkm-join', m[1].toUpperCase());
}
takeJoinLink();
window.addEventListener('hashchange', () => { takeJoinLink(); void offerJoin(); });
/** Külaline: kasutaja plaani asemel tühi kaart (mustandit ei puututa) ja kohe oma mängu. */
async function enterAsGuest() {
  store.temp = true;
  store.reset(emptyPlan());
  renderAll();
  void ownMaps();
  await joinGame(currentUser()!.guest!.code);
  if (!session) { await new Promise((ok) => setTimeout(ok, 3000)); void leaveGuest(); }
}
async function offerJoin() {
  const code = sessionStorage.getItem('tkm-join');
  if (!code || !currentRole() || session) return;
  sessionStorage.removeItem('tkm-join');
  if (!isWatchCode(code)) return joinAs(code);
  const err = await watchGame(code);
  if (err) showWatchLobby(err);
}

// --- Vaatleja (watch.ts): eraldi kood, mille annab admin ---

/** Läheb mängu vaatama. Tagastab veateate, kui see ei õnnestunud. */
async function watchGame(code: string): Promise<string> {
  let s: NetSession;
  try { s = await NetSession.watch(code); } catch (e) { return netError(e); }
  if (session) s.close(); else { session = s; enterGame(); }
  return '';
}
function askWatch() {
  if (session) return;
  const dlg = dialog(watchAskHtml(esc)), inp = dlg.querySelector<HTMLInputElement>('#wtIn')!, go = dlg.querySelector<HTMLButtonElement>('#wtGo')!;
  dlg.classList.add('joinas');
  dlg.querySelector<HTMLElement>('[data-x]')!.onclick = () => dlg.close();
  inp.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
  inp.focus();
  go.onclick = async () => {
    const code = inp.value.trim().toUpperCase();
    go.disabled = true;
    const err = isWatchCode(code) ? await watchGame(code) : t('wtBad');
    if (!err) return dlg.close();
    go.disabled = false; dlg.querySelector('.err')!.textContent = err;
  };
}
/** Admin teeb või tühistab mängu vaatleja koodi. Pooleli mängus tuleb uus kood ekraanile serveri teatega. */
async function setWatchCode(b: HTMLElement): Promise<boolean> {
  const on = !!b.dataset.on;
  if (!on && (await choose(t('wtOffT'), t('wtOffH'), [['yes', t('wtOff')]])) !== 'yes') return false;
  try { await api('/api/games/watch', { code: b.dataset.wcode, on }); return true; } catch (e) { toast(errText(e)); return false; }
}
document.addEventListener('click', (e) => {
  const x = e.target as HTMLElement, w = x.closest?.<HTMLElement>('#right [data-wcode]');
  if (w) void setWatchCode(w);
  if (x.closest?.('[data-watchgo]')) { x.closest('dialog')?.close(); askWatch(); }
});
/** Liitumisel valitakse kõigepealt pool, ametikoht ja üksus: mängu ajal poolt vahetada ei saa. Pakutakse praegust rolli. */
async function joinAs(code: string) {
  if (isWatchCode(code)) { const err = await watchGame(code); if (err) toast(err); return; }
  const own = currentRole();
  if (!own) return showLobby();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) return toast(t('joinCode'));
  if (document.querySelector('dialog.joinas')) return;
  let role: Role = own;
  const dlg = dialog('');
  dlg.classList.add('joinas');
  const draw = () => {
    dlg.innerHTML = `<h2>${esc(t('ngLinkT').replace('{c}', code))}</h2><p>${esc(t('ngLinkH'))}</p>${roleBarHtml(orgNodes(), role, { admin: !!currentUser()?.admin, locked: false, about: describe, esc })}
      <p class="err" role="alert"></p><div class="ask"><button data-ask="go" class="on">${esc(t('ngLinkGo').replace('{r}', roleLabel(role)))}</button><button data-x>${esc(t('svBack'))}</button></div>`;
    const set = (what: 'side' | 'post' | 'unit', v: string) => { role = pickRole(orgNodes(), role, what, v) ?? role; draw(); };
    dlg.querySelectorAll<HTMLElement>('button[data-rp]').forEach((b) => (b.onclick = () => set('side', b.dataset.v!)));
    dlg.querySelectorAll<HTMLSelectElement>('select[data-rp]').forEach((x) => (x.onchange = () => set(x.dataset.rp as 'post' | 'unit', x.value)));
    dlg.querySelector<HTMLElement>('[data-x]')!.onclick = () => dlg.close();
    const go = dlg.querySelector<HTMLButtonElement>('[data-ask]')!;
    go.onclick = async () => {
      go.disabled = true;
      let s: NetSession;
      // viga jääb aknasse: vale koodi või lukus poole korral saab kohe teisiti valida
      try { s = await NetSession.join(code, role); } catch (e) { go.disabled = false; dlg.querySelector('.err')!.textContent = netError(e); return; }
      if (!dlg.isConnected || session) return s.close();
      dlg.close();
      // mängija valik jääb meelde. Admin jääb väljaspool mängu adminiks ja lahti oleva valmis mängu plaan oma poolele
      if (own.kind !== 'admin' && !store.plan.op && JSON.stringify(role) !== JSON.stringify(own)) setRole(role);
      session = s;
      enterGame();
    };
  };
  draw();
}

// ---------------------------------------------------------------- mäng
/** Admin mängib arvuti vastu valitud poole pataljoniülemana, et udu kehtiks ka temale. */
/**
 * Admin jääb mängus adminiks ja näeb mõlemat poolt. Ainult TOM-is arvuti vastu mängib ta valitud poole ülemana, sest keegi peab selle
 * poole plaani kirjutama; lahingu ajal näeb ta ka siis vaikimisi kõike.
 */
const commander = (role: Role, side: Side): Role => (role.kind === 'admin' ? { kind: 'side', side, node: orgNodes().find((n) => n.side === side && !n.parent)?.id ?? side } : role);

/** Mängu alustamine valitud rollis. Arvutivastase vastu mängides valib admin poole ise. */
async function startGame(kind: 'ai' | 'host' | 'watch', side: Side, help?: boolean, own?: NewGame) {
  const role = currentRole();
  if (!role) return showLobby();
  // TOM käib alati serveris oleva olukorra järgi, sest server hoiab olukorda kuni kella käivitumiseni peidus
  if (store.plan.tom.on && kind !== 'watch' && !store.plan.op && !(await saveOp(true))) return;
  if (store.plan.op) {
    // valmis mäng: stsenaariumi paneb kokku server oma koopiast. Algseisu alustamine üle ei kirjuta, muudatuste kohta küsitakse
    const go = await settle('play'), p = store.plan;
    if (!go) return;
    return startOp(p.op!.id, kind, side, (go === 'asis' ? baseOf(p, null)?.tom ?? p.tom.on : p.tom.on) && kind !== 'watch', help, own);
  }
  if (store.plan.weatherMode === 'real') await fetchWeather();
  // käskude arhiiv läheb mänguga kaasa serveris olevast mustandist
  await soon(drafts.flush());
  own = { ...own, archive: true };
  let scn;
  try { scn = { ...scenarioFromPlan(store.plan), ...(own?.name ? { name: own.name } : {}) }; } catch (e) { return toast(t((e as Error).message as Key)); }
  try {
    if (kind === 'host') session = await NetSession.host(scn, role, undefined, keepH, undefined, own);
    else if (kind === 'watch') session = await NetSession.host(scn, role, 'both', keepH, aiPick ?? undefined, own);
    else {
      try {
        session = await NetSession.host(scn, role, otherSide(side), keepH, aiPick ?? undefined, own);
      } catch (e) {
        if ((e as Error).message !== 'noServer') throw e;
        session = new LocalSession({ ...scn, aiLevel: aiPick ?? scn.aiLevel, aiMode: modePick ?? scn.aiMode }, side, role, orgNodes());
        toast(t('localGame'));
      }
    }
  } catch (e) { return toast(netError(e)); }
  sessionStorage.setItem(PLAN_OF, gameCode());
  enterGame();
}
/** Mäng serveris olevast operatsioonist. */
async function startOp(op: number, kind: 'ai' | 'host' | 'watch', side: Side, tom: boolean, help?: boolean, own?: NewGame) {
  const role = currentRole();
  if (!role) return showLobby();
  const as = kind === 'ai' && tom ? commander(role, side) : role;
  try { session = await NetSession.hostOp(op, as, kind === 'watch' ? 'both' : kind === 'ai' ? otherSide(side) : undefined, keepH, aiPick ?? undefined, help, own, as !== role); } catch (e) { return toast(netError(e)); }
  if (as !== role) { session.control({ eye: { vision: 'all', side } }); toast(t('adminPlays')); }
  // loendist alustatud valmis mängu plaani redaktoris ei ole
  if (store.plan.op?.id === op) sessionStorage.setItem(PLAN_OF, gameCode());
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
  if (isWatchCode(code)) { const err = await watchGame(code); if (err) toast(err); return; }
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
  // mäng algab: planeerimise kell jääb seisma ja ülal on mängu kell
  realClock = false;
  if (store.plan.prep?.run) store.clock({ ...store.plan.prep, run: false });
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
  openSec('tom', 'ord', ...HIGHER_ROWS.map(([id]) => id), 'own', 'sit', 'up');
  const b = session.scenario.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 600 });
  togglePanel('left', session.tom!.phase !== 'wait');
  renderAll();
}

/** Minu poole seis koos sellega, mida ma viimati kirjutasin; teiste ülemate käsud on need, mis viimati serverist tulid. */
function tomMine(from: any = tomData?.sides[session!.side], write = session!.tom!.write) {
  const { brief, ...map } = sidePayload(store.plan).data, post = store.plan.op?.post ?? '';
  return { ...(write || !from ? map : from), brief, orders: { ...from?.orders, [post]: { brief, at: from?.orders?.[post]?.at ?? 0 } } };
}

/** Paneb serverist saadud plaani redaktorisse. Enne kella käivitumist on redaktor tühi. */
function showTomPlan() {
  const s = session!.tom!, as = session!.role.kind === 'admin' ? 'a' : session!.side;
  const p = tomData ? composeOp({ id: 0, name: s.name }, as, tomData.data, Object.fromEntries(Object.entries(tomData.sides).map(([k, data]) => [k, { data, rev: null }])), session!.role) : { ...emptyPlan(), name: s.name };
  store.locked = !tomData || !(s.write || s.text);
  // alluv ülem kirjutab ainult oma käsku: kaart on tal ees nagu lahtimõtlemise ajal
  if (p.op) { if (store.locked) p.op.stage = 'view'; else if (s.phase === 'think' || !s.write) p.op.stage = 'think'; if (s.boss) p.op.boss = s.boss; }
  tomFill = true;
  store.reset(p);
  tomFill = false;
}

function onTom(e: TomEvent) {
  const s = session?.tom;
  if (!s) return;
  const side = session!.side, mine = !!tomData && !store.locked;
  if (e.kind === 'plan') {
    // taastunud ühenduse järel on kirjutaja enda töö uuem kui serveri oma
    const keep = mine && (s.write || s.text), own = keep ? tomMine(e.sides[side]) : null;
    tomData = { data: e.data, sides: e.sides };
    if (own) { tomData.sides[side] = own; takeGiven(); queueDraft(); } else { showTomPlan(); renderAll(); }
  } else if (e.kind === 'side') {
    if (tomData) tomData.sides[e.side] = mine && e.side === side ? tomMine(e.data) : e.data;
    // kaardi kirjutaja saab alluvatelt ainult teksti, teised näevad ka tema uut kaarti
    if (mine && s.write) takeGiven(); else showTomPlan();
  } else if (e.kind === 'scenario') {
    if (!tomPlanning(s.phase)) { if (mode === 'plan') { clearTimeout(draftTimer); draftTimer = 0; toast(t('tomLocked')); enterPlay(); } }
    else renderAll();
  } else if (inTom()) {
    // olukord avanes: seda loetakse vasakust menüüst
    if (s.phase !== e.before.phase && s.phase === 'think') togglePanel('left', true);
    if (s.phase !== e.before.phase && s.phase === 'plan') {
      if (s.write && store.plan.op?.stage === 'think') delete store.plan.op.stage;
      openSec('own', 'bat', 'sol', 'make');
      toast(t('tomNowPlan'));
      renderPlanMap();
    }
    if (tomData && (s.write !== e.before.write || s.text !== e.before.text)) {
      // kirjutaja vahetus: senine kirjutaja andis oma töö serverile, uus jätkab sealt
      if (mine) tomData.sides[side] = tomMine(undefined, e.before.write);
      showTomPlan();
    } else if (s.boss !== e.before.boss && store.plan.op) { if (s.boss) store.plan.op.boss = s.boss; else delete store.plan.op.boss; }
    renderLeft(); renderRight();
  }
  renderTomWait(); renderClock(); renderAdvisor();
}

/** Ülema käsk tuli serverist: osa B uueneb, mängija enda töö jääb nii, nagu on. */
function takeGiven() {
  const g = orderFor(tomData?.sides[session!.side]?.orders, orgNodes(), session!.role);
  if ((g?.at ?? 0) === (store.plan.op?.given?.at ?? 0)) return;
  tomFill = true; store.give(g); tomFill = false;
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
  if (el && $('left').contains(el) && el.matches('textarea,input:not([type=time]):not([type=number]):not([type=checkbox])')) { applyField(el, tiers().edit, (fn) => { fn(store.plan); }, byNow()); }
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

/** Enne algust ootamise ekraan. Etapp ja kell on ülaribal, et kella oleks ainult üks. */
function renderTomWait() {
  let wait = document.getElementById('tomwait');
  const s = session?.tom, waiting = s?.phase === 'wait' && inTom();
  if (!waiting) wait?.remove();
  if (waiting) {
    if (!wait) { wait = document.createElement('div'); wait.id = 'tomwait'; $('app').appendChild(wait); }
    morph(wait, tomWaitHtml(s, session!.observer ? '' : (session as NetSession).code, session!.isHost));
    const on = (id: string, fn: () => void) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
    on('tomStart', () => session?.control({ paused: false }));
    on('tomLeave', quitGame);
  }
}
setInterval(() => { if (inTom()) renderTomWait(); }, 250);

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
const presetOn = async (key: string) => presetPlan(key, await sampleArea(), enemySheet, ownTactics());
async function loadSample(b: HTMLElement) {
  if (store.plan.features.length && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('tomSampleSure'); return; }
  const area = await sampleArea();
  store.reset(samplePlan(area));
  selected = null; setServerPlan(null);
  map.fitBounds([[area.bbox[0], area.bbox[1]], [area.bbox[2], area.bbox[3]]], { padding: 40 });
}

// --- Järelarutelu: lõppenud mängu salvestis ---

/** `atEnd` = kerimine ülaribalt kohe pärast mängu: alustatakse sellest seisust, mis on ees. */
async function openReplay(code: string, atEnd = false) {
  let s: ReplaySession;
  try { s = await loadReplay(code); } catch (e) { return toast(errText(e)); }
  if (session) quitGame();
  session = s;
  openSec('aar', 'aarplan', 'aarord', 'rep');
  enterPlay();
  // TOM-i puhul algab esitus planeerimisest
  if (atEnd) s.seek(s.end); else if (s.plan.length) s.showStep(0); else s.seek(0);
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
  const body = document.getElementById('rb_players'), again = document.getElementById('amGo');
  if (body) renderPlayers(body);
  if (again) again.textContent = t('againGo').replace('{t}', clockAt(state?.view.t ?? 0));
}

function enterPlay() {
  if (!session) return;
  mode = 'play'; gameSel = null; picker.cancel(); gameSet = new Set(); aim = 'move'; multiSelect = false; part = null; man = null; missionAim = null; reports = []; fly = null; state = null; selected = null; tool = 'select'; draft = [];
  session.onState = (m) => {
    const wasOver = state?.view.over, wasJump = state?.jumping, wasOdds = JSON.stringify(state?.odds);
    state = m;
    // admini jõudude suhte väli (R3) saab väärtuse alles esimese seisuga
    const oddsBox = document.getElementById('rb_odds');
    if (oddsBox && JSON.stringify(m.odds) !== wasOdds) renderOdds(oddsBox);
    const lastN = reports.at(-1)?.n ?? 0;
    const fresh = m.view.events.filter((x) => x.n > lastN);
    // järelarutelus sisaldab iga seis kõiki ettekandeid kuni selle hetkeni, ka tagasi kerides
    if (session instanceof ReplaySession) reports = m.view.events;
    else if (fresh.length) reports = trimReports([...reports, ...fresh]);
    for (const id of gameSet) if (!m.view.units.some((u) => u.id === id)) gameSet.delete(id);
    if (gameSel && !m.view.units.some((u) => u.id === gameSel)) gameSel = [...gameSet].at(-1) ?? null;
    const mu = man && m.view.units.find((x) => x.id === man!.id);
    if (man && (!mu || !gameSet.has(man.id) || (mu.part && !mu.part.slots.includes(man.slot)))) man = null;
    // eraldunud jao osa sai omaette üksuseks: valik jääb sellele
    if (part) {
      const p = part, u = m.view.units.find((x) => rootOf(x) === p.root && x.part?.slots.join() === [...p.slots].sort((a, b) => a - b).join());
      if (u) { part = null; gameSet = new Set([u.id]); gameSel = u.id; } else if (!gameSet.has(p.id)) part = null;
    }
    renderGame(); refreshPanels(); renderScrub(); renderClock();
    if (m.view.over && !wasOver) showOver();
    else if (wasJump && !m.jumping && reports.length && m.view.t - reports.at(-1)!.t < 1) toast(`${t('jumpStop')} ${clockAt(m.view.t)}. ${reportText(reports.at(-1)!)}`);
  };
  bindInfo();
  const b = session.scenario.bbox;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 600 });
  setupFog(); closeLook();
  openSec('players');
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
    // kood tühistati: mängu seisu enam ei tule
    if (k === 'error' && text === 'watchEnded') return quitGame();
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
  // külalisel muud ei ole kui see mäng: lahkudes läheb ta sisselogimise lehele
  if (currentUser()?.guest) return void leaveGuest();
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
  playBattle(null);
  for (const s of ['smoke', 'watch', 'shots', 'rings', 'blasts', 'sounds', 'actions', 'trails'] as const) setData(map, s, []);
  lately.clear();
  renderTomWait(); renderClock(); renderScrub();
  // pärast TOM-i tuleb kasutaja enda plaan tagasi
  store.temp = false; store.locked = false;
  if (ownPlan) {
    // sama plaan tuleb tagasi muutmata, seega kehtib ka märge, mis mäng sellest alustati
    const p = ownPlan, of = sessionStorage.getItem(PLAN_OF);
    ownPlan = null; selected = null; store.reset(p);
    if (of) sessionStorage.setItem(PLAN_OF, of);
  }
  renderAll();
}

function showOver() {
  document.getElementById('banner')?.remove();
  const el = document.createElement('div');
  el.id = 'banner';
  // klõps ülariba kerimisnupul läheb siit edasi salvestisse
  el.innerHTML = `<div>${overHtml(state!.view, session!.role.kind === 'admin', reports, clockAt, esc)}${canRewind() ? `<p class="small">${esc(t('endexNext'))}</p>` : ''}
    <div class="row">${session instanceof NetSession && !currentUser()?.guest && !session.observer ? `<button id="bnAar">${esc(t('aarTitle'))}</button>` : ''}<button id="bnMap">${esc(t('lookMap'))}</button>${againBtns()}<button id="bnOk" class="on">${esc(t('gsLeave'))}</button></div></div>`;
  $('map').appendChild(el);
  $('bnMap').onclick = () => el.remove();
  $('bnOk').onclick = quitGame;
  const code = session instanceof NetSession ? session.code : '';
  document.getElementById('bnAar')?.addEventListener('click', () => void openReplay(code));
}

/** Millised võitlejad on märgi all, millel klõpsati (tühi, kui see on terve üksuse märk). */
function slotsAt(e: MapMouseEvent, id: string): number[] {
  const f = map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ['sym'] }).find((x) => x.properties?.fid === id);
  return f?.properties?.slots ? String(f.properties.slots).split(',').map(Number) : [];
}
/**
 * Klõps lahti oleva jao märgil. Üksikvõitlejal: esimene klõps valib tema, teine tema lahingpaari, kolmas terve jao.
 * Suuremal osal (pooljagu, paar): esimene klõps valib jao, teine selle osa.
 */
function pickPart(u: UnitView, slots: number[], wasSel: boolean) {
  const was = part?.id === u.id ? part.slots : null, wasMan = man?.id === u.id ? man.slot : null, all = lookOf(u).slots;
  selectUnits([u.id], false);
  const take = (list: number[] | undefined) => { if (list && list.length < all.length) part = { id: u.id, root: rootOf(u), slots: list }; };
  if (slots.length === 1) {
    if (was?.includes(slots[0])) { /* terve jagu */ }
    else if (wasMan === slots[0]) take(partSlots(orgNodes(), lookOf(u).org, all, 2).find((p) => p.includes(slots[0])));
    else { man = { id: u.id, slot: slots[0] }; if (!manTold) { manTold = true; toast(t('manHelp')); } }
  } else if (wasSel && was?.join() !== slots.join()) take(slots);
  renderLeft(); renderGame();
}
let manTold = false;
/** Klõps kaardil, kui valitud on üks võitleja: ta läheb sinna, kui jagu seisab ja koht on jao lähedal. */
function postMan(to: Pt) {
  const u = state!.view.units.find((x) => x.id === man!.id);
  if (!u) return;
  if (u.path?.length || u.route?.length) return toast(t('manMoving'));
  if (Math.hypot(to[0] - u.x, to[1] - u.y) > POST_RADIUS) return toast(t('manFar').replace('{m}', String(POST_RADIUS)));
  session!.order({ kind: 'post', unitId: u.id, slot: man!.slot, to });
}
/** Klõps kaardil pärast käsku „Vaatlussuund“: valitud võitleja või kõik valitud üksused vaatavad sinna. */
function lookTo(sel: UnitView[], to: Pt) {
  for (const u of sel) session!.order({ kind: 'look', unitId: u.id, ...(man?.id === u.id ? { slot: man.slot } : {}), to });
  aim = 'move';
  renderLeft(); renderGame();
}
function playClick(e: MapMouseEvent, ll: LngLat) {
  if (!session || !state) return;
  // klõps kaardil sulgeb üksuse menüü ja täidab kohe ka käsu
  closeUnitMenu();
  const to = toLocal(session.scenario.bbox, ll[0], ll[1]);
  const sel = selectedUnits();
  // koondatud märk, mille üksusi mängija ei käsuta (nähtud vastane): suumitakse nii lähedale, et üksused on eraldi; käsku ei anta
  const big = aim === 'move' && !missionAim ? hit(e, ['sym']) : null, inBig = big ? mergedMembers.get(big) : null;
  if (inBig && (canFix() || !inBig.some((id) => session!.cmd.has(id)))) return void map.easeTo({ center: ll, zoom: Math.max(settings.from.sqd, settings.from.plt, map.getZoom() + 1) });
  // admini korrektuur: klõps üksusel valib selle (ka vastase), klõps mujal viib valitud üksuse sinna
  if (canFix()) {
    const id = hit(e, ['sym']);
    if (id && state.view.units.some((u) => u.id === id)) return selectUnits([id], false);
    if (gameSel) session.fix!({ unitId: gameSel, to });
    return;
  }
  if (missionAim && sel.length) {
    playMission(missionAim, to);
    missionAim = null;
    return renderLeft();
  }
  if (aim === 'fpv' || aim === 'isr') return flyTo(sel, to, aim);
  if (isFireAim(aim)) return fireAt(sel, to, aim);
  if (aim === 'look' && sel.length) return lookTo(sel, to);
  const oe = e.originalEvent;
  const fid = hit(e, ['sym']), add = multiSelect || adding(oe);
  // koondatud märk valib kõik selle all olevad üksused, mida mängija käsutab
  const group = fid ? mergedMembers.get(fid)?.filter((id) => session!.cmd.has(id)) : null;
  if (group?.length) { selectUnits(group, add); return pickedNote(gameSet.size); }
  const u0 = fid ? state.view.units.find((x) => x.id === fid) : null;
  if (u0 && fid) {
    const mine = session.cmd.has(fid);
    // võõra üksuse andmed avanevad, oma aktiivsed üksused jäävad alles
    if (!mine && sel.length) { gameSel = fid; renderRight(); return renderGame(); }
    // klõps valib ainult selle üksuse, Ctrl lisab või võtab ära; lahti oleva jao märkidel valib klõps jao osa või võitleja
    const slots = mine && !add ? slotsAt(e, fid) : [];
    if (slots.length) pickPart(u0, slots, gameSet.size === 1 && gameSet.has(fid)); else { selectUnits([fid], mine && add); pickedNote(gameSet.size); }
    return;
  }
  // midagi pole valitud: klõps tühjal kohal on ristküliku nurk
  if (!sel.length) return canPick() && commandedUnits().length ? picker.click(ll, e.point, add) : undefined;
  if (man) return postMan(to);
  // mitu üksust liigub sama paigutust hoides
  moveAll(sel, to, oe.shiftKey);
}
/** Liikumiskäsk valitud üksustele. „Sõida siia ja jalastu“ kehtib ühe klõpsu ja nende masinate kohta, kelle peal on mehi. */
function moveAll(sel: UnitView[], to: Pt, add: boolean) {
  const drop = aim === 'dropoff';
  for (const [u, p] of keepShape(sel, to, session!.scenario)) give({ kind: 'move', unitId: u.id, to: p, append: aim === 'waypoint' || add, ...(drop && u.cargo?.length ? { drop: true } : {}) });
  if (drop) { aim = 'move'; renderLeft(); renderGame(); }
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

function fireAt(sel: UnitView[], to: Pt, shell: Shell) {
  const able = sel.filter((u) => {
    const d = Math.hypot(u.x - to[0], u.y - to[1]), r = fireRange(session!.scenario, u.type);
    return canFireAt(u, shell) && !!r && (u.ammo ?? 0) > 0 && d >= r[0] && d <= r[1];
  });
  if (!able.length) return toast(t('outOfRange'));
  for (const u of able) session!.order({ kind: 'fire', unitId: u.id, to, shell });
  aim = 'move';
  renderLeft(); renderGame();
}

// --- Nähtavuse udu (gridlayer.ts): luuakse mängu alguses, muutub ainult siis, kui mõne üksuse vaade muutub ---
let fog: FogLayer | null = null;
function setupFog() {
  removeFog();
  if (session) fog = new FogLayer(map, session.scenario.terrain, session.scenario.bbox, 'smoke');
}
function removeFog() { fog?.remove(); fog = null; }

/** Üksuse tingmärk plaanist (look) või mängu tüübi järgi. Nähtud vastasel on ainult tüübi märk. */
function lookOf(u: UnitView) {
  // meeskond kasutab oma jao märki ja koosseisu vastavat osa
  const plan = session!.scenario.units.find((x) => x.id === (u.part?.of ?? u.id));
  const full = u.side === state!.view.side || !!state!.view.all;
  // hävinud masinast pääsenud juht on üksikvõitleja
  if (u.part?.crew) return { key: 'inf', app6: undefined, echelon: '-', hq: false, designation: full ? u.name : '', org: session!.scenario.units.find((x) => x.id === u.id.replace(/~juht$/, ''))?.org, roster: ['driver' as RoleKey], slots: [0] };
  const look = full ? plan?.look : undefined;
  const key = look?.key ?? GAME_KEY[u.type];
  const crew = ((full && plan?.roster?.length ? plan.roster : entry(GAME_KEY[u.type]).roster ?? []) as RoleKey[]);
  const seats = (u.part?.slots ?? crew.map((_, i) => i).filter((i) => !u.drivers?.includes(i))).filter((i) => crew[i] in ROLES);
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

/** Mis lahingus äsja toimus (punased ringid). */
const lately = new Linger();
function renderGame() {
  if (mode !== 'play' || !session || !state || !map.getSource('symbols')) return;
  const v = state.view, scn = session.scenario, b = scn.bbox;
  const ll = (x: number, y: number) => toLngLat(b, x, y);
  const light = lightAt(scn, v.t);
  setLight(map, light);
  sky.update();
  if (!app6 && scn.units.some((u) => u.look?.app6)) needApp6(() => { renderGame(); renderRight(); });
  // üksused ja viimati nähtud vastased
  const list: MapUnit[] = v.units.map((u) => {
    const own = u.side === v.side || !!v.all, look = lookOf(u);
    return {
      id: u.id, ...look, aff: affOf(u.side), pos: ll(u.x, u.y), always: u.side !== v.side && !v.all,
      // vastase kaotused on siin sama ligikaudsed, nagu server need vaatlejale annab
      loss: Math.max(0, Math.min(10, Math.ceil((100 - u.hp) / 10 - 0.01))) / 10,
      alive: Math.ceil((look.roster.length * Math.max(0, u.hp)) / 100),
      stance: own ? u : undefined,
      note: own ? `${Math.round(u.hp)}%${(u.supp ?? 0) >= PINNED ? ` · ${t('st_pinned')}` : ''}${ammoNote(u.ammo)}` : undefined,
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
  dirRing.set(ringState());
  // järelarutelu: planeeritud marsruudid katkendjoonega ja tegelikud teekonnad
  const lines = session instanceof ReplaySession ? session.lines() : [];
  const line = (l: Pt[], side: Side): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.map((p) => ll(p[0], p[1])) }, properties: { color: affColor(affOf(side)) } });
  setData(map, 'trails', lines.flatMap((x) => x.actual.map((l) => line(l, x.side))));
  // oma marsruudid
  setData(map, 'routes', [...pairLinks, ...(session instanceof ReplaySession ? [...lines.flatMap((x) => x.planned.map((l) => line(l, x.side))),
    ...session.orderLines().map((l): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.map((p) => ll(p[0], p[1])) }, properties: { color: '#f2b631' } }))]
    : v.units.filter((u) => (u.path?.length ?? 0) + (u.route?.length ?? 0) > 0).flatMap((u) => moveArrow([[u.x, u.y] as Pt, ...u.path!, ...u.route!].map((p) => ll(p[0], p[1])), affOf(u.side) === 'H' ? 'r' : 'k', gameSet.has(u.id))))]);
  setData(map, 'watch', watchLines);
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
  // punased ringid: kuni umbes 55 piksli kaugusel toimuv on üks ring; salvestist kerides on näha ainult see hetk
  const now = actionsOf(v, settings.showE.sounds), acts = session instanceof ReplaySession || v.over ? now : lately.add(now, v.t, performance.now(), state.paused);
  setData(map, 'actions', actionFeatures(groupActions(acts, Math.max(20, 55 * metersPerPixel(map.getCenter().lat, map.getZoom()))), ll, circle, map.getZoom()));
  setData(map, 'sounds', (settings.showE.sounds ? v.sounds : []).filter((x, k, l) => l.findIndex((y) => y.kind === x.kind && y.x === x.x && y.y === x.y) === k).map((x) => {
    const img = bubbleImage(x.kind);
    ensureImage(map, img);
    return { type: 'Feature', geometry: { type: 'Point', coordinates: ll(x.x, x.y) }, properties: { icon: img.id } };
  }));
  playBattle(v);
  setData(map, 'smoke', v.smokes.map((s) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(ll(s.x, s.y), s.r)] }, properties: {} })));
  // valitud üksuste nähtavus- ja tuleulatus (valguse järgi)
  const ring = (u: UnitView, r: number, color: string): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: circle(ll(u.x, u.y), r, 64) }, properties: { color } });
  const ringed = selectedOrInfo();
  setData(map, 'rings', (ringed.length > 3 ? ringed.filter((u) => u.id === gameSel) : ringed).flatMap((u) => {
    const s = specOf(scn, u.type);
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
  for (const g of scn.graphics ?? []) if (v.all || seesMark(g, v.side)) known.set(g.id, g);
  for (const g of v.works) known.set(g.id, g);
  const drawings = [...known.values()].filter((g) => g.pts.length && shows(g.gtype, g.color, v.side) && (settings.showHard || !isObstacle(g.gtype))).flatMap((g) =>
    graphicToGeoJSON({ id: g.id, kind: 'graphic', layer: '', gtype: g.gtype as GraphicType, color: g.color, ...(g.est ? { est: g.est } : {}), ...(g.resp ? { resp: g.resp } : {}), ...(g.outer ? { outer: g.outer } : {}), ...(g.sched ? { sched: g.sched } : {}), ...(g.up ? { up: true as const } : {}), ...(g.by ? { by: g.by } : {}), ...(g.when ? { when: g.when } : {}), label: g.label, coords: g.pts.map((p) => ll(p[0], p[1])) }));
  const mine: Side[] = v.all && session.role.kind === 'admin' ? ['b', 'r'] : [v.side];
  const targets = settings.show.tasks ? fireMarks(mine.flatMap((x) => firesOf(scn, x)).filter((x) => !v.fired.includes(x.id)).map((x) => ({ name: x.name, to: ll(x.to[0], x.to[1]) }))) : [];
  setData(map, 'graphics', [...drawings, ...objs, ...targets, ...(settings.show.tasks ? missionMarks(v.units.flatMap((u) => (u.mission && !u.mission.done ? [{ kind: u.mission.kind, to: ll(...u.mission.to) }] : []))) : [])]);
  setData(map, 'area', [{ type: 'Feature', geometry: { type: 'LineString', coordinates: areaLine({ bbox: b, ring: scn.ring?.map((p) => toLngLat(b, p[0], p[1])) }) }, properties: {} }]);
  drawFog(light);
  renderLook();
  drawCompass();
  drawAnalysis();
  renderPass();
  renderHud(light);
  renderRadio();
  renderTimeline();
}

/** Valitud oma üksused, või üksus, mille andmeid vaadatakse (vaatleja rollis). */
function selectedOrInfo(): UnitView[] {
  const v = state!.view;
  return v.units.filter((u) => (gameSet.has(u.id) || u.id === gameSel) && (u.side === v.side || v.all));
}

/** Annab udule vaatlejad: oma üksused nägemisulatusega valguse ja ilma järgi ning luuredroonid. */
function drawFog(light: number) {
  if (!fog || !state) return;
  const v = state.view, mine = <T extends { side: Side }>(l: T[]) => l.filter((x) => x.side === v.side);
  fog.update(mine(v.units).map((u) => ({ id: u.id, x: u.x, y: u.y, r: Math.round(seeRange(UNITS[u.type].vision, light, v.weather) / 25) * 25 })),
    mine(v.drones).filter((d) => d.kind === 'isr').map((d) => ({ x: d.x, y: d.y, r: ISR_SEE })), !!v.all || !!v.noFog);
}

/** Silt kaardi kohal: kas ma olen selles mängus admin või mängija ja mida ma näen. Mängu ajal alati ees. */
function renderWho() {
  let el = document.getElementById('whoami');
  if (!session || session instanceof ReplaySession || session.tom?.phase === 'wait') { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'whoami'; topRow().appendChild(el); }
  const r = session.role, eye = state?.eye, adm = r.kind === 'admin';
  const sees = eye && mode === 'play' ? ` · ${t('youSee')}: ${t(`eye_${eye.vision}`)}${adm && eye.vision !== 'all' ? ` (${t(eye.side === 'b' ? 'sideB' : 'sideR')})` : ''}` : '';
  const text = (session.observer ? t('whoWatch') : adm ? t('whoAdmin') : `${t(eye ? 'whoBoth' : 'whoPlayer')} · ${roleLabel(r)}`) + sees;
  el.className = adm ? 'adm' : r.kind === 'side' ? `p-${r.side}` : '';
  el.classList.add('tile');
  morph(el, `<span class="sm">${esc(text)}</span><span class="big" aria-hidden="true">${esc(text)}</span>`);
}
function renderHud(light: number) {
  let el = document.getElementById('hud');
  if (!el) { el = document.createElement('div'); el.id = 'hud'; el.className = 'hud'; topRow().appendChild(el); }
  const v = state!.view;
  const lb = (k: Key) => `<small class="lb">${esc(t(k))}</small> `, sky = `<small>${esc(t(light > 0.95 ? 'day' : light > 0.05 ? 'dusk' : 'night'))}</small>`;
  const time = `<b>${fmtTime(v.t)}</b>`, still = state!.paused ? ` · ${esc(t('pause'))}` : '', wx = esc(weatherText(v.weather, false));
  const score = (sep: string, name: boolean) => (['b', 'r'] as Side[]).map((x) => `<span class="t-${x}">${name ? `${esc(t(x === 'b' ? 'sideB' : 'sideR'))} ` : ''}${v.score[x]}</span>`).join(sep);
  morph(el, rowTile(`${clockAt(v.t)} ${sky}`, `${lb('hudClock')}${clockAt(v.t)} ${sky}`, 'ck') + rowTile(`${time}${still}`, `${lb('hudElapsed')}${time}${still}`, 'el')
    + rowTile(score(' : ', false), score(' : ', true), 'pt') + (state!.jumping ? rowTile('»', esc(t('jumping')), 'jp') : '') + rowTile(wx, wx, 'wx'));
}

// ---------------------------------------------------------------- mida siit näeb
/** Kust vaadatakse: üksus (vaade liigub temaga kaasa) või punkt kaardil. */
let look: { unit?: string; pt?: LngLat } | null = null;
/** Järgmine klõps kaardil valib vaatluskoha. */
let lookPicking = false;
/** Nähtava ala kiht kaardil ja mänguala, mille jaoks see tehti. */
let lookLayer: (GridLayer & { area: string }) | null = null;
let lookDir = 0, lookKey = '', lookImgKey = '', lookShare = 0;
/** Plaani maastik lahti pakituna, et seda iga joonistamisega uuesti ei loetaks. */
let planGrid: { key: string; grid: TerrainGrid } | null = null;
function planTerrain(a: GameArea) {
  const key = a.terrain.rle.length + a.terrain.rle.slice(0, 60) + (a.terrain.elev?.length ?? 0) + a.bbox.join() + (a.ring?.join() ?? '') + JSON.stringify(store.plan.go ?? '');
  if (planGrid?.key !== key) planGrid = { key, grid: withGo(areaTerrain(a), store.plan.go) };
  return planGrid;
}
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
  const sc = mode === 'play' ? session?.scenario : null, a = mode === 'play' ? sc && { bbox: sc.bbox, ring: sc.ring?.map((p) => toLngLat(sc.bbox, p[0], p[1])) } : store.plan.area;
  if (!a || !onArea(a, ll)) return toast(t('lookOutside'));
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
  if (!onArea(p.area, pos)) return null;
  const at = (ll: LngLat) => { const [x, y] = toLocal(bbox, ll[0], ll[1]); return { x, y }; };
  const { x, y } = at(pos);
  const vis = p.features.filter((k) => layerVisible(k.layer) && !concealed(p, k) && !(k.kind === 'symbol' && k.reserve));
  const objs = vis.flatMap((k) => (k.kind === 'graphic' && k.gtype === 'objective' && k.coords.length ? [{ ...at([0, 1].map((i) => k.coords.reduce((n, c) => n + c[i] / k.coords.length, 0)) as LngLat), name: `OBJ ${k.label}`, color: '#f2b631' }] : []));
  const nameOfSymbol = (k: SymbolFeature) => [k.designation, k.app6 ? '' : nameOf(entry(k.key))].filter(Boolean).join(' ');
  return { bbox, grid: planTerrain(p.area).grid, x, y, name: (f?.kind === 'symbol' && nameOfSymbol(f)) || t('lookPoint'), vision: UNITS[type ?? 'inf'].vision, light: lightAt(planLight(p), 0),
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
  document.getElementById('mbLook')?.classList.toggle('on', !!o);
  fog?.hide(!!o);
  if (!o) {
    look = null; box?.remove(); setData(map, 'look', []);
    lookLayer?.remove(); lookLayer = null;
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
    const v = lookArea(o), area = `${o.bbox}|${o.grid.w}|${o.grid.h}`;
    lookShare = seenShare(v);
    const first = lookLayer?.area !== area;
    if (first) { lookLayer?.remove(); lookLayer = Object.assign(new GridLayer(map, 'lookimg', o.grid, o.bbox, 'area-line', [0, 0, 0, 0]), { area }); }
    lookLayer!.show(areaGrid(o.grid, v), first);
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
        ui.hidden = [...ui.hidden.filter((x) => x.startsWith('col-')), ...(['left', 'right'] as const).filter((x) => document.body.classList.contains(`hide-${x}`))];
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
// brauser lubab heli alles pärast esimest klõpsu
window.addEventListener('pointerdown', () => wakeAudio());
function renderMapButtons() {
  let el = document.getElementById('mapBtns');
  if (!el) { el = document.createElement('div'); el.id = 'mapBtns'; $('app').appendChild(el); }
  const b = (id: string, label: Key, text: string) => `<button id="${id}" title="${esc(t(label))}" aria-label="${esc(t(label))}">${text}</button>`;
  el.innerHTML = b('mbSmall', 'smaller', 'A−') + b('mbBig', 'larger', 'A+') + b('mbLook', 'look', eyeIcon) + b('mb3d', 'relief', '3D') + b('mbSound', settings.sound ? 'soundOn' : 'soundOff', settings.sound ? '🔊' : '🔇');
  $('mbSound').onclick = () => { settings.sound = !settings.sound; saveSettings(settings); toast(t(settings.sound ? 'soundOn' : 'soundOff')); renderMapButtons(); renderGame(); };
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
  const me = currentUser();
  void kiled.use(!me ? null : me.guest ? 'guest' : String(me.id)); void kiled.draw();
  renderTerrainOverlay(); renderTomWait(); renderClock(); renderScrub(); renderRadio();
}

store.onChange(() => {
  if (mode !== 'plan') return;
  renderPlanMap(); renderTerrainOverlay();
  if (!drag) { renderLeft(); renderRight(); renderTop(); renderTimeline(); renderAdvisor(); }
  queueSaved();
});
store.onChange(() => drafts.touch(store.replaced));
store.onChange(() => { if (!session && !store.temp) sessionStorage.removeItem(PLAN_OF); });

map.on('load', () => {
  refreshGrid = initMgrsGrid(map, () => settings.mgrs, 'night');
  const b = store.plan.area?.bbox;
  if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 0 });
  applyRelief(map, settings, settings.relief);
  renderAll();
});
renderAll();
// Sisselogimine ja rolli valik katavad äpi, kuni kasutaja on sisse loginud ja rolli valinud.
startAccount(() => { if (currentUser()?.guest) return void enterAsGuest(); void loadEnemies().then(() => renderRight()); renderAll(); /* liitumise küsimus ei oota kaarti: aeglase võrguga ei jõuaks see muidu kohale */ void afterRole().then(() => { void ownMaps(); return offerJoin(); }); });

/** Enda kaardid serverist: lisatakse aluskaartide valikusse ja kõrgusmudel 3D-vaatesse. */
async function ownMaps() {
  if (!map.loaded()) await new Promise((r) => map.once('idle', r));
  if (await loadOwnMaps(map)) applyBasemap(map, settings);
  applyRelief(map, settings, settings.relief && map.getPitch() < 1);
  if (document.getElementById('rb_config')) renderRight();
}

// kursori kuju
map.on('mousemove', (e) => {
  if (mode === 'plan' && tool === 'select') map.getCanvas().style.cursor = hit(e, ['sym', 'handles']) || (areaSel && map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['handles', 'area-line'] }).length) ? 'move' : '';
  else map.getCanvas().style.cursor = 'crosshair';
});

// Vite arendusserveris ei taha me kaarti iga muudatuse peale nullist luua
if (import.meta.hot) import.meta.hot.accept();
void (map.getSource as unknown as GeoJSONSource);

// brauseri konsoolist uurimiseks: window.tkm.map, window.tkm.store
(window as any).tkm = { map, store, settings, renderAll };

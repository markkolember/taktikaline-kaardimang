import type { OrgNode, Side } from '@tkm/engine';
import type { SavedTemplate } from './forces';
import { t, type Key } from './i18n';

/**
 * „Alusta mängu“: üks aken, kus on järjest kõik, mida uue mängu jaoks vaja on (nimi ja tähtaeg, plaan, struktuuriüksused, mängijad).
 * Siin on aken, loendid ja looja järgi valimine. Mängu ja plaani avab main.ts.
 */
type Esc = (s: unknown) => string;

// --- Loendid looja järgi: järjestus ja kelle omi näidatakse ---

export type Sort = 'by' | 'name' | 'new';
export interface Made { name: string; updated: number; by: string }
/** Vaate eelistus on selle brauseri oma. */
export interface ListView { sort: Sort; hide: string[] }
const VIEW = 'tkm-lists';
export function loadView(): ListView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW) ?? '');
    return { sort: ['by', 'name', 'new'].includes(v.sort) ? v.sort : 'by', hide: Array.isArray(v.hide) ? v.hide.map(String) : [] };
  } catch { return { sort: 'by', hide: [] }; }
}
export const saveView = (v: ListView) => { try { localStorage.setItem(VIEW, JSON.stringify(v)); } catch { /* */ } };

/** Peidab valitud loojate read ja järjestab ülejäänud. `me` (enda omad) on looja järgi järjestades alati ees. */
export function arrangeList<T extends Made>(list: T[], v: ListView, me: string): T[] {
  const by = (a: T, b: T) => Number(b.by === me) - Number(a.by === me) || a.by.localeCompare(b.by, 'et'), name = (a: T, b: T) => a.name.localeCompare(b.name, 'et', { numeric: true });
  return list.filter((x) => !v.hide.includes(x.by)).sort((a, b) => (v.sort === 'new' ? b.updated - a.updated : v.sort === 'name' ? name(a, b) || by(a, b) : by(a, b) || name(a, b)));
}

// --- Akna sisu ---

export interface PlanRow extends Made { key: string; mine: boolean }
export interface Draft { name: string; keepH: number; pub: boolean; saveAs: boolean; /** Valmis mäng, mida plaanina ei avata. */ op?: { id: number; name: string; tom: boolean } }
export interface FormData {
  draft: Draft; me: string; view: ListView;
  /** Praegune plaan redaktoris: nimi, kas mänguala on valitud ja kas see on nimega salvestatud. */
  plan: { name: string; area: boolean; /** Valitud struktuuriüksused ootavad mänguala: selgitus ja nupp. */ wait: string; /** Miks ala määramine ebaõnnestus. */ note: string; saved: boolean; units: Record<Side, number> };
  plans: PlanRow[]; structures: SavedTemplate[];
  /** Praeguse struktuuri üksused kummalgi poolel ja nende seast valitu. */
  tree: Record<Side, { options: { node: OrgNode; depth: number }[]; now: string; can: boolean }>;
  /** Mängijate osa (režiim, pool, raskusaste) ja käivitusnupu tekst tulevad main.ts-ist. */
  players: string; start: string;
}
export const KEEP = [2, 24, 168, 720, 2160];
const ownRow = (x: SavedTemplate, me: string): SavedTemplate & Made => ({ ...x, by: x.mine ? me : x.by ?? t('roleAdmin') });

function listTools(d: FormData, esc: Esc): string {
  const makers = [...new Set([...d.plans.map((p) => p.by), ...d.structures.map((s) => ownRow(s, d.me).by)])].sort((a, b) => Number(b === d.me) - Number(a === d.me) || a.localeCompare(b, 'et'));
  return `<div class="ng-tools"><label>${esc(t('ngSort'))} <select data-ngsort>${(['by', 'name', 'new'] as Sort[]).map((k) => `<option value="${k}" ${d.view.sort === k ? 'selected' : ''}>${esc(t(`ngSort_${k}`))}</option>`).join('')}</select></label>
    <div class="ng-makers"><span class="small">${esc(t('ngMakers'))}</span>${makers.map((m) => `<label class="chk"><input type="checkbox" data-maker="${esc(m)}" ${d.view.hide.includes(m) ? '' : 'checked'}>${esc(m === d.me ? t('ngMine') : m)}</label>`).join('')}</div></div>`;
}

export function formHtml(d: FormData, esc: Esc, when: (ms: number) => string, info: (k: string, title: string) => string): string {
  const { draft, plan } = d, op = draft.op, plans = arrangeList(d.plans, d.view, d.me), strs = arrangeList(d.structures.map((s) => ownRow(s, d.me)), d.view, d.me);
  const hidden = d.plans.length - plans.length, step = (n: number, k: Key) => `<h3 class="ng-h"><span>${n}</span>${esc(t(k))}</h3>`;
  const by = (x: string) => esc(x === d.me ? t('ngMine') : x);
  let n = 1;
  return `<h2>${esc(t('startGame'))}${info('newgame', t('startGame'))}</h2>
  ${step(n++, 'ngS1')}
    <label for="ngName">${esc(t('gmName'))}</label><input id="ngName" maxlength="80" value="${esc(draft.name)}">
    <label for="ngKeep">${esc(t('keep'))}</label><select id="ngKeep">${KEEP.map((h) => `<option value="${h}" ${h === draft.keepH ? 'selected' : ''}>${esc(t(`keep_${h}` as Key))}</option>`).join('')}</select>
    <div class="chips" role="group"><button data-ngpub="" class="${draft.pub ? '' : 'on'}" aria-pressed="${!draft.pub}">${esc(t('ngPrivate'))}</button><button data-ngpub="1" class="${draft.pub ? 'on' : ''}" aria-pressed="${draft.pub}">${esc(t('ngPublic'))}</button></div>
    <p class="small">${esc(t(draft.pub ? 'ngPublicH' : 'ngPrivateH'))}</p>
  ${step(n++, 'ngS2')}
    <div class="ng-now"><b>${esc(op ? op.name : plan.name)}</b><span class="small">${esc(op ? t('ngReady') : t('ngUnits').replace('{b}', String(plan.units.b)).replace('{r}', String(plan.units.r)))}</span></div>
    ${op ? '' : `${plan.area ? '' : `<p class="warnp">${esc(t('ngNoArea'))} <button id="ngArea">${esc(t('setArea'))}</button> <button id="ngArea2">${esc(t('setArea2'))}</button>${plan.note ? `<br><b>${esc(plan.note)}</b>` : ''}</p>`}
      ${plan.saved ? '' : `<label class="chk"><input type="checkbox" id="ngSave" ${draft.saveAs ? 'checked' : ''}>${esc(t('ngSave'))}</label>`}`}
    <div class="acts"><button id="ngOwn">${esc(t('ngOwn'))}</button>${op ? `<button id="ngBack">${esc(t('ngUseMine'))}</button>` : ''}</div>
    <details class="ng-list" id="ngPlans"><summary>${esc(t('ngPick'))} (${d.plans.length})</summary>${listTools(d, esc)}
      ${plans.length ? `<div class="ng-rows"><table>${plans.map((p) => `<tr><td>${esc(p.name)}<br><span class="small">${by(p.by)} · ${esc(when(p.updated))}</span></td><td><button data-ngplan="${esc(p.key)}">${esc(t('ngTake'))}</button></td></tr>`).join('')}</table></div>` : `<p class="small">${esc(t('ngNone'))}</p>`}
      ${hidden ? `<p class="small">${esc(t('ngHidden').replace('{n}', String(hidden)))}</p>` : ''}</details>
  ${op ? '' : `${step(n++, 'ngS3')}
    ${(['b', 'r'] as Side[]).filter((s) => d.tree[s].can).map((s) => `<label for="ngStr-${s}" class="s-${s}">${esc(t(s === 'b' ? 'strBlue' : 'strRed'))}</label><select id="ngStr-${s}" data-ngstr="${s}"><option value="">${esc(t('strPick'))}</option>${d.tree[s].options.map(({ node, depth }) => `<option value="${esc(node.id)}" ${node.id === d.tree[s].now ? 'selected' : ''}>${'\u00a0\u00a0'.repeat(depth)}${esc(node.name)}</option>`).join('')}</select>`).join('')}${plan.wait}
    <details class="ng-list" id="ngStrs"><summary>${esc(t('ngStrs'))} (${d.structures.length})</summary>${listTools(d, esc)}
      <p class="small">${esc(t('ngStrsH'))}</p>
      <div class="ng-rows">${strs.map((x) => `<div class="ng-str"><div><b>${esc(x.name)}</b><br><span class="small">${by(x.by)} · ${esc(t('ngStrUnits').replace('{n}', String(x.units)))}</span></div>
        <div class="acts">${(['b', 'r'] as Side[]).filter((s) => d.tree[s].can).map((s) => `<button data-ngput="${x.id}" data-side="${s}" class="s-${s}">${esc(t(s === 'b' ? 'ngToB' : 'ngToR'))}</button>`).join('')}
        ${x.mine ? `<button data-ngedit="${x.id}">${esc(t('tplEdit'))}</button><button data-ngdel="${x.id}">${esc(t('del'))}</button><label class="chk"><input type="checkbox" data-ngshare="${x.id}" ${x.shared ? 'checked' : ''}>${esc(t('shPublic'))}</label>` : ''}</div></div>`).join('') || `<p class="small">${esc(t('ngNone'))}</p>`}</div>
      <button id="ngStrNew">${esc(t('ngStrNew'))}</button></details>`}
  ${step(n++, 'ngS4')}${d.players}
  <div class="ng-go"><button data-x>${esc(t('close'))}</button><button id="ngGo" class="on">${esc(d.start)}</button></div>`;
}

// --- Kood ja link ---

/** Vaatleja kood on 8 märki, mängu kood kuni 6: sama lahter ja link sobivad mõlemale. */
export const isWatchCode = (code: string) => /^[A-Z0-9]{8}$/.test(code);
export const joinLink = (code: string) => `${location.origin}${location.pathname}#join=${code}`;
export const joinCodeHtml = (code: string, esc: Esc) => `<div class="code">${esc(code)}</div><div class="acts codeacts"><button data-copy="${esc(code)}">${esc(t('cdCopy'))}</button><button data-copy="${esc(joinLink(code))}">${esc(t('cdLink'))}</button></div>`;
/** Kopeerib teksti. Ilma https-ita brauser lõikelauda ei anna, siis tehakse seda vanal viisil. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* proovime teisiti */ }
  const x = document.createElement('textarea');
  x.value = text; x.style.position = 'fixed'; x.style.opacity = '0';
  (document.querySelector('dialog[open]:last-of-type') ?? document.body).appendChild(x);
  x.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* */ }
  x.remove();
  return ok;
}

/** Mängud, millega saab liituda ilma koodi küsimata. */
export interface JoinGame { code: string; name: string; by: string; b: number; r: number; a: number; ai?: Side | 'both'; started: boolean; expires: number; pub: boolean; mine: boolean }
export const gamesHtml = (list: JoinGame[], esc: Esc, when: (ms: number) => string) => list.map((g) => {
  const n = (s: Side) => (g.ai === s || g.ai === 'both' ? t('resAi') : g[s]);
  return `<div class="ng-game"><div><b>${esc(g.name)}</b> <span class="tag${g.pub ? '' : ' off'}">${esc(t(g.pub ? 'ngPublic' : 'ngPrivate'))}</span><br><span class="small">${esc(g.by)} · ${esc(t(g.started ? 'opRuns' : 'opWaits'))} · ${esc(t('sideB'))} ${esc(n('b'))}, ${esc(t('sideR'))} ${esc(n('r'))} · ${esc(t('keep').toLowerCase())} ${esc(when(g.expires))}${g.mine ? ` · ${esc(t('joinCode').toLowerCase())} <b>${esc(g.code)}</b>` : ''}</span></div><button data-joing="${esc(g.code)}">${esc(t('join'))}</button></div>`;
}).join('');

/**
 * Kontod ja rolli valik: sisselogimine, konto loomine (e-post valikuline), parooli seadmine ühekordse
 * lingiga ning pärast sisselogimist rolli valik struktuuripuust (pool + pataljon / kompanii / rühm / jagu /
 * ametikoht) või admin. Admin saab siin struktuuri ja kontosid muuta.
 */
import { CHILD_KINDS, commandNode, squadOf, type OrgKind, type OrgNode, type Role, type Side } from '@tkm/engine';
import { kindName, roodNames } from './rood';
import { info } from './help';
import { bindLearned, learnedHtml, type LearnedInfo } from './learned';
import { isWatchCode } from './newgame';
import { t, type Key } from './i18n';

export interface Me { id: number; username: string; email: string | null; admin: boolean; pwDefault?: boolean; verified?: boolean; /** Admini loendis: teise konto aadressi asemel ainult see, kas aadress on olemas. */ hasEmail?: boolean; /** Koodiga liitunud külaline: ainult üks mäng. */ guest?: GuestGame }
interface GuestGame { code: string; name: string; ai?: Side | 'both'; /** Kood on vaatleja oma: poolt ei valita. */ watch?: boolean }
interface GuestAnswer { guest: { id: number; username: string } | null; game: GuestGame; nodes: OrgNode[] }
interface Config { registration: boolean; mail: boolean; emailVerify: boolean }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Serveri veakood -> tekst (i18n võti err_<kood>). */
export function errText(e: unknown): string {
  const code = (e as Error)?.message || 'server';
  const k = ('err_' + code) as Key;
  const s = t(k);
  return s === k ? code : s;
}

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch { throw new Error('noServer'); }
  let data: any = null;
  try { data = await r.json(); } catch { /* */ }
  if (!r.ok) throw new Error(data?.error || (r.status === 404 ? 'noServer' : 'server'));
  return data as T;
}

// ------------------------------------------------------------ olek
let me: Me | null = null;
let role: Role | null = null;
let org: OrgNode[] = [];
/** Kinnituslink uuele e-posti aadressile; kinnitatakse kohe, kui kasutaja on sisse loginud. */
let mailToken = '';
let cfg: Config = { registration: true, mail: false, emailVerify: false };

export const currentUser = () => me;
export const currentRole = () => role;
export const orgNodes = () => org;

/** Struktuuripuu muutus väljaspool rolli valikut (mall võeti kasutusele). Kui senist kohta enam pole, tuleb roll uuesti valida. */
export function setOrg(nodes: OrgNode[]) {
  org = roodNames(nodes);
  if (role && !validRole(role)) { role = null; pick = null; showLobby(); }
}

const ROLE_KEY = 'tkm-role';
/** Külalise pool ja koht jäävad ainult sellesse aknasse, et need ei muudaks samas arvutis konto valikut. */
const roleStore = () => (me?.guest ? sessionStorage : localStorage);
function savedRole(): Role | null {
  try { return JSON.parse(roleStore().getItem(ROLE_KEY) || 'null'); } catch { return null; }
}

/** Rolli vahetus vasaku menüü algusest (rolepick.ts), ilma rolli valiku aknata. */
export function setRole(r: Role) {
  if (!validRole(r)) return;
  role = r; pick = null; sideChosen = false;
  try { roleStore().setItem(ROLE_KEY, JSON.stringify(r)); } catch { /* */ }
  onReady();
}

export function sideOfRole(r: Role | null): Side { return r?.kind === 'side' ? r.side : 'b'; }

/** Lühike kirjeldus ülemisse ribasse: "Sinine · 1. jagu · Jaoülem". */
export function roleLabel(r: Role | null = role): string {
  if (!r) return '';
  if (r.kind === 'admin') return t('roleAdmin');
  const path = pathOf(r.node).slice(-2).map((n) => n.name).join(' · ');
  return `${t(r.side === 'b' ? 'sideB' : 'sideR')} · ${path}`;
}

function pathOf(id: string): OrgNode[] {
  const out: OrgNode[] = [];
  let cur = org.find((n) => n.id === id);
  while (cur && out.length < 20) { out.unshift(cur); cur = org.find((n) => n.id === cur!.parent); }
  return out;
}

/** Struktuurisõlmed, mille alla saab plaanis üksuse panna (ametikohad välja arvatud), sügavusega. */
export function orgOptions(side: Side): { node: OrgNode; depth: number }[] {
  const out: { node: OrgNode; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of org.filter((x) => x.side === side && x.parent === parent && x.kind !== 'pos').sort(bySort)) {
      out.push({ node: n, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

const bySort = (a: OrgNode, b: OrgNode) => a.sort - b.sort || a.name.localeCompare(b.name);

// ------------------------------------------------------------ ekraanid
let gate: HTMLElement | null = null;
let onReady: () => void = () => {};

function openGate(): HTMLElement {
  if (!gate) {
    gate = document.createElement('div');
    gate.id = 'gate';
    document.body.appendChild(gate);
  }
  return gate;
}
function closeGate() { gate?.remove(); gate = null; }

/**
 * Käivitamisel: kontrollib sisselogimist ja näitab vajadusel sisselogimise ekraani, seejärel rolli valikut.
 * `ready` kutsutakse, kui kasutaja on sisse loginud ja rolli valinud (ka hiljem rolli vahetades).
 */
export async function startAccount(ready: () => void) {
  onReady = ready;
  const link = location.hash.match(/^#(setup|verify|email)=([\w-]{10,100})$/);
  if (link) history.replaceState(null, '', location.pathname + location.search);
  try {
    const r = await api<{ user: Me | null } & Config>('/api/me');
    cfg = { registration: r.registration, mail: r.mail, emailVerify: r.emailVerify };
    if (link?.[1] === 'setup') return showSetup(link[2]);
    if (link?.[1] === 'verify') {
      try { me = (await api<{ user: Me }>('/api/verify', { token: link[2] })).user; return await afterLogin(false); }
      catch (e) { return showLogin('login', errText(e)); }
    }
    if (link?.[1] === 'email') mailToken = link[2];
    me = r.user;
    if (!me && mailToken) return showLogin('login', '', t('mailLoginFirst'));
    if (!me) {
      // külaline tuleb lehe uuesti laadimisel oma mängu tagasi; uus link viib uude mängu
      const g = await api<GuestAnswer>('/api/guest'), want = sessionStorage.getItem('tkm-join');
      if (g.guest && (!want || want === g.game.code)) return enterGuest(g, true);
      return showLogin(want ? 'code' : 'login');
    }
    await afterLogin(true);
  } catch (e) {
    showMessage(errText(e));
  }
}

const EYE = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
const eyeSvg = (shown: boolean) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${EYE}${shown ? '<path d="M4 4l16 16"/>' : ''}</svg>`;

/** Lisab igale parooliväljale lõppu silma: klõps näitab parooli, uus klõps peidab selle jälle. */
function addEyes(root: HTMLElement) {
  root.querySelectorAll<HTMLInputElement>('input[type=password]').forEach((inp) => {
    const wrap = document.createElement('div');
    wrap.className = 'pw';
    inp.replaceWith(wrap);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'eye';
    const paint = () => {
      const shown = inp.type === 'text';
      btn.innerHTML = eyeSvg(shown);
      btn.title = t(shown ? 'hidePassword' : 'showPassword');
      btn.setAttribute('aria-label', btn.title);
    };
    btn.onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; paint(); inp.focus(); };
    inp.autocapitalize = 'off';
    inp.spellcheck = false;
    paint();
    wrap.append(inp, btn);
  });
}

function showMessage(text: string) {
  openGate().innerHTML = `<div class="card"><h2>${esc(t('appTitle'))}</h2><p>${esc(text)}</p><button id="gRetry" class="on">↻</button></div>`;
  (document.getElementById('gRetry') as HTMLButtonElement).onclick = () => location.reload();
}

/** Külaline valib poole ja koha ning läheb otse mängu. */
function enterGuest(g: GuestAnswer, auto: boolean) {
  me = { id: g.guest!.id, username: g.guest!.username, email: null, admin: false, guest: g.game };
  org = roodNames(g.nodes);
  sessionStorage.removeItem('tkm-join');
  if (g.game.watch) { role = anyRole(); closeGate(); onReady(); return; }
  const saved = auto ? savedRole() : null;
  if (saved && validRole(saved)) { role = saved; closeGate(); onReady(); return; }
  role = null; pick = null; sideChosen = true; lobbySide = g.game.ai === 'b' ? 'r' : 'b';
  showLobby();
}
/** Külaline lahkus mängust: tagasi sisselogimise lehele. */
export async function leaveGuest() {
  sessionStorage.removeItem(ROLE_KEY);
  try { await api('/api/logout', {}); } catch { /* */ }
  location.reload();
}

const loginTabs = (tab: string) => `<div class="tabs2">
  <button type="button" id="aLogin" class="${tab === 'login' ? 'on' : ''}">${esc(t('login'))}</button>
  ${cfg.registration ? `<button type="button" id="aReg" class="${tab === 'register' ? 'on' : ''}">${esc(t('register'))}</button>` : ''}
  <button type="button" id="aCode" class="${tab === 'code' ? 'on' : ''}">${esc(t('ngJoinCode'))}</button></div>`;
function bindTabs() {
  for (const [id, tab] of [['aLogin', 'login'], ['aReg', 'register'], ['aCode', 'code']] as const) { const b = document.getElementById(id); if (b) b.onclick = () => showLogin(tab); }
}
/** Mängu saab ka ilma kontota: kood ja mängijanimi. */
function showCodeLogin(err = '') {
  const el = openGate();
  el.innerHTML = `
    <form class="card" id="codeForm" autocomplete="off">
      <h2>${esc(t('appTitle'))}</h2>
      ${loginTabs('code')}
      <label for="cCode">${esc(t('joinCode'))}${info('guest', t('ngJoinCode'))}</label>
      <input id="cCode" class="codein" required minlength="4" maxlength="8" autocapitalize="characters" spellcheck="false" value="${esc(sessionStorage.getItem('tkm-join') ?? '')}">
      <label for="cName">${esc(t('gsName'))}</label>
      <input id="cName" required minlength="2" maxlength="30" autocomplete="nickname">
      <p class="err" role="alert">${esc(err)}</p>
      <button type="submit" class="on wide">${esc(t('gsNext'))}</button>
      <ol class="small how">${(['gsHow1', 'gsHow2', 'gsHow3', 'gsHow4'] as const).map((k) => `<li>${esc(t(k))}</li>`).join('')}</ol>
      <p class="small">${esc(t('gsAccount'))}</p>
    </form>`;
  bindTabs();
  const v = (id: string) => document.getElementById(id) as HTMLInputElement;
  (v('cCode').value ? v('cName') : v('cCode')).focus();
  (document.getElementById('codeForm') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    try { enterGuest(await api<GuestAnswer>('/api/guest', { code: v('cCode').value, name: v('cName').value }), false); } catch (ex) { el.querySelector('.err')!.textContent = errText(ex); }
  };
}

function showLogin(tab: 'login' | 'register' | 'forgot' | 'code' = 'login', err = '', note = '') {
  if (tab === 'code') return showCodeLogin(err);
  const el = openGate();
  const reg = tab === 'register', forgot = tab === 'forgot';
  const needMail = reg && cfg.emailVerify;
  el.innerHTML = `
    <form class="card" id="authForm" autocomplete="on">
      <h2>${esc(t('appTitle'))}</h2>
      ${loginTabs(tab)}
      ${forgot ? `<p class="small">${esc(t('forgotHelp'))}</p>` : ''}
      <label for="aUser">${esc(t(forgot ? 'usernameOrEmail' : 'username'))}</label>
      <input id="aUser" name="username" autocomplete="username" required minlength="3" maxlength="${forgot ? 254 : 64}" autofocus>
      ${forgot ? '' : `<label for="aPass">${esc(t('password'))}</label>
      <input id="aPass" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required ${reg ? 'minlength="8"' : ''} maxlength="200">`}
      ${reg ? `
        <label for="aPass2">${esc(t('password2'))}</label>
        <input id="aPass2" type="password" autocomplete="new-password" required minlength="8" maxlength="200">
        <label for="aMail">${esc(needMail ? t('emailRequired') : t('emailOptional'))}</label>
        <input id="aMail" type="email" autocomplete="email" maxlength="254" ${needMail ? 'required' : ''}>
        <p class="small">${esc(needMail ? t('verifyHelp') : t('noEmailHelp'))}</p>` : ''}
      <p class="note" role="status">${esc(note)}</p>
      <p class="err" role="alert">${esc(err)}</p>
      ${err === t('err_notVerified') ? `<button type="button" id="aResend">${esc(t('resendVerify'))}</button>` : ''}
      <button type="submit" class="on wide">${esc(reg ? t('createAccount') : forgot ? t('sendLink') : t('login'))}</button>
      ${tab === 'login' && cfg.mail ? `<button type="button" id="aForgot" class="link">${esc(t('forgot'))}</button>` : ''}
      ${cfg.registration ? '' : `<p class="small">${esc(t('regClosedHelp'))}</p>`}
    </form>`;
  addEyes(el);
  const $ = (id: string) => document.getElementById(id);
  bindTabs();
  if ($('aForgot')) $('aForgot')!.onclick = () => showLogin('forgot');
  const v = (id: string) => ($(id) as HTMLInputElement | null)?.value ?? '';
  if ($('aResend')) $('aResend')!.onclick = async () => {
    await api('/api/resend', { username: v('aUser') }).catch(() => {});
    showLogin('login', '', t('verifySent'));
  };
  ($('authForm') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const errEl = el.querySelector('.err')!;
    if (reg && v('aPass') !== v('aPass2')) { errEl.textContent = t('passwordsDiffer'); return; }
    try {
      if (forgot) { await api('/api/forgot', { username: v('aUser') }); return showLogin('login', '', t('forgotSent')); }
      const r = await api<{ user?: Me; verify?: boolean }>(reg ? '/api/register' : '/api/login', reg
        ? { username: v('aUser'), password: v('aPass'), email: v('aMail') }
        : { username: v('aUser'), password: v('aPass') });
      if (r.verify) return showLogin('login', '', t('verifySent'));
      me = r.user!;
      await afterLogin(false);
    } catch (ex) {
      const msg = errText(ex);
      if ((ex as Error).message === 'notVerified') { showLogin('login', msg); ($('aUser') as HTMLInputElement).value = v('aUser'); return; }
      errEl.textContent = msg;
    }
  };
}

/** Variant 2: parool on veel sama mis kasutajanimi. Paku vahetamist, aga luba ka samaks jätta. */
function showPwDefault() {
  const el = openGate();
  el.innerHTML = `
    <form class="card" id="pwForm">
      <h2>${esc(t('pwDefaultTitle'))}</h2>
      <p class="small">${esc(t('pwDefaultHelp'))}</p>
      <label for="dPass">${esc(t('newPassword'))}</label>
      <input id="dPass" type="password" autocomplete="new-password" minlength="8" maxlength="200" autofocus>
      <label for="dPass2">${esc(t('password2'))}</label>
      <input id="dPass2" type="password" autocomplete="new-password" minlength="8" maxlength="200">
      <p class="err" role="alert"></p>
      <button type="submit" class="on wide">${esc(t('changePassword'))}</button>
      <button type="button" id="dKeep" class="wide">${esc(t('keepPassword'))}</button>
    </form>`;
  addEyes(el);
  const errEl = el.querySelector('.err')!;
  document.getElementById('dKeep')!.onclick = async () => {
    try { me = (await api<{ user: Me }>('/api/password/keep', {})).user; await afterLogin(false); } catch (ex) { errEl.textContent = errText(ex); }
  };
  (document.getElementById('pwForm') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const a = (document.getElementById('dPass') as HTMLInputElement).value, b = (document.getElementById('dPass2') as HTMLInputElement).value;
    if (!a) { errEl.textContent = t('err_shortPassword'); return; }
    if (a !== b) { errEl.textContent = t('passwordsDiffer'); return; }
    try {
      await api('/api/password', { old: me!.username, password: a });
      me = { ...me!, pwDefault: false };
      await afterLogin(false);
    } catch (ex) { errEl.textContent = errText(ex); }
  };
}

function showSetup(token: string) {
  const el = openGate();
  el.innerHTML = `
    <form class="card" id="setupForm">
      <h2>${esc(t('setPassword'))}</h2>
      <p class="small">${esc(t('setPasswordHelp'))}</p>
      <label for="sPass">${esc(t('newPassword'))}</label>
      <input id="sPass" type="password" autocomplete="new-password" required minlength="8" maxlength="200" autofocus>
      <label for="sPass2">${esc(t('password2'))}</label>
      <input id="sPass2" type="password" autocomplete="new-password" required minlength="8" maxlength="200">
      <p class="err" role="alert"></p>
      <button type="submit" class="on wide">${esc(t('setPassword'))}</button>
    </form>`;
  addEyes(el);
  (document.getElementById('setupForm') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const a = (document.getElementById('sPass') as HTMLInputElement).value, b = (document.getElementById('sPass2') as HTMLInputElement).value;
    const errEl = el.querySelector('.err')!;
    if (a !== b) { errEl.textContent = t('passwordsDiffer'); return; }
    try {
      me = (await api<{ user: Me }>('/api/setup', { token, password: a })).user;
      await afterLogin(false);
    } catch (ex) { errEl.textContent = errText(ex); }
  };
}

async function afterLogin(auto: boolean) {
  if (me?.pwDefault) return showPwDefault();
  org = roodNames((await api<{ nodes: OrgNode[] }>('/api/org')).nodes);
  startAlerts();
  if (mailToken) {
    const token = mailToken; mailToken = '';
    try { me = (await api<{ user: Me }>('/api/account/email', { token })).user; return showLobby(t('mailConfirmed')); }
    catch (ex) { return showLobby(errText(ex)); }
  }
  const saved = savedRole();
  // eelmine roll jääb meelde: kui see kehtib, minnakse otse äppi
  if (auto && saved && validRole(saved)) { role = saved; closeGate(); onReady(); return; }
  showLobby();
}

function validRole(r: Role): boolean {
  if (r.kind === 'admin') return !!me?.admin;
  return org.some((n) => n.id === r.node && n.side === r.side);
}

export async function logout() {
  try { await api('/api/logout', {}); } catch { /* */ }
  me = null; role = null;
  location.reload();
}

// ------------------------------------------------------------ rolli valik (ja admini haldus)
let lobbySide: Side | 'admin' | 'watch' = 'b';
/** Vaatlejal oma ametikohta ei ole. Väljaspool mängu vajab rakendus siiski mingit rolli: seda ei salvestata. */
const anyRole = (): Role => ({ kind: 'side', side: 'b', node: org.find((n) => n.side === 'b' && !n.parent)?.id ?? 'b' });
/** Vaatleja kood ei sobinud: küsitakse uuesti samas kohas. */
export function showWatchLobby(err: string) { lobbySide = 'watch'; pick = null; sideChosen = true; showLobby(err); }
let pick: string | null = null;
/** Kasutaja valis poole ise: siis ei panda praegust rolli enam valiku peale tagasi. */
let sideChosen = false;
let adminData: { users: Me[]; registration: boolean; registrationLocked: boolean; mail: boolean; emailVerify: boolean; commander?: { on: boolean; model: string; models: string[] | null }; learned?: LearnedInfo } | null = null;

/** Rolli valik. Kutsutakse pärast sisselogimist ja ülemise riba nupust "Vaheta rolli". */
export function showLobby(err = '') {
  const el = openGate();
  if (!me) return;
  const cur = role ?? savedRole();
  if (!pick && !sideChosen && cur?.kind === 'side') { lobbySide = cur.side; pick = cur.node; }
  if (lobbySide === 'admin' && !me.admin) lobbySide = 'b';
  const sideBtn = (s: Side | 'admin' | 'watch', label: string, cls: string) =>
    `<button type="button" data-side="${s}" class="${cls} ${lobbySide === s ? 'on' : ''}">${esc(label)}</button>`;
  const sel = pick ? org.find((n) => n.id === pick && n.side === lobbySide) : undefined;
  el.innerHTML = `
    <div class="card lobby">
      <div class="row" style="align-items:baseline">
        <h2 style="flex:1">${esc(me.guest ? t('gsPick').replace('{n}', me.guest.name) : t('chooseRole'))}</h2>
        <span class="small">${esc(me.username)}</span>
        <button type="button" id="lLogout" style="flex:none">${esc(t('logout'))}</button>
      </div>
      <p class="small">${esc(t(me.guest ? 'gsPickH' : 'chooseRoleHelp'))}</p>
      <div class="sides">
        ${me.guest?.ai === 'b' ? '' : sideBtn('b', t('sideB'), 'sb')}${me.guest?.ai === 'r' ? '' : sideBtn('r', t('sideR'), 'sr')}${me.admin ? sideBtn('admin', t('roleAdmin'), 'sa') : ''}${me.guest ? '' : sideBtn('watch', t('roleWatch'), 'sw')}
      </div>
      ${lobbySide === 'admin' ? adminHtml() : lobbySide === 'watch' ? `<p class="small">${esc(t('wtHelp'))}</p><label for="lWatch">${esc(t('wtCode'))}${info('watch', t('roleWatch'))}</label><input id="lWatch" class="codein" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false">` : `
        <div class="tree">${treeHtml(lobbySide, null)}</div>
        ${sel ? `<p class="pickinfo">${esc(describe(sel))}</p>` : `<p class="small">${esc(t('pickNode'))}</p>`}
        ${me.admin && sel ? editHtml(sel) : ''}`}
      <p class="err" role="alert">${esc(err)}</p>
      <div class="row">
        ${role ? `<button type="button" id="lCancel">${esc(t('cancel'))}</button>` : ''}
        <button type="button" id="lGo" class="on" ${lobbySide === 'admin' || lobbySide === 'watch' || sel ? '' : 'disabled'}>${esc(t(lobbySide === 'watch' ? 'wtGo' : me.guest ? 'gsGo' : 'startAsRole'))}</button>
      </div>
      ${me.guest ? '' : `<details class="mine"><summary>${esc(t('myAccount'))}</summary>
        <label for="mName">${esc(t('username'))}</label><input id="mName" value="${esc(me.username)}" maxlength="64" autocapitalize="off" spellcheck="false">
        <p class="small">${esc(t('nameHelp'))}</p>
        <label for="mMail">${esc(t('emailOptional'))}</label><input id="mMail" type="email" value="${esc(me.email ?? '')}" maxlength="254">
        <p class="small">${esc(t('mailHelp'))}</p>
        <label for="mOld">${esc(t('oldPassword'))}</label><input id="mOld" type="password" autocomplete="current-password">
        <button type="button" id="mSave" style="margin-top:6px">${esc(t('saveAccount'))}</button>
        <label for="mNew">${esc(t('newPassword'))}</label><input id="mNew" type="password" autocomplete="new-password" minlength="8">
        <button type="button" id="mPass" style="margin-top:6px">${esc(t('changePassword'))}</button>
      </details>`}
    </div>`;
  addEyes(el);
  bindLobby(el);
  if (lobbySide === 'admin' && !adminData) loadAdmin();
}

export function describe(n: OrgNode): string {
  const cmd = commandNode(org, { kind: 'side', side: n.side, node: n.id });
  return cmd ? `${t('youCommand')}: ${pathOf(cmd.id).map((x) => x.name).join(' › ')}` : t(squadOf(org, { kind: 'side', side: n.side, node: n.id }) ? 'squadMember' : 'observerOnly');
}

function treeHtml(side: Side, parent: string | null): string {
  const kids = org.filter((n) => n.side === side && n.parent === parent).sort((a, b) => (a.kind === 'pos' ? 0 : 1) - (b.kind === 'pos' ? 0 : 1) || bySort(a, b));
  if (!kids.length) return '';
  return `<ul>${kids.map((n) => {
    const sub = treeHtml(side, n.id);
    const open = pick && pathOf(pick).some((p) => p.id === n.id);
    const label = `<button type="button" data-node="${esc(n.id)}" class="node k-${n.kind} ${n.id === pick ? 'on' : ''}">
      <span class="kind">${esc(kindName(n.kind, side))}</span> ${esc(n.name)}${n.lead ? ' ★' : ''}</button>`;
    return sub ? `<li><details ${open || n.parent === null ? 'open' : ''}><summary>${label}</summary>${sub}</details></li>` : `<li>${label}</li>`;
  }).join('')}</ul>`;
}

function editHtml(n: OrgNode): string {
  const kinds = CHILD_KINDS[n.kind];
  return `<div class="edit">
    <h3>${esc(t('editOrg'))}</h3>
    <div class="row"><input id="eName" value="${esc(n.name)}" maxlength="60" aria-label="${esc(t('label'))}"><button type="button" id="eRename" style="flex:none">${esc(t('saveBtn'))}</button></div>
    ${n.kind === 'pos' ? `<label><input type="checkbox" id="eLead" ${n.lead ? 'checked' : ''}> ${esc(t('isLeader'))}</label>` : ''}
    ${kinds.length ? `<label>${esc(t('addChild'))}</label>
      <div class="row"><select id="eKind" style="flex:none;width:auto">${kinds.map((k) => `<option value="${k}">${esc(kindName(k, n.side))}</option>`).join('')}</select>
      <input id="eNew" maxlength="60" placeholder="${esc(t('label'))}"><button type="button" id="eAdd" style="flex:none">+</button></div>` : ''}
    ${n.parent ? `<button type="button" id="eDel" class="danger" style="margin-top:6px">${esc(t('deleteNode'))}</button>` : ''}
  </div>`;
}

function adminHtml(): string {
  if (!adminData) return `<p class="small">…</p>`;
  return `<p class="pickinfo">${esc(t('adminHelp'))}</p>
    <h3>${esc(t('structure'))}</h3>
    <div class="row"><button type="button" id="oExport">${esc(t('orgExport'))}</button><button type="button" id="oImport">${esc(t('orgImport'))}</button></div>
    <input type="file" id="oFile" accept=".json,application/json" hidden>
    <p class="small">${esc(t('orgImportHelp'))}</p>
    <h3>${esc(t('redCmdT'))}</h3>
    ${commanderHtml()}
    <h3>${esc(t('lrnT'))}</h3>
    ${learnedHtml(adminData.learned)}
    <h3>${esc(t('accounts'))}</h3>
    <label><input type="checkbox" id="aRegOpen" ${adminData.registration ? 'checked' : ''} ${adminData.registrationLocked ? 'disabled' : ''}> ${esc(t('registrationOpen'))}</label>
    <label><input type="checkbox" id="aVerify" ${adminData.emailVerify ? 'checked' : ''} ${adminData.mail ? '' : 'disabled'}> ${esc(t('emailVerifyOn'))}</label>
    ${adminData.mail ? '' : `<p class="small">${esc(t('noMailHelp'))}</p>`}
    <label>${esc(t('addUser'))}</label>
    <div class="row"><input id="nUser" maxlength="64" placeholder="${esc(t('username'))}"><input id="nMail" type="email" maxlength="254" placeholder="${esc(t('emailOptional'))}"><button type="button" id="nAdd" style="flex:none">+</button></div>
    <p class="small">${esc(t('addUserHelp'))}</p>
    <table class="users">${adminData.users.map((u) => `<tr><td>${esc(u.username)}${u.pwDefault ? ` <span class="small">(${esc(t('pwDefaultShort'))})</span>` : ''}${u.verified === false ? ` <span class="small">(${esc(t('unverified'))})</span>` : ''}</td><td>${esc(u.email ?? (u.hasEmail ? t('hasEmail') : ''))}</td>
      <td><label style="margin:0"><input type="checkbox" data-adm="${u.id}" ${u.admin ? 'checked' : ''} ${u.id === me?.id ? 'disabled' : ''}> admin</label></td>
      <td>${u.id === me?.id ? '' : `<button type="button" data-reset="${u.id}" title="${esc(t('resetPasswordHelp'))}">${esc(t('resetPassword'))}</button>`}${u.verified === false ? `<button type="button" data-verify="${u.id}">✓</button>` : ''}</td></tr>`).join('')}</table>`;
}

/** Punase ülem: kohaliku Ollama sisselülitamine ja mudeli valik. */
function commanderHtml(): string {
  const c = adminData!.commander;
  if (!c) return '';
  const models = c.models ?? [], pick = models.includes(c.model) ? c.model : models.find((m) => m.startsWith('eurollm')) ?? models[0] ?? '';
  return `<label><input type="checkbox" id="aCmdOn" ${c.on ? 'checked' : ''} ${models.length || c.on ? '' : 'disabled'}> ${esc(t('redCmdOn'))}</label>
    ${models.length ? `<label>${esc(t('redCmdModel'))}</label><select id="aCmdModel">${models.map((m) => `<option ${m === pick ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>` : ''}
    <p class="small">${esc(t(c.models ? 'redCmdHelp' : 'err_noOllama'))}</p>`;
}

async function loadAdmin() {
  try { const base = await api<any>('/api/admin');
    adminData = { ...base, commander: await api<any>('/api/admin/commander'), learned: await api<LearnedInfo>('/api/admin/learned') }; showLobby(); } catch (e) { showLobby(errText(e)); }
}

function bindLobby(el: HTMLElement) {
  const $ = (id: string) => document.getElementById(id);
  el.querySelectorAll<HTMLElement>('[data-side]').forEach((b) => (b.onclick = () => {
    lobbySide = b.dataset.side as typeof lobbySide; pick = null; sideChosen = true; showLobby();
  }));
  el.querySelectorAll<HTMLElement>('[data-node]').forEach((b) => (b.onclick = (e) => {
    e.preventDefault(); // ära ava/sulge puud, kui klõpsatakse sõlme nimel
    pick = b.dataset.node!; showLobby();
  }));
  $('lLogout')!.onclick = () => void (me?.guest ? leaveGuest() : logout());
  const cancel = $('lCancel');
  if (cancel) cancel.onclick = () => { sideChosen = false; pick = null; closeGate(); };
  $('lWatch')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('lGo')!.click(); });
  $('lGo')!.onclick = () => {
    if (lobbySide === 'watch') {
      const code = ($('lWatch') as HTMLInputElement).value.trim().toUpperCase();
      if (!isWatchCode(code)) { el.querySelector('.err')!.textContent = t('wtBad'); return; }
      // edasi käib see nagu mängu link: main.ts võtab koodi ja läheb mängu
      sessionStorage.setItem('tkm-join', code);
      role ??= anyRole(); sideChosen = false;
      closeGate();
      onReady();
      return;
    }
    const r: Role = lobbySide === 'admin' ? { kind: 'admin' } : { kind: 'side', side: lobbySide, node: pick! };
    if (!validRole(r)) return;
    role = r; sideChosen = false;
    try { roleStore().setItem(ROLE_KEY, JSON.stringify(r)); } catch { /* */ }
    closeGate();
    onReady();
  };
  const orgCall = async (fn: () => Promise<{ nodes: OrgNode[] }>) => {
    try { org = (await fn()).nodes; if (pick && !org.some((n) => n.id === pick)) pick = null; showLobby(); }
    catch (e) { showLobby(errText(e)); }
  };
  if ($('eRename')) $('eRename')!.onclick = () => orgCall(() => api(`/api/org/${pick}`, { name: ($('eName') as HTMLInputElement).value }, 'PATCH'));
  if ($('eLead')) ($('eLead') as HTMLInputElement).onchange = (e) => orgCall(() => api(`/api/org/${pick}`, { lead: (e.target as HTMLInputElement).checked }, 'PATCH'));
  if ($('eAdd')) $('eAdd')!.onclick = () => orgCall(() => api('/api/org', {
    parent: pick, kind: ($('eKind') as HTMLSelectElement).value as OrgKind, name: ($('eNew') as HTMLInputElement).value, lead: false,
  }));
  const del = $('eDel');
  if (del) del.onclick = () => {
    // kaheastmeline kinnitus (kustutab ka kõik, mis selle all on)
    if (del.dataset.sure) return orgCall(() => api(`/api/org/${pick}`, undefined, 'DELETE'));
    del.dataset.sure = '1'; del.textContent = t('deleteSure');
  };
  if ($('aRegOpen')) ($('aRegOpen') as HTMLInputElement).onchange = async (e) => {
    try { await api('/api/admin/registration', { open: (e.target as HTMLInputElement).checked }); adminData = null; loadAdmin(); } catch (ex) { showLobby(errText(ex)); }
  };
  if ($('aVerify')) ($('aVerify') as HTMLInputElement).onchange = async (e) => {
    try { await api('/api/admin/email-verify', { on: (e.target as HTMLInputElement).checked }); adminData = null; loadAdmin(); } catch (ex) { showLobby(errText(ex)); }
  };
  const saveCommander = async () => {
    const on = ($('aCmdOn') as HTMLInputElement).checked, model = ($('aCmdModel') as HTMLSelectElement | null)?.value ?? '';
    try { adminData!.commander = await api('/api/admin/commander', { on, model }); showLobby(); } catch (ex) { adminData = null; showLobby(errText(ex)); }
  };
  if ($('aCmdOn')) ($('aCmdOn') as HTMLInputElement).onchange = saveCommander;
  if ($('aCmdModel')) ($('aCmdModel') as HTMLSelectElement).onchange = () => { if (($('aCmdOn') as HTMLInputElement).checked) saveCommander(); };
  bindLearned((x, msg) => { if (adminData && x) adminData.learned = x; showLobby(msg); });
  if ($('oExport')) $('oExport')!.onclick = () => {
    const blob = new Blob([JSON.stringify({ format: 'tkm-org', version: 1, nodes: org }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'struktuur.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  if ($('oImport')) $('oImport')!.onclick = () => ($('oFile') as HTMLInputElement).click();
  if ($('oFile')) ($('oFile') as HTMLInputElement).onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      org = (await api<{ nodes: OrgNode[] }>('/api/org/import', { nodes: Array.isArray(raw) ? raw : raw.nodes })).nodes;
      org = roodNames(org);
      pick = null;
      showLobby(t('orgImported'));
    } catch (ex) { showLobby(ex instanceof SyntaxError ? t('err_badOrg') : errText(ex)); }
  };
  if ($('nAdd')) $('nAdd')!.onclick = async () => {
    try {
      adminData!.users = (await api('/api/admin/users', { username: ($('nUser') as HTMLInputElement).value, email: ($('nMail') as HTMLInputElement).value })).users;
      showLobby(t('userAdded'));
    } catch (ex) { showLobby(errText(ex)); }
  };
  const patchUser = async (id: string, body: object, msg = '') => {
    try { adminData!.users = (await api(`/api/admin/users/${id}`, body, 'PATCH')).users; showLobby(msg); } catch (ex) { showLobby(errText(ex)); }
  };
  el.querySelectorAll<HTMLElement>('[data-reset]').forEach((b) => (b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('deleteSure'); return; }
    patchUser(b.dataset.reset!, { resetPassword: true }, t('passwordReset'));
  }));
  el.querySelectorAll<HTMLElement>('[data-verify]').forEach((b) => (b.onclick = () => patchUser(b.dataset.verify!, { verified: true })));
  el.querySelectorAll<HTMLInputElement>('[data-adm]').forEach((c) => (c.onchange = async () => {
    try { adminData!.users = (await api(`/api/admin/users/${c.dataset.adm}`, { admin: c.checked }, 'PATCH')).users; showLobby(); } catch (ex) { showLobby(errText(ex)); }
  }));
  if (me?.guest) return;
  // viga jääb samale vormile, et sisestatud nimi ja aadress ei kaoks
  $('mSave')!.onclick = async () => {
    const v = (id: string) => ($(id) as HTMLInputElement).value;
    try {
      const r = await api<{ user: Me; mail?: boolean }>('/api/account', { username: v('mName'), email: v('mMail'), password: v('mOld') });
      const renamed = r.user.username !== me!.username;
      me = r.user; adminData = null;
      showLobby([renamed ? t('nameChanged') : t('saved'), r.mail === true ? t('mailSent') : r.mail === false ? t('mailNotSent') : ''].join(' ').trim());
    } catch (ex) { el.querySelector('.err')!.textContent = errText(ex); }
  };
  $('mPass')!.onclick = async () => {
    try {
      await api('/api/password', { old: ($('mOld') as HTMLInputElement).value, password: ($('mNew') as HTMLInputElement).value });
      showLobby(t('passwordChanged'));
    } catch (ex) { showLobby(errText(ex)); }
  };
}

// ------------------------------------------------------------ häired
let events: EventSource | null = null;
const SEEN_KEY = 'tkm-alert-seen';

/**
 * Häired (näiteks "ANDMEKANAL KOMPROMITEERITUD") tulevad serverist kohe avatud ühenduse kaudu.
 * Kui ekraan oli kinni, näidatakse ühenduse avamisel viimase ööpäeva nägemata häired.
 */
function startAlerts() {
  if (events || typeof EventSource === 'undefined') return;
  events = new EventSource('/api/events');
  events.addEventListener('alert', (e) => { try { showAlert(JSON.parse((e as MessageEvent).data)); } catch { /* */ } });
  events.onopen = async () => {
    try {
      const { alerts } = await api<{ alerts: { id: number; t: number; text: string }[] }>('/api/alerts');
      const seen = Number(localStorage.getItem(SEEN_KEY) || 0);
      for (const a of alerts) if (a.id > seen && Date.now() - a.t < 24 * 3600_000) showAlert(a);
    } catch { /* */ }
  };
}

function showAlert(a: { id: number; text: string }) {
  if (document.querySelector(`[data-alert="${a.id}"]`)) return;
  const el = document.createElement('div');
  el.className = 'alert';
  el.dataset.alert = String(a.id);
  el.setAttribute('role', 'alertdialog');
  el.innerHTML = `<div><h2>⚠ ${esc(t('alertTitle'))}</h2><p>${esc(a.text)}</p><button type="button" class="on">${esc(t('alertAck'))}</button></div>`;
  el.querySelector('button')!.addEventListener('click', () => {
    try { if (a.id > Number(localStorage.getItem(SEEN_KEY) || 0)) localStorage.setItem(SEEN_KEY, String(a.id)); } catch { /* */ }
    el.remove();
  });
  document.body.appendChild(el);
}

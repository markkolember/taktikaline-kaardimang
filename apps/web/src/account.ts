/**
 * Kontod ja rolli valik: sisselogimine, konto loomine (e-post valikuline), parooli seadmine ühekordse
 * lingiga ning pärast sisselogimist rolli valik struktuuripuust (pool + pataljon / kompanii / rühm / jagu /
 * ametikoht) või admin. Admin saab siin struktuuri ja kontosid muuta.
 */
import { CHILD_KINDS, commandNode, type OrgKind, type OrgNode, type Role, type Side } from '@tkm/engine';
import { t, type Key } from './i18n';

export interface Me { id: number; username: string; email: string | null; admin: boolean }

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
let cfg = { registration: true, mail: false };

export const currentUser = () => me;
export const currentRole = () => role;
export const orgNodes = () => org;

const ROLE_KEY = 'tkm-role';
function savedRole(): Role | null {
  try { return JSON.parse(localStorage.getItem(ROLE_KEY) || 'null'); } catch { return null; }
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
  const setup = location.hash.match(/^#setup=([\w-]{10,100})$/);
  if (setup) {
    history.replaceState(null, '', location.pathname + location.search);
    return showSetup(setup[1]);
  }
  try {
    const r = await api<{ user: Me | null; registration: boolean; mail: boolean }>('/api/me');
    cfg = { registration: r.registration, mail: r.mail };
    me = r.user;
    if (!me) return showLogin();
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

function showLogin(tab: 'login' | 'register' | 'forgot' = 'login', err = '', note = '') {
  const el = openGate();
  const reg = tab === 'register', forgot = tab === 'forgot';
  el.innerHTML = `
    <form class="card" id="authForm" autocomplete="on">
      <h2>${esc(t('appTitle'))}</h2>
      <div class="tabs2">
        <button type="button" id="aLogin" class="${tab === 'login' ? 'on' : ''}">${esc(t('login'))}</button>
        ${cfg.registration ? `<button type="button" id="aReg" class="${reg ? 'on' : ''}">${esc(t('register'))}</button>` : ''}
      </div>
      ${forgot ? `<p class="small">${esc(t('forgotHelp'))}</p>` : ''}
      <label for="aUser">${esc(t(forgot ? 'usernameOrEmail' : 'username'))}</label>
      <input id="aUser" name="username" autocomplete="username" required minlength="3" maxlength="${forgot ? 254 : 64}" autofocus>
      ${forgot ? '' : `<label for="aPass">${esc(t('password'))}</label>
      <input id="aPass" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required ${reg ? 'minlength="8"' : ''} maxlength="200">`}
      ${reg ? `
        <label for="aPass2">${esc(t('password2'))}</label>
        <input id="aPass2" type="password" autocomplete="new-password" required minlength="8" maxlength="200">
        <label for="aMail">${esc(t('emailOptional'))}</label>
        <input id="aMail" type="email" autocomplete="email" maxlength="254">
        <p class="small">${esc(t('noEmailHelp'))}</p>` : ''}
      <p class="note" role="status">${esc(note)}</p>
      <p class="err" role="alert">${esc(err)}</p>
      <button type="submit" class="on wide">${esc(reg ? t('createAccount') : forgot ? t('sendLink') : t('login'))}</button>
      ${tab === 'login' && cfg.mail ? `<button type="button" id="aForgot" class="link">${esc(t('forgot'))}</button>` : ''}
      ${cfg.registration ? '' : `<p class="small">${esc(t('regClosedHelp'))}</p>`}
    </form>`;
  addEyes(el);
  (document.getElementById('aLogin') as HTMLButtonElement).onclick = () => showLogin('login');
  const regBtn = document.getElementById('aReg');
  if (regBtn) regBtn.onclick = () => showLogin('register');
  const forgotBtn = document.getElementById('aForgot');
  if (forgotBtn) forgotBtn.onclick = () => showLogin('forgot');
  (document.getElementById('authForm') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const v = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
    const errEl = el.querySelector('.err')!;
    if (reg && v('aPass') !== v('aPass2')) { errEl.textContent = t('passwordsDiffer'); return; }
    try {
      if (forgot) { await api('/api/forgot', { username: v('aUser') }); return showLogin('login', '', t('forgotSent')); }
      const r = await api<{ user: Me }>(reg ? '/api/register' : '/api/login', reg
        ? { username: v('aUser'), password: v('aPass'), email: v('aMail') }
        : { username: v('aUser'), password: v('aPass') });
      me = r.user;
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
  org = (await api<{ nodes: OrgNode[] }>('/api/org')).nodes;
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
let lobbySide: Side | 'admin' = 'b';
let pick: string | null = null;
let adminData: { users: Me[]; registration: boolean; registrationLocked: boolean } | null = null;

/** Rolli valik. Kutsutakse pärast sisselogimist ja ülemise riba nupust "Vaheta rolli". */
export function showLobby(err = '') {
  const el = openGate();
  if (!me) return;
  const cur = role ?? savedRole();
  if (!pick && cur?.kind === 'side') { lobbySide = cur.side; pick = cur.node; }
  if (lobbySide === 'admin' && !me.admin) lobbySide = 'b';
  const sideBtn = (s: Side | 'admin', label: string, cls: string) =>
    `<button type="button" data-side="${s}" class="${cls} ${lobbySide === s ? 'on' : ''}">${esc(label)}</button>`;
  const sel = pick ? org.find((n) => n.id === pick && n.side === lobbySide) : undefined;
  el.innerHTML = `
    <div class="card lobby">
      <div class="row" style="align-items:baseline">
        <h2 style="flex:1">${esc(t('chooseRole'))}</h2>
        <span class="small">${esc(me.username)}</span>
        <button type="button" id="lLogout" style="flex:none">${esc(t('logout'))}</button>
      </div>
      <p class="small">${esc(t('chooseRoleHelp'))}</p>
      <div class="sides">
        ${sideBtn('b', t('sideB'), 'sb')}${sideBtn('r', t('sideR'), 'sr')}${me.admin ? sideBtn('admin', t('roleAdmin'), 'sa') : ''}
      </div>
      ${lobbySide === 'admin' ? adminHtml() : `
        <div class="tree">${treeHtml(lobbySide, null)}</div>
        ${sel ? `<p class="pickinfo">${esc(describe(sel))}</p>` : `<p class="small">${esc(t('pickNode'))}</p>`}
        ${me.admin && sel ? editHtml(sel) : ''}`}
      <p class="err" role="alert">${esc(err)}</p>
      <div class="row">
        ${role ? `<button type="button" id="lCancel">${esc(t('cancel'))}</button>` : ''}
        <button type="button" id="lGo" class="on" ${lobbySide === 'admin' || sel ? '' : 'disabled'}>${esc(t('startAsRole'))}</button>
      </div>
      <details class="mine"><summary>${esc(t('myAccount'))}</summary>
        <label for="mMail">${esc(t('emailOptional'))}</label>
        <div class="row"><input id="mMail" type="email" value="${esc(me.email ?? '')}" maxlength="254"><button type="button" id="mMailSave" style="flex:none">${esc(t('saveBtn'))}</button></div>
        <label for="mOld">${esc(t('oldPassword'))}</label><input id="mOld" type="password" autocomplete="current-password">
        <label for="mNew">${esc(t('newPassword'))}</label><input id="mNew" type="password" autocomplete="new-password" minlength="8">
        <button type="button" id="mPass" style="margin-top:6px">${esc(t('changePassword'))}</button>
      </details>
    </div>`;
  addEyes(el);
  bindLobby(el);
  if (lobbySide === 'admin' && !adminData) loadAdmin();
}

function describe(n: OrgNode): string {
  const cmd = commandNode(org, { kind: 'side', side: n.side, node: n.id });
  return cmd ? `${t('youCommand')}: ${pathOf(cmd.id).map((x) => x.name).join(' › ')}` : t('observerOnly');
}

function treeHtml(side: Side, parent: string | null): string {
  const kids = org.filter((n) => n.side === side && n.parent === parent).sort((a, b) => (a.kind === 'pos' ? 0 : 1) - (b.kind === 'pos' ? 0 : 1) || bySort(a, b));
  if (!kids.length) return '';
  return `<ul>${kids.map((n) => {
    const sub = treeHtml(side, n.id);
    const open = pick && pathOf(pick).some((p) => p.id === n.id);
    const label = `<button type="button" data-node="${esc(n.id)}" class="node k-${n.kind} ${n.id === pick ? 'on' : ''}">
      <span class="kind">${esc(t(('k_' + n.kind) as Key))}</span> ${esc(n.name)}${n.lead ? ' ★' : ''}</button>`;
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
      <div class="row"><select id="eKind" style="flex:none;width:auto">${kinds.map((k) => `<option value="${k}">${esc(t(('k_' + k) as Key))}</option>`).join('')}</select>
      <input id="eNew" maxlength="60" placeholder="${esc(t('label'))}"><button type="button" id="eAdd" style="flex:none">+</button></div>` : ''}
    ${n.parent ? `<button type="button" id="eDel" class="danger" style="margin-top:6px">${esc(t('deleteNode'))}</button>` : ''}
  </div>`;
}

function adminHtml(): string {
  if (!adminData) return `<p class="small">…</p>`;
  return `<p class="pickinfo">${esc(t('adminHelp'))}</p>
    <h3>${esc(t('accounts'))}</h3>
    <label><input type="checkbox" id="aRegOpen" ${adminData.registration ? 'checked' : ''} ${adminData.registrationLocked ? 'disabled' : ''}> ${esc(t('registrationOpen'))}</label>
    <table class="users">${adminData.users.map((u) => `<tr><td>${esc(u.username)}</td><td>${esc(u.email ?? '')}</td>
      <td><label style="margin:0"><input type="checkbox" data-adm="${u.id}" ${u.admin ? 'checked' : ''} ${u.id === me?.id ? 'disabled' : ''}> admin</label></td></tr>`).join('')}</table>`;
}

async function loadAdmin() {
  try { adminData = await api('/api/admin'); showLobby(); } catch (e) { showLobby(errText(e)); }
}

function bindLobby(el: HTMLElement) {
  const $ = (id: string) => document.getElementById(id);
  el.querySelectorAll<HTMLElement>('[data-side]').forEach((b) => (b.onclick = () => {
    lobbySide = b.dataset.side as Side | 'admin'; pick = null; showLobby();
  }));
  el.querySelectorAll<HTMLElement>('[data-node]').forEach((b) => (b.onclick = (e) => {
    e.preventDefault(); // ära ava/sulge puud, kui klõpsatakse sõlme nimel
    pick = b.dataset.node!; showLobby();
  }));
  $('lLogout')!.onclick = logout;
  const cancel = $('lCancel');
  if (cancel) cancel.onclick = () => { closeGate(); };
  $('lGo')!.onclick = () => {
    const r: Role = lobbySide === 'admin' ? { kind: 'admin' } : { kind: 'side', side: lobbySide, node: pick! };
    if (!validRole(r)) return;
    role = r;
    try { localStorage.setItem(ROLE_KEY, JSON.stringify(r)); } catch { /* */ }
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
  el.querySelectorAll<HTMLInputElement>('[data-adm]').forEach((c) => (c.onchange = async () => {
    try { adminData!.users = (await api(`/api/admin/users/${c.dataset.adm}`, { admin: c.checked }, 'PATCH')).users; showLobby(); } catch (ex) { showLobby(errText(ex)); }
  }));
  $('mMailSave')!.onclick = async () => {
    try { me = (await api<{ user: Me }>('/api/email', { email: ($('mMail') as HTMLInputElement).value })).user; showLobby(t('saved')); } catch (ex) { showLobby(errText(ex)); }
  };
  $('mPass')!.onclick = async () => {
    try {
      await api('/api/password', { old: ($('mOld') as HTMLInputElement).value, password: ($('mNew') as HTMLInputElement).value });
      showLobby(t('passwordChanged'));
    } catch (ex) { showLobby(errText(ex)); }
  };
}

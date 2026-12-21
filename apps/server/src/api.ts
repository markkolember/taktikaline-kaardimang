import type { IncomingMessage, ServerResponse } from 'node:http';
import { ORG_KINDS, type OrgKind } from '@tkm/engine';
import type { Db, User } from './db.js';
import {
  Limiter, Sessions, checkPassword, clientIp, hashPassword, makeSetupToken, normEmail, normUsername, sameOrigin, sha256, verifyPassword,
} from './auth.js';
import { createMailer, publicUrl, type Mailer } from './mail.js';

/** Mida brauser kontost näeb (parooli räsi ei lähe kunagi välja). */
export const publicUser = (u: User) => ({ id: u.id, username: u.username, email: u.email, admin: u.admin });

/** Veateated on koodid (brauser tõlgib need i18n sõnastiku järgi, võti err_<kood>). */
class HttpError extends Error { constructor(public status: number, code: string) { super(code); } }

async function body(req: IncomingMessage): Promise<any> {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'badRequest');
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > 64 * 1024) throw new HttpError(413, 'tooBig'); chunks.push(c as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new HttpError(400, 'badRequest'); }
}

/**
 * Kontode, struktuuripuu ja seadete API aadressil /api/...
 * Registreerumine ei tee kunagi kedagi adminiks: esimene admin luuakse serveris käsuga (vt admin.ts).
 */
export class Api {
  private loginFail = new Limiter(10, 15 * 60_000);
  private regLimit = new Limiter(5, 60 * 60_000);
  /** Parooli lingi küsimised: aadressi ja konto kaupa, lisaks kogu serveri päevane ülempiir. */
  private mailIp = new Limiter(10, 60 * 60_000);
  private mailUser = new Limiter(3, 60 * 60_000);
  private mailAll = new Limiter(100, 24 * 60 * 60_000);
  /** Kutsutakse, kui struktuur muutub (mängutoad arvutavad käsuõigused ümber). */
  onOrgChange: () => void = () => {};

  constructor(private db: Db, private sessions: Sessions, private mailer: Mailer = createMailer()) {}

  registrationOpen() { return (process.env.REGISTRATION || this.db.setting('registration') || 'open') !== 'closed'; }

  private config() { return { registration: this.registrationOpen(), mail: this.mailer.enabled && !!publicUrl() }; }

  /** Saadab konto registreeritud aadressile ühekordse lingi, millega saab panna uue parooli. */
  private sendReset(u: User) {
    if (!u.email || this.mailUser.blocked(`u:${u.id}`) || this.mailAll.blocked('all')) return;
    this.mailUser.hit(`u:${u.id}`); this.mailAll.hit('all');
    const tok = makeSetupToken(this.db, u.id, 2);
    // vastust ei jäeta kirja taha ootama: nii ei reeda ka vastuse aeg, kas konto on olemas
    void this.mailer.send(u.email, 'Kaardimäng: uus parool / new password', [
      `Tere, ${u.username}!`, '',
      'Uue parooli saad panna selle lingiga (kehtib 2 tundi, ühe korra):', `${publicUrl()}/#setup=${tok}`, '',
      'Kui link ei avane, on mängu aadress vahepeal muutunud: küsi mängu lehel uus link.',
      'Kui sa seda ei küsinud, ära tee midagi. Sinu parool jääb samaks.', '',
      'Use the link above to set a new password (valid for 2 hours, once). If you did not ask for this, ignore this email.', '',
    ].join('\n'));
  }

  async handle(req: IncomingMessage, res: ServerResponse, path: string) {
    const send = (status: number, data: unknown, cookie?: string) => {
      const h: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
      if (cookie) h['set-cookie'] = cookie;
      res.writeHead(status, h).end(JSON.stringify(data));
    };
    try {
      const method = req.method || 'GET';
      if (method !== 'GET' && !sameOrigin(req)) throw new HttpError(403, 'forbidden');
      const me = this.sessions.user(req);
      const need = () => { if (!me) throw new HttpError(401, 'login'); return me; };
      const needAdmin = () => { if (!need().admin) throw new HttpError(403, 'adminOnly'); return me!; };
      const route = `${method} ${path}`;
      const ip = clientIp(req);

      if (route === 'GET /api/config') return send(200, this.config());
      if (route === 'GET /api/me') return send(200, { user: me ? publicUser(me) : null, ...this.config() });

      if (route === 'POST /api/register') {
        if (!this.registrationOpen()) throw new HttpError(403, 'regClosed');
        if (this.regLimit.blocked(ip)) throw new HttpError(429, 'tooMany');
        const b = await body(req);
        const username = normUsername(b.username);
        if (!username) throw new HttpError(400, 'badUsername');
        const pwErr = checkPassword(b.password);
        if (pwErr) throw new HttpError(400, pwErr);
        const email = normEmail(b.email);
        if (email === undefined) throw new HttpError(400, 'badEmail');
        if (this.db.userByName(username)) throw new HttpError(409, 'userExists');
        this.regLimit.hit(ip);
        const u = this.db.createUser(username, await hashPassword(String(b.password)), email);
        return send(200, { user: publicUser(u) }, this.sessions.cookie(req, u));
      }

      if (route === 'POST /api/login') {
        const b = await body(req);
        const username = normUsername(b.username) ?? '';
        const keys = [`ip:${ip}`, `u:${username}`];
        if (keys.some((k) => this.loginFail.blocked(k))) throw new HttpError(429, 'tooMany');
        const u = username ? this.db.userByName(username) : null;
        const ok = await verifyPassword(String(b.password ?? ''), u?.pass);
        if (!u || !ok) { keys.forEach((k) => this.loginFail.hit(k)); throw new HttpError(401, 'badLogin'); }
        keys.forEach((k) => this.loginFail.reset(k));
        return send(200, { user: publicUser(u) }, this.sessions.cookie(req, u));
      }

      if (route === 'POST /api/logout') return send(200, { ok: true }, this.sessions.cookie(req, null));

      // unustatud parool: kasutajanimi või e-post. Vastus on alati sama, et kontosid ei saaks välja uurida.
      if (route === 'POST /api/forgot') {
        const b = await body(req);
        if (!this.config().mail) throw new HttpError(400, 'noMail');
        if (this.mailIp.blocked(ip)) throw new HttpError(429, 'tooMany');
        this.mailIp.hit(ip);
        const name = normUsername(b.username), email = normEmail(b.username);
        const found = new Map<number, User>();
        const byName = name ? this.db.userByName(name) : null;
        if (byName) found.set(byName.id, byName);
        if (email) for (const u of this.db.usersByEmail(email)) found.set(u.id, u);
        for (const u of found.values()) this.sendReset(u);
        return send(200, { ok: true });
      }

      // seadistuslink: konto omanik paneb ise parooli (link kehtib ühe korra)
      if (route === 'POST /api/setup') {
        if (this.loginFail.blocked(`ip:${ip}`)) throw new HttpError(429, 'tooMany');
        const b = await body(req);
        const u = typeof b.token === 'string' && b.token.length < 100 ? this.db.userBySetupToken(sha256(b.token)) : null;
        if (!u) { this.loginFail.hit(`ip:${ip}`); throw new HttpError(400, 'badLink'); }
        const pwErr = checkPassword(b.password);
        if (pwErr) throw new HttpError(400, pwErr);
        this.db.setPassword(u.id, await hashPassword(String(b.password)));
        const fresh = this.db.userById(u.id)!;
        return send(200, { user: publicUser(fresh) }, this.sessions.cookie(req, fresh));
      }

      if (route === 'POST /api/password') {
        const u = need();
        const b = await body(req);
        if (!(await verifyPassword(String(b.old ?? ''), u.pass))) throw new HttpError(400, 'wrongPassword');
        const pwErr = checkPassword(b.password);
        if (pwErr) throw new HttpError(400, pwErr);
        this.db.setPassword(u.id, await hashPassword(String(b.password)));
        return send(200, { ok: true }, this.sessions.cookie(req, this.db.userById(u.id)));
      }

      if (route === 'POST /api/email') {
        const u = need();
        const email = normEmail((await body(req)).email);
        if (email === undefined) throw new HttpError(400, 'badEmail');
        this.db.setEmail(u.id, email);
        return send(200, { user: publicUser(this.db.userById(u.id)!) });
      }

      // ------------------------------------------------ struktuuripuu
      if (route === 'GET /api/org') { need(); return send(200, { nodes: this.db.org() }); }
      if (route === 'POST /api/org') {
        needAdmin();
        const b = await body(req);
        const kind = String(b.kind) as OrgKind;
        if (!ORG_KINDS.includes(kind)) throw new HttpError(400, 'badKind');
        const name = String(b.name ?? '').trim().slice(0, 60);
        if (!name) throw new HttpError(400, 'noName');
        try { this.db.addOrg(String(b.parent), kind, name, !!b.lead); } catch (e) { throw new HttpError(400, (e as Error).message); }
        this.onOrgChange();
        return send(200, { nodes: this.db.org() });
      }
      const orgM = path.match(/^\/api\/org\/([\w.-]{1,64})$/);
      if (orgM && (method === 'PATCH' || method === 'DELETE')) {
        needAdmin();
        try {
          if (method === 'DELETE') this.db.deleteOrg(orgM[1]);
          else {
            const b = await body(req);
            const name = b.name === undefined ? undefined : String(b.name).trim().slice(0, 60);
            if (name === '') throw new Error('noName');
            this.db.updateOrg(orgM[1], { name, lead: b.lead === undefined ? undefined : !!b.lead });
          }
        } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, (e as Error).message); }
        this.onOrgChange();
        return send(200, { nodes: this.db.org() });
      }

      // ------------------------------------------------ admin: kasutajad ja seaded
      if (route === 'GET /api/admin') {
        needAdmin();
        return send(200, { users: this.db.users().map(publicUser), registration: this.registrationOpen(), registrationLocked: !!process.env.REGISTRATION });
      }
      if (route === 'POST /api/admin/registration') {
        needAdmin();
        this.db.setSetting('registration', (await body(req)).open ? 'open' : 'closed');
        return send(200, { registration: this.registrationOpen() });
      }
      const userM = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (userM && method === 'PATCH') {
        const a = needAdmin();
        const id = Number(userM[1]);
        if (id === a.id) throw new HttpError(400, 'selfAdmin');
        if (!this.db.userById(id)) throw new HttpError(404, 'notFound');
        const b = await body(req);
        if (b.admin !== undefined) this.db.setAdmin(id, !!b.admin);
        if (b.logout) this.db.bumpTokens(id);
        return send(200, { users: this.db.users().map(publicUser) });
      }

      throw new HttpError(404, 'notFound');
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      console.error('API viga:', (e as Error).message);
      return send(500, { error: 'server' });
    }
  }
}

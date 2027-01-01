import type { IncomingMessage, ServerResponse } from 'node:http';
import { copyName, shortName } from './names.js';
import { randomBytes, randomInt } from 'node:crypto';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { BRIEF_TIERS, tiersOf, isEnemyKey, isSheetKey, parseEnemy, ORG_KINDS, coverReplay, parseRole, serializeScenario, forceOf, forceOrg, orgToSide, parseTactic, validateOrg, parseScenario, type OrgKind, type Replay, type Side } from '@tkm/engine';
import type { Alert, Db, User } from './db.js';
import {
  Limiter, Sessions, checkPassword, clientIp, guestName, hashPassword, makeSetupToken, normEmail, normUsername, sameOrigin, sha256, verifyPassword,
  type Guest,
} from './auth.js';
import { toLngLat, type Scenario } from '@tkm/engine';
import { Ops, dropForeign, publicFor } from './ops.js';
import type { GuestGame, JoinGame, OpenGame } from './rooms.js';
import { WeatherSource } from './weather.js';
import { MapFiles } from './maps.js';
import { Ollama } from './ollama.js';
import { Lessons } from './lessons.js';
import { createMailer, publicUrl, type Mailer } from './mail.js';

/** Mida brauser kontost näeb (parooli räsi ei lähe kunagi välja). */
export const publicUser = (u: User) => ({ id: u.id, username: u.username, email: u.email, admin: u.admin, pwDefault: u.pwDefault });

/** Häire tekst, mis läheb kõigile, kui keegi logib sisse tagurpidi parooliga. */
export const ALERT_TEXT = 'ANDMEKANAL KOMPROMITEERITUD';

/** Kõige rohkem salvestatud struktuurimalle. */
const TEMPLATES_MAX = 50;
const TACTICS_MAX = 100;
/** Ühe plaani suurim maht (JSON) ja plaanide arv konto kohta. */
const PLAN_MAX = 2 * 1024 * 1024, PLANS_PER_USER = 200;

/** Nii kaua pärast mängu aegumist küsitakse adminilt kustutamise kohta, ja nii palju antakse mängule vajadusel aega juurde. */
const ASK_AFTER = 7 * 24 * 3600_000, EXTEND = 30 * 24 * 3600_000;

/** Veateated on koodid (brauser tõlgib need i18n sõnastiku järgi, võti err_<kood>). */
/** Kelle poolel kasutaja lõppenud mängus oli. Vanemas kirjes on ainult nimed; kui poolt ei leia, siis null. */
const playedSide = (d: any, u: { id: number; username: string }): Side | null => {
  const s = d.sides?.[u.id] ?? d.players?.find((p: any) => p.name === u.username)?.side;
  return s === 'b' || s === 'r' ? s : null;
};

class HttpError extends Error { constructor(public status: number, code: string) { super(code); } }

/** Nimi, mille kasutaja uuele koopiale või ümbernimetamisel andis: tühi ei sobi. */
function givenName(x: unknown): string {
  const name = typeof x === 'string' ? x.trim().slice(0, 80) : '';
  if (!name) throw new HttpError(400, 'noName');
  return name;
}

async function body(req: IncomingMessage, limit = 64 * 1024): Promise<any> {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'badRequest');
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, 'tooBig'); chunks.push(c as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new HttpError(400, 'badRequest'); }
}

/**
 * Kontode, struktuuripuu ja seadete API aadressil /api/...
 * Registreerumine ei tee kunagi kedagi adminiks: esimene admin luuakse serveris käsuga (vt admin.ts).
 */
export class Api {
  private loginFail = new Limiter(10, 15 * 60_000);
  private pwFail = new Limiter(10, 15 * 60_000);
  private regLimit = new Limiter(5, 60 * 60_000);
  /** Parooli lingi küsimised: aadressi ja konto kaupa, lisaks kogu serveri päevane ülempiir. */
  private mailIp = new Limiter(10, 60 * 60_000);
  private mailUser = new Limiter(3, 60 * 60_000);
  private mailAll = new Limiter(100, 24 * 60 * 60_000);
  private alertLimit = new Limiter(1, 10 * 60_000);
  /** Avatud sündmuste ühendused (häired jõuavad kohe kõigi ekraanile). */
  private streams = new Set<{ res: ServerResponse; user: number }>();
  readonly ops: Ops;
  /** Kutsutakse, kui struktuur muutub (mängutoad arvutavad käsuõigused ümber). */
  /** Käimasolevad mängud, mille saab valmis mängude loendist valida (rooms.ts). */
  openGames: (user: number, admin: boolean) => OpenGame[] = () => [];
  /** Liitumiskood valmis mängule (rooms.ts). */
  prepareGame: (op: number, user: number) => { code: string; expires: number } = () => { throw new HttpError(404, 'noOp'); };
  /** Vaatleja kood: teeb (või annab olemasoleva) või tühistab (rooms.ts). */
  watchCode: (code: string, on: boolean) => string | null = () => { throw new HttpError(404, 'noGame'); };
  /** Mäng, kuhu külaline selle koodiga pääseb (rooms.ts). */
  guestGame: (code: string, guest: number | null) => GuestGame | null = () => null;
  /** Valed koodid: ühelt aadressilt ja kogu serveris. */
  private guestIp = new Limiter(10, 15 * 60_000);
  private guestAll = new Limiter(2000, 15 * 60_000);
  /** Struktuur, millest külaline oma koha valib. Varustust ta ei näe. */
  private guestAnswer(g: Guest, game: GuestGame) { return { guest: { id: g.id, username: g.username }, game: { code: game.code, name: game.name, ai: game.ai, ...(game.watch ? { watch: true } : {}) }, nodes: this.db.org().map(({ kit: _kit, ...n }) => n) }; }
  /** Mängud, millega kasutaja saab liituda ilma koodi küsimata: avalikud ja need, kus ta juba osaleb. */
  joinGames: (user: number) => JoinGame[] = () => [];
  onOrgChange: () => void = () => {};
  /** Kutsutakse, kui kasutaja vahetas nime (pooleli mängud ja avatud ühendused saavad uue nime). */
  /** Mäng kustutati: lõppenud mängutuba ei tohi seda hiljem hoidlasse tagasi panna. */
  onDelete: (code: string) => void = () => {};
  onRename: (id: number, old: string, name: string) => void = () => {};

  constructor(private db: Db, private sessions: Sessions, private mailer: Mailer = createMailer(), private weather = new WeatherSource(), readonly maps = new MapFiles(null), readonly ollama = new Ollama(), readonly lessons = new Lessons(db)) {
    this.ops = new Ops(db, () => db.org());
    // ühendus ei tohi vahendaja (Cloudflare) jaoks liiga kauaks vaikseks jääda
    setInterval(() => { for (const s of this.streams) s.res.write(': ok\n\n'); }, 45_000).unref();
  }

  /** Kas admin on kohaliku keelemudeli vastase ülemaks sisse lülitanud, ja milline mudel. */
  redCommander() { return { on: this.db.setting('redOllama') === 'on', model: this.db.setting('redModel') ?? '' }; }

  registrationOpen() { return (process.env.REGISTRATION || this.db.setting('registration') || 'open') !== 'closed'; }
  /** Kas e-kirju saab saata (saatmiskäsk ja mängu avalik aadress linkide jaoks on seadistatud). */
  mailReady() { return this.mailer.enabled && !!publicUrl(); }
  /** Kas uus konto tuleb e-postiga kinnitada (admin lülitab sisse; vajab e-posti saatmist). */
  emailVerify() { return this.mailReady() && this.db.setting('emailVerify') === 'on'; }

  private sendVerify(u: User) {
    if (!u.email || this.mailUser.blocked(`u:${u.id}`) || this.mailAll.blocked('all')) return;
    this.mailUser.hit(`u:${u.id}`); this.mailAll.hit('all');
    const tok = randomBytes(24).toString('base64url');
    this.db.setVerifyToken(u.id, sha256(tok), Date.now() + 48 * 3600_000);
    void this.mailer.send(u.email, 'Kaardimäng: kinnita konto / confirm account',
      `Tere, ${u.username}!\n\nKinnita oma konto selle lingiga (kehtib 48 tundi):\n${publicUrl()}/#verify=${tok}\n\nKui sa kontot ei loonud, ära tee midagi.\n\nOpen the link above to confirm your account.\n`);
  }

  /** Praegune parool enne konto muutmist: lahti jäetud arvutist ei saa kontot üle võtta. */
  private async confirmPassword(u: User, raw: unknown) {
    if (this.pwFail.blocked(`u:${u.id}`)) throw new HttpError(429, 'tooMany');
    if (await verifyPassword(String(raw ?? ''), u.pass)) { this.pwFail.reset(`u:${u.id}`); return; }
    this.pwFail.hit(`u:${u.id}`);
    throw new HttpError(400, 'wrongPassword');
  }

  /**
   * Uus e-posti aadress hakkab kehtima alles siis, kui omanik avab sinna saadetud lingi: parooli taastamine käib selle
   * aadressi kaudu ja kirjaviga annaks konto võõrale. Tagastab, kas kiri läks teele.
   */
  private async sendEmailChange(u: User, email: string): Promise<boolean> {
    if (this.mailUser.blocked(`u:${u.id}`) || this.mailAll.blocked('all')) return false;
    this.mailUser.hit(`u:${u.id}`); this.mailAll.hit('all');
    const tok = randomBytes(24).toString('base64url');
    this.db.setEmailChange(u.id, email, sha256(tok), Date.now() + 48 * 3600_000);
    return this.mailer.send(email, 'Kaardimäng: kinnita uus e-post / confirm new email',
      `Tere!\n\nKinnita oma konto uus e-posti aadress selle lingiga (kehtib 48 tundi, vajab sisselogimist):\n${publicUrl()}/#email=${tok}\n\nKui sa seda ei küsinud, ära tee midagi.\n\nOpen the link above and log in to confirm this address.\n`);
  }

  /** Kontode loend adminile. Teiste e-posti aadresse ei näidata, ainult seda, kas aadress on olemas. */
  private userList(admin: User) {
    return this.db.users().map((u) => ({ ...publicUser(u), email: u.id === admin.id ? u.email : null, hasEmail: !!u.email, verified: u.verified }));
  }

  /** Mallide loend kasutajale; teise looja nimest ainult osa enne @-märki. */
  private templatesFor(u: User) { return this.db.orgTemplates(u).map((x) => ({ ...x, by: x.by && shortName(x.by) })); }

  /**
   * Häire: kõigile teistele kasutajatele kohe ekraanile ja e-postiga (kui aadress on olemas).
   * Häire andjale endale seda ei näidata, et sundija ei saaks aru.
   */
  private raiseAlert(by: User) {
    if (this.alertLimit.blocked(`u:${by.id}`)) return;
    this.alertLimit.hit(`u:${by.id}`);
    const when = new Date().toLocaleString('et-EE', { timeZone: 'Europe/Tallinn' });
    const a = this.db.addAlert(`${ALERT_TEXT} (${by.username}, ${when})`, by.id);
    console.error(`HÄIRE: ${a.text}`);
    this.pushAlert(a);
    for (const u of this.db.users()) {
      if (u.id !== by.id && u.email && u.verified) void this.mailer.send(u.email, ALERT_TEXT, `${a.text}\n\nData channel compromised.`);
    }
  }

  private pushAlert(a: Alert) {
    for (const s of this.streams) if (s.user !== a.by) s.res.write(`event: alert\ndata: ${JSON.stringify(a)}\n\n`);
  }

  private config() { return { registration: this.registrationOpen(), mail: this.mailReady(), emailVerify: this.emailVerify() }; }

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

  /** Lõppenud mängu salvestis (jupid JSON-tekstina). Avada tohib osaleja või admin: seal on mõlema poole andmed. */
  private replayFile(u: { id: number; admin: boolean }, code: string) {
    const r = this.mayReplay(u, code);
    const [head, ...parts] = this.db.replay(code).map((x) => inflateRawSync(x).toString());
    if (!head) throw new HttpError(404, 'noAar');
    return { r, head, parts };
  }
  private mayReplay(u: { id: number; admin: boolean }, code: string) {
    const r = this.db.resultOf(code);
    if (!r) throw new HttpError(404, 'noAar');
    if (!u.admin && !r.data.who?.includes(u.id)) throw new HttpError(403, 'forbidden');
    // salvestis näitab mõlemat poolt: mängija saab selle alles siis, kui mängu enam jätkata ei saa
    if (r.data.running && !u.admin && !this.db.closedGame(code)) throw new HttpError(403, 'aarRunning');
    return r;
  }
  /** Nimekirja eelvaade: mänguala ja üksuste algkohad. Mängitud mängul kehtib sama piirang mis järelarutelul, peidetud poolest ei tule midagi. */
  private preview(u: { id: number; admin: boolean }, b: any) {
    let scenario: Scenario, sides: Side[] = ['b', 'r'];
    if (b.op != null) {
      try { ({ scenario, sides } = this.ops.preview(Number(b.op), u, b.role)); } catch (e) { throw new HttpError(404, (e as Error).message); }
    } else {
      const code = String(b.code ?? '');
      this.mayReplay(u, code);
      const raw = this.db.replayHead(code);
      if (!raw) throw new HttpError(404, 'noAar');
      const h = JSON.parse(inflateRawSync(raw).toString());
      scenario = parseScenario(h.scenario);
      if (!u.admin) sides = sides.filter((s) => !h.hide?.includes(s));
    }
    const ll = (x: number, y: number) => toLngLat(scenario.bbox, x, y).map((v) => +v.toFixed(5));
    return { bbox: scenario.bbox, ...(scenario.ring ? { ring: scenario.ring.map((p) => ll(p[0], p[1])) } : {}), sides, units: scenario.units.filter((x) => sides.includes(x.side)).map((x) => [x.side, ...ll(x.x, x.y)]) };
  }
  /** Sama salvestis uue mängu alustamiseks (rooms.ts); null, kui seda pole või kasutaja seda avada ei tohi. */
  replayFor(u: { id: number; admin: boolean }, code: string): Replay | null {
    try {
      const { head, parts } = this.replayFile(u, code), h = JSON.parse(head);
      return { scenario: parseScenario(h.scenario), ai: h.ai ?? [], command: h.command, frames: parts.flatMap((x) => JSON.parse(x)), over: null, hide: h.hide };
    } catch { return null; }
  }

  async handle(req: IncomingMessage, res: ServerResponse, path: string) {
    const send = (status: number, data: unknown, cookie?: string | string[]) => {
      const h: Record<string, string | string[]> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
      if (cookie) h['set-cookie'] = cookie;
      res.writeHead(status, h).end(JSON.stringify(data));
    };
    try {
      const method = req.method || 'GET';
      if (method !== 'GET' && !sameOrigin(req)) throw new HttpError(403, 'forbidden');
      const me = this.sessions.user(req);
      const need = () => { if (!me) throw new HttpError(401, 'login'); return me; };
      const needAdmin = () => { if (!need().admin) throw new HttpError(403, 'adminOnly'); return me!; };
      // kaardipilt on vajalik ka külalisele
      const needView = () => { if (!me && !this.sessions.guest(req)) need(); };
      const route = `${method} ${path}`;
      const ip = clientIp(req);

      if (route === 'GET /api/config') return send(200, this.config());
      if (route === 'GET /api/me') return send(200, { user: me ? publicUser(me) : null, ...this.config() });

      // ------------------------------------------------ külaline: koodiga ühte mängu ilma kontota. Muud API osad nõuavad kontot
      if (route === 'GET /api/guest') {
        const g = me ? null : this.sessions.guest(req), game = g && this.guestGame(g.code, g.id);
        return send(200, g && game ? this.guestAnswer(g, game) : { guest: null });
      }
      if (route === 'POST /api/guest') {
        if (this.guestIp.blocked(ip) || this.guestAll.blocked('all')) throw new HttpError(429, 'tooMany');
        const b = await body(req), name = guestName(b.name), code = String(b.code ?? '').trim().toUpperCase(), old = this.sessions.guest(req);
        if (!name) throw new HttpError(400, 'badGuestName');
        // samasse mängu tagasi tulles jääb külaline samaks, et ta ei saaks poolt vahetada
        const same = old?.code === code ? old : null, game = /^[A-Z0-9]{4,8}$/.test(code) ? this.guestGame(code, same?.id ?? null) : null;
        if (!game) { this.guestIp.hit(ip); this.guestAll.hit('all'); throw new HttpError(404, 'noGame'); }
        const g = same ?? { id: -randomInt(1, 2 ** 47), username: name, code };
        return send(200, this.guestAnswer(g, game), this.sessions.guestCookie(req, { ...g, until: game.until }));
      }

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
        const verify = this.emailVerify();
        if (verify && !email) throw new HttpError(400, 'emailRequired');
        if (this.db.userByName(username)) throw new HttpError(409, 'userExists');
        this.regLimit.hit(ip);
        const u = this.db.createUser(username, await hashPassword(String(b.password)), email, false, { verified: !verify });
        // variant 1: konto hakkab tööle alles pärast e-posti kinnitamist
        if (verify) { this.sendVerify(u); return send(200, { verify: true }); }
        return send(200, { user: publicUser(u) }, this.sessions.cookie(req, u));
      }

      if (route === 'POST /api/login') {
        const b = await body(req);
        const username = normUsername(b.username) ?? '';
        const keys = [`ip:${ip}`, `u:${username}`];
        if (keys.some((k) => this.loginFail.blocked(k))) throw new HttpError(429, 'tooMany');
        const u = username ? this.db.userByName(username) : null;
        const pw = String(b.password ?? '');
        let ok = await verifyPassword(pw, u?.pass);
        // Häireparool: parool tagurpidi. Sisselogimine näeb välja tavaline, aga kõik teised saavad häire.
        const rev = [...pw].reverse().join('');
        const duress = !ok && !!u && rev !== pw && await verifyPassword(rev, u.pass);
        if (duress) ok = true;
        if (!u || !ok) { keys.forEach((k) => this.loginFail.hit(k)); throw new HttpError(401, 'badLogin'); }
        keys.forEach((k) => this.loginFail.reset(k));
        if (!u.verified) throw new HttpError(403, 'notVerified');
        if (duress) this.raiseAlert(u);
        return send(200, { user: publicUser(u) }, this.sessions.cookie(req, u));
      }

      // e-posti kinnitamise link
      if (route === 'POST /api/verify') {
        if (this.loginFail.blocked(`ip:${ip}`)) throw new HttpError(429, 'tooMany');
        const b = await body(req);
        const u = typeof b.token === 'string' && b.token.length < 100 ? this.db.verifyEmail(sha256(b.token)) : null;
        if (!u) { this.loginFail.hit(`ip:${ip}`); throw new HttpError(400, 'badLink'); }
        return send(200, { user: publicUser(u) }, this.sessions.cookie(req, u));
      }
      // uus kinnituskiri. Vastus on alati sama, et ei saaks kontosid välja uurida.
      if (route === 'POST /api/resend') {
        const b = await body(req);
        if (this.mailIp.blocked(ip)) throw new HttpError(429, 'tooMany');
        this.mailIp.hit(ip);
        const u = this.db.userByName(normUsername(b.username) ?? '');
        if (this.mailReady() && u && !u.verified) this.sendVerify(u);
        return send(200, { ok: true });
      }

      if (route === 'POST /api/logout') return send(200, { ok: true }, [this.sessions.cookie(req, null), this.sessions.guestCookie(req, null)]);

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
        for (const u of found.values()) if (u.verified) this.sendReset(u);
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
        await this.confirmPassword(u, b.old);
        const pwErr = checkPassword(b.password);
        if (pwErr) throw new HttpError(400, pwErr);
        this.db.setPassword(u.id, await hashPassword(String(b.password)));
        return send(200, { ok: true }, this.sessions.cookie(req, this.db.userById(u.id)));
      }

      // variant 2: vaikeparool (= kasutajanimi) jäetakse teadlikult alles
      if (route === 'POST /api/password/keep') { this.db.keepPassword(need().id); return send(200, { user: publicUser(this.db.userById(me!.id)!) }); }

      // häired: viimased (kui ekraan oli kinni) ja avatud ühendus uute jaoks
      if (route === 'GET /api/alerts') {
        const u = need();
        return send(200, { alerts: this.db.alerts().filter((a) => a.by !== u.id) });
      }
      if (route === 'GET /api/events') {
        const u = need();
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.write(': ok\n\n');
        const s = { res, user: u.id };
        this.streams.add(s);
        req.on('close', () => this.streams.delete(s));
        return;
      }

      // oma konto: kasutajanimi (teistele näha) ja e-post (teistele mitte näha)
      if (route === 'POST /api/account') {
        const u = need(), b = await body(req);
        const username = normUsername(b.username), email = normEmail(b.email);
        if (!username) throw new HttpError(400, 'badUsername');
        if (email === undefined) throw new HttpError(400, 'badEmail');
        await this.confirmPassword(u, b.password);
        if (username !== u.username) {
          if (this.db.userByName(username)) throw new HttpError(409, 'userExists');
          this.db.renameUser(u.id, username);
          this.onRename(u.id, u.username, username);
        }
        // `mail`: kinnituskiri läks teele või mitte; puudub, kui kinnitada ei ole vaja
        let mail: boolean | undefined;
        if (email !== u.email) {
          if (email && this.mailReady()) mail = await this.sendEmailChange(u, email);
          else this.db.setEmail(u.id, email);
        }
        return send(200, { user: publicUser(this.db.userById(u.id)!), mail });
      }
      // uue aadressi kinnitamine: ainult sama konto alt, link ise kedagi sisse ei logi
      if (route === 'POST /api/account/email') {
        const u = need(), b = await body(req);
        const email = typeof b.token === 'string' && b.token.length < 100 ? this.db.emailChange(u.id, sha256(b.token)) : null;
        if (!email) throw new HttpError(400, 'badEmailLink');
        this.db.setEmail(u.id, email);
        if (u.email && this.mailReady()) void this.mailer.send(u.email, 'Kaardimäng: e-post muudeti / email changed',
          'Tere!\n\nSinu konto e-posti aadress muudeti ja see aadress ei ole enam kontoga seotud. Kui sa seda ise ei teinud, teata kohe mängu adminile.\n\nYour account email was changed. If this was not you, tell the game admin.\n');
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

      // struktuuripuu failist (admin): asendab kogu puu
      if (route === 'POST /api/org/import') {
        needAdmin();
        const b = await body(req, 4 * 1024 * 1024);
        let nodes;
        try { nodes = validateOrg(b.nodes); this.db.replaceOrg(nodes); } catch { throw new HttpError(400, 'badOrg'); }
        this.onOrgChange();
        return send(200, { nodes: this.db.org() });
      }

      // ------------------------------------------------ struktuurimallid: valmis tüüpstruktuurid, enda salvestatud ja teiste avalikud
      if (route === 'GET /api/org/templates') return send(200, { templates: this.templatesFor(need()) });
      if (path.startsWith('/api/org/templates/') && method === 'POST') {
        const u = need();
        const b = await body(req, 4 * 1024 * 1024), act = path.slice('/api/org/templates/'.length), side = b.side === 'b' || b.side === 'r' ? b.side : null;
        // muuta tohib ainult enda malli, kasutada ka teiste avalikku
        const all = this.db.orgTemplates(u), seen = (id: number) => (all.some((x) => x.id === id) ? this.db.orgTemplate(id) : null);
        const own = (id: number) => { if (!all.some((x) => x.id === id && x.mine)) throw new HttpError(404, 'noTemplate'); };
        if (act === 'share') {
          own(Number(b.id));
          this.db.shareOrgTemplate(Number(b.id), b.shared === true);
          return send(200, { templates: this.templatesFor(u) });
        }
        if (act === 'delete') {
          own(Number(b.id));
          this.db.deleteOrgTemplate(Number(b.id));
          return send(200, { templates: this.templatesFor(u) });
        }
        // malli avamine redaktoris: valmis tüüp (key) või enda salvestatud (id), alati siniste id-dega
        if (act === 'get') {
          const f = forceOf(b.key), saved = f ? null : seen(Number(b.id)), nodes = f ? forceOrg(f, 'b', isEnemyKey(f.key) ? this.db.enemies()[f.key].sheet : undefined) : saved?.nodes;
          if (!nodes) throw new HttpError(404, 'noTemplate');
          return send(200, { nodes, name: f ? f.et : saved!.name, ...(f ? {} : this.db.forceSheet(Number(b.id))) });
        }
        // malli salvestamine redaktorist: sõlmed kaasas, id puudub = uus mall, id = olemasoleva muutmine
        if (act === 'put') {
          const name = String(b.name ?? '').trim().slice(0, 60), id = b.id == null ? null : Number(b.id);
          if (!name) throw new HttpError(400, 'noName');
          if (id != null) own(id);
          if (id == null && this.db.orgTemplateCount(u.id) >= TEMPLATES_MAX) throw new HttpError(400, 'tooManyTemplates');
          let nodes;
          try {
            const mine = orgToSide(validateOrg([...(Array.isArray(b.nodes) ? b.nodes : []).filter((n: any) => n?.side === 'b'), { id: 'r', side: 'r', parent: null, kind: 'bn', name: '-' }]).filter((n) => n.side === 'b'), 'b');
            nodes = mine;
          } catch { throw new HttpError(400, 'badOrg'); }
          const sheet = b.sheet === undefined ? null : b.sheet;
          // taktikaleht malli juures on mängu juhi asi (haldusleht); ilma leheta salvestamine olemasolevat lehte ei muuda
          if (sheet) { needAdmin(); if (!isSheetKey(b.base) || typeof sheet !== 'object') throw new HttpError(400, 'badRequest'); }
          const tpl = this.db.putOrgTemplate(u.id, id, name, nodes);
          if (tpl == null) throw new HttpError(404, 'noTemplate');
          if (sheet) this.db.putForceSheet(tpl, b.base, parseEnemy(b.base, sheet));
          return send(200, { id: tpl, templates: this.templatesFor(u) });
        }
        if (!side) throw new HttpError(400, 'badRequest');
        if (act === 'save') {
          const name = String(b.name ?? '').trim().slice(0, 60);
          if (!name) throw new HttpError(400, 'noName');
          if (this.db.orgTemplateCount(u.id) >= TEMPLATES_MAX) throw new HttpError(400, 'tooManyTemplates');
          this.db.saveOrgTemplate(u.id, name, side);
          return send(200, { templates: this.templatesFor(u) });
        }
        // malli kasutamine asendab ainult ühe poole struktuuri
        if (act === 'apply') {
          needAdmin();
          const f = forceOf(b.key), saved = f ? null : seen(Number(b.id));
          const nodes = f ? forceOrg(f, side, isEnemyKey(f.key) ? this.db.enemies()[f.key].sheet : undefined) : saved && orgToSide(saved.nodes, side);
          if (!nodes) throw new HttpError(404, 'noTemplate');
          try { this.db.replaceOrg(validateOrg([...this.db.org().filter((n) => n.side !== side), ...nodes])); } catch { throw new HttpError(400, 'badOrg'); }
          this.onOrgChange();
          return send(200, { nodes: this.db.org() });
        }
      }

      // ------------------------------------------------ vastase lehed: loeb iga sisselogitu (tüüpüksuste paigutamiseks), muudab ainult admin
      if (route === 'GET /api/enemy') { need(); return send(200, { enemy: this.db.enemies() }); }
      if (route === 'POST /api/enemy/save' || route === 'POST /api/enemy/reset') {
        needAdmin();
        const b = await body(req);
        if (!isSheetKey(b.key)) throw new HttpError(400, 'badRequest');
        if (route.endsWith('reset')) this.db.resetEnemy(b.key);
        else { if (!b.sheet || typeof b.sheet !== 'object') throw new HttpError(400, 'badRequest'); this.db.saveEnemy(b.key, parseEnemy(b.key, b.sheet)); }
        return send(200, { enemy: this.db.enemies() });
      }

      // ------------------------------------------------ taktikalehed (ainult admin)
      if (route === 'GET /api/tactics') { needAdmin(); return send(200, { tactics: this.db.tactics() }); }
      if (route === 'POST /api/tactics/save') {
        needAdmin();
        const b = await body(req), id = Number.isInteger(b.id) ? (b.id as number) : null;
        let x;
        try { x = parseTactic(b.tactic); } catch (e) { throw new HttpError(400, (e as Error).message === 'bigTactic' ? 'bigTactic' : 'badTactic'); }
        if (id == null && this.db.tactics().length >= TACTICS_MAX) throw new HttpError(400, 'tooManyTemplates');
        const saved = this.db.saveTactic(id, x);
        if (saved == null) throw new HttpError(404, 'noTactic');
        return send(200, { id: saved, tactics: this.db.tactics() });
      }
      if (route === 'POST /api/tactics/delete') {
        needAdmin();
        if (!this.db.deleteTactic(Number((await body(req)).id))) throw new HttpError(404, 'noTactic');
        return send(200, { tactics: this.db.tactics() });
      }

      // ------------------------------------------------ enda kaardid serveri kaustast: ainult sisselogitud kasutajale (maps.ts)
      if (route === 'GET /api/maps') { needView(); return send(200, { maps: this.maps.list() }); }
      if (path.startsWith('/api/maps/') && method === 'GET') {
        needView();
        const m = /^\/api\/maps\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(path), tile = m && this.maps.tile(m[1], +m[2], +m[3], +m[4]);
        // brauser ei tohi kaarti kettale jätta
        res.setHeader('cache-control', 'private, no-store');
        if (!tile) { res.writeHead(204).end(); return; }
        res.writeHead(200, { 'content-type': tile.type, ...(tile.gzip ? { 'content-encoding': 'gzip' } : {}) }).end(tile.data);
        return;
      }

      // ------------------------------------------------ plaanid: iga kasutaja näeb ainult oma plaane
      if (route === 'GET /api/plans') { const u = need(); return send(200, { plans: this.db.plans(u.id), publics: this.db.publicPlans(u.id).map((p) => ({ ...p, by: shortName(p.by) })) }); }
      if (route === 'POST /api/plans/get') {
        const b = await body(req);
        const p = this.db.plan(need().id, Number(b.id));
        if (!p) throw new HttpError(404, 'noPlan');
        return send(200, { plan: { ...p, data: JSON.parse(p.data) } });
      }
      if (route === 'POST /api/plans/save') {
        const u = need();
        const b = await body(req, PLAN_MAX + 4096);
        this.db.freshNames(b);
        const name = String(b.name ?? '').trim().slice(0, 80) || 'Plaan';
        if (!b.data || typeof b.data !== 'object' || b.data.version !== 1 || !Array.isArray(b.data.features)) throw new HttpError(400, 'badPlan');
        const data = JSON.stringify(b.data);
        if (data.length > PLAN_MAX) throw new HttpError(413, 'tooBig');
        const id = b.id == null ? null : Number(b.id);
        if (id == null && this.db.planCount(u.id) >= PLANS_PER_USER) throw new HttpError(400, 'tooManyPlans');
        // `rev` on salvestus, mille pealt muudeti: teises arvutis vahepeal salvestatut üle ei kirjutata
        if (id != null && Number.isInteger(b.rev) && (this.db.plan(u.id, id)?.updated ?? b.rev) !== b.rev) throw new HttpError(409, 'baseChanged');
        // mängust avatud plaanis on ka see, mida teine pool näha ei tohi: seda avalikuks teha ei saa
        const open = id == null ? b.shared === true : !!this.db.plan(u.id, id)?.shared;
        if (open && b.data.op) throw new HttpError(400, 'opPlanPublic');
        const meta = this.db.savePlan(u.id, id, name, data, { shared: open });
        if (!meta) throw new HttpError(404, 'noPlan');
        this.db.logPlan(u.id, meta.id, b.data, u.username, id == null);
        return send(200, { plan: meta });
      }
      if (route === 'POST /api/plans/share') {
        const u = need(), b = await body(req), p = this.db.plan(u.id, Number(b.id));
        if (!p) throw new HttpError(404, 'noPlan');
        if (b.shared === true && JSON.parse(p.data).op) throw new HttpError(400, 'opPlanPublic');
        this.db.sharePlan(u.id, p.id, b.shared === true);
        return send(200, { ok: true });
      }
      // oma plaani uus nimi või koopia uue nimega: mõlemal juhul serverisse salvestatud seisust
      if (route === 'POST /api/plans/rename' || route === 'POST /api/plans/duplicate') {
        const u = need(), b = await body(req);
        this.db.freshNames(b);
        const name = givenName(b.name), id = Number(b.id), copy = route.endsWith('duplicate');
        if (copy && this.db.planCount(u.id) >= PLANS_PER_USER) throw new HttpError(400, 'tooManyPlans');
        const plan = copy ? this.db.duplicatePlan(u.id, id, name) : this.db.renamePlan(u.id, id, name);
        if (!plan) throw new HttpError(404, 'noPlan');
        return send(200, { plan });
      }
      // teise kasutaja avaliku plaani avamine: avaja saab oma koopia ja algne plaan ei muutu. Kui koopia samast salvestusest
      // on juba olemas, avatakse see; `fresh` teeb ikka uue
      if (route === 'POST /api/plans/copy') {
        const u = need(), b = await body(req), src = this.db.publicPlan(Number(b.id));
        if (!src) throw new HttpError(404, 'noPlan');
        const had = b.fresh === true ? null : this.db.publicPlans(u.id).find((p) => p.id === src.id)?.copy, old = had ? this.db.plan(u.id, had) : null;
        // teise poole vastutusalad avajale kaasa ei lähe
        const pub = publicFor(JSON.parse(src.data), b.role, u.admin), was = old && JSON.parse(old.data);
        if (old && !pub.lacks(was)) return send(200, { plan: { ...old, data: was }, created: false });
        if (this.db.planCount(u.id) >= PLANS_PER_USER) throw new HttpError(400, 'tooManyPlans');
        const { op: _op, ...data } = pub.data, name = copyName(src.name, u.username, new Date());
        const meta = this.db.savePlan(u.id, null, name, JSON.stringify({ ...data, name }), { src: src.id, srcRev: src.updated })!;
        return send(200, { plan: { ...meta, data: { ...data, name } }, created: true });
      }
      if (route === 'POST /api/plans/delete') {
        const b = await body(req);
        if (!this.db.deletePlan(need().id, Number(b.id))) throw new HttpError(404, 'noPlan');
        return send(200, { ok: true });
      }

      // brauseris lahti olev plaan pärast kasutajanime vahetamist: pealkirjad praeguste nimedega
      if (route === 'POST /api/titles') {
        need();
        const b = await body(req), x = { a: { name: String(b.name ?? '').slice(0, 200) }, b: { name: String(b.op ?? '').slice(0, 200) } };
        this.db.freshNames(x);
        return send(200, { name: x.a.name, op: x.b.name });
      }

      // ------------------------------------------------ mustand: iga konto oma pooleli töö, mida teised ei näe
      if (route === 'GET /api/draft') { const d = this.db.draft(need().id); return send(200, { draft: d && { rev: d.updated, data: JSON.parse(d.data), link: d.link && JSON.parse(d.link) } }); }
      if (route === 'GET /api/draft/states') return send(200, { states: this.db.draftStates(need().id) });
      if (route === 'POST /api/draft/state') {
        const s = this.db.draftState(need().id, Number((await body(req)).id));
        if (!s) throw new HttpError(404, 'noPlan');
        return send(200, { state: { data: JSON.parse(s.data), link: s.link && JSON.parse(s.link) } });
      }
      if (route === 'POST /api/draft/save' || route === 'POST /api/draft/keep') {
        const u = need(), b = await body(req, PLAN_MAX + 8192), cur = this.db.draft(u.id), fixed = this.db.freshNames(b);
        if (!b.data || typeof b.data !== 'object' || b.data.version !== 1 || !Array.isArray(b.data.features)) throw new HttpError(400, 'badPlan');
        const link = b.link && typeof b.link === 'object' ? JSON.stringify(b.link) : null;
        if ((link?.length ?? 0) > 4096) throw new HttpError(400, 'badRequest');
        if (path.endsWith('/keep')) { this.db.keepDraft(u.id, JSON.stringify(b.data), link, Date.now()); return send(200, { ok: true }); }
        // teises arvutis vahepeal muudetud mustandit üle ei kirjutata
        if ((cur?.updated ?? null) !== (b.rev ?? null)) throw new HttpError(409, 'draftChanged');
        const was = cur && JSON.parse(cur.data), data = JSON.stringify(b.sameArea === true && was ? { ...b.data, area: was.area } : b.data);
        if (data.length > PLAN_MAX) throw new HttpError(413, 'tooBig');
        const cut = !!was && was.features.length >= 4 && b.data.features.length < was.features.length / 2;
        return send(200, { rev: this.db.saveDraft(u.id, data, link, b.keep === true || cut, { by: u.username, replaced: b.opened === true, ...(Number.isInteger(b.state) ? { state: b.state as number } : {}) }), fixed });
      }

      // ------------------------------------------------ käskude arhiiv: oma plaani (`plan`, puudumisel mustandi) või valmis mängu (`op`) nimekiri; `id` = ühe versiooni sisu. Mängu oma käib mänguühenduse kaudu (rooms.ts)
      if (route === 'POST /api/orders') {
        const u = need(), b = await body(req), role = parseRole(b.role);
        if (b.op != null) {
          try { return send(200, this.ops.orders(Number(b.op), u, b.role, b.id)); } catch (e) { throw new HttpError(403, (e as Error).message); }
        }
        if (b.plan != null && !this.db.plan(u.id, Number(b.plan))) throw new HttpError(404, 'noPlan');
        return send(200, this.db.orders.answer(b.plan != null ? `p:${Number(b.plan)}` : `d:${u.id}`, role?.kind === 'side' ? tiersOf(role.side) : BRIEF_TIERS, b.id));
      }

      // ------------------------------------------------ operatsioonid: admini algplaan ja poolte plaanid (ops.ts)
      if (route === 'GET /api/games') return send(200, { games: this.joinGames(need().id).map(({ host, ...g }) => ({ ...g, by: shortName((host !== null && this.db.userById(host)?.username) || '') })) });
      if (route === 'POST /api/ops/code') { const u = need(); if (!u.admin) throw new HttpError(403, 'adminOnly'); const id = Number((await body(req)).id); try { return send(200, this.prepareGame(id, u.id)); } catch (e) { throw new HttpError(404, (e as Error).message); } }
      if (route === 'POST /api/games/watch') {
        needAdmin();
        const b = await body(req);
        try { return send(200, { watch: this.watchCode(String(b.code ?? '').toUpperCase(), b.on === true) }); } catch (e) { throw new HttpError(404, (e as Error).message); }
      }
      if (route === 'GET /api/ops') { const u = need(), ops = this.ops.list(u.admin), seen = new Set(ops.map((o) => o.id)); return send(200, { ops, open: this.openGames(u.id, u.admin).filter((g) => seen.has(g.op)) }); }
      if (path.startsWith('/api/ops/') && method === 'POST') {
        const u = need();
        const b = await body(req, 2 * PLAN_MAX);
        this.db.freshNames(b);
        const act = path.slice('/api/ops/'.length);
        if (['publish', 'delete', 'meta', 'org', 'free', 'copy'].includes(act)) needAdmin();
        const name = String(b.name ?? '').trim().slice(0, 80) || 'Operatsioon';
        try {
          if (act === 'get') return send(200, this.ops.get(Number(b.id), u, b.role));
          if (act === 'given') return send(200, this.ops.given(Number(b.id), u, b.role));
          if (act === 'start') return send(200, { points: this.ops.foeStart(Number(b.id), u, b.role) });
          if (act === 'publish') return send(200, { op: this.ops.publish(b.id == null ? null : Number(b.id), name, b.data, b.scenario, String(b.about ?? '').trim().slice(0, 1000), { rev: Number.isInteger(b.rev) ? b.rev : null, from: Number.isInteger(b.from) ? b.from : null, by: u.username }) });
          if (act === 'copy') { const op = this.db.duplicateOp(Number(b.id), givenName(b.name)); if (!op) throw new HttpError(404, 'noOp'); return send(200, { op }); }
          if (act === 'meta') { this.ops.meta(Number(b.id), b); return send(200, { ops: this.ops.list(true) }); }
          if (act === 'free') { this.ops.free(Number(b.id)); return send(200, { ok: true }); }
          if (act === 'org') {
            const nodes = this.ops.orgOf(Number(b.id));
            try { this.db.replaceOrg(validateOrg(nodes)); } catch { throw new HttpError(400, 'badOrg'); }
            this.onOrgChange();
            return send(200, { nodes: this.db.org() });
          }
          if (act === 'side') return send(200, this.ops.saveSide(Number(b.id), b.role, b.data, b.part, b.rev == null ? null : Number(b.rev), u, b.map !== false));
          if (act === 'delete') return this.db.deleteOp(Number(b.id)) ? send(200, { ok: true }) : send(404, { error: 'noOp' });
        } catch (e) {
          const code = (e as Error).message;
          const status = ({ noOp: 404, noOpOrg: 404, opChanged: 409, baseChanged: 409, noCommand: 403, chooseRole: 400, badPlan: 400, tomOp: 403, sideLocked: 403 } as Record<string, number>)[code];
          if (status) throw new HttpError(status, code);
          throw e;
        }
      }

      // ------------------------------------------------ päris ilm mänguala keskpunktis
      if (route === 'POST /api/weather') {
        need();
        const b = await body(req);
        if (!Number.isFinite(b.lon) || !Number.isFinite(b.lat)) throw new HttpError(400, 'badRequest');
        let w = null;
        try { w = await this.weather.at(b.lon, b.lat); } catch (e) { console.error('Ilmaandmeid ei saanud:', (e as Error).message); }
        if (!w) throw new HttpError(502, 'noWeather');
        return send(200, { weather: w });
      }

      // ------------------------------------------------ mängude tulemused ja kasutaja vaate seaded
      if (route === 'GET /api/results') { const u = need(); return send(200, { results: this.db.results(u.id, u.admin) }); }
      if (route === 'POST /api/preview') { const u = need(); return send(200, this.preview(u, await body(req))); }
      // mitu mängu korraga: kui mõnda kustutada ei tohi, jäävad kõik alles
      if (route === 'POST /api/results/delete') {
        const u = need(), b = await body(req), codes = Array.isArray(b.codes) ? [...new Set<string>(b.codes.map(String))].slice(0, 500) : [];
        for (const c of codes) {
          const r = this.db.resultOf(c);
          if (!r) throw new HttpError(404, 'noAar');
          if (!this.db.mayManage(c, r.data, u.id, u.admin)) throw new HttpError(403, 'forbidden');
        }
        this.db.deleteResults(codes);
        for (const c of codes) this.onDelete(c);
        return send(200, { ok: true });
      }
      if (route === 'POST /api/results/rename') {
        const u = need(), b = await body(req), code = String(b.code ?? ''), r = this.db.resultOf(code);
        if (!r) throw new HttpError(404, 'noAar');
        if (!this.db.mayManage(code, r.data, u.id, u.admin)) throw new HttpError(403, 'forbidden');
        this.db.freshNames(b);
        this.db.renameResult(code, givenName(b.name));
        return send(200, { ok: true });
      }
      // salvestatud olukorrad: loend ja kustutamine; salvestamine ja avamine käib mänguühenduse kaudu (rooms.ts)
      if (route === 'GET /api/snaps') { const u = need(); return send(200, { snaps: this.db.snaps(u.id, u.admin) }); }
      if (route === 'POST /api/snaps/delete') {
        const u = need();
        if (!this.db.deleteSnap(Number((await body(req)).id), u.id, u.admin)) throw new HttpError(404, 'noSnap');
        return send(200, { ok: true });
      }
      // järelarutelu: mõlema poole vaated, seega alles pärast mängu lõppu ja ainult osalejatele ning adminile
      if (route === 'POST /api/aar') {
        const u = need(), b = await body(req), file = this.replayFile(u, String(b.code ?? '')), { r } = file;
        let { head, parts } = file;
        // teise inimese salvestatud plaani järgi mänginud arvuti: mängija saab ainult selle, mida ta lahingus nägi
        const h = JSON.parse(head), hide: Side[] = u.admin ? [] : h.hide ?? [];
        if (hide.length) {
          let x = { scenario: parseScenario(h.scenario), command: h.command, plan: h.plan, frames: parts.flatMap((p) => JSON.parse(p)) } as Parameters<typeof coverReplay>[0];
          for (const s of hide) x = coverReplay(x, s);
          head = JSON.stringify({ ...h, scenario: serializeScenario(x.scenario), command: x.command, plan: x.plan });
          parts = [JSON.stringify(x.frames)];
        }
        // teise poole vastutusalasid ei näe mängija ka pärast mängu; mõlema omad on ainult mängu juhil (admini konto, kes ei ole poolt valinud)
        const role = parseRole(b.role);
        if (!u.admin || role?.kind === 'side') {
          const side = u.admin && role?.kind === 'side' ? role.side : playedSide(r.data, u);
          const x = JSON.parse(head);
          head = JSON.stringify({ ...x, scenario: { ...x.scenario, graphics: dropForeign((x.scenario.graphics ?? []).map((g: any) => ({ ...g, kind: 'graphic' })), side).map(({ kind: _kind, ...g }) => g) } });
        }
        const { who: _who, summary: _summary, sides: _sides, ...info } = r.data;
        // jupid on JSON-massiivid: need liidetakse üheks ilma lahti lugemata
        const json = `{"name":${JSON.stringify(r.name)},"ended":${r.ended},"info":${JSON.stringify(info)},"head":${head},"frames":[${parts.map((x) => x.slice(1, -1)).join()}]}`;
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-encoding': 'gzip' }).end(gzipSync(json));
        return;
      }
      if (route === 'GET /api/prefs') { const p = this.db.prefs(need().id); return send(200, { prefs: p ? JSON.parse(p) : null }); }
      if (route === 'POST /api/prefs') {
        const u = need(), b = await body(req, 32 * 1024);
        if (!b.prefs || typeof b.prefs !== 'object' || Array.isArray(b.prefs)) throw new HttpError(400, 'badRequest');
        this.db.setPrefs(u.id, JSON.stringify(b.prefs));
        return send(200, { ok: true });
      }

      // ------------------------------------------------ admin: kasutajad ja seaded
      if (route === 'GET /api/admin') {
        return send(200, {
          users: this.userList(needAdmin()),
          registration: this.registrationOpen(), registrationLocked: !!process.env.REGISTRATION,
          mail: this.mailReady(), emailVerify: this.emailVerify(),
        });
      }
      // vastase ülem: kohalik Ollama sees või väljas ja mudeli valik paigaldatute seast
      if (route === 'GET /api/admin/commander') { needAdmin(); return send(200, { ...this.redCommander(), models: await this.ollama.models() }); }
      if (route === 'POST /api/admin/commander') {
        needAdmin();
        const b = await body(req), models = await this.ollama.models(), model = String(b.model ?? '');
        if (b.on === true) {
          if (!models) throw new HttpError(400, 'noOllama');
          if (!models.includes(model)) throw new HttpError(400, 'noModel');
          this.db.setSetting('redModel', model);
        }
        this.db.setSetting('redOllama', b.on === true ? 'on' : 'off');
        return send(200, { ...this.redCommander(), models });
      }
      // varasematest mängudest õpitu: ülevaade, sees või väljas, fail teise paigalduse jaoks ja kustutamine
      if (route === 'GET /api/admin/learned') { needAdmin(); return send(200, this.lessons.overview()); }
      if (route === 'GET /api/admin/learned/file') { needAdmin(); return send(200, this.lessons.file()); }
      if (route === 'POST /api/admin/learned') { needAdmin(); this.lessons.setOn((await body(req)).on === true); return send(200, this.lessons.overview()); }
      if (route === 'POST /api/admin/learned/file') {
        needAdmin();
        const added = this.lessons.read(await body(req, 4 * 1024 * 1024));
        if (added === null) throw new HttpError(400, 'badLearned');
        return send(200, { ...this.lessons.overview(), added });
      }
      if (route === 'POST /api/admin/learned/forget') { needAdmin(); this.lessons.forget(); return send(200, this.lessons.overview()); }
      if (route === 'POST /api/admin/email-verify') {
        needAdmin();
        if (!this.mailReady()) throw new HttpError(400, 'noMail');
        this.db.setSetting('emailVerify', (await body(req)).on ? 'on' : 'off');
        return send(200, { emailVerify: this.emailVerify() });
      }
      // variant 2: admin loob konto, parool on sama mis kasutajanimi (esimesel sisselogimisel pakutakse vahetamist)
      if (route === 'POST /api/admin/users') {
        const a = needAdmin();
        const b = await body(req);
        const username = normUsername(b.username);
        if (!username) throw new HttpError(400, 'badUsername');
        const email = normEmail(b.email);
        if (email === undefined) throw new HttpError(400, 'badEmail');
        if (this.db.userByName(username)) throw new HttpError(409, 'userExists');
        this.db.createUser(username, await hashPassword(username), email ?? (normEmail(username) || null), false, { pwDefault: true });
        return send(200, { users: this.userList(a) });
      }
      if (route === 'POST /api/admin/registration') {
        needAdmin();
        this.db.setSetting('registration', (await body(req)).open ? 'open' : 'closed');
        return send(200, { registration: this.registrationOpen() });
      }
      // aegunud mängud: 7 päeva pärast tähtaega küsitakse adminilt, kas kustutada; ise server midagi ei kustuta
      if (route === 'GET /api/admin/expired') { needAdmin(); return send(200, { games: this.db.expiredGames(Date.now() - ASK_AFTER) }); }
      if (route === 'POST /api/admin/expired') {
        needAdmin();
        const b = await body(req), code = String(b.code ?? '');
        const ok = b.delete === true ? this.db.deleteGame(code) : this.db.extendGame(code, Date.now() + EXTEND);
        if (!ok) throw new HttpError(404, 'noGame');
        return send(200, { games: this.db.expiredGames(Date.now() - ASK_AFTER) });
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
        if (b.verified) this.db.verifyEmailById(id);
        // parool tagasi vaikimisi väärtusele (= kasutajanimi)
        if (b.resetPassword) this.db.setDefaultPassword(id, await hashPassword(this.db.userById(id)!.username));
        return send(200, { users: this.userList(a) });
      }

      throw new HttpError(404, 'notFound');
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      console.error('API viga:', (e as Error).message);
      return send(500, { error: 'server' });
    }
  }
}

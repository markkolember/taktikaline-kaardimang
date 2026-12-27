import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Db, User } from './db.js';

// ------------------------------------------------------------ paroolid
const N = 16384, R = 8, P = 1, KEYLEN = 32;

function scryptAsync(pw: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) => scrypt(pw.normalize('NFC'), salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
}

/** Parool salvestatakse ainult räsina: scrypt$N$r$p$sool$räsi. */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

/** Võrdleb parooli räsiga. Ka olematu konto korral tehakse sama töö, et vastuse aeg ei reedaks kontot. */
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  const parts = (stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    await scryptAsync(pw, Buffer.alloc(16));
    return false;
  }
  const key = await scryptAsync(pw, Buffer.from(parts[4], 'base64'));
  const want = Buffer.from(parts[5], 'base64');
  return want.length === key.length && timingSafeEqual(want, key);
}

// ------------------------------------------------------------ kontrollid
/** Kasutajanimi: 3–64 märki, tähed, numbrid ja . _ - @ + (lubab ka e-posti aadressi kuju). */
export function normUsername(raw: unknown): string | null {
  const s = String(raw ?? '').normalize('NFC').trim().toLowerCase();
  return /^[\p{L}\p{N}._@+-]{3,64}$/u.test(s) ? s : null;
}
export function checkPassword(raw: unknown): string | null {
  const s = String(raw ?? '');
  if (s.length < 8) return 'shortPassword';
  if (s.length > 200) return 'longPassword';
  return null;
}
/** Valikuline e-posti aadress. Tühi = null, vigane = undefined. */
export function normEmail(raw: unknown): string | null | undefined {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : undefined;
}

// ------------------------------------------------------------ sisselogimise küpsis
/**
 * Sisselogimine on allkirjastatud küpsis (HMAC), mitte serveri mälus olev sessioon. Nii jääb kasutaja
 * sisse ka pärast serveri taaskäivitust ja iga sisselogimine ei pea kettale kirjutama. Võti on
 * DATA_DIR/session.key (luuakse esimesel käivitusel, loetav ainult teenuse kasutajale).
 */
export class Sessions {
  private key: Buffer;
  static COOKIE = 'tkm_s';
  static MAX_AGE = 30 * 24 * 3600;

  constructor(dataDir: string | ':memory:', private db: Db) {
    if (dataDir === ':memory:') { this.key = randomBytes(32); return; }
    mkdirSync(dataDir, { recursive: true });
    const f = join(dataDir, 'session.key');
    if (!existsSync(f)) { writeFileSync(f, randomBytes(32).toString('base64'), { mode: 0o600 }); }
    try { chmodSync(f, 0o600); } catch { /* */ }
    this.key = Buffer.from(readFileSync(f, 'utf8').trim(), 'base64');
    if (this.key.length < 32) throw new Error('session.key on vigane');
  }

  private sign(data: string) { return createHmac('sha256', this.key).update(data).digest('base64url'); }

  token(u: User): string {
    const data = Buffer.from(JSON.stringify({ u: u.id, v: u.tv, e: Math.floor(Date.now() / 1000) + Sessions.MAX_AGE })).toString('base64url');
    return `${data}.${this.sign(data)}`;
  }

  /** Kontrollib küpsist ja tagastab kasutaja. Parooli vahetus muudab vanad küpsised kehtetuks. */
  user(req: IncomingMessage): User | null {
    const tok = cookies(req)[Sessions.COOKIE];
    if (!tok) return null;
    const [data, sig] = tok.split('.');
    if (!data || !sig) return null;
    const want = Buffer.from(this.sign(data)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    let p: { u: number; v: number; e: number };
    try { p = JSON.parse(Buffer.from(data, 'base64url').toString()); } catch { return null; }
    if (!p || p.e < Date.now() / 1000) return null;
    const u = this.db.userById(p.u);
    return u && u.tv === p.v && u.pass ? u : null;
  }

  // --- Külaline: liitus koodiga ilma kontota. Andmebaasi teda ei panda, küpsis kehtib ainult ühe mängu kohta ---
  static GUEST = 'tkm_g';

  /** Külalise küpsis või selle kustutamine. Allkirja ees on eraldi sõna: konto küpsisena see ei kehti ja vastupidi. */
  guestCookie(req: IncomingMessage, g: (Guest & { until: number }) | null): string {
    const secure = isHttps(req) ? '; Secure' : '', data = g && Buffer.from(JSON.stringify({ i: g.id, n: g.username, c: g.code, e: Math.floor(g.until / 1000) })).toString('base64url');
    return `${Sessions.GUEST}=${data ? `${data}.${this.sign(`guest.${data}`)}` : ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${g ? Math.max(0, Math.floor((g.until - Date.now()) / 1000)) : 0}${secure}`;
  }
  guest(req: IncomingMessage): Guest | null {
    const [data, sig] = (cookies(req)[Sessions.GUEST] ?? '').split('.');
    if (!data || !sig) return null;
    const want = Buffer.from(this.sign(`guest.${data}`)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    try {
      const p = JSON.parse(Buffer.from(data, 'base64url').toString());
      return p.e > Date.now() / 1000 && p.i < 0 ? { id: p.i, username: String(p.n), code: String(p.c) } : null;
    } catch { return null; }
  }

  cookie(req: IncomingMessage, u: User | null): string {
    const secure = isHttps(req) ? '; Secure' : '';
    // SameSite=Strict: teiselt saidilt tehtud päringud ja WebSocketi ühendused küpsist kaasa ei saa.
    return u
      ? `${Sessions.COOKIE}=${this.token(u)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Sessions.MAX_AGE}${secure}`
      : `${Sessions.COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
  }
}

/** Koodiga liitunud külaline: number on negatiivne, et see ei langeks kokku ühegi kontoga. */
export interface Guest { id: number; username: string; code: string }
/** Külalise nimi: 2–30 märki. Lõppu lisatakse „(külaline)“, et keegi ei saaks esineda kontoga kasutajana. */
export function guestName(raw: unknown): string | null {
  const s = String(raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,29}$/u.test(s) ? `${s} (külaline)` : null;
}

export function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Cloudflare'i tunnel ja muud vahendajad annavad https-i teada päisega. */
export function isHttps(req: IncomingMessage) {
  return process.env.COOKIE_SECURE === '1' || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export function clientIp(req: IncomingMessage) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?');
}

/**
 * Brauser saadab Origin päise. Kui see on olemas, peab see olema sama aadress, kust leht tuli,
 * et võõras leht ei saaks kasutaja nimel päringuid teha.
 */
export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  let host: string;
  try { host = new URL(origin).host; } catch { return false; }
  const allowed = [req.headers.host, req.headers['x-forwarded-host'], ...(process.env.ALLOWED_HOSTS || '').split(',')]
    .flatMap((h) => String(h || '').split(',')).map((h) => h.trim()).filter(Boolean);
  return allowed.includes(host);
}

// ------------------------------------------------------------ seadistuslink
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Ühekordne link, millega konto omanik paneb ise parooli. Andmebaasi läheb ainult lingi räsi. */
export function makeSetupToken(db: Db, userId: number, hours = 24): string {
  const tok = randomBytes(24).toString('base64url');
  db.setSetupToken(userId, sha256(tok), Date.now() + hours * 3600_000);
  return tok;
}

// ------------------------------------------------------------ katsete piiramine
/** Lihtne mälus olev piiraja: liiga palju ebaõnnestunud katseid lühikese aja jooksul = oota. */
export class Limiter {
  private hits = new Map<string, { n: number; until: number }>();
  constructor(private max: number, private windowMs: number) {}
  blocked(key: string) {
    const h = this.hits.get(key);
    if (!h) return false;
    if (h.until < Date.now()) { this.hits.delete(key); return false; }
    return h.n >= this.max;
  }
  hit(key: string) {
    const h = this.hits.get(key);
    if (!h || h.until < Date.now()) this.hits.set(key, { n: 1, until: Date.now() + this.windowMs });
    else h.n++;
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.until < Date.now()) this.hits.delete(k);
  }
  reset(key: string) { this.hits.delete(key); }
}

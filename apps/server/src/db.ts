import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { BRIEF_TIERS, parseBrief, SHEET_KEYS, defaultEnemy, isSheetKey, parseEnemy, type SheetKey, type EnemySheet, CHILD_KINDS, defaultOrg, parseKit, orgToSide, tacticUnits, type Tactic, type OrgKind, type OrgNode, type Side } from '@tkm/engine';
import { sha256 } from './auth.js';
import { OrderLog, planParts } from './orderlog.js';
import { freshTitles, renameGame, renameJson, renameTitle, short } from './rename.js';

export interface User {
  id: number;
  username: string;
  email: string | null;
  /** Parooli räsi (scrypt). Tühi, kui konto on loodud seadistuslingiga ja parool on veel panemata. */
  pass: string;
  admin: boolean;
  /** Sisselogimise versioon: parooli vahetamisel suureneb ja vanad sisselogimised kehtivad enam. */
  tv: number;
  created: number;
  /** E-post kinnitatud (kui admin nõuab kinnitamist e-postiga). */
  verified: boolean;
  /** Parool on vaikimisi sama mis kasutajanimi: esimesel sisselogimisel pakutakse vahetamist. */
  pwDefault: boolean;
}

export interface OpMeta { id: number; name: string; updated: number; tom?: boolean }
export interface PlanMeta { id: number; name: string; updated: number; size: number; /** Avalik: teised kasutajad näevad ja saavad endale koopia teha. */ shared: boolean }
/** Teise kasutaja avalik plaan; `copy` on sinu koopia samast salvestusest, kui see on alles. */
export interface PublicPlan { id: number; name: string; updated: number; by: string; copy: number | null }

export interface Alert { id: number; t: number; text: string; by: number | null }

/** Varasemad seisud: kõige rohkem üks iga 10 minuti kohta ja alles viimased 10. */
const DRAFT_STEP_MS = 10 * 60_000, DRAFT_STATES = 10;

interface UserRow { id: number; username: string; email: string | null; pass: string; admin: number; tv: number; created: number; verified: number; pw_default: number }
const toUser = (r: UserRow | undefined): User | null => (r ? {
  id: r.id, username: r.username, email: r.email, pass: r.pass, admin: !!r.admin, tv: r.tv, created: r.created,
  verified: !!r.verified, pwDefault: !!r.pw_default,
} : null);

/**
 * Andmebaas (SQLite, üks fail DATA_DIR/kaardimang.db): kontod, struktuuripuu, plaanid ja seaded.
 * Kettale kirjutatakse ainult siis, kui midagi muutub (konto loomine, parooli vahetus, struktuuri muutmine),
 * mitte iga päringu või sisselogimise peale, sest serveri ketas on kulumas.
 */
export class Db {
  readonly sql: DatabaseSync;
  /** Käskude varasemad versioonid (orderlog.ts). */
  readonly orders: OrderLog;

  constructor(dataDir: string | ':memory:') {
    if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
    this.sql = new DatabaseSync(dataDir === ':memory:' ? ':memory:' : join(dataDir, 'kaardimang.db'));
    // Tavaline päevik (mitte WAL): vähem faile ja kirjutamist; FULL tagab, et katkestus ei riku andmeid.
    this.sql.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    this.migrate();
    this.orders = new OrderLog(this.sql);
  }

  private migrate() {
    const v = (this.sql.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    if (v < 1) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE users (
          id INTEGER PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          email TEXT,
          pass TEXT NOT NULL DEFAULT '',
          admin INTEGER NOT NULL DEFAULT 0,
          tv INTEGER NOT NULL DEFAULT 1,
          created INTEGER NOT NULL,
          setup_hash TEXT,
          setup_until INTEGER
        );
        CREATE TABLE org (
          id TEXT PRIMARY KEY,
          side TEXT NOT NULL CHECK (side IN ('b','r')),
          parent TEXT REFERENCES org(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          name TEXT NOT NULL,
          lead INTEGER NOT NULL DEFAULT 0,
          sort INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        PRAGMA user_version = 1;
        COMMIT;`);
      const ins = this.sql.prepare('INSERT INTO org (id, side, parent, kind, name, lead, sort) VALUES (?, ?, ?, ?, ?, ?, ?)');
      this.sql.exec('BEGIN');
      for (const n of defaultOrg()) ins.run(n.id, n.side, n.parent, n.kind, n.name, n.lead ? 1 : 0, n.sort);
      this.sql.exec('COMMIT');
    }
    if (v < 2) {
      this.sql.exec(`
        BEGIN;
        ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE users ADD COLUMN pw_default INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN verify_hash TEXT;
        ALTER TABLE users ADD COLUMN verify_until INTEGER;
        CREATE TABLE alerts (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, text TEXT NOT NULL, by_user INTEGER);
        PRAGMA user_version = 2;
        COMMIT;`);
    }
    if (v < 3) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE plans (
          id INTEGER PRIMARY KEY,
          owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          data TEXT NOT NULL,
          updated INTEGER NOT NULL
        );
        CREATE INDEX plans_owner ON plans(owner);
        PRAGMA user_version = 3;
        COMMIT;`);
    }
    // ühised operatsioonid (admini plaan ja poolte plaanid), mängude tulemused ja kasutaja vaate seaded
    if (v < 4) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE ops (id INTEGER PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, scenario TEXT NOT NULL, updated INTEGER NOT NULL);
        CREATE TABLE op_sides (
          op INTEGER NOT NULL REFERENCES ops(id) ON DELETE CASCADE,
          side TEXT NOT NULL CHECK (side IN ('b','r')),
          data TEXT NOT NULL,
          part TEXT NOT NULL,
          updated INTEGER NOT NULL,
          by_user TEXT NOT NULL,
          PRIMARY KEY (op, side)
        );
        CREATE TABLE results (id INTEGER PRIMARY KEY, ended INTEGER NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, game TEXT NOT NULL);
        CREATE TABLE games (code TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL, data TEXT NOT NULL);
        CREATE TABLE prefs (user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL);
        PRAGMA user_version = 4;
        COMMIT;`);
    }
    // järelarutelu salvestis juppide kaupa: jupp 0 on stsenaarium, järgmised on kaadrid (kokku pakitud)
    if (v < 5) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE replay (game TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (game, n));
        PRAGMA user_version = 5;
        COMMIT;`);
    }
    // admini enda struktuurimallid (valmis mallid on mängumootoris forces.ts); sõlmed on salvestatud siniste id-dega
    if (v < 6) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE org_templates (id INTEGER PRIMARY KEY, name TEXT NOT NULL, nodes TEXT NOT NULL, updated INTEGER NOT NULL);
        PRAGMA user_version = 6;
        COMMIT;`);
    }
    // nimega mäng: selgitus, kaasasolev struktuur (mõlemad pooled) ja kas see on osalejatele kätte antud; varem avaldatud jäävad nähtavaks
    if (v < 7) {
      this.sql.exec(`
        BEGIN;
        ALTER TABLE ops ADD COLUMN about TEXT NOT NULL DEFAULT '';
        ALTER TABLE ops ADD COLUMN org TEXT;
        ALTER TABLE ops ADD COLUMN shared INTEGER NOT NULL DEFAULT 1;
        PRAGMA user_version = 7;
        COMMIT;`);
    }
    // admini taktikalehed: liikumiskorraldus ja lahingurivistus (kuju ja kontroll: mängumootori tactics.ts)
    if (v < 8) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE tactics (id INTEGER PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL);
        PRAGMA user_version = 8;
        COMMIT;`);
    }
    // üksuse varustus: masinad, relvad, laskekaugus ja mõju (JSON, kuju: mängumootori equipment.ts); lahingpaar (teise ametikoha id)
    if (v < 9) {
      this.sql.exec(`
        BEGIN;
        ALTER TABLE org ADD COLUMN kit TEXT;
        ALTER TABLE org ADD COLUMN pair TEXT;
        PRAGMA user_version = 9;
        COMMIT;`);
    }
    // salvestatud olukorrad: mängu seis ühel hetkel (sama kuju mis pooleli mängul), millest saab uue mängu alustada
    if (v < 10) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE snaps (id INTEGER PRIMARY KEY, owner INTEGER NOT NULL, name TEXT NOT NULL, minutes INTEGER NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL);
        PRAGMA user_version = 10;
        COMMIT;`);
    }
    // kumma poole eest mängija valmis mängus on: teise poole plaani talle siis enam ei anta (reeglid: ops.ts)
    if (v < 11) {
      this.sql.exec(`
        BEGIN;
        CREATE TABLE op_players (
          op INTEGER NOT NULL REFERENCES ops(id) ON DELETE CASCADE,
          user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          side TEXT NOT NULL CHECK (side IN ('b','r')),
          PRIMARY KEY (op, user)
        );
        PRAGMA user_version = 11;
        COMMIT;`);
    }
    // struktuurimallidel on looja ja linnuke „Avalik“; varasemad mallid jäävad ilma omanikuta ja neid näeb admin nagu enne
    if (!(this.sql.prepare('PRAGMA table_info(org_templates)').all() as { name: string }[]).some((c) => c.name === 'owner')) {
      this.sql.exec('ALTER TABLE org_templates ADD COLUMN shared INTEGER NOT NULL DEFAULT 0; ALTER TABLE org_templates ADD COLUMN owner INTEGER REFERENCES users(id) ON DELETE CASCADE;');
    }
    // mustandid serveris. Need tabelid on eraldi ja ei sõltu versiooninumbrist, seega võivad teised muudatused tulla enne või pärast
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS drafts (owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, link TEXT, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS draft_states (id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, link TEXT, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS draft_states_owner ON draft_states(owner);`);
    // avalik või privaatne plaan; koopia puhul ka see, millisest plaanist ja millisest salvestusest see tehti
    if (v < 12) {
      this.sql.exec(`
        BEGIN;
        ALTER TABLE plans ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE plans ADD COLUMN src INTEGER;
        ALTER TABLE plans ADD COLUMN src_rev INTEGER;
        PRAGMA user_version = 12;
        COMMIT;`);
    }
    // vastase lehed (enemies()): samuti ilma versiooninumbrita
    this.sql.exec('CREATE TABLE IF NOT EXISTS enemy_forces (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)');
    // salvestatud struktuuri juurde kuuluv pool ja taktikaleht (haldusleht); mallil, mis tehti varem või mujal, seda rida ei ole
    this.sql.exec('CREATE TABLE IF NOT EXISTS force_sheets (tpl INTEGER PRIMARY KEY REFERENCES org_templates(id) ON DELETE CASCADE, base TEXT NOT NULL, data TEXT NOT NULL)');
    // endised kasutajanimed räsina: nime ennast (sageli isiklik e-posti aadress) alles ei hoita
    this.sql.exec('CREATE TABLE IF NOT EXISTS old_names (hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE)');
    // uus e-posti aadress, mis ootab kinnitamist (kuni lingi avamiseni kehtib vana). Ilma versiooninumbrita,
    // et see ei sõltuks järjekorrast, milles teised skeemi muudatused serverisse jõuavad.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS email_change (
      user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL, hash TEXT NOT NULL, until INTEGER NOT NULL)`);
  }

  // ------------------------------------------------------------ mustandid: üks konto kohta ja selle varasemad seisud
  draft(owner: number): { data: string; link: string | null; updated: number } | null {
    return (this.sql.prepare('SELECT data, link, updated FROM drafts WHERE owner = ?').get(owner) as any) ?? null;
  }
  /**
   * Uus mustand eelmise asemele. Eelmine jääb varasemaks seisuks, kui viimasest seisust on 10 minutit möödas või `keep` on antud
   * (avati midagi muud või kustutati suur osa). Alles on viimased 10.
   */
  saveDraft(owner: number, data: string, link: string | null, keep: boolean, o: { by?: string; replaced?: boolean; state?: number } = {}): number {
    const cur = this.draft(owner), now = Math.max(Date.now(), (cur?.updated ?? 0) + 1);
    const last = (this.sql.prepare('SELECT MAX(at) AS at FROM draft_states WHERE owner = ?').get(owner) as { at: number | null }).at ?? 0;
    this.sql.exec('BEGIN');
    try {
      const kept = cur && (keep || cur.updated - last >= DRAFT_STEP_MS) ? this.keepDraft(owner, cur.data, cur.link, cur.updated) : null;
      if (o.by) this.logDraft(owner, cur, kept, data, link, now, { ...o, by: o.by });
      this.sql.prepare('INSERT INTO drafts (owner, data, link, updated) VALUES (?, ?, ?, ?) ON CONFLICT(owner) DO UPDATE SET data = excluded.data, link = excluded.link, updated = excluded.updated').run(owner, data, link, now);
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
    return now;
  }
  /** Mille juurde mustandi käsu versioonid kuuluvad. Valmis mängu mustandil neid ei ole: seal tekib versioon mängu salvestamisel. */
  private draftScope(owner: number, data: any, link: string | null): string | null {
    if (data?.op) return null;
    const id = link ? JSON.parse(link).planId : null;
    return Number.isInteger(id) && this.sql.prepare('SELECT 1 FROM plans WHERE owner = ? AND id = ?').get(owner, id) ? `p:${id}` : `d:${owner}`;
  }
  private logDraft(owner: number, cur: { data: string; link: string | null; updated: number } | null, kept: number | null, data: string, link: string | null, now: number, o: { by: string; replaced?: boolean; state?: number }) {
    const was = cur && JSON.parse(cur.data), x = JSON.parse(data), from = cur && this.draftScope(owner, was, cur.link), to = this.draftScope(owner, x, link), own = `d:${owner}`;
    // redaktorisse avati midagi muud: salvestamata plaani arhiiv jääb selle varasema seisu juurde ja tuleb sealt koos temaga tagasi
    if (o.replaced && from === own && kept !== null) this.orders.move(own, `s:${kept}`);
    // eelmise plaani jäägid ei tohi uue plaani arhiivi sattuda
    if (o.replaced && to === own) this.orders.remove(own);
    if (!to) return;
    if (o.replaced && to === own && o.state !== undefined && this.draftState(owner, o.state)) this.orders.copy(`s:${o.state}`, own);
    if (!this.orders.has(to)) {
      const plan = to === own ? null : this.plan(owner, Number(to.slice(2)));
      if (plan) this.orders.record(to, planParts(JSON.parse(plan.data)), null, { at: plan.updated });
      else if (from === to && !o.replaced) this.orders.record(to, planParts(was), null, { at: cur!.updated });
    }
    this.orders.record(to, planParts(x), o.by, { at: now });
  }
  /** Oma plaan salvestati. Uus plaan saab kaasa selle arhiivi, mille pealt ta tehti. */
  logPlan(owner: number, id: number, data: any, by: string, fresh: boolean) {
    if (data?.op) return;
    const cur = fresh ? this.draft(owner) : null, from = cur && this.draftScope(owner, JSON.parse(cur.data), cur.link);
    if (from === `d:${owner}`) this.orders.move(from, `p:${id}`); else if (from) this.orders.copy(from, `p:${id}`);
    this.orders.record(`p:${id}`, planParts(data), by);
  }
  /** Mäng tehti oma plaanist: selle arhiiv läheb mänguga kaasa, kui serveris olev mustand on seesama plaan. */
  gameOrders(owner: number, code: string, briefs: unknown) {
    const cur = this.draft(owner), was = cur && JSON.parse(cur.data), from = cur && this.draftScope(owner, was, cur.link);
    const texts = (b: any) => JSON.stringify(BRIEF_TIERS.map((k) => parseBrief(b?.[k]).text));
    if (from && texts(was.briefs) === texts(briefs)) this.orders.copy(from, `g:${code}`);
  }
  keepDraft(owner: number, data: string, link: string | null, at: number): number {
    const id = Number(this.sql.prepare('INSERT INTO draft_states (owner, data, link, at) VALUES (?, ?, ?, ?)').run(owner, data, link, at).lastInsertRowid);
    this.sql.prepare('DELETE FROM draft_states WHERE owner = ? AND id NOT IN (SELECT id FROM draft_states WHERE owner = ? ORDER BY id DESC LIMIT ?)').run(owner, owner, DRAFT_STATES);
    this.sql.exec("DELETE FROM order_versions WHERE scope LIKE 's:%' AND NOT EXISTS (SELECT 1 FROM draft_states WHERE 's:' || id = scope)");
    return id;
  }
  draftStates(owner: number): { id: number; at: number; name: string; count: number }[] {
    return this.sql.prepare("SELECT id, at, json_extract(data, '$.name') AS name, json_array_length(data, '$.features') AS count FROM draft_states WHERE owner = ? ORDER BY at DESC, id DESC").all(owner) as any;
  }
  draftState(owner: number, id: number): { data: string; link: string | null } | null {
    return (this.sql.prepare('SELECT data, link FROM draft_states WHERE owner = ? AND id = ?').get(owner, id) as any) ?? null;
  }

  // ------------------------------------------------------------ vastase lehed: struktuur, relvastus ja taktika (kuju: mängumootori enemy.ts)
  /** Admini muudetud lehed; muutmata vastasel kehtib mängumootori vaikeväärtus. */
  enemies(): Record<SheetKey, { sheet: EnemySheet; changed: boolean }> {
    const rows = new Map((this.sql.prepare('SELECT key, data FROM enemy_forces').all() as { key: string; data: string }[]).map((r) => [r.key, r.data]));
    return Object.fromEntries(SHEET_KEYS.map((k) => [k, { sheet: rows.has(k) ? parseEnemy(k, JSON.parse(rows.get(k)!)) : defaultEnemy(k), changed: rows.has(k) }])) as Record<SheetKey, { sheet: EnemySheet; changed: boolean }>;
  }
  saveEnemy(key: SheetKey, sheet: EnemySheet) {
    this.sql.prepare('INSERT INTO enemy_forces (key, data, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated = excluded.updated').run(key, JSON.stringify(sheet), Date.now());
  }
  resetEnemy(key: SheetKey) { this.sql.prepare('DELETE FROM enemy_forces WHERE key = ?').run(key); }

  close() { this.sql.close(); }

  // ------------------------------------------------------------ kontod
  userById(id: number) { return toUser(this.sql.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined); }
  userByName(username: string) { return toUser(this.sql.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined); }
  /** Selle e-posti aadressiga kontod (sama aadress võib olla mitmel kontol). */
  usersByEmail(email: string): User[] {
    return (this.sql.prepare('SELECT * FROM users WHERE email = ? ORDER BY id LIMIT 5').all(email) as unknown as UserRow[]).map((r) => toUser(r)!);
  }
  users(): User[] { return (this.sql.prepare('SELECT * FROM users ORDER BY id').all() as unknown as UserRow[]).map((r) => toUser(r)!); }
  userCount() { return (this.sql.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n; }

  createUser(username: string, pass: string, email: string | null, admin = false, opts: { verified?: boolean; pwDefault?: boolean } = {}): User {
    const r = this.sql.prepare('INSERT INTO users (username, email, pass, admin, created, verified, pw_default) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(username, email, pass, admin ? 1 : 0, Date.now(), opts.verified === false ? 0 : 1, opts.pwDefault ? 1 : 0);
    return this.userById(Number(r.lastInsertRowid))!;
  }

  /** Uus parool; vanad sisselogimised ja seadistuslink kaotavad kehtivuse. */
  setPassword(id: number, pass: string) {
    this.sql.prepare('UPDATE users SET pass = ?, tv = tv + 1, pw_default = 0, setup_hash = NULL, setup_until = NULL WHERE id = ?').run(pass, id);
  }
  /** Vaikeparool (= kasutajanimi). Vanad sisselogimised kaotavad kehtivuse. */
  setDefaultPassword(id: number, pass: string) {
    this.sql.prepare('UPDATE users SET pass = ?, tv = tv + 1, pw_default = 1, setup_hash = NULL, setup_until = NULL WHERE id = ?').run(pass, id);
  }
  /** Kasutaja otsustas vaikeparooli alles jätta: enam ei küsita. */
  keepPassword(id: number) { this.sql.prepare('UPDATE users SET pw_default = 0 WHERE id = ?').run(id); }

  setVerifyToken(id: number, hash: string, until: number) {
    this.sql.prepare('UPDATE users SET verify_hash = ?, verify_until = ? WHERE id = ?').run(hash, until, id);
  }
  verifyEmailById(id: number) { this.sql.prepare('UPDATE users SET verified = 1, verify_hash = NULL, verify_until = NULL WHERE id = ?').run(id); }
  /** Kinnitab e-posti lingi järgi ja tagastab kasutaja. */
  verifyEmail(hash: string): User | null {
    const r = this.sql.prepare('SELECT * FROM users WHERE verify_hash = ? AND verify_until > ?').get(hash, Date.now()) as UserRow | undefined;
    if (!r) return null;
    this.sql.prepare('UPDATE users SET verified = 1, verify_hash = NULL, verify_until = NULL WHERE id = ?').run(r.id);
    return this.userById(r.id);
  }
  setAdmin(id: number, admin: boolean) { this.sql.prepare('UPDATE users SET admin = ? WHERE id = ?').run(admin ? 1 : 0, id); }
  /** Uus e-post. Vanale aadressile saadetud parooli lingid ja pooleli aadressivahetus kaotavad kehtivuse. */
  setEmail(id: number, email: string | null) {
    this.sql.prepare('UPDATE users SET email = ?, setup_hash = NULL, setup_until = NULL WHERE id = ?').run(email, id);
    this.sql.prepare('DELETE FROM email_change WHERE user = ?').run(id);
  }
  setEmailChange(id: number, email: string, hash: string, until: number) {
    this.sql.prepare('INSERT OR REPLACE INTO email_change (user, email, hash, until) VALUES (?, ?, ?, ?)').run(id, email, hash, until);
  }
  /** Kinnitamist ootav aadress, kui link kuulub sellele kontole ja kehtib. */
  emailChange(id: number, hash: string): string | null {
    return (this.sql.prepare('SELECT email FROM email_change WHERE user = ? AND hash = ? AND until > ?').get(id, hash, Date.now()) as { email: string } | undefined)?.email ?? null;
  }

  /**
   * Uus kasutajanimi. Plaanid, mängud, õigused, parool ja sisselogimised käivad konto id järgi ja jäävad alles.
   * Vana nimi asendatakse ka varem salvestatud mängudes, järelaruteludes ja häiretes, kõik korraga või mitte midagi.
   */
  renameUser(id: number, name: string) {
    const old = this.userById(id)!.username;
    this.sql.exec('BEGIN');
    try {
      // parool ei muutu, seega ei ole see enam sama mis kasutajanimi
      this.sql.prepare('UPDATE users SET username = ?, pw_default = 0 WHERE id = ?').run(name, id);
      this.sql.prepare('INSERT OR REPLACE INTO old_names (hash, user) VALUES (?, ?)').run(sha256(short(old)), id);
      this.sql.prepare('UPDATE op_sides SET by_user = ? WHERE by_user = ?').run(name, old);
      this.orders.rename(old, name);
      this.sql.prepare('UPDATE alerts SET text = REPLACE(text, ?, ?) WHERE by_user = ?').run(`(${old}, `, `(${name}, `, id);
      // tekstid, milles nimi võib olla. Plaanidest ainult enda omad ja mängude tulemustest need, kus ta ise mängis; muutmise aeg jääb samaks, et koopiad oma algse plaaniga seotuks jääksid.
      const json = (x: string) => renameJson(x, old, name) ?? x, title = (x: string) => renameTitle(x, old, name), game = (x: string) => renameGame(x, old, name);
      const places: [table: string, own: string, columns: Record<string, (x: string) => string>][] = [
        ['results', `WHERE EXISTS (SELECT 1 FROM json_each(results.data, '$.who') WHERE value = ?)`, { name: game, data: json }], ['games', '', { name: title, data: json }], ['snaps', '', { name: title, data: json }],
        ['ops', '', { name: title, data: json, scenario: json }], ['plans', 'WHERE owner = ?', { name: title, data: json }],
        ['drafts', 'WHERE owner = ?', { data: json, link: json }], ['draft_states', 'WHERE owner = ?', { data: json, link: json }],
      ];
      for (const [table, own, columns] of places) {
        const rows = this.sql.prepare(`SELECT rowid AS k FROM ${table} ${own}`).all(...(own ? [id] : [])) as { k: number }[];
        for (const [col, change] of Object.entries(columns)) {
          const get = this.sql.prepare(`SELECT ${col} AS x FROM ${table} WHERE rowid = ?`), put = this.sql.prepare(`UPDATE ${table} SET ${col} = ? WHERE rowid = ?`);
          for (const { k } of rows) { const { x } = get.get(k) as { x: string | null }, next = x && change(x); if (next !== x) put.run(next, k); }
        }
      }
      // järelarutelu jupid on pakitud: need loetakse ükshaaval, et kõik korraga mällu ei tuleks
      const get = this.sql.prepare('SELECT data FROM replay WHERE game = ? AND n = ?');
      for (const { game, n } of this.sql.prepare('SELECT game, n FROM replay').all() as { game: string; n: number }[]) {
        const next = renameJson(inflateRawSync((get.get(game, n) as { data: Uint8Array }).data).toString(), old, name);
        if (next) this.putReplay(game, n, deflateRawSync(next));
      }
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
  }
  /** Asendab brauserist tulnud pealkirjades endised kasutajanimed praegustega. Nimi, mida keegi praegu kasutab, jääb alles. Tagastab, kas midagi muutus. */
  freshNames(x: unknown): boolean {
    return freshTitles(x, (word) => {
      const r = this.sql.prepare('SELECT username FROM users JOIN old_names ON users.id = old_names.user WHERE hash = ?').get(sha256(word)) as { username: string } | undefined;
      if (!r || this.sql.prepare("SELECT 1 FROM users WHERE username = ? OR substr(username, 1, ?) = ?").get(word, word.length + 1, `${word}@`)) return null;
      return short(r.username);
    });
  }
  /** Logib konto kõigist seadmetest välja. */
  bumpTokens(id: number) { this.sql.prepare('UPDATE users SET tv = tv + 1 WHERE id = ?').run(id); }

  setSetupToken(id: number, hash: string, until: number) {
    this.sql.prepare('UPDATE users SET setup_hash = ?, setup_until = ? WHERE id = ?').run(hash, until, id);
  }
  userBySetupToken(hash: string): User | null {
    const r = this.sql.prepare('SELECT * FROM users WHERE setup_hash = ? AND setup_until > ?').get(hash, Date.now()) as UserRow | undefined;
    return toUser(r);
  }

  // ------------------------------------------------------------ struktuuripuu
  org(): OrgNode[] {
    return (this.sql.prepare('SELECT * FROM org ORDER BY side, sort, name, id').all() as any[])
      .map((r) => { const kit = r.kit ? parseKit(JSON.parse(r.kit)) : undefined; return { id: r.id, side: r.side as Side, parent: r.parent, kind: r.kind as OrgKind, name: r.name, lead: !!r.lead, sort: r.sort, ...(kit ? { kit } : {}), ...(r.pair ? { pair: r.pair } : {}) }; });
  }

  addOrg(parentId: string, kind: OrgKind, name: string, lead: boolean): OrgNode {
    const parent = this.org().find((n) => n.id === parentId);
    if (!parent) throw new Error('noNode');
    if (!CHILD_KINDS[parent.kind].includes(kind)) throw new Error('badChild');
    const sort = (this.sql.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM org WHERE parent = ?').get(parentId) as { s: number }).s;
    let id = '';
    do id = `${parent.side}.${Math.random().toString(36).slice(2, 8)}`; while (this.org().some((n) => n.id === id));
    this.sql.prepare('INSERT INTO org (id, side, parent, kind, name, lead, sort) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, parent.side, parentId, kind, name, kind === 'pos' && lead ? 1 : 0, sort);
    return this.org().find((n) => n.id === id)!;
  }

  updateOrg(id: string, ch: { name?: string; lead?: boolean }) {
    const n = this.org().find((x) => x.id === id);
    if (!n) throw new Error('noNode');
    if (ch.name !== undefined) this.sql.prepare('UPDATE org SET name = ? WHERE id = ?').run(ch.name, id);
    if (ch.lead !== undefined && n.kind === 'pos') this.sql.prepare('UPDATE org SET lead = ? WHERE id = ?').run(ch.lead ? 1 : 0, id);
  }

  /** Kustutab sõlme koos kõige selle all olevaga. Pataljoni (puu juurt) kustutada ei saa. */
  deleteOrg(id: string) {
    const n = this.org().find((x) => x.id === id);
    if (!n) throw new Error('noNode');
    if (!n.parent) throw new Error('rootDelete');
    this.sql.prepare('DELETE FROM org WHERE id = ?').run(id);
  }

  /** Asendab kogu struktuuripuu (failist import). Sõlmed peavad olema kontrollitud (validateOrg). */
  replaceOrg(nodes: OrgNode[]) {
    const ins = this.sql.prepare('INSERT INTO org (id, side, parent, kind, name, lead, sort, kit, pair) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    // ülemad enne alluvaid (võõrvõti)
    const done = new Set<string>(), ordered: OrgNode[] = [];
    while (ordered.length < nodes.length) {
      const before = ordered.length;
      for (const n of nodes) if (!done.has(n.id) && (!n.parent || done.has(n.parent))) { ordered.push(n); done.add(n.id); }
      if (ordered.length === before) throw new Error('badOrg');
    }
    this.sql.exec('BEGIN');
    try {
      this.sql.exec('DELETE FROM org');
      for (const n of ordered) ins.run(n.id, n.side, n.parent, n.kind, n.name, n.lead ? 1 : 0, n.sort, n.kit ? JSON.stringify(n.kit) : null, n.pair ?? null);
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
  }

  // ------------------------------------------------------------ struktuurimallid
  /** Kasutajale nähtavad mallid: enda omad, teiste avalikud ja adminile ka vanad ilma omanikuta mallid. */
  orgTemplates(user: { id: number; admin: boolean }): { id: number; name: string; units: number; updated: number; shared: boolean; mine: boolean; by: string | null; base: SheetKey | null }[] {
    return (this.sql.prepare(`SELECT o.id, o.name, o.nodes, o.updated, o.shared, o.owner, u.username AS by, s.base FROM org_templates o LEFT JOIN users u ON u.id = o.owner LEFT JOIN force_sheets s ON s.tpl = o.id
        WHERE o.owner = ? OR o.shared = 1 OR (o.owner IS NULL AND ?) ORDER BY o.name`).all(user.id, user.admin ? 1 : 0) as any[])
      .map((r) => ({ id: r.id, name: r.name, units: (JSON.parse(r.nodes) as OrgNode[]).filter((n) => n.kind !== 'pos').length, updated: r.updated, shared: !!r.shared, mine: r.owner === user.id || (r.owner === null && user.admin), by: r.by, base: isSheetKey(r.base) ? r.base : null }));
  }
  /** Mitu malli kontol juba on. */
  orgTemplateCount(owner: number): number { return (this.sql.prepare('SELECT COUNT(*) AS n FROM org_templates WHERE owner = ?').get(owner) as { n: number }).n; }
  /** Salvestab ühe poole praeguse struktuuri mallina. */
  saveOrgTemplate(owner: number, name: string, side: Side) { this.putOrgTemplate(owner, null, name, this.org().filter((n) => n.side === side)); }
  /** Salvestab malli otse sõlmedest (redaktorist). id = olemasoleva malli ülekirjutamine. Sõlmed ja õigus on juba kontrollitud. */
  putOrgTemplate(owner: number, id: number | null, name: string, nodes: OrgNode[]): number | null {
    const data = JSON.stringify(orgToSide(nodes, 'b'));
    if (id == null) { return Number(this.sql.prepare('INSERT INTO org_templates (name, nodes, updated, owner) VALUES (?, ?, ?, ?)').run(name, data, Date.now(), owner).lastInsertRowid); }
    return this.sql.prepare('UPDATE org_templates SET name = ?, nodes = ?, updated = ? WHERE id = ?').run(name, data, Date.now(), id).changes > 0 ? id : null;
  }
  /** Malli taktikaleht ja liik, mille järgi see tehti (liik määrab ka poole). */
  forceSheet(tpl: number): { base: SheetKey; sheet: EnemySheet } | null {
    const r = this.sql.prepare('SELECT base, data FROM force_sheets WHERE tpl = ?').get(tpl) as { base: string; data: string } | undefined;
    return r && isSheetKey(r.base) ? { base: r.base, sheet: parseEnemy(r.base, JSON.parse(r.data)) } : null;
  }
  putForceSheet(tpl: number, base: SheetKey, sheet: EnemySheet) {
    this.sql.prepare('INSERT INTO force_sheets (tpl, base, data) VALUES (?, ?, ?) ON CONFLICT(tpl) DO UPDATE SET base = excluded.base, data = excluded.data').run(tpl, base, JSON.stringify(sheet));
  }
  shareOrgTemplate(id: number, shared: boolean) { this.sql.prepare('UPDATE org_templates SET shared = ? WHERE id = ?').run(shared ? 1 : 0, id); }
  orgTemplate(id: number): { name: string; nodes: OrgNode[] } | null {
    const r = this.sql.prepare('SELECT name, nodes FROM org_templates WHERE id = ?').get(id) as { name: string; nodes: string } | undefined;
    return r ? { name: r.name, nodes: JSON.parse(r.nodes) } : null;
  }
  deleteOrgTemplate(id: number) { return this.sql.prepare('DELETE FROM org_templates WHERE id = ?').run(id).changes > 0; }

  // ------------------------------------------------------------ taktikalehed
  tactics(): { id: number; units: number; tactic: Tactic }[] {
    return (this.sql.prepare('SELECT id, data FROM tactics ORDER BY name, id').all() as { id: number; data: string }[])
      .map((r) => { const tactic = JSON.parse(r.data) as Tactic; return { id: r.id, units: tacticUnits(tactic), tactic }; });
  }
  /** Uus leht (id puudub) või olemasoleva muutmine. Tagastab lehe numbri või null, kui sellist lehte pole. */
  saveTactic(id: number | null, x: Tactic): number | null {
    if (id == null) return Number(this.sql.prepare('INSERT INTO tactics (name, data, updated) VALUES (?, ?, ?)').run(x.name, JSON.stringify(x), Date.now()).lastInsertRowid);
    return this.sql.prepare('UPDATE tactics SET name = ?, data = ?, updated = ? WHERE id = ?').run(x.name, JSON.stringify(x), Date.now(), id).changes ? id : null;
  }
  deleteTactic(id: number) { return this.sql.prepare('DELETE FROM tactics WHERE id = ?').run(id).changes > 0; }

  // ------------------------------------------------------------ plaanid (konto kaupa)
  plans(owner: number): PlanMeta[] {
    return (this.sql.prepare('SELECT id, name, updated, LENGTH(data) AS size, shared FROM plans WHERE owner = ? ORDER BY updated DESC').all(owner) as any[]).map((r) => ({ ...r, shared: !!r.shared }));
  }
  plan(owner: number, id: number): (PlanMeta & { data: string }) | null {
    const r = this.sql.prepare('SELECT id, name, updated, LENGTH(data) AS size, shared, data FROM plans WHERE owner = ? AND id = ?').get(owner, id) as any;
    return r ? { ...r, shared: !!r.shared } : null;
  }
  planCount(owner: number) { return (this.sql.prepare('SELECT COUNT(*) AS n FROM plans WHERE owner = ?').get(owner) as { n: number }).n; }
  /** Uus plaan (id puudub) või olemasoleva ülekirjutamine. Tagastab null, kui sellist plaani pole. */
  savePlan(owner: number, id: number | null, name: string, data: string, x: { shared?: boolean; src?: number; srcRev?: number } = {}): PlanMeta | null {
    const now = Date.now();
    if (id == null) {
      const r = this.sql.prepare('INSERT INTO plans (owner, name, data, updated, shared, src, src_rev) VALUES (?, ?, ?, ?, ?, ?, ?)').run(owner, name, data, now, x.shared ? 1 : 0, x.src ?? null, x.srcRev ?? null);
      id = Number(r.lastInsertRowid);
    } else if (!this.sql.prepare('UPDATE plans SET name = ?, data = ?, updated = ? WHERE owner = ? AND id = ?').run(name, data, now, owner, id).changes) return null;
    return { id, name, updated: now, size: data.length, shared: this.plan(owner, id)!.shared };
  }
  /**
   * Uus nimi salvestatud plaanile. Muutmise aeg läheb edasi: teine aken, kus plaan on veel vana nimega lahti, ei saa vana nime tagasi
   * kirjutada. Teiste kasutajate koopiad jäävad sama salvestusega seotuks, sest sisu ei muutunud.
   */
  renamePlan(owner: number, id: number, name: string): PlanMeta | null {
    const p = this.plan(owner, id);
    if (!p) return null;
    const now = Math.max(Date.now(), p.updated + 1);
    this.sql.exec('BEGIN');
    try {
      this.sql.prepare('UPDATE plans SET name = ?, data = ?, updated = ? WHERE id = ?').run(name, JSON.stringify({ ...JSON.parse(p.data), name }), now, id);
      this.sql.prepare('UPDATE plans SET src_rev = ? WHERE src = ? AND src_rev = ?').run(now, id, p.updated);
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
    const { data: _data, ...meta } = this.plan(owner, id)!;
    return meta;
  }
  /** Uus privaatne plaan salvestatud plaanist koos selle käskude arhiiviga. Planeerimise kell algab koopias algusest. */
  duplicatePlan(owner: number, id: number, name: string): PlanMeta | null {
    const p = this.plan(owner, id);
    if (!p) return null;
    const { prep: _prep, ...data } = JSON.parse(p.data), copy = this.savePlan(owner, null, name, JSON.stringify({ ...data, name }))!;
    if (!data.op) this.orders.copy(`p:${id}`, `p:${copy.id}`);
    return copy;
  }
  /** Avalikuks või privaatseks. Sisu ja salvestamise aeg ei muutu. */
  sharePlan(owner: number, id: number, shared: boolean) { return this.sql.prepare('UPDATE plans SET shared = ? WHERE owner = ? AND id = ?').run(shared ? 1 : 0, owner, id).changes > 0; }
  /** Teiste avalikud plaanid koos omaniku nimega. */
  publicPlans(user: number): PublicPlan[] {
    return this.sql.prepare(`SELECT p.id, p.name, p.updated, u.username AS by,
        (SELECT MAX(c.id) FROM plans c WHERE c.owner = ? AND c.src = p.id AND c.src_rev = p.updated) AS copy
      FROM plans p JOIN users u ON u.id = p.owner WHERE p.shared = 1 AND p.owner <> ? ORDER BY p.updated DESC LIMIT 200`).all(user, user) as unknown as PublicPlan[];
  }
  publicPlan(id: number): { id: number; name: string; updated: number; data: string } | null {
    return (this.sql.prepare('SELECT id, name, updated, data FROM plans WHERE id = ? AND shared = 1').get(id) as any) ?? null;
  }
  deletePlan(owner: number, id: number) {
    const ok = this.sql.prepare('DELETE FROM plans WHERE owner = ? AND id = ?').run(owner, id).changes > 0;
    if (ok) this.orders.remove(`p:${id}`);
    return ok;
  }

  // ------------------------------------------------------------ salvestatud olukorrad
  /** Oma salvestatud olukorrad; admin näeb kõigi omi. */
  snaps(owner: number, admin: boolean): { id: number; name: string; minutes: number; at: number; by: string; tom: boolean }[] {
    return (this.sql.prepare(`SELECT s.id, s.name, s.minutes, s.at, COALESCE(u.username, '') AS by, json_extract(s.data, '$.tom.phase') AS tom FROM snaps s LEFT JOIN users u ON u.id = s.owner
      WHERE s.owner = ? OR ? ORDER BY s.at DESC LIMIT 200`).all(owner, admin ? 1 : 0) as any[]).map((r) => ({ ...r, tom: !!r.tom }));
  }
  addSnap(owner: number, name: string, minutes: number, data: string) {
    if ((this.sql.prepare('SELECT COUNT(*) AS n FROM snaps WHERE owner = ?').get(owner) as { n: number }).n >= 100) throw new Error('snapFull');
    this.sql.prepare('INSERT INTO snaps (owner, name, minutes, at, data) VALUES (?, ?, ?, ?, ?)').run(owner, name, minutes, Date.now(), data);
  }
  snap(id: number, owner: number, admin: boolean): string | null {
    return (this.sql.prepare('SELECT data FROM snaps WHERE id = ? AND (owner = ? OR ?)').get(id, owner, admin ? 1 : 0) as { data: string } | undefined)?.data ?? null;
  }
  deleteSnap(id: number, owner: number, admin: boolean) { return this.sql.prepare('DELETE FROM snaps WHERE id = ? AND (owner = ? OR ?)').run(id, owner, admin ? 1 : 0).changes > 0; }

  // ------------------------------------------------------------ operatsioonid (admini plaan ja poolte plaanid)
  /** `tom` näitab, et operatsioon on taktikalise otsustusmängu olukord. */
  ops(): (OpMeta & { about: string; shared: boolean; org: string | null; tom: boolean })[] {
    return (this.sql.prepare("SELECT id, name, updated, about, shared, org, json_extract(data, '$.tom.on') AS tom FROM ops ORDER BY updated DESC").all() as any[]).map((r) => ({ ...r, tom: !!r.tom, shared: !!r.shared }));
  }
  /** Mängu nimi, selgitus, struktuur või kätteandmine; plaani see ei muuda. */
  setOp(id: number, x: { name?: string; about?: string; org?: string; shared?: boolean }) {
    return this.sql.prepare('UPDATE ops SET name = COALESCE(?, name), about = COALESCE(?, about), org = COALESCE(?, org), shared = COALESCE(?, shared) WHERE id = ?')
      .run(x.name ?? null, x.about ?? null, x.org ?? null, x.shared === undefined ? null : Number(x.shared), id).changes > 0;
  }
  op(id: number): (OpMeta & { data: string; scenario: string; about: string; org: string | null; shared: number }) | null {
    return (this.sql.prepare('SELECT * FROM ops WHERE id = ?').get(id) as any) ?? null;
  }
  /** Uus mäng on esialgu ainult adminile näha ja saab kaasa praeguse struktuuri. Ülekirjutamine struktuuri ei muuda. */
  saveOp(id: number | null, name: string, data: string, scenario: string, about = ''): OpMeta | null {
    const updated = Date.now();
    if (id == null) id = Number(this.sql.prepare('INSERT INTO ops (name, data, scenario, updated, about, org, shared) VALUES (?, ?, ?, ?, ?, ?, 0)').run(name, data, scenario, updated, about, JSON.stringify(this.org())).lastInsertRowid);
    else if (!this.sql.prepare('UPDATE ops SET name = ?, data = ?, scenario = ?, updated = ? WHERE id = ?').run(name, data, scenario, updated, id).changes) return null;
    return { id, name, updated };
  }
  /** Uus mäng olemasolevast: poolte plaanid tulevad kaasa. */
  copyOpSides(from: number, to: number) {
    this.sql.prepare('INSERT OR IGNORE INTO op_sides (op, side, data, part, updated, by_user) SELECT ?, side, data, part, updated, by_user FROM op_sides WHERE op = ?').run(to, from);
  }
  /** Valmis mängust uus mäng teise nimega: algplaan, selgitus, struktuur, poolte plaanid ja käskude arhiiv. Mängijatele see veel näha ei ole. */
  duplicateOp(id: number, name: string): OpMeta | null {
    const op = this.op(id);
    if (!op) return null;
    const named = (x: string) => JSON.stringify({ ...JSON.parse(x), name }), copy = this.saveOp(null, name, named(op.data), named(op.scenario), op.about)!;
    if (op.org) this.setOp(copy.id, { org: op.org });
    this.copyOpSides(id, copy.id);
    this.orders.copy(`o:${id}`, `o:${copy.id}`);
    return copy;
  }
  deleteOp(id: number) {
    this.orders.remove(`o:${id}`);
    return this.sql.prepare('DELETE FROM ops WHERE id = ?').run(id).changes > 0;
  }
  opSide(op: number, side: string): { data: string; part: string; updated: number; by: string } | null {
    return (this.sql.prepare('SELECT data, part, updated, by_user AS by FROM op_sides WHERE op = ? AND side = ?').get(op, side) as any) ?? null;
  }
  /** Mängija pool valmis mängus (null, kui ta pole seda veel avanud). */
  opPlayer(op: number, user: number): 'b' | 'r' | null {
    return (this.sql.prepare('SELECT side FROM op_players WHERE op = ? AND user = ?').get(op, user) as any)?.side ?? null;
  }
  setOpPlayer(op: number, user: number, side: string) { this.sql.prepare('INSERT OR IGNORE INTO op_players (op, user, side) VALUES (?, ?, ?)').run(op, user, side); }
  /** Vabastab poole valiku: ühel mängijal või (ilma `user`-ita) kõigil. */
  freeOpPlayer(op: number, user?: number) { this.sql.prepare('DELETE FROM op_players WHERE op = ? AND (? IS NULL OR user = ?)').run(op, user ?? null, user ?? null); }
  saveOpSide(op: number, side: string, data: string, part: string, by: string, at = Date.now()) {
    // versiooninumber peab alati kasvama, ka siis, kui salvestatakse kaks korda samal millisekundil
    const updated = Math.max(at, (this.opSide(op, side)?.updated ?? 0) + 1);
    this.sql.prepare(`INSERT INTO op_sides (op, side, data, part, updated, by_user) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(op, side) DO UPDATE SET data = excluded.data, part = excluded.part, updated = excluded.updated, by_user = excluded.by_user`).run(op, side, data, part, updated, by);
    return { rev: updated, by };
  }

  // ------------------------------------------------------------ mängude tulemused (kustutatakse koos mänguga, alles hoitakse kuni 500)
  /** Igal mängul on üks kirje: sama mängu uus seis kirjutatakse eelmise asemele. */
  putResult(name: string, data: object, game: string) {
    // kasutaja pandud nimi jääb ka siis, kui sama mängu edasi mängitakse
    const old = this.resultOf(game);
    if (old?.data.named) { name = old.name; data = { ...data, named: true }; }
    if (this.sql.prepare('UPDATE results SET ended = ?, name = ?, data = ? WHERE game = ?').run(Date.now(), name, JSON.stringify(data), game).changes) return;
    const id = Number(this.sql.prepare('INSERT INTO results (ended, name, data, game) VALUES (?, ?, ?, ?)').run(Date.now(), name, JSON.stringify(data), game).lastInsertRowid);
    this.sql.prepare('DELETE FROM replay WHERE game IN (SELECT game FROM results WHERE id <= ?)').run(id - 500);
    this.sql.prepare("DELETE FROM order_versions WHERE scope IN (SELECT 'g:' || game FROM results WHERE id <= ?)").run(id - 500);
    this.sql.prepare('DELETE FROM results WHERE id <= ?').run(id - 500);
  }
  /** Mängu salvestuse uus nimi. Lõpuaeg ja sisu jäävad samaks. */
  renameResult(game: string, name: string) { this.sql.prepare("UPDATE results SET name = ?, data = json_set(data, '$.named', json('true')) WHERE game = ?").run(name, game); }
  /** Mängu salvestust nimetab ümber ja kustutab mängu looja (esimene osaleja) või admin, ja alles siis, kui mäng enam ei käi. */
  mayManage(game: string, data: any, user: number, admin: boolean) { return (admin || data.who?.[0] === user) && (!data.running || this.closedGame(game)); }
  /** Kustutab mängud koos tulemuse, salvestise ja käskude arhiiviga. Plaanid, struktuurid ja mängudest õpitu jäävad alles. */
  deleteResults(codes: string[]) {
    this.sql.exec('BEGIN');
    try {
      for (const code of codes) {
        for (const [table, key] of [['results', 'game'], ['replay', 'game'], ['games', 'code']]) this.sql.prepare(`DELETE FROM ${table} WHERE ${key} = ?`).run(code);
        this.orders.remove(`g:${code}`);
      }
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
  }
  /** Salvestise päis: mängu algus ilma kulguta. */
  replayHead(game: string): Uint8Array | null { return (this.sql.prepare('SELECT data FROM replay WHERE game = ? AND n = 0').get(game) as { data: Uint8Array } | undefined)?.data ?? null; }
  /** Tulemused. `aar` on mängu kood, kui antud kasutaja tohib selle järelarutelu avada (osales mängus või on admin). */
  results(user: number, admin: boolean, limit = 50): object[] {
    return (this.sql.prepare('SELECT id, ended, name, data, game, EXISTS (SELECT 1 FROM replay WHERE replay.game = results.game AND n = 0) AS rec FROM results ORDER BY id DESC LIMIT ?').all(limit) as any[]).flatMap((r) => {
      const { who, ...data } = JSON.parse(r.data), mine = admin || who?.includes(user);
      // pooleli mängu näevad ainult osalejad ja admin
      if (data.running && !mine) return [];
      return { ...data, id: r.id, ended: r.ended, name: r.name, ...(r.rec && mine && (!data.running || admin || this.closedGame(r.game)) ? { aar: r.game } : {}), ...(this.mayManage(r.game, { ...data, who }, user, admin) ? { renames: r.game } : {}) };
    });
  }
  /** Lõpetamata mäng, mille tähtaeg on möödas: seda enam edasi mängida ei saa. */
  closedGame(code: string) { return (this.game(code)?.expires ?? Infinity) <= Date.now(); }
  /** Lõppenud mängu tulemus koodi järgi koos osalejate kontodega. */
  resultOf(game: string): { ended: number; name: string; data: any } | null {
    const r = this.sql.prepare('SELECT ended, name, data FROM results WHERE game = ? ORDER BY id DESC LIMIT 1').get(game) as any;
    return r ? { ended: r.ended, name: r.name, data: JSON.parse(r.data) } : null;
  }

  // ------------------------------------------------------------ järelarutelu salvestis
  /** Sama numbriga jupp kirjutatakse üle: pärast taaskäivitust võib mäng jätkuda veidi varasemast hetkest. */
  putReplay(game: string, n: number, data: Uint8Array) {
    this.sql.prepare('INSERT INTO replay (game, n, data) VALUES (?, ?, ?) ON CONFLICT(game, n) DO UPDATE SET data = excluded.data').run(game, n, data);
  }
  /** Eemaldab jupid, mis on viimasest numbrist suuremad. */
  trimReplay(game: string, last: number) { this.sql.prepare('DELETE FROM replay WHERE game = ? AND n > ?').run(game, last); }
  replay(game: string): Uint8Array[] {
    return (this.sql.prepare('SELECT data FROM replay WHERE game = ? ORDER BY n').all(game) as unknown as { data: Uint8Array }[]).map((r) => r.data);
  }

  // ------------------------------------------------------------ mängude hoidla: seisvad ja aegunud mängud
  putGame(code: string, name: string, expires: number, data: string) {
    this.sql.prepare(`INSERT INTO games (code, name, expires, data) VALUES (?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET name = excluded.name, expires = excluded.expires, data = excluded.data`).run(code, name, expires, data);
  }
  game(code: string): { expires: number; data: string } | null { return (this.sql.prepare('SELECT expires, data FROM games WHERE code = ?').get(code) as any) ?? null; }
  /** Seisva mängu kood vaatleja koodi järgi. */
  watchedGame(watch: string): string | null { return (this.sql.prepare(`SELECT code FROM games WHERE json_extract(data, '$.watch') = ?`).get(watch) as { code: string } | undefined)?.code ?? null; }
  takeGame(code: string) { this.sql.prepare('DELETE FROM games WHERE code = ?').run(code); }
  /** Mängud, mis aegusid enne antud hetke. */
  expiredGames(before: number): { code: string; name: string; expires: number }[] {
    return this.sql.prepare('SELECT code, name, expires FROM games WHERE expires <= ? ORDER BY expires').all(before) as any;
  }
  extendGame(code: string, expires: number) { return this.sql.prepare('UPDATE games SET expires = ? WHERE code = ?').run(expires, code).changes > 0; }
  /** Kustutab aegunud mängu koos tulemuse, järelarutelu salvestise ja käskude arhiiviga. */
  deleteGame(code: string) {
    const ok = this.sql.prepare('DELETE FROM games WHERE code = ? AND expires <= ?').run(code, Date.now()).changes > 0;
    if (ok) for (const table of ['results', 'replay']) this.sql.prepare(`DELETE FROM ${table} WHERE game = ?`).run(code);
    if (ok) this.orders.remove(`g:${code}`);
    return ok;
  }

  // ------------------------------------------------------------ kasutaja vaate seaded (menüüd, kihid, märkide suurus)
  prefs(user: number): string | null { return (this.sql.prepare('SELECT data FROM prefs WHERE user = ?').get(user) as { data: string } | undefined)?.data ?? null; }
  setPrefs(user: number, data: string) {
    if (this.prefs(user) !== data) this.sql.prepare('INSERT INTO prefs (user, data) VALUES (?, ?) ON CONFLICT(user) DO UPDATE SET data = excluded.data').run(user, data);
  }

  // ------------------------------------------------------------ häired
  addAlert(text: string, by: number | null): Alert {
    const t = Date.now();
    const r = this.sql.prepare('INSERT INTO alerts (t, text, by_user) VALUES (?, ?, ?)').run(t, text, by);
    // alles hoitakse ainult viimased 100
    this.sql.prepare('DELETE FROM alerts WHERE id <= ?').run(Number(r.lastInsertRowid) - 100);
    return { id: Number(r.lastInsertRowid), t, text, by };
  }
  alerts(limit = 20): Alert[] {
    return (this.sql.prepare('SELECT id, t, text, by_user AS by FROM alerts ORDER BY id DESC LIMIT ?').all(limit) as unknown as Alert[]).reverse();
  }

  // ------------------------------------------------------------ seaded
  setting(key: string): string | null {
    return (this.sql.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
  }
  setSetting(key: string, value: string) {
    this.sql.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }
}

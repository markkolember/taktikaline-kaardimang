import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHILD_KINDS, defaultOrg, type OrgKind, type OrgNode, type Side } from '@tkm/engine';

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
}

interface UserRow { id: number; username: string; email: string | null; pass: string; admin: number; tv: number; created: number }
const toUser = (r: UserRow | undefined): User | null => (r ? { ...r, admin: !!r.admin } : null);

/**
 * Andmebaas (SQLite, üks fail DATA_DIR/kaardimang.db): kontod, struktuuripuu ja seaded.
 * Kettale kirjutatakse ainult siis, kui midagi muutub (konto loomine, parooli vahetus, struktuuri muutmine),
 * mitte iga päringu või sisselogimise peale, sest serveri ketas on kulumas.
 */
export class Db {
  readonly sql: DatabaseSync;

  constructor(dataDir: string | ':memory:') {
    if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
    this.sql = new DatabaseSync(dataDir === ':memory:' ? ':memory:' : join(dataDir, 'kaardimang.db'));
    // Tavaline päevik (mitte WAL): vähem faile ja kirjutamist; FULL tagab, et katkestus ei riku andmeid.
    this.sql.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    this.migrate();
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
  }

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

  createUser(username: string, pass: string, email: string | null, admin = false): User {
    const r = this.sql.prepare('INSERT INTO users (username, email, pass, admin, created) VALUES (?, ?, ?, ?, ?)')
      .run(username, email, pass, admin ? 1 : 0, Date.now());
    return this.userById(Number(r.lastInsertRowid))!;
  }

  /** Uus parool; vanad sisselogimised ja seadistuslink kaotavad kehtivuse. */
  setPassword(id: number, pass: string) {
    this.sql.prepare('UPDATE users SET pass = ?, tv = tv + 1, setup_hash = NULL, setup_until = NULL WHERE id = ?').run(pass, id);
  }
  setAdmin(id: number, admin: boolean) { this.sql.prepare('UPDATE users SET admin = ? WHERE id = ?').run(admin ? 1 : 0, id); }
  setEmail(id: number, email: string | null) { this.sql.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, id); }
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
    return (this.sql.prepare('SELECT * FROM org ORDER BY side, sort, name').all() as any[])
      .map((r) => ({ id: r.id, side: r.side as Side, parent: r.parent, kind: r.kind as OrgKind, name: r.name, lead: !!r.lead, sort: r.sort }));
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

  // ------------------------------------------------------------ seaded
  setting(key: string): string | null {
    return (this.sql.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
  }
  setSetting(key: string, value: string) {
    this.sql.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }
}

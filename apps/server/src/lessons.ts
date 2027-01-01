import type { DatabaseSync } from 'node:sqlite';
import { inflateRawSync } from 'node:zlib';
import { courseValues, learnedCommand, lessonFrom, parseLesson, parseScenario, type Command, type Frame, type Lesson, type Scenario, type Side } from '@tkm/engine';
import { sha256 } from './auth.js';
import type { Db } from './db.js';

/**
 * KIHT: SERVER. Mängudest õpitu (kuju ja arvutus: mängumootori learn.ts) andmebaasi tabelis `lessons`.
 * Kõik jääb sellesse andmebaasi: õpitut ei saadeta võrku, ka mitte kohalikule keelemudelile. Andmekausta varukoopia sisaldab seda
 * ja admin saab selle faili salvestada ning teises paigalduses sisse lugeda. Mängu kustutamisel jääb õpitu alles.
 */

export const LEARN_FORMAT = 'tkm-learned';
/** Otsuse tegemisel loetakse nii mitut viimast mängu; failist võetakse vastu kuni nii mitu. */
const USED = 300, FILE_MAX = 5000;
interface Row { id: string; at: number; lesson: unknown }

export class Lessons {
  private timer: NodeJS.Timeout;
  private closed = false;
  private queue: string[] = [];
  private busy = false;

  constructor(private db: Db, private sql: DatabaseSync = db.sql) {
    // `data` on NULL, kui mäng on läbi vaadatud, aga sellest ei olnud õppida või admin on õpitu kustutanud
    sql.exec('CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT)');
    // enne selle võimaluse lisamist mängitud ja hoidlas aegunud mängud
    this.sweep();
    this.timer = setInterval(() => this.sweep(), 3600_000);
    this.timer.unref();
  }
  close() { this.closed = true; clearInterval(this.timer); }

  // --- Kogumine: üks mäng korraga, et käimasolevad mängud ei jääks salvestiste lugemise taha ootama ---

  learnSoon(code: string) {
    if (!this.queue.includes(code)) this.queue.push(code);
    if (!this.busy) { this.busy = true; setImmediate(() => this.next()); }
  }
  private next() {
    const code = this.queue.shift();
    if (this.closed || code === undefined) { this.busy = false; return; }
    try { this.learn(code); } catch (e) { console.error('Mängust õppimine ebaõnnestus:', (e as Error).message); }
    setImmediate(() => this.next());
  }
  private sweep() {
    for (const { game, data } of this.sql.prepare('SELECT game, data FROM results ORDER BY id').all() as { game: string; data: string }[]) {
      const d = JSON.parse(data);
      if ((!d.running || this.db.closedGame(game)) && !this.sql.prepare('SELECT 1 FROM lessons WHERE id = ?').get(idOf(game, d))) this.learnSoon(game);
    }
  }
  /** Õpib ühest mängust. Kui aegunud mängu hiljem edasi mängiti, asendab uus õppetund eelmise. */
  private learn(code: string) {
    const r = this.db.resultOf(code);
    if (!r) return;
    let lesson: Lesson | null = null;
    try {
      const [head, ...parts] = this.db.replay(code).map((x) => JSON.parse(inflateRawSync(x).toString()));
      const frames: Frame[] = parts.flat();
      // admini pool lukku ei lähe ja mängu juht võib poolt käskudega juhtida: siis näitavad seda osalejate nimekiri ja käsud
      const players = [...new Set([...Object.values(r.data.sides ?? {}), ...(r.data.players ?? []).map((p: any) => p.side), ...frames.flatMap((f) => (f.o ?? []).map((o) => o.side))])].filter((s): s is Side => s === 'b' || s === 'r');
      if (head) lesson = lessonFrom({ scenario: parseScenario(head.scenario), ai: head.ai ?? [], command: head.command, frames, over: null }, players);
    } catch (e) { console.error('Mängu salvestist ei saanud õppimiseks lugeda:', (e as Error).message); }
    this.sql.prepare('INSERT INTO lessons (id, at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, data = excluded.data').run(idOf(code, r.data), r.ended, lesson && JSON.stringify(lesson));
  }

  // --- Kasutamine ---

  get on() { return this.db.setting('learnedOff') !== '1'; }
  setOn(on: boolean) { this.db.setSetting('learnedOff', on ? '0' : '1'); }
  private recent(): Lesson[] {
    return (this.sql.prepare('SELECT data FROM lessons WHERE data IS NOT NULL ORDER BY at DESC, id LIMIT ?').all(USED) as { data: string }[]).flatMap((r) => parseLesson(JSON.parse(r.data)) ?? []);
  }
  command(sc: Scenario, side: Side, rule: Command): Command { return this.on ? learnedCommand(sc, side, rule, this.recent()) : rule; }

  // --- Admini ülevaade ja fail ---

  overview() {
    const list = this.recent();
    return { on: this.on, games: (this.sql.prepare('SELECT COUNT(*) AS n FROM lessons WHERE data IS NOT NULL').get() as { n: number }).n, take: courseValues(list, 'take'), hold: courseValues(list, 'hold') };
  }
  file() {
    const lessons = (this.sql.prepare('SELECT id, at, data FROM lessons WHERE data IS NOT NULL ORDER BY at').all() as { id: string; at: number; data: string }[]).map((r): Row => ({ id: r.id, at: r.at, lesson: JSON.parse(r.data) }));
    return { format: LEARN_FORMAT, version: 1, lessons: lessons.slice(-FILE_MAX) };
  }
  /** Lisab faili õppetunnid olemasolevatele; sama mäng kaks korda ei loe. Tagastab lisatud mängude arvu või null, kui fail on vale. */
  read(raw: any): number | null {
    if (raw?.format !== LEARN_FORMAT || raw.version !== 1 || !Array.isArray(raw.lessons) || raw.lessons.length > FILE_MAX) return null;
    const rows = (raw.lessons as Row[]).map((r) => ({ id: r?.id, at: r?.at, lesson: parseLesson(r?.lesson) }));
    if (rows.some((r) => !r.lesson || typeof r.id !== 'string' || !/^[0-9a-f]{32}$/.test(r.id) || !Number.isSafeInteger(r.at) || r.at < 0)) return null;
    const put = this.sql.prepare('INSERT INTO lessons (id, at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, data = excluded.data WHERE lessons.data IS NULL');
    let n = 0;
    this.sql.exec('BEGIN');
    try {
      // tulevikku märgitud mäng jääks igavesti kõige uuemaks
      for (const r of rows) n += Number(put.run(r.id, Math.min(r.at, Date.now()), JSON.stringify(r.lesson)).changes);
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
    return n;
  }
  /** Kustutab õpitu. Mängud jäävad läbivaadatuks, et järgmine käivitus neid uuesti ei õpiks. */
  forget() { this.sql.prepare('UPDATE lessons SET data = NULL').run(); }
}

/** Mängu tunnus räsina: liitumiskoodi õpitu faili ei panda. */
const idOf = (code: string, data: any) => sha256(`${code}|${data.started ?? ''}`).slice(0, 32);

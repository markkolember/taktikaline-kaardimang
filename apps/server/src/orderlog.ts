import type { DatabaseSync } from 'node:sqlite';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { BRIEF_TIERS, ORDER_PARTS, isOrderMark, marksOf, sameOrder, splitOrder, type BriefTier, type OrderPart, type Side } from '@tkm/engine';

/**
 * Käskude arhiiv: iga muudetud käsu osa on eraldi versioon koos kellaajaga. Viimane versioon on kehtiv, varasemad jäävad alles.
 * Arhiiv kuulub ühe asja juurde (`scope`) ja kustub koos sellega:
 *   d:<konto> salvestamata mustand, s:<seis> mustandi varasem seis, p:<plaan> oma plaan, o:<mäng> valmis mäng, g:<kood> mängutuba.
 */
export type Parts = Partial<Record<BriefTier, Record<OrderPart, string>>>;
export interface OrderVersion { id: number; tier: BriefTier; part: OrderPart; at: number; /** Muutja; null = seis enne esimest muudatust. */ by: string | null; /** Praegu kehtiv. */ now: boolean; empty: boolean }

/** Sama inimese järjestikused muudatused samas osas on üks versioon, kui vahe on lühem. */
export const MERGE_MS = 60_000;
/** Kõige rohkem versioone ühe asja juures; iga osa kehtiv versioon jääb alati alles. */
const KEEP = 1000;

const pack = (s: string) => (s ? deflateRawSync(s) : new Uint8Array(0));
const unpack = (b: Uint8Array) => (b.length ? inflateRawSync(b).toString() : '');
const LATEST = 'SELECT MAX(id) FROM order_versions WHERE scope = ? GROUP BY tier, part';

/** Enda plaani käsud: mõlemad pooled ja mõlemad tasemed. */
export const planParts = (data: any): Parts => Object.fromEntries(BRIEF_TIERS.map((k) => [k, splitOrder(data?.briefs?.[k], marksOf(data?.features, k), !k.startsWith('a'))]));
/** Valmis mängu või TOM-i üks käsk; `features` on selle poole jaoks juba välja valitud. */
export const tierParts = (tier: BriefTier, brief: unknown, features: unknown): Parts => ({ [tier]: splitOrder(brief, (Array.isArray(features) ? features : []).filter(isOrderMark), !tier.startsWith('a')) });
export const higherTier = (s: Side): BriefTier => (s === 'b' ? 'ab' : 'ar');

export class OrderLog {
  constructor(private sql: DatabaseSync) {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS order_versions (id INTEGER PRIMARY KEY, scope TEXT NOT NULL, tier TEXT NOT NULL, part TEXT NOT NULL, at INTEGER NOT NULL, by_name TEXT, seen INTEGER NOT NULL DEFAULT 1, data BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS order_versions_scope ON order_versions(scope, tier, part, id);`);
  }

  has(scope: string, tier?: BriefTier) { return !!this.sql.prepare('SELECT 1 FROM order_versions WHERE scope = ? AND (? IS NULL OR tier = ?) LIMIT 1').get(scope, tier ?? null, tier ?? null); }

  /**
   * Lisab versiooni igale osale, mis viimasest erineb. `by` null = seis enne esimest muudatust. `seen` = kas pooled on seda näinud
   * (kätte andmata mängu käsku ei tohi nad ka hiljem arhiivist lugeda).
   */
  record(scope: string, parts: Parts, by: string | null, o: { at?: number; seen?: boolean } = {}) {
    const at = o.at ?? Date.now(), seen = o.seen === false ? 0 : 1;
    const last = this.sql.prepare('SELECT id, at, by_name AS by, seen, data FROM order_versions WHERE scope = ? AND tier = ? AND part = ? ORDER BY id DESC LIMIT 2');
    let added = false;
    for (const [tier, list] of Object.entries(parts)) for (const part of ORDER_PARTS) {
      const json = list[part], [cur, prev] = last.all(scope, tier, part) as unknown as { id: number; at: number; by: string | null; seen: number; data: Uint8Array }[];
      if (sameOrder(cur ? unpack(cur.data) : '', json)) continue;
      if (cur && by !== null && cur.by === by && cur.seen === seen && at - cur.at < MERGE_MS) {
        // muudatus võeti kohe tagasi: uut versiooni ei ole
        if (sameOrder(prev ? unpack(prev.data) : '', json)) this.sql.prepare('DELETE FROM order_versions WHERE id = ?').run(cur.id);
        else this.sql.prepare('UPDATE order_versions SET data = ?, at = ? WHERE id = ?').run(pack(json), at, cur.id);
        continue;
      }
      this.sql.prepare('INSERT INTO order_versions (scope, tier, part, at, by_name, seen, data) VALUES (?, ?, ?, ?, ?, ?, ?)').run(scope, tier, part, at, by, seen, pack(json));
      added = true;
    }
    if (added) this.sql.prepare(`DELETE FROM order_versions WHERE scope = ? AND id NOT IN (SELECT id FROM order_versions WHERE scope = ? ORDER BY id DESC LIMIT ?) AND id NOT IN (${LATEST})`).run(scope, scope, KEEP, scope);
  }

  /** Mäng anti pooltele kätte: praegune käsk on neile nüüd näha, varasemad katsetused mitte. */
  reveal(scope: string) { this.sql.prepare(`UPDATE order_versions SET seen = 1 WHERE seen = 0 AND id IN (${LATEST})`).run(scope); }

  /** Koopia arhiivist. `visible` jätab välja selle, mida pooled ei ole näinud. */
  copy(from: string, to: string, o: { tiers?: BriefTier[]; visible?: boolean } = {}) {
    const tiers = o.tiers ?? BRIEF_TIERS;
    this.sql.prepare(`INSERT INTO order_versions (scope, tier, part, at, by_name, seen, data) SELECT ?, tier, part, at, by_name, ${o.visible ? '1' : 'seen'}, data FROM order_versions
      WHERE scope = ? AND tier IN (${tiers.map(() => '?').join()}) ${o.visible ? `AND (seen = 1 OR id IN (${LATEST}))` : ''} ORDER BY id`).run(to, from, ...tiers, ...(o.visible ? [from] : []));
  }
  move(from: string, to: string) { this.sql.prepare('UPDATE order_versions SET scope = ? WHERE scope = ?').run(to, from); }
  remove(scope: string) { this.sql.prepare('DELETE FROM order_versions WHERE scope = ?').run(scope); }
  rename(old: string, name: string) { this.sql.prepare('UPDATE order_versions SET by_name = ? WHERE by_name = ?').run(name, old); }

  /** Nimekiri, uuemad ees. `seenOnly` = mängijale, kes näeb ainult kätte antud käsku. */
  list(scope: string, tiers: BriefTier[], seenOnly = false): OrderVersion[] {
    const rows = this.sql.prepare(`SELECT id, tier, part, at, by_name AS by, LENGTH(data) AS size FROM order_versions WHERE scope = ? AND tier IN (${tiers.map(() => '?').join()}) ${seenOnly ? 'AND seen = 1' : ''} ORDER BY id DESC`).all(scope, ...tiers) as any[];
    const met = new Set<string>();
    return rows.map(({ size, ...r }) => { const k = r.tier + r.part, now = !met.has(k); met.add(k); return { ...r, now, empty: !size }; });
  }
  get(scope: string, tiers: BriefTier[], id: number, seenOnly = false): string | null {
    const r = this.sql.prepare(`SELECT data FROM order_versions WHERE id = ? AND scope = ? AND tier IN (${tiers.map(() => '?').join()}) ${seenOnly ? 'AND seen = 1' : ''}`).get(id, scope, ...tiers) as { data: Uint8Array } | undefined;
    return r ? unpack(r.data) : null;
  }
  /** Vastus päringule: nimekiri või (`id` antud) ühe versiooni sisu. */
  answer(scope: string, tiers: BriefTier[], id: unknown, seenOnly = false): { list: OrderVersion[] } | { data: string | null } {
    return id == null ? { list: this.list(scope, tiers, seenOnly) } : { data: this.get(scope, tiers, Number(id), seenOnly) };
  }
}

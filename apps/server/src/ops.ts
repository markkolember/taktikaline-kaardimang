import {
  BRIEF_TIERS, commandNode, foreignMark, isSideMark, mergeSide, seesMark, parseBrief, parseRole, parseScenario, parseSidePart, parseTom, plannedStarts, serializeScenario, tiersOf, jointOrder, openOrders, orderFor, postOf, putOrder, type OrgNode, type Scenario, type Side, type TomSettings,
} from '@tkm/engine';
import type { Db } from './db.js';
import { higherTier, tierParts } from './orderlog.js';

/**
 * Operatsioonid: ühine plaan kahes kihis. Admini algplaan on tabelis ops ja kummagi poole enda plaan tabelis op_sides.
 * Pool saab serverist ainult oma osa, nii et vastase plaani ei saa ka brauseri tööriistadega näha.
 */

const fail = (code: string): never => { throw new Error(code); };

/** Plaani märgid ilma teise poole vastutusaladeta ja ülema käsu juurde pandud üksusteta. Kui poolt ei ole teada (`null`), jäävad välja mõlema poole omad. */
export const dropForeign = (features: any[], side: Side | null) =>
  features.filter((f) => f?.kind === 'symbol' ? !f.up || (!!side && (f.est ?? (f.aff === 'H' ? 'r' : 'b')) === side) : f?.kind !== 'graphic' || !(side ? foreignMark(f, side) : isSideMark(f.gtype) || f.up));

/**
 * Avaliku plaani andmed avajale: mängija saab ainult oma poole vastutusalad, mängu juht (admini konto) mõlema omad.
 * `lacks` ütleb, kas varasemast koopiast on selle poole alad puudu (koopia tehti siis, kui avaja oli teine pool).
 */
export function publicFor(data: any, rawRole: unknown, admin: boolean) {
  const role = parseRole(rawRole), all = admin && role?.kind === 'admin', side = role?.kind === 'side' ? role.side : null;
  const features: any[] = all ? data.features : dropForeign(data.features, side);
  const own = features.filter((f) => f?.kind === 'graphic' && (isSideMark(f.gtype) || f.up) && (all || (side && seesMark(f, side))));
  return { data: { ...data, features }, lacks: (old: any) => { const had = new Set((old.features ?? []).map((f: any) => f.id)); return own.length > 0 && !own.some((f) => had.has(f.id)); } };
}

// --- Admini plaanist poolele nähtav osa: vastase märgid ja käsk jäävad välja, kui kiht pole mõlemale jagatud ---

export function planForSide(data: any, side: Side) {
  const foeAff = side === 'b' ? 'H' : 'F', foe = side === 'b' ? 'r' : 'b';
  // jagatud kiht: `true` on mõlemale poolele, 'b' või 'r' ainult sellele poolele (näiteks mida see pool vastasest teab)
  const open = (l: any) => l.shared === true || l.shared === side, closed = (l: any) => l.shared === foe;
  const shared = new Set((data.layers ?? []).filter(open).map((l: any) => l.id));
  const hidden = new Set((data.layers ?? []).filter(closed).map((l: any) => l.id));
  // vastutusalad ja ülevalt antud märgid on ainult oma poolele, ka siis, kui need on jagatud kihil
  const features = dropForeign(data.features ?? [], side).filter((f: any) => !hidden.has(f.layer) && (shared.has(f.layer) || (f.kind === 'symbol' ? (f.est ? f.est === side : f.aff !== foeAff) : (f.est ?? f.color) !== foe)));
  const used = new Set(features.map((f: any) => f.layer));
  return {
    ...data, features,
    // tühjaks jäänud kihi nimi võiks vastase plaani reeta
    layers: (data.layers ?? []).filter((l: any) => used.has(l.id) || open(l)),
    // taktikalehte näeb ainult admin
    tactics: undefined,
    // mille järgi arvuti vastast juhib, teab ainult mängu ettevalmistaja
    aiMode: undefined,
    // vastase valitud struktuuriüksus ei ole poole teada
    structure: data.structure?.[side] ? { [side]: data.structure[side] } : undefined,
    // arvuti taktika on poole enda teada
    doctrine: data.doctrine?.[side] ? { [side]: data.doctrine[side] } : undefined,
    enemy: data.enemy?.[side] ? { [side]: data.enemy[side] } : undefined,
    briefs: Object.fromEntries(Object.entries(data.briefs ?? {}).filter(([k]) => tiersOf(side).includes(k as 'b'))),
  };
}

/** Mäng operatsioonist. `tom` on olemas, kui operatsioon on TOM-i olukord: siis kirjutavad pooled plaani alles mängutoas. */
export interface OpGame { scenario: Scenario; /** Pooled, mille plaani on salvestanud mängija. */ planned?: Side[]; tom?: { set: TomSettings; plan: any } }

export class Ops {
  constructor(private db: Db, private org: () => OrgNode[]) {}

  /** Poole plaani tohib näha ja muuta see, kelle valitud roll kedagi sellel poolel juhib. */
  private sideOf(raw: unknown, write: boolean): Side {
    const role = parseRole(raw);
    if (role?.kind !== 'side' || !this.org().some((n) => n.id === role.node && n.side === role.side)) return fail('chooseRole');
    if (write && !commandNode(this.org(), role)) return fail('noCommand');
    return role.side;
  }

  // --- Poole lukustus: kes on ühe poole plaani avanud või selle eest mänginud, ei saa enam teise poole andmeid ---

  /** Kontrollib poolt ja jätab selle meelde (`keep`). Admini kontole piirangut ei ole. */
  claim(id: number, user: { id: number; admin: boolean }, side: Side, keep = true) {
    if (user.admin) return;
    const mine = this.db.opPlayer(id, user.id);
    if (mine && mine !== side) fail('sideLocked');
    if (!mine && keep && this.db.op(id)) this.db.setOpPlayer(id, user.id, side);
  }

  /**
   * Mäng sai läbi: järelarutelu näitab mõlemat poolt, seega võib järgmisel korral valida ka teise poole.
   * Kui teisel poolel inimest ei olnud, aga keegi on sellele plaani teinud, jääb lukk alles: muidu saaks plaani kätte tühja mängu kohe lõpetades.
   */
  release(id: number, sides: Record<number, Side>) {
    const played = new Set(Object.values(sides));
    for (const [user, side] of Object.entries(sides)) {
      const foe = side === 'b' ? 'r' : 'b';
      if (played.has(foe) || !this.db.opSide(id, foe)) this.db.freeOpPlayer(id, Number(user));
    }
  }

  /** Admin vabastab kõigi mängijate poole valiku. */
  free(id: number) { if (!this.db.op(id)) fail('noOp'); this.db.freeOpPlayer(id); }

  /** Osaleja näeb ainult kätte antud mänge. Admin näeb ka, kas mänguga kaasas olev struktuur on praegu kasutusel. */
  list(admin: boolean) {
    const now = JSON.stringify(this.org());
    return this.db.ops().filter((o) => admin || o.shared).map(({ org, shared, ...o }) => (admin ? { ...o, shared, org: !org ? 'none' : org === now ? 'same' : 'other' } : o));
  }

  /** Mängu kirje; osalejale on kätte andmata mäng nagu olematu. */
  private find(id: number, admin: boolean) {
    const op = this.db.op(id);
    return op && (admin || op.shared) ? op : fail('noOp');
  }

  /** Admin: nimi, selgitus, kätteandmine ja praeguse struktuuri sidumine mänguga. */
  meta(id: number, b: any) {
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
    const x = { ...(name ? { name } : {}), ...(typeof b.about === 'string' ? { about: b.about.trim().slice(0, 1000) } : {}),
      ...(typeof b.shared === 'boolean' ? { shared: b.shared } : {}), ...(b.org === true ? { org: JSON.stringify(this.org()) } : {}) };
    if (!this.db.setOp(id, x)) fail('noOp');
    if (b.shared === true) this.db.orders.reveal(`o:${id}`);
  }

  /** Mänguga kaasas olev struktuur, mille admin tahab kasutusele võtta. */
  orgOf(id: number): OrgNode[] {
    const op = this.db.op(id) ?? fail('noOp');
    return op.org ? JSON.parse(op.org) : fail('noOpOrg');
  }

  get(id: number, user: { id: number; admin: boolean }, rawRole: unknown) {
    const { admin } = user;
    const op = this.find(id, admin);
    const meta = { id: op.id, name: op.name, updated: op.updated };
    const part = (s: Side) => { const p = this.db.opSide(id, s); return p ? { data: openOrders(JSON.parse(p.data)), rev: p.updated, by: p.by } : null; };
    if (admin && (rawRole as any)?.kind === 'admin') return { op: meta, data: JSON.parse(op.data), sides: { b: part('b'), r: part('r') } };
    // TOM-i olukord avaneb mängijale alles siis, kui kell käivitub
    if (JSON.parse(op.data).tom?.on === true) fail('tomOp');
    const side = this.sideOf(rawRole, false);
    this.claim(id, user, side);
    return { op: meta, data: planForSide(JSON.parse(op.data), side), sides: { [side]: part(side) } };
  }

  /** Otsese ülema praegune käsk alluvale, kellel mäng on lahti. Samad piirangud mis mängu avamisel. */
  given(id: number, user: { id: number; admin: boolean }, rawRole: unknown) {
    const op = this.find(id, user.admin);
    if (JSON.parse(op.data).tom?.on === true) fail('tomOp');
    const side = this.sideOf(rawRole, false), p = this.db.opSide(id, side);
    this.claim(id, user, side);
    return { order: p ? orderFor(JSON.parse(p.data).orders, this.org(), parseRole(rawRole)) : null };
  }

  /** Käskude arhiiv: pool näeb kõrgema ülema käsku ja enda oma, mängu juht mõlema poole omi. Samad piirangud mis plaani avamisel. */
  orders(id: number, user: { id: number; admin: boolean }, rawRole: unknown, version: unknown) {
    const op = this.find(id, user.admin), scope = `o:${id}`;
    if (user.admin && (rawRole as any)?.kind === 'admin') return this.db.orders.answer(scope, BRIEF_TIERS, version);
    if (JSON.parse(op.data).tom?.on === true) fail('tomOp');
    const side = this.sideOf(rawRole, false);
    this.claim(id, user, side);
    return this.db.orders.answer(scope, tiersOf(side), version, true);
  }
  /** Admini käsud pooltele. Enne esimest muudatust läheb arhiivi ka see, mis seni kehtis. */
  private logBase(id: number, data: any, by: string | null, o: { at?: number; seen: boolean }) {
    for (const s of ['b', 'r'] as Side[]) {
      const p = planForSide(data, s), tier = higherTier(s);
      this.db.orders.record(`o:${id}`, tierParts(tier, p.briefs[tier], p.features), by, o);
    }
  }

  /** Vastase alguspunktid selle plaani järgi, mis on praegu serveris. Teise poole plaanist ei saa mängija siit midagi muud. */
  foeStart(id: number, user: { id: number; admin: boolean }, rawRole: unknown): [number, number][] {
    const op = this.find(id, user.admin);
    if (JSON.parse(op.data).tom?.on === true) fail('tomOp');
    const side = this.sideOf(rawRole, false), foe = side === 'b' ? 'r' : 'b';
    this.claim(id, user, side);
    const sc = parseScenario(JSON.parse(op.scenario)), p = this.db.opSide(id, foe);
    return plannedStarts(p ? mergeSide(sc, foe, parseSidePart(JSON.parse(p.part))) : sc, foe);
  }

  /**
   * Admini algplaani avaldamine. Poolte plaanid jäävad alles. `rev` on salvestus, mille pealt admin muutis: vahepeal mujal
   * salvestatud algseisu üle ei kirjutata. Uus mäng (id puudub) saab mängust `from` kaasa poolte plaanid.
   */
  publish(id: number | null, name: string, data: any, scenario: unknown, about = '', o: { rev?: number | null; from?: number | null; by?: string } = {}) {
    if (!data || data.version !== 1 || !Array.isArray(data.features)) fail('badPlan');
    let sc: Scenario;
    try { sc = parseScenario(scenario); } catch { return fail('badPlan'); }
    if (id != null && o.rev != null && (this.db.op(id)?.updated ?? o.rev) !== o.rev) fail('baseChanged');
    const was = id == null ? null : this.db.op(id);
    if (was && !this.db.orders.has(`o:${id}`, 'ab') && !this.db.orders.has(`o:${id}`, 'ar')) this.logBase(was.id, JSON.parse(was.data), null, { at: was.updated, seen: !!was.shared });
    const op = this.db.saveOp(id, name, JSON.stringify(data), JSON.stringify(serializeScenario(sc)), about) ?? fail('noOp');
    if (id == null && o.from != null) { this.db.copyOpSides(o.from, op.id); this.db.orders.copy(`o:${o.from}`, `o:${op.id}`); }
    this.logBase(op.id, data, o.by ?? '', { seen: !!was?.shared });
    return op;
  }

  /**
   * Poole plaan. `rev` on versioon, mille pealt mängija muutis: teise mängija vahepealset tööd ei kirjutata üle.
   * Iga ülema käsk on eraldi, seega saavad ülem ja alluv oma käsku kirjutada korraga. Kaart (üksused ja joonised) on poolel ühine:
   * vahepeal muudetud kaardi peale saab salvestada ainult see, kes ise kaarti ei muutnud (`map` false), ja tema saab uue kaardi kaasa (`fresh`).
   */
  saveSide(id: number, rawRole: unknown, data: any, part: unknown, rev: number | null, user: { id: number; username: string; admin: boolean }, map = true) {
    const side = this.sideOf(rawRole, true), post = postOf(this.org(), parseRole(rawRole))!;
    if (JSON.parse(this.find(id, user.admin).data).tom?.on === true) fail('tomOp');
    // salvestamine ise poolt ei lukusta: poole vahetusel salvestab leht enne senise poole töö ja see lukustaks vana poole uuesti
    this.claim(id, user, side, false);
    if (!data || !Array.isArray(data.features) || !Array.isArray(data.layers)) fail('badPlan');
    const row = this.db.opSide(id, side), cur = row ? { data: JSON.parse(row.data), part: JSON.parse(row.part) } : null;
    const fresh = (row?.updated ?? null) !== (rev ?? null), base = rev ?? 0;
    // vana salvestuse kohta ei ole teada, kas muutus kaart või käsk
    const mapRev = cur ? cur.data.mapRev ?? row!.updated : 0;
    if (fresh && (!cur || !cur.data.orders || (cur.data.orders[post]?.at ?? 0) > base || (map && mapRev > base))) fail('opChanged');
    let clean;
    try { clean = parseSidePart(part); } catch { return fail('badPlan'); }
    const at = Math.max(Date.now(), (row?.updated ?? 0) + 1), orders = putOrder(cur, post, { brief: data.brief, local: clean.brief }, at);
    const keep = fresh && !map, chart = ({ layers, features, moves }: any) => ({ layers, features, moves: moves ?? {} }), next = chart(keep ? cur!.data : data);
    if (keep) clean = parseSidePart(cur!.part);
    clean = { ...clean, brief: jointOrder(orders, this.org(), 'local') };
    const now = { ...next, orders, brief: jointOrder(orders, this.org()), mapRev: cur && JSON.stringify(chart(cur.data)) === JSON.stringify(next) ? mapRev : at };
    const scope = `o:${id}`;
    if (cur && !this.db.orders.has(scope, side)) this.db.orders.record(scope, tierParts(side, cur.data.brief, cur.data.features), null, { at: row!.updated });
    this.db.orders.record(scope, tierParts(side, now.brief, now.features), user.username);
    return { ...this.db.saveOpSide(id, side, JSON.stringify(now), JSON.stringify(clean), user.username, at), ...(fresh ? { fresh } : {}) };
  }

  /**
   * Eelvaade nimekirja kõrval. Poolt see ei lukusta, seega näeb mängija oma poole üksusi alles siis, kui ta on selle poolega mängu juba
   * avanud: muidu saaks enne poole valimist mõlemat vaadata. TOM-i olukorrast näeb mängija ainult ala.
   */
  preview(id: number, user: { id: number; admin: boolean }, rawRole: unknown): { scenario: Scenario; sides: Side[] } {
    const op = this.find(id, user.admin), role = parseRole(rawRole), tom = JSON.parse(op.data).tom?.on === true;
    const mine = user.admin ? (role?.kind === 'side' ? role.side : null) : this.db.opPlayer(id, user.id);
    const sides: Side[] = user.admin && role?.kind === 'admin' ? ['b', 'r'] : mine && (!tom || user.admin) ? [mine] : [];
    let scenario = parseScenario(JSON.parse(op.scenario));
    if (!tom) for (const s of sides) { const p = this.db.opSide(id, s); if (p) scenario = mergeSide(scenario, s, parseSidePart(JSON.parse(p.part))); }
    return { scenario, sides };
  }

  /** Mängu stsenaarium: admini plaan ja selle peal mõlema poole oma plaan. Käiv mäng on koopia: algseadistust see ei muuda. */
  game(id: number, admin: boolean): OpGame {
    const op = this.find(id, admin), plan = JSON.parse(op.data), set = parseTom(plan.tom);
    let sc = parseScenario(JSON.parse(op.scenario));
    const planned: Side[] = [];
    if (!set.on) for (const s of ['b', 'r'] as Side[]) {
      const p = this.db.opSide(id, s);
      if (p) { sc = mergeSide(sc, s, parseSidePart(JSON.parse(p.part))); planned.push(s); }
    }
    if (!sc.units.some((u) => u.side === 'b') || !sc.units.some((u) => u.side === 'r')) fail('needUnits');
    // iga mäng saab uue juhusliku alguse
    const scenario = { ...sc, name: op.name, seed: Math.floor(Math.random() * 2 ** 31) };
    return set.on ? { scenario, tom: { set, plan } } : { scenario, planned };
  }
}

import {
  commandNode, mergeSide, parseBrief, parseRole, parseScenario, parseSidePart, parseTom, serializeScenario, tiersOf, type OrgNode, type Scenario, type Side, type TomSettings,
} from '@tkm/engine';
import type { Db } from './db.js';

/**
 * Operatsioonid: ühine plaan kahes kihis. Admini algplaan on tabelis ops ja kummagi poole enda plaan tabelis op_sides.
 * Pool saab serverist ainult oma osa, nii et vastase plaani ei saa ka brauseri tööriistadega näha.
 */

const fail = (code: string): never => { throw new Error(code); };

// --- Admini plaanist poolele nähtav osa: vastase märgid ja käsk jäävad välja, kui kiht pole mõlemale jagatud ---

export function planForSide(data: any, side: Side) {
  const foeAff = side === 'b' ? 'H' : 'F', foe = side === 'b' ? 'r' : 'b';
  // jagatud kiht: `true` on mõlemale poolele, 'b' või 'r' ainult sellele poolele (näiteks mida see pool vastasest teab)
  const open = (l: any) => l.shared === true || l.shared === side, closed = (l: any) => l.shared === foe;
  const shared = new Set((data.layers ?? []).filter(open).map((l: any) => l.id));
  const hidden = new Set((data.layers ?? []).filter(closed).map((l: any) => l.id));
  const features = (data.features ?? []).filter((f: any) => !hidden.has(f.layer) && (shared.has(f.layer) || (f.kind === 'symbol' ? f.aff !== foeAff : f.color !== foe)));
  const used = new Set(features.map((f: any) => f.layer));
  return {
    ...data, features,
    // tühjaks jäänud kihi nimi võiks vastase plaani reeta
    layers: (data.layers ?? []).filter((l: any) => used.has(l.id) || open(l)),
    // arvuti taktika on poole enda teada
    doctrine: data.doctrine?.[side] ? { [side]: data.doctrine[side] } : undefined,
    briefs: Object.fromEntries(Object.entries(data.briefs ?? {}).filter(([k]) => tiersOf(side).includes(k as 'b'))),
  };
}

/** Mäng operatsioonist. `tom` on olemas, kui operatsioon on TOM-i olukord: siis kirjutavad pooled plaani alles mängutoas. */
export interface OpGame { scenario: Scenario; tom?: { set: TomSettings; plan: any } }

export class Ops {
  constructor(private db: Db, private org: () => OrgNode[]) {}

  /** Poole plaani tohib näha ja muuta see, kelle valitud roll kedagi sellel poolel juhib. */
  private sideOf(raw: unknown, write: boolean): Side {
    const role = parseRole(raw);
    if (role?.kind !== 'side' || !this.org().some((n) => n.id === role.node && n.side === role.side)) return fail('chooseRole');
    if (write && !commandNode(this.org(), role)) return fail('noCommand');
    return role.side;
  }

  list() { return this.db.ops(); }

  get(id: number, admin: boolean, rawRole: unknown) {
    const op = this.db.op(id) ?? fail('noOp');
    const meta = { id: op.id, name: op.name, updated: op.updated };
    const part = (s: Side) => { const p = this.db.opSide(id, s); return p ? { data: JSON.parse(p.data), rev: p.updated, by: p.by } : null; };
    if (admin && (rawRole as any)?.kind === 'admin') return { op: meta, data: JSON.parse(op.data), sides: { b: part('b'), r: part('r') } };
    // TOM-i olukord avaneb mängijale alles siis, kui kell käivitub
    if (JSON.parse(op.data).tom?.on === true) fail('tomOp');
    const side = this.sideOf(rawRole, false);
    return { op: meta, data: planForSide(JSON.parse(op.data), side), sides: { [side]: part(side) } };
  }

  /** Admini algplaani avaldamine. Poolte plaanid jäävad alles. */
  publish(id: number | null, name: string, data: any, scenario: unknown) {
    if (!data || data.version !== 1 || !Array.isArray(data.features)) fail('badPlan');
    let sc: Scenario;
    try { sc = parseScenario(scenario); } catch { return fail('badPlan'); }
    return this.db.saveOp(id, name, JSON.stringify(data), JSON.stringify(serializeScenario(sc))) ?? fail('noOp');
  }

  /** Poole plaan. `rev` on versioon, mille pealt mängija muutis: teise mängija vahepealset tööd ei kirjutata üle. */
  saveSide(id: number, rawRole: unknown, data: any, part: unknown, rev: number | null, by: string) {
    const side = this.sideOf(rawRole, true);
    if (JSON.parse((this.db.op(id) ?? fail('noOp')).data).tom?.on === true) fail('tomOp');
    if (!data || !Array.isArray(data.features) || !Array.isArray(data.layers)) fail('badPlan');
    const cur = this.db.opSide(id, side);
    if ((cur?.updated ?? null) !== (rev ?? null)) fail('opChanged');
    let clean;
    try { clean = parseSidePart(part); } catch { return fail('badPlan'); }
    return this.db.saveOpSide(id, side, JSON.stringify({ ...data, brief: parseBrief(data.brief) }), JSON.stringify(clean), by);
  }

  /** Mängu stsenaarium: admini plaan ja selle peal mõlema poole oma plaan. */
  game(id: number): OpGame {
    const op = this.db.op(id) ?? fail('noOp'), plan = JSON.parse(op.data), set = parseTom(plan.tom);
    let sc = parseScenario(JSON.parse(op.scenario));
    if (!set.on) for (const s of ['b', 'r'] as Side[]) {
      const p = this.db.opSide(id, s);
      if (p) sc = mergeSide(sc, s, parseSidePart(JSON.parse(p.part)));
    }
    if (!sc.units.some((u) => u.side === 'b') || !sc.units.some((u) => u.side === 'r')) fail('needUnits');
    // iga mäng saab uue juhusliku alguse
    const scenario = { ...sc, seed: Math.floor(Math.random() * 2 ** 31) };
    return set.on ? { scenario, tom: { set, plan } } : { scenario };
  }
}

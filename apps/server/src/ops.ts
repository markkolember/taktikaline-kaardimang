import {
  commandNode, mergeSide, parseBrief, parseRole, parseScenario, parseSidePart, serializeScenario, tiersOf, type OrgNode, type Scenario, type Side,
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
  const shared = new Set((data.layers ?? []).filter((l: any) => l.shared).map((l: any) => l.id));
  const features = (data.features ?? []).filter((f: any) => shared.has(f.layer) || (f.kind === 'symbol' ? f.aff !== foeAff : f.color !== foe));
  const used = new Set(features.map((f: any) => f.layer));
  return {
    ...data, features,
    // tühjaks jäänud kihi nimi võiks vastase plaani reeta
    layers: (data.layers ?? []).filter((l: any) => used.has(l.id) || l.shared),
    briefs: Object.fromEntries(Object.entries(data.briefs ?? {}).filter(([k]) => tiersOf(side).includes(k as 'b'))),
  };
}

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
    if (!this.db.op(id)) fail('noOp');
    if (!data || !Array.isArray(data.features) || !Array.isArray(data.layers)) fail('badPlan');
    const cur = this.db.opSide(id, side);
    if ((cur?.updated ?? null) !== (rev ?? null)) fail('opChanged');
    let clean;
    try { clean = parseSidePart(part); } catch { return fail('badPlan'); }
    return this.db.saveOpSide(id, side, JSON.stringify({ ...data, brief: parseBrief(data.brief) }), JSON.stringify(clean), by);
  }

  /** Mängu stsenaarium: admini plaan ja selle peal mõlema poole oma plaan. */
  scenario(id: number): Scenario {
    const op = this.db.op(id) ?? fail('noOp');
    let sc = parseScenario(JSON.parse(op.scenario));
    for (const s of ['b', 'r'] as Side[]) {
      const p = this.db.opSide(id, s);
      if (p) sc = mergeSide(sc, s, parseSidePart(JSON.parse(p.part)));
    }
    if (!sc.units.some((u) => u.side === 'b') || !sc.units.some((u) => u.side === 'r')) fail('needUnits');
    // iga mäng saab uue juhusliku alguse
    return { ...sc, seed: Math.floor(Math.random() * 2 ** 31) };
  }
}

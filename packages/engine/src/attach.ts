import type { GameState, Side, Unit } from './types.js';
import { chain, type OrgNode } from './org.js';
import { resolvePart } from './teams.js';
import { report } from './sim.js';

/**
 * Ajutine allutamine mängu ajal: üksus või selle osa (pooljagu, lahingpaar) läheb teise ülema alla. Koht struktuuris (`org`) ei muutu,
 * muutub ainult see, kes käsutab (`att`). Õigusi kontrollib kutsuja (server või brauserimäng).
 */
export interface Attach { unitId: string; /** Võitlejad, kui antakse ainult osa jaost. */ slots?: number[]; /** Struktuurisõlm; null = tagasi oma ülema alla. */ to: string | null }

export function attachUnit(g: GameState, org: OrgNode[], side: Side, a: Attach): Unit | null {
  const node = a.to === null ? null : org.find((n) => n.id === a.to && n.side === side && n.kind !== 'pos');
  if (node === undefined || g.over) return null;
  // osa jaost eraldub enne omaette üksuseks nagu käsu puhul; tühi peatumiskäsk ainult leiab selle osa
  const id = a.slots ? resolvePart(g, side, { kind: 'stop', unitId: a.unitId, slots: a.slots })?.unitId : a.unitId;
  const u = g.units.find((x) => x.id === id && x.side === side);
  if (!u) return null;
  // oma ülema alla andmine tähendab ajutise allutuse lõppu
  if (!node || chain(org, u.org).includes(node.id)) {
    if (!u.att) return u;
    delete u.att;
    report(g, 'detached', { unit: u.name }, side, u);
    return u;
  }
  u.att = node.id;
  report(g, 'attached', { unit: u.name, to: node.name }, side, u);
  return u;
}

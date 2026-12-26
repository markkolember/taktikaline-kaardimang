import { chain, type OrgNode } from '@tkm/engine';
import type { LngLat } from './plan';
import type { Settings } from './settings';

/** Kihid, mida saab kaardil eraldi näidata ja peita. */
export const SHOW_KEYS = ['sqd', 'plt', 'coy', 'works', 'tasks', 'graphics', 'objectives', 'sky'] as const;
export type ShowKey = (typeof SHOW_KEYS)[number];
export type UnitTier = 'sqd' | 'plt' | 'coy';

/** Milliste üksuste kihti suurusmärk kuulub: jagu (ja väiksem), rühm või kompanii (ja suurem). */
export const tierOf = (echelon: string): UnitTier => (echelon === 'D' ? 'plt' : echelon >= 'E' && echelon <= 'M' ? 'coy' : 'sqd');

export interface Mergeable { id: string; org?: string; echelon: string; pos: LngLat }
export interface Merged<T> { node: OrgNode; tier: UnitTier; pos: LngLat; members: T[] }

/**
 * Kui jagude (või rühmade) kiht on peidus, koondatakse need struktuuripuu järgi üheks rühma või kompanii märgiks.
 * Üksus, mida pole kuhugi koondada (struktuurisõlm määramata), jääb näha, et see kaardilt märkamatult ei kaoks.
 */
export function mergeUnits<T extends Mergeable>(units: T[], show: Settings['show'], org: OrgNode[]): { single: T[]; merged: Merged<T>[] } {
  const single: T[] = [];
  if (!show.sqd && !show.plt && !show.coy) return { single, merged: [] };
  const groups = new Map<string, Merged<T>>();
  const byId = new Map(org.map((n) => [n.id, n]));
  for (const u of units) {
    const tier = tierOf(u.echelon);
    if (show[tier]) { single.push(u); continue; }
    const up = chain(org, u.org).map((id) => byId.get(id)!);
    const target = (tier === 'sqd' && show.plt ? up.find((n) => n.kind === 'plt') : undefined)
      ?? (tier !== 'coy' && show.coy ? up.find((n) => n.kind === 'coy') : undefined);
    if (!target) { single.push(u); continue; }
    const g = groups.get(target.id) ?? { node: target, tier: target.kind as UnitTier, pos: [0, 0] as LngLat, members: [] };
    g.members.push(u);
    groups.set(target.id, g);
  }
  for (const g of groups.values()) {
    const n = g.members.length;
    g.pos = [g.members.reduce((s, m) => s + m.pos[0], 0) / n, g.members.reduce((s, m) => s + m.pos[1], 0) / n];
  }
  return { single, merged: [...groups.values()] };
}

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
      ?? (tier !== 'coy' && show.coy ? up.find((n) => n.kind === 'coy') : undefined)
      // rühm, millel kompaniid struktuuris ei ole
      ?? (tier === 'sqd' ? up.find((n) => n.kind === 'plt') : undefined);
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

/**
 * Millised tasemed on sellel suumil eraldi märgid. Linnukesega välja lülitatud taset ei ole kunagi; kui suuremat taset ei ole valitud,
 * jääb suurim valitud tase näha ka kõige kaugemalt. `near`: nii lähedal, et jao osad on lahti, siis on iga üksus eraldi.
 */
export function tiersAt(show: Record<UnitTier, boolean>, from: Settings['from'], zoom: number, near = false): Record<UnitTier, boolean> {
  const any = show.sqd || show.plt || show.coy;
  return {
    sqd: any && (near || (show.sqd && (zoom >= from.sqd || !(show.plt || show.coy)))),
    plt: (any && near) || (show.plt && (zoom >= from.plt || !show.coy)),
    coy: show.coy,
  };
}

export interface Heap<T> { tier: 'plt' | 'coy'; pos: LngLat; members: T[] }
/**
 * Üksused, mille struktuuri ei teata (nähtud vastane, ilma alluvuseta märk): ekraanil lähestikku olevad koondatakse üheks märgiks.
 * Suurus tuleb arvust: alates umbes kahest rühmast kompanii, vähem on rühm. Üksik üksus jääb omaette.
 */
export function heapUnits<T extends Mergeable>(units: T[], at: (p: LngLat) => { x: number; y: number }, want: 'plt' | 'coy', reach = 70): { single: T[]; heaps: Heap<T>[] } {
  const groups: { x: number; y: number; members: T[] }[] = [];
  for (const u of units) {
    const p = at(u.pos), g = groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < reach);
    if (g) g.members.push(u); else groups.push({ ...p, members: [u] });
  }
  const weight = { sqd: 1, plt: 3, coy: 9 };
  return {
    single: groups.filter((g) => g.members.length < 2).flatMap((g) => g.members),
    heaps: groups.filter((g) => g.members.length > 1).map(({ members }) => ({
      members, tier: want === 'coy' && members.reduce((n, m) => n + weight[tierOf(m.echelon)], 0) >= 6 ? 'coy' : 'plt',
      pos: [0, 1].map((i) => members.reduce((n, m) => n + m.pos[i], 0) / members.length) as LngLat,
    })),
  };
}

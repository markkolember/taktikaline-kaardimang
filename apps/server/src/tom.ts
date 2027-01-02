import {
  ORG_KINDS, commandNode, jointOrder, openOrders, postOf, putOrder, superiorOf, hiddenScenario, limitPart, mergeSide, parseTom, squadOf, type OrgNode, type PlanStep, type Role, type Scenario, type Side, type SidePart, type TomPhase, type TomSettings,
} from '@tkm/engine';
import type { TomStatus } from './protocol.js';
import { planForSide } from './ops.js';

/**
 * TOM ehk taktikaline otsustusmäng serveris: etapid, kell ja poolte plaanide mustandid. Mängutuba (rooms.ts) hoiab seda seisu
 * ja salvestab selle koos mänguga, nii et etapp, järelejäänud aeg ja mustandid jäävad taaskäivitusel alles.
 */
export interface Tom {
  phase: TomPhase;
  set: TomSettings;
  /** Etapi järelejäänud aeg millisekundites; miinus = aeg on üle, aga etapp kestab, kuni pooled on valmis või mängu juht läheb edasi. Kell käib ainult siis, kui server töötab ja mäng pole pausil. */
  left: number;
  /** Kui kaua plaani tegelikult tehti (sekundites). */
  used: number;
  /** Admini algplaan kaardi jaoks. Pärast lukustust pole seda enam vaja. */
  plan: any;
  sides: Partial<Record<Side, { data: any; part: SidePart }>>;
  ready: Record<Side, boolean>;
  /** Planeerimise käik järelarutelu jaoks. */
  log: PlanStep[];
}

export const newTom = (set: TomSettings, plan: any): Tom => ({ phase: 'wait', set, left: set.thinkMin * 60_000, used: 0, plan, sides: {}, ready: { b: false, r: false }, log: [] });

/** Serveri enda salvestatud seis. */
export function parseTomState(raw: any): Tom | null {
  if (!raw || !['wait', 'think', 'plan', 'play', 'done'].includes(raw.phase)) return null;
  return { ...newTom(parseTom(raw.set), raw.plan ?? null), phase: raw.phase, left: Number(raw.left) || 0, used: Number(raw.used) || 0, sides: raw.sides ?? {}, ready: { b: !!raw.ready?.b, r: !!raw.ready?.r }, log: Array.isArray(raw.log) ? raw.log : [] };
}

// --- Etapid ---

const NEXT: Record<TomPhase, TomPhase> = { wait: 'think', think: 'plan', plan: 'play', play: 'done', done: 'done' };
export function nextPhase(tom: Tom) {
  tom.phase = NEXT[tom.phase];
  tom.ready = { b: false, r: false };
  tom.left = tom.phase === 'think' ? tom.set.thinkMin * 60_000 : tom.phase === 'plan' ? tom.set.planMin * 60_000 : 0;
}

/** Enne kella käivitumist ei saadeta olukorda kellelegi. */
export const openScenario = (tom: Tom, sc: Scenario) => (tom.phase === 'wait' ? hiddenScenario(sc) : sc);

// --- Plaani kirjutaja: poole kõrgeim kohalolev ülem (kui ühtegi ülemat pole, siis jao liige), teised näevad tema tööd ---

interface Member { role: Role; account: { username: string } }
export function writerOf<T extends Member>(players: Iterable<T>, side: Side, org: OrgNode[]): T | null {
  let best: T | null = null, rank = Infinity;
  for (const p of players) {
    if (p.role.kind !== 'side' || p.role.side !== side) continue;
    const n = commandNode(org, p.role), r = n ? ORG_KINDS.indexOf(n.kind) : squadOf(org, p.role) ? ORG_KINDS.length : Infinity;
    if (r < rank) { best = p; rank = r; }
  }
  return best;
}

/** Alluv ülem kirjutab oma käsu ise ka siis, kui poole kaarti ja üksusi seab temast kõrgem. Sama ametikoha teine mängija ainult vaatab. */
export function writesOrder<T extends Member>(players: Iterable<T>, p: T, org: OrgNode[]): boolean {
  const n = commandNode(org, p.role), all = [...players];
  if (!n || p.role.kind !== 'side' || writerOf(all, p.role.side, org) === p) return false;
  return all.find((x) => commandNode(org, x.role)?.id === n.id) === p && commandNode(org, writerOf(all, p.role.side, org)!.role)?.id !== n.id;
}

export function tomStatus<T extends Member>(tom: Tom, room: { players: Iterable<T>; paused: boolean; game: { scenario: Scenario } }, p: T, org: OrgNode[]): TomStatus {
  const w = p.role.kind === 'side' ? writerOf(room.players, p.role.side, org) : null, up = superiorOf(org, p.role);
  const boss = up && [...room.players].find((x) => commandNode(org, x.role)?.id === up.id);
  return {
    phase: tom.phase, left: Math.round(tom.left / 1000), paused: room.paused, write: w === p, writer: w?.account.username ?? '', text: writesOrder(room.players, p, org), ...(boss ? { boss: boss.account.username } : {}),
    ready: tom.ready, set: tom.set, name: room.game.scenario.name,
  };
}

// --- Mustandid ja lukustus ---

/** Salvestab mustandi. Lahtimõtlemise ajal saab kirjutada ainult teksti: üksusi ja jooniseid see etapp ei muuda. Iga ülema käsk on eraldi. */
export function saveDraft(tom: Tom, base: Scenario, side: Side, data: any, part: SidePart, role: Role, org: OrgNode[]) {
  const think = tom.phase === 'think', orders = putOrder(tom.sides[side], postOf(org, role)!, { brief: data.brief, local: part.brief }, Date.now());
  const brief = jointOrder(orders, org), local = jointOrder(orders, org, 'local');
  tom.sides[side] = {
    data: think ? { layers: data.layers, features: [], moves: {}, brief, orders } : { layers: data.layers, features: data.features, moves: data.moves ?? {}, brief, orders },
    part: think ? { units: [], graphics: [], brief: local } : { ...limitPart(base, side, part, tom.set.moveM), brief: local },
  };
  tom.ready[side] = false;
}
/** Alluva ülema käsk: poole kaart, üksused ja valmisolek jäävad nii, nagu kirjutaja need tegi. */
export function saveOrder(tom: Tom, side: Side, data: any, part: SidePart, role: Role, org: OrgNode[]) {
  const was = tom.sides[side], orders = putOrder(was, postOf(org, role)!, { brief: data.brief, local: part.brief }, Date.now());
  tom.sides[side] = {
    data: { ...(was?.data ?? { layers: [], features: [], moves: {} }), brief: jointOrder(orders, org), orders },
    part: { ...(was?.part ?? { units: [], graphics: [] }), brief: jointOrder(orders, org, 'local') },
  };
}

/** Algplaan ja mustandid sellele rollile: pool saab ainult oma osa. */
export function planFor(tom: Tom, role: Role) {
  const mine: Side[] = role.kind === 'admin' ? ['b', 'r'] : [role.side];
  return {
    data: role.kind === 'admin' ? tom.plan : planForSide(tom.plan, role.side),
    sides: Object.fromEntries(mine.flatMap((s) => (tom.sides[s] ? [[s, openOrders(tom.sides[s]!.data)]] : []))) as Partial<Record<Side, any>>,
  };
}

/** Paneb mustandid algplaani peale: sellest saab lahingu stsenaarium. */
export function lockPlan(tom: Tom, base: Scenario): Scenario {
  let sc = base;
  for (const s of ['b', 'r'] as Side[]) { const d = tom.sides[s]; if (d) sc = mergeSide(sc, s, d.part); }
  tom.plan = null; tom.sides = {};
  return sc;
}

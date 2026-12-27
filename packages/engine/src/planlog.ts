import type { Pt, Scenario, Side } from './types.js';
import type { SidePart } from './brief.js';
import { BRIEF_TEXTS, type BriefText } from './brief.js';
import type { TomPhase } from './tom.js';

/**
 * TOM-i planeerimise käik järelarutelu jaoks: iga samm ütleb, mida pool oma plaanis muutis, ja jätab meelde üksuste paigutuse,
 * et planeerimist saaks kaardil sammhaaval uuesti vaadata.
 */

// --- Sammu kuju ---

export type PlanAct =
  | { k: 'start' }
  /** Üksus on algkohast `m` meetri kaugusel. */
  | { k: 'move'; name: string; m: number }
  /** Marsruudil on `n` punkti (0 = marsruut eemaldati). */
  | { k: 'route'; name: string; n: number }
  | { k: 'unit'; name: string }
  | { k: 'text'; f: BriefText; text: string }
  /** Mitu joonist, ülesannet, tuleülesannet või ajagraafiku rida plaanis nüüd on. */
  | { k: 'graphics' | 'tasks' | 'fires' | 'timeline'; n: number }
  | { k: 'ready' | 'unready' };
export interface PlanStep {
  /** Sekundeid planeerimise algusest. */
  t: number;
  phase: TomPhase;
  side: Side;
  by: string;
  acts: PlanAct[];
  /** Poole üksused pärast seda sammu: [id, x, y, marsruut]. */
  u: [string, number, number, Pt[]][];
}

const MERGE_S = 20, MAX_STEPS = 600;
const EMPTY: SidePart = { units: [], graphics: [], brief: { text: {}, tasks: [], fires: [], timeline: [] } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const slot = (a: PlanAct) => `${a.k === 'unready' ? 'ready' : a.k}|${'name' in a ? a.name : 'f' in a ? a.f : ''}`;
const placed = (base: Scenario, side: Side, part: SidePart | undefined) => {
  const by = new Map(part?.units.map((u) => [u.id, u])), own = base.units.filter((u) => u.side === side);
  // kui admin poolele üksusi ei andnud, tulevad kõik poole enda plaanist
  return own.length ? own.map((u) => ({ from: u, now: by.get(u.id) ?? u })) : (part?.units ?? []).map((u) => ({ from: u, now: u }));
};

// --- Mis kahe mustandi vahel muutus ---

export function planActs(base: Scenario, side: Side, was: SidePart = EMPTY, now: SidePart = EMPTY): PlanAct[] {
  const out: PlanAct[] = [], before = new Map(placed(base, side, was).map((x) => [x.now.id, x.now]));
  for (const { from, now: u } of placed(base, side, now)) {
    const b = before.get(u.id);
    if (!b) { out.push({ k: 'unit', name: u.name }); continue; }
    if (Math.hypot(u.x - b.x, u.y - b.y) >= 1) out.push({ k: 'move', name: from.name, m: Math.round(Math.hypot(u.x - from.x, u.y - from.y)) });
    if (!same(u.route, b.route)) out.push({ k: 'route', name: from.name, n: u.route.length });
    if (!same([u.roe ?? 'free', u.dig ?? 0, u.watch, u.front], [b.roe ?? 'free', b.dig ?? 0, b.watch, b.front])) out.push({ k: 'unit', name: from.name });
  }
  for (const f of BRIEF_TEXTS) if ((now.brief.text[f] ?? '') !== (was.brief.text[f] ?? '')) out.push({ k: 'text', f, text: now.brief.text[f] ?? '' });
  if (!same(now.graphics, was.graphics)) out.push({ k: 'graphics', n: now.graphics.length });
  for (const k of ['tasks', 'fires', 'timeline'] as const) if (!same(now.brief[k], was.brief[k])) out.push({ k, n: now.brief[k].length });
  return out;
}

/** Lisab sammu. Sama inimese järjestikused muudatused lühikese aja jooksul on üks samm (tekst salvestub tippimise ajal). */
export function notePlan(log: PlanStep[], base: Scenario, s: { t: number; phase: TomPhase; side: Side; by: string }, acts: PlanAct[], part?: SidePart) {
  if (!acts.length) return;
  const u = placed(base, s.side, part).map(({ now }): PlanStep['u'][number] => [now.id, Math.round(now.x), Math.round(now.y), now.route.map((p): Pt => [Math.round(p[0]), Math.round(p[1])])]);
  let last: PlanStep | undefined;
  for (let i = log.length - 1; i >= 0 && !last; i--) if (log[i].side === s.side) last = log[i];
  const start = last?.acts.some((a) => a.k === 'start');
  if (last && !start && last.by === s.by && last.phase === s.phase && (s.t - last.t < MERGE_S || log.length >= MAX_STEPS)) {
    const fresh = new Set(acts.map(slot));
    last.acts = [...last.acts.filter((a) => !fresh.has(slot(a))), ...acts];
    last.u = u;
    return;
  }
  log.push({ ...s, t: Math.round(s.t), acts, u });
}

/** Mõlema poole paigutus sammu `i` ajal. */
export function planAt(log: PlanStep[], i: number): PlanStep['u'] {
  return (['b', 'r'] as Side[]).flatMap((side) => { for (let k = i; k >= 0; k--) if (log[k].side === side) return log[k].u; return []; });
}

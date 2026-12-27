/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Kaudtule juhtimine: millal arvuti juhitava poole ülem kaudtuld tellib.
 */
import type { AiLevel, Contact, GameState, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { specOf } from './arms.js';
import { dist } from './sim.js';

// --- Tulekutse: arvuti tellib tule ainult siis, kui keegi sihtmärki näeb ja see oma jõude või eesmärki ohustab ---

/** Nii pikk vaheaeg (s) jääb ühe relva kahe tulekutse vahele. */
export const CALL_PAUSE = 180;
/** Kui kaua (s) kulub vastase märkamisest tulekutseni: ettekanne, otsus ja tule ettevalmistus. Raskem VA jõuab kiiremini. */
export const CALL_DELAY: Record<AiLevel, number> = { easy: 240, normal: 120, hard: 60 };
/** Sihtmärk peab olema oma lahinguüksusele või eesmärgile nii lähedal (m), et seda tulega toetada. */
const SUPPORT_RADIUS = 1200, GOAL_RADIUS = 500;
/** Sama kohta korraga mitu relva ei lase (m). */
const SAME_TARGET = 200;

/** Parim sihtmärk nähtavate (`seen`) vastaste seast või null, kui tulekutseks pole põhjust. */
export function callForFire(g: GameState, side: Side, u: Unit, seen: Contact[]): Contact | null {
  const spec = specOf(g.scenario, u.type);
  if (!spec.gun || g.t - (u.said.call ?? -Infinity) < CALL_PAUSE) return null;
  const own = g.units.filter((f) => f.side === side), fighters = own.filter((f) => !UNITS[f.type].indirect && UNITS[f.type].role !== 'truck');
  const delay = CALL_DELAY[g.scenario.aiLevel ?? 'normal'];
  let best: Contact | null = null, score = 0;
  for (const c of seen) {
    if (g.t - (c.since ?? -Infinity) < delay) continue;
    const d = dist(u, c);
    if (d > spec.range || d < spec.minRange || own.some((f) => dist(f, c) < spec.gun!.safe)) continue;
    if (own.some((f) => f.fire && Math.hypot(f.fire.x - c.x, f.fire.y - c.y) < SAME_TARGET)) continue;
    if (!fighters.some((f) => dist(f, c) <= SUPPORT_RADIUS) && !g.scenario.objectives.some((o) => dist(o, c) <= GOAL_RADIUS)) continue;
    // üksik soomuk pole kaudtule jaoks piisav sihtmärk, jalavägi või mitu masinat koos on
    const s = seen.filter((x) => dist(x, c) < 100).reduce((n, x) => n + (UNITS[x.type].armored ? 0.5 : 1), 0);
    if (s >= 1 && s > score) { score = s; best = c; }
  }
  return best;
}

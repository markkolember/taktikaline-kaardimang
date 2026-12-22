import type { Pt, Scenario, Side } from './types.js';
import type { SidePart } from './brief.js';

/**
 * TOM ehk taktikaline otsustusmäng: olukord avaneb alles siis, kui kell käivitub. Kõigepealt mõeldakse ülesanne lahti,
 * siis analüüsitakse vastast ning pannakse paika oma paiknemine ja manööver. Seejärel läheb plaan lukku ja algab lahing.
 */

// --- Seaded: admin määrab need olukorra juurde ---

export interface TomSettings {
  /** Kas see plaan on TOM-i olukord. */
  on: boolean;
  /** Ülesande lahtimõtlemise aeg minutites. */
  thinkMin: number;
  /** Vastase analüüsi, oma paiknemise ja manöövri aeg minutites. */
  planMin: number;
  /** Kui kaugele tohib üksusi admini antud kohast nihutada (meetrites). */
  moveM: number;
}
export const TOM_DEFAULTS: TomSettings = { on: false, thinkMin: 15, planMin: 30, moveM: 300 };

export function parseTom(raw: unknown): TomSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<TomSettings>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
  return {
    on: r.on === true, thinkMin: num(r.thinkMin, 1, 600, TOM_DEFAULTS.thinkMin),
    planMin: num(r.planMin, 1, 600, TOM_DEFAULTS.planMin), moveM: num(r.moveM, 0, 50_000, TOM_DEFAULTS.moveM),
  };
}

// --- Etapid: ootel (olukord on peidus), lahtimõtlemine, planeerimine, lahing, läbi ---

export type TomPhase = 'wait' | 'think' | 'plan' | 'play' | 'done';
/** Kas etapis tehakse alles plaani (kell käib tagurpidi ja lahingut veel ei ole). */
export const tomPlanning = (p: TomPhase) => p === 'wait' || p === 'think' || p === 'plan';

/** Üksuse uus koht kõige rohkem `max` kaugusel algkohast (samas suunas). */
export function clampMove(from: Pt, to: Pt, max: number): Pt {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return d <= max ? to : [from[0] + ((to[0] - from[0]) * max) / d, from[1] + ((to[1] - from[1]) * max) / d];
}

/** Poole plaani osa TOM-is: üksused ei saa alustada admini antud kohast lubatust kaugemal. */
export function limitPart(base: Scenario, side: Side, part: SidePart, moveM: number): SidePart {
  const given = new Map(base.units.filter((u) => u.side === side).map((u) => [u.id, u]));
  return {
    ...part,
    units: part.units.map((u) => {
      const g = given.get(u.id);
      if (!g) return u;
      const [x, y] = clampMove([g.x, g.y], [u.x, u.y], moveM);
      return { ...u, x, y };
    }),
  };
}

/** Stsenaarium enne kella käivitumist: ainult nimi ja mänguala, mitte olukord. */
export const hiddenScenario = (sc: Scenario): Scenario => ({ ...sc, units: [], objectives: [], graphics: [], briefs: {} });

import { parseBrief, tierSide, type Brief, type BriefTier } from '@tkm/engine';
import { ownerOf } from './ops';
import type { GraphicFeature, LngLat, Plan } from './plan';

/**
 * Käsu lõikelaud: kopeeritud käsk või selle punkt jääb brauserisse, et selle saaks kleepida ka teise plaani või mängu.
 * Koos tekstiga lähevad kaasa etapijooned ja üksuste nimed (teises plaanis leitakse üksus nime järgi).
 */
export interface OrderClip { brief: Brief; lines: { label: string; coords: LngLat[] }[]; units: Record<string, string> }
const KEY = 'tkm-order';

// --- Etapijooned kaardil ---

/** Kihi etapijooned. Enda plaanis (`solo`) on kihid ühised, seal kuuluvad jooned mõlema juurde. */
export const phaseLines = (p: Plan, tier: BriefTier, solo: boolean): OrderClip['lines'] => {
  const side = tierSide(tier), owner = tier.startsWith('a') ? 'a' : side;
  return p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.gtype === 'phase' && (f.color === side || f.color === 'k')
    && (solo || ownerOf(p.layers.find((l) => l.id === f.layer)) === owner)).map((f) => ({ label: f.label, coords: f.coords }));
};
export const samePts = (a: LngLat[], b: LngLat[]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

// --- Hoidmine: sisu kontrollitakse lugemisel samamoodi nagu failist avatud plaani ---

let raw: string | null = null, cached: OrderClip | null = null;
export function loadOrder(): OrderClip | null {
  let s: string | null = null;
  try { s = localStorage.getItem(KEY); } catch { return cached; }
  if (s === raw) return cached;
  raw = s; cached = null;
  try {
    const c = s ? JSON.parse(s) : null, num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    if (c) cached = {
      brief: parseBrief(c.brief),
      lines: (Array.isArray(c.lines) ? c.lines : []).slice(0, 100).filter((l: any) => Array.isArray(l?.coords) && l.coords.length > 1 && l.coords.length <= 500 && l.coords.every((x: any) => Array.isArray(x) && num(x[0]) && num(x[1])))
        .map((l: any) => ({ label: String(l.label ?? '').slice(0, 80), coords: l.coords.map((x: any): LngLat => [x[0], x[1]]) })),
      units: Object.fromEntries(Object.entries(c.units ?? {}).slice(0, 500).map(([k, v]) => [k, String(v).slice(0, 120)])),
    };
  } catch { /* vigane sisu: lõikelaud on tühi */ }
  return cached;
}
export function storeOrder(c: OrderClip): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(c)); return true; } catch { return false; }
}

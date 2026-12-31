import { TOM_DEFAULTS } from '@tkm/engine';
import type { Plan } from './plan';

/**
 * Planeerimise kell ülaribal: esmane lahtimõtestamine ja paiknemisskeem loevad aega tagurpidi, üle aja läinud osa on plussiga.
 * Kell kuulub plaani juurde. Mängutoas (TOM) hoiab sama aega server ja siit tuleb ainult näitamise kuju.
 */
export type PrepStage = 'think' | 'plan';
export interface Prep { /** Uus iga käivitamisega: selle järgi leitakse pärast lehe värskendamist õige aeg. */ id: string; stage: PrepStage; /** Etapis kulunud sekundid. */ used: number; run: boolean }

export function parsePrep(raw: any): Prep | undefined {
  if (!raw || typeof raw !== 'object' || (raw.stage !== 'think' && raw.stage !== 'plan')) return undefined;
  return { id: String(raw.id ?? '').slice(0, 16), stage: raw.stage, used: Number.isFinite(raw.used) ? Math.max(0, raw.used) : 0, run: raw.run === true };
}

// --- Näitamine ---

const two = (n: number) => String(n).padStart(2, '0');
/** 15:00 alla nullini, siis +00:01 üles. */
export function countdown(left: number): { text: string; late: boolean } {
  const late = left <= -1, n = late ? Math.floor(-left) : Math.max(0, Math.ceil(left));
  return { text: `${late ? '+' : ''}${two(Math.floor(n / 60))}:${two(n % 60)}`, late };
}
/** Lahingu kestus mängu ajas: 00:12:30. */
export const elapsed = (s: number) => `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(Math.floor(s) % 60)}`;
/** Etappide pikkus on fikseeritud (15 ja 30 min); ainult TOM-i olukorral määrab selle mängu juht osas T3. */
export const prepLeft = (p: Pick<Plan, 'prep' | 'tom'>) => { const x = p.tom.on ? p.tom : TOM_DEFAULTS; return (p.prep?.stage === 'plan' ? x.planMin : x.thinkMin) * 60 - (p.prep?.used ?? 0); };

// --- Nupud: käivita või peata, järgmine etapp, algusest ---

export type PrepAct = 'go' | 'next' | 'again';
export function prepAct(p: Prep | undefined, act: PrepAct, id: string): Prep | undefined {
  if (act === 'again') return undefined;
  if (!p) return { id, stage: 'think', used: 0, run: true };
  return act === 'go' ? { ...p, run: !p.run } : p.stage === 'think' ? { ...p, stage: 'plan', used: 0, run: true } : p;
}

// --- Aja kulumine. Lühike katkestus (lehe värskendamine, aken taustal) loeb kaasa, kinni oldud aeg mitte ---

export const GAP_S = 300;
export const passed = (from: number, to: number) => { const s = (to - from) / 1000; return s > 0 && s <= GAP_S ? s : 0; };

const KEY = 'tkm-prep';
/** Kella viimane seis brauseris: kogu plaani iga sekundi järel salvestada oleks liiga raske. */
export function remember(p: Prep, now: number) {
  try { localStorage.setItem(KEY, JSON.stringify({ id: p.id, stage: p.stage, used: p.used, at: now })); } catch { /* täis või keelatud */ }
}
/** Pärast lehe avamist: kell jätkub sealt, kuhu ta jõudis. */
export function resume(p: Prep | undefined, now: number) {
  if (!p?.run) return;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s?.id === p.id && s.stage === p.stage && Number.isFinite(s.used)) p.used = Math.max(p.used, s.used + passed(s.at, now));
  } catch { /* kella seis pole teada: jätkub plaanis olevast */ }
}

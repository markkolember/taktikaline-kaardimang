import { validatePlan, type Plan } from './plan';

/**
 * Algseis ja mustand. Iga muudatus läheb kohe mustandina brauserisse (plan.ts), serveris olev algseis muutub ainult siis,
 * kui kasutaja selle ülekirjutamist kinnitab. Siin peetakse meeles, millise salvestatud seisu pealt praegu töötatakse.
 */
export interface Base { id: number; /** Millal see seis serverisse salvestati (0 = avatud mängus ei ole oma pool veel midagi salvestanud). */ at: number; /** Salvestatud sisu jälg. */ sig: string; /** Kas salvestatud seis on TOM-i olukord. */ tom: boolean }
export interface Bases { op?: Base & { as: string }; plan?: Base }
const KEY = 'tkm-base';

// --- Sisu jälg: sama plaan annab sama jälje ka pärast lehe uuesti laadimist ---

/** Ei arvesta seda, mis ei ole sisu: seos serveriga, planeerimise kell, kihtide nähtavus ja see, millisele kihile joonistatakse. */
export function signature(p: Plan): string {
  const { area, ...rest } = p;
  const { op: _op, prep: _prep, activeLayer: _active, layers, ...x } = validatePlan(JSON.parse(JSON.stringify({ ...rest, area: null })));
  // otsese ülema käsk ei ole mängija töö
  if (p.op?.given) delete x.briefs[p.op.as === 'r' ? 'ar' : 'ab'];
  const s = JSON.stringify({ ...x, layers: layers.map((l) => [l.id, l.name, l.shared ?? null]), area: area ? [area.bbox, !!area.terrain.elev, ...(area.ring ? [area.ring] : [])] : null });
  // kaks sõltumatut 32-bitist räsi: tervet teksti ei ole vaja teist korda brauserisse kirjutada
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b, 33) ^ c; }
  return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

// --- Meelde jäetud algseis (brauseris, et see kehtiks ka pärast lehe sulgemist) ---

let bases: Bases = {};
try { bases = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* algseis pole teada */ }
function keep() { try { localStorage.setItem(KEY, JSON.stringify(bases)); } catch { /* */ } }

/** Algseisu jäljed käivad mustandiga kaasas, et teises arvutis oleks sama teada. */
export const getBases = () => bases;
export function setBases(b: Bases | null | undefined) { bases = b && typeof b === 'object' ? b : {}; keep(); }

/** Plaan on praegu täpselt selline nagu serveris: mäng (`op`) või oma plaan (`plan`). */
export function markSaved(kind: 'op' | 'plan', p: Plan, id: number, at: number) {
  const base = { id, at, sig: signature(p), tom: p.tom.on };
  if (kind === 'op') bases.op = { ...base, as: p.op!.as }; else bases.plan = base;
  keep();
}

/** Muudab ainult pealkirja, mida server on juba muutnud: salvestatud plaan ei muutu sellest „muudetuks“. */
export function retitle(p: Plan, planId: number | null, change: (p: Plan) => void) {
  const base = baseOf(p, planId), same = !!base && base.sig === signature(p);
  change(p);
  if (same) { base.sig = signature(p); keep(); }
}

/** Avatud plaan nimetati serveris ümber (`at` on uus salvestuse aeg). Muud salvestamata muudatused jäävad salvestamata. */
export function renamed(p: Plan, id: number, name: string, at: number) {
  const base = bases.plan?.id === id ? bases.plan : null, same = !!base && base.sig === signature(p);
  p.name = name;
  if (!base) return;
  base.at = at;
  if (same) base.sig = signature(p);
  keep();
}

/** Salvestatud seis, mille pealt töötatakse. `planId` on avatud oma plaan; avatud mäng on sellest eespool. */
export function baseOf(p: Plan, planId: number | null): Base | null {
  if (p.op) return bases.op?.id === p.op.id && bases.op.as === p.op.as ? bases.op : null;
  return planId && bases.plan?.id === planId ? bases.plan : null;
}

/** none = serveris koopiat ei ole, saved = sama mis serveris, dirty = muudetud pärast viimast salvestamist. */
export type SaveState = 'none' | 'saved' | 'dirty';
export function saveState(p: Plan, planId: number | null): SaveState {
  const base = baseOf(p, planId);
  if (base) return base.sig !== signature(p) ? 'dirty' : base.at ? 'saved' : 'none';
  // seotud, aga salvestatud seis pole teada: loeme muudetuks, siis küsitakse enne ülekirjutamist üle
  return p.op || planId ? 'dirty' : 'none';
}

/** Uue koopia nimi: „Algseis“, „Algseis 2“, „Algseis 3“. */
export function nextName(name: string): string {
  const m = /^(.*\S)\s+(\d{1,3})$/.exec(name.trim());
  return (m ? `${m[1].slice(0, 75)} ${+m[2] + 1}` : `${name.trim().slice(0, 75)} 2`).trim();
}
/** Esimene järgmine nimi, mida loendis veel ei ole. */
export function freeName(name: string, taken: string[]): string {
  let n = nextName(name);
  while (taken.includes(n)) n = nextName(n);
  return n;
}
/** Plaani nimi mängu salvestuse nimest „Kaitse ann rob 20261227 1734“: osalejad ja aeg jäävad välja. */
export function planNameOf(game: string, players: string[]): string {
  const cut = game.replace(/ \d{8} \d{4}$/, '');
  if (cut === game) return game;
  const who = players.map((n) => n.split('@')[0].slice(0, 30)), words = cut.split(' ');
  while (words.length > 1 && (who.includes(words.at(-1)!) || /^\+\d+$/.test(words.at(-1)!))) words.pop();
  return words.join(' ');
}

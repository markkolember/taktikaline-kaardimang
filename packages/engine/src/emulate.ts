import { briefMax, emptyBrief, type BriefText, type SOLVE_MAKE, type SOLVE_TELL } from './brief.js';
import { copyBrief, type CopyOpts } from './ordercopy.js';
import type { Brief } from './types.js';

/**
 * „Emuleeri“: kõrgema ülema käsk (B) ja lahenduskäik (C) minu käsu (D) õigetele väljadele. B read lähevad sama numbriga D reale,
 * C read siia tabelisse kirjutatud väljale (Markko 2026-12-31). Lisatud tekst algab märkega „B-st:“ või „C-st“. Ülesanded jagudele (C1.4) on juba samad andmed mis D3.1. Kaardijooniseid ei kopeerita.
 */
export const SOLVE_TO: Record<(typeof SOLVE_MAKE)[number] | (typeof SOLVE_TELL)[number], BriefText> = {
  sEnemy: 'enemyCoa', sKeyFoe: 'terrain', sKeyOwn: 'terrain', sPos: 'posPlan', sHeavy: 'posPlan', sKill: 'posPlan', sEng: 'concept', sFire: 'firePlan', sNeeds: 'support',
  sC1: 'concept', sC2: 'concept', sC3: 'concept', sC4: 'concept', sC5: 'concept', sHvt: 'enemy', sHpt: 'enemy', sIsr: 'dronePlan', sFpv: 'dronePlan',
};

/** Sisu lühend (FNV-1a): piisab selleks, et märgata, kas allikas on pärast kopeerimist muutunud. */
function short(x: unknown): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify(x)) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return (h >>> 0).toString(36);
}
const same = (text: string | undefined, add: string) => `\n${text ?? ''}\n`.includes(`\n${add}\n`);

/**
 * Tekst läheb olemasoleva alla. Sama allikat teist korda ei lisata ka siis, kui mängija on kopeeritut vahepeal muutnud;
 * uuesti läheb see ainult siis, kui allikas muutus või sihtväli on tühi. `mark` on märge B tekstil, `label` märge koos C rea nimega.
 */
export function emulate(higher: Brief | undefined, own: Brief | undefined, o: Omit<CopyOpts, 'points' | 'link'> & { mark: string; label: (k: BriefText) => string }): { brief: Brief; added: number; cut: boolean } {
  const to = own ?? emptyBrief(), from = higher ?? emptyBrief(), done: Record<string, string> = { ...to.emu };
  const fresh = (id: string, x: unknown, kept: boolean) => !kept || done[id] !== short(x);
  // --- B: ainult see, mida veel kopeeritud ei ole ---
  const part: Brief = {
    text: Object.fromEntries(Object.entries(from.text).filter(([k, v]) => v && fresh(`B.${k}`, v, !!to.text[k as BriefText]))),
    tasks: from.tasks.filter((x) => { const id = o.unit(x.unit); return fresh(`t.${x.unit}`, x, id ? to.tasks.some((y) => y.unit === id && (y.what || y.with || y.why || y.end)) : !!to.text.concept); }),
    timeline: from.timeline.filter((x) => fresh(`l.${x.id}`, x, to.timeline.length > 0)),
    fires: from.fires.filter((x) => fresh(`f.${x.id}`, x, to.fires.length > 0)),
    drones: (from.drones ?? []).filter((x) => fresh(`d.${x.id}`, x, !!to.drones?.length)),
  };
  const b = (v: string) => `${o.mark}: ${v}`;
  const r = copyBrief({ ...part, text: Object.fromEntries(Object.entries(part.text).map(([k, v]) => [k, b(v)])), tasks: part.tasks.map((x) => (o.unit(x.unit) && x.what ? { ...x, what: b(x.what) } : x)) }, to, { ...o, name: (x) => b(o.name(x)), points: 'all', link: true });
  for (const [k, v] of Object.entries(part.text)) if (same(r.brief.text[k as BriefText], b(v))) done[`B.${k}`] = short(v);
  if (!r.cut) for (const [id, list] of [['t', part.tasks.map((x) => [x.unit, x])], ['l', part.timeline.map((x) => [x.id, x])], ['f', part.fires.map((x) => [x.id, x])], ['d', part.drones!.map((x) => [x.id, x])]] as [string, [string, unknown][]][]) for (const [k, x] of list) done[`${id}.${k}`] = short(x);
  // --- C: rea nimi ette, sest mitu rida läheb samale väljale ---
  let { added, cut } = r;
  const text = r.brief.text;
  for (const [k, into] of Object.entries(SOLVE_TO) as [BriefText, BriefText][]) {
    const v = to.text[k];
    if (!v || !fresh(`C.${k}`, v, !!to.text[into])) continue;
    const line = `${o.label(k)}: ${v}`, old = text[into] ?? '';
    if (!same(old, line)) {
      const next = old ? `${old}\n${line}` : line;
      if (next.length > briefMax(into)) { cut = true; continue; }
      text[into] = next; added++;
    }
    done[`C.${k}`] = short(v);
  }
  if (Object.keys(done).length) r.brief.emu = done;
  return { brief: r.brief, added, cut };
}
/** Kas on midagi, mida kopeerida. */
export const canEmulate = (higher: Brief | undefined, own: Brief | undefined) =>
  !!higher && (Object.values(higher.text).some(Boolean) || !!(higher.tasks.length || higher.timeline.length || higher.fires.length || higher.drones?.length)) || Object.keys(SOLVE_TO).some((k) => own?.text[k as BriefText]);

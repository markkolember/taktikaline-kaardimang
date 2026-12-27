/**
 * KIHT: FRONTEND. Vastutusalade etapid ja ajad: tekst kaardile ja sündmused Timeline’i.
 */
import { whenText } from '@tkm/engine';

export interface SchedCtx {
  start: number;
  /** Mängu kuupäev ehk D-päev, kui see on määratud. */
  date?: string;
  /** Etapijooned, millele üleandmist saab siduda. */
  lines: { id: string; gtype: string; label: string; when?: string }[];
}
interface AreaLike { resp?: string; sched?: { stage?: string; from?: string; until?: string; line?: string; next?: string } }

/** Etapijoone nimi kujul „PL JACK“. */
export const phaseName = (label: string) => (!label || /^(pl|fl)(?![\p{L}])/iu.test(label) ? label : `PL ${label}`);

/** Ala seotud etapijoon ja lõpuaeg: oma „kuni“ või joone aeg. */
export function areaTimes(a: AreaLike, c: SchedCtx) {
  const line = c.lines.find((l) => l.gtype === 'phase' && l.id === a.sched?.line);
  return { from: a.sched?.from, until: a.sched?.until || line?.when, line };
}

/** Ala keskele: etapp ja vastutaja, ajavahemik, ülevõtja. Tühi, kui midagi pole määratud. */
export function areaNote(a: AreaLike, c: SchedCtx): string {
  const s = a.sched;
  if (!s) return '';
  const { from, until, line } = areaTimes(a, c), w = (x?: string) => (x ? whenText(x, c.start, c.date) : '');
  const time = from || until ? `${w(from) || '…'} – ${w(until) || '…'}` : '';
  return [[s.stage, a.resp].filter(Boolean).join(' · '), [time, line && `(${phaseName(line.label) || 'PL'})`].filter(Boolean).join(' '), s.next ? `→ ${s.next}` : ''].filter(Boolean).join('\n');
}

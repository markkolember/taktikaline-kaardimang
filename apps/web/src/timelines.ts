/**
 * KIHT: FRONTEND. Kaardi ajajooned (ajaga etapijooned) Timeline’i jaoks. Timeline loeb need otse joonistelt,
 * nii et joone lisamine, aja muutmine ja kustutamine on seal kohe näha.
 */
import { isSideMark, lineTime, whenText, type Side } from '@tkm/engine';
import { areaTimes, phaseName } from './sched';

export interface TimeLine { side: Side; /** Ülevalt määratud (D2.6) või poole enda joon. */ up: boolean; start: number; text: string }
interface LineLike { id: string; gtype: string; color: string; est?: Side; up?: boolean; when?: string; label: string; resp?: string; sched?: { stage?: string; from?: string; until?: string; line?: string; next?: string } }

export function timeLines(graphics: LineLike[], start: number, date?: string): TimeLine[] {
  const ctx = { start, date, lines: graphics };
  return graphics.flatMap((g) => {
    if (g.est) return [];
    const events: [string, string][] = [];
    if (g.gtype === 'phase' && g.when) events.push([g.when, [whenText(g.when, start, date), phaseName(g.label)].filter(Boolean).join(' ')]);
    if (g.gtype === 'area' && g.sched) {
      // vastutuse algus ja üleandmine; etapijoonelt tulnud lõpuaeg on reas ainult siis, kui on teada ülevõtja
      const { from, until } = areaTimes(g, ctx), s = g.sched;
      const name = [s.stage, g.label].filter(Boolean).join(' '), who = [name, g.resp].filter(Boolean).join(': ');
      if (from) events.push([from, `${whenText(from, start, date)} ${who}`]);
      if (until && (s.until || s.next)) events.push([until, `${whenText(until, start, date)} ${who} ${s.next ? `→ ${s.next}` : 'lõpp'}`]);
    }
    const sides: Side[] = g.color === 'k' ? (isSideMark(g.gtype) ? [] : ['b', 'r']) : [g.color as Side];
    return events.flatMap(([when, text]) => {
      const at = lineTime(when, start, date);
      return at === null ? [] : sides.map((side) => ({ side, up: !!g.up, start: at, text }));
    });
  });
}

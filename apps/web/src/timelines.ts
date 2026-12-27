/**
 * KIHT: FRONTEND. Kaardi ajajooned (ajaga etapijooned) ajagraafiku jaoks. Ajagraafik loeb need otse joonistelt,
 * nii et joone lisamine, aja muutmine ja kustutamine on seal kohe näha.
 */
import { lineTime, type Side } from '@tkm/engine';

export interface TimeLine { side: Side; /** Ülevalt määratud (B1) või poole enda joon. */ up: boolean; start: number; text: string }
interface LineLike { gtype: string; color: string; est?: Side; up?: boolean; when?: string; label: string }

export function timeLines(graphics: LineLike[], start: number): TimeLine[] {
  return graphics.flatMap((g) => {
    const at = g.gtype === 'phase' && g.when && !g.est ? lineTime(g.when, start) : null;
    if (at === null) return [];
    const sides: Side[] = g.color === 'k' ? ['b', 'r'] : [g.color as Side];
    return sides.map((side) => ({ side, up: !!g.up, start: at, text: [g.when, g.label].filter(Boolean).join(' ') }));
  });
}

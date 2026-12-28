/** Tuleülesande märk plaani kaardil: millise märgi klõps või lohistamine tabab. Puhas arvutus ekraani pikslites. */
export interface MarkAt { id: string; x: number; y: number }

/**
 * Lähim märk kuni `r` piksli kaugusel. Kui samas kohas on üksus (`over`), valib esimene klõps üksuse; märgi saab kätte siis,
 * kui see üksus (`unit`) või märk ise (`mark`) oli juba enne valitud.
 */
export function pickMark(list: MarkAt[], x: number, y: number, r: number, over: string | null, unit: string | null, mark: string | null): string | null {
  const near = list.map((m) => ({ id: m.id, d: Math.hypot(m.x - x, m.y - y) })).filter((m) => m.d <= r).sort((a, b) => a.d - b.d)[0];
  return near && (!over || over === unit || near.id === mark) ? near.id : null;
}

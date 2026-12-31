import { ORDER_POINTS, SOLVE_MAKE, SOLVE_TELL, emptyBrief, parseBrief, seesMark, tierSide, type BriefText, type PointId } from './brief.js';
import type { Brief, BriefTier } from './types.js';

/**
 * Käsu varasemad versioonid: käsk jagatakse osadeks ja arhiivi läheb ainult see osa, mis muutus.
 * Osad on vabatekst, punktid 0–6, lahenduskäik ja käsu juurde käivad kaardijoonised.
 */
export type OrderPart = 'order' | PointId | 'sol' | 'map';
export const ORDER_PARTS: OrderPart[] = ['order', ...ORDER_POINTS.map((x) => x.id), 'sol', 'map'];

/** Osa sisu: need käsu väljad, mis osa juurde kuuluvad, või joonised. */
export type PartData = Partial<Brief> & { marks?: any[] };

const textsOf = (p: OrderPart): readonly BriefText[] => (p === 'order' ? ['order'] : p === 'sol' ? [...SOLVE_MAKE, ...SOLVE_TELL] : ORDER_POINTS.find((x) => x.id === p)?.texts ?? []);

/** Sama sisu annab alati sama teksti, ka siis, kui väljad on teises järjekorras. */
function canon(x: any): any {
  if (Array.isArray(x)) return x.map(canon);
  return x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x;
}

/** Käsk osadeks (JSON). Tühi osa on tühi tekst. */
export function splitOrder(raw: unknown, marks: any[] = []): Record<OrderPart, string> {
  const b = parseBrief(raw);
  return Object.fromEntries(ORDER_PARTS.map((p) => {
    const text = Object.fromEntries(textsOf(p).filter((k) => b.text[k]).map((k) => [k, b.text[k]]));
    const x: PartData = {
      ...(Object.keys(text).length ? { text } : {}), ...(p === 'bat' && b.tasks.length ? { tasks: b.tasks } : {}), ...(p === 'time' && b.timeline.length ? { timeline: b.timeline } : {}),
      ...(p === 'fire' && b.fires.length ? { fires: b.fires } : {}), ...(p === 'fire' && b.drones?.length ? { drones: b.drones } : {}),
      // kiht ei ole sisu ja järjekord kaardil ei loe
      ...(p === 'map' && marks.length ? { marks: marks.map(({ layer: _layer, ...f }) => f).sort((m, n) => (String(m.id) < String(n.id) ? -1 : 1)) } : {}),
    };
    return [p, Object.keys(x).length ? JSON.stringify(canon(x)) : ''];
  })) as Record<OrderPart, string>;
}

/** Arhiivi osa tagasi käsuks, et seda saaks näidata samamoodi nagu kehtivat. */
export function readPart(json: string): { brief: Brief; marks: any[] } {
  const x: PartData = json ? JSON.parse(json) : {};
  return { brief: { ...emptyBrief(), ...parseBrief(x) }, marks: Array.isArray(x.marks) ? x.marks : [] };
}

/** Plaani märgid, mis on käsu osa: joonised ja vastase oletatavad üksused. Päris üksuste asukohad on plaani algseis, mitte käsk. */
export const isOrderMark = (f: any) => f?.kind === 'graphic' || (f?.kind === 'symbol' && (!!f.est || !!f.up));

/** Enda plaanis kuulub ülevalt antud märk kõrgema ülema käsu juurde ja muu oma poole käsu juurde. */
export function marksOf(features: unknown, tier: BriefTier): any[] {
  const side = tierSide(tier), higher = tier.startsWith('a');
  return (Array.isArray(features) ? features : []).filter((f) => isOrderMark(f) && !!f.up === higher
    && (f.kind === 'symbol' ? (f.est ?? (f.aff === 'H' ? 'r' : 'b')) === side : seesMark(f, side)));
}

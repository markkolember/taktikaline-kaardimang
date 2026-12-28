import { ORDER_POINTS, briefMax, type BriefText, type PointId } from './brief.js';
import type { Brief } from './types.js';

/**
 * Kõrgema üksuse käsu kopeerimine tervenisti või punktide kaupa teise käsku: oma plaani samas mängus või teise plaani.
 * Olemasolevat ei kirjutata üle: tekst läheb vana alla ja juba kopeeritut teist korda ei lisata.
 */

export interface CopyOpts {
  /** Millised punktid; 'all' võtab kaasa ka vabateksti. */
  points: PointId[] | 'all';
  /** Uue rea id. */
  uid: () => string;
  /** Sama üksus sihtplaanis; null, kui sellist seal pole. */
  unit: (id: string) => string | null;
  /** Üksuse nimi lähteplaanis: ülesanne, mille üksust sihtplaanis pole, läheb manööverskeemi tekstiks. */
  name: (id: string) => string;
  /** Sama plaani sees jääb tuleülesandele viide algsele, et mängus kehtiks ainult üks. */
  link: boolean;
}

// --- Mis punktis on ---

export const pointsOf = (points: CopyOpts['points']) => ORDER_POINTS.filter((x) => points === 'all' || points.includes(x.id));
export function pointFilled(b: Brief | undefined, points: CopyOpts['points']): boolean {
  if (!b) return false;
  return (points === 'all' && !!b.text.order) || pointsOf(points).some((x) => x.texts.some((k) => b.text[k])
    || ('tasks' in x && b.tasks.length > 0) || ('timeline' in x && b.timeline.length > 0) || ('fires' in x && (b.fires.length > 0 || !!b.drones?.length)));
}

// --- Kopeerimine: tagastab uue käsu, lisatud osade arvu ja selle, kas midagi jäi pikkuse tõttu välja ---

export function copyBrief(from: Brief, to: Brief, o: CopyOpts): { brief: Brief; added: number; cut: boolean } {
  const out: Brief = structuredClone(to), pts = pointsOf(o.points);
  let added = 0, cut = false;
  /** Lisab teksti vana alla; sama teksti teist korda ei lisata. */
  const join = (old: string, add: string, sep: string, max: number): string => {
    if (!add || `${sep}${old}${sep}`.includes(`${sep}${add}${sep}`)) return old;
    const s = old ? old + sep + add : add;
    if (s.length > max) { cut = true; return old; }
    added++;
    return s;
  };
  const text = (k: BriefText, add: string | undefined) => { if (add) out.text[k] = join(out.text[k] ?? '', add, '\n', briefMax(k)); };

  if (o.points === 'all') text('order', from.text.order);
  for (const p of pts) {
    for (const k of p.texts) text(k, from.text[k]);
    if ('tasks' in p) for (const x of from.tasks) {
      const id = o.unit(x.unit);
      if (!id) { text('concept', `${o.name(x.unit)}: ${[x.what, x.with, x.why, x.end].filter(Boolean).join('. ')}`); continue; }
      let mine = out.tasks.find((y) => y.unit === id);
      if (!mine) {
        if (out.tasks.length >= 200) { cut = true; continue; }
        out.tasks.push(mine = { unit: id, what: '', with: '', why: '', end: '' });
      }
      for (const k of ['what', 'with', 'why', 'end'] as const) mine[k] = join(mine[k], x[k], '; ', k === 'with' ? 300 : 500);
    }
    if ('timeline' in p) for (const x of from.timeline) {
      if (out.timeline.some((y) => y.start === x.start && y.end === x.end && y.text === x.text)) continue;
      if (out.timeline.length >= 200) { cut = true; continue; }
      out.timeline.push({ ...x, id: o.uid() }); added++;
    }
    if ('fires' in p) for (const x of from.drones ?? []) {
      const { id: _id, ...rest } = x;
      if (out.drones?.some(({ id: _y, ...y }) => Object.entries(y).every(([k, v]) => rest[k as 'pos'] === v))) continue;
      if ((out.drones?.length ?? 0) >= 60) { cut = true; continue; }
      (out.drones ??= []).push({ ...rest, id: o.uid() }); added++;
    }
    if ('fires' in p) for (const x of from.fires) {
      if (out.fires.some((y) => y.of === x.id || (y.name === x.name && y.to[0] === x.to[0] && y.to[1] === x.to[1]))) continue;
      if (out.fires.length >= 60) { cut = true; continue; }
      const { of: _of, ...rest } = structuredClone(x);
      out.fires.push({ ...rest, id: o.uid(), unit: o.unit(x.unit) ?? '', ...(o.link ? { of: x.id } : {}) }); added++;
    }
  }
  return { brief: out, added, cut };
}

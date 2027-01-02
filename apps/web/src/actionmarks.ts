/**
 * KIHT: FRONTEND (ainult kuvamine). Punased ringid ja märge seal, kus lahingus parajasti midagi toimub: laskmine, tule alla
 * sattumine ja kaudtuli. Kõik tuleb poole vaatest (SideView), mille server on juba udu järgi filtreerinud: siin ei arvata midagi juurde.
 */
import type { Feature } from 'geojson';
import { UNITS, type SideView } from '@tkm/engine';
import { t, type Key } from './i18n';

export type ActionKind = 'shoot' | 'lob' | 'hit' | 'blast' | 'heardFire' | 'heardBlast';
export interface Action { key: string; kind: ActionKind; x: number; y: number }
/** Märke järjekord, kui samas kohas toimub mitu asja. */
const ORDER: ActionKind[] = ['blast', 'hit', 'shoot', 'lob', 'heardFire', 'heardBlast'];
const heard = (k: ActionKind) => k === 'heardFire' || k === 'heardBlast';
/** Kuuldud koha ruut on 200 m: ring katab selle tervenisti, sest täpset kohta ei teata. */
export const HEARD_R = 142;

/** Mis poole vaate järgi praegu toimub. `sounds` = kas kasutaja tahab kuuldud vastast näha. */
export function actionsOf(v: SideView, sounds = true): Action[] {
  const out: Action[] = [], at = new Map(v.units.map((u) => [u.id, u])), hit = new Set(v.units.filter((u) => u.hit).map((u) => u.id));
  for (const s of v.shots) if (at.has(s.to)) hit.add(s.to);
  for (const u of v.units) {
    if (u.firing || u.fire) out.push({ key: `s${u.id}`, kind: UNITS[u.type].indirect ? 'lob' : 'shoot', x: u.x, y: u.y });
    if (hit.has(u.id)) out.push({ key: `h${u.id}`, kind: 'hit', x: u.x, y: u.y });
  }
  for (const b of v.blasts) if (!b.eta && (sounds || !b.heard)) out.push({ key: `b${b.x}/${b.y}`, kind: b.heard ? 'heardBlast' : 'blast', x: b.x, y: b.y });
  if (sounds) for (const s of v.sounds) if (s.kind === 'fire') out.push({ key: `f${s.x}/${s.y}`, kind: 'heardFire', x: s.x, y: s.y });
  return [...new Map(out.map((a) => [a.key, a])).values()];
}

/** Hoiab iga ringi veel `ms` alles, et üksikud lasud ei vilguks. Pausil jääb hetke pilt seisma. */
export class Linger {
  private seen = new Map<string, { a: Action; at: number }>();
  private t = 0;
  constructor(private ms = 2500) {}
  add(list: Action[], t: number, now: number, paused: boolean): Action[] {
    if (t < this.t) this.seen.clear();
    this.t = t;
    for (const a of list) this.seen.set(a.key, { a, at: now });
    if (!paused) for (const [k, x] of this.seen) if (now - x.at > this.ms) this.seen.delete(k);
    return [...this.seen.values()].map((x) => x.a);
  }
  clear() { this.seen.clear(); this.t = 0; }
}

export interface ActionMark { x: number; y: number; kinds: ActionKind[]; heard: boolean }
/** Lähestikku toimuv (kuni `near` meetrit) on üks ring ühe märkega; ainult kuuldu jääb eraldi. */
export function groupActions(list: Action[], near: number): ActionMark[] {
  const out: (ActionMark & { n: number })[] = [];
  for (const a of [...list].sort((p, q) => ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind))) {
    const h = heard(a.kind), g = out.find((m) => m.heard === h && Math.hypot(m.x - a.x, m.y - a.y) <= (h ? 1 : near));
    if (!g) { out.push({ x: a.x, y: a.y, kinds: [a.kind], heard: h, n: 1 }); continue; }
    if (!g.kinds.includes(a.kind)) g.kinds.push(a.kind);
  }
  return out.map(({ x, y, kinds, heard: h }) => ({ x, y, kinds, heard: h }));
}
export const actionText = (kinds: ActionKind[]) => kinds.map((k, i) => { const s = t(`act_${k}` as Key); return i ? s.toLowerCase() : s; }).join(' · ');

/** Ringi raadius pikslites suumi järgi: [suum, raadius]. Lähedalt katab ring terve jao rivi (umbes 20 m). */
export const RING: [number, number][] = [[11, 18], [14, 30], [16.8, 46], [17, 66], [18, 122], [19, 230], [20, 440]];
export function ringRadius(zoom: number): number {
  const i = RING.findIndex(([z]) => zoom < z);
  if (i === 0) return RING[0][1];
  if (i < 0) return RING.at(-1)![1];
  const [a, ra] = RING[i - 1], [b, rb] = RING[i];
  return ra + ((rb - ra) * (zoom - a)) / (b - a);
}
/** Märke kaugus ringi keskpunktist kirja suurustes (kiri on 13 px). */
const labelOffset = (zoom: number) => Math.round((ringRadius(zoom) / 13 + 0.4) * 100) / 100;

/** Ringid kaardile: nähtud koht on ekraanil püsiva suurusega ring, kuuldud koht katkendlik ring maastikul. */
export function actionFeatures(marks: ActionMark[], ll: (x: number, y: number) => [number, number], ringOf: (c: [number, number], r: number) => [number, number][], zoom: number): Feature[] {
  const off = labelOffset(zoom);
  return marks.flatMap((m): Feature[] => {
    const c = ll(m.x, m.y), text = actionText(m.kinds), ring = m.heard ? ringOf(c, HEARD_R) : null;
    return ring
      ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: ring }, properties: { heard: 1 } }, { type: 'Feature', geometry: { type: 'Point', coordinates: ll(m.x, m.y - HEARD_R) }, properties: { heard: 1, text, off: 0.4 } }]
      : [{ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { heard: 0, text, off } }];
  });
}

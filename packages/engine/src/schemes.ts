/**
 * KIHT: MÄNGUMOOTOR (puhas arvutus, ei andmebaasi ega ekraani).
 * Tüüpskeemid: kuidas komplekt (forces.ts) kaardile paigutub ja mis joonised juurde käivad. Kaks liiki:
 * taktikaline tegevus (rünnak, kaitse, varitsus …) ja administratiivne tegevus (rännak, koondumisala, puhkelaager).
 * Kaugused on mängu jaoks valitud lihtsustused, mitte õppematerjal (docs/vastane.md).
 * Uue skeemi lisamiseks lisa kirje massiivi SCHEMES. Kaugused on meetrites: fwd = ette, lat = kõrvale.
 */
import type { DigLevel, Roe } from './types.js';
import type { PackUnit } from './forces.js';

export type SchemeKey = 'attack' | 'defend' | 'ambush' | 'delay' | 'screen' | 'march' | 'assembly' | 'laager';
type P = [fwd: number, lat: number];
export interface SchemeUnit extends PackUnit { dig?: DigLevel; roe?: Roe; route?: P[] }
export interface SchemeGraphic { gtype: string; pts: P[]; named?: boolean }
export interface SchemeResult { units: SchemeUnit[]; graphics: SchemeGraphic[] }
export interface Scheme {
  key: SchemeKey;
  kind: 'tactical' | 'admin';
  et: string; en: string; aboutEt: string; aboutEn: string;
  /** Kuhu rivi vaatab: eesmärgi või vastase poole. */
  face: 'goal' | 'foe';
  /** `d` on kaugus eesmärgini. */
  build: (g: Groups, d: number) => SchemeResult;
}

// --- Komplekti jaotus: jaod (masin ja jalavägi koos), luure, toetus ja ülem ---

interface Squad { plt: number; units: PackUnit[] }
interface Groups { squads: Squad[]; plts: number[]; recon: PackUnit[]; support: PackUnit[]; command: PackUnit[] }
const RECON = ['brdm', 'rec'], SUPPORT = ['mor', 'mor81', 'nona', 'spg', 'mlrs'];
function groupsOf(pack: PackUnit[]): Groups {
  const squads = new Map<string, Squad>(), g: Groups = { squads: [], plts: [], recon: [], support: [], command: [] };
  for (const u of pack) {
    const path = u.org.split('.');
    if (RECON.includes(u.type)) g.recon.push(u);
    else if (SUPPORT.includes(u.type)) g.support.push(u);
    else if (path.length < 4) g.command.push(u);
    else { const s = squads.get(u.org) ?? { plt: +path[2], units: [] }; s.units.push(u); squads.set(u.org, s); }
  }
  g.squads = [...squads.values()];
  g.plts = [...new Set(g.squads.map((s) => s.plt))];
  return g;
}
/** Jagu ühte kohta: jalavägi ees, masin `back` meetrit taga. */
const put = (s: Squad, fwd: number, lat: number, back: number, x: Partial<SchemeUnit> = {}): SchemeUnit[] =>
  s.units.map((u) => (u.type === 'inf' ? { ...u, ...x, fwd, lat } : { ...u, ...(x.roe ? { roe: x.roe } : {}), ...(x.route ? { route: x.route } : {}), fwd: fwd - back, lat: lat + 20 }));
const spread = (i: number, n: number, gap: number) => (i - (n - 1) / 2) * gap;
const rear = (g: Groups): SchemeUnit[] => [...g.support, ...g.command];
const scouts = (g: Groups, fwd: number, gap = 500): SchemeUnit[] => g.recon.map((u, i) => ({ ...u, fwd, lat: spread(i, g.recon.length, gap), roe: 'return' }));
const ring = (r: number, n: number): P[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]);

// --- Skeemid ---

export const SCHEMES: Scheme[] = [
  {
    key: 'attack', kind: 'tactical', face: 'goal', et: 'Rünnak', en: 'Attack',
    aboutEt: 'Rühmad kõrvuti rivis, igal rünnakunool eesmärgi poole ja joon, kus jalavägi maha tuleb.', aboutEn: 'Platoons abreast, each with an attack arrow towards the objective and a dismount line.',
    build: (g, d) => {
      const to = Math.max(300, d), stop = Math.max(150, to - 400), first = g.squads.flatMap((s) => s.units);
      const mid = (p: number) => { const u = first.filter((x) => +x.org.split('.')[2] === p); return { fwd: Math.max(...u.map((x) => x.fwd)), lat: u.reduce((n, x) => n + x.lat, 0) / u.length }; };
      return { units: [...first, ...g.recon, ...rear(g)], graphics: [
        ...g.plts.map((p) => { const m = mid(p); return { gtype: 'attack', pts: [[m.fwd + 40, m.lat], [stop, m.lat * 0.7], [to, m.lat * 0.25]] as P[] }; }),
        { gtype: 'phase', pts: [[stop, -400], [stop, 400]] },
      ] };
    },
  },
  {
    key: 'defend', kind: 'tactical', face: 'foe', et: 'Kaitse', en: 'Defence',
    aboutEt: 'Jaod kaevikutes, kolmas rühm sügavuses, masinad taga, luure ees ja miiniväli rinde ees.', aboutEn: 'Squads in trenches, the third platoon in depth, vehicles behind, scouts forward and a minefield in front.',
    build: (g) => {
      const front = g.squads.filter((s) => s.plt < 3), depth = g.squads.filter((s) => s.plt >= 3), gap = 130, w = (front.length * gap) / 2;
      const row = (list: Squad[], fwd: number) => list.flatMap((s, i) => put(s, fwd, spread(i, list.length, gap), 60, { dig: 2 }));
      const trench = (list: Squad[], fwd: number) => g.plts.flatMap((p) => {
        const at = list.flatMap((s, i) => (s.plt === p ? [spread(i, list.length, gap)] : []));
        return at.length ? [{ gtype: 'trench', pts: [[fwd, at[0] - 45], [fwd + 12, (at[0] + at.at(-1)!) / 2], [fwd, at.at(-1)! + 45]] as P[] }] : [];
      });
      return { units: [...row(front, 0), ...row(depth, -350), ...scouts(g, 500), ...rear(g)], graphics: [
        ...trench(front, 0), ...trench(depth, -350), { gtype: 'minefield', pts: [[190, -w], [190, w], [240, w], [240, -w]] },
      ] };
    },
  },
  {
    key: 'ambush', kind: 'tactical', face: 'foe', et: 'Varitsus', en: 'Ambush',
    aboutEt: 'L-kuju: suurem osa rivis, väiksem osa küljel. Ainult vastutuli, kuni ülem tule vabaks annab.', aboutEn: 'L-shape: most of the force in line, the rest on the flank. Return fire only until the leader frees it.',
    build: (g) => {
      const n = Math.max(1, Math.ceil((g.squads.length * 2) / 3)), x: Partial<SchemeUnit> = { dig: 1, roe: 'return' };
      return { units: [
        ...g.squads.flatMap((s, i) => (i < n ? put(s, 0, spread(i, n, 80), 250, x) : put(s, 80 + (i - n) * 80, (n * 80) / 2 + 40, 330 + (i - n) * 40, x))),
        ...scouts(g, 450, 700), ...rear(g),
      ], graphics: [{ gtype: 't_ambush', pts: [[10, 0], [140, 0]] }] };
    },
  },
  {
    key: 'delay', kind: 'tactical', face: 'foe', et: 'Viivitus', en: 'Delay',
    aboutEt: 'Kaks joont vaheldumisi. Marsruut viib järgmisele joonele taha; käivita see siis, kui vastane surub.', aboutEn: 'Two alternating lines. The route leads back to the next line.',
    build: (g) => {
      const n = g.squads.length;
      return { units: [
        ...g.squads.flatMap((s, i) => { const fwd = i % 2 ? -400 : 0, lat = spread(i, n, 110); return put(s, fwd, lat, 50, { dig: 1, route: [[fwd - 800, lat]] }); }),
        ...scouts(g, 400), ...rear(g).map((u) => ({ ...u, fwd: Math.min(u.fwd, -1200) })),
      ], graphics: [...[60, -340, -740].map((f) => ({ gtype: 'phase', pts: [[f, -n * 60], [f, n * 60]] as P[] })), { gtype: 't_delay', pts: [[0, 0], [-700, 0]] }] };
    },
  },
  {
    key: 'screen', kind: 'tactical', face: 'foe', et: 'Varjestus ja luure', en: 'Screen and reconnaissance',
    aboutEt: 'Jaod hõredalt laial rindel vaatlemas, luure ees. Ainult vastutuli.', aboutEn: 'Squads thinly on a wide front observing, scouts forward. Return fire only.',
    build: (g) => ({ units: [...g.squads.flatMap((s, i) => put(s, 0, spread(i, g.squads.length, 250), 80, { dig: 1, roe: 'return' })), ...scouts(g, 600, 900), ...rear(g)],
      graphics: [{ gtype: 't_screen', pts: [[120, -g.squads.length * 110], [120, g.squads.length * 110]] }] }),
  },
  {
    key: 'march', kind: 'admin', face: 'goal', et: 'Rännak', en: 'March',
    aboutEt: 'Kolonn: luure ees, siis ülem, jaod ja toetus lõpus. Marsruut eesmärgi suunas on ette antud.', aboutEn: 'Column: scouts ahead, then the leader, squads and support at the rear. A route towards the objective is set.',
    build: (g, d) => {
      const end = Math.max(300, d - 600), col: SchemeUnit[] = [];
      let at = 0;
      const go = (u: PackUnit, lat = 0) => col.push({ ...u, fwd: at, lat, roe: 'return', route: [[Math.max(at + 100, end + at), lat]] });
      for (const u of g.command) { go(u); at -= 60; }
      for (const s of g.squads) { for (const u of s.units) go(u, u.type === 'inf' ? 15 : 0); at -= 60; }
      for (const u of g.support) { go(u); at -= 60; }
      const lead: SchemeUnit[] = g.recon.map((u, i) => ({ ...u, fwd: 500 + i * 80, lat: 0, roe: 'return', route: [[end + 500 + i * 80, 0]] }));
      return { units: [...lead, ...col], graphics: [{ gtype: 'axis', pts: [[60, 0], [end, 0]], named: true }] };
    },
  },
  {
    key: 'assembly', kind: 'admin', face: 'foe', et: 'Koondumisala', en: 'Assembly area',
    aboutEt: 'Rühmad hajutatult kolmnurgas, toetus keskel, luure valves. Sobib lähteks enne rännakut või rünnakut.', aboutEn: 'Platoons dispersed in a triangle, support in the centre, scouts on guard. A start point before a march or an attack.',
    build: (g) => {
      const one = g.plts.length < 2, c: P[] = one ? [[0, 0]] : [[220, 0], [-130, -220], [-130, 220]];
      const count = new Map<number, number>();
      return { units: [
        ...g.squads.flatMap((s) => { const k = count.get(s.plt) ?? 0; count.set(s.plt, k + 1); const p = c[g.plts.indexOf(s.plt)] ?? [0, 0], q = ring(70, 3)[k % 3]; return put(s, p[0] + q[0], p[1] + q[1], 25, { roe: 'return' }); }),
        ...rear(g).map((u, i, l) => ({ ...u, fwd: one ? -150 : -20, lat: spread(i, l.length, 45) })), ...scouts(g, 550),
      ], graphics: [{ gtype: 'area', pts: ring(one ? 230 : 400, 12), named: true }] };
    },
  },
  {
    key: 'laager', kind: 'admin', face: 'foe', et: 'Puhkelaager', en: 'Rest halt',
    aboutEt: 'Ringkaitse: jaod ringis kergelt kaevunud, masinad ja toetus sees. Puhkuseks, hoolduseks ja täienduseks.', aboutEn: 'All-round defence: squads dug in on a circle, vehicles and support inside. For rest, maintenance and resupply.',
    build: (g) => {
      const n = g.squads.length, r = 70 + n * 14, at = ring(r, n), inner = ring(r - 45, n);
      return { units: [
        ...g.squads.flatMap((s, i) => s.units.map((u): SchemeUnit => (u.type === 'inf' ? { ...u, fwd: at[i][0], lat: at[i][1], dig: 1, roe: 'return' } : { ...u, fwd: inner[i][0], lat: inner[i][1], roe: 'return' }))),
        ...rear(g).map((u, i, l) => ({ ...u, fwd: 0, lat: spread(i, l.length, 25) })), ...scouts(g, 450),
      ], graphics: [{ gtype: 'area', pts: ring(r + 50, 12), named: true }] };
    },
  },
];
export const schemeOf = (key: unknown) => SCHEMES.find((s) => s.key === key);
export const applyScheme = (s: Scheme, pack: PackUnit[], d: number): SchemeResult => s.build(groupsOf(pack), d);

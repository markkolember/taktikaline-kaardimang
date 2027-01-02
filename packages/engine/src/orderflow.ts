import { SOLVE_MAKE, SOLVE_TELL, briefEmpty, emptyBrief, parseBrief, type BriefText } from './brief.js';
import { ORG_KINDS, commandNode, superiorOf, type OrgNode, type Role } from './org.js';
import type { Brief } from './types.js';

/**
 * Käsk liigub ülemalt otsestele alluvatele. Igal ülemal on oma käsk (D), mis on poole plaani sees tema üksuse nime all.
 * Alluv näeb osas B oma otsese ülema käsku. Mängus kehtib poole ühine käsk, kus on kõigi ülemate käsud koos.
 */
export interface PostOrder { brief: Brief; /** Sama käsk mängu koordinaatides; ainult serveris. */ local?: Brief; /** Salvestus, millega see viimati muutus. */ at: number }
/** Üksuse id -> tema ülema käsk. Võti '' on käsk ajast, kui poolel oli üks ühine käsk ja kirjutaja ametikohta ei teatud. */
export type PostOrders = Record<string, PostOrder>;

/** Kelle nime all rolli käsk hoitakse: ülemal tema üksus, tavalisel võitlejal tema enda koht. */
export const postOf = (org: OrgNode[], role: Role | null): string | null => (role?.kind === 'side' ? commandNode(org, role)?.id ?? role.node : null);

export function parseOrders(raw: unknown): PostOrders | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return Object.fromEntries(Object.entries(raw).slice(0, 400).map(([k, x]: [string, any]) => [k.slice(0, 64), { brief: parseBrief(x?.brief), ...(x?.local ? { local: parseBrief(x.local) } : {}), at: Number(x?.at) || 0 }]));
}

/** Mida alluv ülema käsust näeb: lahenduskäik ja ülema enda B on ülema töö ja alla ei lähe. */
export function handedDown(b: Brief): Brief {
  const { up: _up, emu: _emu, by: _by, ...x } = b, solve: readonly string[] = [...SOLVE_MAKE, ...SOLVE_TELL];
  return { ...x, text: Object.fromEntries(Object.entries(b.text).filter(([k]) => !solve.includes(k))) };
}
/** Otsese ülema käsk; puudub, kui ülem ei ole veel midagi kirjutanud. */
export function orderFor(orders: PostOrders | undefined, org: OrgNode[], role: Role | null): PostOrder | null {
  const n = superiorOf(org, role), x = n && orders?.[n.id];
  if (!x) return null;
  const brief = handedDown(x.brief);
  return briefEmpty(brief) ? null : { brief, at: x.at };
}
/** Minu enda käsk. Vana ühine käsk on ees seni, kuni ülem on enda oma salvestanud. */
export const ownOrder = (d: { orders?: PostOrders; brief?: unknown }, post: string | null): Brief | undefined =>
  (d.orders ? (post !== null && d.orders[post] || d.orders[''])?.brief : d.brief as Brief | undefined);

/** Poole ühine käsk mängu, mängu juhi ja arhiivi jaoks: kõrgem ülem ees, mitme ülema tekstil on ees üksuse nimi. */
export function jointOrder(orders: PostOrders, org: OrgNode[], key: 'brief' | 'local' = 'brief'): Brief {
  const unit = new Map(org.map((n) => [n.id, n])), rank = (id: string) => { const n = unit.get(id); return n ? ORG_KINDS.indexOf(n.kind) : ORG_KINDS.length; };
  const all = Object.entries(orders).flatMap(([id, x]) => { const b = x[key] ?? x.brief; return briefEmpty(b) ? [] : [{ id, b }]; });
  const real = all.filter((x) => x.id), list = (real.length ? real : all).sort((a, b) => rank(a.id) - rank(b.id) || (unit.get(a.id)?.sort ?? 0) - (unit.get(b.id)?.sort ?? 0) || (a.id < b.id ? -1 : 1));
  if (list.length < 2) { const { emu: _emu, ...b } = list[0]?.b ?? emptyBrief(); return b; }
  const texts = (of: (b: Brief) => Brief['text'] | undefined) => {
    const out: Brief['text'] = {};
    for (const k of new Set(list.flatMap((x) => Object.keys(of(x.b) ?? {}))) as Set<BriefText>) {
      const said = new Map<string, string>();
      for (const x of list) { const v = of(x.b)?.[k]; if (v && !said.has(v)) said.set(v, unit.get(x.id)?.name ?? ''); }
      out[k] = [...said].map(([v, n]) => (said.size > 1 && n ? `${n}: ${v}` : v)).join('\n');
    }
    return out;
  };
  const once = <T,>(rows: T[], same: (x: T) => string) => [...new Map(rows.map((x) => [same(x), x])).values()];
  const up = texts((b) => b.up?.text), drones = once(list.flatMap((x) => x.b.drones ?? []), (x) => x.id);
  return {
    text: texts((b) => b.text), tasks: once(list.flatMap((x) => x.b.tasks), (x) => JSON.stringify(x)), fires: once(list.flatMap((x) => x.b.fires), (x) => x.id), timeline: once(list.flatMap((x) => x.b.timeline), (x) => x.id),
    ...(drones.length ? { drones } : {}), ...(Object.keys(up).length ? { up: { by: list.find((x) => x.b.up)!.b.up!.by, text: up } } : {}),
  };
}

/** Kirjutab ühe ülema käsu poole plaani; teiste ülemate käsud jäävad nii, nagu serveris on. */
export function putOrder(was: { data?: any; part?: any } | null | undefined, post: string, own: { brief: unknown; local: unknown }, at: number): PostOrders {
  // plaan ajast, kui poolel oli üks ühine käsk: see jääb alles, sest kirjutajat ei teata
  const old = parseOrders(was?.data?.orders) ?? (was && !briefEmpty(parseBrief(was.data?.brief)) ? { '': { brief: parseBrief(was.data.brief), local: parseBrief(was.part?.brief), at: 0 } } : {});
  const brief = parseBrief(own.brief), same = old[post] && JSON.stringify(old[post].brief) === JSON.stringify(brief);
  // salvestus, kus oma käsk ei muutunud, ei tee sellest alluvatele uut käsku
  return { ...old, [post]: { brief, local: parseBrief(own.local), at: same ? old[post].at : at } };
}
/** Poole plaan brauserile: mängu koordinaatides koopiat seal vaja ei ole. */
export const openOrders = (data: any) => (data?.orders ? { ...data, orders: Object.fromEntries(Object.entries(data.orders as PostOrders).map(([k, { local: _local, ...x }]) => [k, x])) } : data);

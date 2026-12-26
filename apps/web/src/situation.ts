/**
 * KIHT: FRONTEND. Punkt „1. Olukord“: vastase ja omade positsioonid noole taga. Planeerimisel saab siit kasutamata üksusi kaardile panna,
 * üksuse reservi viia ja ajutiselt teise ülema alla anda; mängu ajal näeb positsioone ja saab allutada. Siin on ainult loendid ja
 * uute märkide koostamine, klõpsud ühendab main.ts. Reserv ja allutus salvestuvad plaani märgi juurde (reserve, att).
 */
import { ORG_KINDS, chain, type OrgKind, type OrgNode, type Side } from '@tkm/engine';
import { t } from './i18n';
import { entry } from './symbols';
import { uid, type LngLat, type SymbolFeature } from './plan';

type Esc = (s: unknown) => string;
export interface SitRow { id: string; name: string; sub?: string; on?: boolean; /** Märki tohib reservi viia ja allutada. */ can?: boolean }
/** Koht kaardile panemiseks: reservis märk või struktuuri üksus, mida kaardil veel ei ole. */
export interface SitSpare { key: string; name: string; sub: string; depth: number }

// --- Struktuuri üksused, mida kaardil ega reservis ei ole ---

/** `used` on märkide struktuurikohad. Üksus on vaba, kui tema all on vähemalt üks kasutamata jagu. */
export function spareNodes(org: OrgNode[], side: Side, used: (string | undefined)[]): { free: Set<string>; list: SitSpare[] } {
  const taken = new Set(used.flatMap((id) => chain(org, id))), free = new Set(org.filter((n) => n.side === side && n.kind === 'sqd' && !taken.has(n.id)).map((n) => n.id));
  const count = new Map<string, number>();
  for (const id of free) for (const up of chain(org, id)) count.set(up, (count.get(up) ?? 0) + 1);
  const list: SitSpare[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of org.filter((x) => x.side === side && x.parent === parent && count.has(x.id)).sort((a, b) => a.sort - b.sort)) {
      // tervet pataljoni või brigaadi ühe klõpsuga kaardile ei panda, need on ainult pealkirjad
      list.push({ key: ['coy', 'plt', 'sqd'].includes(n.kind) ? `n:${n.id}` : '', name: n.name, sub: n.kind === 'sqd' ? '' : `${count.get(n.id)} × ${t('k_sqd').toLowerCase()}`, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return { free, list };
}

/** Märgid valitud üksuse kõigile kasutamata jagudele: rühma jaod kõrvuti, rühmad üksteise taga. */
export function nodeSymbols(org: OrgNode[], free: Set<string>, node: string, side: Side, layer: string, at: LngLat): SymbolFeature[] {
  const by = new Map(org.map((n) => [n.id, n])), e = entry('inf'), squads = org.filter((n) => free.has(n.id) && chain(org, n.id).includes(node));
  const rows = [...new Set(squads.map((n) => n.parent))], kx = 111320 * Math.cos((at[1] * Math.PI) / 180), S = 160;
  // number struktuuri nimest ("2. rühm" -> 2); kui numbrit pole, jääb nimi ise
  const no = (n: OrgNode | undefined) => n?.name.match(/^\d+/)?.[0] ?? n?.name ?? '';
  const above = (n: OrgNode, k: OrgKind) => chain(org, n.id).map((id) => by.get(id)!).find((x) => x.kind === k);
  return squads.map((n) => {
    const row = rows.indexOf(n.parent), mates = squads.filter((x) => x.parent === n.parent), i = mates.indexOf(n) - (mates.length - 1) / 2;
    return {
      id: uid(), kind: 'symbol', layer, key: 'inf', aff: side === 'b' ? 'F' : 'H', echelon: e.echelon ?? 'B', hq: false,
      pos: [at[0] + (i * S) / kx, at[1] - (row * S) / 110540], designation: [above(n, 'coy'), above(n, 'plt'), n].filter(Boolean).map((x) => no(x!)).join('-').slice(0, 30),
      higher: '', info: '', roster: [...(e.roster ?? [])], route: [], roe: 'free', org: n.id,
    };
  });
}

// --- Vorm: kaks rida noolega, avatud real positsioonid ja kasutamata üksused ---

export interface SitSide { side: Side; label: string; open: boolean; map: SitRow[]; reserve: SitRow[]; spare: SitSpare[]; /** Millist kasutamata üksust kaardile oodatakse. */ placing: string; help?: string }

export function sitSidesHtml(list: SitSide[], esc: Esc): string {
  return list.map((s) => {
    const row = (x: SitRow, act: string) => `<div class="srow"><button data-sitgo="${esc(x.id)}" class="${x.on ? 'on' : ''}"><span class="u"><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>${act}</div>`;
    const place = (key: string) => `<button data-sitput="${esc(key)}" data-side="${s.side}" class="act${s.placing === key ? ' on' : ''}">${esc(t(s.placing === key ? 'sitClick' : 'sitPut'))}</button>`;
    const body = !s.open ? '' : `<div class="sitbox">
      <h4>${esc(t('sitOnMap'))} (${s.map.length})</h4>${s.map.map((x) => row(x, x.can ? `<button data-sitres="${esc(x.id)}" class="act">${esc(t('sitToRes'))}</button>` : '')).join('') || `<p class="small">${esc(t('sitNone'))}</p>`}
      ${s.reserve.length ? `<h4>${esc(t('sitReserve'))} (${s.reserve.length})</h4>${s.reserve.map((x) => row(x, x.can ? place(`s:${x.id}`) : '')).join('')}` : ''}
      ${s.spare.length ? `<details><summary>${esc(t('sitSpare'))}</summary>${s.spare.map((x) => `<div class="srow" style="padding-left:${x.depth * 8}px"><span class="nm">${esc(x.name)} <small>${esc(x.sub)}</small></span>${x.key ? place(x.key) : ''}</div>`).join('')}</details>` : ''}
      ${s.help ? `<p class="small">${esc(s.help)}</p>` : ''}</div>`;
    return `<button data-sitside="${s.side}" class="sitside p-${s.side}" aria-expanded="${s.open}"><b>${esc(s.label)}</b><small>${s.map.length}</small><i>${s.open ? '▾' : '▸'}</i></button>${body}`;
  }).join('');
}

// --- Ajutine allutamine valitud üksusele või selle osale ---

export function attachHtml(o: { name: string; now?: string; nodes: { node: OrgNode; depth: number }[]; give: boolean; take: boolean }, esc: Esc): string {
  const opts = o.nodes.filter((x) => ORG_KINDS.indexOf(x.node.kind) >= 1).map(({ node, depth }) => `<option value="${esc(node.id)}" ${node.id === o.now ? 'selected' : ''}>${'\u00a0\u00a0'.repeat(depth)}${esc(node.name)}</option>`).join('');
  return `<div class="card"><b>${esc(t('attTitle'))}: ${esc(o.name)}</b>
    ${o.give ? `<select id="attTo" aria-label="${esc(t('attTo'))}"><option value="">${esc(t('attOwn'))}</option>${opts}</select>` : ''}
    ${o.take ? `<button data-attake>${esc(t('attTake'))}</button>` : ''}<p class="small">${esc(t('attHelp'))}</p></div>`;
}

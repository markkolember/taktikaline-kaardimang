/**
 * KIHT: FRONTEND (ainult tekst). Üksuse lühike nimi koos suurusega varitsuse märgi juurde: "3r 1 j" või "3r 1.1 pooljagu".
 * Number tuleb struktuurist (kelle alla märk kuulub); kui märk struktuuri ei kuulu, siis märgi enda tähisest ja suurusest.
 */
import { chain, type OrgKind, type OrgNode } from '@tkm/engine';
import type { SymbolFeature } from './plan';
import { t, type Key } from './i18n';

const num = (name: string) => name.match(/\d+(\.\d+)*/)?.[0] ?? name;
const SIZE: Record<string, Key> = { A: 'tag_team', B: 'tag_sqd', C: 'tag_half', D: 'tag_plt', E: 'tag_coy', F: 'tag_bn' };

export function unitTag(nodes: OrgNode[], f: SymbolFeature): string {
  const up = chain(nodes, f.org).map((id) => nodes.find((n) => n.id === id)!);
  const of = (k: OrgKind) => { const n = up.find((x) => x.kind === k); return n ? num(n.name) : ''; };
  const plt = of('plt'), sqd = of('sqd'), half = of('half'), pre = plt ? `${plt}${t('tag_plt')}` : '';
  if (half) return `${pre} ${/\./.test(half) ? half : `${sqd}.${half}`} ${t('tag_half')}`.trim();
  if (sqd) return `${pre} ${sqd} ${t('tag_sqd')}`.trim();
  // märk on rühma või kompanii all: jao number on märgi enda tähises
  const own = f.designation.trim(), size = SIZE[f.echelon] ? t(SIZE[f.echelon]) : '';
  const higher = pre || (f.higher.trim() && (/^\d+$/.test(f.higher.trim()) ? `${f.higher.trim()}${t('tag_plt')}` : f.higher.trim()));
  if (f.echelon === 'D' && plt) return pre;
  return [higher, own, size].filter(Boolean).join(' ');
}

const metres = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * 111000;

/** Kes varitseb: enne tööriista valitud üksus, muidu sama poole lähim (kuni 500 m). */
export function tagNear(nodes: OrgNode[], list: SymbolFeature[], at: number[], picked: string | null): string {
  const near = list.map((f) => ({ f, d: metres(at, f.pos) })).filter((x) => x.d <= 500).sort((a, b) => a.d - b.d);
  const hit = near.find((x) => x.f.id === picked) ?? near[0];
  return hit ? unitTag(nodes, hit.f) : '';
}

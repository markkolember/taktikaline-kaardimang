/**
 * KIHT: FRONTEND (ainult tekst). Märge, kelle käsk see on: mängijast 1 aste kõrgem ülem, näiteks 1. kompanii 3. rühma ülemal „1k kü“.
 * Märge jääb käsu ja kaardimärgi külge siis, kui see B osas tehakse, ega muutu, kui mängija hiljem teise ameti valib.
 */
import { superiorOf, type OrgKind, type OrgNode, type Role } from '@tkm/engine';
import { t, type Key } from './i18n';
import type { GraphicFeature } from './plan';
import { CTRL_SHORT, isCtrl, isObstacle } from './plan';
import { OB_SHORT } from './hardground';

type Esc = (s: unknown) => string;

/** Üksuse ülema lühend: number, taseme täht ja ülema lühend. Kui nimes numbrit ei ole, jääb nimi. */
export function leadTag(n: OrgNode): string {
  const no = /\d+(\.\d+)*/.exec(n.name)?.[0], k = n.kind as Exclude<OrgKind, 'pos'>;
  return `${no ? `${no}${t(`by1_${k}` as Key)}` : n.name} ${t(`by2_${k}` as Key)}`.slice(0, 40);
}
/** Rolli enda üksus kompaniist alates: 1. kompanii 3. rühma ülemal „1k 3r“. Tühi, kui ametikohta valitud ei ole. */
export function unitTag(org: OrgNode[], role: Role | null): string {
  if (role?.kind !== 'side') return '';
  const find = (id: string | null) => org.find((x) => x.id === id && x.side === role.side), out: string[] = [];
  let n = find(role.node);
  if (n?.kind === 'pos') n = find(n.parent);
  for (; n; n = find(n.parent)) {
    if ((n.kind === 'bn' || n.kind === 'bde') && out.length) break;
    const no = /\d+(\.\d+)*/.exec(n.name)?.[0];
    out.unshift(no ? `${no}${t(`by1_${n.kind}` as Key)}` : n.name);
  }
  return out.join(' ');
}
/** Valitud rolli ülema märge; tühi, kui roll on valimata, mängija on mängu juht või struktuuris kõrgemat üksust ei ole. */
export const higherTag = (org: OrgNode[], role: Role | null): string => { const n = superiorOf(org, role); return n ? leadTag(n) : ''; };

/** Rida B alguses. `self`: käsu kirjutas mängija ise, väärtus on siis selle käsu märge (võib olla tühi). */
export function higherHtml(org: OrgNode[], role: Role | null, self: string | undefined, esc: Esc, came?: string): string {
  const n = superiorOf(org, role), tag = self || (n ? leadTag(n) : '');
  const about = n && tag === leadTag(n) ? `${n.name}, ${t(`lead_${n.kind}` as Key).toLowerCase()}. ${t('byStep')}` : tag ? t('byStep') : t(role?.kind === 'side' ? 'byNone' : 'byLead');
  return `<p class="byline">${tag ? `<b class="bytag">${esc(tag)}</b>` : ''}<span>${esc(about)}</span></p>${self === undefined ? '' : `<p class="byline self"><span>${esc(t('bySelf'))}</span></p>`}${came ? `<p class="byline came"><span>${esc(t('byCame').replace('{t}', came))}</span></p>` : ''}`;
}

/** Joonise kiri kaardil koos märkega. */
export function tagged(g: GraphicFeature): GraphicFeature {
  if (!g.by) return g;
  const name = g.label || (isCtrl(g.gtype) ? CTRL_SHORT[g.gtype] : isObstacle(g.gtype) ? OB_SHORT[g.gtype] : '');
  return { ...g, label: [name, g.by].filter(Boolean).join(' · ') };
}

/**
 * KIHT: FRONTEND (ainult tekst). Kompanii taseme nimetus poole järgi: vastasel (VA) on see „kompanii/rood“, omadel „kompanii“.
 * Nimed andmebaasis ei muutu enne, kui admin struktuuri salvestab; ametikohtade nimesid (kompaniiülem) see ei puuduta.
 */
import type { OrgKind, OrgNode, Side } from '@tkm/engine';
import { t, type Key } from './i18n';
import { nameOf, type Aff } from './symbols';

/** Struktuuri taseme nimi, näiteks "Rühm" või punasel "Kompanii/rood". */
export const kindName = (kind: OrgKind, side?: Side | null) => t(kind === 'coy' && side === 'r' ? 'k_coy_r' : (`k_${kind}` as Key));

/** Tingmärgi suuruse nimi: vastase märgil on kompanii asemel kompanii/rood. */
export const echelonName = (e: { code: string; et: string; en: string }, aff: Aff) =>
  e.code === 'E' && aff === 'H' ? nameOf(e).replace(/^\S+/, t('k_coy_r')) : nameOf(e);

/** Kompaniide nimed struktuuris poole järgi: "1. kompanii" on punasel "1. kompanii/rood" ja sinisel tagasi "1. kompanii". */
export const roodNames = (nodes: OrgNode[]): OrgNode[] => nodes.map((n) => {
  if (n.kind !== 'coy') return n;
  const plain = n.name.replace(/(kompanii)\/rood/gi, '$1');
  const name = (n.side === 'r' ? plain.replace(/kompanii/i, '$&/rood') : plain).slice(0, 60);
  return name === n.name ? n : { ...n, name };
});

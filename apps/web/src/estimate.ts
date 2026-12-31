/**
 * KIHT: FRONTEND. Vastase üksused planeerimisel: millised on päris (mäng algab neist) ja millised ainult mängija oletus (`est`, menüü D1.1b).
 * Siin on reegel, keda valitud pool muuta ei tohi, ning üksuse menüü osa, mis ütleb, kumb see on, ja näitab hinnangut struktuuri kohta.
 */
import { chain, type OrgNode, type Side } from '@tkm/engine';
import { t } from './i18n';
import { info } from './help';
import type { Plan, PlanFeature, SymbolFeature } from './plan';
import { ECHELONS, type Aff } from './symbols';
import { echelonName } from './rood';

type Esc = (s: unknown) => string;
export const ownAff = (side: Side): Aff => (side === 'b' ? 'F' : 'H');
export const foeAff = (side: Side): Aff => (side === 'b' ? 'H' : 'F');

// --- Reegel: valitud pool ei muuda teise poole päris üksusi ega plaani ---

/** `side` on pool, kellena kasutaja planeerib; mängu juhil see puudub ja tema muudab mõlemat. Kontot (admin või mitte) siin ei vaadata. */
export function foeReal(p: Plan, f: PlanFeature, side: Side | null): boolean {
  if (!side || f.est) return false;
  // valmis mängus kaitsevad teise poole jooniseid kihid; enda plaanis on ka need teise poole omad
  return f.kind === 'symbol' ? f.aff === foeAff(side) : !p.op && f.color !== 'k' && f.color !== side;
}
/** Poole mängija pandud vastase üksus on alati tema oletus. */
export const estimated = (aff: Aff, side: Side | null): { est?: Side } => (side && aff === foeAff(side) ? { est: side } : {});

// --- Üksuse menüü: kas päris või oletatav ja minu hinnang struktuuri kohta ---

/** Rida märgi nime all. Oma üksusel seda ei ole; mängu juht näeb seda kõigil üksustel. */
export function realHtml(f: SymbolFeature, side: Side | null, esc: Esc): string {
  const by = f.up ? `<p class="estline"><span>${f.by ? `<b class="bytag">${esc(f.by)}</b> ` : ''}${esc(t('byMark'))}</span></p>` : '';
  if (f.up && !f.est) return by;
  if (f.est) {
    const text = side ? t('estUnit') : t(f.est === 'b' ? 'estOfBlue' : 'estOfRed');
    return `<p class="estline est"><i aria-hidden="true">?</i><span>${esc(text)}</span>${info('est.unit', text)}</p>${by}`;
  }
  if (side ? f.aff !== foeAff(side) : f.aff !== 'F' && f.aff !== 'H') return '';
  const text = t(side ? 'realFoe' : 'realUnit');
  return `<p class="estline"><span>${esc(text)}</span>${info(side ? 'est.foe' : 'est.real', text)}</p>`;
}

/** Minu hinnang: suurus, kelle koosseisu üksus kuulub, millised oletatavad üksused on tema all ja vaba tekst. */
export function estimateHtml(p: Plan, f: SymbolFeature, org: OrgNode[], can: boolean, esc: Esc): string {
  if (!f.est) return '';
  const dis = can ? '' : 'disabled', others = p.features.filter((x): x is SymbolFeature => x.kind === 'symbol' && x.est === f.est && x.id !== f.id);
  const under = f.designation ? others.filter((x) => x.higher === f.designation).map((x) => x.designation || '?') : [];
  const path = chain(org, f.org).map((id) => org.find((n) => n.id === id)?.name).filter(Boolean).join(' · ');
  return `<div class="estbox"><b>${esc(t('estMine'))}</b>
    <label class="f">${esc(t('echelon'))}<select data-est="echelon" ${dis}>${ECHELONS.map((x) => `<option value="${x.code}" ${x.code === f.echelon ? 'selected' : ''}>${esc(echelonName(x, f.aff))}</option>`).join('')}</select></label>
    <label class="f">${esc(t('estHigher'))}<input data-est="higher" maxlength="30" list="estHigher" value="${esc(f.higher)}" ${dis}></label>
    <datalist id="estHigher">${[...new Set(others.map((x) => x.designation).filter(Boolean))].map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>
    <label class="f">${esc(t('estWhy'))}<input data-est="info" maxlength="60" value="${esc(f.info)}" placeholder="${esc(t('estWhyPh'))}" ${dis}></label>
    ${path ? `<p class="small">${esc(t('estOrg'))}: ${esc(path)}</p>` : ''}${under.length ? `<p class="small">${esc(t('estUnder'))}: ${esc(under.join(', '))}</p>` : ''}</div>`;
}

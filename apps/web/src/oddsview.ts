/**
 * KIHT: FRONTEND. Jõudude suhte seaded: mitu korda peab ründaja olema kaevunud kaitsjast tugevam ja kui tugevalt see mõjub. Vorm on parema
 * serva osas R3 nii plaanis (plaani osa, läheb mänguga serverisse) kui ka pooleli mängus, kus seda muudab admin. Reegel ise on mängumootoris (packages/engine/src/odds.ts).
 */
import { ODDS_DEFAULTS, parseOdds, type Odds } from '@tkm/engine';
import { t } from './i18n';

type Esc = (s: unknown) => string;

export function oddsHtml(raw: Odds | undefined, esc: Esc, dis = ''): string {
  const o = raw ?? ODDS_DEFAULTS;
  return `<div class="odds"><div class="two">
    <label class="f">${esc(t('oddsNeed'))}<input type="number" data-odds="need" min="1" max="10" step="0.5" ${dis} value="${o.need}"></label>
    <label class="f">${esc(t('oddsEffect'))}<input type="number" data-odds="effect" min="0" max="200" step="25" ${dis} value="${o.effect}"></label></div>
    <p class="small">${esc(t('oddsHelp').replace('{n}', String(o.need)))}</p></div>`;
}

/** Muudetud väli: uued väärtused või null, kui muudeti midagi muud. Tühi lahter taastab vaikeväärtuse. */
export function oddsChange(el: HTMLElement, cur: Odds | undefined): Odds | null {
  const k = el.dataset.odds, v = (el as HTMLInputElement).value;
  return k ? parseOdds({ ...(cur ?? ODDS_DEFAULTS), [k]: v === '' ? undefined : Number(v) }) : null;
}

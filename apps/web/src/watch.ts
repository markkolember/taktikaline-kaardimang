import type { OrderEntry, Scenario } from '@tkm/engine';
import { orderText } from './aar';
import { t } from './i18n';
import { joinCodeHtml } from './newgame';

/**
 * Vaatleja: neljas roll Sinise, Punase ja mängu juhi kõrval. Ta näeb mõlema poole käske, tööriistu ja muudatusi, aga sekkuda ei saa
 * (keeld on serveris, apps/server/src/rooms.ts). Mängu pääseb ta eraldi koodiga, mille annab admin.
 */
type Esc = (s: unknown) => string;

/** Admini kast: kood ja link vaatlejale, tegemine ja tühistamine. `game` on mängu kood. */
export const watchBoxHtml = (game: string, watch: string | undefined, esc: Esc) => `<div class="watchbox"><h4>${esc(t('wtCode'))}</h4>
  ${watch ? joinCodeHtml(watch, esc) : ''}<p class="small">${esc(t(watch ? 'wtHave' : 'wtNone'))}</p>
  <div class="acts"><button data-wcode="${esc(game)}" data-on="${watch ? '' : '1'}">${esc(t(watch ? 'wtOff' : 'wtMake'))}</button></div></div>`;

/** Koodi küsimine rolli valikul. */
export const watchAskHtml = (esc: Esc) => `<h2>${esc(t('roleWatch'))}</h2><p>${esc(t('wtHelp'))}</p>
  <label for="wtIn">${esc(t('wtCode'))}</label><input id="wtIn" class="codein" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false">
  <p class="err" role="alert"></p><div class="ask"><button id="wtGo" class="on">${esc(t('wtGo'))}</button><button data-x>${esc(t('svBack'))}</button></div>`;

/** Mängijate käsud lahingus, uuem ees. */
export const actsHtml = (acts: OrderEntry[], sc: Scenario, clock: (sec: number) => string, esc: Esc) => acts.slice(-80).reverse()
  .map((x) => `<div class="card"><span class="small">${esc(clock(x.t))}</span> <b class="s-${x.side}">${esc(x.name)}</b> <span class="small">${esc(x.by)}</span><p>${esc(orderText(x, sc))}</p></div>`).join('') || `<p class="small">${esc(t('wtActsNone'))}</p>`;

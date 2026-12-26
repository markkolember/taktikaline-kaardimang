/**
 * KIHT: FRONTEND (ainult kuvamine). Kompass kaardi ülanurgas: põhja suund kaardi pöörde järgi ja 6400 tuhandiku (mil) skaala.
 * Sinine punktiirnool on valitud üksuse või võitleja vaatlussuund, must nool liikumissuund ja kollane joon kursori suund.
 * Klõps kompassil pöörab kaardi põhja poole.
 */
import { MILS } from '@tkm/engine';
import { t } from './i18n';

export interface CompassInfo {
  /** Kaardi pööre kraadides. */
  bearing: number;
  /** Vaatlus- ja liikumissuund tuhandikes, kui need on teada. */
  watch?: number;
  move?: number;
  /** Suund ja kaugus valitud üksusest kursorini. */
  cursor?: { mils: number; m: number };
}

const NS = 'http://www.w3.org/2000/svg';
const deg = (mils: number) => (mils * 360) / MILS;
export const milText = (m: number) => String(Math.round(m) % MILS).padStart(4, '0');

/** Skaala: kriips iga 100 mil järel, pikem iga 400 ja number (sadades) iga 800 järel. */
const dial = () => Array.from({ length: 64 }, (_, i) => {
  const big = i % 8 === 0, r = big ? 38 : i % 4 === 0 ? 41 : 44;
  return `<g transform="rotate(${deg(i * 100)})"><path d="M0-48V-${r}" stroke-width="${big ? 1.6 : 0.8}"/>${big && i ? `<text y="-29" transform="rotate(0)">${i}</text>` : ''}</g>`;
}).join('');

const needle = (cls: string, d: string) => `<g class="${cls}" hidden><path class="case" d="${d}"/><path d="${d}"/></g>`;

let el: HTMLElement | null = null;
/** Loob kompassi või uuendab seda. Skaala joonistatakse üks kord, hiljem muutuvad ainult nurgad ja tekst. */
export function renderCompass(host: HTMLElement, c: CompassInfo | null, north: () => void) {
  if (!c) { el?.remove(); el = null; return; }
  if (!el?.isConnected) {
    el = document.createElement('div');
    el.id = 'compass';
    el.innerHTML = `<button type="button"><svg viewBox="-50 -50 100 100" xmlns="${NS}" aria-hidden="true"><circle r="49"/><g class="rose"><g class="scale">${dial()}</g>
      <path class="n" d="M0-37L6-20L0-24L-6-20Z"/><text class="nt" y="-10"></text>
      ${needle('cur', 'M0 0V-46')}${needle('mov', 'M0 14V-31M-7-23L0-33L7-23')}${needle('wat', 'M0 14V-35M-5-28L0-36L5-28')}</g><circle class="hub" r="2.5"/></svg></button><div class="read"></div>`;
    el.querySelector('button')!.onclick = north;
    host.appendChild(el);
  }
  const btn = el.querySelector('button')!, name = t('compassH');
  if (btn.title !== name) { btn.title = name; btn.setAttribute('aria-label', name); el.querySelector('.nt')!.textContent = t('northLetter'); }
  el.querySelector('.rose')!.setAttribute('transform', `rotate(${(-c.bearing).toFixed(1)})`);
  for (const [k, v] of [['wat', c.watch], ['mov', c.move], ['cur', c.cursor?.mils]] as const) {
    const g = el.querySelector(`.${k}`)!;
    g.toggleAttribute('hidden', v === undefined);
    if (v !== undefined) g.setAttribute('transform', `rotate(${deg(v).toFixed(1)})`);
  }
  const line = (cls: string, label: string, v: string) => `<span class="${cls}">${label} <b>${v}</b></span>`;
  const html = (c.watch !== undefined ? line('w', t('cmpWatch'), milText(c.watch)) : '') + (c.move !== undefined ? line('m', t('cmpMove'), milText(c.move)) : '')
    + (c.cursor ? line('c', t('cmpCursor'), `${milText(c.cursor.mils)} · ${c.cursor.m} m`) : '');
  const read = el.querySelector<HTMLElement>('.read')!;
  if (read.innerHTML !== html) read.innerHTML = html;
}

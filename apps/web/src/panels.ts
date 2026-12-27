import { info } from './help';
import { codeHtml, sectionCode } from './labels';
import type { Settings } from './settings';

/**
 * Liugmenüü osad. Iga osa saab avada ja sulgeda ning kinnitada: kinnitatud osa jääb nähtavale ka siis,
 * kui kogu menüü on kinni. Valikud on seadetes (settings.ui), mis salvestuvad kasutaja kontole.
 */
export interface Section { id: string; title: string; body: string; /** Alammenüüd, mis avanevad ja sulguvad eraldi. */ kids?: Section[]; /** Lühike seis, mis on näha pealkirja all ainult siis, kui osa on suletud. */ note?: string; /** Kelle poole kohta seis käib: kiri on selle poole värvi. */ noteSide?: 'b' | 'r'; /** Päises nööpnõela kõrval olev kolmnurk, mis avab eraldi menüü. */ drop?: { label: string; html: string } }

const DROP = (open: boolean) => `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="${open ? 'M1 9L6 2l5 7z' : 'M1 3l5 7 5-7z'}" fill="currentColor"/></svg>`;
const PIN = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 1l5 5-2 .6-2.6 2.6.2 3.3-1.2 1.2L6.2 10.5 2 15l-1-1 4.5-4.2L2.3 6.6l1.2-1.2 3.3.2L9.4 3z" fill="currentColor"/></svg>';

/** Kas selle osa sees on mõni kinnitatud alammenüü: siis peab ka osa ise lahti olema. */
const holdsPin = (s: Section, pins: string[], pre: string): boolean => (s.kids ?? []).some((k) => pins.includes(pre + k.id) || holdsPin(k, pins, pre));
export const anyPin = (list: Section[], pins: string[], pre = '') => list.some((s) => pins.includes(pre + s.id) || holdsPin(s, pins, pre));

/** `pre` eristab mängu juhi teise (punase) menüü osade olekut: samad osad avanevad kummaski menüüs eraldi. */
export function sectionsHtml(list: Section[], ui: Settings['ui'], labels: { pin: string }, esc: (s: unknown) => string, pre = ''): string {
  return list.map((s) => {
    const key = pre + s.id, pin = ui.pins.includes(key), holds = !pin && holdsPin(s, ui.pins, pre), open = pin || holds || ui.open.includes(key), dropped = !!s.drop && ui.open.includes(`${key}.drop`);
    return `<section class="sec${open ? ' open' : ''}${pin ? ' pin' : ''}${holds ? ' haspin' : ''}" data-s="${s.id}"><header>
      <button class="sh" data-sec="${key}" aria-expanded="${open}">${codeHtml(sectionCode(s.id))}<span>${esc(s.title)}${s.note && !open ? `<small${s.noteSide ? ` class="t-${s.noteSide}"` : ''}>${esc(s.note)}</small>` : ''}</span></button>${info(`sec.${s.id}`, s.title)}
      ${s.drop ? `<button class="dropb${dropped ? ' on' : ''}" data-sec="${key}.drop" aria-expanded="${dropped}" title="${esc(s.drop.label)}" aria-label="${esc(s.drop.label)}">${DROP(dropped)}</button>` : ''}
      <button class="pinb${pin ? ' on' : ''}" data-pin="${key}" aria-pressed="${pin}" title="${esc(labels.pin)}" aria-label="${esc(labels.pin)}">${PIN}</button></header>
      ${dropped ? `<div class="drop">${s.drop!.html}</div>` : ''}
      ${open ? `<div class="sb">${s.body}${s.kids?.length ? `<div class="kids">${sectionsHtml(s.kids, ui, labels, esc, pre)}</div>` : ''}</div>` : ''}</section>`;
  }).join('');
}

/** Klõps osa pealkirjal või nööpnõelal. Tagastab, kas midagi muutus. */
export function panelClick(target: HTMLElement, ui: Settings['ui']): boolean {
  const b = target.closest<HTMLElement>('[data-sec],[data-pin]');
  if (!b) return false;
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  if (b.dataset.pin) {
    // kinnituse eemaldamisel jääb osa avatuks, et sisu ootamatult ei kaoks
    if (ui.pins.includes(b.dataset.pin) && !ui.open.includes(b.dataset.pin)) ui.open = [...ui.open, b.dataset.pin];
    ui.pins = flip(ui.pins, b.dataset.pin);
  } else if (!ui.pins.includes(b.dataset.sec!)) ui.open = flip(ui.open, b.dataset.sec!);
  return true;
}

import { info } from './help';
import type { Settings } from './settings';

/**
 * Liugmenüü osad. Iga osa saab avada ja sulgeda ning kinnitada: kinnitatud osa jääb nähtavale ka siis,
 * kui kogu menüü on kinni. Valikud on seadetes (settings.ui), mis salvestuvad kasutaja kontole.
 */
export interface Section { id: string; title: string; body: string }

const PIN = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 1l5 5-2 .6-2.6 2.6.2 3.3-1.2 1.2L6.2 10.5 2 15l-1-1 4.5-4.2L2.3 6.6l1.2-1.2 3.3.2L9.4 3z" fill="currentColor"/></svg>';

export function sectionsHtml(list: Section[], ui: Settings['ui'], labels: { pin: string }, esc: (s: unknown) => string): string {
  return list.map((s) => {
    const pin = ui.pins.includes(s.id), open = pin || ui.open.includes(s.id);
    return `<section class="sec${open ? ' open' : ''}${pin ? ' pin' : ''}"><header>
      <button class="sh" data-sec="${s.id}" aria-expanded="${open}">${esc(s.title)}</button>${info(`sec.${s.id}`)}
      <button class="pinb${pin ? ' on' : ''}" data-pin="${s.id}" aria-pressed="${pin}" title="${esc(labels.pin)}" aria-label="${esc(labels.pin)}">${PIN}</button></header>
      ${open ? `<div class="sb">${s.body}</div>` : ''}</section>`;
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

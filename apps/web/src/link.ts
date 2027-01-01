/**
 * KIHT: FRONTEND. Side halduse lehe (haldus.ts) ja kaardi (main.ts) vahel sama brauseri vahekaartides. Andmed on serveris;
 * siit käib ainult teade, et midagi muutus, ja soov kasutada lehte avatud plaanis. Kaardi pool kontrollib saadud väärtused üle.
 */
import type { EnemySheet, SheetKey, Side, Tactic } from '@tkm/engine';

/** Avatud kaardi vahekaart: plaani nimi, pooled, mille reegleid tohib muuta (tühi = mäng käib või plaan on lukus), ja millal seda viimati kasutati. */
export interface MapTab { id: string; plan: string; sides: Side[]; at: number }
export type LinkMsg = { act: 'who' } | ({ act: 'here' } & MapTab) | { act: 'saved' }
  | { act: 'use'; to: string; side: Side; key: SheetKey; sheet: EnemySheet } | { act: 'place'; to: string; side: Side; tactic: Tactic } | { act: 'done'; id: string; ok: boolean };

export interface Link { send: (m: LinkMsg) => void }
/** Vanas brauseris, kus vahekaardid omavahel rääkida ei saa, jääb leht tööle, ainult „Kasuta avatud plaanis“ kaarti ei leia. */
export function openLink(on: (m: LinkMsg) => void): Link {
  if (typeof BroadcastChannel === 'undefined') return { send: () => { /* */ } };
  const c = new BroadcastChannel('tkm-haldus');
  c.onmessage = (e) => on(e.data as LinkMsg);
  return { send: (m) => c.postMessage(m) };
}

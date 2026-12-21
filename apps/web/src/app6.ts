import { ms } from 'milsymbol-lite';
import { app6d } from 'milsymbol-app6d';
import catalog from './app6d-catalog.json';

/**
 * Kogu NATO APP-6D tingmärkide kataloog. Laetakse eraldi tükina (symbols.ts loadApp6),
 * et põhirakendus jääks väikeseks. Kataloogi teeb scripts/make-app6d-catalog.mjs.
 */
export interface App6Set { code: string; name: string; items: [string, string][]; mod1: [string, string][]; mod2: [string, string][] }
export const APP6_SETS = (catalog as unknown as { sets: App6Set[] }).sets;

let done = false;
export function register() {
  if (done) return;
  ms.addIcons(app6d);
  done = true;
}

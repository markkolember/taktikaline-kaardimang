import { ms } from 'milsymbol-lite';
import { app6d } from 'milsymbol-app6d';
import catalog from './app6d-catalog.json';

/**
 * Kogu NATO APP-6D tingmärkide kataloog. Laetakse eraldi tükina (symbols.ts loadApp6),
 * et põhirakendus jääks väikeseks. Kataloogi teeb scripts/make-app6d-catalog.mjs.
 */
export interface App6Set { code: string; name: string; items: [string, string][]; mod1: [string, string][]; mod2: [string, string][] }
export const APP6_SETS = (catalog as unknown as { sets: App6Set[] }).sets;

/** Väeliigid galerii jaoks: millised APP-6D komplektid kuhu kuuluvad. */
export const SERVICES = [
  { key: 'land', et: 'Maavägi', en: 'Land forces', sets: ['10', '15', '20', '27', '11'] },
  { key: 'air', et: 'Õhuvägi', en: 'Air forces', sets: ['01', '02', '05'] },
  { key: 'sea', et: 'Merevägi', en: 'Naval forces', sets: ['30', '35', '36'] },
  { key: 'other', et: 'Juhtimine ja tegevused', en: 'Control and activities', sets: ['25', '40'] },
] as const;
export type ServiceKey = (typeof SERVICES)[number]['key'];

export const SET_NAMES: Record<string, { et: string; en: string }> = {
  '10': { et: 'Maaüksused', en: 'Land units' },
  '11': { et: 'Tsiviilüksused ja -organisatsioonid', en: 'Civilian units and organisations' },
  '15': { et: 'Maavarustus ja relvad', en: 'Land equipment' },
  '20': { et: 'Rajatised', en: 'Installations' },
  '27': { et: 'Üksikvõitlejad', en: 'Dismounted individuals' },
  '01': { et: 'Õhusõidukid', en: 'Air' },
  '02': { et: 'Õhuraketid', en: 'Air missiles' },
  '05': { et: 'Kosmos', en: 'Space' },
  '30': { et: 'Pinnalaevad', en: 'Sea surface' },
  '35': { et: 'Allveelaevad', en: 'Sea subsurface' },
  '36': { et: 'Miinisõda', en: 'Mine warfare' },
  '25': { et: 'Juhtimismeetmed (punktid)', en: 'Control measures (points)' },
  '40': { et: 'Tegevused ja sündmused', en: 'Activities and events' },
};

let done = false;
export function register() {
  if (done) return;
  ms.addIcons(app6d);
  done = true;
}

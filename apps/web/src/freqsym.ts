/**
 * KIHT: FRONTEND. Tingmärkide galerii ülaosa: enamkasutatavad märgid, mis on all oma kohal ka alles.
 * Järjekord tuleb sellest, mida kasutaja on ise kaardile pannud (settings.used, kasutaja kontol); omad ja vastane on eraldi.
 * Kuni kasutust on vähe, täidab ülejäänud kohad algne valik.
 */
import type { Aff } from './symbols';

/** Märgi võti on põhivaliku märgi `key` või NATO märgi esimesed 8 numbrit (komplekt ja üksus, ilma modifikaatoriteta). */
export type Used = Record<'F' | 'H', Record<string, number>>;
export type FreqTab = 'main' | 'nato';

/** Kaks rida galerii kolmes veerus. */
export const FREQ_N = 6;
const START: Record<FreqTab, Record<'F' | 'H', string[]>> = {
  main: {
    F: ['inf', 'mechinf', 'recon', 'mortar81', 'engineer', 'medical'],
    H: ['inf', 'mtlb', 'bmd2', 'brdm', 'mortar', 'armor'],
  },
  nato: {
    F: ['10121100', '10121102', '10121300', '10130800', '10140700', '10161300'],
    H: ['10121100', '10121102', '10120500', '10121300', '10130800', '10130300'],
  },
};
const isNato = (id: string) => /^\d{8}$/.test(id);
const sideOf = (aff: Aff) => (aff === 'H' ? 'H' : 'F');

/** Kõige kasutatumad enne. Algse valiku märk on ühe kasutuse võrra ees, et üks juhuslik märk seda välja ei tõrjuks. */
export function frequent(used: Used, tab: FreqTab, aff: Aff, known: (id: string) => boolean): string[] {
  const n = used[sideOf(aff)], start = START[tab][sideOf(aff)];
  const score = (id: string) => (n[id] ?? 0) + (start.includes(id) ? 1 : 0);
  const ids = [...new Set([...start, ...Object.keys(n).filter((id) => isNato(id) === (tab === 'nato'))])];
  return ids.filter(known).sort((a, b) => score(b) - score(a)).slice(0, FREQ_N);
}

/** Märk pandi kaardile. Neutraalseid ja tundmatuid ei loeta. */
export function countUse(used: Used, id: string, aff: Aff) {
  if (aff === 'F' || aff === 'H') used[aff][id] = (used[aff][id] ?? 0) + 1;
}

/** Kontrollib brauserist või kontolt loetud loendurit. */
export function parseUsed(v: any): Used {
  const side = (x: unknown) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {})
    .filter(([k, n]) => /^\w{1,20}$/.test(k) && Number.isInteger(n) && (n as number) > 0).slice(0, 500)) as Record<string, number>;
  return { F: side(v?.F), H: side(v?.H) };
}

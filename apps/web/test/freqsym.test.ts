import { describe, expect, it } from 'vitest';
import { FREQ_N, countUse, frequent, parseUsed } from '../src/freqsym';
import { CATALOG } from '../src/symbols';
import { parseSettings } from '../src/settings';
import catalog from '../src/app6d-catalog.json';

const known = (id: string) => CATALOG.some((c) => c.key === id);
const sets = (catalog as unknown as { sets: { code: string; items: [string, string][] }[] }).sets;
const nato = (id: string) => !!sets.find((s) => s.code === id.slice(0, 2))?.items.some((i) => i[0] === id.slice(2));

describe('enamkasutatavad tingmärgid', () => {
  it('algne valik on olemas mõlemal poolel ja mõlemas kataloogis', () => {
    const u = parseUsed(null);
    for (const aff of ['F', 'H'] as const) {
      expect(frequent(u, 'main', aff, known)).toHaveLength(FREQ_N);
      expect(frequent(u, 'nato', aff, nato)).toHaveLength(FREQ_N);
    }
  });
  it('kasutus tõstab märgi ette, omad ja vastane on eraldi, üks juhuslik märk algset valikut ei tõrju', () => {
    const u = parseUsed(null), start = frequent(u, 'main', 'F', known);
    countUse(u, 'uav', 'F');
    expect(frequent(u, 'main', 'F', known)).toEqual(start);
    countUse(u, 'uav', 'F'); countUse(u, '10121500', 'F'); countUse(u, '10121500', 'F');
    expect(frequent(u, 'main', 'F', known)[0]).toBe('uav');
    expect(frequent(u, 'nato', 'F', nato)[0]).toBe('10121500');
    expect(frequent(u, 'main', 'H', known)).not.toContain('uav');
  });
  it('kontolt loetud vigane või vana seade ei riku midagi', () => {
    expect(parseUsed({ F: { inf: 3, cv90: -1, 'a b': 2, uav: 'x' }, H: 5 })).toEqual({ F: { inf: 3 }, H: {} });
    expect(parseSettings({ levels: [] }).used).toEqual({ F: {}, H: {} });
  });
});

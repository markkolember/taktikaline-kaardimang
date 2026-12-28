import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@tkm/engine';
import { reportLevel, reportText } from '../src/reports';

const ev = (code: GameEvent['code'], p: GameEvent['p']): GameEvent => ({ n: 1, t: 0, code, p });

describe('ettekande värv ja tekst', () => {
  // Mänguproov 28.12.2026: „Punane võttis eesmärgi“ oli sinisele roheline.
  it('eesmärgi võtmine on hea ainult võtjale, mängu juhile neutraalne', () => {
    const red = ev('captured', { side: 'r', name: 'OBJ' });
    expect([reportLevel(red, 'b'), reportLevel(red, 'r'), reportLevel(red, null)]).toEqual(['bad', 'good', 'info']);
  });
  it('taandumise ettekandes on põhjus', () => {
    const e = ev('fallBack', { unit: '1. jagu', why: 'hp', left: 2, of: 8 });
    expect(reportLevel(e, 'b')).toBe('bad');
    expect(reportText(e)).toBe('1. jagu: taandume algkohta, kaotused on liiga suured (rivis 2/8)');
    expect(reportText(ev('fallBack', { unit: '1. jagu', why: 'ammo', left: 8, of: 8 }))).toContain('laskemoon on lõppemas');
  });
});

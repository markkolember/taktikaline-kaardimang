import { describe, expect, it } from 'vitest';
import { decide } from '../src/draft';

describe('mustand brauseris ja serveris', () => {
  const tag = { rev: 5, mark: 'a' }, mine = (mark: string, empty = false) => ({ mark, empty });
  it('ilma vastuoluta saadetakse või võetakse ise', () => {
    expect(decide(mine('a'), null, null)).toBe('push');
    expect(decide(mine('a', true), null, null)).toBe('none');
    expect(decide(mine('a'), tag, { rev: 5, mark: 'a' })).toBe('none');
    expect(decide(mine('b'), tag, { rev: 5, mark: 'a' })).toBe('push');
    // siin muutmata, mujal muudetud
    expect(decide(mine('a'), tag, { rev: 6, mark: 'c' })).toBe('take');
    expect(decide(mine('x', true), null, { rev: 6, mark: 'c' })).toBe('take');
    expect(decide(mine('c'), tag, { rev: 6, mark: 'c' })).toBe('same');
  });
  it('kahes kohas muudetud mustandi kohta küsitakse', () => {
    expect(decide(mine('b'), tag, { rev: 6, mark: 'c' })).toBe('ask');
    // enne serveri mustandit tehtud töö, mille kohta märget ei ole
    expect(decide(mine('b'), null, { rev: 6, mark: 'c' })).toBe('ask');
  });
});

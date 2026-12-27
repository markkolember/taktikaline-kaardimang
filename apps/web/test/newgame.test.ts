import { describe, expect, it } from 'vitest';
import { arrangeList } from '../src/newgame';

describe('loendid looja järgi', () => {
  const list = [{ name: 'Kaitse 10', updated: 3, by: 'uku' }, { name: 'Kaitse 2', updated: 1, by: 'uku' }, { name: 'Rünnak', updated: 2, by: 'mina' }, { name: 'Alfa', updated: 4, by: 'ann' }];
  const names = (sort: 'by' | 'name' | 'new', hide: string[] = []) => arrangeList(list, { sort, hide }, 'mina').map((x) => x.name);
  it('järjestab looja, nime või aja järgi; enda omad on ees', () => {
    expect(names('by')).toEqual(['Rünnak', 'Alfa', 'Kaitse 2', 'Kaitse 10']);
    expect(names('name')).toEqual(['Alfa', 'Kaitse 2', 'Kaitse 10', 'Rünnak']);
    expect(names('new')).toEqual(['Alfa', 'Kaitse 10', 'Rünnak', 'Kaitse 2']);
  });
  it('peidetud looja omi ei näidata', () => { expect(names('by', ['uku'])).toEqual(['Rünnak', 'Alfa']); });
});

import { expect, it } from 'vitest';
import { sortGames } from '../src/gamelist';

it('mängude järjestus: uuemad, vanemad ja nime järgi', () => {
  const list = [{ name: 'Öö 10', at: 2 }, { name: 'Öö 9', at: 3 }, { name: 'Alt', at: 1 }], names = (s: 'new' | 'old' | 'name') => sortGames(list, s).map((x) => x.name);
  expect(names('new')).toEqual(['Öö 9', 'Öö 10', 'Alt']);
  expect(names('old')).toEqual(['Alt', 'Öö 10', 'Öö 9']);
  expect(names('name')).toEqual(['Alt', 'Öö 9', 'Öö 10']);
});

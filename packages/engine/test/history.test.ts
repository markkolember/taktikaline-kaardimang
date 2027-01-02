import { describe, expect, it } from 'vitest';
import { BRIEF_TEXTS, emptyBrief, marksOf, readPart, sameOrder, splitOrder } from '../src/index';

describe('käsk osadeks arhiivi jaoks', () => {
  it('iga käsu väli kuulub täpselt ühte osasse ja tuleb sealt muutmata tagasi', () => {
    const text = Object.fromEntries(BRIEF_TEXTS.map((k) => [k, `tekst ${k}`])), parts = splitOrder({ ...emptyBrief(), text, tasks: [{ unit: 'u', what: 'hoia', with: '', why: '', end: '' }] });
    const back = Object.values(parts).filter(Boolean).map((x) => readPart(x).brief);
    expect(back.flatMap((b) => Object.keys(b.text)).sort()).toEqual([...BRIEF_TEXTS].sort());
    expect(back.flatMap((b) => b.tasks)).toHaveLength(1);
    expect(splitOrder(emptyBrief()).sit).toBe('');
  });
  it('märkide ja väljade järjekord ega kiht ei ole muudatus', () => {
    const a = { id: 'a', kind: 'graphic', layer: 'x', gtype: 'area', color: 'b' }, b = { gtype: 'phase', color: 'b', id: 'b', layer: 'y', kind: 'graphic' };
    expect(splitOrder(null, [a, b]).map).toBe(splitOrder(null, [{ color: 'b', layer: 'z', gtype: 'phase', kind: 'graphic', id: 'b' }, a]).map);
  });
  it('mängija ise kirjutatud ülema käsk ja B märgid on poole käsu sees eraldi osad; ainult märke vahetus ei ole muudatus', () => {
    const marks = [{ id: 'd', kind: 'graphic', gtype: 'axis', color: 'b' }, { id: 'oma', kind: 'symbol', aff: 'F', up: true, by: '1k kü' }, { id: 'va', kind: 'symbol', aff: 'H', est: 'b', up: true, by: '1k kü' }];
    const of = (by: string) => splitOrder({ ...emptyBrief(), text: { pSit: 'MINU' }, up: { by, text: { pSit: 'ÜLEMA' } } }, marks, true), p = of('1k kü');
    expect(readPart(p['up:sit']).brief).toMatchObject({ by: '1k kü', text: { pSit: 'ÜLEMA' } }); expect(readPart(p.sit).brief.text).toEqual({ pSit: 'MINU' });
    expect([readPart(p.map).marks, readPart(p['up:map']).marks].map((l) => l.map((x) => x.id))).toEqual([['d'], ['oma', 'va']]);
    expect(sameOrder(p['up:sit'], of('2k kü')['up:sit'])).toBe(true); expect(sameOrder(p['up:sit'], p.sit)).toBe(false); expect(sameOrder(p.sit, '')).toBe(false);
  });
  it('kaardijoonised jagunevad poole ja tasandi järgi, päris üksused arhiivi ei lähe', () => {
    const g = (id: string, x: object) => ({ id, kind: 'graphic', gtype: 'area', color: 'b', ...x });
    const f = [g('minu', {}), g('ülem', { up: true }), g('punane', { color: 'r' }), g('hinnang', { color: 'r', est: 'b' }), { id: 'u', kind: 'symbol', aff: 'F' }, { id: 'va', kind: 'symbol', aff: 'H', est: 'b' }];
    const ids = (k: 'ab' | 'b' | 'r') => marksOf(f, k).map((x) => x.id);
    expect([ids('ab'), ids('b'), ids('r')]).toEqual([['ülem'], ['minu', 'hinnang', 'va'], ['punane']]);
  });
});

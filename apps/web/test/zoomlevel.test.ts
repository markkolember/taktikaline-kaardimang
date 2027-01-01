// Suumi näit ja tasemed suumi järgi (Markko 2027-01-01): terve Eesti vaates ei tohi näha olla jagusid.
import { describe, expect, it } from 'vitest';
import { heapUnits, mergeUnits, tiersAt } from '../src/aggregate';
import { DEFAULT_SETTINGS, manSize, parseSettings } from '../src/settings';
import { levelAt, xText, xToZoom, zoomToX } from '../src/zoomlevel';

const all = { sqd: true, plt: true, coy: true }, { from } = DEFAULT_SETTINGS;
describe('suumi näit', () => {
  it('x ja kaardi suum', () => {
    expect([7, 13, 14, 15, 16, xToZoom(3), 17, 19].map((z) => xText(zoomToX(z)))).toEqual(['0,004x', '0,25x', '0,5x', '1x', '2x', '3x', '4x', '16x']);
  });
  it('igal suumil oma tase, välja lülitatu jääb vahele', () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    expect([7, 13, 14, 15, 16, xToZoom(3), 17].map((z) => levelAt(s, z))).toEqual(['rel_coy', 'rel_coy', 'rel_plt', 'l_squad', 'l_half', 'l_team', 'l_ind']);
    s.levels[0].enabled = false; expect(levelAt(s, 17)).toBe('l_pair');
  });
});
describe('koondamine suumi järgi', () => {
  it('jagu, rühm, kompanii; linnukeseta taset ei ole', () => {
    expect(tiersAt(all, from, 7)).toEqual({ sqd: false, plt: false, coy: true });
    expect(tiersAt(all, from, 14)).toEqual({ sqd: false, plt: true, coy: true });
    expect(tiersAt(all, from, 15)).toEqual(all);
    expect(tiersAt({ ...all, sqd: false }, from, 15.5).sqd).toBe(false);
    // suurim valitud tase ei kao kaugel ära
    expect(tiersAt({ ...all, coy: false }, from, 7)).toEqual({ sqd: false, plt: true, coy: false });
    expect(tiersAt({ sqd: true, plt: false, coy: false }, from, 7).sqd).toBe(true);
  });
  it('kompaniita struktuuris koondub jagu rühmaks', () => {
    const org = [{ id: 'p', parent: null, kind: 'plt', name: 'R', side: 'b' }, { id: 'j', parent: 'p', kind: 'sqd', name: 'J', side: 'b' }] as any;
    const r = mergeUnits([{ id: '1', org: 'j', echelon: 'B', pos: [25, 58] }], { ...DEFAULT_SETTINGS.show, ...tiersAt(all, from, 7) }, org);
    expect([r.single.length, r.merged[0]?.tier]).toEqual([0, 'plt']);
  });
  it('struktuurita (nähtud vastane): lähestikku olevad koos, kaugel üksik eraldi', () => {
    const u = (id: string, x: number) => ({ id, echelon: 'B', pos: [x, 0] as [number, number] }), at = (p: [number, number]) => ({ x: p[0], y: p[1] });
    const r = heapUnits([u('a', 0), u('b', 10), u('c', 20), u('d', 500)], at, 'coy');
    expect(r.heaps.map((h) => [h.tier, h.members.map((m) => m.id)])).toEqual([['plt', ['a', 'b', 'c']]]); expect(r.single.map((x) => x.id)).toEqual(['d']);
    expect(heapUnits([0, 1, 2, 3, 4, 5].map((k) => u(`${k}`, k)), at, 'coy').heaps[0].tier).toBe('coy');
  });
});
it('üksikvõitleja ikoon kasvab, kui kasutaja teeb märgid suuremaks; seaded säilivad', () => {
  const s = structuredClone(DEFAULT_SETTINGS), was = manSize(s, 58.5, 17);
  s.symbolSize = 40; s.from.plt = 12; s.levels[0].rel = 1.5;
  expect(manSize(s, 58.5, 17)).toBeGreaterThan(was * 1.4);
  const p = parseSettings(JSON.parse(JSON.stringify(s))); expect([p.from.plt, p.levels[0].rel]).toEqual([12, 1.5]);
  const old = JSON.parse(JSON.stringify(s)); delete old.from; old.levels.forEach((l: any) => delete l.rel);
  expect([parseSettings(old).from, parseSettings(old).levels[0].rel]).toEqual([from, 1]);
});

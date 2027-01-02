import { afterEach, describe, expect, it, vi } from 'vitest';
import { Terrain, flatTerrain, type BBox } from '@tkm/engine';
import { bogUrl, markBogs, splitBogs } from '../src/bogs';
import { LEVEL_RGB, PASS_DEFAULT, parsePass, passPixels, passText } from '../src/passability';

/** Ühe lahtri kõige sagedasem värv (põhi) ja erinevate värvide arv. */
function cell(px: ReturnType<typeof passPixels>, n: number, scale: number) {
  const count = new Map<string, number>();
  for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) { const i = (y * px.width + n * scale + x) * 4, k = [...px.data.slice(i, i + 4)].join(); count.set(k, (count.get(k) ?? 0) + 1); }
  const main = [...count].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  return { rgb: main.slice(0, 3), alpha: main[3], colors: count.size };
}

describe('läbitavuse kiht', () => {
  const g = flatTerrain(125, 25); g.data.set([Terrain.water, Terrain.forest, Terrain.swamp, Terrain.bog, Terrain.open]);

  it('värv on liikuja järgi: mets on jalaväele läbitav, soomukile läbimatu', () => {
    const foot = passPixels(g, 'inf', PASS_DEFAULT.kinds, 24), tracks = passPixels(g, 'cv90', PASS_DEFAULT.kinds, 24);
    expect([0, 1, 2, 3].map((n) => cell(foot, n, 24).rgb)).toEqual([LEVEL_RGB.no, LEVEL_RGB.ok, LEVEL_RGB.slow, LEVEL_RGB.slow]);
    expect([0, 1, 2, 3].map((n) => cell(tracks, n, 24).rgb)).toEqual(Array(4).fill(LEVEL_RGB.no));
  });

  it('igal liigil on oma muster ja väljalülitatud liiki ei ole näha', () => {
    const px = passPixels(g, 'cv90', PASS_DEFAULT.kinds, 24);
    const pattern = (n: number) => { let s = ''; for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) s += px.data[(y * px.width + n * 24 + x) * 4 + 3] > 200 ? '#' : '.'; return s; };
    expect(new Set([0, 1, 2, 3].map(pattern)).size).toBe(4);
    expect([0, 1, 2, 3].every((n) => cell(px, n, 24).colors === 2)).toBe(true);
    const some = passPixels(g, 'cv90', ['wet'], 24);
    expect([0, 1, 2, 3, 4].map((n) => cell(some, n, 24).alpha > 0)).toEqual([false, false, true, true, false]);
  });

  it('väljaspool mänguala kuju ei värvita midagi', () => {
    const out = flatTerrain(50, 25); out.data.set([Terrain.outside, Terrain.water]);
    const px = passPixels(out, 'inf', ['road', 'water', 'forest', 'wet', 'other'], 24);
    expect([cell(px, 0, 24).alpha > 0, cell(px, 1, 24).alpha > 0]).toEqual([false, true]);
  });

  it('tekst ütleb taseme ja kiiruse', () => {
    expect([passText(g, 'inf', Terrain.open), passText(g, 'inf', Terrain.bog), passText(g, 'pasi', Terrain.forest)]).toEqual(['läbitav, 5 km/h', 'aeglane, 0,8 km/h', 'läbimatu']);
  });

  it('vigane või puuduv seade annab vaikevaliku', () => {
    expect(parsePass(undefined)).toEqual(PASS_DEFAULT);
    expect(parsePass({ on: true, who: 'jama', kinds: ['wet', 'x'] })).toMatchObject({ on: true, who: 'inf', kinds: ['wet'] });
  });
});

describe('raba eraldamine soost (ETAK)', () => {
  const bbox: BBox = [25, 58, 25.1, 58.1];
  const box = (w: number, s: number, e: number, n: number): [number, number][] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  const feature = (tyyp: number, ...rings: [number, number][][]) => ({ properties: { tyyp }, geometry: { type: 'Polygon', coordinates: rings } });
  const mire = () => flatTerrain(250, 250, 25, Terrain.swamp);
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('raba hulknurga lahtrid muutuvad, auk ja madalsoo jäävad sooks', () => {
    const g = mire();
    // lääne pool on raba, selle sees on auk; idas madalsoo
    expect(markBogs(bbox, g, { features: [feature(20, box(25, 58, 25.05, 58.1), box(25.01, 58.04, 25.03, 58.06)), feature(10, box(25.05, 58, 25.1, 58.1))] })).toBe(46);
    expect([g.data[0], g.data[4], g.data[5]]).toEqual([Terrain.bog, Terrain.bog, Terrain.swamp]);
    expect([g.data[4 * 10 + 1], g.data[4 * 10 + 2], g.data[4 * 10 + 3]]).toEqual([Terrain.swamp, Terrain.swamp, Terrain.bog]);
  });

  it('muud maastikku ei muudeta: tee ja vesi rabas jäävad', () => {
    const g = mire(); g.data[0] = Terrain.road; g.data[1] = Terrain.water; g.data[2] = Terrain.open;
    markBogs(bbox, g, { features: [feature(20, box(25, 58, 25.1, 58.1))] });
    expect([...g.data.slice(0, 4)]).toEqual([Terrain.road, Terrain.water, Terrain.open, Terrain.bog]);
  });

  it('päringu ala on ümardatud suuremaks ja koordinaatide järjekord on öeldud', () => {
    expect(new URL(bogUrl([25.633, 59.461, 25.668, 59.479])).searchParams.get('bbox')).toBe('25.62,59.46,25.68,59.48,EPSG:4326');
  });

  it('kui teenus ei vasta, jääb soo; ilma soota ei küsita', async () => {
    const ask = vi.fn().mockRejectedValue(new Error('võrk')); vi.stubGlobal('fetch', ask); vi.spyOn(console, 'warn').mockImplementation(() => {});
    const g = mire(); await splitBogs(bbox, g);
    expect(g.data.every((c) => c === Terrain.swamp)).toBe(true);
    await splitBogs(bbox, flatTerrain(250, 250));
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

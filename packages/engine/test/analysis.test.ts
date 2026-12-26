import { describe, expect, it } from 'vitest';
import { Terrain, clusters, dangerousMove, flatTerrain, keyTerrain, likelyMove, outline, type Known } from '../src/index.js';

const at = (type: Known['type'], x: number, y: number): Known => ({ type, x, y });

describe('olukorra analüüs', () => {
  it('tõenäoline tee on kiireim, ohtlikem kaldub sellest eemale varju', () => {
    const g = flatTerrain(6000, 4000, 25);
    // mets põhja pool varjab lähenemist, tee läheb otse
    for (let y = 60; y < 64; y++) for (let x = 40; x < 190; x++) g.data[y * g.w + x] = Terrain.forest;
    for (let x = 0; x < g.w; x++) g.data[80 * g.w + x] = Terrain.road;
    const foes = [at('bmd2', 5500, 2010), at('bmd2', 5550, 2050), at('inf', 5500, 3500)], own = [at('inf', 800, 2010), at('inf', 900, 2100)];
    const a = likelyMove(g, foes, own, [[800, 2010]]), b = dangerousMove(g, foes, own, [[800, 2010]]);
    expect(a.map((x) => x.main)).toEqual([true, false]);
    expect(Math.max(...a[0].pts.map((p) => Math.abs(p[1] - 2010)))).toBeLessThan(100);
    expect(Math.max(...b[0].pts.map((p) => Math.abs(p[1] - 2010)))).toBeGreaterThan(300);
    expect(b[0].min).toBeGreaterThanOrEqual(a[0].min);
    expect(a[0].pts.length).toBeLessThan(8);
  });
  it('ilma teadaoleva vastaseta ei arvata midagi', () => {
    expect(likelyMove(flatTerrain(1000, 1000, 25), [], [at('inf', 100, 100)], [])).toEqual([]);
    expect(dangerousMove(flatTerrain(1000, 1000, 25), [], [at('inf', 100, 100)], [])).toEqual([]);
  });
  it('leiab ülekäigu ja kitsa läbipääsu', () => {
    const g = flatTerrain(3000, 3000, 25);
    for (let y = 0; y < g.h; y++) for (let x = 58; x < 62; x++) g.data[y * g.w + x] = Terrain.water;
    for (let x = 0; x < g.w; x++) g.data[30 * g.w + x] = Terrain.road;
    for (let y = 60; y < 63; y++) for (let x = 0; x < 58; x++) if (x < 20 || x > 24) g.data[y * g.w + x] = Terrain.forest;
    const k = keyTerrain(g);
    expect(k.filter((p) => p.kind === 'crossing')).toHaveLength(1);
    expect(k.find((p) => p.kind === 'crossing')!.y).toBeCloseTo(762.5, 0);
    expect(k.filter((p) => p.kind === 'gap').some((p) => Math.abs(p.x - 560) < 80 && Math.abs(p.y - 1530) < 80)).toBe(true);
  });
  it('rühmitab lähestikku üksused ja lihtsustab joone', () => {
    expect(clusters([at('inf', 0, 0), at('inf', 500, 0), at('inf', 5000, 0)]).map((c) => c.units.length)).toEqual([2, 1]);
    expect(outline([[0, 0], [50, 5], [100, 0]], 20)).toEqual([[0, 0], [100, 0]]);
  });
});

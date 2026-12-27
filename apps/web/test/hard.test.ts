import { describe, expect, it } from 'vitest';
import { Terrain, flatTerrain } from '@tkm/engine';
import { graphicToGeoJSON } from '../src/geometry';
import { OB_SHORT, hardPixels } from '../src/hardground';
import { OB_AREAS, isArea, type GraphicFeature, type LngLat } from '../src/plan';

/** B5: raskesti läbitav maastik (veetõke, soo, raba). */
describe('raskesti läbitav maastik', () => {
  it('kiht värvib ainult vee ja soo lahtrid, samast ruudustikust mis mäng', () => {
    const g = flatTerrain(75, 25, 25);
    g.data.set([Terrain.water, Terrain.swamp, Terrain.forest]);
    const px = hardPixels(g), alpha = (cell: number) => px.data[(cell * 4 + 1) * 4 + 3];
    expect([alpha(0), alpha(1)].every((a) => a > 0)).toBe(true);
    expect(alpha(2)).toBe(0);
    expect(px.data[2]).toBeGreaterThan(px.data[0]);
  });

  it('käsitsi joonistatud alad on viirutatud ja nimega', () => {
    const coords: LngLat[] = [[25, 58.5], [25.02, 58.5], [25.02, 58.51]];
    for (const gtype of OB_AREAS) {
      expect(isArea(gtype)).toBe(true);
      const out = graphicToGeoJSON({ id: 'a', kind: 'graphic', layer: 'l', gtype, color: 'b', label: '', up: true, coords } as GraphicFeature);
      expect(out.some((x) => x.geometry.type === 'MultiLineString')).toBe(true);
      expect(out.find((x) => x.properties!.role === 'label')!.properties!.text).toBe(OB_SHORT[gtype]);
    }
  });
});

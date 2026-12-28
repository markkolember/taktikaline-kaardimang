import { describe, expect, it } from 'vitest';
import { bboxSize, type BBox } from '@tkm/engine';
import { areaHandles, boxOf, outside, stretch, tooSmall } from '../src/areabox';
import { emptyPlan, type LngLat, type SymbolFeature } from '../src/plan';
import { blankTerrain } from './blank';

const km = (b: BBox) => { const { width, height } = bboxSize(b); return [width / 1000, height / 1000]; };
describe('mänguala ristkülik', () => {
  it('kaks klõpsu annavad sama ala igas järjekorras', () => {
    const a: LngLat = [25, 58.5], c: LngLat = [25.08, 58.54], want = [25, 58.5, 25.08, 58.54];
    for (const [p, q] of [[a, c], [c, a], [[25, 58.54], [25.08, 58.5]]] as [LngLat, LngLat][]) boxOf(p, q).forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
  });
  it('liiga kaugele klõpsates jääb ala lubatud piiri ja esimese nurga juurde', () => {
    for (const lat of [57.6, 59.6]) for (const far of [[30, 65], [20, 50]] as LngLat[]) {
      const b = boxOf([25, lat], far), [w, h] = km(b);
      expect(Math.max(w, h)).toBeLessThanOrEqual(12); expect(Math.min(w, h)).toBeGreaterThan(11.7);
      expect(b).toContain(25); expect(b).toContain(lat);
    }
    expect(tooSmall(boxOf([25, 58.5], [25.0001, 58.5001]))).toBe(true);
  });
  it('venitades liigub ainult käepideme serv, piirid peavad', () => {
    const b = blankTerrain().bbox;
    expect(stretch(b, 'e', [25.1, 0])).toEqual([b[0], b[1], 25.1, b[3]]);
    expect(stretch(b, 'nw', [24.95, 58.56])).toEqual([24.95, b[1], b[2], 58.56]);
    // üle vastasserva ega üle 12 km ei lähe
    for (const [h, to] of [['w', [26, 58.5]], ['s', [25, 60]], ['ne', [20, 50]]] as [any, LngLat][]) { const n = stretch(b, h, to); expect(n[0]).toBeLessThan(n[2]); expect(n[1]).toBeLessThan(n[3]); expect(tooSmall(n)).toBe(false); }
    expect(Math.max(...km(stretch(b, 'se', [40, 40])))).toBeLessThanOrEqual(12);
    expect(areaHandles(b)).toHaveLength(8);
  });
  it('välja jäänud üksused loetakse kokku, reserv ja joonised mitte', () => {
    const at = (id: string, pos: LngLat, x = {}) => ({ id, kind: 'symbol', layer: 'l', key: 'infantry', aff: 'F', echelon: 'B', hq: false, pos, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free', ...x }) as unknown as SymbolFeature;
    const p = { ...emptyPlan(), area: blankTerrain(), features: [at('sees', [25.04, 58.52]), at('väljas', [25.2, 58.52]), at('reservis', [25.2, 58.52], { reserve: true })] };
    expect(outside(p).map((f) => f.id)).toEqual(['väljas']);
    expect(outside({ ...p, area: null })).toEqual([]);
  });
});

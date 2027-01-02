import { describe, expect, it } from 'vitest';
import { bboxSize, type BBox } from '@tkm/engine';
import { areaHandles, areaSize, boxOf, corners, dragArea, edgeAt, outside, settleArea, stretch, tooSmall, type Shape } from '../src/areabox';
import { keepShape } from '../src/group';
import { signature } from '../src/saved';
import { gameUnits, planFromScenario, scenarioFromPlan } from '../src/session';
import { emptyPlan, validatePlan, type LngLat, type SymbolFeature } from '../src/plan';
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
    expect(areaHandles({ bbox: b })).toHaveLength(8);
  });
  it('välja jäänud üksused loetakse kokku, reserv ja joonised mitte', () => {
    const at = (id: string, pos: LngLat, x = {}) => ({ id, kind: 'symbol', layer: 'l', key: 'infantry', aff: 'F', echelon: 'B', hq: false, pos, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free', ...x }) as unknown as SymbolFeature;
    const p = { ...emptyPlan(), area: blankTerrain(), features: [at('sees', [25.04, 58.52]), at('väljas', [25.2, 58.52]), at('reservis', [25.2, 58.52], { reserve: true })] };
    expect(outside(p).map((f) => f.id)).toEqual(['väljas']);
    expect(outside({ ...p, area: null })).toEqual([]);
  });
});

// Markko 2027-01-01: ala on ristkülik, aga serva keskelt haarates saab selle ebasümmeetriliseks tõmmata, nagu vastutusala.
describe('mänguala muudetud kujuga', () => {
  const area = blankTerrain(), b = area.bbox, rect: Shape = { bbox: b }, at = (x: number, y: number): LngLat => [b[0] + (b[2] - b[0]) * x, b[3] - (b[3] - b[1]) * y];
  const screen = (c: LngLat) => ({ x: ((c[0] - b[0]) / (b[2] - b[0])) * 1000, y: ((b[3] - c[1]) / (b[3] - b[1])) * 1000 });
  // parema serva keskkoht tõmmatud keskele: ala on nagu tagurpidi „C“ sälguga idas
  const notch = dragArea(rect, 'm1', at(1, 0.5), at(0.5, 0.5))!;
  it('serva keskelt tekib uus nurk, teised nurgad jäävad paigale', () => {
    expect(notch.bbox).toEqual(b);
    expect(notch.ring).toHaveLength(5); expect(notch.ring![2]).toEqual(at(0.5, 0.5));
    expect(corners(rect).every((c) => notch.ring!.some((p) => p.join() === c.join()))).toBe(true);
    // väljapoole tõmmates kasvab ka ümbritsev ristkülik
    const out = dragArea(rect, 'm1', at(1, 0.5), at(1.2, 0.5))!;
    expect(out.bbox[2]).toBeCloseTo(at(1.2, 0)[0], 9); expect(out.ring).toHaveLength(5);
    expect(areaHandles(notch)).toHaveLength(10);
    expect(areaSize(rect)).not.toContain('km²'); expect(areaSize(notch)).toMatch(/km².*|, \d+\.\d km²/);
  });
  it('ristkülik jääb nurgast ja servast venitades ristkülikuks, hulknurgal liigub ainult haaratud nurk või serv', () => {
    expect(dragArea(rect, 'v0', at(0, 0), at(0.2, 0.3))).toEqual({ bbox: stretch(b, 'nw', at(0.2, 0.3)) });
    expect(dragArea(rect, 'e1', at(1, 0.2), at(0.8, 0.9))).toEqual({ bbox: stretch(b, 'e', at(0.8, 0.9)) });
    const v = dragArea(notch, 'v0', at(0, 0), at(0.1, 0.1))!;
    expect(v.ring!.filter((p, i) => p.join() !== notch.ring![i].join())).toEqual([at(0.1, 0.1)]);
    const e = dragArea(notch, 'e4', at(0, 0.5), at(0.1, 0.5))!;
    expect(e.ring!.filter((p, i) => p.join() !== notch.ring![i].join())).toHaveLength(2);
    expect(edgeAt(rect, { x: 998, y: 200 }, screen, 6)).toBe('e1'); expect(edgeAt(rect, { x: 500, y: 500 }, screen, 6)).toBeNull();
  });
  it('iseennast lõikavat, liiga väikest ega üle 12 km ala ei teki', () => {
    expect(dragArea(notch, 'v2', at(0.5, 0.5), at(-0.5, 0.5))).toBeNull();
    for (const to of [[40, 58.52], [10, 58.52], [25.04, 70], [25.04, 40]] as LngLat[]) for (const h of ['m0', 'm1', 'm2', 'm3'] as const) { const s = dragArea(rect, h, at(0.5, 0.5), to); if (s) expect(Math.max(...km(s.bbox))).toBeLessThanOrEqual(12.01); }
  });
  it('sirgele tagasi lohistatud nurk kaob ja ala on jälle ristkülik', () => {
    const back = dragArea(notch, 'v2', at(0.5, 0.5), at(0.995, 0.5))!;
    expect(settleArea(back, 'v2', screen)).toEqual(rect);
    expect(settleArea(dragArea(rect, 'm1', at(1, 0.5), at(0.995, 0.5))!, 'm1', screen)).toEqual(rect);
    expect(settleArea(notch, 'm1', screen)).toBe(notch);
  });
  const unit = (id: string, aff: string, pos: LngLat) => ({ id, kind: 'symbol', layer: 'l', key: 'infantry', aff, echelon: 'B', hq: false, pos, designation: '', higher: '', info: '', roster: [], route: [], roe: 'free' }) as unknown as SymbolFeature;
  const plan = { ...emptyPlan(), area: { ...area, ring: notch.ring }, features: [unit('sees', 'F', at(0.2, 0.5)), unit('punane', 'H', at(0.9, 0.05)), unit('sälgus', 'H', at(0.9, 0.5))] };
  it('mängu lähevad üksused kuju, mitte ristküliku järgi; kuju läheb mängu ja tuleb plaani tagasi', () => {
    expect(outside(plan).map((f) => f.id)).toEqual(['sälgus']);
    expect(gameUnits(plan).map((x) => x.f.id)).toEqual(['sees', 'punane']);
    const sc = scenarioFromPlan(plan), again = planFromScenario(sc, null);
    expect(sc.ring).toHaveLength(5); expect(sc.terrain.ring).toEqual(sc.ring);
    again.area!.ring!.forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(notch.ring![i][k], 9)));
    // maastik salvestatakse tervena: kuju saab hiljem muuta ilma uuesti lugemata
    expect(again.area!.terrain).toEqual(area.terrain);
  });
  it('vana ristkülikuga plaan jääb samaks, kuju salvestub ja vigane kuju jääb ära', () => {
    const old = JSON.parse(JSON.stringify({ ...plan, area }));
    expect(validatePlan(old).area).toEqual(area); expect(scenarioFromPlan(validatePlan(old)).ring).toBeUndefined();
    expect(validatePlan(JSON.parse(JSON.stringify(plan))).area!.ring).toEqual(notch.ring);
    for (const ring of [[[25, 58.5]], 'x', [at(0, 0), at(1, 1), at(1, 0), at(0, 1)], [at(0, 0), at(5, 0), at(1, 1)]]) expect(validatePlan(JSON.parse(JSON.stringify({ ...plan, area: { ...area, ring } }))).area).toEqual(area);
    expect(signature({ ...plan, area })).not.toBe(signature(plan));
  });
  it('grupp peatub muudetud serva juures koos', () => {
    const ring: [number, number][] = [[0, 0], [1000, 0], [500, 500], [1000, 1000], [0, 1000]], list = [{ x: 100, y: 500 }, { x: 200, y: 500 }];
    const to = keepShape(list, [900, 500], { width: 1000, height: 1000, ring }).map(([, p]) => p);
    expect(to[1][0] - to[0][0]).toBeCloseTo(100, 6); expect(to[1][0]).toBeLessThanOrEqual(500); expect(to[1][0]).toBeGreaterThan(450);
    expect(keepShape(list, [900, 500], { width: 1000, height: 1000 })[1][1]).toEqual([950, 500]);
  });
});

import { describe, expect, it } from 'vitest';
import { defaultOrg } from '@tkm/engine';
import { keepShape, matesOf } from '../src/group';
import { inside, rect, type XY } from '../src/picker';

const area = { width: 5000, height: 5000 };

describe('mitu üksust korraga', () => {
  it('kaks kompaniid hoiavad liikudes paigutust, keskpunkt läheb klõpsatud kohta', () => {
    const list = [{ x: 500, y: 500 }, { x: 700, y: 1500 }, { x: 600, y: 2500 }];
    expect(keepShape(list, [2600, 2500], area).map(([, p]) => p)).toEqual([[2500, 1500], [2700, 2500], [2600, 3500]]);
  });
  it('mänguala servas peatub grupp koos', () => {
    const list = [{ x: 1000, y: 1000 }, { x: 1000, y: 3000 }];
    expect(keepShape(list, [4990, 4900], area).map(([, p]) => p)).toEqual([[4990, 3000], [4990, 5000]]);
  });
  it('sama rühm ja kompanii struktuuri järgi', () => {
    const org = defaultOrg(), units = ['b.1.1.1', 'b.1.1.2', 'b.1.2.1', 'b.2.1.1'].map((o) => ({ id: `u${o}`, org: o }));
    expect(matesOf(units, org, 'ub.1.1.1').map((m) => [m.node.id, m.ids.length])).toEqual([['b.1.1', 2], ['b.1', 3]]);
    expect(matesOf(units, org, 'ub.2.1.1')).toEqual([]);
  });
  it('kontuur võib olla nõgus ja ristküliku nurgad ükskõik mis järjekorras', () => {
    const horseshoe: XY[] = [[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]];
    expect([[5, 20], [15, 20], [25, 20], [15, 5]].map((p) => inside(p as XY, horseshoe))).toEqual([true, false, true, true]);
    expect(inside([5, 5], rect({ x: 10, y: 0 }, { x: 0, y: 10 }))).toBe(true);
  });
});

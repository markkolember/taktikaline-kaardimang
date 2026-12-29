import { describe, expect, it } from 'vitest';
import type { UnitView } from '@tkm/engine';
import { pushApart, type Box } from '../src/declutter';
import { ammoNote, supplyLines, supplyNote, supplyOf } from '../src/supply';

const overlaps = (list: Box[], d: [number, number][]) => list.flatMap((a, i) => list.slice(i + 1).map((b, k) => {
  const j = i + 1 + k, s = (a.size + b.size) / 2;
  return Math.abs(a.x + d[i][0] - b.x - d[j][0]) < s * 1.5 && Math.abs(a.y + d[i][1] - b.y - d[j][1]) < s;
})).filter(Boolean).length;

describe('kattuvad märgid lahingus', () => {
  // Markko 29.12.2026: „liiga seljas on üksused“
  it('jao vahega 8 px (40 m suumil 14) seisvad ja täpselt samas kohas märgid saab lahku', () => {
    const line = Array.from({ length: 9 }, (_, i) => ({ x: 400 + i * 8, y: 300 + (i % 2) * 3, size: 28 })), same = Array.from({ length: 6 }, () => ({ x: 100, y: 100, size: 28 }));
    for (const list of [line, same]) expect(overlaps(list, pushApart(list))).toBe(0);
  });
  it('üksi seisev märk ei nihku ja tulemus on alati sama', () => {
    const list = [{ x: 0, y: 0, size: 28 }, { x: 5, y: 0, size: 28 }, { x: 300, y: 0, size: 28 }];
    expect(pushApart(list)[2]).toEqual([0, 0]);
    expect(pushApart(list)).toEqual(pushApart(list));
  });
  it('märk ei lähe oma üksusest kaugemale kui neli märgi suurust', () => {
    const list = Array.from({ length: 80 }, (_, i) => ({ x: i % 5, y: i % 3, size: 28 }));
    expect(Math.max(...pushApart(list).map(([x, y]) => Math.hypot(x, y)))).toBeLessThanOrEqual(28 * 4 + 0.01);
  });
});

describe('laskemoon ja DOS', () => {
  const unit = (type: UnitView['type'], ammo: number, used: number, dos10: number) => ({ id: type, name: type, type, ammo, used, dos10 }) as UnitView;
  it('kaudtuli laskudes, otsetuli minutites, päevanorm relvastuse tabelist', () => {
    const mor = supplyOf({}, unit('mor81', 80, 20, 28));
    expect([mor.rounds, mor.have, mor.load, mor.used, mor.usedDos, mor.stock]).toEqual([true, 40, 50, 10, 0.2, 2.8]);
    expect(supplyOf({ arms: { mor81: { norm: 100 } } }, unit('mor81', 80, 20, 28)).usedDos).toBeCloseTo(0.1);
    const inf = supplyOf({}, unit('inf', 20, 80, 0));
    expect([inf.rounds, inf.load, inf.low]).toEqual([false, 15, true]);
    expect(supplyLines(inf).at(-1)).toContain('otsas');
  });
  it('hoiatus kaardil ja menüü lühike seis', () => {
    expect([ammoNote(100), ammoNote(undefined), ammoNote(20)]).toEqual(['', '', ' · LM 20%']);
    expect(supplyNote({}, [unit('mor81', 80, 20, 28), unit('inf', 20, 80, 0)])).toBe('Kulunud 1 DOS · vähe: 1');
  });
});

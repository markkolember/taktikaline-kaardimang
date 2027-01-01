// Oma kaardikile mõõtkavasse viimine kahe punktipaari järgi (Markko 2027-01-01).
import { describe, expect, it } from 'vitest';
import { corners, fit, meters, turn, type Px } from '../src/kilegeo';
import type { LngLat } from '../src/plan';
import { fromUtm } from '../src/mgrsgrid';

// „skaneering“: UTM-võrgu 10 x 10 km leht, 1 piksel = 5 m, lehte on skaneerides 7° pööratud
const A = (7 * Math.PI) / 180, E0 = 670000, N0 = 6500000;
const sheet = (x: number, y: number): Px => { const u = x / 5 + 300, v = (10000 - y) / 5 + 200; return [u * Math.cos(A) - v * Math.sin(A) + 400, u * Math.sin(A) + v * Math.cos(A)]; };
const ground = (x: number, y: number): LngLat => fromUtm(E0 + x, N0 + y, 35);

describe('kile paigutamine', () => {
  it('kaks punktipaari viivad terve lehe õigesse kohta, mõõtkavva ja pöördesse', () => {
    const px: [Px, Px] = [sheet(1000, 1000), sheet(9000, 8000)], at: [LngLat, LngLat] = [ground(1000, 1000), ground(9000, 8000)], f = fit(px, at)!;
    for (const [x, y] of [[1000, 1000], [9000, 8000], [0, 0], [10000, 0], [0, 10000], [5000, 5000]]) expect(meters(f(sheet(x, y)), ground(x, y)), `${x},${y}`).toBeLessThan(0.5);
    expect(turn(px, at)).toBeCloseTo(-7, 2); // lehe enda pööre võetakse tagasi
  });
  it('nurkade järjekord on kaardiallika oma ja sama punkt kaks korda ei sobi', () => {
    const c = corners(100, 50, [[0, 0], [100, 0]], [[25, 58.5], [25.1, 58.5]])!;
    expect(c[0][0]).toBeCloseTo(25, 6); expect(c[1][0]).toBeCloseTo(25.1, 6); expect(c[2][1]).toBeLessThan(c[1][1]); expect(c[3][0]).toBeCloseTo(25, 3);
    expect(fit([[5, 5], [5, 5]], [[25, 58], [26, 58]])).toBeNull();
  });
});

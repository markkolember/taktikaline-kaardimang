import { describe, expect, it } from 'vitest';
import { CLEAR, lightAt, moonPosition, parseDate, parseWeather, randomWeather, skyAt, sunPosition, utcOffset, type BBox } from '../src/index.js';

// --- Päike ja kuu: võrdlusväärtused on arvutatud astronoomiateegiga PyEphem (58,75 N, 25,25 E, kell UTC) ---
const bbox: BBox = [25, 58.5, 25.5, 59];
// kuupäev, tund, kuu suund, kõrgus, valgustatud osa, kasvav, päikese suund, kõrgus
const REF: [string, number, number, number, number, boolean, number, number][] = [
  ['2026-01-03', 20, 119.0, 45.1, 0.996, false, 309.0, -45.9],
  ['2026-03-20', 22, 331.9, -15.6, 0.046, true, 352.3, -30.9],
  ['2026-06-15', 1, 36.0, 2.3, 0.002, false, 36.3, -1.5],
  ['2026-09-26', 19, 126.1, 23.9, 0.999, false, 307.4, -21.8],
  ['2026-12-26', 16, 43.3, -5.4, 0.901, false, 253.4, -17.3],
  ['2026-12-15', 21, 262.3, -4.6, 0.367, true, 331.5, -52.2],
];
const at = (date: string, h: number) => ({ sc: { date, month: +date.slice(5, 7), bbox, startMin: 0 }, t: (h + utcOffset({ date })) * 3600 });

describe('päike ja kuu', () => {
  it.each(REF)('%s kell %i UTC vastab astronoomiateegile', (date, h, az, alt, lit, waxing, sunAz, sunAlt) => {
    const { sc, t } = at(date, h), m = moonPosition(sc, t), s = sunPosition(sc, t);
    expect(Math.abs(m.az - az)).toBeLessThan(1);
    expect(Math.abs(m.alt - alt)).toBeLessThan(1);
    expect(Math.abs(m.lit - lit)).toBeLessThan(0.02);
    expect(m.waxing).toBe(waxing);
    expect(Math.abs(s.az - sunAz)).toBeLessThan(2);
    expect(Math.abs(s.alt - sunAlt)).toBeLessThan(2);
  });

  it('päeval päike, öösel kuu; kell liigub päripäeva idast läände', () => {
    const sc = { month: 6, bbox, startMin: 6 * 60 };
    expect(skyAt(sc, 0).az).toBeLessThan(100);
    expect(Math.abs(skyAt(sc, 7.35 * 3600).az - 180)).toBeLessThan(5);
    expect(skyAt(sc, 14 * 3600).az).toBeGreaterThan(260);
    expect(skyAt(sc, 0).kind).toBe('sun');
    expect(skyAt({ ...sc, startMin: 0 }, 0).kind).toBe('moon');
  });

  it('kuupäev: suveaeg, vigane kuupäev ja vana plaan ainult kuuga', () => {
    expect([utcOffset({ date: '2026-03-28' }), utcOffset({ date: '2026-03-29' }), utcOffset({ date: '2026-10-24' }), utcOffset({ date: '2026-10-25' })]).toEqual([2, 3, 3, 2]);
    expect([parseDate('2026-02-30'), parseDate('x'), parseDate('2028-02-29')]).toEqual([undefined, undefined, '2028-02-29']);
    expect(lightAt({ month: 6, bbox, startMin: 0 }, 0)).toBe(lightAt({ month: 6, date: '2026-06-15', bbox, startMin: 0 }, 0));
  });
});

describe('pilvisus', () => {
  it('vana ilm ilma pilvisuseta on selge, sajuga on pilves', () => {
    const { cloud: _c, ...old } = CLEAR;
    expect(parseWeather(old).cloud).toBe(0);
    expect(parseWeather({ ...old, precip: 'rain', intensity: 3 }).cloud).toBe(100);
    expect(parseWeather({ ...CLEAR, precip: 'rain', intensity: 1, cloud: 0 }).cloud).toBe(50);
  });
  it('juhuslik pilvisus on 0–100 ja sajab ainult pilvisest taevast', () => {
    for (let s = 1; s < 200; s++) {
      const w = randomWeather(s, 7);
      expect(w.cloud).toBeGreaterThanOrEqual(w.precip === 'none' ? 0 : 75);
      expect(w.cloud).toBeLessThanOrEqual(100);
      // server saadab ilma JSON-ina: väärtused peavad jääma samaks (ka 0, mitte −0)
      const cold = randomWeather(s, 12);
      expect(JSON.parse(JSON.stringify(cold))).toEqual(cold);
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  Terrain, applyOrder, createGame, findPath, flatTerrain, parseScenario, serializeScenario, step,
  viewFor, visibleTo, type Scenario, type TerrainGrid,
} from '../src/index.js';

/** 5 x 3 km ala: keskel põhja-lõuna suunaline jõgi, lõunaosas sild, idaosas mets. */
function testTerrain(): TerrainGrid {
  const g = flatTerrain(5000, 3000, 25);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const i = y * g.w + x;
    if (x >= 98 && x <= 102 && y < 100) g.data[i] = Terrain.water;
    if (x > 140 && y < 60) g.data[i] = Terrain.forest;
  }
  return g;
}

function scenario(extra: Partial<Scenario> = {}): Scenario {
  return {
    id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000,
    terrain: testTerrain(), durationMin: 30, seed: 42,
    objectives: [{ id: 'o1', name: 'Sild', x: 2500, y: 2800, value: 10 }],
    units: [
      { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [] },
      { id: 'b2', side: 'b', type: 'mech', name: '2. jagu', x: 600, y: 700, route: [] },
      { id: 'r1', side: 'r', type: 'inf', name: '1. jagu', x: 4500, y: 500, route: [] },
      { id: 'r2', side: 'r', type: 'mor', name: 'Miinipildujad', x: 4600, y: 900, route: [] },
    ],
    ...extra,
  };
}

describe('teeotsing', () => {
  it('läheb jõest ümber silla kaudu', () => {
    const g = testTerrain();
    const p = findPath(g, 'inf', [500, 500], [4000, 500]);
    expect(p).not.toBeNull();
    const maxY = Math.max(...p!.map((q) => q[1]));
    expect(maxY).toBeGreaterThan(2500); // pidi minema lõunast ümber
    for (const [x, y] of p!) expect(g.data[Math.floor(y / 25) * g.w + Math.floor(x / 25)]).not.toBe(Terrain.water);
  });

  it('paat ei saa maale', () => {
    expect(findPath(testTerrain(), 'boat', [2500, 500], [500, 500])).toBeNull();
  });
});

describe('simulatsioon', () => {
  it('on deterministlik', () => {
    const run = () => {
      const g = createGame(scenario(), ['b', 'r']);
      for (let i = 0; i < 2400 && !g.over; i++) step(g);
      return JSON.stringify([g.t, g.units.map((u) => [u.id, u.x.toFixed(2), u.hp.toFixed(3)]), g.score, g.over]);
    };
    expect(run()).toBe(run());
  });

  it('üksus liigub käsu peale sihtkohta', () => {
    const g = createGame(scenario());
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [1500, 500] })).toBe(true);
    for (let i = 0; i < 2000; i++) step(g);
    const u = g.units.find((x) => x.id === 'b1')!;
    expect(Math.hypot(u.x - 1500, u.y - 500)).toBeLessThan(5);
  });

  it('ei luba juhtida vastase üksusi', () => {
    const g = createGame(scenario());
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'r1', to: [0, 0] })).toBe(false);
  });

  it('mets peidab üksuse', () => {
    const s = scenario({
      units: [
        { id: 'b1', side: 'b', type: 'inf', name: 'a', x: 3200, y: 1600, route: [] },
        { id: 'r1', side: 'r', type: 'inf', name: 'b', x: 3200, y: 2200, route: [] }, // lagedal, 600 m
        { id: 'r2', side: 'r', type: 'inf', name: 'c', x: 3800, y: 1400, route: [] }, // metsas, ~630 m
      ],
    });
    const g = createGame(s);
    const v = visibleTo(g, 'b');
    expect(v.has('r1')).toBe(true);
    expect(v.has('r2')).toBe(false);
  });

  it('suits peidab ja kontaktiettekanne läheb ainult oma poolele', () => {
    const s = scenario({
      units: [
        { id: 'b1', side: 'b', type: 'inf', name: 'a', x: 1000, y: 2000, route: [] },
        { id: 'r1', side: 'r', type: 'inf', name: 'b', x: 1500, y: 2000, route: [] },
      ],
    });
    const g = createGame(s);
    step(g);
    expect(g.events.some((e) => e.to === 'b' && e.text.startsWith('Kontakt'))).toBe(true);
    expect(viewFor(g, 'r').events.every((e) => !e.text.includes('(a)'))).toBe(true);
    expect(applyOrder(g, 'r', { kind: 'smoke', unitId: 'r1' })).toBe(true);
    expect(visibleTo(g, 'b').has('r1')).toBe(false);
  });

  it('udu: vaade ei näita nägemata vastast ega tema käske', () => {
    const g = createGame(scenario());
    applyOrder(g, 'r', { kind: 'move', unitId: 'r1', to: [4000, 2000] });
    const v = viewFor(g, 'b');
    expect(v.units.some((u) => u.side === 'r')).toBe(false);
    const vr = viewFor(g, 'r');
    expect(vr.units.find((u) => u.id === 'r1')!.path!.length).toBeGreaterThan(0);
  });

  it('kaks arvutivastast mängivad mängu lõpuni', () => {
    const g = createGame(scenario(), ['b', 'r']);
    let i = 0;
    while (!g.over && i++ < 30 * 60 * 2 + 10) step(g);
    expect(g.over).not.toBeNull();
    expect(g.events.length).toBeGreaterThan(0);
  });

  it('planeeritud marsruuti järgitakse', () => {
    const s = scenario();
    s.units[0].route = [[1000, 500], [1000, 1500]];
    const g = createGame(s);
    for (let i = 0; i < 4000; i++) step(g);
    const u = g.units.find((x) => x.id === 'b1')!;
    expect(Math.hypot(u.x - 1000, u.y - 1500)).toBeLessThan(5);
  });
});

describe('stsenaariumi fail', () => {
  it('salvestub ja loeb tagasi samana', () => {
    const s = scenario();
    const back = parseScenario(JSON.parse(JSON.stringify(serializeScenario(s))));
    expect(back.terrain.data).toEqual(s.terrain.data);
    expect(back.units).toHaveLength(4);
  });

  it('lükkab vigase faili tagasi', () => {
    expect(() => parseScenario({ version: 1 })).toThrow();
    const f = serializeScenario(scenario()) as any;
    f.units[0].type = 'tank';
    expect(() => parseScenario(f)).toThrow();
  });
});

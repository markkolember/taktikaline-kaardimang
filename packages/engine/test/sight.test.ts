import { describe, expect, it } from 'vitest';
import {
  CLEAR, HIDDEN, SEEN, SPOTTED, Terrain, blockedBy, createGame, decodeTerrain, elevSize, encodeTerrain, flatTerrain, heightAt, lineOfSight, parseGame,
  parseScenario, serializeGame, serializeScenario, sightline, viewshed, visibleTo, type Scenario, type TerrainGrid,
} from '../src/index.js';

/** 3 x 2 km lage ala, kõrgus arvutatakse punkti järgi. */
function land(height: (x: number, y: number) => number): TerrainGrid {
  const g = flatTerrain(3000, 2000, 25), { ew, eh } = elevSize(g);
  return { ...g, elev: Float32Array.from({ length: ew * eh }, (_, i) => height((i % ew) * 50, Math.floor(i / ew) * 50)) };
}
const ridge = (top: number) => land((x) => Math.max(0, top - Math.abs(x - 1000) / 10));
const forest = (g: TerrainGrid, x0: number, x1: number) => { for (let i = 0; i < g.data.length; i++) { const x = (i % g.w) * g.cell; if (x >= x0 && x < x1) g.data[i] = Terrain.forest; } return g; };

const duel = (terrain: TerrainGrid): Scenario => ({
  id: 's', name: 'Hari', bbox: [25, 59, 25.05, 59.018], width: 3000, height: 2000, terrain, durationMin: 30, seed: 1, objectives: [], startMin: 720, month: 6,
  units: [{ id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 750, y: 1000, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'V', x: 1250, y: 1000, route: [] }],
});

describe('maapinna kõrgus ja nähtavus', () => {
  it('kõrgused säilivad salvestamisel ja vahepealne kõrgus on sujuv', () => {
    const g = land((x, y) => 40 + 30 * Math.sin(x / 300) + y / 100), back = decodeTerrain(JSON.parse(JSON.stringify(encodeTerrain(g))));
    expect(Math.max(...back.elev!.map((v, i) => Math.abs(v - g.elev![i])))).toBeLessThanOrEqual(0.126);
    expect(heightAt(ridge(20), 1025, 500)).toBeCloseTo(17.5);
    expect(encodeTerrain(g).elev!.length).toBeLessThan(6000);
  });
  it('vigane kõrguste tekst ei tekita viga ja vana plaan on tasane', () => {
    const e = encodeTerrain(ridge(20));
    expect(decodeTerrain({ ...e, elev: e.elev!.slice(0, 40) }).elev!.every(Number.isFinite)).toBe(true);
    expect(decodeTerrain({ ...e, elev: undefined }).elev).toBeUndefined();
    expect(heightAt(flatTerrain(1000, 1000), 500, 500)).toBe(0);
  });
  it('kõrgused jõuavad stsenaariumi ja pooleli mängu faili', () => {
    const s = parseScenario(JSON.parse(JSON.stringify(serializeScenario(duel(ridge(20))))));
    expect(heightAt(s.terrain, 1000, 1000)).toBeCloseTo(20);
    expect(heightAt(parseGame(JSON.parse(JSON.stringify(serializeGame(createGame(s))))).scenario.terrain, 1000, 1000)).toBeCloseTo(20);
  });
  it('mäeharja taga olevat vastast ei nähta, harja otsast nähakse', () => {
    expect(visibleTo(createGame(duel(land(() => 0))), 'b').has('r1')).toBe(true);
    expect(visibleTo(createGame(duel(ridge(20))), 'b').has('r1')).toBe(false);
    const top = duel(ridge(20));
    top.units[0].x = 1000;
    expect(visibleTo(createGame(top), 'b').has('r1')).toBe(true);
    expect(blockedBy(ridge(20), 750, 1000, 1250, 1000)).toBe('ground');
  });
  it('kõrgelt näeb üle metsa, madalalt mitte', () => {
    const low = forest(land(() => 0), 900, 1200), high = forest(land((x) => (x < 550 ? 60 : 0)), 900, 1200);
    expect(blockedBy(low, 500, 1000, 2500, 1000)).toBe('forest');
    expect(lineOfSight(high, 500, 1000, 2500, 1000)).toBe(true);
  });
  it('nähtavus on vastastikune', () => {
    const g = forest(land((x, y) => 25 * Math.sin(x / 170) * Math.cos(y / 210) + 30), 1400, 1500);
    for (let i = 0; i < 300; i++) {
      const a = [(i * 97) % 3000, (i * 61) % 2000], b = [(i * 211) % 3000, (i * 157) % 2000];
      expect(lineOfSight(g, a[0], a[1], b[0], b[1])).toBe(lineOfSight(g, b[0], b[1], a[0], a[1]));
    }
  });
});

describe('mida siit näeb', () => {
  it('kaardi vaade ütleb sama, mida mäng: roheline ruut on see, kus paigal vastast nähakse', () => {
    const g = forest(land((x, y) => 12 * Math.sin(x / 200) * Math.cos(y / 260) + 20), 1300, 1500);
    const v = viewshed(g, 750, 1000, 1500, { vision: 700, light: 1, weather: CLEAR });
    const seen = new Set<number>();
    for (let k = 0; k < v.data.length; k += 7) {
      if (v.data[k] === 255) continue;
      const x = (v.cx + (k % v.w) + 0.5) * 25, y = (v.cy + Math.floor(k / v.w) + 0.5) * 25, d = duel(g);
      d.units[1].x = x; d.units[1].y = y;
      expect(visibleTo(createGame(d), 'b').has('r1')).toBe(v.data[k] === SPOTTED);
      seen.add(v.data[k]);
    }
    expect([...seen].sort()).toEqual([HIDDEN, SEEN, SPOTTED]);
  });
  it('suits varjab vaate', () => {
    const v = viewshed(land(() => 0), 750, 1000, 600, { vision: 700, light: 1, weather: CLEAR, smokes: [{ x: 950, y: 1000, r: 90 }] });
    const at = (x: number, y: number) => v.data[(Math.floor(y / 25) - v.cy) * v.w + Math.floor(x / 25) - v.cx];
    expect(at(1200, 1000)).toBe(HIDDEN);
    expect(at(400, 1000)).toBe(SPOTTED);
  });
  it('suuna lause: kaugus ja mis vaate sulgeb', () => {
    const E = Math.PI / 2;
    expect(sightline(ridge(20), 700, 1000, E, 2000).by).toBe('ground');
    const f = sightline(forest(land(() => 0), 1000, 1500), 700, 1000, E, 2000);
    expect(f.by).toBe('forest');
    expect(f.d).toBeGreaterThanOrEqual(375); expect(f.d).toBeLessThanOrEqual(425);
    expect(sightline(land(() => 0), 700, 1000, -E, 2000).by).toBe('edge');
    expect(sightline(land(() => 0), 700, 1000, E, 1000)).toEqual({ d: 1000, by: null });
  });
});

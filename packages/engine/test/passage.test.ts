import { describe, expect, it } from 'vitest';
import {
  CONCEAL, COVER, GROUNDS, TERRAIN_NAMES, Terrain, UNITS, UNIT_TYPES, canEnter, decodeTerrain, encodeTerrain, findPath, flatTerrain, footCost, groundOf, passageOn, withGo,
} from '../src/index.js';

/** Läbitavuse kaart peab ütlema sama, mida mäng liikumisel teeb. */
describe('maastiku läbitavus', () => {
  const all = Object.values(Terrain).filter((c) => c !== Terrain.outside);

  it('läbimatu on täpselt see, kuhu üksus mängus ei pääse', () => {
    for (const type of UNIT_TYPES) for (const c of all) {
      expect(passageOn({}, type, c).level === 'no', `${type} ${c}`).toBe(!canEnter(type, c));
      // riba sellest maastikust keset lagedat (paadil vett): teeotsing leiab üle pääsu ainult siis, kui kaart ütleb, et pääseb
      const base = type === 'boat' ? Terrain.water : Terrain.open, g = flatTerrain(500, 250, 25, base);
      for (let y = 0; y < g.h; y++) g.data[y * g.w + 10] = c;
      expect(findPath(g, type, [50, 120], [450, 120]) !== null, `${type} ${c}`).toBe(passageOn(g, type, c).level !== 'no');
    }
  });

  it('kiirus on üksuse kiirus sellel maastikul ja aeglane on alla 60%', () => {
    expect(passageOn({}, 'inf', Terrain.open)).toEqual({ level: 'ok', kmh: expect.closeTo(5.04) });
    expect(passageOn({}, 'inf', Terrain.swamp)).toEqual({ level: 'slow', kmh: expect.closeTo(2.268) });
    expect(passageOn({}, 'sisu', Terrain.open).level).toBe('slow');
    expect(passageOn({}, 'cv90', Terrain.town).level).toBe('ok');
  });

  it('halduses muudetud läbivus kehtib ka kaardil, soo väärtus kehtib rabale', () => {
    const g = withGo(flatTerrain(100, 100), { cv90: { forest: 30, swamp: 20 } });
    expect([Terrain.forest, Terrain.swamp, Terrain.bog].map((c) => passageOn(g, 'cv90', c).level)).toEqual(['slow', 'slow', 'slow']);
  });

  it('raba käitub mängus nagu soo, aga on eraldi liik', () => {
    for (const type of UNIT_TYPES) expect(UNITS[type].terrainSpeed[Terrain.bog]).toBe(UNITS[type].terrainSpeed[Terrain.swamp]);
    expect([COVER[Terrain.bog], CONCEAL[Terrain.bog]]).toEqual([COVER[Terrain.swamp], CONCEAL[Terrain.swamp]]);
    for (const fast of [true, false]) expect(footCost(flatTerrain(25, 25, 25, Terrain.bog), fast)[0]).toBe(footCost(flatTerrain(25, 25, 25, Terrain.swamp), fast)[0]);
    const g = flatTerrain(50, 25); g.data.set([Terrain.bog, Terrain.swamp]);
    expect([...decodeTerrain(encodeTerrain(g)).data]).toEqual([Terrain.bog, Terrain.swamp]);
  });

  it('igal klassil on nimi ja liik', () => {
    expect(TERRAIN_NAMES).toHaveLength(all.length);
    for (const c of all) expect((GROUNDS[groundOf(c)] as readonly number[]).includes(c)).toBe(true);
  });
});

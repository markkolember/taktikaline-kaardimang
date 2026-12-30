// Test: vastase alguspunkt on näha ainult seni, kuni üksus on seal; ära liikunud üksuse punkt ei tule ka tagasi minnes.
import { describe, expect, it } from 'vitest';
import { LEFT_START, applyOrder, createGame, flatTerrain, mount, parseGame, plannedStarts, presentStarts, serializeGame, splitUnit, step, viewFor, type Scenario } from '../src/index';

const sc = (): Scenario => ({
  id: 's', name: 's', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [],
  units: [{ id: 'b1', side: 'b', type: 'inf', name: 'S', x: 300, y: 300, route: [] }, { id: 'r1', side: 'r', type: 'inf', name: 'P1', x: 4700, y: 2700, route: [], roe: 'hold' }, { id: 'r2', side: 'r', type: 'inf', name: 'P2', x: 4000, y: 2700, route: [], roe: 'hold' }],
});
const run = (g: ReturnType<typeof createGame>, s: number) => { for (let i = 0; i < s * 2; i++) step(g, 0.5); };

describe('vastase alguspunktid', () => {
  it('paigal seisja punkt jääb, liikuma läinud üksuse oma kaob ega tule tagasi', () => {
    const g = createGame(sc()), unit = g.units.find((u) => u.id === 'r1')!;
    expect(presentStarts(g, 'r')).toEqual(plannedStarts(sc(), 'r'));
    expect(presentStarts(g, 'r')).toHaveLength(2);
    applyOrder(g, 'r', { kind: 'move', unitId: 'r1', to: [4300, 2700], add: false } as any);
    run(g, 600);
    expect(Math.abs(unit.x - 4700)).toBeGreaterThan(LEFT_START);
    expect(presentStarts(g, 'r')).toHaveLength(1);
    unit.path = []; unit.route = []; unit.x = 4700; unit.y = 2700;
    // ka pärast salvestamist ja taastamist
    for (const x of [g, parseGame(JSON.parse(JSON.stringify(serializeGame(g))))]) { run(x, 2); expect(presentStarts(x, 'r')).toHaveLength(1); }
    // nägemata üksust ei saadeta ka tavalises vaates
    expect(viewFor(g, 'b').units.every((u) => u.side === 'b')).toBe(true);
  });
  it('hävinud üksuse punkti ei ole ja jagunenud jaol on üks punkt', () => {
    const g = createGame(sc());
    splitUnit(g, g.units.find((u) => u.id === 'r1')!); step(g);
    expect(presentStarts(g, 'r')).toHaveLength(2);
    g.units = g.units.filter((u) => u.id !== 'r2');
    expect(presentStarts(g, 'r')).toHaveLength(1);
  });
  it('masinaga ära sõitnud jao punkt kaob', () => {
    const s = sc(); s.units.push({ id: 'v', side: 'r', type: 'pasi', name: 'M', x: 4690, y: 2700, route: [] });
    const g = createGame(s), v = g.units.find((u) => u.id === 'v')!;
    expect(mount(g, g.units.find((u) => u.id === 'r1')!)).toBe(true);
    expect(presentStarts(g, 'r')).toHaveLength(3);
    v.x -= 500; step(g);
    expect(presentStarts(g, 'r')).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import { LONG_FIGHT, advise, createGame, flatTerrain, step, trackFights, type Scenario, type UnitPlan } from '../src/index.js';

const u = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, more: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], roe: 'hold', ...more });
const game = (units: UnitPlan[]) => createGame({ id: 's', name: 's', bbox: [25, 58, 25.1, 58.1], width: 8000, height: 8000, terrain: flatTerrain(8000, 8000), durationMin: 600, seed: 1, objectives: [], units } as Scenario);
const codes = (g: ReturnType<typeof game>, ids = ['jagu']) => advise(g, 'b', new Set(ids)).map((a) => a.code);

describe('abiline', () => {
  const fight = (g: ReturnType<typeof game>, until: number) => { for (; g.t < until; g.t += 10) { g.units[0].hitAt = g.t; trackFights(g); } };
  it('hoiatab pika tulevahetuse järel ja nimetab miinipilduja alles siis, kui seda on nähtud', () => {
    const g = game([u('jagu', 'b', 'inf', 1000, 1000), u('mp', 'r', 'mor', 4000, 1000)]);
    fight(g, LONG_FIGHT - 20);
    expect(codes(g)).not.toContain('gunsMaybe');
    fight(g, LONG_FIGHT + 60);
    // miinipilduja on kaardil, aga pool ei ole teda näinud: asukohta abiline ei reeda
    const blind = advise(g, 'b', new Set(['jagu']));
    expect(blind.map((a) => a.code)).toContain('gunsMaybe');
    expect(JSON.stringify(blind)).not.toMatch(/"mor"|3000/);
    g.contacts.b.push({ id: 'mp', type: 'mor', x: 4000, y: 1000, t: g.t });
    const known = advise(g, 'b', new Set(['jagu'])).find((a) => a.code === 'gunsKnown')!;
    expect(known.p).toMatchObject({ unit: 'jagu', type: 'mor', dist: 3000, dir: 2 });
    // positsiooni vahetus lõpetab hoiatuse
    g.units[0].x += 400; g.units[0].hitAt = g.t; trackFights(g);
    expect(codes(g)).not.toContain('gunsKnown');
  });
  it('tuletab meelde vaba luuredrooni ja vaikib, kui see on õhus', () => {
    const g = game([u('jagu', 'b', 'inf', 1000, 1000, { drones: { fpv: 0, isr: 1 } }), u('v', 'r', 'inf', 7000, 7000)]);
    while (g.t < 60) step(g);
    expect(codes(g)).toContain('droneIsr');
    g.drones.push({ id: 'd', side: 'b', kind: 'isr', from: 'jagu', x: 0, y: 0, to: [0, 0], until: 999, drops: 0 } as never);
    expect(codes(g)).not.toContain('droneIsr');
  });
  it('räägib ainult mängija enda üksustest ja paneb kordused kokku', () => {
    const g = game([u('jagu', 'b', 'inf', 1000, 1000), u('jagu2', 'b', 'inf', 1200, 1000), u('v', 'r', 'inf', 7000, 7000)]);
    g.t = 60; for (const x of g.units) x.ammo = 10;
    expect(codes(g, ['x'])).toEqual([]);
    const a = advise(g, 'b', new Set(['jagu', 'jagu2']));
    expect(a.filter((x) => x.code === 'ammoLow')).toHaveLength(1);
    expect(a[0].p.more).toBe(1);
  });
});

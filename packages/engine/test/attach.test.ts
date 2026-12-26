import { describe, expect, it } from 'vitest';
import { attachUnit, commandable, createGame, defaultOrg, emptyBrief, flatTerrain, fixUnit, limitPart, mergeSide, parseScenario, parseSidePart, scenarioForSide, serializeScenario, viewFor, type Scenario, type UnitPlan } from '../src/index.js';

// --- Kaks sinist jagu eri rühmadest, üks sinine reservis ja kaks punast ---
const org = defaultOrg();
const u = (id: string, side: 'b' | 'r', x: number, o?: string): UnitPlan => ({ id, side, type: 'inf', name: id, x, y: 500, route: [], org: o });
const sc: Scenario = {
  id: 's', name: 's', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 30, seed: 1, objectives: [],
  units: [u('j1', 'b', 300, 'b.1.1.1'), u('j2', 'b', 500, 'b.1.2.1'), u('r1', 'r', 4500), u('r2', 'r', 4600)], reserve: [u('j3', 'b', 100, 'b.1.1.2'), u('r3', 'r', 4700)],
};
const plt = (n: string) => ({ kind: 'side' as const, side: 'b' as const, node: n });

describe('ajutine allutamine', () => {
  it('uus ülem käsutab, vana ei käsuta ja tagasi andmine lõpetab allutuse', () => {
    const g = createGame(sc);
    expect(attachUnit(g, org, 'b', { unitId: 'j1', to: 'b.1.2' })!.att).toBe('b.1.2');
    expect(commandable(org, plt('b.1.1'), g.units)).toEqual([]);
    expect(commandable(org, plt('b.1.2'), g.units)).toEqual(['j1', 'j2']);
    expect(commandable(org, plt('b.1'), g.units)).toEqual(['j1', 'j2']);
    expect(viewFor(g, 'b').events.at(-1)).toMatchObject({ code: 'attached', to: 'b' });
    expect(viewFor(g, 'r').events).toEqual([]);
    attachUnit(g, org, 'b', { unitId: 'j1', to: 'b.1.1' });
    expect(g.units.find((x) => x.id === 'j1')!.att).toBeUndefined();
    // vastase poole ülemale, ametikohale ega olematule kohale anda ei saa
    for (const to of ['r.1.1', 'b.1.1.1.1', 'xx']) expect(attachUnit(g, org, 'b', { unitId: 'j1', to })).toBeNull();
    expect(attachUnit(g, org, 'b', { unitId: 'r1', to: 'b.1.1' })).toBeNull();
  });

  it('anda saab ka ainult lahingpaari: see eraldub jaost', () => {
    const g = createGame(sc), p = attachUnit(g, org, 'b', { unitId: 'j1', slots: [2, 3], to: 'b.1.2' })!;
    expect(p.strength).toBe(2);
    expect(commandable(org, plt('b.1.1'), g.units)).toEqual(['j1']);
    expect(commandable(org, plt('b.1.2'), g.units)).toEqual([p.id, 'j2']);
  });
});

describe('reserv', () => {
  it('reservis üksus mängus ei osale ja vastane selle kohta ei tea', () => {
    const back = parseScenario(JSON.parse(JSON.stringify(serializeScenario(sc))));
    expect(back.reserve!.map((x) => x.id)).toEqual(['j3', 'r3']);
    expect(createGame(back).units.map((x) => x.id)).toEqual(['j1', 'j2', 'r1', 'r2']);
    expect(scenarioForSide(back, 'b').reserve!.map((x) => x.id)).toEqual(['j3']);
  });

  it('pool viib üksuse reservi ja toob teise reservist kaardile', () => {
    const part = parseSidePart({ units: [{ ...u('j3', 'b', 700, 'b.1.1.2'), att: 'b.1.2' }, u('j2', 'b', 500, 'b.1.2.1')], graphics: [], brief: emptyBrief(), reserve: ['j1'] });
    const m = mergeSide(sc, 'b', limitPart(sc, 'b', part, 100));
    expect(m.units.filter((x) => x.side === 'b').map((x) => [x.id, x.x, x.att])).toEqual([['j2', 500, undefined], ['j3', 700, 'b.1.2']]);
    expect(m.reserve!.map((x) => x.id).sort()).toEqual(['j1', 'r3']);
    // tervet poolt reservi viia ei saa: siis jääb kaardile admini paigutus
    expect(mergeSide(sc, 'b', { ...part, units: [], reserve: ['j1', 'j2', 'j3'] }).units.filter((x) => x.side === 'b').map((x) => x.id)).toEqual(['j1', 'j2']);
  });

  it('korrektuur viib üksuse uude kohta ja võtab selle mängust välja ilma punktideta', () => {
    const g = createGame(sc);
    expect(fixUnit(g, { unitId: 'j1', to: [900, 900], hp: 40 })).toBe(true);
    expect(g.units[0]).toMatchObject({ x: 900, y: 900, hp: 40 });
    fixUnit(g, { unitId: 'r1', out: true });
    expect(viewFor(g, 'b').score).toEqual({ b: 0, r: viewFor(g, 'b').score.r });
    expect(fixUnit(g, { unitId: 'r2', out: true })).toBe(false);
  });
});

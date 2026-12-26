import { describe, expect, it } from 'vitest';
import {
  applyOrder, createGame, crewOf, defaultOrg, flatTerrain, parseScenario, partSlots, serializeScenario, setPair, squadOf, step, viewFor,
  type OrgNode, type Scenario,
} from '../src/index.js';

const scenario = (extra: Partial<Scenario> = {}): Scenario => ({
  id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 120, seed: 1, objectives: [],
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [], strength: 8, org: 'b.1.1.1' },
    { id: 'r1', side: 'r', type: 'inf', name: 'VA', x: 4800, y: 2800, route: [], strength: 8 },
  ],
  ...extra,
});
const all = [0, 1, 2, 3, 4, 5, 6, 7];

describe('jao osad struktuuri järgi', () => {
  it('seotud lahingpaar jääb kokku ja ülejäänud võetakse järjest', () => {
    const org = setPair(defaultOrg(), 'b.1.1.1.1', 'b.1.1.1.4');
    expect(crewOf(org, 'b.1.1.1')).toHaveLength(8);
    expect(partSlots(org, 'b.1.1.1', all, 2)).toEqual([[0, 3], [1, 2], [4, 5], [6, 7]]);
    expect(partSlots(org, 'b.1.1.1', all, 4)).toEqual([[0, 3, 1, 2], [4, 5, 6, 7]]);
    // paariline on eraldunud: jääb järgmisega kokku
    expect(partSlots(org, 'b.1.1.1', [0, 1, 2], 2)).toEqual([[0, 1], [2]]);
    expect(partSlots([], undefined, all, 2)).toHaveLength(4);
  });

  it('struktuuris olev pooljagu määrab, kes sinna kuulub', () => {
    const org: OrgNode[] = [...defaultOrg().map((n) => (/^b\.1\.1\.1\.[678]$/.test(n.id) ? { ...n, parent: 'b.h' } : n)),
      { id: 'b.h', side: 'b', parent: 'b.1.1.1', kind: 'half', name: 'B', lead: false, sort: 9 }];
    expect(partSlots(org, 'b.1.1.1', all, 4)).toEqual([[0, 1, 2, 3, 4], [5, 6, 7]]);
    expect(squadOf(org, { kind: 'side', side: 'b', node: 'b.1.1.1.7' })?.id).toBe('b.1.1.1');
  });
});

describe('käsk jao osale', () => {
  it('lahingpaar eraldub ja täidab käsu, jagu jääb kohale', () => {
    const g = createGame(scenario());
    expect(applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [900, 500], slots: [0, 3] })).toBe(true);
    const pair = g.units.find((u) => u.part?.slots.join() === '0,3')!;
    expect(pair.strength).toBe(2);
    expect(pair.path.length).toBeGreaterThan(0);
    expect(g.units.find((u) => u.id === 'b1')).toMatchObject({ strength: 6, path: [] });
    // järgmine käsk samadele meestele läheb juba eraldunud paarile
    expect(applyOrder(g, 'b', { kind: 'pace', unitId: 'b1', pace: 'stealth', slots: [3, 0] })).toBe(true);
    expect(pair.pace).toBe('stealth');
    expect(g.units.filter((u) => u.side === 'b')).toHaveLength(2);
    // need mehed ei ole enam koos, ja vastane ei saa minu jagu jagada
    expect(applyOrder(g, 'b', { kind: 'stop', unitId: 'b1', slots: [0, 1] })).toBe(false);
    expect(applyOrder(g, 'r', { kind: 'stop', unitId: 'b1', slots: [1, 2] })).toBe(false);
  });
});

describe('missioonid', () => {
  const run = (g: ReturnType<typeof createGame>, sec: number) => { for (let i = 0; i < sec * 2; i++) step(g); };

  it('kaitse: läheb kohale, kaevub ja hoiab kohta', () => {
    const g = createGame(scenario());
    applyOrder(g, 'b', { kind: 'mission', unitId: 'b1', mission: 'defend', to: [800, 500] });
    run(g, 600);
    const u = g.units.find((x) => x.id === 'b1')!;
    expect(u.mission).toMatchObject({ kind: 'defend', done: true });
    expect(u).toMatchObject({ mode: 'defend', digTo: 2 });
    expect(Math.hypot(u.x - 800, u.y - 500)).toBeLessThan(30);
    expect(g.events.some((e) => e.code === 'missionDone' && e.to === 'b')).toBe(true);
    // vastane minu missiooni ei näe
    expect(JSON.stringify(viewFor(g, 'r'))).not.toContain('defend');
  });

  it('luure jääb vastast nähes seisma, uus liikumiskäsk lõpetab missiooni', () => {
    const g = createGame(scenario({ units: [{ ...scenario().units[0] }, { ...scenario().units[1], x: 2500, y: 500, roe: 'hold' }] }));
    applyOrder(g, 'b', { kind: 'mission', unitId: 'b1', mission: 'recon', to: [2500, 500] });
    run(g, 3000);
    const u = g.units.find((x) => x.id === 'b1')!;
    expect(u.mission?.rest).toBeDefined();
    expect(u.x).toBeLessThan(2300);
    applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [500, 500] });
    expect(u.mission).toBeUndefined();
  });

  it('rünnak surub pärast peatust edasi ja jõuab lõpuks kohale', () => {
    const g = createGame(scenario({ units: [{ ...scenario().units[0] }, { ...scenario().units[1], x: 1500, y: 700, roe: 'hold' }, { ...scenario().units[1], id: 'r2', roe: 'hold' }] }));
    applyOrder(g, 'b', { kind: 'mission', unitId: 'b1', mission: 'seize', to: [1900, 500] });
    run(g, 3600);
    expect(g.units.find((x) => x.id === 'b1')!.mission?.done).toBe(true);
  });

  it('plaanis antud missioon algab koos mänguga ja jääb faili alles', () => {
    const sc = scenario({ units: [{ ...scenario().units[0], task: 'sneak', route: [[700, 500], [900, 500]] }, scenario().units[1]] });
    const g = createGame(parseScenario(JSON.parse(JSON.stringify(serializeScenario(sc)))));
    expect(g.units[0]).toMatchObject({ mission: { kind: 'sneak', to: [900, 500] }, pace: 'stealth', roe: 'hold' });
    run(g, 900);
    expect(g.units[0].mission?.done).toBe(true);
    // arvuti juhitud pool otsustab ise
    expect(createGame(sc, ['b']).units[0].mission).toBeUndefined();
  });
});

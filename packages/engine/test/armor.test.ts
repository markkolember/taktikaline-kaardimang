import { describe, expect, it } from 'vitest';
import {
  FORCES, Terrain, UNITS, allUnits, applyOrder, commandable, createGame, dist, findPath, flatTerrain, forceOrg, forcePack, newRecorder, parseGame, parseScenario,
  planOutcome, record, scenarioForSide, serializeGame, serializeScenario, step, validateOrg, viewFor, type GameState, type Scenario, type UnitPlan,
} from '../src/index.js';

// --- Abivahendid: tühi lage ala ja mängu kerimine ---

const scenario = (units: UnitPlan[], ch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 's', bbox: [25, 59, 25.1, 59.05], width: 6000, height: 4000, terrain: flatTerrain(6000, 4000), units, objectives: [], durationMin: 120, seed: 7, ...ch,
});
const unit = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, ch: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...ch });
const run = (g: GameState, sec: number, until?: () => boolean) => { for (let i = 0; i < sec * 2 && !g.over && !until?.(); i++) step(g); };
const get = (g: GameState, id: string) => allUnits(g).find((u) => u.id === id)!;
const far = unit('kauge', 'r', 'inf', 5900, 3900, { roe: 'hold' });

describe('peale- ja mahaminek', () => {
  it('jagu sõidab masina peal ja tuleb maha', () => {
    const g = createGame(scenario([unit('jagu', 'b', 'inf', 500, 500), unit('pasi', 'b', 'pasi', 530, 500), far]));
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' })).toBe(true);
    expect(g.units.some((u) => u.id === 'jagu')).toBe(false);
    expect(viewFor(g, 'b').units.find((u) => u.id === 'pasi')!.cargo).toEqual([{ id: 'jagu', name: 'jagu', men: 8 }]);
    applyOrder(g, 'b', { kind: 'move', unitId: 'pasi', to: [2500, 500] });
    run(g, 600);
    expect(applyOrder(g, 'b', { kind: 'dismount', unitId: 'pasi' })).toBe(true);
    expect(dist(get(g, 'jagu'), { x: 2500, y: 500 })).toBeLessThan(60);
  });

  it('peale ei saa, kui masin on kaugel, täis või vastase oma', () => {
    const g = createGame(scenario([
      unit('a', 'b', 'inf', 500, 500), unit('b', 'b', 'inf', 510, 500), unit('cv', 'b', 'cv90', 530, 500), unit('kaugel', 'b', 'inf', 900, 500), unit('v', 'r', 'mtlb', 900, 520, { roe: 'hold' }),
    ]));
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'a' })).toBe(true);
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'b' })).toBe(false);
    expect(applyOrder(g, 'b', { kind: 'mount', unitId: 'kaugel' })).toBe(false);
  });

  it('masina hävimisel ei kao ega teki mehi juurde ning salvestus säilitab peal olijad', () => {
    let g = createGame(scenario([unit('jagu', 'b', 'inf', 500, 500), unit('pasi', 'b', 'pasi', 530, 500), far]));
    applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
    g = parseGame(JSON.parse(JSON.stringify(serializeGame(g))));
    expect(get(g, 'jagu').name).toBe('jagu');
    get(g, 'pasi').hp = 0;
    step(g);
    expect(g.units.map((u) => u.id)).toContain('jagu');
    expect(get(g, 'jagu').hp).toBe(75);
    expect(g.dead.map((d) => d.id)).toEqual(['pasi']);
  });

  it('peal olija jääb käsutatavaks ja järelarutelus ei loeta teda hävinuks', () => {
    const g = createGame(scenario([unit('jagu', 'b', 'inf', 500, 500), unit('pasi', 'b', 'pasi', 530, 500), far]));
    const rec = newRecorder();
    applyOrder(g, 'b', { kind: 'mount', unitId: 'jagu' });
    record(rec, g);
    expect(planOutcome({ scenario: g.scenario, ai: [], frames: rec.frames, over: null }, 'b').find((u) => u.id === 'jagu')).toMatchObject({ lostAt: null, men: 8 });
    expect(commandable([], { kind: 'admin' }, allUnits(g))).toContain('jagu');
  });
});

describe('soomuk otsetule all', () => {
  /** Kui palju kaotab liikumatu soomuk ühe minutiga. */
  const loss = (target: Partial<GameState['units'][0]>, d: number, opts: { forest?: boolean; escort?: boolean; type?: UnitPlan['type'] } = {}) => {
    const terrain = flatTerrain(6000, 4000);
    if (opts.forest) for (let y = 0; y < terrain.h; y++) for (let x = 0; x < 41; x++) terrain.data[y * terrain.w + x] = Terrain.forest;
    const g = createGame(scenario([
      unit('s', 'b', opts.type ?? 'inf', 1000, 1000), unit('t', 'r', 'mtlb', 1000 + d, 1000, { roe: 'hold' }),
      ...(opts.escort ? [unit('saatja', 'r', 'inf', 1000 + d + 100, 1000, { roe: 'hold' })] : []), unit('silm', 'b', 'rec', 1000, 1040, { roe: 'hold' }),
    ], { terrain }));
    Object.assign(get(g, 't'), target);
    run(g, 20);
    return 100 - (g.units.find((u) => u.id === 't')?.hp ?? 0);
  };

  it('külg ja tagaosa on nõrgemad kui esikülg', () => {
    const front = loss({ face: Math.PI }, 600, { type: 'cv90' }), side = loss({ face: Math.PI / 2 }, 600, { type: 'cv90' }), rear = loss({ face: 0 }, 600, { type: 'cv90' });
    expect(front).toBeLessThan(side);
    expect(side).toBeLessThan(rear);
  });

  it('jalaväe tankitõrje mõjub lähedalt, metsast ja saatjata soomukile kõige rohkem', () => {
    const lone = loss({}, 150, { forest: true }), escorted = loss({}, 150, { forest: true, escort: true }), distant = loss({}, 400, { forest: true });
    expect(escorted).toBeLessThan(lone);
    expect(distant).toBeLessThan(escorted);
  });

  it('CV90 on MT-LB-st lahingus tugevam', () => {
    const g = createGame(scenario([unit('cv', 'b', 'cv90', 1000, 1000), unit('mt', 'r', 'mtlb', 1700, 1000)]));
    run(g, 900);
    // hävinud masina juht võib jalgsi ellu jääda
    expect(g.units.filter((u) => !u.part?.crew).map((u) => u.id)).toEqual(['cv']);
  });
});

describe('maastik ja kaudtuli', () => {
  it('MT-LB läheb läbi soo ja BMD-2 üle jõe, Pasi ja CV90 mitte', () => {
    const strip = (cls: number) => { const t = flatTerrain(3000, 1000); for (let y = 0; y < t.h; y++) for (let x = 50; x < 60; x++) t.data[y * t.w + x] = cls; return t; };
    const can = (type: UnitPlan['type'], cls: number) => !!findPath(strip(cls), type, [200, 500], [2800, 500]);
    expect([can('mtlb', Terrain.swamp), can('bmd2', Terrain.water), can('mtlb', Terrain.water)]).toEqual([true, true, true]);
    expect([can('pasi', Terrain.swamp), can('cv90', Terrain.swamp), can('pasi', Terrain.water), can('sisu', Terrain.water)]).toEqual([false, false, false, false]);
  });

  it('iga kaudtulerelv laseb oma kauguse piires oma arvu mürske', () => {
    for (const [type, d] of [['nona', 3000], ['spg', 3000], ['mlrs', 4500]] as const) {
      const g = createGame(scenario([unit('g', 'r', type, 500, 500, { roe: 'hold' }), unit('b', 'b', 'inf', 5500, 3500, { roe: 'hold' })]));
      expect(applyOrder(g, 'r', { kind: 'fire', unitId: 'g', to: [500 + 100, 500], shell: 'he' })).toBe(false);
      expect(applyOrder(g, 'r', { kind: 'fire', unitId: 'g', to: [500 + d, 500], shell: 'he' })).toBe(true);
      const seen = new Set<object>();
      run(g, 120, () => { g.rounds.forEach((r) => seen.add(r)); return false; });
      expect(seen.size).toBe(UNITS[type].gun!.rounds);
    }
  });
});

describe('tüüpstruktuurid', () => {
  it('iga malli struktuur on kehtiv ja kaardile pandud üksused kuuluvad selle sõlmede alla', () => {
    for (const f of FORCES) {
      const nodes = validateOrg([...forceOrg(f, 'b'), ...forceOrg(f, 'r')]), ids = new Set(nodes.map((n) => n.id));
      for (const size of ['plt', 'coy'] as const) for (const coy of [1, 2, 3]) {
        const pack = forcePack(f, 'r', size, coy);
        expect(pack.filter((u) => !ids.has(u.org))).toEqual([]);
        // iga jagu mahub oma masinasse
        for (const u of pack) if (u.men) expect(UNITS[pack.find((v) => v.org === u.org && UNITS[v.type].seats)!.type].seats).toBeGreaterThanOrEqual(u.men);
      }
    }
  });
});

describe('arvutivastase taktika', () => {
  const attack = (key: string, seed = 7) => {
    const f = FORCES.find((x) => x.key === key)!;
    const reds = forcePack(f, 'r', 'coy').map((p, i) => unit(`r${i}`, 'r', p.type, 5000 - p.fwd * 0.6, 2000 + p.lat, { org: p.org, name: `${p.type} ${p.des}`, ...(p.men ? { strength: p.men } : {}) }));
    const blues = ['b1', 'b2'].map((id, i) => unit(id, 'b', 'inf', 1000, 1900 + i * 200, { dig: 3, dugIn: true }));
    // kauge üksus hoiab mängu käimas ka siis, kui eesmärgi kaitsjad on hävitatud
    blues.push(unit('kaugel', 'b', 'inf', 5900, 3900, { roe: 'hold' }));
    const sc = scenario([...reds.map((u) => ({ ...u, x: Math.min(5950, u.x) })), ...blues], { seed, doctrine: { r: f.doctrine }, objectives: [{ id: 'o', name: 'O', x: 1000, y: 2000, value: 10 }], width: 6000 });
    return createGame(parseScenario(JSON.parse(JSON.stringify(serializeScenario(sc)))), ['r']);
  };

  it('motolaskurid lasevad enne eesmärki ette, põhijõud ootavad ja teine ešelon jääb taha', () => {
    const g = attack('motor');
    run(g, 240);
    expect(g.damage.length + g.hurting.length + g.salvos.length + g.rounds.length).toBeGreaterThan(0);
    const main = g.units.filter((u) => u.type === 'mtlb' && !g.staff!.r!.second.includes(u.id));
    expect(Math.min(...main.map((u) => u.x))).toBeGreaterThan(4500);
    expect(g.units.some((u) => u.cargo?.length)).toBe(true);
    // kolmanda rühma 3 jagu, 3 masinat ja AGS
    expect(g.staff!.r!.second.length).toBe(7);
    expect(g.staff!.r!.committed).toBe(false);
  });

  it('jalavägi tuleb maha enne eesmärki ja pool võtab eesmärgi', () => {
    for (const key of ['motor', 'airborne']) {
      const g = attack(key);
      let first = 0;
      run(g, 5400, () => { if (!first && g.events.some((e) => e.code === 'dismount')) first = g.events.find((e) => e.code === 'dismount')!.at![0]; return g.control.o === 'r'; });
      expect(first, key).toBeGreaterThan(1200);
      expect(g.over?.winner ?? g.control.o, key).toBe('r');
    }
  });

  it('õhudessandi tiib läheb kõrvalt mööda', () => {
    const g = attack('airborne');
    let off = 0;
    run(g, 1500, () => { for (const u of g.units) if (u.type === 'bmd2' && u.x < 3000) off = Math.max(off, Math.abs(u.y - 2000)); return false; });
    expect(g.staff!.r!.wing.length).toBeGreaterThan(0);
    expect(off).toBeGreaterThan(500);
  });

  it('vastase taktikat ega staabi plaani mängijale ei saadeta', () => {
    const g = attack('motor');
    run(g, 60);
    expect(scenarioForSide(g.scenario, 'b').doctrine).toBeUndefined();
    expect(JSON.stringify(viewFor(g, 'b'))).not.toMatch(/staff|prep|cargo/);
  });
});

import { describe, expect, it } from 'vitest';
import {
  Terrain, applyOrder, createGame, endGame, findPath, flatTerrain, parseScenario, serializeScenario, step,
  PINNED, lightAt, lineOfSight, mergeSide, parseBriefs, parseGame, parseSidePart, parseWeather, randomWeather, scenarioForSide, serializeGame, startWeather,
  digLeft, men, protection, viewFor, visibleTo, type GameState, type Scenario, type TerrainGrid,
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
    expect(g.events.some((e) => e.to === 'b' && e.code === 'contact')).toBe(true);
    expect(viewFor(g, 'r').events.every((e) => e.p.unit !== 'a')).toBe(true);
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

  it('kaks arvutivastast mängivad, ajapiirangut ei ole ja mängu lõpetab juht', () => {
    const g = createGame(scenario(), ['b', 'r']);
    let i = 0;
    while (!g.over && i++ < 40 * 60 * 2) step(g);
    if (!g.over) { expect(g.t).toBeGreaterThan(g.scenario.durationMin * 60); endGame(g); }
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

describe('lahingu reeglid', () => {
  const duel = (extra: Partial<Scenario> = {}, d = 300) => scenario({
    units: [
      { id: 'b1', side: 'b', type: 'inf', name: 'a', x: 500, y: 2000, route: [] },
      { id: 'r1', side: 'r', type: 'inf', name: 'b', x: 500 + d, y: 2000, route: [] },
    ],
    ...extra,
  });
  const run = (g: ReturnType<typeof createGame>, sec: number) => { for (let i = 0; i < sec * 2; i++) step(g); };

  it('öösel on pime ja vastast näeb ainult lähedalt', () => {
    const day = duel({ startMin: 12 * 60, month: 12 }, 500), night = duel({ startMin: 0, month: 12 }, 500);
    expect(lightAt(day, 0)).toBe(1);
    expect(lightAt(night, 0)).toBe(0);
    expect(visibleTo(createGame(day), 'b').has('r1')).toBe(true);
    expect(visibleTo(createGame(night), 'b').has('r1')).toBe(false);
    // juunis on Eestis südaööl hämar
    expect(lightAt({ ...day, month: 6 }, 12 * 3600)).toBeGreaterThan(0);
  });

  it('mets vaatejoonel sulgeb nähtavuse', () => {
    const g = flatTerrain(2000, 1000, 25);
    for (let y = 0; y < g.h; y++) for (let x = 20; x < 28; x++) g.data[y * g.w + x] = Terrain.forest;
    expect(lineOfSight(g, 100, 500, 1000, 500)).toBe(false);
    expect(lineOfSight(g, 100, 500, 450, 500)).toBe(true);
  });

  it('tuli surub üksuse maha ja kulutab laskemoona; tuli keelatud ei tulista', () => {
    const g = createGame(duel());
    applyOrder(g, 'r', { kind: 'roe', unitId: 'r1', roe: 'hold' });
    run(g, 60);
    const b = g.units.find((u) => u.id === 'b1')!, r = g.units.find((u) => u.id === 'r1')!;
    expect(b.ammo).toBeLessThan(100);
    expect(b.hp).toBe(100);
    expect(r.ammo).toBe(100);
    expect(r.supp).toBeGreaterThanOrEqual(PINNED);
    applyOrder(g, 'r', { kind: 'move', unitId: 'r1', to: [4000, 2000] });
    const x = r.x;
    run(g, 5);
    expect(r.x).toBe(x); // maas, ei liigu
    expect(g.events.some((e) => e.code === 'pinned' && e.to === 'r')).toBe(true);
  });

  it('miinipilduja tuli tabab punkti ja teeb kahju ka omadele', () => {
    const s = scenario({
      objectives: [],
      units: [
        { id: 'b1', side: 'b', type: 'mor', name: 'mp', x: 500, y: 2000, route: [] },
        { id: 'b2', side: 'b', type: 'inf', name: 'oma', x: 1510, y: 2000, route: [], roe: 'hold' },
        { id: 'r1', side: 'r', type: 'inf', name: 'v', x: 1490, y: 2000, route: [], roe: 'hold' },
      ],
    });
    const g = createGame(s);
    expect(applyOrder(g, 'b', { kind: 'fire', unitId: 'b2', to: [1500, 2000], shell: 'he' })).toBe(false); // jalavägi ei saa
    expect(applyOrder(g, 'b', { kind: 'fire', unitId: 'b1', to: [600, 2000], shell: 'he' })).toBe(false); // liiga lähedal
    expect(applyOrder(g, 'b', { kind: 'fire', unitId: 'b1', to: [1500, 2000], shell: 'he' })).toBe(true);
    run(g, 25);
    expect(g.units.every((u) => u.hp === 100)).toBe(true); // mürsud alles lendavad
    run(g, 60);
    expect(g.units.find((u) => u.id === 'r1')!.hp).toBeLessThan(100);
    expect(g.units.find((u) => u.id === 'b2')!.hp).toBeLessThan(100);
  });

  it('kaitserajatised: kaevik kaitseb, traat aeglustab, miinid teevad kahju ainult võõrastele ja on enne leidmist peidus', () => {
    const w = (gtype: string, color: 'b' | 'r' | 'k', pts: [number, number][]) => ({ id: gtype, gtype, color, label: '', pts });
    const loss = (graphics: Scenario['graphics']) => {
      const g = createGame(duel({ graphics }));
      applyOrder(g, 'r', { kind: 'roe', unitId: 'r1', roe: 'hold' });
      run(g, 30);
      return 100 - g.units.find((u) => u.id === 'r1')!.hp;
    };
    expect(loss([w('trench', 'r', [[780, 1950], [780, 2050]])])).toBeLessThan(loss([]) * 0.7);

    const walk = (graphics: Scenario['graphics'], side: 'b' | 'r' = 'b') => {
      const g = createGame(scenario({ graphics, units: [
        { id: 'u', side, type: 'inf', name: 'u', x: 500, y: 2000, route: [[1200, 2000]] },
        { id: 'z', side: side === 'b' ? 'r' : 'b', type: 'inf', name: 'z', x: 4900, y: 100, route: [], roe: 'hold' },
      ] }));
      expect(viewFor(g, 'b').works).toHaveLength(0);
      run(g, 300);
      return { g, u: g.units.find((x) => x.id === 'u') };
    };
    expect(walk([w('wire', 'k', [[600, 1900], [600, 2100]])]).u!.x).toBeLessThan(walk([]).u!.x);
    const field: [number, number][] = [[550, 1900], [900, 1900], [900, 2100], [550, 2100]];
    const hit = walk([w('minefield', 'r', field)]);
    expect(hit.u?.hp ?? 0).toBeLessThan(100);
    expect(viewFor(hit.g, 'b').works).toHaveLength(1);
    expect(walk([w('minefield', 'b', field)]).u!.hp).toBe(100);
  });

  it('kadunud vastane jääb viimati nähtud kohta ega lähe enne lõppu täpsemaks', () => {
    const g = createGame(duel());
    for (const u of g.units) u.roe = 'hold';
    step(g);
    const r = g.units.find((u) => u.id === 'r1')!;
    r.x = 4000; // eemale, enam ei näe
    step(g);
    const v = viewFor(g, 'b');
    expect(v.units.some((u) => u.id === 'r1')).toBe(false);
    expect(v.contacts).toMatchObject([{ id: 'r1', x: 800, y: 2000 }]);
  });

  it('arvuti juhib ainult neid oma üksusi, mida mängija ei juhi, ja kuuletub mängija käsule', () => {
    const g = createGame(scenario());
    g.auto = ['b2'];
    run(g, 60);
    const at = (id: string) => g.units.find((u) => u.id === id)!;
    expect(at('b1').x).toBe(500);
    expect(at('b2').x === 600 && at('b2').y === 700).toBe(false);
    applyOrder(g, 'b', { kind: 'stop', unitId: 'b2' });
    const x = at('b2').x;
    run(g, 60);
    expect(at('b2').x).toBe(x);
  });

  it('soomuk metsa ei sõida, jalavägi liigub metsas aeglasemalt', () => {
    const wall = flatTerrain(2000, 1000, 25);
    for (let y = 0; y < wall.h; y++) for (let x = 30; x < 40; x++) if (y !== 36) wall.data[y * wall.w + x] = Terrain.forest;
    const p = findPath(wall, 'mech', [200, 200], [1500, 200])!;
    expect(Math.max(...p.map((q) => q[1]))).toBeGreaterThan(880); // ainus läbipääs metsast on lõunas
    const inf = (cls: number) => {
      const g = createGame(scenario({ terrain: flatTerrain(5000, 3000, 25, cls) }));
      applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [1500, 500] });
      run(g, 120);
      return g.units[0].x - 500;
    };
    expect(inf(Terrain.forest)).toBeLessThan(inf(Terrain.open) * 0.75);
    // metsa paigutatud soomuk saab sealt välja
    const s = scenario({ terrain: wall, width: 2000, height: 1000, objectives: [] });
    s.units = [{ id: 'm', side: 'b', type: 'mech', name: 'm', x: 800, y: 500, route: [[300, 500]] }, { id: 'r', side: 'r', type: 'inf', name: 'r', x: 1900, y: 900, route: [], roe: 'hold' }];
    const g = createGame(s);
    run(g, 900);
    expect(g.units[0].x).toBeLessThan(700);
  });

  it('käitumine: enesekaitse hoiab kohta, rünnak läheb ise eesmärgile, peatumiskäsk lõpetab', () => {
    const g = createGame(scenario({ defaultMode: 'defend' }));
    applyOrder(g, 'b', { kind: 'mode', unitId: 'b1', mode: 'attack' });
    run(g, 60);
    const at = (id: string) => g.units.find((u) => u.id === id)!;
    expect(at('b2').x).toBe(600);
    expect(at('b1').path.length).toBeGreaterThan(0);
    applyOrder(g, 'b', { kind: 'stop', unitId: 'b1' });
    const { x, y } = at('b1');
    run(g, 60);
    expect(at('b1')).toMatchObject({ x, y, mode: 'manual' });
  });

  it('kõik arvuti tasemed mängivad mängu lõpuni ja lõpus on kokkuvõte', () => {
    for (const aiLevel of ['easy', 'normal', 'hard'] as const) {
      const g = createGame(scenario({ aiLevel }), ['b', 'r']);
      run(g, 30 * 60 + 5);
      endGame(g);
      expect(g.over).not.toBeNull();
      const v = viewFor(g, 'b');
      expect(v.all).toBe(true);
      expect(v.summary!.b.units).toBe(2);
      expect(v.summary!.b.menLost).toBeLessThanOrEqual(v.summary!.b.men);
    }
  });

  it('pooleli mäng jätkub salvestusest täpselt samamoodi; vana salvestus loetakse ka', () => {
    const g = createGame(scenario(), ['b', 'r']);
    run(g, 300);
    const h = parseGame(JSON.parse(JSON.stringify(serializeGame(g))));
    run(g, 300); run(h, 300);
    expect(h.units).toEqual(g.units);
    const old = JSON.parse(JSON.stringify(serializeGame(createGame(scenario()))));
    for (const k of ['contacts', 'rounds', 'auto', 'dead', 'found', 'eventN']) delete old[k];
    old.events = [{ t: 1, text: 'vana' }];
    for (const u of old.units) for (const k of ['pace', 'mode', 'supp', 'ammo', 'dug', 'hitAt', 'fire', 'manualUntil', 'said']) delete u[k];
    const o = parseGame(old);
    run(o, 10);
    expect(o.units[0].ammo).toBe(100);
    expect(viewFor(o, 'b').events).toEqual([]);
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
    f.units[0].type = 'lennuk';
    expect(() => parseScenario(f)).toThrow();
  });
});

// --- Ilm, tuletoetuse plaan ja kaks plaanikihti ---
describe('ilm ja käsk', () => {
  const base = (over: Partial<Scenario> = {}): Scenario => ({
    id: 'w', name: 'w', bbox: [25, 59, 25.05, 59.03], width: 3000, height: 3000, terrain: flatTerrain(3000, 3000), objectives: [], durationMin: 30, seed: 7,
    units: [
      { id: 'b1', side: 'b', type: 'inf', name: 'B1', x: 500, y: 1500, route: [] },
      { id: 'bm', side: 'b', type: 'mor', name: 'BM', x: 200, y: 1500, route: [] },
      { id: 'r1', side: 'r', type: 'inf', name: 'R1', x: 1100, y: 1500, route: [], roe: 'hold' },
    ], ...over,
  });

  it('udu piirab nähtavust', () => {
    expect(visibleTo(createGame(base()), 'b').has('r1')).toBe(true);
    expect(visibleTo(createGame(base({ weather: parseWeather({ visibility: 300 }) })), 'b').has('r1')).toBe(false);
  });

  it('lumi aeglustab liikumist', () => {
    const run = (snow: number) => {
      const g = createGame(base({ units: base().units.filter((u) => u.id !== 'bm').map((u) => (u.id === 'r1' ? { ...u, x: 2900, y: 100 } : u)), weather: parseWeather({ snow }) }));
      applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [500, 200] });
      for (let i = 0; i < 400; i++) step(g);
      return 1500 - g.units.find((u) => u.id === 'b1')!.y;
    };
    expect(run(60)).toBeLessThan(run(0) * 0.7);
  });

  it('juhuslik ilm on sama seemnega sama ja igal kuul usutav', () => {
    expect(startWeather(base({ weatherMode: 'random' }))).toEqual(startWeather(base({ weatherMode: 'random' })));
    for (let s = 1; s < 200; s++) {
      expect(randomWeather(s, 7).precip).not.toBe('snow');
      expect(randomWeather(s, 7).snow).toBe(0);
    }
  });

  it('tuletoetus käivitub ajal, vastase nägemisel ja käsu peale, üks kord', () => {
    const fire = (id: string, trigger: object) => ({ id, name: id, unit: 'bm', to: [1100, 1500], shell: 'he', rounds: 2, trigger });
    const game = (trigger: object) => createGame(base({ briefs: parseBriefs({ ab: { fires: [fire('f1', trigger)] } }) }));
    const until = (g: GameState, sec: number) => { while (g.t < sec) step(g); };
    const time = game({ kind: 'time', at: 1 });
    until(time, 50); expect(time.fired).toEqual([]);
    until(time, 62); expect(time.fired).toEqual(['f1']);
    expect(time.events.some((e) => e.code === 'firePlan' && e.to === 'b')).toBe(true);
    const enemy = game({ kind: 'enemy', r: 200 });
    until(enemy, 1); expect(enemy.fired).toEqual(['f1']);
    const manual = game({ kind: 'manual' });
    until(manual, 5); expect(manual.fired).toEqual([]);
    expect(applyOrder(manual, 'r', { kind: 'fireTask', unitId: 'bm', task: 'f1' })).toBe(false);
    expect(applyOrder(manual, 'b', { kind: 'fireTask', unitId: 'bm', task: 'f1' })).toBe(true);
    expect(applyOrder(manual, 'b', { kind: 'fireTask', unitId: 'bm', task: 'f1' })).toBe(false);
  });

  it('pool näeb ainult oma käsku ja saab muuta ainult oma üksuste paigutust', () => {
    const sc = base({ briefs: parseBriefs({ ab: { text: { mission: 'sinine' } }, ar: { text: { mission: 'punane' } } }) });
    const mine = scenarioForSide(sc, 'b');
    expect(mine.units.map((u) => u.side)).toEqual(['b', 'b']);
    expect(JSON.stringify(mine)).not.toContain('punane');
    const m = mergeSide(sc, 'b', parseSidePart({
      units: [{ ...sc.units[0], x: -50, y: 900, strength: 200 }, { ...sc.units[0], id: 'uus' }, { ...sc.units[2], x: 1 }],
      graphics: [{ id: 'g', gtype: 'trench', color: 'b', pts: [[1, 1], [2, 2]] }, { id: 'h', gtype: 'trench', color: 'r', pts: [[1, 1]] }],
      brief: { text: { concept: 'oma' } },
    }));
    expect(m.units.map((u) => u.id).sort()).toEqual(['b1', 'bm', 'r1']);
    expect(m.units.find((u) => u.id === 'b1')).toMatchObject({ x: 0, y: 900 });
    expect(m.units.find((u) => u.id === 'b1')!.strength).toBeUndefined();
    expect(m.units.find((u) => u.id === 'r1')!.x).toBe(1100);
    expect(m.graphics!.map((g) => g.id)).toEqual(['g']);
    expect(m.briefs!.b!.text.concept).toBe('oma');
  });
});

describe('meeskonnad', () => {
  it('jagu jaguneb, meeskonnad saavad eri käske ja ühinevad uuesti', () => {
    const g = createGame(scenario());
    expect(applyOrder(g, 'b', { kind: 'split', unitId: 'b2' })).toBe(false); // soomuk ei jagune
    expect(applyOrder(g, 'r', { kind: 'split', unitId: 'b1' })).toBe(false); // vastane ei saa jagada
    expect(applyOrder(g, 'b', { kind: 'split', unitId: 'b1' })).toBe(true);
    const at = (id: string) => g.units.find((u) => u.id === id)!;
    expect(at('b1')).toMatchObject({ name: '1. jagu A', strength: 4, part: { slots: [0, 1, 2, 3] } });
    expect(at('b1~2')).toMatchObject({ name: '1. jagu B', strength: 4, part: { of: 'b1', slots: [4, 5, 6, 7] } });
    // teine meeskond liigub, esimene jääb
    applyOrder(g, 'b', { kind: 'move', unitId: 'b1~2', to: [900, 500] });
    for (let i = 0; i < 400; i++) step(g);
    expect(at('b1').x).toBe(500);
    expect(at('b1~2').x).toBeGreaterThan(700);
    expect(applyOrder(g, 'b', { kind: 'merge', unitId: 'b1' })).toBe(false); // liiga kaugel
    // seis säilib salvestamisel
    const h = parseGame(JSON.parse(JSON.stringify(serializeGame(g))));
    expect(h.units.find((u) => u.id === 'b1~2')!.part!.of).toBe('b1');
    // ühinemisel jääb meeste arv samaks
    at('b1~2').x = 550; at('b1~2').hp = 50; at('b1~2').path = [];
    applyOrder(g, 'b', { kind: 'merge', unitId: 'b1' });
    expect(at('b1~2')).toBeUndefined();
    expect(at('b1')).toMatchObject({ name: '1. jagu', strength: 8, hp: 75 });
    expect(at('b1').part).toBeUndefined();
    expect(men(at('b1'))).toBe(6);
  });

  it('jagamine ei anna tulejõudu juurde ja kaotatud jagu loetakse üks kord', () => {
    const near = (split: boolean) => {
      const g = createGame(scenario({ units: [
        { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 500, route: [] },
        { id: 'r1', side: 'r', type: 'inf', name: '1. jagu', x: 700, y: 500, route: [], roe: 'hold' },
      ] }));
      if (split) { applyOrder(g, 'b', { kind: 'split', unitId: 'b1' }); g.units.find((u) => u.id === 'b1~2')!.x = 500; g.units.find((u) => u.id === 'b1~2')!.y = 500; }
      for (let i = 0; i < 120; i++) step(g);
      return g;
    };
    const lost = (g: GameState) => 100 - g.units.find((u) => u.id === 'r1')!.hp;
    expect(lost(near(false))).toBeGreaterThan(3);
    expect(lost(near(true)) / lost(near(false))).toBeCloseTo(1, 0);
    const g = near(true);
    for (const u of g.units) if (u.side === 'b') u.hp = 0;
    step(g);
    expect(g.kills.r).toBe(1);
    expect(viewFor(g, 'b').summary!.b).toMatchObject({ units: 1, unitsLost: 1, men: 8, menLost: 8 });
  });
});

describe('kaevumine', () => {
  const dug = (min: number, extra: Partial<Scenario> = {}) => {
    const g = createGame(scenario({ durationMin: 600, ...extra, units: scenario().units.map((u) => ({ ...u, roe: 'hold' as const, ...(u.id === 'b1' ? { dig: 2 as const } : {}) })) }));
    for (let i = 0; i < min * 120; i++) step(g);
    return g;
  };
  it('tunniga kaevikut valmis ei saa, kolme tunniga saab', () => {
    const at = (min: number) => dug(min).units.find((u) => u.id === 'b1')!.dug;
    const one = at(60), three = at(181);
    expect(one).toBeCloseTo(1, 1);
    expect(three).toBe(2);
    expect(protection(one, 'indirect')).toBeGreaterThan(0.7);
    expect(protection(three, 'indirect')).toBeLessThan(0.3);
    expect(digLeft(0, 2)).toBe(180);
    expect(digLeft(1, 2)).toBe(120);
    // aeg on mängu seadistuses muudetav
    expect(dug(61, { digMin: 60 }).units.find((u) => u.id === 'b1')!.dug).toBe(2);
  });

  it('liikumine tühistab kaevumise, käsk jätkab seda uues kohas', () => {
    const g = createGame(scenario({ units: scenario().units.map((u) => (u.id === 'b1' ? { ...u, dig: 2 as const, dugIn: true } : u)) }));
    const u = g.units.find((x) => x.id === 'b1')!;
    expect(u.dug).toBe(2);
    applyOrder(g, 'b', { kind: 'move', unitId: 'b1', to: [600, 500] });
    step(g);
    expect(u.dug).toBe(0);
    applyOrder(g, 'b', { kind: 'dig', unitId: 'b1', level: 3 });
    expect(u.path).toEqual([]);
    expect(u.digTo).toBe(3);
    expect(applyOrder(g, 'b', { kind: 'dig', unitId: 'b2', level: 2 })).toBe(false); // soomuk ei kaevu
  });
});

describe('droonid ja kahjude hindamine', () => {
  const duel = (seed: number, dig?: 3) => createGame(scenario({
    seed, weather: { precip: 'none', intensity: 0, visibility: 20000, wind: 0, windDir: 0, temp: 15, snow: 0 },
    units: [
      { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 500, y: 2500, route: [], roe: 'hold', drones: { fpv: 1, isr: 1 } },
      { id: 'r1', side: 'r', type: 'inf', name: '1. jagu', x: 2000, y: 2500, route: [], roe: 'hold', ...(dig ? { dig, dugIn: true } : {}) },
    ],
  }));
  const run = (g: GameState, s: number) => { for (let i = 0; i < s * 2; i++) step(g); };

  it('luuredroon näeb vastast, FPV ründab ja kumbki pool saab oma hinnangu', () => {
    let hits = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = duel(seed);
      expect(visibleTo(g, 'b').has('r1')).toBe(false);
      expect(applyOrder(g, 'b', { kind: 'isr', unitId: 'b1', to: [2000, 2500] })).toBe(true);
      run(g, 140);
      expect(visibleTo(g, 'b').has('r1')).toBe(true);
      expect(applyOrder(g, 'b', { kind: 'fpv', unitId: 'b1', to: [2000, 2500] })).toBe(true);
      expect(applyOrder(g, 'b', { kind: 'fpv', unitId: 'b1', to: [2000, 2500] })).toBe(false); // ainult üks oli
      run(g, 90);
      if (!g.damage.length) { expect(g.events.some((e) => e.code === 'fpvMiss')).toBe(true); continue; }
      hits++;
      expect(g.damage[0]).toMatchObject({ side: 'r', unit: 'r1', cause: 'fpv', src: 'b1' });
      const b = viewFor(g, 'b').events, r = viewFor(g, 'r').events;
      // ründaja saab ainult hinnangu, täpse kaotuse teab kannatanu
      expect(b.some((e) => e.code === 'bda' && e.p.lost === undefined && e.p.unit === undefined)).toBe(true);
      expect(b.some((e) => e.code === 'damage')).toBe(false);
      expect(r.find((e) => e.code === 'damage')!.p).toMatchObject({ cause: 'fpv', lost: g.damage[0].lost, of: 8 });
      expect(r.some((e) => e.code === 'bda')).toBe(false);
      expect(viewFor(g, 'b').damage).toBeUndefined();
      expect(parseGame(JSON.parse(JSON.stringify(serializeGame(g)))).damage).toEqual(g.damage);
    }
    expect(hits).toBeGreaterThan(2);
  });

  it('kaevunud üksus kaotab heite ja FPV tõttu vähem', () => {
    const loss = (dig?: 3) => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const g = duel(seed, dig);
        applyOrder(g, 'b', { kind: 'isr', unitId: 'b1', to: [2000, 2500] });
        run(g, 140);
        applyOrder(g, 'b', { kind: 'drop', unitId: 'b1' });
        applyOrder(g, 'b', { kind: 'fpv', unitId: 'b1', to: [2000, 2500] });
        run(g, 90);
        n += 100 - (g.units.find((u) => u.id === 'r1')?.hp ?? 0);
      }
      return n;
    };
    expect(loss(3)).toBeLessThan(loss() * 0.5);
  });

  it('kaugtule tulemus on teadmata, kui sihtkohta keegi ei näe', () => {
    const g = createGame(scenario({ units: scenario().units.map((u) => ({ ...u, roe: 'hold' as const })) }));
    applyOrder(g, 'r', { kind: 'fire', unitId: 'r2', to: [3000, 1500], shell: 'he' });
    run(g, 120);
    expect(g.events.filter((e) => e.code === 'bdaUnknown' && e.to === 'r')).toHaveLength(1);
  });

  it('tugeva tuulega droonid ei lenda ja vastane näeb drooni ainult lähedalt', () => {
    const g = duel(1);
    g.weather.wind = 15;
    expect(applyOrder(g, 'b', { kind: 'isr', unitId: 'b1', to: [2000, 2500] })).toBe(false);
    g.weather.wind = 0;
    applyOrder(g, 'b', { kind: 'isr', unitId: 'b1', to: [2000, 2500] });
    run(g, 5);
    expect(viewFor(g, 'b').drones).toHaveLength(1);
    expect(viewFor(g, 'r').drones).toHaveLength(0);
    run(g, 130);
    expect(viewFor(g, 'r').drones[0].from).toBeUndefined();
    run(g, 20 * 60);
    expect(g.drones).toHaveLength(0);
    expect(g.units.find((u) => u.id === 'b1')!.drones!.isr).toBe(1);
  });
});

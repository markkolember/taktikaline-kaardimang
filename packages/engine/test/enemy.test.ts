import { describe, expect, it } from 'vitest';
import {
  ENEMY_KEYS, FORCES, Terrain, applyEnemy, applyOrder, armsOf, arrange, arrangeRules, canEnter, createGame, defaultEnemy, dist, enemyTypes, findPath, flatTerrain, forceOf, forceOrg, forcePack, marchSize, parseEnemies,
  parseEnemy, parseGame, parseScenario, scenarioForSide, serializeGame, serializeScenario, sheetOf, step, validateOrg, viewFor, withGo, type EnemyKey, type EnemySheet, type GameState, type Scenario, type UnitPlan,
} from '../src/index.js';

// --- Abivahendid ---
const unit = (id: string, side: 'b' | 'r', type: UnitPlan['type'], x: number, y: number, ch: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...ch });
const scenario = (units: UnitPlan[], ch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 's', bbox: [25, 59, 25.1, 59.05], width: 7000, height: 4000, terrain: flatTerrain(7000, 4000), units, objectives: [], durationMin: 120, seed: 7, startMin: 720, month: 6, ...ch,
});
const reload = (s: Scenario) => parseScenario(JSON.parse(JSON.stringify(serializeScenario(s))));
const run = (g: GameState, sec: number, until?: () => boolean) => { for (let i = 0; i < sec * 2 && !g.over && !until?.(); i++) step(g); };
const count = (pack: { type: string }[], type: string) => pack.filter((u) => u.type === type).length;
const sheetWith = (key: EnemyKey, ch: (s: EnemySheet) => void) => { const s = defaultEnemy(key); ch(s); return parseEnemy(key, s); };
const span = (v: number[]) => Math.max(...v) - Math.min(...v);

describe('Markko antud koosseisud', () => {
  it('õhudessant: igal jaol BMD, kompaniis 3 tanki ja 81 mm miinipildujajagu', () => {
    const p = forcePack(forceOf('airborne')!, 'r', 'coy');
    expect([count(p, 'inf'), count(p, 'bmd2') - 1, count(p, 'tank'), count(p, 'mor81')]).toEqual([9, 9, 3, 1]);
    const org = forceOrg(forceOf('airborne')!, 'r');
    expect(org.filter((n) => n.kind === 'sqd' && n.kit?.veh.some((v) => v.key === 'bmd2' && v.n === 1))).toHaveLength(27);
    expect(org.filter((n) => n.kit?.veh.some((v) => v.key === 'tankr' && v.n === 3))).toHaveLength(3);
    expect(org.filter((n) => n.kit?.wpn.some((v) => v.key === 'mor82r' && v.n === 3))).toHaveLength(3);
  });

  it('motolaskurid: igal jaol MT-LB, rühmas AGS, pataljonil 3 miinipildujajagu ja juhtimispunkt, tankid ainult tugevdusena', () => {
    const f = forceOf('motor')!, p = forcePack(f, 'r', 'coy'), org = forceOrg(f, 'r');
    expect([count(p, 'inf'), count(p, 'mtlb') - 1, count(p, 'ags'), count(p, 'mor'), count(p, 'tank')]).toEqual([9, 9, 3, 1, 0]);
    expect(org.filter((n) => n.kit?.wpn.some((v) => v.key === 'mor120' && v.n === 3))).toHaveLength(3);
    expect(org.some((n) => n.name === 'Juhtimispunkt')).toBe(true);
    expect(org.some((n) => n.name.startsWith('Tankikompanii'))).toBe(false);
    const more = sheetWith('motor', (s) => { s.structure.tankCoy = 10; });
    expect(forceOrg(f, 'r', more).flatMap((n) => n.kit?.veh ?? []).filter((v) => v.key === 'tankr').map((v) => v.n)).toEqual([3, 3, 4]);
    expect(count(forcePack(f, 'r', 'coy', 1, more), 'tank')).toBe(3);
  });

  it('MT-LB kuulipilduja on efektiivne 1800 m ja häiriv 2000 m, AGS laseb 700 ja 1700 m', () => {
    expect(armsOf({}, 'mtlb')).toMatchObject({ range: 1800, far: 2000 });
    expect(armsOf({}, 'ags')).toMatchObject({ range: 700, lob: 1700 });
    // efektiivsest kaugem laskekaugus tõuseb koos efektiivsega
    expect(armsOf({ arms: { mtlb: { range: 2500 } } }, 'mtlb').far).toBe(2500);
    const at = (d: number, arms?: Scenario['arms']) => {
      const g = createGame(scenario([unit('va', 'r', 'mtlb', 1000, 1000), unit('jagu', 'b', 'inf', 1000 + d, 1000, { roe: 'hold' }), unit('silm', 'r', 'rec', 1000 + d, 1300, { roe: 'hold' })], { arms }));
      let supp = 0;
      run(g, 60, () => { supp = Math.max(supp, g.units.find((u) => u.id === 'jagu')?.supp ?? 100); return false; });
      return { lost: 100 - (g.units.find((u) => u.id === 'jagu')?.hp ?? 0), supp };
    };
    const near = at(1750), far = at(1950), none = at(2050);
    expect(near.lost).toBeGreaterThan(0);
    expect(far.lost).toBeLessThan(near.lost * 0.3);
    expect(far.supp).toBeGreaterThan(5);
    expect(none).toEqual({ lost: 0, supp: 0 });
    expect(at(2050, { mtlb: { far: 2300 } }).supp).toBeGreaterThan(0);
  });
});

describe('vastase leht', () => {
  it('struktuuri muutmine muudab puud ja komplekti, kõik alluvused on olemas', () => {
    for (const key of ENEMY_KEYS) for (const x of [{ coys: 1, plts: 1, sqds: 1 }, { coys: 4, plts: 4, sqds: 4, tanks: 10, ags: 3, coyTubes: 9, bnMor: 4, tankCoy: 14, guns: 6, at: 4, recon: 6 }, { ags: 0, bnMor: 0, coyTubes: 0, hq: 0, guns: 0, at: 0, recon: 0, tanks: 0 }]) {
      const s = parseEnemy(key, { structure: x }), f = forceOf(key)!, nodes = validateOrg([...forceOrg(f, 'b', s), ...forceOrg(f, 'r', s)]), ids = new Set(nodes.map((n) => n.id));
      for (const size of ['plt', 'coy'] as const) for (const coy of [1, 2, 3, 4]) {
        const p = forcePack(f, 'r', size, coy, s);
        expect(p.filter((u) => !ids.has(u.org)), `${key} ${size}`).toEqual([]);
        expect(count(p, 'inf')).toBe(s.structure.sqds * (size === 'plt' ? 1 : s.structure.plts));
      }
    }
  });

  it('kontroll piirab väärtused ja täidab puuduva vaikimisi', () => {
    expect(parseEnemy('motor', undefined)).toEqual(defaultEnemy('motor'));
    const s = parseEnemy('motor', { structure: { coys: 99, men: 50 }, attack: { width: 'x', gap: -5 }, march: { roads: { large: 7 } }, arms: { mtlb: { far: 2400 }, jama: {} }, go: { mtlb: { forest: 20, open: 80 } } });
    expect(s.structure).toMatchObject({ coys: 4, men: 11, plts: 3 });
    expect([s.attack.width, s.attack.gap, s.march.roads.large]).toEqual([500, 30, 2]);
    expect(s.arms).toEqual({ mtlb: { far: 2400 } });
    expect(s.go).toEqual({ mtlb: { forest: 20 } });
    expect(parseEnemies({ r: { key: 'muu', sheet: {} }, b: 3 })).toBeUndefined();
    expect(enemyTypes('airborne', defaultEnemy('airborne').structure)).toEqual(['inf', 'bmd2', 'tank', 'mor81', 'brdm']);
  });

  it('plaani läheb koopia: uus leht asendab vana lehe väärtused, käsitsi muudetu jääb', () => {
    const one = sheetWith('motor', (s) => { s.arms.mtlb = { range: 1500 }; s.go.mtlb = { forest: 20 }; }), two = sheetWith('motor', (s) => { s.arms.ags = { lob: 1500 }; });
    const a = applyEnemy({ arms: { inf: { range: 400 } } } as Partial<Scenario> as Scenario, 'r', 'motor', one);
    expect(a.arms).toEqual({ inf: { range: 400 }, mtlb: { range: 1500 } });
    expect(sheetOf(a, 'r')).toEqual(one);
    const b = applyEnemy(a, 'r', 'motor', two);
    expect(b.arms).toEqual({ inf: { range: 400 }, ags: { lob: 1500 } });
    expect(b.go).toBeUndefined();
    expect(sheetOf({ ...b, doctrine: { r: 'airborne' } }, 'r')).toBeUndefined();
  });

  it('säilib failis ja pooleli mängus, vastaspoolele ei saadeta', () => {
    const sheet = sheetWith('motor', (s) => { s.go.mtlb = { forest: 30 }; s.attack.width = 900; });
    const sc = reload(applyEnemy(scenario([unit('a', 'b', 'inf', 500, 500), unit('v', 'r', 'mtlb', 6000, 500)]), 'r', 'motor', sheet));
    expect(sheetOf(sc, 'r')).toEqual(sheet);
    const g = parseGame(JSON.parse(JSON.stringify(serializeGame(createGame(sc, ['r'])))));
    expect(g.scenario.terrain.go?.mtlb?.[Terrain.forest]).toBe(0.3);
    expect(scenarioForSide(sc, 'b').enemy).toBeUndefined();
    expect(JSON.stringify(viewFor(g, 'b'))).not.toMatch(/deployAt|structure/);
  });
});

describe('maastiku läbivus ja teede eelistus', () => {
  /** Mets keskel üle kogu kaardi, põhjas (y 500) kitsas tee läbi metsa. */
  const wood = () => { const t = flatTerrain(7000, 4000); for (let y = 0; y < t.h; y++) for (let x = 100; x < 140; x++) t.data[y * t.w + x] = y === 20 ? Terrain.gravel : Terrain.forest; return t; };
  it('lubatud mets avab masinale otsetee, keelatud lagi maa jätab ta kohale', () => {
    const direct = (g: ReturnType<typeof wood>) => findPath(g, 'mtlb', [500, 3000], [6000, 3000])?.every((p) => p[1] > 1500);
    expect(direct(wood())).toBe(false);
    expect(direct(withGo(wood(), { mtlb: { forest: 40 } }))).toBe(true);
    expect(canEnter('mtlb', Terrain.forest, withGo(wood(), { mtlb: { forest: 40 } }))).toBe(true);
    const g = createGame(reload(scenario([unit('v', 'r', 'mtlb', 500, 3000), unit('a', 'b', 'inf', 6900, 100, { roe: 'hold' })], { terrain: wood(), go: { mtlb: { forest: 40 } } })));
    applyOrder(g, 'r', { kind: 'move', unitId: 'v', to: [6000, 3000] });
    let deep = 0;
    run(g, 1500, () => { const v = g.units.find((u) => u.id === 'v')!; if (v.x > 2600 && v.x < 3400 && v.y > 2500) deep++; return v.x > 5900; });
    expect(deep).toBeGreaterThan(20);
    expect(g.units.find((u) => u.id === 'v')!.x).toBeGreaterThan(5900);
  });

  it('arvuti vastane läheb rännakul eelistatud teed mööda', () => {
    // kaks teed: otse asfalt (y 2000) ja kõrval kruus (y 3000)
    const t = flatTerrain(7000, 4000);
    for (let x = 0; x < t.w; x++) { t.data[80 * t.w + x] = Terrain.road; t.data[120 * t.w + x] = Terrain.gravel; }
    const went = (large: 0 | 2, gravel: 0 | 2) => {
      const sheet = sheetWith('motor', (s) => { s.march.roads = { large, small: 1, gravel, track: 1 }; s.march.hide = 0; s.march.land.open = 0; s.attack.prep = 0; s.attack.echelons = 1; });
      const g = createGame(reload(applyEnemy(scenario([unit('v', 'r', 'mtlb', 6800, 2400, { org: 'r.1.1.1' }), unit('j', 'r', 'inf', 6800, 2420, { org: 'r.1.1.1', strength: 7 }), unit('a', 'b', 'inf', 100, 100, { roe: 'hold' })],
        { terrain: t, objectives: [{ id: 'o', name: 'O', x: 600, y: 2400, value: 10 }] }), 'r', 'motor', sheet)), ['r']);
      const on = { road: 0, gravel: 0 };
      run(g, 700, () => { const v = g.units.find((u) => u.id === 'v')!; if (v.x < 6000 && v.x > 2500) { if (Math.abs(v.y - 2012) < 40) on.road++; if (Math.abs(v.y - 3012) < 40) on.gravel++; } return v.x < 2500; });
      return on;
    };
    const asphalt = went(2, 0), gravel = went(0, 2);
    expect(asphalt.road).toBeGreaterThan(asphalt.gravel);
    expect(gravel.gravel).toBeGreaterThan(gravel.road);
  });
});

describe('arvuti järgib lehe taktikat', () => {
  const field = (key: EnemyKey, sheet: EnemySheet, redAt: number, goalAt: number) => {
    const f = FORCES.find((x) => x.key === key)!;
    const reds = forcePack(f, 'r', 'coy', 1, sheet).map((p, i) => unit(`r${i}`, 'r', p.type, Math.min(6950, redAt - p.fwd * 0.5), 2000 + p.lat, { org: p.org, ...(p.men ? { strength: p.men } : {}) }));
    const sc = scenario([...reds, unit('kaugel', 'b', 'inf', 100, 100, { roe: 'hold' })], { objectives: [{ id: 'o', name: 'O', x: goalAt, y: 2000, value: 10 }] });
    return createGame(reload(applyEnemy(sc, 'r', key, sheet)), ['r']);
  };
  /** Esimese ešeloni masinate laius hetkel, kui nad jõuavad hargnemise jooneni. */
  const width = (w: number) => {
    const g = field('motor', sheetWith('motor', (s) => { s.attack.width = w; s.attack.gap = 400; s.attack.prep = 0; }), 5500, 1000), cross = new Map<string, number>();
    run(g, 1500, () => { for (const u of g.units) if (u.type === 'mtlb' && !g.staff?.r?.second.includes(u.id) && !g.staff?.r?.rear?.includes(u.id) && u.x < 2090 && !cross.has(u.id)) cross.set(u.id, u.y); return cross.size >= 6; });
    expect(cross.size).toBe(6);
    return span([...cross.values()]);
  };
  it('lahingrivi laius hargnemisel tuleb lehelt', () => {
    const narrow = width(300), wide = width(1200);
    expect(narrow).toBeLessThan(550);
    expect(wide).toBeGreaterThan(800);
    expect(wide).toBeLessThan(1500);
  });

  it('teine ešelon püsib lehe sügavuse kaugusel ja ühe ešeloniga lähevad kõik korraga', () => {
    const behind = (depth: number) => {
      const g = field('motor', sheetWith('motor', (s) => { s.attack.depth = depth; s.attack.prep = 0; s.structure.guns = 0; }), 5500, 600);
      run(g, 420);
      const st = g.staff!.r!, mean = (ids: string[]) => { const l = g.units.filter((u) => ids.includes(u.id) && u.type === 'mtlb'); return l.reduce((n, u) => n + u.x, 0) / l.length; };
      expect(st.second.length).toBeGreaterThan(0);
      return mean(st.second) - mean(st.first);
    };
    expect(behind(2500)).toBeGreaterThan(behind(700) + 700);
    const one = field('motor', sheetWith('motor', (s) => { s.attack.echelons = 1; }), 5500, 600);
    run(one, 20);
    expect(one.staff!.r!.second).toEqual([]);
  });

  it('kolonnis lähevad masinad teele lehe vahega ning juhtimismasin jääb taha', () => {
    const start = (spacing: number) => { const g = field('motor', sheetWith('motor', (s) => { s.march.spacing = spacing; s.attack.prep = 0; }), 5500, 600); run(g, 10); return Math.max(...Object.values(g.staff!.r!.start!)); };
    expect(start(200)).toBeGreaterThan(start(20) + 60);
    const g = field('motor', sheetWith('motor', (s) => { s.attack.prep = 0; }), 5500, 1000), lead = g.units.find((u) => u.type === 'mtlb' && u.org === 'r.1')!;
    run(g, 2400, () => g.control.o === 'r');
    expect(g.control.o).toBe('r');
    expect(dist(g.units.find((u) => u.id === lead.id)!, { x: 1000, y: 2000 })).toBeGreaterThan(600);
  });

  it('kaitses võtab pool lehe laiuse ja kaevub, valmis plaanitud positsioonid jäävad', () => {
    const hold = (w: number, dig?: 2) => {
      const sheet = sheetWith('motor', (s) => { s.defend.width = w; }), base = field('motor', sheet, 3000, 3000), units = base.scenario.units.map((u) => (dig && u.type === 'inf' && u.side === 'r' ? { ...u, dig } : u));
      const g = createGame({ ...base.scenario, units }, ['r']);
      g.command = { r: { coa: 'defend', why: '', by: 'rules', level: 'normal' } };
      const from = new Map(g.units.map((u) => [u.id, { x: u.x, y: u.y }]));
      run(g, 1500);
      const inf = g.units.filter((u) => u.side === 'r' && u.type === 'inf');
      return { width: span(inf.map((u) => u.y)), dug: inf.every((u) => u.dug > 0), moved: Math.max(...inf.map((u) => dist(u, from.get(u.id)!))) };
    };
    const narrow = hold(500), wide = hold(1800);
    expect(narrow.width).toBeLessThan(750);
    expect(wide.width).toBeGreaterThan(1400);
    expect(wide.dug).toBe(true);
    const ready = hold(1800, 2);
    expect(ready.width).toBeLessThan(1400);
  });

  it('ilma lehe koopiata mäng (vanem plaan) käib vanade arvudega', () => {
    const g = field('motor', defaultEnemy('motor'), 5500, 1000), old = createGame({ ...g.scenario, enemy: undefined }, ['r']);
    run(old, 20);
    expect(old.staff!.r).toMatchObject({ prep: old.staff!.r!.prep });
    expect([old.staff!.r!.slot, old.staff!.r!.rear, old.posts]).toEqual([undefined, undefined, undefined]);
    expect(old.staff!.r!.prep).toBeGreaterThanOrEqual(300);
  });

  it('mõlemad vastased võtavad lehe järgi eesmärgi ka kaitstuna', () => {
    for (const key of ENEMY_KEYS) {
      const g = field(key, defaultEnemy(key), 5500, 1000);
      for (const [i, y] of [1900, 2100].entries()) { const u = structuredClone(g.units.find((x) => x.id === 'kaugel')!); Object.assign(u, { id: `b${i}`, name: `b${i}`, x: 1000, y, home: [1000, y], dug: 2, digTo: 2, roe: 'free' }); g.units.push(u); }
      run(g, 5400, () => g.control.o === 'r');
      expect(g.control.o, key).toBe('r');
    }
  });
});

describe('rivistus kaardil', () => {
  it('nupud „Lahingurivi“ ja „Rännak“ kasutavad lehe laiust, sügavust ja kolonnide arvu', () => {
    const s = sheetWith('motor', (x) => { x.attack.width = 800; x.attack.depth = 900; x.march.files = 2; x.march.spacing = 80; }), r = arrangeRules('motor', undefined, s);
    const units = [1, 2, 3].flatMap((p) => [1, 2, 3].flatMap((k) => (['inf', 'mtlb'] as const).map((type) => ({ id: `${type}${p}${k}`, type, org: `r.1.${p}.${k}` }))));
    const f = { width: 7000, height: 4000, terrain: flatTerrain(7000, 4000) };
    expect(arrange(f, units, 'line', [3000, 2000], 0, { ...r, gap: 200 })).toMatchObject({ width: 800, depth: 900 });
    expect(arrange(f, units, 'march', [3000, 2000], 0, r)).toMatchObject({ rows: 2, width: 50 });
    expect(marchSize(s).width).toBe(50);
    expect(marchSize(sheetWith('motor', (x) => { x.march.files = 1; })).depth).toBe(700);
  });
});

describe('omade taktika leht', () => {
  const units = () => [1, 2, 3, 4, 5, 6].map((i) => unit(`b${i}`, 'b', 'inf', 800, 1500 + i * 120, { org: `b.1.${Math.ceil(i / 2)}.${i}` }));
  const own = (ch: (s: EnemySheet) => void) => { const s = defaultEnemy('own'); ch(s); return parseEnemy('own', s); };
  const game = (sc: Scenario) => { const g = createGame(sc, ['b', 'r']); run(g, 20); return g; };
  const sc = (ch: Partial<Scenario>) => reload(scenario([...units(), unit('r1', 'r', 'inf', 6500, 2000)], { objectives: [{ id: 'o', name: 'o', x: 4500, y: 2000, r: 150 }] as Scenario['objectives'], ...ch }));
  it('arvuti järgib lehte ka sinistel, ilma leheta kehtivad üldised reeglid', () => {
    const sheet = own((s) => { s.attack.echelons = 2; s.attack.flank = 500; });
    const withSheet = sc(applyEnemy({}, 'b', 'own', sheet) as Partial<Scenario>);
    expect(sheetOf(withSheet, 'b')).toEqual(sheet);
    const staff = game(withSheet).staff?.b;
    expect(staff?.second.length).toBeGreaterThan(0); expect(staff?.wing.length).toBeGreaterThan(0);
    expect(game(sc({ doctrine: { b: 'own' } })).staff?.b).toBeUndefined();
    expect(game(sc({})).staff?.b).toBeUndefined();
  });
  it('punased siniste lehte ei näe', () => {
    const s = sc(applyEnemy({}, 'b', 'own', defaultEnemy('own')) as Partial<Scenario>);
    expect(scenarioForSide(s, 'r').enemy).toBeUndefined();
    expect(scenarioForSide(s, 'b').enemy?.b?.key).toBe('own');
  });
});

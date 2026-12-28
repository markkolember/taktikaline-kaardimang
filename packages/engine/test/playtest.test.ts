import { describe, expect, it } from 'vitest';
import {
  CAPTURE_TIME, CLOSE_SPOT, CONTROL_RADIUS, HALT_GAP, Terrain, applyOrder, createGame, flatTerrain, jump, men, parseGame, serializeGame, step, visibleTo,
  type GameState, type Scenario, type Side, type UnitPlan,
} from '../src/index.js';

/** Mänguproovis 27.12.2026 leitud vead: igale oma kontroll. */
const u = (id: string, side: Side, type: UnitPlan['type'], x: number, y: number, extra: Partial<UnitPlan> = {}): UnitPlan => ({ id, side, type, name: id, x, y, route: [], ...extra });
const scenario = (units: UnitPlan[], extra: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 'Proov', bbox: [24, 59, 24.07, 59.036], width: 4000, height: 4000, terrain: flatTerrain(4000, 4000, 25), durationMin: 60, seed: 3,
  startMin: 720, month: 6, objectives: [{ id: 'o', name: 'OBJ', x: 2000, y: 2000, value: 10 }], units, ...extra,
});
const run = (g: GameState, s: number, each?: () => void | boolean) => { for (let i = 0; i < s * 2; i++) { step(g); if (each?.()) return; } };
const codes = (g: GameState, code: string) => g.events.filter((e) => e.code === code);
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Mets, mille serv on eesmärgist 25 m idas: vastane 131 m kaugusel on eesmärgilt vaadates üle 100 m metsa sees. */
function woods() {
  const t = flatTerrain(4000, 4000, 25);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (x * 25 >= 2000 && x * 25 < 2400) t.data[y * t.w + x] = Terrain.forest;
  return t;
}
/** Kaugel seisev vastane, et mäng ei lõpeks. */
const far = u('kaugel', 'r', 'sisu', 3900, 3900, { roe: 'hold' });
const crowd = (type: UnitPlan['type'], n: number, x: number, y: number, gap = 5) => Array.from({ length: n }, (_, i) => u(`b${i}`, 'b', type, x, y + (i - n / 2) * gap));

describe('eesmärgi võtmine', () => {
  it('10 üksust eesmärgil leiavad 131 m kaugusel varjes oleva jao ja võtavad eesmärgi 10 minutiga', () => {
    for (const type of ['cv90', 'inf'] as const) {
      const g = createGame(scenario([...crowd(type, 10, 1974, 2000), u('va', 'r', 'inf', 2131, 2000, { dig: 2, dugIn: true, roe: 'hold' })], { terrain: woods(), defaultMode: 'attack' }));
      g.control.o = 'r';
      expect(visibleTo(g, 'b').has('va')).toBe(false);
      run(g, 600, () => g.control.o === 'b' && codes(g, 'contact').some((e) => e.to === 'b'));
      expect(codes(g, 'contact').some((e) => e.to === 'b')).toBe(true);
      expect(g.control.o).toBe('b');
    }
  });

  it('vallutamise missiooni täitnud üksused otsivad varjes vastase üles, taandunud üksused jäävad paigale', () => {
    const g = createGame(scenario([u('c1', 'b', 'cv90', 1940, 2000), u('c2', 'b', 'cv90', 1940, 2060), u('j1', 'r', 'inf', 2126, 2000), u('j2', 'r', 'inf', 2125, 2040)], { terrain: woods() }));
    g.control.o = 'b';
    for (const x of g.units) x.mission = { kind: x.side === 'r' ? 'seize' : 'withdraw', to: x.side === 'r' ? [2000, 2000] : [x.x, x.y], done: true };
    for (const x of g.units) x.mode = x.side === 'r' ? 'defend' : 'manual';
    expect(visibleTo(g, 'r').size).toBe(0);
    let shots = 0;
    run(g, 600, () => { shots += g.shots.length; });
    expect(codes(g, 'contact').length).toBeGreaterThan(0);
    expect(shots).toBeGreaterThan(0);
    for (const x of g.units) if (x.side === 'b') expect(x.x).toBe(1940);
  });

  it('eesmärgi võtnud missiooniga üksus enam ringi ei liigu', () => {
    const g = createGame(scenario([u('j1', 'b', 'inf', 2020, 2000), far]));
    Object.assign(g.units[0], { mission: { kind: 'seize', to: [2000, 2000], done: true }, mode: 'defend' });
    run(g, 120);
    expect(g.control.o).toBe('b');
    expect(g.units[0].x).toBe(2020);
  });

  it('ülekaal peab kestma ja olema sama suur kui kaitstud positsiooni ründamisel', () => {
    const own = (n: number, need = 3) => {
      const g = createGame(scenario([...crowd('inf', n, 1950, 2000, 10).map((x) => ({ ...x, roe: 'hold' as const })), u('va', 'r', 'inf', 2050, 2000, { roe: 'hold' })], { odds: { need, effect: 100 } }));
      g.control.o = 'r';
      const at: number[] = [];
      run(g, CAPTURE_TIME * 2, () => { if (g.control.o === 'b') { at.push(g.t); return true; } });
      return at[0];
    };
    expect(own(3)).toBeCloseTo(CAPTURE_TIME, 0);
    expect(own(2)).toBeUndefined();
    expect(own(2, 2)).toBeCloseTo(CAPTURE_TIME, 0);
    expect(own(3, 4)).toBeUndefined();
    // seadistus 1 ei tee eesmärki võrdsete jõudude vahel edasi-tagasi käivaks
    expect(own(1, 1)).toBeUndefined();
  });

  it('ülekaalu aeg algab katkestuse järel uuesti ja säilib salvestuses', () => {
    let g = createGame(scenario([...crowd('inf', 3, 1950, 2000, 10).map((x) => ({ ...x, roe: 'hold' as const })), u('va', 'r', 'inf', 2050, 2000, { roe: 'hold' })]));
    g.control.o = 'r';
    run(g, CAPTURE_TIME - 20);
    g = parseGame(JSON.parse(JSON.stringify(serializeGame(g))));
    expect(g.press!.o.t).toBeGreaterThan(CAPTURE_TIME - 25);
    const b0 = g.units.find((x) => x.id === 'b0')!;
    b0.x = 1500; step(g); b0.x = 1950;
    run(g, CAPTURE_TIME - 20);
    expect(g.control.o).toBe('r');
    run(g, 30);
    expect(g.control.o).toBe('b');
  });

  it('väga lähedalt märgatakse vastast ka öösel metsas', () => {
    const at = (d: number) => {
      const g = createGame(scenario([u('b', 'b', 'inf', 2050, 2000), u('r', 'r', 'inf', 2050 + d, 2000, { dig: 2, dugIn: true })], { terrain: woods(), startMin: 0, month: 12 }));
      return visibleTo(g, 'b').has('r');
    };
    expect(at(CLOSE_SPOT - 5)).toBe(true);
    expect(at(CLOSE_SPOT + 15)).toBe(false);
  });
});

describe('üksuste kohad ja masinad', () => {
  it('eesmärgile läinud masinad ei seisa samas punktis, ka siis, kui eesmärk on metsas', () => {
    const terrain = flatTerrain(4000, 4000, 25);
    for (let y = 72; y < 88; y++) for (let x = 72; x < 88; x++) terrain.data[y * terrain.w + x] = Terrain.forest;
    const g = createGame(scenario([...crowd('cv90', 10, 800, 2000, 50), far], { terrain, defaultMode: 'attack' }));
    run(g, 1200);
    const still = g.units.filter((x) => x.side === 'b' && !x.path.length);
    expect(still.length).toBeGreaterThanOrEqual(8);
    for (const a of still) for (const b of still) if (a !== b) expect(near(a, b)).toBeGreaterThan(20);
  });

  it('rünnaku käitumisega jalavägi sõidab masinaga ja tuleb enne eesmärki maha', () => {
    const go = (mode: 'attack' | 'manual') => {
      const g = createGame(scenario([u('jagu', 'b', 'inf', 300, 2000), u('masin', 'b', 'cv90', 340, 2000), far], { defaultMode: mode }));
      let rode = false;
      run(g, 900, () => { rode ||= g.units.some((x) => x.cargo?.some((c) => c.id === 'jagu')); });
      return { rode, off: g.units.find((x) => x.id === 'jagu') };
    };
    const a = go('attack');
    expect(a.rode).toBe(true);
    expect(near(a.off!, { x: 2000, y: 2000 })).toBeLessThan(CONTROL_RADIUS);
    expect(go('manual').rode).toBe(false);
  });

  it('masina peale, mida mängija ise juhib, omal algatusel ei minda', () => {
    const g = createGame(scenario([u('jagu', 'b', 'inf', 300, 2000), u('masin', 'b', 'cv90', 340, 2000), far]));
    g.units[0].mode = 'attack';
    run(g, 60);
    expect(g.units.map((x) => x.id).sort()).toEqual(['jagu', 'kaugel', 'masin']);
  });
});

describe('ajahüpe ja ettekanded', () => {
  it('sama üksuse kestev tuli peatab hüppe ühe korra, mitte iga sekund', () => {
    const g = createGame(scenario([u('jagu', 'b', 'inf', 2000, 2000, { dig: 3, dugIn: true, roe: 'hold' }), u('mp', 'r', 'mor', 2000, 500, { roe: 'hold' })]));
    const stops: number[] = [];
    // tuli iga minuti järel sama jao lähedale: tule alla sattumine ja tabamused korduvad
    const until = 15 * 60;
    while (g.t < until && !g.over && stops.length < 50) {
      const next = Math.min(until, g.t - (g.t % 60) + 60);
      const mp = g.units.find((x) => x.id === 'mp')!;
      if (!mp.fire) { mp.fire = { x: 2060, y: 2000, shell: 'he', rounds: 3, next: g.t + 1 }; mp.ammo = 100; }
      while (!jump(g, next, ['b']));
      if (g.t < next) stops.push(g.t);
    }
    expect(g.t).toBeGreaterThanOrEqual(until);
    expect(codes(g, 'underFire').length + codes(g, 'damage').length).toBeGreaterThan(5);
    expect(stops.length).toBeGreaterThan(0);
    // 15 minutit, kuni kaks liiki uudist (tuli, kaotus) iga 5 minuti kohta
    expect(stops.length).toBeLessThanOrEqual(2 * Math.ceil(until / HALT_GAP));
  });

  it('mitme üksuse korraga tule alla sattumine on hüppe jaoks üks uudis', () => {
    const g = createGame(scenario([...crowd('inf', 6, 500, 1000, 200), far])), stops: number[] = [], until = 900;
    // iga 20 s järel satub tule alla järgmine jagu
    while (g.t < until && stops.length < 50) {
      const next = g.t - (g.t % 20) + 20, x = g.units[(next / 20) % 6];
      g.rounds.push({ x: x.x + 80, y: x.y, at: g.t + 0.5, side: 'r', from: 'x', shell: 'he', r: 70, dmg: 0.01 });
      while (!jump(g, next, ['b']));
      if (g.t < next) stops.push(g.t);
    }
    expect(codes(g, 'underFire').length).toBeGreaterThan(5);
    expect(stops.length).toBe(1);
  });

  it('hävimine ja eesmärgi vahetus peatavad hüppe alati, teise üksuse uudis samuti', () => {
    const g = createGame(scenario([u('a', 'b', 'inf', 500, 500), u('b', 'b', 'inf', 500, 900), u('c', 'b', 'inf', 500, 1300), u('va', 'r', 'inf', 3500, 3500)]));
    const stop = (f: () => void) => { f(); const t = g.t; while (!jump(g, t + 100, ['b'])); return g.t < t + 100; };
    const kill = (id: string) => () => { g.units.find((x) => x.id === id)!.hp = 0; };
    expect(stop(kill('a'))).toBe(true);
    expect(stop(kill('b'))).toBe(true);
    expect(stop(() => { const x = g.units.find((k) => k.id === 'c')!; x.x = 2000; x.y = 2000; })).toBe(true);
    expect(stop(() => {})).toBe(false);
  });

  it('masina vigastus ilma langenuteta ei ole kaotuste teade', () => {
    const g = createGame(scenario([u('12 Pasi', 'b', 'pasi', 500, 500), u('jagu', 'b', 'inf', 500, 900), u('va', 'r', 'inf', 3500, 3500)]));
    const [pasi, jagu] = g.units;
    const said = (x: typeof pasi, hp: number) => {
      const n = g.eventN;
      g.rounds.push({ x: x.x, y: x.y, at: g.t + 0.5, side: 'r', from: 'x', shell: 'he', r: 30, dmg: 0.5 });
      x.hp = hp + 0.1;
      step(g);
      return g.events.filter((e) => e.n > n && (e.code === 'losses' || e.code === 'vehicleHit')).map((e) => [e.code, e.p.left ?? men(x)]);
    };
    expect(said(pasi, 75)).toEqual([['vehicleHit', 2]]);
    expect(said(pasi, 50)).toEqual([['losses', 1]]);
    expect(said(pasi, 25)).toEqual([['vehicleHit', 1]]);
    expect(said(jagu, 75)).toEqual([['losses', 6]]);
  });
});

// Mänguproov 28.12.2026: nõrgaks jäänud jaod läksid ära ja ülem ei saanud teada, miks.
describe('omal algatusel taandumine', () => {
  const start = (extra: { hp?: number; ammo?: number }) => {
    const g = createGame(scenario([u('j1', 'b', 'inf', 1000, 1000), far]));
    Object.assign(g.units[0], { x: 2000, y: 2000, mission: { kind: 'defend', to: [2000, 2000] }, ...extra });
    return g;
  };
  it('üksus kannab taandumisest ja selle põhjusest ette üks kord, ainult oma poolele', () => {
    for (const [extra, why] of [[{ hp: 25 }, 'hp'], [{ ammo: 5 }, 'ammo']] as const) {
      const g = start(extra);
      run(g, 60);
      expect(g.units[0].path.length).toBeGreaterThan(0);
      const said = codes(g, 'fallBack');
      expect(said.map((e) => [e.to, e.p.unit, e.p.why])).toEqual([['b', 'j1', why]]);
      expect(said[0].p.left).toBe(men(g.units[0]));
    }
  });
  it('kui üksus läheb pärast uut kaitsekäsku jälle ära, tuleb uus ettekanne; terve üksus jääb kohale', () => {
    const g = start({ hp: 25 });
    run(g, 90);
    applyOrder(g, 'b', { kind: 'mission', unitId: 'j1', mission: 'defend', to: [g.units[0].x, g.units[0].y] });
    run(g, 60);
    expect(codes(g, 'fallBack').length).toBe(2);
    const ok = start({});
    run(ok, 90);
    expect(codes(ok, 'fallBack')).toEqual([]);
    expect(near(ok.units[0], { x: 2000, y: 2000 })).toBeLessThan(5);
  });
});

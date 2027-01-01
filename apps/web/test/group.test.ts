import { describe, expect, it } from 'vitest';
import { defaultEnemy, defaultOrg, forceOf, forceOrg, giveKit, kitDef, dealKit } from '@tkm/engine';
import { keepShape, matesOf, placeStructure, withCrewRides } from '../src/group';
import { modelName, shownUnit, unitKey } from '../src/orgpic';
import { planFromScenario, scenarioFromPlan } from '../src/session';
import { emptyPlan, validatePlan, type SymbolFeature } from '../src/plan';
import { blankTerrain } from './blank';
import { nodeSymbols } from '../src/situation';
import { inside, rect, type XY } from '../src/picker';

const area = { width: 5000, height: 5000 };

describe('mitu üksust korraga', () => {
  it('kaks kompaniid hoiavad liikudes paigutust, keskpunkt läheb klõpsatud kohta', () => {
    const list = [{ x: 500, y: 500 }, { x: 700, y: 1500 }, { x: 600, y: 2500 }];
    expect(keepShape(list, [2600, 2500], area).map(([, p]) => p)).toEqual([[2500, 1500], [2700, 2500], [2600, 3500]]);
  });
  it('mänguala servas peatub grupp koos', () => {
    const list = [{ x: 1000, y: 1000 }, { x: 1000, y: 3000 }];
    expect(keepShape(list, [4990, 4900], area).map(([, p]) => p)).toEqual([[4990, 3000], [4990, 5000]]);
  });
  it('sama rühm ja kompanii struktuuri järgi', () => {
    const org = defaultOrg(), units = ['b.1.1.1', 'b.1.1.2', 'b.1.2.1', 'b.2.1.1'].map((o) => ({ id: `u${o}`, org: o }));
    expect(matesOf(units, org, 'ub.1.1.1').map((m) => [m.node.id, m.ids.length])).toEqual([['b.1.1', 2], ['b.1', 3]]);
    expect(matesOf(units, org, 'ub.2.1.1')).toEqual([]);
  });
  // Markko 2027-01-01: „pane autod kompanii alla ja masinate jaotust on veebel otsustada“
  it('kompanii autod tulevad kaardile kompanii alla, kordamisel juurde ei teki; jagu võib olla otse pataljoni all', () => {
    const org = giveKit(giveKit(defaultOrg(), 'b.1', kitDef('man')!), 'b.1', kitDef('man')!), p = { ...emptyPlan(), area: blankTerrain() };
    org.push({ ...org.find((n) => n.id === 'b.1.1.1')!, id: 'tag', parent: 'b', name: 'Tagamisjagu' });
    const put = (node: string) => { expect(placeStructure(p, org, 'b', node, { add: true, move: () => true })).toHaveProperty('ids'); return p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && f.key === 'man').map((f) => [f.org, f.roster.length]); };
    expect(put('b.1')).toEqual([['b.1', 1], ['b.1', 1]]);
    expect(put('b.1')).toHaveLength(2);
    put('tag');
    expect(p.features.some((f) => f.kind === 'symbol' && f.org === 'tag')).toBe(true);
  });
  it('valmis tüüpide kompaniid tulevad kaardile ilma lisamasinateta', () => {
    for (const k of ['motor', 'airborne', 'own'] as const) {
      const o = forceOrg(forceOf(k)!, 'r'), p = { ...emptyPlan(), area: blankTerrain() };
      for (const c of o.filter((n) => n.kind === 'coy' && o.some((x) => x.kind === 'sqd' && x.parent?.startsWith(`${n.id}.`)))) { placeStructure(p, o, 'r', c.id, { add: true, move: () => true }); expect(p.features.filter((f) => f.kind === 'symbol' && f.org === c.id).map((f) => (f as SymbolFeature).key), `${k} ${c.name}`).toEqual([]); }
    }
  });
  // Markko 2027-01-01: „jaoülemal kalašnikov või jaos autojuht ning ma saan lisada talle auto või soomuki“
  it('võitleja relv annab kaardil rolli ja tema sõiduk tuleb jao juurde eraldi üksusena', () => {
    const list = (org: ReturnType<typeof defaultOrg>, side: 'b' | 'r', node: string) => {
      const p = { ...emptyPlan(), area: blankTerrain() };
      expect(placeStructure(p, org, side, node, { add: true, move: () => true })).toHaveProperty('ids');
      return p.features.filter((f): f is SymbolFeature => f.kind === 'symbol').map((f) => [f.key, f.roster.length, f.org]);
    };
    let org = defaultOrg();
    const plain = list(org, 'b', 'b.1.1');
    expect(plain).toEqual([['inf', 8, 'b.1.1.1'], ['inf', 8, 'b.1.1.2'], ['inf', 8, 'b.1.1.3']]);
    org = giveKit(giveKit(org, 'b.1.1.1.5', kitDef('car')!), 'b.1.1.2.5', kitDef('tankr')!);
    expect(list(org, 'b', 'b.1.1')).toEqual([['inf', 8, 'b.1.1.1'], ['sisu', 2, 'b.1.1.1'], ['inf', 8, 'b.1.1.2'], ['armor', 4, 'b.1.1.2'], ['inf', 8, 'b.1.1.3']]);
    const one = withCrewRides(org, nodeSymbols(org, new Set(['b.1.1.1']), 'b.1.1.1', 'b', 'b', [26, 58]), 'b', 'b');
    expect([one.length, one[0].roster[4], one[1].pos[1] < one[0].pos[1]]).toEqual([2, 'driver', true]);
    // jao ühise masina andmine juhile ei lisa kaardile teist masinat
    const red = forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor')), before = list(red, 'r', 'r.1.1'), after = list(dealKit(red, 'r.1.1.1'), 'r', 'r.1.1');
    expect(after.map((x) => x[0])).toEqual(before.map((x) => x[0]));
  });
  // Markko 2027-01-01: „tulejõud peab ka muutuma“; enne seda kaardile pandud jaod jäävad endiseks
  it('võitlejate relvad lähevad märgiga plaani ja mängu kaasa, ilma nendeta jagu jääb samaks', () => {
    const red = dealKit(forceOrg(forceOf('airborne')!, 'r', defaultEnemy('airborne')), 'r.1.1.1'), p = { ...emptyPlan(), area: blankTerrain() };
    expect(placeStructure(p, red, 'r', 'r.1.1', { add: true, move: () => true })).toHaveProperty('ids');
    const back = validatePlan(JSON.parse(JSON.stringify(p))), by = (x: typeof back, org: string) => x.features.find((f): f is SymbolFeature => f.kind === 'symbol' && f.org === org && f.key === 'inf')!;
    expect([by(back, 'r.1.1.1').guns!.men.length, by(back, 'r.1.1.1').roster.length, by(back, 'r.1.1.2').guns]).toEqual([6, 6, undefined]);
    const sc = scenarioFromPlan(back, true), inf = (org: string) => sc.units.find((u) => u.org === org && u.type === 'inf')!;
    expect([inf('r.1.1.1').guns, 'guns' in inf('r.1.1.2')]).toEqual([by(back, 'r.1.1.1').guns, false]);
    expect(by(planFromScenario(sc, null), 'r.1.1.1').guns).toEqual(inf('r.1.1.1').guns);
  });
  it('struktuuri pilt: jao valimisel jääb nähtavale kogu rühm ja märk tuleb varustusest', () => {
    const red = forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor')), by = (name: string) => red.find((n) => n.name.startsWith(name))!;
    expect(['r.1.1.1.1', 'r.1.1.1', 'r.1.1', 'r.1'].map((id) => shownUnit(red, id)!.id)).toEqual(['r.1.1', 'r.1.1', 'r.1.1', 'r.1']);
    expect([by('1. motolaskurkompanii'), by('Miinipildujarühm'), by('Juhtimispunkt'), by('Luure')].map((n) => unitKey(red, n))).toEqual(['mechinf', 'mortar', 'hq', 'recon']);
    expect(['ak74', 'rpg26', 'kornet', 'rahe', 'mag', 'at4', 'jav', 'mor120', 'pistol'].map((k) => modelName({ ...kitDef(k)!, n: 1 }))).toEqual(['AK-74M', 'RPG-26', '9M133 Kornet', 'R20 Rahe', 'KSP 58 / MAG', 'AT4 / M72', 'Javelin', 'Miinipilduja 120 mm', 'Püstol 9 mm']);
  });
  it('kontuur võib olla nõgus ja ristküliku nurgad ükskõik mis järjekorras', () => {
    const horseshoe: XY[] = [[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]];
    expect([[5, 20], [15, 20], [25, 20], [15, 5]].map((p) => inside(p as XY, horseshoe))).toEqual([true, false, true, true]);
    expect(inside([5, 5], rect({ x: 10, y: 0 }, { x: 0, y: 10 }))).toBe(true);
  });
});

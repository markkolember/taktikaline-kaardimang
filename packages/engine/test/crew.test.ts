import { describe, expect, it } from 'vitest';
import { crewOf, crewRides, crewRoster, dealKit, defaultEnemy, defaultOrg, forceOf, forceOrg, giveKit, kitDef, roleOf, sharedFrom, sumKits, takeKit, validateOrg } from '../src/index.js';

const sq = 'r.1.1.1', motor = () => forceOrg(forceOf('motor')!, 'r', defaultEnemy('motor'));
const has = (nodes: ReturnType<typeof motor>) => crewOf(nodes, sq).map((n) => [n.name, n.kit?.wpn.map((i) => i.key).join(), n.kit?.veh.map((i) => i.key).join()].filter(Boolean).join(' '));

describe('võitleja relv ja sõiduk', () => {
  it('kuulub struktuuri juurde, säilib kontrollis ja annab koosseisu rollid ning masinad', () => {
    let org = defaultOrg();
    expect([crewRoster(org, 'b.1.1.1'), crewRides(org, 'b.1.1.1')]).toEqual([null, []]);
    org = giveKit(giveKit(giveKit(giveKit(org, 'b.1.1.1.1', kitDef('ak74')!), 'b.1.1.1.5', kitDef('car')!), 'b.1.1.1.6', kitDef('mag')!), 'b.1.1.1.6', kitDef('mag')!);
    const ok = validateOrg(org);
    expect(ok.find((n) => n.id === 'b.1.1.1.1')!.kit!.wpn.map((i) => [i.key, i.n])).toEqual([['ak74', 1]]);
    expect(ok.find((n) => n.id === 'b.1.1.1.6')!.kit!.wpn[0].n).toBe(2);
    expect(crewRoster(ok, 'b.1.1.1')).toEqual(['sl', 'asl', 'mg', 'at', 'driver', 'mg', 'sniper', 'medic']);
    expect(crewRides(ok, 'b.1.1.1')).toEqual(['sisu']);
    expect(crewRoster(ok, 'b.1.1.2')).toBeNull();
  });
  it('jao ühine varustus läheb õigetele võitlejatele ja summa jääb samaks', () => {
    const org = motor(), got = dealKit(org, sq), sum = (x: typeof org) => { const s = sumKits(x.map((n) => n.kit)); return [...s.veh, ...s.wpn].map((i) => `${i.name} ${i.n}`).sort(); };
    expect(has(got)).toEqual(['Jaoülem ak74', 'Kuulipildur pkm', 'Granaadiheitja rpg7', 'Granaadiheitja abi ak74', 'Vanemlaskur ak74', 'Laskur ak74', 'Täpsuslaskur svd', 'Masinajuht ak74 mtlb', 'Sihtur']);
    expect(got.find((n) => n.id === sq)!.kit!.wpn.map((i) => i.key)).toEqual(['rpg26', 'gren']);
    expect(sum(got)).toEqual(sum(org));
    expect(dealKit(got, sq)).toEqual(got);
    expect(org).toEqual(motor());
  });
  it('ühe asja saab võtta jao varustusest, viimase tüki järel rida kaob', () => {
    const org = motor(), man = crewOf(org, sq)[7];
    expect(sharedFrom(org, man.id).map((n) => n.id)).toEqual([sq]);
    const got = takeKit(org, man.id, sq, 'veh', 0);
    expect([got.find((n) => n.id === sq)!.kit!.veh.length, crewRides(got, sq)]).toEqual([0, ['mtlb']]);
    expect(takeKit(got, man.id, sq, 'veh', 0)).toBe(got);
  });
  it('juhita jaos saab masina ülem, ühekordne granaadiheitja rolli ei muuda', () => {
    let org = defaultOrg();
    org = org.map((n) => (n.id === 'b.1.1.1' ? { ...n, kit: { veh: [{ key: 'pasi', name: 'Pasi', n: 2, cap: '' }], wpn: [], note: '' } } : n));
    const got = dealKit(org, 'b.1.1.1');
    expect(got.find((n) => n.id === 'b.1.1.1.1')!.kit!.veh[0].n).toBe(1);
    expect(got.find((n) => n.id === 'b.1.1.1')!.kit!.veh[0].n).toBe(1);
    expect(['Staabiülem', 'Jaoülema abi'].map((name) => roleOf({ ...org.find((n) => n.id === 'b.1.1.1.5')!, name }))).toEqual(['rifle', 'asl']);
    expect(roleOf(giveKit(org, 'b.1.1.1.5', kitDef('at4')!).find((n) => n.id === 'b.1.1.1.5')!)).toBe('rifle');
  });
});

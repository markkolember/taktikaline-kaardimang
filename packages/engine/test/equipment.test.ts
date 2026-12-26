import { describe, expect, it } from 'vitest';
import { KIT_CATALOG, addBrigade, defaultOrg, kitDef, kitFromDef, parseKit, sumKits, validateOrg } from '../src/index.js';

describe('varustus', () => {
  it('kataloogi relvadel on laskekaugus järjekorras vähim ≤ optimaalne ≤ maksimaalne', () => {
    for (const d of KIT_CATALOG) if (d.rng) expect(d.rng[0] <= d.rng[1] && d.rng[1] <= d.rng[2], d.key).toBe(true);
    expect(new Set(KIT_CATALOG.map((d) => d.key)).size).toBe(KIT_CATALOG.length);
  });
  it('parseKit hoiab kauguse ja mõju, null = ei mõju, vigased read lähevad välja', () => {
    const k = parseKit({ veh: [], wpn: [kitFromDef(kitDef('cg')!, 2), { name: '', n: 1 }, { name: 'Oma relv', n: -5, rng: [1, 2], eff: [5, '', null, 0] }], note: ' x ' })!;
    expect(k.wpn).toHaveLength(2);
    expect(k.wpn[0]).toMatchObject({ key: 'cg', n: 2, rng: [15, 300, 1000], eff: [10, 5, 0, 0] });
    expect(k.wpn[1]).toEqual({ name: 'Oma relv', n: 1, cap: '', eff: [5, null, null, 0] });
    expect(k.note).toBe('x');
    expect(parseKit({ veh: [], wpn: [], note: '' })).toBeUndefined();
  });
  it('sumKits liidab sama nimega read', () => {
    const a = { veh: [kitFromDef(kitDef('cv90')!)], wpn: [kitFromDef(kitDef('mag')!, 2)], note: '' };
    const s = sumKits([a, a, undefined]);
    expect(s.veh[0].n).toBe(2);
    expect(s.wpn[0].n).toBe(4);
  });
});

describe('brigaad', () => {
  it('addBrigade paneb pataljoni brigaadi alla ja puu jääb kehtivaks koos varustusega', () => {
    const org = defaultOrg();
    org.find((n) => n.kind === 'sqd')!.kit = { veh: [kitFromDef(kitDef('pasi')!)], wpn: [], note: '' };
    const out = addBrigade(org, 'b', '1. brigaad', 'b.bn1');
    const ok = validateOrg(out);
    const root = ok.find((n) => n.id === 'b')!;
    expect(root.kind).toBe('bde');
    expect(ok.find((n) => n.id === 'b.bn1')).toMatchObject({ kind: 'bn', parent: 'b' });
    expect(ok.find((n) => n.id === 'b.1')!.parent).toBe('b.bn1');
    expect(ok.find((n) => n.kind === 'sqd' && n.side === 'b')!.kit!.veh[0].key).toBe('pasi');
    expect(addBrigade(ok, 'b', 'x', 'y')).toBe(ok);
  });
});

describe('lahingpaar', () => {
  it('setPair seob kaks sama jao võitlejat ja validateOrg hoiab ainult kehtiva paari', async () => {
    const { setPair } = await import('../src/index.js');
    let org = defaultOrg();
    org = setPair(org, 'b.1.1.1.3', 'b.1.1.1.4');
    expect(org.find((n) => n.id === 'b.1.1.1.3')!.pair).toBe('b.1.1.1.4');
    expect(org.find((n) => n.id === 'b.1.1.1.4')!.pair).toBe('b.1.1.1.3');
    // uus paar lahutab vana
    org = setPair(org, 'b.1.1.1.3', 'b.1.1.1.5');
    expect(org.find((n) => n.id === 'b.1.1.1.4')!.pair).toBeUndefined();
    // teise jao võitlejaga paar ei kehti
    const bad = org.map((n) => (n.id === 'b.1.1.1.6' ? { ...n, pair: 'b.1.1.2.6' } : n.id === 'b.1.1.2.6' ? { ...n, pair: 'b.1.1.1.6' } : n));
    const ok = validateOrg(bad);
    expect(ok.find((n) => n.id === 'b.1.1.1.6')!.pair).toBeUndefined();
    expect(ok.find((n) => n.id === 'b.1.1.1.3')!.pair).toBe('b.1.1.1.5');
  });
});

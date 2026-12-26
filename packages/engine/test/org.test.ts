import { describe, expect, it } from 'vitest';
import { commandNode, commandSets, commandable, defaultOrg, parseRole, type UnitPlan } from '../src/index.js';

const org = defaultOrg();
const u = (id: string, side: 'b' | 'r', o?: string): UnitPlan => ({ id, side, type: 'inf', name: id, x: 0, y: 0, route: [], org: o });
const units = [u('j1', 'b', 'b.1.1.1'), u('j2', 'b', 'b.1.1.2'), u('k2', 'b', 'b.2.1.1'), u('x', 'b'), u('p', 'r', 'r.1.1.1')];

describe('struktuur ja käsuõigus', () => {
  it('vaikimisi puu: pataljon, 2 kompaniid, 4 rühma, 12 jagu kummalgi poolel', () => {
    for (const side of ['b', 'r']) {
      expect(org.filter((n) => n.side === side && n.kind === 'coy')).toHaveLength(2);
      expect(org.filter((n) => n.side === side && n.kind === 'sqd')).toHaveLength(12);
    }
    expect(org.find((n) => n.id === 'b.1.1.1.1')).toMatchObject({ name: 'Jaoülem', lead: true });
  });

  it('ülem juhib kõike enda all, laskur ei juhi midagi', () => {
    expect(commandable(org, { kind: 'side', side: 'b', node: 'b' }, units)).toEqual(['j1', 'j2', 'k2', 'x']);
    expect(commandable(org, { kind: 'side', side: 'b', node: 'b.1' }, units)).toEqual(['j1', 'j2']);
    expect(commandable(org, { kind: 'side', side: 'b', node: 'b.1.u' }, units)).toEqual(['j1', 'j2']); // kompaniiülem
    expect(commandable(org, { kind: 'side', side: 'b', node: 'b.1.1.1.1' }, units)).toEqual(['j1']); // jaoülem
    expect(commandable(org, { kind: 'side', side: 'b', node: 'b.1.1.1.5' }, units)).toEqual([]); // laskur
    expect(commandNode(org, { kind: 'side', side: 'b', node: 'b.1.1.1.5' })).toBeNull();
    expect(commandable(org, { kind: 'admin' }, units)).toHaveLength(5);
    // teise poole sõlm ei anna õigusi
    expect(commandable(org, { kind: 'side', side: 'b', node: 'r' }, units)).toEqual([]);
  });

  // jao liige juhib jagu ainult siis, kui jaoülemat ei mängi keegi, ja korraga ainult üks
  it('kuulipildur juhib oma jagu, kuni jaoülem on puudu', () => {
    const r = (node: string) => ({ kind: 'side' as const, side: 'b' as const, node }), gun = r('b.1.1.1.3');
    expect(commandSets(org, [gun], units)).toEqual([['j1']]);
    expect(commandSets(org, [gun, r('b.1.1.1.1')], units)).toEqual([[], ['j1']]);
    expect(commandSets(org, [gun, r('b.1.1.1.5')], units)).toEqual([['j1'], []]);
    // kompaniiülem ei võta jaoülema kohta ära; vastase pool õigusi ei anna
    expect(commandSets(org, [r('b.1.u'), gun], units)[1]).toEqual(['j1']);
    expect(commandSets(org, [{ kind: 'side', side: 'r', node: 'b.1.1.1.3' }], units)).toEqual([[]]);
  });

  it('kustutatud sõlme all olev üksus läheb pataljoni alla', () => {
    const cut = org.filter((n) => !n.id.startsWith('b.1.1.1'));
    expect(commandable(cut, { kind: 'side', side: 'b', node: 'b.1' }, units)).toEqual(['j2']);
    expect(commandable(cut, { kind: 'side', side: 'b', node: 'b' }, units)).toContain('j1');
  });

  it('rolli kontroll', () => {
    expect(parseRole({ kind: 'admin', x: 1 })).toEqual({ kind: 'admin' });
    expect(parseRole({ kind: 'side', side: 'g', node: 'b' })).toBeNull();
    expect(parseRole(null)).toBeNull();
  });
});

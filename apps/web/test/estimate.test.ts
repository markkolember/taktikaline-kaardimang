// Test: valitud pool ei muuda teise poole päris üksusi, tema pandud vastane on oletus ja mängus see ei osale.
import { afterEach, describe, expect, it, vi } from 'vitest';
const role = vi.hoisted(() => ({ now: null as any }));
vi.mock('../src/account', () => ({ currentRole: () => role.now, orgNodes: () => [], api: async () => ({}) }));
import { canChange, canPlace, canSetUp, composeOp } from '../src/ops';
import { estimated } from '../src/estimate';
import { gameTypeOf } from '../src/session';
import { emptyPlan, type Plan, type SymbolFeature } from '../src/plan';

const unit = (id: string, aff: 'F' | 'H', o: Partial<SymbolFeature> = {}): SymbolFeature => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: [25, 58], designation: id, higher: '', info: '', roster: [], route: [], roe: 'free', ...o });
const plan = (...features: Plan['features']): Plan => ({ ...emptyPlan(), layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features });
afterEach(() => { role.now = null; });

describe('päris ja oletatavad vastase üksused', () => {
  const blue = unit('s', 'F'), red = unit('p', 'H'), guess = unit('o', 'F', { est: 'r' }), p = plan(blue, red, guess);

  it('punane ei liiguta enda plaanis siniste päris üksusi, oma oletust küll', () => {
    role.now = { kind: 'side', side: 'r', node: 'r' };
    expect([blue, red, guess].map((f) => canPlace(p, f))).toEqual([false, true, true]);
    expect([blue, red, guess].map((f) => canChange(p, f))).toEqual([false, true, true]);
    // mängu seadistamine (osa K) paneb kaardi serva ikka mõlemad pooled
    expect(canSetUp(p, blue)).toBe(true);
    role.now = { kind: 'side', side: 'b', node: 'b' };
    expect([blue, red].map((f) => canPlace(p, f))).toEqual([true, false]);
  });
  it('mängu juht muudab mõlemat poolt', () => {
    role.now = { kind: 'admin' };
    expect([blue, red, guess].every((f) => canPlace(p, f) && canChange(p, f))).toBe(true);
  });
  it('poole pandud vastane on oletus ega osale mängus', () => {
    expect([estimated('F', 'r'), estimated('H', 'r'), estimated('H', null)]).toEqual([{ est: 'r' }, {}, {}]);
    expect([gameTypeOf(blue), gameTypeOf(guess)]).toEqual(['inf', null]);
  });
  it('valmis mängus saab ka varem salvestatud vastane poole kihil oletuse tunnuse', () => {
    const { op: _o, ...base } = plan(unit('a1', 'F'));
    const r = composeOp({ id: 1, name: 'm' }, 'r', base, { r: { rev: 1, data: { layers: [{ id: 'rk', name: 'r', visible: true }], features: [unit('x', 'F', { layer: 'rk' }), unit('y', 'H', { layer: 'rk' })] } } });
    expect(r.features.map((f) => [f.id, f.est])).toEqual([['a1', undefined], ['x', 'r'], ['y', undefined]]);
  });
});

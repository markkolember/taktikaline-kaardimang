import { describe, expect, it } from 'vitest';
import { presetPlan } from '../src/presets';
import { validatePlan } from '../src/plan';
import { freeName, nextName, planNameOf, signature } from '../src/saved';
import { blankTerrain } from './blank';

describe('algseisu võrdlus', () => {
  const plan = presetPlan('defend', blankTerrain());
  it('sama sisu annab sama jälje ka pärast salvestamist ja lugemist', () => {
    expect(signature(validatePlan(JSON.parse(JSON.stringify(plan))))).toBe(signature(plan));
    // kihi peitmine ja teise kihi valimine ei ole plaani muutmine
    expect(signature({ ...plan, activeLayer: 'x', layers: plan.layers.map((l) => ({ ...l, visible: false })) })).toBe(signature(plan));
  });
  it('üksuse nihutamine, joonise ja käsu muutmine on muudatus', () => {
    const f = plan.features.find((x) => x.kind === 'symbol')!;
    for (const p of [{ ...plan, features: plan.features.map((x) => (x === f ? { ...f, pos: [25.1, 58.6] as [number, number] } : x)) }, { ...plan, features: plan.features.slice(1) }, { ...plan, name: 'Muu' }]) expect(signature(p as typeof plan)).not.toBe(signature(plan));
  });
  it('koopia nimi', () => { expect(['Algseis', 'Algseis 2', 'Kaitse 41'].map(nextName)).toEqual(['Algseis 2', 'Algseis 3', 'Kaitse 42']); });
  it('vaba koopia nimi ja plaani nimi mängu salvestusest', () => {
    expect(freeName('Algseis', ['Algseis', 'Algseis 2'])).toBe('Algseis 3');
    expect(freeName('Tüütsemäe 20261227', [])).toBe('Tüütsemäe 20261227 2');
    expect(planNameOf('Kaitse öö ann rob 20261227 1734', ['ann@example.com', 'rob'])).toBe('Kaitse öö');
    expect(planNameOf('Õppus ann', ['ann'])).toBe('Õppus ann');
  });
});

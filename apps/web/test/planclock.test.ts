import { beforeEach, describe, expect, it, vi } from 'vitest';
import { presetPlan } from '../src/presets';
import { PlanStore, validatePlan } from '../src/plan';
import { GAP_S, countdown, elapsed, passed, prepAct, prepLeft, remember, resume } from '../src/planclock';
import { signature } from '../src/saved';
import { blankTerrain } from './blank';

const box = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) });
beforeEach(() => box.clear());

// Markko 2026-12-28: esimeses etapis 15 min, teises 30 min, üle aja punane, lahingus kulunud aeg.
describe('planeerimise kell', () => {
  const plan = presetPlan('defend', blankTerrain());
  it('loeb alla ja pärast nulli üle läinud aega', () => {
    expect([900, 899.2, 61, 0.4, 0, -0.5, -1, -135, -3700].map((x) => countdown(x))).toEqual([
      ['15:00', false], ['15:00', false], ['01:01', false], ['00:01', false], ['00:00', false], ['00:00', false], ['+00:01', true], ['+02:15', true], ['+61:40', true]].map(([text, late]) => ({ text, late })));
    expect([0, 750, 3725].map(elapsed)).toEqual(['00:00:00', '00:12:30', '01:02:05']);
  });
  it('15 minutit, siis 30 minutit; peatamine jätab aja alles', () => {
    expect(prepLeft(plan)).toBe(900);
    const a = prepAct(undefined, 'go', 'x')!;
    expect(a).toEqual({ id: 'x', stage: 'think', used: 0, run: true });
    const off = prepAct({ ...a, used: 60 }, 'go', 'y')!;
    expect(off).toEqual({ id: 'x', stage: 'think', used: 60, run: false });
    expect(prepLeft({ ...plan, prep: off })).toBe(840);
    const b = prepAct(off, 'next', 'y')!;
    expect(prepLeft({ ...plan, prep: b })).toBe(1800); expect(b.run).toBe(true);
    expect(prepAct(b, 'again', 'y')).toBeUndefined();
    // Markko 2026-12-31: aeg on fikseeritud; varem osas C muudetud pikkus enam ei loe, TOM-i olukorral määrab selle mängu juht
    const old = { ...plan.tom, thinkMin: 7, planMin: 9 };
    expect(prepLeft({ ...plan, tom: old })).toBe(900); expect(prepLeft({ ...plan, tom: { ...old, on: true } })).toBe(420);
  });
  it('värskendamisel jätkub, pika pausi aega juurde ei loe', () => {
    const p = prepAct(undefined, 'go', 'x')!, at = 1_000_000;
    remember({ ...p, used: 100 }, at);
    const soon = { ...p }; resume(soon, at + 4000); expect(soon.used).toBe(104);
    const late = { ...p }; resume(late, at + (GAP_S + 60) * 1000); expect(late.used).toBe(100);
    const other = { ...p, id: 'muu', used: 7 }; resume(other, at + 4000); expect(other.used).toBe(7);
    expect(passed(5000, 1000)).toBe(0);
  });
  it('kell on plaaniga kaasas, aga ei muuda algseisu ega lähe tagasi võttes kaduma', () => {
    const prep = { id: 'x', stage: 'plan' as const, used: 12, run: false };
    expect(validatePlan(JSON.parse(JSON.stringify({ ...plan, prep }))).prep).toEqual(prep);
    expect(validatePlan({ ...plan, prep: { stage: 'muu' } } as any).prep).toBeUndefined();
    expect(signature({ ...plan, prep })).toBe(signature(plan));
    const s = new PlanStore();
    s.change((p) => (p.name = 'Uus nimi')); s.clock(prep); s.undo();
    expect(s.plan.name).not.toBe('Uus nimi'); expect(s.plan.prep).toEqual(prep);
  });
});

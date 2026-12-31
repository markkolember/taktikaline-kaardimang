import { describe, expect, it } from 'vitest';
import type { UnitView } from '@tkm/engine';
import { battleTodo, planTips, planTodo, tomTodo, type PlanCtx } from '../src/nextstep';
import { scenarioFromPlan, type TomStatus } from '../src/session';
import { emptyPlan, type Plan, type SymbolFeature } from '../src/plan';
import { lang, setLang, t } from '../src/i18n';
import { blankTerrain } from './blank';
import { presetPlan } from '../src/presets';

const full = presetPlan('defend', blankTerrain()), b = full.area!.bbox, mid: [number, number] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const unit = (id: string, aff: 'F' | 'H', x: Partial<SymbolFeature> = {}): SymbolFeature => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: mid, designation: id, higher: '', info: '', roster: [], route: [], roe: 'free', ...x });
const plan = (x: Partial<Plan> = {}): Plan => ({ ...emptyPlan(), area: full.area, ...x });
const ctx: PlanCtx = { side: 'b', areaLock: false, canAdd: () => true, saved: true };
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe('mis on mängu alustamiseks tegemata', () => {
  it('loend on tühi täpselt siis, kui mäng käivitub', () => {
    const far: [number, number] = [b[2] + 1, b[3] + 1];
    const cases: [Plan, string[]][] = [
      [plan({ area: null }), ['area', 'unitsB', 'unitsR']],
      [plan(), ['unitsB', 'unitsR']],
      [plan({ features: [unit('1', 'F')] }), ['unitsR']],
      [plan({ features: [unit('1', 'F'), unit('2', 'H', { reserve: true })] }), ['unitsR']],
      [plan({ features: [unit('1', 'F'), unit('2', 'H', { est: 'b' })] }), ['unitsR']],
      [plan({ features: [unit('1', 'F', { pos: far }), unit('2', 'H')] }), ['unitsB']],
      [plan({ features: [unit('1', 'F'), unit('2', 'H')] }), []],
    ];
    for (const [p, want] of cases) {
      expect(ids(planTodo(p, ctx))).toEqual(want);
      if (want.length) expect(() => scenarioFromPlan(p)).toThrow(); else expect(() => scenarioFromPlan(p)).not.toThrow();
    }
    expect(planTodo(cases[5][0], ctx)[0]).toMatchObject({ text: 'nxInsideB', unit: '1' });
  });
  it('valitud struktuur ootab mänguala: üksuste lisamist eraldi ei küsita', () => {
    expect(ids(planTodo(plan({ area: null, structure: { b: 'b.1' } }), ctx))).toEqual(['area', 'unitsR']);
  });
  it('valmis mängus ei räägi teise poole puuduvatest üksustest ega saada kohta, mida muuta ei saa', () => {
    const op = { id: 1, name: 'x', as: 'b' as const, rev: 1 }, c = { ...ctx, areaLock: true, canAdd: () => false };
    expect(planTodo(plan({ op, features: [unit('1', 'F')] }), c)).toEqual([]);
    const l = planTodo(plan({ op, area: null }), c);
    expect(ids(l)).toEqual(['area', 'unitsB']);
    expect(l.every((x) => !x.where)).toBe(true);
  });
});

describe('soovitused', () => {
  it('käsk, ülesanded ja salvestamine, kuni need on tehtud', () => {
    const p = plan({ features: [unit('1', 'F'), unit('2', 'H')] });
    expect(ids(planTips(p, { ...ctx, saved: false }))).toEqual(['order', 'tasks', 'save']);
    // kõrgemalt käsku ei pruugi olla: soovitus viib oma käsu juurde ja mängu alustamist tühi käsk ei takista
    expect(planTips(p, ctx)[0]).toMatchObject({ where: { open: ['own'] }, skip: true });
    expect(planTodo(p, ctx).some((x) => x.id === 'order')).toBe(false);
    p.features = [unit('1', 'F', { task: 'defend' }), unit('2', 'H')];
    p.briefs.ab = { text: { mission: 'x' }, tasks: [], fires: [], timeline: [] };
    expect(planTips(p, ctx)).toEqual([]);
  });
  it('TOM-is lõpeb loend valmisolekuga', () => {
    const s = { phase: 'plan', write: true, ready: { b: false, r: false } } as TomStatus;
    expect(ids(tomTodo(plan(), s, 'b', false))).toEqual(['sol', 'own', 'ready']);
    expect(ids(tomTodo(plan(), { ...s, ready: { b: true, r: false } }, 'b', false))).toEqual(['foe']);
  });
  it('lahingus: käsuta üksus ja paus; kaevunud, liikuvat ega arvuti juhitavat ei loeta', () => {
    const u = (x: Partial<UnitView>) => ({ id: 'a', name: '1. jagu', hp: 100, ...x }) as UnitView, c = { over: false, paused: false, canPause: true, replay: false };
    expect(ids(battleTodo({ ...c, paused: true, own: [u({})] }))).toEqual(['idle', 'pause']);
    expect(battleTodo({ ...c, own: [u({ dug: 100 }), u({ path: [[1, 1]] }), u({ auto: true })] })).toEqual([]);
    expect(ids(battleTodo({ ...c, over: true, own: [u({})] }))).toEqual(['over']);
  });
  it('kõik tekstid on mõlemas keeles olemas', () => {
    const was = lang();
    for (const l of ['et', 'en']) { setLang(l); for (const k of ['nxNext', 'nxSkip', 'nxTodo', 'nxReady', 'nxStart', 'nxCalm', 'nxArea', 'nxAreaLock', 'nxUnitsB', 'nxUnitsR', 'nxUnitsLock', 'nxInsideB', 'nxInsideR', 'nxOrder', 'nxTasks', 'nxSave', 'nxTomStart', 'nxTomWait', 'nxTomLead', 'nxTomRead', 'nxTomFoe', 'nxTomSol', 'nxTomOwn', 'nxTomReady', 'nxReplay', 'nxOver', 'nxIdle', 'nxIdleN', 'nxPause', 'nxPauseHost'] as const) expect(t(k)).not.toBe(k); }
    setLang(was);
  });
});

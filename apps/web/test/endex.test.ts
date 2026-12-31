import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@tkm/engine';
import { trimReports, turningPoints } from '../src/endex';
import { planFromScenario, scenarioFromPlan } from '../src/session';
import { presetPlan } from '../src/presets';
import { blankTerrain } from './blank';

const ev = (n: number, code: GameEvent['code'], p: GameEvent['p'] = {}, to?: 'b' | 'r') => ({ n, t: n, code, p, ...(to ? { to } : {}) }) as GameEvent;

describe('ENDEX ja uuesti alustamine', () => {
  it('kokkuvõttes on esimene kontakt, eesmärgid ja hävinud üksused; pikk mäng neid ära ei kaota', () => {
    const list = [ev(1, 'contact'), ev(2, 'contact'), ev(3, 'lost', {}, 'b'), ev(4, 'killed', {}, 'r'), ...Array.from({ length: 600 }, (_, i) => ev(5 + i, 'underFire'))];
    expect(turningPoints(list, false).map((e) => e.n)).toEqual([1, 3, 4]);
    // kes näeb mõlemat poolt, saab hävimise ühe korra
    expect(turningPoints(list, true).map((e) => e.n)).toEqual([1, 3]);
    const kept = trimReports(list);
    expect(kept.length).toBe(403); expect(turningPoints(kept, false).map((e) => e.n)).toEqual([1, 3, 4]); expect(kept.at(-1)!.n).toBe(604);
  });

  it('mängu algseisust saab plaani, millest tuleb sama mäng', () => {
    const plan = presetPlan('defend', blankTerrain()), a = scenarioFromPlan(plan), b = scenarioFromPlan(planFromScenario(a, null));
    const near = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v)));
    const units = (s: typeof a) => near(s.units.map((u) => ({ ...u, name: '' })).sort((x, y) => x.id.localeCompare(y.id)));
    expect(units(b)).toEqual(units(a));
    expect(near(b.objectives)).toEqual(near(a.objectives));
    expect([b.bbox, b.startMin, b.aiLevel, b.friendlyAi, b.vision, b.durationMin]).toEqual([a.bbox, a.startMin, a.aiLevel, a.friendlyAi, a.vision, a.durationMin]);
    expect(near(b.briefs)).toEqual(near(a.briefs));
  });

  it('teise poole hinnanguid mängija plaani ei panda', () => {
    const a = scenarioFromPlan(presetPlan('defend', blankTerrain()));
    a.graphics = [{ id: 'x', gtype: 'axis', color: 'b', est: 'r', pts: [[0, 0], [10, 10]] }, { id: 'y', gtype: 'axis', color: 'r', est: 'b', pts: [[0, 0], [10, 10]] }];
    const ids = (me: 'b' | null) => planFromScenario(a, me).features.map((f) => f.id).filter((x) => x === 'x' || x === 'y');
    expect(ids('b')).toEqual(['y']); expect(ids(null)).toEqual(['x', 'y']);
  });
});

import { describe, expect, it } from 'vitest';
import { createGame, flatTerrain, mergeSide, parseSidePart, scenarioForSide, viewFor, emptyBrief, type Graphic, type Scenario } from '../src/index.js';

const arrow = (id: string, color: 'b' | 'r', est?: 'b' | 'r', gtype = 'axis'): Graphic => ({ id, gtype, color, ...(est ? { est } : {}), label: '', pts: [[100, 100], [300, 100], [500, 200]] });
const scenario = (graphics: Graphic[]): Scenario => ({
  id: 's1', name: 'Test', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], graphics,
  units: [
    { id: 'b1', side: 'b', type: 'inf', name: '1. jagu', x: 300, y: 110, route: [], strength: 8 },
    { id: 'r1', side: 'r', type: 'inf', name: 'VA', x: 4000, y: 2500, route: [], strength: 8 },
  ],
});
const ids = (s: Scenario, side: 'b' | 'r') => scenarioForSide(s, side).graphics!.map((g) => g.id);

describe('hinnang vastase tegevusest', () => {
  it('on teada ainult hindajale ja jõuab tema plaanist mängu', () => {
    const sc = scenario([arrow('own', 'b'), arrow('real', 'r'), arrow('guess', 'r', 'b')]);
    expect(ids(sc, 'b')).toEqual(['own', 'guess']);
    expect(ids(sc, 'r')).toEqual(['real']);
    const part = parseSidePart({ units: [], brief: emptyBrief(), graphics: [arrow('g2', 'r', 'b'), arrow('fake', 'r'), { ...arrow('odd', 'b'), est: 'b' }] });
    const m = mergeSide(scenario([]), 'b', part);
    expect(m.graphics!.map((g) => [g.id, g.est])).toEqual([['g2', 'b'], ['odd', undefined]]);
  });
  it('hinnatud miiniväli ei mõjuta mängu ega ilmu leituna', () => {
    const g = createGame(scenario([arrow('m', 'r', 'b', 'minefield')]));
    g.vision = 'all';
    expect(viewFor(g, 'b').works).toEqual([]);
  });
});

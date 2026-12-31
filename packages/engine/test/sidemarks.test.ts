// Regressioonitest (Markko 2026-12-30): sinine ei näe punase vastutusalasid ega punane sinise omi; poole määramata ala näeb ainult mängu juht.
import { describe, expect, it } from 'vitest';
import { emptyBrief, flatTerrain, foreignMark, isSideMark, scenarioForSide, seesMark, type Graphic, type Scenario } from '../src/index.js';

const KINDS = ['area', 'boundary', 'tai', 'nai', 'coord', 'killzone'];
const mark = (gtype: string, color: 'b' | 'r' | 'k', o: Partial<Graphic> = {}): Graphic => ({ id: `${gtype}-${color}`, gtype, color, label: '', resp: `VASTUTAJA-${color}`, outer: `NAABER-${color}`, pts: [[1, 1], [9, 1], [9, 9]], ...o });

describe('vastutusalade pool', () => {
  it.each(KINDS)('%s jõuab stsenaariumis ainult oma poolele, ilma pooleta mitte kellelegi', (k) => {
    const sc: Scenario = { id: 's', name: 's', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], units: [], briefs: { b: emptyBrief() },
      graphics: [mark(k, 'b'), mark(k, 'r'), mark(k, 'k'), mark('phase', 'k')] };
    for (const [me, foe] of [['b', 'r'], ['r', 'b']] as const) {
      const got = scenarioForSide(sc, me).graphics!;
      expect(got.map((g) => g.id)).toEqual([`${k}-${me}`, 'phase-k']);
      expect(JSON.stringify(got)).not.toContain(`VASTUTAJA-${foe}`);
      expect(JSON.stringify(got)).not.toContain(`NAABER-${foe}`);
    }
    expect(isSideMark(k)).toBe(true);
  });
  it('enda hinnang vastase alast on näha ainult hindajale; ülevalt antud märk on ainult oma poole', () => {
    expect([seesMark(mark('area', 'r', { est: 'b' }), 'b'), seesMark(mark('area', 'r', { est: 'b' }), 'r')]).toEqual([true, false]);
    expect([foreignMark(mark('phase', 'r', { up: true }), 'b'), foreignMark(mark('phase', 'r', { up: true }), 'r'), foreignMark(mark('trench', 'r'), 'b')]).toEqual([true, false, false]);
  });
});

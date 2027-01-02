// Markko 2026-12-31: kui ülem ei ole käsku andnud, kirjutab mängija selle ise ja käsk kannab 1 aste kõrgema ülema märget.
import { describe, expect, it } from 'vitest';
import { briefEmpty, defaultOrg, emptyBrief, flatTerrain, higherBrief, parseBrief, parseScenario, scenarioForSide, serializeScenario, superiorOf, type Role, type Scenario } from '../src/index.js';

const org = defaultOrg(), role = (node: string, side: 'b' | 'r' = 'b'): Role => ({ kind: 'side', side, node });

describe('ülema käsk, mille mängija ise kirjutas', () => {
  it('ülem on rollist 1 aste kõrgem; mängu juhil ja tippüksusel ülemat ei ole', () => {
    const up = (r: Role | null) => superiorOf(org, r)?.id ?? null;
    expect(up(role('b.1.2'))).toBe('b.1'); // rühm allub kompaniile
    expect(up(role('b.1.u'))).toBe('b'); // kompaniiülem ise allub pataljonile
    expect(up(role('b.1.1.1.1'))).toBe('b.1.1'); // jaoülem allub rühmale
    expect(up(role('b.1.1.1.5'))).toBe('b.1.1.1'); // laskur allub oma jaole
    expect([up(role('b')), up({ kind: 'admin' }), up(null), up(role('puudub')), up(role('b.1', 'r'))]).toEqual([null, null, null, null, null]);
  });
  it('mängu juhi käsk on tähtsam, tühja korral kehtib mängija kirjutatu koos märkega', () => {
    const own = { ...emptyBrief(), up: { by: '1k kü', text: { pSit: 'ISE' } } }, given = { ...emptyBrief(), text: { pSit: 'ANTUD' } };
    expect(briefEmpty(own)).toBe(false);
    expect(higherBrief({ b: own }, 'b')).toMatchObject({ self: '1k kü', brief: { text: { pSit: 'ISE' } } });
    expect(higherBrief({ b: own, ab: given }, 'b')).toEqual({ brief: given });
    expect(higherBrief({ b: own }, 'r')).toEqual({ brief: undefined });
    expect(higherBrief({ ab: { ...given, by: '1k kü' } }, 'b').self).toBe('1k kü');
  });
  it('käsu lugemisel jääb märge alles, pikk ja vale väli lõigatakse', () => {
    const b = parseBrief({ text: { pSit: 'x' }, by: 'y'.repeat(99), up: { by: '1k kü', text: { pBat: 'plaan', muu: 'ei' } } });
    expect(b.by).toHaveLength(40); expect(b.up).toEqual({ by: '1k kü', text: { pBat: 'plaan' } });
    expect(parseBrief({ text: {} })).not.toHaveProperty('up'); expect(parseBrief({ text: {} })).not.toHaveProperty('by');
  });
  it('märge käib stsenaariumiga kaasa, aga ainult oma poolele', () => {
    const sc: Scenario = { id: 's', name: 's', bbox: [24, 59, 24.09, 59.027], width: 5000, height: 3000, terrain: flatTerrain(5000, 3000, 25), durationMin: 60, seed: 1, objectives: [], units: [],
      briefs: { b: { ...emptyBrief(), up: { by: '1k kü', text: { pSit: 'SALAJANE' } } } },
      graphics: [{ id: 'a', gtype: 'area', color: 'b', up: true, by: '1k kü', label: '', pts: [[1, 1], [9, 1], [9, 9]] }, { id: 'n', gtype: 'axis', color: 'r', est: 'b', up: true, by: '1k kü', label: '', pts: [[1, 1], [9, 1]] }] };
    const back = parseScenario(serializeScenario(sc));
    expect(back.graphics!.map((g) => g.by)).toEqual(['1k kü', '1k kü']);
    const blue = JSON.stringify(scenarioForSide(back, 'b')), red = JSON.stringify(scenarioForSide(back, 'r'));
    expect(blue).toContain('SALAJANE'); expect(blue).toContain('1k kü');
    expect(red).not.toContain('SALAJANE'); expect(red).not.toContain('1k kü');
  });
});

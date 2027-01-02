// Markko 2026-12-31: B osas tehtu kannab 1 aste kõrgema ülema märget kujul „1k kü“; vastane seda ei näe ja märgid mängus ei osale.
import { afterEach, describe, expect, it, vi } from 'vitest';
const role = vi.hoisted(() => ({ now: null as any }));
vi.mock('../src/account', () => ({ currentRole: () => role.now, orgNodes: () => [], api: async () => ({}) }));
import { bookOf, partName, versionHtml } from '../src/orderlog';
import { defaultOrg, splitOrder, type OrgNode, type Role } from '@tkm/engine';
import { higherHtml, higherTag, tagged } from '../src/higher';
import { concealed } from '../src/ops';
import { applyField, higherOf } from '../src/orderbook';
import { emptyPlan, type GraphicFeature, type Plan, type SymbolFeature } from '../src/plan';
import { gameTypeOf } from '../src/session';

const org: OrgNode[] = [...defaultOrg(), { id: 'kolmas', side: 'b', parent: 'b.1', kind: 'plt', name: '3. rühm', lead: false, sort: 3 }, { id: 'kolmasU', side: 'b', parent: 'kolmas', kind: 'pos', name: 'Rühmaülem', lead: true, sort: 0 }];
const at = (node: string): Role => ({ kind: 'side', side: 'b', node });
afterEach(() => { role.now = null; });

describe('ülema märge', () => {
  it('1. kompanii 3. rühma ülema märge on „1k kü“, teised tasemed samal kujul', () => {
    expect(higherTag(org, at('kolmas'))).toBe('1k kü'); expect(higherTag(org, at('kolmasU'))).toBe('1k kü');
    expect(higherTag(org, at('b.1.1.1'))).toBe('1r rü');
    expect(higherTag(org, at('b.1.1.1.5'))).toBe('1j jü');
  });
  it('ilma ülemata on märge tühi ja menüü ütleb, miks', () => {
    for (const r of [at('b'), { kind: 'admin' } as Role, null]) expect(higherTag(org, r)).toBe('');
    expect(higherHtml(org, at('b'), undefined, String)).toContain('ei ole struktuuris kõrgemat ülemat');
    expect(higherHtml(org, { kind: 'admin' }, undefined, String)).toContain('Mängu juhi käsul märget ei ole');
    expect(higherHtml(org, at('kolmas'), '1k kü', String)).toMatch(/1k kü.*1\. kompanii.*kirjutas mängija ise/s);
  });
  it('kaardil on kiri koos märkega, ilma märketa joonis ei muutu', () => {
    const g = { id: 'a', kind: 'graphic', layer: 'l', gtype: 'area', color: 'b', label: 'Vastutusala 1', coords: [] } as GraphicFeature;
    expect(tagged({ ...g, by: '1k kü' }).label).toBe('Vastutusala 1 · 1k kü'); expect(tagged({ ...g, label: '', by: '1k kü' }).label).toBe('1k kü'); expect(tagged(g)).toBe(g);
  });
  it('üksuse märk ei osale mängus ja teine pool seda ei näe', () => {
    const s = (id: string, o: Partial<SymbolFeature>) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff: 'F', echelon: 'D', hq: false, pos: [25, 59], designation: id, higher: '', info: '', roster: [], route: [], roe: 'free', up: true, by: '1k kü', ...o }) as SymbolFeature;
    const own = s('oma', {}), foe = s('oletus', { aff: 'H', est: 'b' }), p: Plan = { ...emptyPlan(), features: [own, foe] };
    expect([gameTypeOf(own), gameTypeOf(foe)]).toEqual([null, null]); expect(gameTypeOf(s('x', { up: undefined }))).not.toBeNull();
    role.now = at('b'); expect(p.features.map((f) => concealed(p, f))).toEqual([false, false]);
    role.now = { kind: 'side', side: 'r', node: 'r' }; expect(p.features.map((f) => concealed(p, f))).toEqual([true, true]);
    role.now = { kind: 'admin' }; expect(p.features.map((f) => concealed(p, f))).toEqual([false, false]);
  });
});

describe('arhiiv', () => {
  it('ise kirjutatud ülema käsk ja B märgid on arhiivis osa B all koos märkega', () => {
    const v = (part: any) => ({ id: 1, tier: 'b' as const, part, at: 0, by: 'x', now: true, empty: false }), host = { unit: String, mark: (m: any) => m.id };
    const parts = splitOrder({ text: {}, up: { by: '1k kü', text: { pSit: 'ÜLEMA TEKST' } } }, [{ id: 'nool', kind: 'graphic', gtype: 'axis', color: 'b', label: '', up: true, by: '1k kü', coords: [[25, 59], [25.1, 59]] }], true);
    expect([bookOf(v('up:sit')), bookOf(v('up:map')), bookOf(v('sit'))]).toEqual(['ord', 'ord', 'own']);
    expect(partName(v('up:sit'))).toEqual({ code: 'B1', name: 'Olukord' }); expect(partName(v('up:map')).code).toBe('B');
    const text = versionHtml(v('up:sit'), parts['up:sit'], host); expect(text).toContain('ÜLEMA TEKST'); expect(text).toContain('1k kü');
    expect(versionHtml(v('up:map'), parts['up:map'], host)).toContain('nool · 1k kü');
  });
});

describe('B tekst', () => {
  const field = (d: Record<string, string>, value: string) => ({ dataset: d, value }) as unknown as HTMLInputElement;
  it('ühises mängus läheb mängija kirjutatu tema enda käsu juurde ja mängu juhi käsk paneb selle lukku', () => {
    const p = emptyPlan(), tr = { edit: 'b', canEdit: true, read: [] } as any;
    expect(higherOf(p, 'b', tr, false)).toMatchObject({ can: true, tier: 'b', inOwn: true });
    applyField(field({ bt: 'pSit', tier: 'b', up: '1' }, 'ISE'), 'b', (fn) => fn(p), '1k kü');
    expect(p.briefs.b).toMatchObject({ text: {}, up: { by: '1k kü', text: { pSit: 'ISE' } } });
    p.briefs.ab = { text: { pSit: 'ANTUD' }, tasks: [], fires: [], timeline: [] };
    expect(higherOf(p, 'b', tr, false)).toMatchObject({ can: false, brief: { text: { pSit: 'ANTUD' } } });
    delete p.briefs.ab; applyField(field({ bt: 'pSit', tier: 'b', up: '1' }, ''), 'b', (fn) => fn(p), '1k kü');
    expect(p.briefs.b).not.toHaveProperty('up');
  });
  it('enda plaanis saab käsk märke, mängu juhi muudetud käsk märget ei kanna', () => {
    const p = emptyPlan();
    applyField(field({ bt: 'pBat', tier: 'ab' }, 'PLAAN'), 'ab', (fn) => fn(p), '1k kü'); expect(p.briefs.ab!.by).toBe('1k kü');
    applyField(field({ bt: 'pBat', tier: 'ab' }, 'PLAAN 2'), 'ab', (fn) => fn(p)); expect(p.briefs.ab).not.toHaveProperty('by');
  });
});

// Markko 2026-12-31: ✓ täidetud ridadel, arv D pealkirjas, käsk ühel lehel ja kahe menüü ühine kerimine.
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/account', () => ({ currentRole: () => null, orgNodes: () => [], api: async () => ({}) }));
import { defaultOrg, emptyBrief, type Brief, type OrgNode } from '@tkm/engine';
import { unitTag } from '../src/higher';
import { markDone, pageBlocks, pageHtml, pageText, pageTitle } from '../src/orderpage';
import { intentHtml } from '../src/orderbook';
import { emptyPlan, type Plan } from '../src/plan';
import { pairScroll, type Section } from '../src/panels';

const org: OrgNode[] = [...defaultOrg(), { id: 'kolmas', side: 'b', parent: 'b.1', kind: 'plt', name: '3. rühm', lead: false, sort: 3 }];
const at = (node: string) => ({ kind: 'side' as const, side: 'b' as const, node });
const brief: Brief = { ...emptyBrief(), text: { pEnv: 'B-st: soo', enemy: '<b>jagu</b>', concept: 'kiil', sPos: 'lahendus' }, tasks: [{ unit: 'j1', what: 'ründab', with: '', why: 'et murda', end: '' }], timeline: [{ id: 't', start: 630, end: 640, text: 'liikumine', who: '', indirect: false }] };

describe('käsk ühel lehel', () => {
  it('pealkirjas on üksus, kuupäev ja kell', () => {
    const now = new Date(2026, 11, 31, 17, 57);
    expect(pageTitle(org, at('kolmas'), 'b', now)).toBe('1k 3r käsk, 31.12.2026 kell 17.57');
    expect(pageTitle(org, { kind: 'admin' }, 'r', now)).toBe('Punaste käsk, 31.12.2026 kell 17.57');
    expect([unitTag(org, at('b.1.u')), unitTag(org, at('b')), unitTag(org, at('b.1.1.1.5'))]).toEqual(['1k', '1p', '1k 1r 1j']);
  });
  it('punktid on järjest, tühje ega lahenduskäiku ei ole ja kirjutatud märgid ei muutu lehe koodiks', () => {
    const l = pageBlocks(brief, () => '1. jagu', 600), text = pageText('PEALKIRI', l);
    expect(l.map((x) => x.head)).toEqual(['0. Keskkond', '1. Olukord', '3. Lahinguplaan']);
    expect(text).toContain('1. jagu: ründab. Miks: et murda'); expect(text).toContain('10:30–10:40 liikumine'); expect(text).not.toContain('lahendus');
    expect(pageHtml(l)).toContain('&lt;b&gt;jagu'); expect(pageBlocks(emptyBrief(), String, 600)).toEqual([]);
  });
});
it('D2 näitab B2 teksti ja mängija väli on ainult oma ülesanne; kopeeritud tahe asendab B2 oma', () => {
  const p: Plan = { ...emptyPlan(), briefs: { ab: { ...emptyBrief(), text: { pUp: 'VÕTA SILD' } } } }, tr = { edit: 'b', read: 'ab', canEdit: true, canWeather: true } as const;
  const keys = (h: string) => [...h.matchAll(/data-bt="(\w+)"/g)].map((x) => x[1]), html = intentHtml(p, tr, p.briefs.ab, '1k kü');
  expect(html.match(/VÕTA SILD/g)).toHaveLength(1); expect(html).toContain('1k kü'); expect(keys(html)).toEqual(['mission']);
  p.briefs.b = { ...emptyBrief(), text: { pUp: 'B-st: VÕTA SILD', upEnd: 'sild käes' } };
  expect(keys(intentHtml(p, tr, p.briefs.ab))).toEqual(['pUp', 'upEnd', 'mission']); expect(intentHtml(p, tr, p.briefs.ab)).not.toContain('class="b2"');
  // mängu juhi menüüs on väljad mõlemal poolel samad ja punaste tekst ei ole sinise menüüs
  expect(keys(intentHtml({ ...p, briefs: { r: { ...emptyBrief(), text: { upKey: 'PUNANE' } } } }, { ...tr, both: true }, undefined))).toEqual(['upKey', 'mission']);
  expect(intentHtml({ ...p, briefs: { r: { ...emptyBrief(), text: { upKey: 'PUNANE' } } } }, { ...tr, both: true }, undefined)).not.toContain('PUNANE');
});
it('täidetud ridadel on ✓ ja D pealkirjas täidetud ridade arv', () => {
  const s = (id: string, ...kids: Section[]): Section => ({ id, title: id, body: '', ...(kids.length ? { kids } : {}) });
  const flat = (l: Section[]): Section[] => l.flatMap((x) => [x, ...flat(x.kids ?? [])]);
  const r = flat(markDone([s('ord', s('ordSit'), s('ordEnv')), s('sol', s('make'), s('tell')), s('own', s('env'), s('sit', s('foe'), s('coa')), s('bat', s('troops'), s('man'), s('time')))], { ...emptyBrief(), text: { pSit: 'x' } }, brief, brief, [['ordSit', 'sit'], ['ordEnv', 'env']]));
  expect(r.filter((x) => x.done).map((x) => x.id)).toEqual(['ordSit', 'env', 'foe', 'bat', 'troops', 'man', 'time']);
  expect(r.filter((x) => x.count).map((x) => [x.id, x.count])).toEqual([['make', '2/10'], ['tell', '0/9'], ['own', '5/15']]);
});
it('teine menüü kerib sama rea juurde ka siis, kui read on eri kõrgusega', () => {
  expect([0, 50, 100, 150, 400].map((x) => pairScroll([0, 100, 200, 500], [0, 300, 350, 700], x, 9999))).toEqual([0, 150, 300, 325, 583]);
  expect(pairScroll([0, 100], [0, 100], 80, 40)).toBe(40);
});

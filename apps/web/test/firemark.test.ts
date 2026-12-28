import { describe, expect, it } from 'vitest';
import type { FireTask } from '@tkm/engine';
import { pickMark } from '../src/firemark';
import { firesHtml, type Tiers } from '../src/orderbook';
import { emptyPlan } from '../src/plan';

const marks = [{ id: 'f1', x: 100, y: 100 }, { id: 'f2', x: 110, y: 100 }];
describe('tuleülesande märk plaani kaardil', () => {
  it('tabab lähimat märki ja kaugemalt mitte midagi', () => {
    expect(pickMark(marks, 103, 100, 14, null, null, null)).toBe('f1');
    expect(pickMark(marks, 109, 100, 14, null, null, null)).toBe('f2');
    expect(pickMark(marks, 100, 130, 14, null, null, null)).toBeNull();
  });
  it('üksuse all olev märk tuleb kätte teise klõpsuga', () => {
    expect(pickMark(marks, 100, 100, 14, 'jagu', null, null)).toBeNull();
    expect(pickMark(marks, 100, 100, 14, 'jagu', 'muu', null)).toBeNull();
    expect(pickMark(marks, 100, 100, 14, 'jagu', 'jagu', null)).toBe('f1');
    expect(pickMark(marks, 100, 100, 14, 'jagu', null, 'f1')).toBe('f1');
  });
  it('valitud märgi vorm on menüüs esile tõstetud', () => {
    const p = emptyPlan(), f = { unit: '', to: [25, 58.5], shell: 'he', rounds: 1, trigger: { kind: 'manual' }, what: '', why: '', end: '' } as unknown as FireTask;
    p.briefs.b = { text: {}, tasks: [], timeline: [], fires: [{ ...f, id: 'f1', name: 'T1' }, { ...f, id: 'f2', name: 'T2' }] };
    const tr: Tiers = { edit: 'b', read: 'ab', canEdit: true, canWeather: true };
    const html = firesHtml(p, tr, [], null, 'f2');
    expect(html).toContain('class="card cur" id="ft-f2"');
    expect(html).toContain('class="card" id="ft-f1"');
  });
});

import { describe, expect, it } from 'vitest';
import { BRIEF_TEXTS, ORDER_POINTS, copyBrief, emptyBrief, firesOf, parseBrief, pointFilled, scenarioForSide, type Brief, type CopyOpts, type FireTask, type Scenario } from '../src/index.js';

// --- Kõrgema üksuse käsk: igas punktis midagi ---
const fire = (id: string, ch: Partial<FireTask> = {}): FireTask => ({ id, name: 'T1', unit: 'm', to: [10, 20], shell: 'he', rounds: 6, trigger: { kind: 'time', at: 5 }, what: 'seob', why: '', end: '', ...ch });
const higher: Brief = {
  text: { order: 'terve käsk', terrain: 'soo', enemy: 'jagu', upAim: 'võta sild', concept: 'kiil', coord: 'ei tulista üle joone', support: 'vesi', signal: 'raadio' },
  tasks: [{ unit: 'u1', what: 'ründab', with: '', why: 'et murda', end: '' }, { unit: 'võõras', what: 'katab', with: '', why: '', end: '' }],
  fires: [fire('f1')], timeline: [{ id: 't1', start: 600, end: 620, text: 'liikumine', who: '', indirect: false }],
};
let n = 0;
const opts = (points: CopyOpts['points'], link = true): CopyOpts => ({ points, link, uid: () => `uus${++n}`, unit: (x) => (x === 'võõras' ? null : x), name: () => 'Naaber' });

describe('kõrgema üksuse käsu mudel ja kopeerimine', () => {
  it('punktid on järjekorras ja iga väli on ainult ühes kohas', () => {
    expect(ORDER_POINTS.map((x) => x.no)).toEqual(['0', '1', '2', '3', '3.1', '3.2', '4', '5', '6']);
    expect(new Set(BRIEF_TEXTS).size).toBe(BRIEF_TEXTS.length);
  });
  it('kõik väljad jäävad kontrollimisel alles, tundmatu väli mitte', () => {
    const text = Object.fromEntries(BRIEF_TEXTS.map((k) => [k, `tekst ${k}`]));
    expect(parseBrief({ text: { ...text, muu: 'x' } }).text).toEqual(text);
    expect(parseBrief({ fires: [fire('a', { of: 'b' })] }).fires[0].of).toBe('b');
  });
  it('üks punkt kopeerib ainult selle punkti ja jätab lähtekoha muutmata', () => {
    const before = JSON.stringify(higher), r = copyBrief(higher, emptyBrief(), opts(['sit']));
    expect(r.brief).toEqual({ ...emptyBrief(), text: { enemy: 'jagu' } });
    expect(JSON.stringify(higher)).toBe(before);
  });
  it('kogu käsk: olemasolev tekst jääb alles, võõra üksuse ülesanne läheb tekstiks ja teine kord ei lisa midagi', () => {
    const own: Brief = { ...emptyBrief(), text: { enemy: 'minu hinnang' }, tasks: [{ unit: 'u1', what: 'ootab', with: '', why: '', end: '' }] };
    const r = copyBrief(higher, own, opts('all'));
    expect(r.brief.text).toMatchObject({ order: 'terve käsk', enemy: 'minu hinnang\njagu', concept: 'kiil\nNaaber: katab', support: 'vesi', signal: 'raadio' });
    expect(r.brief.tasks).toEqual([{ unit: 'u1', what: 'ootab; ründab', with: '', why: 'et murda', end: '' }]);
    expect(r.brief.timeline).toHaveLength(1);
    expect(r.cut).toBe(false);
    const again = copyBrief(higher, r.brief, opts('all'));
    expect(again.added).toBe(0);
    expect(again.brief).toEqual(r.brief);
  });
  it('mis pikkuse tõttu ei mahu, jääb lisamata ja sellest antakse teada', () => {
    const r = copyBrief(higher, { ...emptyBrief(), text: { enemy: 'x'.repeat(3999) } }, opts(['sit']));
    expect(r).toMatchObject({ added: 0, cut: true });
    expect(r.brief.text.enemy).toHaveLength(3999);
  });
  it('oma plaani kopeeritud tuleülesannet ei lasta kaks korda', () => {
    const b = copyBrief(higher, emptyBrief(), opts(['fire'])).brief;
    expect(b.fires[0]).toMatchObject({ of: 'f1', name: 'T1' });
    expect(firesOf({ briefs: { ab: higher, b } }, 'b').map((f) => f.id)).toEqual([b.fires[0].id]);
    // ilma koopiata ja teises plaanis kehtivad mõlemad nagu enne
    expect(firesOf({ briefs: { ab: higher } }, 'b')).toHaveLength(1);
    expect(copyBrief(higher, emptyBrief(), opts(['fire'], false)).brief.fires[0].of).toBeUndefined();
  });
  it('tühi punkt ja vastase käsk', () => {
    expect(pointFilled(higher, ['bat'])).toBe(true);
    expect(pointFilled({ ...emptyBrief(), text: { sC1: 'järeldus' } }, 'all')).toBe(false);
    const sc = { units: [], briefs: { ab: higher, b: { ...emptyBrief(), text: { sC1: 'siniste järeldus' } }, ar: emptyBrief() } } as unknown as Scenario;
    expect(JSON.stringify(scenarioForSide(sc, 'r'))).not.toMatch(/siniste|sild/);
  });
});

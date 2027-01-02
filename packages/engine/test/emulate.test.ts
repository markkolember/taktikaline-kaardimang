// Markko 2026-12-31: „Emuleeri“ viib ülema käsu (B) ja lahenduskäigu (C) minu käsu (D) õigetele väljadele.
import { describe, expect, it } from 'vitest';
import { SOLVE_MAKE, SOLVE_TELL, SOLVE_TO, canEmulate, emptyBrief, emulate, orderEvents, parseBrief, splitOrder, type Brief } from '../src/index.js';

let n = 0;
const run = (h: Brief | undefined, own: Brief | undefined) => emulate(h, own, { uid: () => `u${++n}`, unit: (x) => (x === 'võõras' ? null : x), name: () => 'Naaber', mark: 'B-st', label: (k) => `C-st, ${k}` });
const sol = Object.fromEntries([...SOLVE_MAKE, ...SOLVE_TELL].map((k) => [k, `T${k}`]));
const higher: Brief = { ...emptyBrief(), text: { order: 'WARNO', pEnv: 'soo', pSit: 'olukord', pUp: 'tahe', pBat: 'kell 10:30 rünnak', pSup: 'vesi', pSig: 'raadio' }, tasks: [{ unit: 'j1', what: 'katab', with: '', why: '', end: '' }, { unit: 'võõras', what: 'ootab', with: '', why: '', end: '' }] };

describe('Emuleeri', () => {
  it('iga rida läheb Markko tabeli järgi õigele väljale ja saab märke', () => {
    const own: Brief = { ...emptyBrief(), text: { ...sol, terrain: 'minu hinnang' } }, was = JSON.stringify([higher, own]), t = run(higher, own).brief.text;
    expect(t).toMatchObject({ order: 'B-st: WARNO', pEnv: 'B-st: soo', pSit: 'B-st: olukord', pUp: 'B-st: tahe', pBat: 'B-st: kell 10:30 rünnak', pSup: 'B-st: vesi', pSig: 'B-st: raadio' });
    const from = (k: string) => (t[k as 'terrain'] ?? '').split('\n').map((x) => /^C-st, (\w+): T\1$/.exec(x)?.[1]).filter(Boolean);
    expect(from('enemyCoa')).toEqual(['sEnemy']); expect(from('terrain')).toEqual(['sKeyFoe', 'sKeyOwn']); expect(from('posPlan')).toEqual(['sPos', 'sHeavy', 'sKill']);
    expect(from('concept')).toEqual(['sEng', 'sC1', 'sC2', 'sC3', 'sC4', 'sC5']); expect(from('firePlan')).toEqual(['sFire']); expect(from('support')).toEqual(['sNeeds']);
    expect(from('enemy')).toEqual(['sHvt', 'sHpt']); expect(from('dronePlan')).toEqual(['sIsr', 'sFpv']);
    expect(Object.keys(SOLVE_TO).sort()).toEqual(Object.keys(sol).sort());
    // olemasolev jääb ette alles, lahenduskäik ja allikad ei muutu
    expect(t.terrain!.startsWith('minu hinnang\n')).toBe(true); expect(t.sPos).toBe('TsPos'); expect(JSON.stringify([higher, own])).toBe(was);
  });
  it('ülesanded lähevad üksuse juurde, tundmatu üksuse oma manööverskeemi', () => {
    const b = run(higher, undefined).brief;
    expect(b.tasks).toEqual([{ unit: 'j1', what: 'B-st: katab', with: '', why: '', end: '' }]); expect(b.text.concept).toBe('B-st: Naaber: ootab');
  });
  it('teine vajutus ei lisa midagi ka siis, kui mängija on teksti muutnud; muutunud allikas läheb juurde', () => {
    const one = run(higher, { ...emptyBrief(), text: { sPos: 'küngas' } }).brief, back = parseBrief(JSON.parse(JSON.stringify(one)));
    expect(run(higher, back)).toMatchObject({ added: 0, brief: back });
    const mine: Brief = { ...back, text: { ...back.text, pSit: 'minu jaole sobiv', posPlan: 'metsaserv' }, tasks: [{ ...back.tasks[0], what: 'liigub' }] };
    expect(run(higher, mine)).toMatchObject({ added: 0, brief: mine });
    expect(run({ ...higher, text: { ...higher.text, pSit: 'uus olukord' } }, mine).brief.text.pSit).toBe('minu jaole sobiv\nB-st: uus olukord');
    expect(run(higher, { ...mine, text: { ...mine.text, pSit: '' } }).brief.text.pSit).toBe('B-st: olukord');
  });
  it('liiga pikk jääb välja ja sellest antakse teada, järgmine kord proovitakse uuesti', () => {
    const r = run(undefined, { ...emptyBrief(), text: { sPos: 'küngas', posPlan: 'x'.repeat(3999) } });
    expect(r).toMatchObject({ added: 0, cut: true }); expect(r.brief.emu).toBeUndefined();
  });
  it('kopeeritud kellaaeg on Timeline’is sama tekstiga; tühjast ei ole midagi kopeerida; arhiivi läheb ainult sisu', () => {
    const b = run(higher, undefined).brief;
    expect(orderEvents(b, 600).map((e) => e.text)).toEqual(orderEvents({ ...higher, tasks: [] }, 600).map((e) => e.text));
    expect([canEmulate(undefined, undefined), canEmulate(emptyBrief(), emptyBrief()), canEmulate(higher, undefined), canEmulate(undefined, { ...emptyBrief(), text: { sC1: 'x' } })]).toEqual([false, false, true, true]);
    expect(Object.values(splitOrder(b, [], true)).join('')).not.toContain('emu');
  });
});

// Markko 2026-12-31: ülema käsk (D) läheb ise otseste alluvate B alla, ainult oma poolel; midagi enda kirjutatut ei kao.
import { describe, expect, it } from 'vitest';
import { defaultOrg, emptyBrief, higherBrief, jointOrder, openOrders, orderFor, ownOrder, postOf, putOrder, type Brief, type BriefText, type PostOrders, type Role } from '../src/index.js';

const org = defaultOrg(), at = (node: string, side: 'b' | 'r' = 'b'): Role => ({ kind: 'side', side, node });
const say = (text: Partial<Record<BriefText, string>>, x: Partial<Brief> = {}): Brief => ({ ...emptyBrief(), text, ...x });
const coy = org.find((n) => n.side === 'b' && n.kind === 'coy')!, plt = org.find((n) => n.parent === coy.id && n.kind === 'plt')!, sqd = org.find((n) => n.parent === plt.id && n.kind === 'sqd')!, bn = org.find((n) => n.id === coy.parent)!;
const put = (was: PostOrders | undefined, post: string, b: Brief, t: number) => putOrder(was ? { data: { orders: was } } : null, post, { brief: b, local: b }, t);

describe('ülema käsk alluvale', () => {
  it('jõuab ainult otsese alluvani, ilma lahenduskäigu ja ülema enda B-ta', () => {
    const o = put(undefined, coy.id, say({ concept: 'KIIL', sEnemy: 'MÕTTED' }, { up: { by: '1p ü', text: { pUp: 'PATALJON' } } }), 5);
    const got = orderFor(o, org, at(plt.id))!;
    expect(got).toMatchObject({ at: 5, brief: { text: { concept: 'KIIL' } } }); expect(JSON.stringify(got)).not.toMatch(/MÕTTED|PATALJON/);
    // rühmaülema koht annab sama mis rühm; jagu, kompanii ise ja pataljon seda B-s ei näe
    const lead = org.find((n) => n.kind === 'pos' && n.lead && n.parent === plt.id);
    if (lead) { expect(orderFor(o, org, at(lead.id))).toEqual(got); expect(postOf(org, at(lead.id))).toBe(plt.id); }
    for (const n of [sqd, coy, bn]) expect(orderFor(o, org, at(n.id))).toBeNull();
    expect(orderFor(o, org, at(org.find((n) => n.side === 'r' && n.kind === 'plt')!.id, 'r'))).toBeNull(); expect(orderFor(o, org, { kind: 'admin' })).toBeNull();
  });
  it('tühi käsk ega ainult lahenduskäik ei ole käsk', () => expect(orderFor(put(undefined, coy.id, say({ sEnemy: 'x' }), 1), org, at(plt.id))).toBeNull());
  it('iga ülema käsk jääb alles, muutmata käsk ei saa uut aega ja vana ühine käsk ei kao', () => {
    let o = putOrder({ data: { brief: say({ concept: 'VANA' }) }, part: { brief: say({ concept: 'VANA' }) } }, plt.id, { brief: say({ concept: 'RÜHM' }), local: say({ concept: 'RÜHM' }) }, 10);
    expect([ownOrder({ orders: o }, plt.id)!.text.concept, ownOrder({ orders: o }, coy.id)!.text.concept]).toEqual(['RÜHM', 'VANA']);
    o = put(o, coy.id, say({ concept: 'KOMPANII' }), 20); o = put(o, plt.id, say({ concept: 'RÜHM' }), 30);
    expect([o[plt.id].at, o[coy.id].at, o[''].brief.text.concept]).toEqual([10, 20, 'VANA']);
    expect(jointOrder(o, org).text.concept).toBe(`${coy.name}: KOMPANII\n${plt.name}: RÜHM`);
    expect(jointOrder(put(undefined, plt.id, say({ concept: 'ÜKS' }), 1), org).text.concept).toBe('ÜKS');
  });
  it('mängus kehtivad kõigi ülemate ülesanded ja tuled; mängu koordinaadid brauserisse ei lähe', () => {
    const f = (id: string) => ({ id, name: id, unit: 'u', to: [1, 2] as [number, number], shell: 'he' as const, rounds: 3, what: '', why: '', end: '', trigger: { kind: 'manual' as const } });
    const o = put(put(undefined, coy.id, say({}, { fires: [f('T1')] }), 1), plt.id, say({}, { fires: [f('T1'), f('T2')] }), 2);
    expect(jointOrder(o, org, 'local').fires.map((x) => x.id)).toEqual(['T1', 'T2']);
    expect(JSON.stringify(openOrders({ orders: o }))).not.toContain('local');
  });
  it('kui mängu juhi käsku ei ole, jääb mängija enda B alles ka pärast ülema käsku', () => {
    const own = say({}, { up: { by: '1k kü', text: { pUp: 'ISE' } } });
    expect(higherBrief({ b: own }, 'b').brief!.text.pUp).toBe('ISE');
    expect(ownOrder({ orders: put(undefined, plt.id, own, 1) }, plt.id)!.up!.text.pUp).toBe('ISE');
  });
});

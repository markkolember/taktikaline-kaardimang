// Regressioonitest (Markko 2026-12-30): mängija ei näe oma plaanis teise poole vastutusalasid; mängu juht näeb mõlemat ja saab poole määrata.
import { afterEach, describe, expect, it, vi } from 'vitest';
const role = vi.hoisted(() => ({ now: null as any }));
vi.mock('../src/account', () => ({ currentRole: () => role.now, orgNodes: () => [], api: async () => ({}) }));
import { composeOp, concealed } from '../src/ops';
import { timeLines } from '../src/timelines';
import { graphicMenu } from '../src/unitmenu';
import { emptyPlan, type GraphicFeature, type Plan } from '../src/plan';

const g = (id: string, gtype: GraphicFeature['gtype'], color: 'b' | 'r' | 'k', o: Partial<GraphicFeature> = {}): GraphicFeature => ({ id, kind: 'graphic', layer: 'l', gtype, color, label: id, coords: [[25, 58], [25.1, 58], [25.1, 58.1]], ...o });
const plan = (...features: Plan['features']): Plan => ({ ...emptyPlan(), layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features });
afterEach(() => { role.now = null; });

const marks = [g('sinA', 'area', 'b', { up: true }), g('punA', 'area', 'r', { up: true }), g('sinP', 'boundary', 'b'), g('punP', 'boundary', 'r'), g('vana', 'area', 'k'), g('punF', 'phase', 'r', { up: true }), g('siht', 'objective', 'k')];
const seen = (p: Plan) => p.features.filter((f) => !concealed(p, f)).map((f) => f.id);

describe('vastutusalad enda plaanis', () => {
  it('kumbki pool näeb ainult enda omi, mängu juht kõiki', () => {
    const p = plan(...marks);
    role.now = { kind: 'side', side: 'b', node: 'b' }; expect(seen(p)).toEqual(['sinA', 'sinP', 'siht']);
    role.now = { kind: 'side', side: 'r', node: 'r' }; expect(seen(p)).toEqual(['punA', 'punP', 'punF', 'siht']);
    role.now = { kind: 'admin' }; expect(seen(p)).toHaveLength(marks.length);
  });
  it('teise poole nooled, kaevikud ja etapijooned on peidus, aga jäävad plaani alles; enda hinnang ja must on näha', () => {
    const p = plan(g('sinN', 'axis', 'b'), g('punN', 'axis', 'r'), g('punK', 'trench', 'r'), g('punE', 'phase', 'r'), g('punT', 't_screen', 'r'), g('oletus', 'axis', 'r', { est: 'b' }), g('miin', 'minefield', 'k')), was = structuredClone(p);
    role.now = { kind: 'side', side: 'b', node: 'b' }; expect(seen(p)).toEqual(['sinN', 'oletus', 'miin']);
    role.now = { kind: 'side', side: 'r', node: 'r' }; expect(seen(p)).toEqual(['punN', 'punK', 'punE', 'punT', 'miin']);
    role.now = { kind: 'admin' }; expect(seen(p)).toHaveLength(7);
    expect(p).toEqual(was);
    // valmis mängus jääb mõlemale jagatud kihi kaevik näha, vastutusala mitte
    const op = { ...plan(g('punK', 'trench', 'r'), g('punA', 'area', 'r')), op: { id: 1, name: 'x', as: 'b' as const, rev: null } };
    role.now = { kind: 'side', side: 'b', node: 'b' }; expect(seen(op)).toEqual(['punK']);
  });
  it('ilma pooleta ala poole enda kihil on selle poole oma', () => {
    const p = composeOp({ id: 1, name: 'x' }, 'r', { ...plan(), layers: [] }, { r: { data: { layers: [{ id: 'l', name: 'l', visible: true }], features: [g('vana', 'area', 'k')] }, rev: 1 } });
    expect(p.features).toMatchObject([{ id: 'vana', color: 'r' }]);
  });
  it('ilma pooleta ala aeg ei jõua kummagi poole ajajoonele', () => {
    const at = { sched: { stage: '1', from: 'D+1' } };
    expect(timeLines([g('vana', 'area', 'k', at)], 600)).toEqual([]);
    expect(timeLines([g('punA', 'area', 'r', at)], 600).map((x) => x.side)).toEqual(['r']);
  });
  it('vastutusalale saab valida ainult sinise või punase poole', () => {
    const html = graphicMenu('Ala', { can: true, name: '', color: 'k', bend: false, sided: true }, String);
    expect(html).toContain('data-umc="b"'); expect(html).toContain('data-umc="r"'); expect(html).not.toContain('data-umc="k"');
    expect(html).toContain('ei ole poolt');
  });
});

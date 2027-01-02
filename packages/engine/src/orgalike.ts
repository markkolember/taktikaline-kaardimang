/**
 * KIHT: MÄNGUMOOTOR. Samasugused üksused struktuuris: kui ühte jagu muudetakse, saab sama muudatuse teha korraga kõigis, mis olid enne
 * täpselt samasugused. Üksuste oma nimed ja olemasolevad id-d jäävad, et plaanide üksused oma ülema alt ära ei kaoks. Lisaks sõlme tõstmine.
 */
import { CHILD_KINDS, chain, type OrgNode } from './org.js';

type Kids = Map<string | null, OrgNode[]>;
const kidsOf = (nodes: OrgNode[]): Kids => {
  const m: Kids = new Map();
  for (const n of nodes) { const l = m.get(n.parent); if (l) l.push(n); else m.set(n.parent, [n]); }
  for (const l of m.values()) l.sort((a, b) => a.sort - b.sort);
  return m;
};
/** Üksuse sisu ilma tema enda nime ja id-deta. */
function print(kids: Kids, n: OrgNode): string {
  const list = kids.get(n.id) ?? [];
  return JSON.stringify([n.kit ?? 0, list.map((k) => [k.kind, k.name, k.lead, k.pair ? list.findIndex((x) => x.id === k.pair) : -1, print(kids, k)])]);
}
/** Teised sama taseme üksused, mille sisu on täpselt sama. */
export function alike(nodes: OrgNode[], id: string): OrgNode[] {
  const me = nodes.find((n) => n.id === id);
  if (!me || me.kind === 'pos' || !me.parent) return [];
  const kids = kidsOf(nodes), mine = print(kids, me);
  return nodes.filter((n) => n.id !== id && n.side === me.side && n.kind === me.kind && print(kids, n) === mine);
}
/** Kõige väiksem üksus, mille sees muudatus tehti. */
function changedUnit(before: OrgNode[], after: OrgNode[]): string | null {
  const old = new Map(before.map((n) => [n.id, n])), now = new Map(after.map((n) => [n.id, n])), hit = new Set<string | null>();
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const n of after) {
    const o = old.get(n.id);
    if (!o) { if (!now.has(n.parent ?? '') || old.has(n.parent ?? '')) hit.add(n.parent); continue; }
    if (o.parent !== n.parent) { hit.add(o.parent); hit.add(n.parent); } else if (o.name !== n.name || o.sort !== n.sort || o.lead !== n.lead || o.pair !== n.pair) hit.add(n.parent);
    if (!same(o.kit, n.kit)) hit.add(n.kind === 'pos' ? n.parent : n.id);
  }
  for (const n of before) if (!now.has(n.id) && now.has(n.parent ?? '')) hit.add(n.parent);
  const lines = [...hit].map((id) => chain(after, id));
  return lines.length ? lines[0].find((id) => lines.every((l) => l.includes(id))) ?? null : null;
}
/** Teeb `before` -> `after` muudatuse ka samasugustes üksustes. `n` on, mitut peale esimese muudeti. */
export function spread(before: OrgNode[], after: OrgNode[], newId: () => string): { nodes: OrgNode[]; n: number } {
  const unit = changedUnit(before, after), src = after.find((n) => n.id === unit), peers = unit && before.some((n) => n.id === unit) ? alike(before, unit).filter((p) => after.some((n) => n.id === p.id)) : [];
  if (!src || !peers.length) return { nodes: after, n: 0 };
  const was = kidsOf(before), now = kidsOf(after), drop = new Set<string>(), add: OrgNode[] = [], kit = new Map<string, OrgNode['kit']>();
  for (const p of peers) {
    const twin = new Map<string, string>(), walk = (a: string, b: string) => (was.get(a) ?? []).forEach((k, i) => { const o = was.get(b)![i]; twin.set(k.id, o.id); drop.add(o.id); walk(k.id, o.id); });
    walk(unit!, p.id);
    const id = (x: string) => { if (!twin.has(x)) twin.set(x, newId()); return twin.get(x)!; };
    const grow = (from: string, to: string) => { for (const k of now.get(from) ?? []) { const c = structuredClone(k); c.id = id(k.id); c.parent = to; if (k.pair) c.pair = id(k.pair); add.push(c); grow(k.id, c.id); } };
    grow(unit!, p.id);
    kit.set(p.id, src.kit);
  }
  const rest = after.filter((n) => !drop.has(n.id)).map((n) => { if (!kit.has(n.id)) return n; const { kit: _, ...x } = n, k = kit.get(n.id); return k ? { ...x, kit: structuredClone(k) } : x; });
  return { nodes: [...rest, ...add], n: peers.length };
}

/** Kuhu lohistatud sõlm läheb: üksuse alla või samasuguse ette. Puudub, kui sinna ei sobi. */
export function dropPlace(nodes: OrgNode[], id: string, onto: string): { parent: string; before?: string } | null {
  const n = nodes.find((x) => x.id === id), to = nodes.find((x) => x.id === onto);
  if (!n?.parent || !to || to.side !== n.side || chain(nodes, onto).includes(id)) return null;
  // oma ülema peale lohistamine ei muuda midagi
  if (CHILD_KINDS[to.kind].includes(n.kind)) return to.id === n.parent ? null : { parent: to.id };
  const up = nodes.find((x) => x.id === to.parent);
  return up && (to.kind === 'pos') === (n.kind === 'pos') && CHILD_KINDS[up.kind].includes(n.kind) ? { parent: up.id, before: to.id } : null;
}
/** Tõstab sõlme koos alluvatega. Teise üksusesse viidud ülem ei ole seal enam ülem ja lahingpaar laguneb. */
export function dropNode(nodes: OrgNode[], id: string, onto: string): OrgNode[] {
  const at = dropPlace(nodes, id, onto), n = nodes.find((x) => x.id === id);
  if (!at || !n) return nodes;
  const list = nodes.filter((x) => x.parent === at.parent && x.id !== id && !x.lead).sort((a, b) => a.sort - b.sort).map((x) => x.id), i = at.before ? list.indexOf(at.before) : -1;
  // ülema ette lohistatu läheb esimeseks
  if (i >= 0) list.splice(i, 0, id); else if (at.before) list.unshift(id); else list.push(id);
  const away = at.parent !== n.parent, sort = new Map(list.map((x, k) => [x, k + 1]));
  return nodes.map((x) => {
    if (away && n.pair && x.id === n.pair) { const { pair: _, ...r } = x; return sort.has(r.id) ? { ...r, sort: sort.get(r.id)! } : r; }
    if (x.id === id) { const { pair, ...r } = x; return { ...r, parent: at.parent, sort: sort.get(id)!, lead: away ? false : x.lead, ...(pair && !away ? { pair } : {}) }; }
    return sort.has(x.id) ? { ...x, sort: sort.get(x.id)! } : x;
  });
}

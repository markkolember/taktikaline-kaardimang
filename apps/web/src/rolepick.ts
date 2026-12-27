import { ORG_KINDS, type OrgNode, type Role, type Side } from '@tkm/engine';
import { t, type Key } from './i18n';

/**
 * Vasaku menüü algus: kellena mängitakse. Kõigepealt pool (oma või VA), siis ametikoht (kompaniiülem, rühmaülem, jaoülem,
 * kuulipildur ...) ja millises üksuses. Kõik valikud tulevad ettevalmistatud struktuurist, seega on iga valik kohe kehtiv.
 */

// --- Ametikohad struktuurist: ülemad taseme järgi, jao liikmed nime järgi ---

export interface Post { key: string; label: string; nodes: OrgNode[] }

export function postsOf(org: OrgNode[], side: Side): Post[] {
  const mine = org.filter((n) => n.side === side), kids = new Map<string, OrgNode[]>(), out: Record<string, Post & { rank: number }> = {};
  for (const n of mine) if (n.parent) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n);
  for (const l of kids.values()) l.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'et', { numeric: true }));
  const put = (key: string, label: string, rank: number, n: OrgNode) => (out[key] ??= { key, label, rank, nodes: [] }).nodes.push(n);
  const walk = (u: OrgNode) => {
    const rank = ORG_KINDS.indexOf(u.kind) * 2, list = kids.get(u.id) ?? [];
    // üksusel, kuhu ülema kohta pole pandud, on ülem üksus ise
    put(`+${u.kind}`, t(`lead_${u.kind}` as Key), rank, list.find((x) => x.kind === 'pos' && x.lead) ?? u);
    for (const x of list) if (x.kind !== 'pos') walk(x); else if (!x.lead) put(`-${u.kind}|${x.name}`, x.name, rank + 1, x);
  };
  const root = mine.find((n) => !n.parent);
  if (root) walk(root);
  return Object.values(out).sort((a, b) => a.rank - b.rank);
}

/** Millisesse ametikohta roll kuulub. Kui rolliks on üksus ise, on see selle ülem. */
function postAt(org: OrgNode[], posts: Post[], id: string): { post: Post; node: OrgNode } | null {
  const n = org.find((x) => x.id === id), lead = n && n.kind !== 'pos' ? org.find((x) => x.parent === id && x.kind === 'pos' && x.lead) : undefined;
  for (const post of posts) for (const node of post.nodes) if (node.id === id || node.id === lead?.id) return { post, node };
  return null;
}

// --- Uus roll pärast ühte valikut: võimalikult sarnane senisele ---

/** Mitu taset on kahe id teekonnas algusest sama ("1.2.3" ja "1.2.1" = 2). */
const near = (a: string, b: string) => { const x = a.split('.').slice(1), y = b.split('.').slice(1); let i = 0; while (i < x.length && x[i] === y[i]) i++; return i; };
const closest = (list: OrgNode[], id: string) => list.reduce((best, n) => (near(n.id, id) > near(best.id, id) ? n : best));

export function pickRole(org: OrgNode[], cur: Role | null, what: 'side' | 'post' | 'unit', value: string): Role | null {
  if (what === 'side' && value === 'admin') return { kind: 'admin' };
  const side: Side = what === 'side' ? (value === 'r' ? 'r' : 'b') : cur?.kind === 'side' ? cur.side : 'b', posts = postsOf(org, side);
  if (!posts.length) return null;
  const from = cur?.kind === 'side' ? cur.node : side;
  if (what === 'unit') return posts.some((p) => p.nodes.some((n) => n.id === value)) ? { kind: 'side', side, node: value } : null;
  const was = cur?.kind === 'side' ? postAt(org, postsOf(org, cur.side), from)?.post.key : undefined;
  const post = posts.find((p) => p.key === (what === 'post' ? value : was)) ?? posts[0];
  return { kind: 'side', side, node: closest(post.nodes, from).id };
}

// --- Vaade ---

/** `locked`: mängu ajal rolli ei vahetata. */
export function roleBarHtml(org: OrgNode[], role: Role | null, o: { admin: boolean; locked: boolean; about: (n: OrgNode) => string; esc: (s: unknown) => string }): string {
  const { esc } = o, dis = o.locked ? 'disabled' : '', side = role?.kind === 'side' ? role.side : null;
  const btn = (v: string, label: Key, on: boolean) => `<button data-rp="side" data-v="${v}" class="p-${v}${on ? ' on' : ''}" aria-pressed="${on}" ${dis}>${esc(t(label)).replace('/', '/<wbr>')}</button>`;
  const head = `<b class="rh">${esc(t('playAs'))}</b><div class="rs">${btn('b', 'playOwn', side === 'b')}${btn('r', 'playFoe', side === 'r')}${o.admin ? btn('admin', 'playAdmin', role?.kind === 'admin') : ''}</div>`;
  // mängu ajal ainult lühike rida, et käskudele jääks rohkem ruumi
  const short = (text: string, about = '') => `<div class="rolebar"><b class="rh">${esc(t('playAs'))}: ${esc(text)}</b>${about ? `<p class="small">${esc(about)}</p>` : ''}</div>`;
  if (role?.kind !== 'side') return o.locked && role ? short(t('playAdmin')) : `<div class="rolebar">${head}</div>`;
  const posts = postsOf(org, role.side), at = postAt(org, posts, role.node), by = new Map(org.map((n) => [n.id, n]));
  /** Üksuse teekond ilma pataljonita; pataljoniülemal pataljon ise. */
  const path = (n: OrgNode): string => {
    const up: string[] = [];
    for (let c = n.kind === 'pos' ? by.get(n.parent!) : n; c; c = c.parent ? by.get(c.parent) : undefined) if (c.parent || !up.length) up.unshift(c.name);
    return up.join(' › ');
  };
  if (o.locked && at) return short([t(role.side === 'b' ? 'playOwn' : 'playFoe'), at.post.label, path(at.node)].join(' · '), o.about(at.node));
  const seen = new Map<string, number>();
  const units = (at?.post.nodes ?? []).map((n) => {
    const p = path(n), k = (seen.get(p) ?? 0) + 1;
    seen.set(p, k);
    return `<option value="${esc(n.id)}" ${n.id === at?.node.id ? 'selected' : ''}>${esc(k > 1 ? `${p} (${k})` : p)}</option>`;
  });
  return `<div class="rolebar">${head}
    <label class="f">${esc(t('playPost'))}<select data-rp="post" ${dis}>${posts.map((p) => `<option value="${esc(p.key)}" ${p === at?.post ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
    <label class="f">${esc(t('playUnit'))}<select data-rp="unit" ${dis}>${units.join('')}</select></label>
    ${at ? `<p class="small">${esc(o.about(at.node))}</p>` : ''}</div>`;
}

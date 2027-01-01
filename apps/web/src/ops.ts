import { BRIEF_TIERS, commandNode, emptyBrief, orderFor, ownOrder, postOf, type PostOrder, type PostOrders, foreignMark, isSideMark, seesMark, serializeScenario, tierSide, type Role, type Side } from '@tkm/engine';
import { api, currentRole, orgNodes } from './account';
import { foeReal } from './estimate';
import { giveOrder, validatePlan, type Layer, type LngLat, type OpLink, type Plan, type SymbolFeature } from './plan';
import { scenarioFromPlan, type AiSide } from './session';

/**
 * Ühine operatsioon serveris kahes kihis. Admin avaldab algplaani, kumbki pool teeb selle peale oma plaani.
 * Pool saab admini üksustest muuta ainult oma üksuste asukohta, marsruuti ja tulereegleid.
 */
export interface OpMeta { id: number; name: string; updated: number; /** Taktikalise otsustusmängu olukord. */ tom?: boolean; about?: string; /** Ainult adminile: kas osalejad näevad mängu ja kas selle struktuur on praegu kasutusel. */ shared?: boolean; org?: 'none' | 'same' | 'other' }
type Move = Pick<SymbolFeature, 'pos' | 'route' | 'roe' | 'dig' | 'reserve' | 'watch' | 'front'> & { task: string; att: string };
export interface SideData { layers: Layer[]; features: Plan['features']; moves?: Record<string, Move>; brief?: unknown; /** Iga ülema enda käsk; `brief` on neist kokku pandud. */ orders?: PostOrders }
interface OpAnswer { op: OpMeta; data: any; sides: Partial<Record<Side, { data: SideData; rev: number; by: string } | null>> }

const AFF = { b: 'F', r: 'H' } as const;

// --- Õigused: mida ühises operatsioonis muuta tohib ---

export const ownerOf = (l: Layer | undefined) => l?.owner ?? 'a';
export function canEdit(p: Plan, layerId: string): boolean {
  if (p.op?.stage) return false;
  return !p.op || ownerOf(p.layers.find((l) => l.id === layerId)) === p.op.as;
}
/** Oma poole üksust admini kihis võib pool paigutada, aga mitte muuta ega kustutada. */
export const canPlace = (p: Plan, f: Plan['features'][number]) => canSetUp(p, f) && !foeReal(p, f, sideNow(p));
/** Pool, kellena praegu planeeritakse; mängu juhil puudub. Sama kehtib ka admini kontole, kes on poole valinud. */
export const sideNow = (p: Plan): Side | null => {
  if (p.op) return p.op.as === 'a' ? null : p.op.as;
  const role = currentRole();
  return role?.kind === 'side' ? role.side : null;
};
const affSide = (a: string): Side => (a === 'H' ? 'r' : 'b');
/** Märk, mida mängijale ei näidata: teise poole ülema käsu üksused ja joonised. Enda plaanis on need kõik teise poole joonised; valmis mängus on server need juba välja jätnud ja mõlemale jagatud kihi märgid jäävad näha. */
export const concealed = (p: Plan, f: Plan['features'][number]) => { const side = sideNow(p); if (f.kind === 'symbol') return !!side && !!f.up && (f.est ?? affSide(f.aff)) !== side; return !!side && (p.op ? foreignMark(f, side) : !seesMark(f, side)); };
/** Märgi muutmine ja kustutamine: teise poole päris üksused on lukus ka enda plaanis. */
export const canChange = (p: Plan, f: Plan['features'][number]) => canEdit(p, f.layer) && !foeReal(p, f, sideNow(p));
/** Mängu seadistamine (K): enda plaanis paneb kasutaja kaardi serva ka vastase päris üksused, muidu ei oleks tal kelle vastu mängida. */
export const canSetUp = (p: Plan, f: Plan['features'][number]) =>
  canEdit(p, f.layer) || (!p.op?.stage && f.kind === 'symbol' && !!p.op && p.op.as !== 'a' && f.aff === AFF[p.op.as] && ownerOf(p.layers.find((l) => l.id === f.layer)) === 'a');

// --- Avamine: admini plaan ja selle peal poole oma kihid ---

/** Käimasolev mäng valmis mängust: kes on kohal ja kas see on juba alanud. */
export interface OpenGame { op: number; code: string; b: number; r: number; a: number; ai?: AiSide; started: boolean; expires: number; /** Vaatleja kood (ainult adminile). */ watch?: string; closed: boolean }
export const listOps = () => api<{ ops: OpMeta[]; open: OpenGame[] }>('/api/ops');

export async function openOp(id: number): Promise<Plan> {
  const role = currentRole();
  const r = await api<OpAnswer>('/api/ops/get', { id, role });
  const as: OpLink['as'] = role?.kind === 'admin' ? 'a' : (role as Extract<Role, { kind: 'side' }>).side;
  const p = composeOp(r.op, as, r.data, r.sides, role);
  opened = as === 'a' ? null : { id, rev: p.op!.rev, map: mapOf(p) };
  return p;
}

/** Paneb kokku plaani, mida redaktoris näidatakse: admini kihid ja nende peal poolte omad. Sama kasutab ka TOM. */
export function composeOp(op: { id: number; name: string; updated?: number }, as: OpLink['as'], data: any, sides: Partial<Record<Side, { data: SideData; rev: number | null } | null>>, role: Role | null = null): Plan {
  const r = { op, data, sides };
  const layers: Layer[] = (r.data.layers ?? []).map((l: Layer) => ({ ...l, owner: 'a' }));
  const features = [...(r.data.features ?? [])], briefs = { ...r.data.briefs };
  for (const s of ['b', 'r'] as Side[]) {
    const part = r.sides[s];
    if (!part) continue;
    for (const [fid, m] of Object.entries(part.data.moves ?? {})) {
      const i = features.findIndex((f) => f.id === fid);
      if (i >= 0) features[i] = { ...features[i], ...m };
    }
    layers.push(...part.data.layers.map((l) => ({ ...l, owner: s })));
    // poole pandud vastase üksus on tema oletus ka siis, kui see on salvestatud enne vastava tunnuse lisamist
    features.push(...part.data.features.map((f) => (f.kind === 'symbol' && !f.est && f.aff === AFF[s === 'b' ? 'r' : 'b'] ? { ...f, est: s }
      // ilma pooleta vastutusala poole enda kihil on selle poole oma
      : f.kind === 'graphic' && f.color === 'k' && isSideMark(f.gtype) ? { ...f, color: s } : f)));
    // ülem kirjutab enda käsku; mängu juht näeb kõigi ülemate käske koos
    briefs[s] = s === as ? ownOrder(part.data, postOf(orgNodes(), role)) : part.data.brief;
  }
  // igal poolel on alati vähemalt üks oma kiht, kuhu joonistada
  if (!layers.some((l) => l.owner === as)) layers.push({ id: `op-${as}`, name: as === 'a' ? 'Admin' : as === 'b' ? 'Sinise plaan' : 'Punase plaan', visible: true, owner: as });
  const activeLayer = layers.find((l) => l.owner === as)!.id;
  // admini planeerimise kell on tema oma: pool alustab enda kella ise
  const p = validatePlan({ ...r.data, prep: as === 'a' ? r.data.prep : undefined, layers, features, briefs, activeLayer, name: r.op.name, op: { id: r.op.id, name: r.op.name, as, rev: as === 'a' ? op.updated ?? null : r.sides[as]?.rev ?? null, ...(as === 'a' ? {} : { post: postOf(orgNodes(), role) ?? undefined }) } });
  if (as !== 'a') giveOrder(p, orderFor(r.sides[as]?.data.orders, orgNodes(), role));
  return p;
}

// --- Salvestamine: admin avaldab algplaani, pool oma osa ---

/** Algplaan läheb serverisse ilma poolte kihtide ja käskudeta. Uus mäng avatud mängust saab poolte plaanidest koopia. */
export async function publishOp(p: Plan, asNew: boolean, about?: string): Promise<OpLink> {
  const layers = p.layers.filter((l) => ownerOf(l) === 'a').map((l) => ({ ...l, owner: 'a' as const })), ids = new Set(layers.map((l) => l.id));
  const { op: _op, ...rest } = p;
  const data: Plan = {
    ...rest, layers, features: p.features.filter((f) => ids.has(f.layer)), activeLayer: ids.has(p.activeLayer) ? p.activeLayer : layers[0]?.id ?? '',
    briefs: Object.fromEntries(BRIEF_TIERS.filter((k) => k.startsWith('a') && p.briefs[k]).map((k) => [k, p.briefs[k]!])),
  };
  const r = await api<{ op: OpMeta }>('/api/ops/publish', { id: asNew ? null : p.op?.id ?? null, ...(asNew ? { from: p.op?.id } : { rev: p.op?.rev }), name: p.name, about, data, scenario: serializeScenario(scenarioFromPlan(data, true)) });
  return { id: r.op.id, name: r.op.name, as: 'a', rev: r.op.updated };
}

/** Poole osa plaanist: `data` redaktori jaoks ja `part` mängu jaoks. */
export function sidePayload(p: Plan) {
  const side = p.op!.as as Side;
  const layers = p.layers.filter((l) => l.owner === side), ids = new Set(layers.map((l) => l.id));
  const moves: Record<string, Move> = {};
  for (const f of p.features) if (f.kind === 'symbol' && !ids.has(f.layer) && !f.up && canPlace(p, f)) moves[f.id] = { pos: f.pos as LngLat, route: f.route, roe: f.roe, dig: f.dig, task: f.task ?? '', att: f.att ?? '', reserve: !!f.reserve, watch: f.watch, front: f.front };
  const sc = scenarioFromPlan(p, true);
  return {
    data: { layers, features: p.features.filter((f) => ids.has(f.layer)), moves, brief: p.briefs[side] ?? emptyBrief() },
    part: { units: sc.units.filter((u) => u.side === side), graphics: sc.graphics!.filter((g) => (g.est ?? g.color) === side), brief: sc.briefs?.[side] ?? emptyBrief(), reserve: (sc.reserve ?? []).filter((u) => u.side === side).map((u) => u.id) },
  };
}

/** Poole ühine kaart sellisena, nagu see viimati serverist tuli või sinna läks: nii on teada, kas mängija seda muutis. */
let opened: { id: number; rev: number | null; map: string } | null = null;
const mapOf = (p: Plan) => { const { layers, features, moves } = sidePayload(p).data; return JSON.stringify([layers, features, moves]); };

/** Otsese ülema praegune käsk. */
export const givenNow = (id: number) => api<{ order: PostOrder | null }>('/api/ops/given', { id, role: currentRole() });

/** `fresh`: serveris oli vahepeal teise ülema salvestus, seega tuleb mäng uuesti laadida. */
export async function saveSide(p: Plan): Promise<{ link: OpLink; fresh?: boolean }> {
  const op = p.op!, map = mapOf(p), same = opened?.id === op.id && opened.rev === op.rev && opened.map === map;
  const r = await api<{ rev: number; fresh?: boolean }>('/api/ops/side', { id: op.id, role: currentRole(), rev: op.rev, map: !same, ...sidePayload(p) });
  opened = { id: op.id, rev: r.rev, map };
  return { link: { ...op, rev: r.rev }, fresh: r.fresh };
}

/** Kas praegune roll tohib operatsiooni oma osa salvestada (laskur näiteks ainult vaatab). */
export function canSaveOp(p: Plan): boolean {
  const role = currentRole();
  if (!p.op || !role) return false;
  return p.op.as === 'a' ? role.kind === 'admin' : role.kind === 'side' && role.side === p.op.as && !!commandNode(orgNodes(), role);
}
export { tierSide };

/**
 * KIHT: FRONTEND. Mitu aktiivset üksust korraga planeerimisel ja struktuuriüksuse valik mängijate valikus (K).
 * Siin on ainult nupud ja plaani muutmine: rivi ja rännaku kohad arvutab mängumootor (arrange.ts), klõpsud ühendab main.ts.
 */
import type { Feature } from 'geojson';
import {
  RIDE_UNIT, UNITS, arrange, arrangeRules, bboxSize, chain, crewRides, edgeStart, sheetOf, slide, milsRad, orgToSide, toLngLat, toLocal,
  type Arranged, type Formation, type OrgNode, type Pt, type Side, type UnitType,
} from '@tkm/engine';
import { t } from './i18n';
import { planTerrain, uid, type LngLat, type Plan, type SymbolFeature } from './plan';
import { GAME_KEY, gameTypeOf } from './session';
import { nodeSymbols, spareNodes } from './situation';
import { entry, type RoleKey } from './symbols';

type Esc = (s: unknown) => string;
const AFF = { b: 'F', r: 'H' } as const;
const sideOf = (f: SymbolFeature): Side => (f.aff === 'F' ? 'b' : 'r');
/** Mänguala meetrites ja selle maastik; tühi, kui mänguala pole valitud. */
const field = (p: Plan) => (p.area ? { bbox: p.area.bbox, ...bboxSize(p.area.bbox), terrain: planTerrain(p) } : null);
const rulesFor = (p: Plan, s: Side) => arrangeRules(p.doctrine?.[s], p.tactics?.[s], sheetOf(p, s));
const unitsOf = (list: SymbolFeature[]) => list.flatMap((f) => { const type = gameTypeOf(f); return type ? [{ id: f.id, type, ...(f.org ? { org: f.org } : {}) }] : []; });

// --- Struktuuriüksuse valik: üksused struktuurist kaardi serva ---

/** Valikus on pataljonist jaoni kõik üksused. Terve brigaad ühele mängualale ei mahu. */
export const structureOptions = (org: OrgNode[], side: Side): { node: OrgNode; depth: number }[] => {
  const out: { node: OrgNode; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of org.filter((x) => x.side === side && x.parent === parent && x.kind !== 'pos' && x.kind !== 'half').sort((a, b) => a.sort - b.sort)) {
      if (n.kind !== 'bde') out.push({ node: n, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
};
/** Milline struktuuriüksus on praegu kaardil: kõige väiksem, mille alla kõik selle poole üksused kuuluvad. */
export function structureNow(p: Plan, org: OrgNode[], side: Side): string {
  const all = p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && f.aff === AFF[side] && !f.reserve && !!f.org && !!gameTypeOf(f)).map((f) => chain(org, f.org)).filter((c) => c.length);
  return all.length ? all[0].find((id) => all.every((c) => c.includes(id))) ?? '' : '';
}

/** Mida valikuaken näitab: kasutaja enda valik, kuni see on struktuuris olemas, muidu kaardil olevate üksuste järgi. */
export const structureShown = (p: Plan, org: OrgNode[], side: Side): string => {
  const own = p.structure?.[side];
  return own && org.some((n) => n.id === own && n.side === side) ? own : structureNow(p, org, side);
};

/** Varustuse kirjest mänguüksus: jao masin, miinipildujad ja luuremasinad. Muu varustus eraldi märki ei saa. */
const KIT_UNIT: Record<string, UnitType> = { cv90: 'cv90', pasi: 'pasi', sisu: 'sisu', man: 'man', mtlb: 'mtlb', bmd2: 'bmd2', brdm2: 'brdm', car: 'rec', mor81: 'mor81', mor82r: 'mor81', mor120: 'mor', ags17: 'ags', tankr: 'tank', nona: 'nona', spgr: 'spg', mlrsr: 'mlrs', cpr: 'mtlb' };
/** Masinad, millest iga üks on kaardil eraldi märk (teistel rühmadel on üks märk rühma kohta). */
const EACH: UnitType[] = ['tank', 'nona', 'spg', 'mlrs'];
const symbol = (type: UnitType, side: Side, layer: string, designation: string, org: string): SymbolFeature => {
  const key = GAME_KEY[type], e = entry(key);
  return { id: uid(), kind: 'symbol', layer, key, aff: AFF[side], echelon: e.echelon ?? 'B', hq: false, pos: [0, 0], designation: designation.slice(0, 30), higher: '', info: '', roster: [...(e.roster ?? [])] as RoleKey[], route: [], roe: 'free', org };
};
/** Jagu koos masinatega. Maha jäävad mehed, kes masinatesse ei mahu; kui masinad inimesi ei vea (tank, luuresoomuk), jääb jagu terveks. */
function withRides(s: SymbolFeature, cars: UnitType[], side: Side, layer: string): SymbolFeature[] {
  const seats = cars.reduce((n, c) => n + UNITS[c].seats, 0);
  return [seats ? { ...s, roster: s.roster.slice(0, seats), ...(s.guns ? { guns: { ...s.guns, men: s.guns.men.slice(0, seats) } } : {}) } : s, ...cars.map((c) => symbol(c, side, layer, s.designation, s.org!))];
}
/** Üksikult kaardile pandud jagudele lisatakse võitlejate sõidukid nende taha (jao ühine masin tuleb ainult terve struktuuri paigutamisel). */
export function withCrewRides(org: OrgNode[], list: SymbolFeature[], side: Side, layer: string): SymbolFeature[] {
  return list.flatMap((s) => withRides(s, crewRides(org, s.org), side, layer).map((x, i) => (i ? { ...x, pos: [s.pos[0] + ((i - 1) * 50) / (111320 * Math.cos((s.pos[1] * Math.PI) / 180)), s.pos[1] - 50 / 110540] as LngLat } : x)));
}
/** Puuduvad märgid: jalaväejaod koos oma masinaga ning ilma jagudeta rühmad (tuletoetus, luure) nende varustuse järgi. */
function missingSymbols(org: OrgNode[], node: string, side: Side, layer: string, used: (string | undefined)[]): SymbolFeature[] {
  const squads = nodeSymbols(org, spareNodes(org, side, used).free, node, side, layer, [0, 0]), by = new Map(org.map((n) => [n.id, n])), taken = new Set(used);
  const out = squads.flatMap((s) => {
    const car = by.get(s.org!)?.kit?.veh.map((v) => KIT_UNIT[v.key ?? '']).find((x) => x && UNITS[x].seats > 0);
    return withRides(s, [...(car ? [car] : []), ...crewRides(org, s.org)], side, layer);
  });
  for (const n of org.filter((x) => x.side === side && x.kind === 'plt' && !taken.has(x.id) && chain(org, x.id).includes(node) && !org.some((k) => k.parent === x.id && k.kind === 'sqd'))) {
    const items = [...(n.kit?.wpn ?? []), ...(n.kit?.veh ?? [])], hq = items.some((v) => v.key === 'cpr');
    const item = items.find((v) => { const x = KIT_UNIT[v.key ?? '']; return x && (!UNITS[x].seats || hq); }), type = item && KIT_UNIT[item.key!];
    if (type) for (let i = 0; i < (EACH.includes(type) ? Math.min(item.n, 14) : 1); i++) out.push({ ...symbol(type, side, layer, i ? `${n.name} ${i + 1}` : n.name, n.id), ...(hq ? { hq: true } : {}) });
  }
  // jagudega rühma automaatgranaadiheitjad (AGS) sõidavad jao masinal
  for (const n of org.filter((x) => x.side === side && x.kind === 'plt' && !taken.has(x.id) && chain(org, x.id).includes(node) && org.some((k) => k.parent === x.id && k.kind === 'sqd'))) {
    const ags = n.kit?.wpn.find((v) => v.key === 'ags17');
    for (let i = 0; i < Math.min(ags?.n ?? 0, 3); i++) out.push(symbol('ags', side, layer, `AGS ${n.name}`, n.id));
  }
  return out;
}

/**
 * Kompanii (ka pataljoni või jagudega rühma) enda autod ja soomukid: eraldi märgid selle üksuse all, jaotuse otsustab veebel või ülem (Markko 2027-01-01).
 * Kui allüksuste jagudel on sama masin juba küljes, on ülema real nende koguarv ja seda topelt ei panda. `have` on juba kaardil olevad masinad.
 */
function companyRides(org: OrgNode[], node: string, side: Side, layer: string, have: SymbolFeature[]): SymbolFeature[] {
  const rides = (n: OrgNode) => (n.kit?.veh ?? []).flatMap((v) => (RIDE_UNIT[v.key ?? ''] && v.key !== 'cpr' && UNITS[RIDE_UNIT[v.key!]].seats ? Array<UnitType>(Math.min(v.n, 12)).fill(RIDE_UNIT[v.key!]) : []));
  return org.filter((n) => n.side === side && !['sqd', 'half', 'pos'].includes(n.kind) && chain(org, n.id).includes(node)).flatMap((n) => {
    const low = org.filter((x) => x.id !== n.id && chain(org, x.id).includes(n.id)), squads = low.filter((x) => x.kind === 'sqd');
    if (!squads.length) return [];
    const theirs = new Set(squads.flatMap((x) => [...rides(x), ...crewRides(org, x.id)])), onMap = have.filter((f) => f.org === n.id).map((f) => gameTypeOf(f));
    // ka mehe külge antud auto (kompanii autojuht) on kompanii oma
    return [n, ...low.filter((x) => x.parent === n.id && x.kind === 'pos')].flatMap(rides).filter((c) => !theirs.has(c)).filter((c) => { const i = onMap.indexOf(c); if (i >= 0) onMap.splice(i, 1); return i < 0; })
      .map((c, i) => symbol(c, side, layer, `${n.name} ${i + 1}`, n.id));
  });
}

const MAX_UNITS = 95;
/** `est`: valmis mängus paneb pool vastase struktuuri kaardile ainult oletusena; eelmine sama valik asendatakse. */
interface Placing { add: boolean; move: (f: SymbolFeature) => boolean; est?: Side }
/**
 * Paneb valitud struktuuriüksuse mänguala serva lahingrivistusse, sinise vasakule ja punase paremale. Kaardil olevad selle üksuse märgid
 * liiguvad, puuduvad tulevad juurde ja sama poole ülejäänud üksused lähevad reservi. Tagastab paigutatud märkide id-d.
 */
export function placeStructure(p: Plan, org: OrgNode[], side: Side, node: string, may: Placing): { ids: string[]; laid: Arranged } | 'needArea' | 'empty' | 'tooMany' {
  const f = field(p);
  if (!f) return 'needArea';
  const mine = p.features.filter((x): x is SymbolFeature => x.kind === 'symbol' && x.aff === AFF[side] && !!gameTypeOf(x)), under = (x: SymbolFeature) => chain(org, x.org).includes(node);
  const have = mine.filter((x) => under(x) && may.move(x)), fresh = may.add ? [...missingSymbols(org, node, side, p.activeLayer, mine.map((x) => x.org)), ...companyRides(org, node, side, p.activeLayer, mine)] : [], all = [...have, ...fresh];
  if (!all.length) return 'empty';
  if (all.length > MAX_UNITS) return 'tooMany';
  const laid = edgeStart(f, unitsOf(all), side, rulesFor(p, side));
  for (const x of mine) if (!under(x) && may.move(x) && !x.reserve) { x.reserve = true; x.route = []; }
  for (const x of all) { const at = laid.spots.get(x.id); if (at) x.pos = toLngLat(f.bbox, at[0], at[1]); delete x.reserve; x.watch = x.front = side === 'b' ? 1600 : 4800; }
  if (may.est) { p.features = p.features.filter((x) => !(x.kind === 'symbol' && x.est === may.est && x.org)); for (const x of fresh) x.est = may.est; }
  p.features.push(...fresh);
  return { ids: all.map((x) => x.id), laid };
}

/**
 * Paneb kaardile salvestatud struktuuriüksuse, mida üldises struktuuris ei ole. Märgid saavad malli järgi oma id-d (`t5.b.1`),
 * seega ei lähe need segi üldise struktuuri üksustega ja mängus käsutab neid oma poole pataljoniülem.
 */
export function placeTemplate(p: Plan, id: number, nodes: OrgNode[], side: Side, may: Placing) {
  const own = (x: string) => `t${id}.${x}`, org = orgToSide(nodes, side).map((n) => ({ ...n, id: own(n.id), parent: n.parent && own(n.parent), ...(n.pair ? { pair: own(n.pair) } : {}) }));
  return placeStructure(p, org, side, own(side), may);
}

// --- Aktiivsed üksused: rivistus ja suund ---

/** Suund, kuhu üksused praegu vaatavad: antud suund, muidu vastase üksuste või kaardi vastasserva poole. */
function facing(p: Plan, list: SymbolFeature[], side: Side, at: Pt): number {
  const given = list.map((f) => f.front ?? f.watch).filter((m): m is number => m !== undefined);
  if (given.length) return Math.atan2(given.reduce((n, m) => n - Math.cos(milsRad(m)), 0), given.reduce((n, m) => n + Math.sin(milsRad(m)), 0));
  const foes = p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && f.aff === AFF[side === 'b' ? 'r' : 'b'] && !f.reserve).map((f) => toLocal(p.area!.bbox, f.pos[0], f.pos[1]));
  if (!foes.length) return side === 'b' ? 0 : Math.PI;
  return Math.atan2(foes.reduce((n, x) => n + x[1], 0) / foes.length - at[1], foes.reduce((n, x) => n + x[0], 0) / foes.length - at[0]);
}
/** Rivistab aktiivsed üksused ümber nende praeguse keskkoha, kummagi poole eraldi. `keep` piirab koha (TOM-i nihutamise piir). */
export function arrangeGroup(p: Plan, ids: string[], kind: Formation, keep: (id: string, to: LngLat) => LngLat): Arranged[] {
  const f = field(p);
  if (!f) return [];
  return (['b', 'r'] as Side[]).flatMap((side) => {
    const list = p.features.filter((x): x is SymbolFeature => x.kind === 'symbol' && ids.includes(x.id) && x.aff === AFF[side] && !!gameTypeOf(x));
    if (!list.length) return [];
    const pts = list.map((x) => toLocal(f.bbox, x.pos[0], x.pos[1])), at: Pt = [pts.reduce((n, x) => n + x[0], 0) / pts.length, pts.reduce((n, x) => n + x[1], 0) / pts.length];
    const laid = arrange(f, unitsOf(list), kind, at, facing(p, list, side, at), rulesFor(p, side));
    for (const x of list) { const to = laid.spots.get(x.id); if (to) x.pos = keep(x.id, toLngLat(f.bbox, to[0], to[1])); }
    return [laid];
  });
}
/** Lühike kokkuvõte: kui lai või pikk rivistus tuli ja kas maastik piiras. */
export function arrangedText(kind: Formation, a: Arranged): string {
  const m = (n: number) => String(Math.round(n / 10) * 10), level = t(`k_${a.level}`);
  if (kind === 'march') return t(a.rows > 1 ? 'grpMarched2' : 'grpMarched').replace('{k}', level).replace('{m}', m(a.depth)).replace('{n}', String(a.rows)).replace('{w}', m(a.width));
  return `${t('grpLined').replace('{k}', level).replace('{m}', m(a.width)).replace('{n}', String(a.rows))}${a.room + 25 < a.want ? ` ${t('grpTight').replace('{m}', m(a.want)).replace('{r}', m(a.room))}` : ''}`;
}

/** Kaitsesuund kaardil: kaar märgi ees, avatud üksuse poole. */
export function frontMark(pos: LngLat, mils: number, metresPerPx: number, color: string): Feature {
  const a = milsRad(mils), k = Math.cos((pos[1] * Math.PI) / 180), at = (d: number, px: number): LngLat => [pos[0] + (Math.sin(a + d) * px * metresPerPx) / (111320 * k), pos[1] + (Math.cos(a + d) * px * metresPerPx) / 110540];
  return { type: 'Feature', geometry: { type: 'LineString', coordinates: [at(-0.75, 24), ...[-0.6, -0.3, 0, 0.3, 0.6].map((d) => at(d, 32)), at(0.75, 24)] }, properties: { color, solid: 4 } };
}

// --- Mitme üksuse valik ja ühine sihtkoht ---

/** Rühm ja kompanii, millesse üksus kuulub, koos kõigi sama rühma või kompanii üksustega. Ainult need, kus on kaaslasi. */
export function matesOf(units: { id: string; org?: string }[], org: OrgNode[], id: string): { node: OrgNode; ids: string[] }[] {
  const up = chain(org, units.find((u) => u.id === id)?.org), out: { node: OrgNode; ids: string[] }[] = [];
  for (const kind of ['plt', 'coy'] as const) {
    const node = org.find((n) => n.kind === kind && up.includes(n.id));
    if (!node) continue;
    const ids = units.filter((u) => chain(org, u.org).includes(node.id)).map((u) => u.id);
    if (ids.length > 1) out.push({ node, ids });
  }
  return out;
}

/**
 * Liikumise sihtkoht igale üksusele: kogu grupp nihkub ühepalju ja hoiab paigutust, keskpunkt läheb klõpsatud kohta.
 * Mänguala servas peatub terve grupp koos, et äärmised üksused ei jääks teistele otsa.
 */
export function keepShape<T extends { x: number; y: number }>(list: T[], to: Pt, area?: { width: number; height: number; ring?: Pt[] }): [T, Pt][] {
  const mean = (v: number[]) => v.reduce((n, x) => n + x, 0) / v.length;
  const shift = (v: number[], goal: number, size?: number) => (size === undefined ? goal - mean(v) : Math.max(Math.min(0, -Math.min(...v)), Math.min(Math.max(0, size - Math.max(...v)), goal - mean(v))));
  const [dx, dy] = slide(area?.ring, list.map((u) => [u.x, u.y]), shift(list.map((u) => u.x), to[0], area?.width), shift(list.map((u) => u.y), to[1], area?.height));
  return list.map((u) => [u, [u.x + dx, u.y + dy]]);
}

// --- Nupud ---

/** Mänguala nupu olek valiku juures: kas maastikku loetakse, kas ala tohib määrata ja miks eelmine katse ebaõnnestus. */
export interface AreaState { busy: boolean; lock: boolean; note: string }
/** Pooled, mille struktuuriüksus on valitud, aga kaardile ei saa seda panna, sest mänguala puudub. */
export const waitsArea = (p: Plan, org: OrgNode[]): Side[] => (p.area ? [] : (['b', 'r'] as Side[]).filter((s) => !!p.structure?.[s] && !!structureShown(p, org, s)));
/** Püsiv selgitus ja mänguala nupp otse valiku all: teade ekraani servas kaob enne, kui seda lugeda jõuab. */
export const areaWaitHtml = (a: AreaState, esc: Esc) => `<div class="areawait" role="status"><p>${esc(t('strWait'))}</p>${a.note ? `<p><b>${esc(a.note)}</b></p>` : ''}${a.lock ? '' : `<button data-strarea class="on wide" ${a.busy ? 'disabled' : ''}>${esc(t(a.busy ? 'scanning' : 'setArea'))}</button><button data-strarea2 class="wide" ${a.busy ? 'disabled' : ''}>${esc(t('setArea2'))}</button>`}</div>`;

/** Sinised ja punased mängijate valikus: struktuuriüksus ja nupp, mis teeb kogu poole aktiivseks. */
export function structureHtml(p: Plan, org: OrgNode[], o: { sides: Side[]; can: boolean; active: Record<Side, [on: number, all: number]>; area: AreaState }, esc: Esc): string {
  const waits = waitsArea(p, org).filter((s) => o.sides.includes(s)).at(-1);
  return `<div class="strs">${o.sides.map((s) => {
    const now = structureShown(p, org, s), [on, all] = o.active[s];
    return `<div class="str t-${s}"><label for="str-${s}"><b>${esc(t(s === 'b' ? 'strBlue' : 'strRed'))}</b></label><select id="str-${s}" data-str="${s}" ${o.can ? '' : 'disabled'}><option value="">${esc(t('strPick'))}</option>${structureOptions(org, s).map(({ node, depth }) =>
      `<option value="${esc(node.id)}" ${node.id === now ? 'selected' : ''}>${'\u00a0\u00a0'.repeat(depth)}${esc(node.name)}</option>`).join('')}</select>${s === waits ? areaWaitHtml(o.area, esc) : ''}
      <div class="row"><button data-stredge="${s}" ${o.can && now ? '' : 'disabled'}>${esc(t(s === 'b' ? 'strLeft' : 'strRight'))}</button><button data-stract="${s}" class="${all && on === all ? 'on' : ''}" ${all ? '' : 'disabled'}>${esc(t('strActive'))} ${on}/${all}</button></div></div>`;
  }).join('')}<p class="small">${esc(t('strHelp'))}</p></div>`;
}

import { info } from './help';
import {
  FORCES, SCHEMES, Terrain, applyScheme, layColumn, schemeOf, UNITS, bboxSize, canEnter, forceOf, forcePack, terrainAt, toLngLat, toLocal,
  type EnemySheet, type SheetKey, type ForceKey, type ForceSize, type Pt, type SchemeKey, type SchemeResult, type Side, type Tactic, type TerrainGrid, type UnitType,
} from '@tkm/engine';
import { t } from './i18n';
import { nearestCell } from './tom';
import { GAME_KEY } from './session';
import { entry, nameOf, type RoleKey } from './symbols';
import { planTerrain, uid, type GraphicFeature, type GraphicType, type LngLat, type Plan, type SymbolFeature } from './plan';

// --- Tüüpüksused: valik parempoolses menüüs "Struktuur" ---

export interface ForcePick { key: ForceKey; side: Side; size: ForceSize; coy: number; /** Vastase leht, mille järgi komplekt tehakse; puudumisel vaikeväärtused. */ sheet?: EnemySheet; /** Tüüpskeem (schemes.ts); tühi = lihtne rivi. */ scheme?: SchemeKey | '' }
export const forcePick: ForcePick = { key: 'motor', side: 'r', size: 'coy', coy: 1 };
export interface SavedTemplate { id: number; name: string; units: number; updated: number; shared: boolean; mine: boolean; /** Looja nimi; vanadel mallidel puudub. */ by: string | null; /** Liik, mille juurde malli taktika kuulub; puudub vanadel ja mängija enda mallidel. */ base?: SheetKey | null }

const opt = (v: string | number, label: string, on: boolean) => `<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;

/** `sides` on pooled, mida kasutaja tohib paigutada; `placing` tähendab, et järgmine klõps kaardil paneb üksused maha. */
export function forcesHtml(esc: (s: string) => string, o: { sides: Side[]; plan: boolean; placing: boolean; admin: boolean; /** Mitu kompaniid valitud tüübil on. */ coys: number; saved: SavedTemplate[] | null }): string {
  if (!o.sides.includes(forcePick.side)) forcePick.side = o.sides[0];
  const f = forceOf(forcePick.key)!, dis = o.plan ? '' : 'disabled';
  const sideName = (s: Side) => esc(t(s === 'b' ? 'sideB' : 'sideR'));
  return `<h4>${esc(t('forces'))}${info('forces')}</h4>
    <label>${esc(t('forceKind'))}</label><select id="fcKey" ${dis}>${FORCES.map((x) => opt(x.key, esc(nameOf(x)), x.key === f.key)).join('')}</select>
    <p class="small">${esc(nameOf({ et: f.aboutEt, en: f.aboutEn }))}</p>
    <div class="row"><div><label>${esc(t('mySideShort'))}</label><select id="fcSide" ${dis}>${o.sides.map((s) => opt(s, sideName(s), s === forcePick.side)).join('')}</select></div>
    <div><label>${esc(t('forceSize'))}</label><select id="fcSize" ${dis}>${(['plt', 'coy'] as const).map((s) => opt(s, esc(t(s === 'coy' && forcePick.side === 'r' ? 'force_coy_r' : `force_${s}`)), s === forcePick.size)).join('')}</select></div></div>
    <label>${esc(t(forcePick.side === 'r' ? 'forceCoy_r' : 'forceCoy'))}</label><select id="fcCoy" ${dis}>${Array.from({ length: o.coys }, (_, i) => i + 1).map((n) => opt(n, `${n}.${f.key === 'own' ? ` (${['CV90', 'Pasi', 'Sisu'][n - 1]})` : ''}`, n === forcePick.coy)).join('')}</select>
    <label>${esc(t('scheme'))}</label><select id="fcScheme" ${dis}>${opt('', esc(t('schemeNone')), !forcePick.scheme)}${(['tactical', 'admin'] as const).map((k) => `<optgroup label="${esc(t(`scheme_${k}`))}">${SCHEMES.filter((x) => x.kind === k).map((x) => opt(x.key, esc(nameOf(x)), x.key === forcePick.scheme)).join('')}</optgroup>`).join('')}</select>
    ${forcePick.scheme ? `<p class="small">${esc((({ aboutEt: et, aboutEn: en }) => nameOf({ et, en }))(schemeOf(forcePick.scheme)!))}</p>` : ''}
    <button id="fcPlace" class="${o.placing ? 'on' : ''}" ${dis} style="width:100%;margin-top:6px">${esc(t(o.placing ? 'forceClick' : 'forcePlace'))}</button>
    <p class="small">${esc(t('forceHelp'))}</p>
    ${o.admin ? `<button id="fcTplEdit" style="width:100%">${esc(t('tplEditBuiltin'))}</button><button id="fcOrg" ${dis} style="width:100%">${esc(t('forceOrg').replace('{s}', t(forcePick.side === 'b' ? 'sideB' : 'sideR')))}</button>
      <p class="small">${esc(t('forceOrgHelp'))}</p>
      <h4>${esc(t('myTemplates'))}${info('tpl')}</h4>
      ${(o.saved ?? []).filter((x) => x.mine).map((x) => `<div class="item tpl"><span style="flex:1">${esc(x.name)} <small>(${x.units})</small></span><button data-tpledit="${x.id}" data-name="${esc(x.name)}">${esc(t('tplEdit'))}</button><button data-tpl="${x.id}" ${dis}>${esc(t('useBtn'))}</button><button data-tpldel="${x.id}" ${dis} aria-label="${esc(t('del'))}">✕</button></div>`).join('') || `<p class="small">${esc(t('noTemplates'))}</p>`}
      <div class="row"><input id="fcName" maxlength="60" placeholder="${esc(t('label'))}" ${dis}><button id="fcSave" ${dis} style="flex:none">${esc(t('saveTemplate'))}</button></div>` : ''}`;
}

// --- Paigutamine kaardile ---

/** Koht, kuhu üksus päriselt pääseb: masin teele või lagedale, jalavägi kuivale maale. */
function fit(g: TerrainGrid | null, type: UnitType, p: Pt): Pt {
  if (!g) return p;
  const ok = [Terrain.open, Terrain.road, Terrain.smallRoad, Terrain.gravel, Terrain.track, Terrain.town, Terrain.forest].filter((c) => canEnter(type, c, g));
  return ok.includes(terrainAt(g, p[0], p[1]) as (typeof ok)[number]) ? p : nearestCell(g, p, ok, 400);
}

/** Eesmärkide keskpunktid mänguala meetrites, lähim punktile `o` ees. */
function goalPoints(plan: Plan, bbox: [number, number, number, number], o: Pt): Pt[] {
  return plan.features.flatMap((x): Pt[] => {
    if (x.kind !== 'graphic' || x.gtype !== 'objective' || !x.coords.length) return [];
    const n = x.coords.length;
    return [toLocal(bbox, x.coords.reduce((s, c) => s + c[0], 0) / n, x.coords.reduce((s, c) => s + c[1], 0) / n)];
  }).sort((a, b) => Math.hypot(a[0] - o[0], a[1] - o[1]) - Math.hypot(b[0] - o[0], b[1] - o[1]));
}

/**
 * Teeb valitud komplekti tingmärgid ümber klõpsatud punkti. Rivi vaatab lähima eesmärgi poole, eesmärgita mänguala keskele.
 * Toetus, mis ei mahuks mängualale, tuuakse selle serva.
 */
export function forceFeatures(plan: Plan, pick: ForcePick, at: LngLat, layer: string): Plan['features'] {
  const f = forceOf(pick.key)!, area = plan.area;
  const bbox = area?.bbox ?? [at[0] - 0.1, at[1] - 0.05, at[0] + 0.1, at[1] + 0.05] as [number, number, number, number];
  const { width, height } = bboxSize(bbox), g = planTerrain(plan), o = toLocal(bbox, at[0], at[1]);
  const goals = goalPoints(plan, bbox, o);
  // kaitses ja puhkusel vaadatakse vastase üksuste poole, kui neid kaardil on
  const scheme = schemeOf(pick.scheme), foes = plan.features.filter((x): x is SymbolFeature => x.kind === 'symbol' && x.aff === (pick.side === 'b' ? 'H' : 'F')).map((x) => toLocal(bbox, x.pos[0], x.pos[1]));
  const foe: Pt | null = scheme?.face === 'foe' && foes.length ? [foes.reduce((s, p) => s + p[0], 0) / foes.length, foes.reduce((s, p) => s + p[1], 0) / foes.length] : null;
  const to = foe ?? goals[0] ?? [width / 2, height / 2], d = Math.hypot(to[0] - o[0], to[1] - o[1]);
  const [ux, uy] = d < 1 ? [0, -1] : [(to[0] - o[0]) / d, (to[1] - o[1]) / d];
  const clamp = (v: number, max: number) => Math.max(60, Math.min(max - 60, v));
  const pack = forcePack(f, pick.side, pick.size, pick.coy, pick.sheet), plan2: SchemeResult = scheme ? applyScheme(scheme, pack, d) : { units: pack, graphics: [] };
  const point = (fwd: number, lat: number): Pt => [clamp(o[0] + ux * fwd - uy * lat, width), clamp(o[1] + uy * fwd + ux * lat, height)];
  const geo = ([fwd, lat]: [number, number]) => { const p = point(fwd, lat); return toLngLat(bbox, p[0], p[1]); };
  const drawn = plan2.graphics.map((x): GraphicFeature => ({ id: uid(), kind: 'graphic', layer, gtype: x.gtype as GraphicType, color: pick.side, label: x.named ? nameOf(scheme!) : '', coords: x.pts.map(geo) }));
  return [...drawn, ...plan2.units.map((p): SymbolFeature => {
    const raw = point(p.fwd, p.lat);
    const [x, y] = area ? fit(g, p.type, raw) : raw, key = GAME_KEY[p.type], e = entry(key);
    const roster = [...(e.roster ?? [])] as RoleKey[];
    return {
      id: uid(), kind: 'symbol', layer, key, aff: pick.side === 'b' ? 'F' : 'H', echelon: e.echelon ?? 'B', hq: false, pos: toLngLat(bbox, x, y),
      designation: p.des, higher: '', info: '', roster: p.men ? roster.slice(0, p.men) : roster, route: (p.route ?? []).map(geo), roe: p.roe ?? 'free', org: p.org,
      ...(p.dig ? { dig: p.dig } : {}),
    };
  })];
}

/**
 * Taktikalehe kolonn: pea klõpsatud kohas, ülejäänud mööda teed selle taga, eesmärgist eemale. `fit` < 1 tähendab, et mänguala on
 * lühike ja vahed on alguses kokku surutud.
 */
export function columnFeatures(plan: Plan, tactic: Tactic, side: Side, at: LngLat, layer: string): { features: SymbolFeature[]; fit: number } {
  const { bbox } = plan.area!, { width, height } = bboxSize(bbox), g = planTerrain(plan)!, o = toLocal(bbox, at[0], at[1]);
  const goal = goalPoints(plan, bbox, o)[0] ?? [width / 2, height / 2], r = layColumn({ width, height, terrain: g }, tactic, o, goal);
  return { fit: r.fit, features: r.units.map((u): SymbolFeature => {
    const key = GAME_KEY[u.type], e = entry(key), roster = [...(e.roster ?? [])] as RoleKey[], [x, y] = fit(g, u.type, [u.x, u.y]);
    while (u.men && roster.length < u.men) roster.push('rifle');
    return {
      id: uid(), kind: 'symbol', layer, key, aff: side === 'b' ? 'F' : 'H', echelon: e.echelon ?? 'B', hq: false, pos: toLngLat(bbox, x, y), designation: u.des, higher: '',
      info: tactic.march.find((m) => m.id === u.el)?.name ?? '', roster: u.men ? roster.slice(0, u.men) : roster, route: [], roe: 'free', el: u.el, ...(u.org ? { org: u.org } : {}),
    };
  }) };
}

/** Masina peal ja kõrval: lühike rida üksuse andmetes. */
export const seatsText = (u: { type: UnitType; cargo?: { name: string; men: number }[] }) => {
  const used = (u.cargo ?? []).reduce((n, c) => n + c.men, 0);
  return `${t('onBoard')}: ${u.cargo?.length ? `${u.cargo.map((c) => c.name).join(', ')} ` : ''}(${used}/${UNITS[u.type].seats})`;
};

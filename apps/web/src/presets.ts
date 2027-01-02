/**
 * KIHT: FRONTEND. Vaikimisi mängud: kaitse, rünnak, paiknemine, rännak ja viivitus. Iga mäng on rühm rühma vastu ja pannakse kokku
 * tüüpüksustest ja tüüpskeemidest (mängumootori forces.ts, schemes.ts) antud mänguala maastikule. Tulemus on tavaline plaan, mille saab
 * avada, muuta või admin lisada valmis mänguks (andmebaasi tabel ops).
 */
import { applyEnemy, bboxSize, defaultEnemy, emptyBrief, isEnemyKey, within, type SheetKey, type EnemySheet, toLngLat, type ForceKey, type Pt, type SchemeKey, type Side } from '@tkm/engine';
import { forceFeatures } from './forces';
import { t, type Key } from './i18n';
import { areaTerrain, emptyPlan, uid, type GameArea, type GraphicFeature, type Plan } from './plan';

type Esc = (s: unknown) => string;
interface Unit { side: Side; key: ForceKey; scheme: SchemeKey; /** Koht mänguala osana (0–1). */ at: Pt; coy: number; /** Terve kompanii (muidu rühm): ründaja, kes peab kaitsjast 3 korda tugevam olema. */ big?: boolean; /** Positsioonid on alguseks valmis kaevatud. */ dug?: boolean }
interface Preset { key: string; /** Eesmärgi koht mänguala osana ja nimi. */ goal: Pt; min: number; units: Unit[] }

// Järjekord on oluline: kes liigub, vaatab eesmärgi poole ja pannakse enne; kaitsja vaatab juba kaardil oleva vastase poole.
export const PRESETS: Preset[] = [
  { key: 'defend', goal: [0.32, 0.5], min: 60, units: [{ side: 'r', key: 'motor', scheme: 'attack', at: [0.86, 0.45], coy: 1, big: true }, { side: 'b', key: 'own', scheme: 'defend', at: [0.34, 0.5], coy: 2, dug: true }] },
  { key: 'attack', goal: [0.68, 0.45], min: 60, units: [{ side: 'b', key: 'own', scheme: 'attack', at: [0.16, 0.55], coy: 1, big: true }, { side: 'r', key: 'motor', scheme: 'defend', at: [0.68, 0.45], coy: 1, dug: true }] },
  { key: 'assembly', goal: [0.3, 0.5], min: 90, units: [{ side: 'r', key: 'airborne', scheme: 'screen', at: [0.82, 0.4], coy: 1 }, { side: 'b', key: 'own', scheme: 'assembly', at: [0.3, 0.5], coy: 3 }] },
  { key: 'march', goal: [0.85, 0.5], min: 90, units: [{ side: 'b', key: 'own', scheme: 'march', at: [0.2, 0.5], coy: 2 }, { side: 'r', key: 'airborne', scheme: 'ambush', at: [0.62, 0.35], coy: 1 }] },
  { key: 'delay', goal: [0.2, 0.5], min: 60, units: [{ side: 'r', key: 'motor', scheme: 'attack', at: [0.88, 0.5], coy: 1, big: true }, { side: 'b', key: 'own', scheme: 'delay', at: [0.55, 0.5], coy: 1 }] },
];

export function presetPlan(key: string, area: GameArea, sheets: (k: SheetKey) => EnemySheet = defaultEnemy, /** Omade salvestatud taktika (haldusleht); puudub, kui admin seda teinud ei ole. */ own?: EnemySheet): Plan {
  const x = PRESETS.find((p) => p.key === key)!, { bbox } = area, { width, height } = bboxSize(bbox), tr = (k: string) => t(`pr_${key}_${k}` as Key);
  const f = { width, height, terrain: areaTerrain(area) };
  // ala võib olla muudetud kujuga: koht tuuakse siis ala sisse
  const ll = ([a, b]: Pt, dx = 0, dy = 0) => { const p = within(f, [a * width, b * height]); return toLngLat(bbox, p[0] + dx, p[1] + dy); };
  const layers = (['b', 'r'] as Side[]).map((s) => ({ id: uid(), name: t(s === 'b' ? 'tomLayBlue' : 'tomLayRed'), visible: true })), layer = (s: Side) => layers[s === 'b' ? 0 : 1].id;
  const goal: GraphicFeature = { id: uid(), kind: 'graphic', layer: layers[0].id, gtype: 'objective', color: 'k', label: t('prGoal'), coords: [[-140, -110], [140, -110], [140, 110], [-140, 110]].map(([dx, dy]) => ll(x.goal, dx, dy)) };
  let plan: Plan = { ...emptyPlan(), name: `${t(`pr_${key}` as Key)}`, layers, activeLayer: layers[0].id, area, durationMin: x.min, friendlyAi: true, features: [goal],
    briefs: {
      ab: { ...emptyBrief(), text: { mission: tr('b'), enemy: tr('be') } },
      ar: { ...emptyBrief(), text: { mission: tr('r') } },
    } };
  for (const u of x.units) {
    // vastase struktuur, relvastus ja taktika tulevad admini lehelt (enemyedit.ts)
    const sheet = isEnemyKey(u.key) ? sheets(u.key) : undefined;
    if (isEnemyKey(u.key)) plan = applyEnemy(plan, u.side, u.key, sheet!);
    else if (own && u.key === 'own') plan = applyEnemy(plan, u.side, 'own', own);
    const add = forceFeatures(plan, { key: u.key, side: u.side, size: u.big ? 'coy' : 'plt', coy: u.coy, scheme: u.scheme, sheet }, ll(u.at), layer(u.side));
    // sõiduk tuleb kompanii järgi, aga alluvus on alati 1. kompanii all: rühma toetus 1. rühmal, kompanii 3. rühm ja toetus kompaniiülemal
    for (const f of add) if (f.kind === 'symbol' && f.org) {
      const [, side, coy, rest] = f.org.match(/^([br])\.(\d+)(.*)$/)!, line = +coy === u.coy && /^\.[12]\./.test(rest);
      f.org = line ? `${side}.1${rest}` : u.big ? `${side}.1` : `${side}.1.1`;
    }
    if (u.dug) for (const f of add) if (f.kind === 'symbol' && f.dig) f.dugIn = true;
    plan.features.push(...add);
  }
  return plan;
}

/** Loend mängude aknas: igaüks saab avada, admin ka lisada valmis mängude hulka. */
export const presetsHtml = (admin: boolean, busy: boolean, esc: Esc) => `<h3>${esc(t('presets'))}</h3><p class="small">${esc(t(admin ? 'prHelpAdmin' : 'prHelp'))}</p>
  ${PRESETS.map((x) => `<div class="card game"><b>${esc(t(`pr_${x.key}` as Key))}</b><p class="about">${esc(t(`pr_${x.key}_b` as Key))}</p><div class="acts"><button data-pr="${x.key}" ${busy ? 'disabled' : ''}>${esc(t('prOpen'))}</button>${admin ? `<button data-pradd="${x.key}" class="on" ${busy ? 'disabled' : ''}>${esc(t('prAdd'))}</button>` : ''}</div></div>`).join('')}`;

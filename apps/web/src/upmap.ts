/**
 * KIHT: FRONTEND. Kaardikihid käsu ridade tööriistade juures: D2.6 kõrgema ülema käsuga määratud vastutusalad, objektid ja jooned (joonised tunnusega `up`)
 * ning D1.1b ja D1.1c poole oma vastase analüüs (`est`, heledas värvis). Teisele poolele neid ei saadeta. Siin on menüü sisu, klõpsud ühendab main.ts.
 */
import type { Side } from '@tkm/engine';
import { t, type Key } from './i18n';
import { info } from './help';
import { codeHtml, sectionCode } from './labels';
import { ENEMY_ARROWS, OWN_ARROWS, arrowIcon, strikeName } from './quickbar';
import { isArrow, isFlat } from './geometry';
import { phaseName } from './sched';
import { CTRL_AREAS, CTRL_SHORT, OB_AREAS, isCtrl, isObstacle } from './plan';
import { isTask } from './tasks';
import { OB_SHORT } from './hardground';
import type { GraphicFeature, GraphicType, LngLat, Plan, SymbolFeature } from './plan';

/** Ajajoone väli ja nupp: sisestatud aeg läheb joonega kaasa Timeline’i. */
export const timeField = (esc: (s: unknown) => string, on: boolean) =>
  `<div class="whenbox"><label class="f">${esc(t('upWhen'))}<input data-whenin maxlength="30" placeholder="D+3"></label><button data-whendraw class="${on ? 'on' : ''}"><span>${esc(t('upWhenDraw'))}</span></button></div>`;
/** Joonistatud ajajoone aeg muutmiseks. */
export const whenInput = (esc: (s: unknown) => string, f: GraphicFeature) =>
  `<label class="f">${esc(t('upWhen'))}<input data-gwhen="${esc(f.id)}" maxlength="30" value="${esc(f.when ?? '')}" placeholder="D+3"></label>`;
/** Selle poole käsu juurde ülevalt määratud märgid. */
export const upMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && !!f.up && !f.est && f.color === side);
/** Poole oma vastase analüüs: kõik tema hinnangud, ka need, mis on joonistatud D1.2 ja D1.3 all. */
export const estMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.est === side && !f.up);
/** Sama ülema käsu juures (menüü B1.3). */
export const upEstimate = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.est === side && !!f.up);

/** Poole oletatavad vastase üksused. */
export const estUnits = (p: Plan, side: Side): SymbolFeature[] => p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && f.est === side && !f.up);
/** Ülema käsu juurde pandud üksused (menüü B1): omad ja oletatav vastane. */
export const upUnits = (p: Plan, side: Side, foe: boolean): SymbolFeature[] => p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && !!f.up && (foe ? f.est === side : !f.est && f.aff === (side === 'b' ? 'F' : 'H')));

export const middle = (c: LngLat[]): LngLat => c.reduce<LngLat>((a, p) => [a[0] + p[0] / c.length, a[1] + p[1] / c.length], [0, 0]);

interface UnitRow { id: string; name: string }
export interface UpMenu {
  foeUnits: UnitRow[]; placingUnit: boolean;
  /** Menüü B1: ülema käsu juurde pandud üksused ja vastase analüüs, struktuurist valitavad üksused ning see, mida praegu pannakse. */
  higher: { own: UnitRow[]; foe: UnitRow[]; estimate: GraphicFeature[]; pickOwn: UnitRow[]; pickFoe: UnitRow[]; placing: 'own' | 'foe' | null; node: string };
  /** Kas seda märki tohib muuta: mängu juhi antud märke mängija ei muuda. */
  can: (id: string) => boolean;
  side: Side; marks: GraphicFeature[]; estimate: GraphicFeature[];
  /** Kas see kasutaja tohib muuta kõrgema ülema käsku ja oma poole analüüsi. */
  edit: boolean; canEstimate: boolean;
  estShown: boolean;
  /** Raskesti läbitava maastiku kiht on näha; `hasTerrain` = mänguala maastik on loetud. */
  hardShown: boolean; hasTerrain: boolean;
  /** Käimasolev joonistamine selles menüüs. */
  active: { g: string; foe: boolean; up: boolean; lab: string } | null;
  /** Tegevuste valik on lahti ülema käsu jaoks. */
  tasksOpen: boolean;
  /** Oma poole struktuuri üksused, mida saab vastutajaks valida; kirjutada võib ka muu nime (näiteks naaber). */
  units: string[];
  name: (g: GraphicType) => string;
  esc: (s: unknown) => string;
}

/** Kihid eraldi: raskesti läbitav maastik (D0), vastane (D1.1), ülevalt määratud (D2) kontrollalad (D3.2) ja koordineerimisalad (D6). */
export function upMenuParts(m: UpMenu): Record<'hard' | 'foe' | 'above' | 'areas' | 'coord' | 'b1' | 'b3', string> {
  const { esc } = m;
  const head = (id: string, title: Key) => `<h4>${codeHtml(sectionCode(id))}${esc(t(title))}${info(`sec.${id}`, t(title))}</h4>`;
  const tool = (g: GraphicType, label: string, foe: boolean, lab = '', up = !foe) =>
    `<button data-upg="${g}" data-upf="${foe ? 1 : 0}" data-upb="${up ? 1 : 0}" data-lab="${esc(lab)}" class="${m.active?.g === g && m.active.foe === foe && m.active.up === up && m.active.lab === lab ? 'on' : ''}">${isArrow(g) ? arrowIcon(g, m.side, foe) : ''}<span>${esc(label)}</span></button>`;
  const list = (marks: GraphicFeature[], foe: boolean, all: boolean) => marks.map((f) => {
    const can = all && m.can(f.id);
    const kind = f.gtype === 'objective' ? t('upObj') : f.gtype === 'area' ? t(foe ? 'upFoeArea' : 'upArea') : (foe && strikeName(f.gtype, 'foe')) || m.name(f.gtype);
    const name = !f.label ? kind : f.label.startsWith(kind) ? f.label : `${kind}: ${f.label}`;
    const row = `<div class="srow"><button data-upgo="${esc(f.id)}"><span class="u"><b>${esc(name)}</b>${!can && (f.resp || f.outer) ? `<small>${esc([f.resp, f.outer].filter(Boolean).join(' / '))}</small>` : ''}</span></button>${can ? `<button data-updel="${esc(f.id)}" class="act" aria-label="${esc(t('del'))}">✕</button>` : ''}</div>`;
    // vastutusala ja piirjoone juures kohe, kes kummalgi pool vastutab
    const who = (key: 'resp' | 'outer', label: Key) => `<label class="f">${esc(t(label))}<input data-upwho="${key}" data-id="${esc(f.id)}" list="upUnits-${m.side}" maxlength="60" value="${esc(f[key] ?? '')}" placeholder="${esc(t('upRespPh'))}"></label>`;
    const flat = f.gtype === 'boundary' && isFlat(f.coords);
    const fields = f.gtype === 'area' ? who('resp', 'upResp') + who('outer', 'upOuter') : f.gtype === 'boundary' ? who('resp', flat ? 'upNorth' : 'upWest') + who('outer', flat ? 'upSouth' : 'upEast') : '';
    const sched = (key: 'stage' | 'from' | 'until' | 'next', label: Key, ph: string) => `<label class="f">${esc(t(label))}<input data-sched="${key}" data-id="${esc(f.id)}" maxlength="${key === 'from' || key === 'until' ? 30 : 60}"${key === 'next' ? ` list="upUnits-${m.side}"` : ''} value="${esc(f.sched?.[key] ?? '')}" placeholder="${esc(ph)}"></label>`;
    // vastutusala etapp ja ajad; üleandmise saab siduda ülevalt antud etapijoonega
    const lines = m.marks.filter((x) => x.gtype === 'phase');
    const times = f.gtype === 'area' ? sched('stage', 'upStage', t('upStagePh')) + sched('from', 'upFrom', 'D+1') + sched('until', 'upUntil', '271500DET26')
      + `<label class="f">${esc(t('upHandLine'))}<select data-sched="line" data-id="${esc(f.id)}"><option value="">–</option>${lines.map((x) => `<option value="${esc(x.id)}"${f.sched?.line === x.id ? ' selected' : ''}>${esc([phaseName(x.label) || 'PL', x.when].filter(Boolean).join(' '))}</option>`).join('')}</select></label>`
      + sched('next', 'upNext', t('upRespPh')) : '';
    const phase = f.gtype === 'phase' ? `<label class="f">${esc(t('upLineName'))}<input data-gname="${esc(f.id)}" maxlength="40" value="${esc(f.label)}" placeholder="JACK"></label>${whenInput(esc, f)}` : '';
    return row + (can && !foe ? phase + fields + times : '');
  }).join('');
  const own = m.edit ? `<div class="tools">${tool('area', t('upArea'), false, t('upArea'))}${tool('objective', t('upObj'), false)}${tool('boundary', t('g_boundary'), false)}${tool('text', t('g_text'), false)}</div>${timeField(esc, m.active?.g === 'phase' && !m.active.foe)}` : '';
  // D1.1b: vastase üksused ja nende manöövrid; D1.1c: muu analüüs (alad ja märkused). Mõlemad on oma poole oletus
  const foeMoves = m.canEstimate ? `<div class="tools"><button data-estsym class="${m.placingUnit ? 'on' : ''}"><span>${esc(t('upFoeUnit'))}</span></button>${ENEMY_ARROWS.map(([g, k]) => tool(g, t(k), true)).join('')}${tool('text', t('g_text'), true)}</div>` : '';
  const foe = m.canEstimate ? `<div class="tools">${tool('area', t('upFoeArea'), true)}</div>` : '';
  const rows = (l: UnitRow[], can: boolean) => l.map((x) => `<div class="srow"><button data-upgo="${esc(x.id)}"><span class="u"><b>${esc(x.name)}</b></span></button>${can && m.can(x.id) ? `<button data-updel="${esc(x.id)}" class="act" aria-label="${esc(t('del'))}">✕</button>` : ''}</div>`).join('');
  const names = `<datalist id="upUnits-${m.side}">${m.units.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;
  // D3.2b ja D6.2: kontrollalad, mille annab kõrgem ülem
  const ctrl = (kinds: readonly GraphicType[]) => (m.edit ? `<div class="tools">${CTRL_AREAS.filter((g) => kinds.includes(g)).map((g) => tool(g, m.name(g), false, CTRL_SHORT[g])).join('')}</div>` : '')
    + (list(m.marks.filter((f) => kinds.includes(f.gtype)), false, m.edit) || (m.edit ? '' : `<p class="small">${esc(t('upNone'))}</p>`));
  const marks = m.marks.filter((f) => !isCtrl(f.gtype) && !isObstacle(f.gtype));
  // D0.6: andmetest loetud veetõkked ja soo ning käsitsi lisatud alad
  const hardTools = m.edit ? `<div class="tools">${OB_AREAS.map((g) => tool(g, m.name(g), false, OB_SHORT[g])).join('')}</div>` : '';
  const hard = `<label class="chk"><input type="checkbox" data-hard ${m.hardShown ? 'checked' : ''}> ${esc(t('upHardShow'))}</label><p class="small">${esc(t(m.hasTerrain ? 'upHardData' : 'upHardNone'))}</p>${hardTools}${list(m.marks.filter((f) => isObstacle(f.gtype)), false, m.edit)}`;
  // B1: ülema käsu vastutusala, omade ja vastase paiknemine; kõik, mis siin tehakse, saab ülema märke
  const h = m.higher, none = `<p class="small">${esc(t('upNone'))}</p>`;
  const put = (who: 'own' | 'foe', pick: UnitRow[]) => `<button data-upsym="${who}" class="${h.placing === who && !h.node ? 'on' : ''}"><span>${esc(t('upUnit'))}</span></button>`
    + `<label class="f">${esc(t('upStruct'))}<select data-upunit="${who}"><option value="">${esc(t('upStructPick'))}</option>${pick.map((x) => `<option value="${esc(x.id)}"${h.placing === who && h.node === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
  const b1 = `${head('b1Area', 'sec_b1Area')}${names}${m.edit ? `<div class="tools">${tool('area', t('upArea'), false, t('upArea'))}${tool('boundary', t('g_boundary'), false)}</div>` : ''}${list(m.marks.filter((f) => f.gtype === 'area' || f.gtype === 'boundary'), false, m.edit) || (m.edit ? '' : none)}
    ${head('b1Own', 'sec_b1Own')}${m.edit ? `<div class="tools">${put('own', h.pickOwn)}</div>` : ''}${rows(h.own, m.edit) || (m.edit ? '' : none)}
    ${head('b1Foe', 'sec_b1Foe')}<label class="chk"><input type="checkbox" data-upfoe ${m.estShown ? 'checked' : ''}> ${esc(t('upFoeShow'))}</label>${m.edit ? `<div class="tools">${put('foe', h.pickFoe)}${tool('area', t('upFoeArea'), true, '', true)}</div>` : ''}${rows(h.foe, m.edit)}${list(h.estimate.filter((f) => !isArrow(f.gtype)), true, m.edit) || (m.edit || h.foe.length ? '' : none)}`;
  // B3: manöövriskeem; vastase nooled on samad mis D1.2 ja D1.3, omad samad mis D3.3 ja D3.4
  const foeWay = (lab: Key) => `<p class="small">${esc(t(lab))}</p><div class="tools">${ENEMY_ARROWS.map(([g, k]) => tool(g, t(k), true, t(lab), true)).join('')}</div>`;
  const b3 = `${head('b3Foe', 'sec_b3Foe')}<label class="chk"><input type="checkbox" data-upfoe ${m.estShown ? 'checked' : ''}> ${esc(t('upFoeShow'))}</label>${m.edit ? foeWay('labCoa') + foeWay('labDng') : ''}${list(h.estimate.filter((f) => isArrow(f.gtype)), true, m.edit) || (m.edit ? '' : none)}
    ${head('b3Own', 'sec_b3Own')}${m.edit ? `<div class="tools">${OWN_ARROWS.map((g) => tool(g, m.name(g), false)).join('')}<button data-uptasks class="${m.tasksOpen ? 'on' : ''}"><span>${esc(t('tasksGroup'))} ▸</span></button></div>${timeField(esc, m.active?.g === 'phase' && !m.active.foe)}` : ''}${list(m.marks.filter((f) => isArrow(f.gtype) || f.gtype === 'phase' || isTask(f.gtype)), false, m.edit) || (m.edit ? '' : none)}`;
  return {
    b1, b3,
    above: `${head('ordMap', 'sec_ordMap')}${names}${own}${list(marks, false, m.edit) || (m.edit ? '' : `<p class="small">${esc(t('upNone'))}</p>`)}`,
    foe: `${head('ordFoeU', 'sec_ordFoeU')}<label class="chk"><input type="checkbox" data-upfoe ${m.estShown ? 'checked' : ''}> ${esc(t('upFoeShow'))}</label>${foeMoves}${rows(m.foeUnits, m.canEstimate)}${list(m.estimate.filter((f) => isArrow(f.gtype)), true, m.canEstimate)}
    ${head('ordFoe', 'sec_ordFoe')}${foe}${list(m.estimate.filter((f) => !isArrow(f.gtype)), true, m.canEstimate)}`,
    areas: `${head('ordAreas', 'sec_ordAreas')}${ctrl(['tai', 'nai', 'killzone'])}`,
    coord: `${head('ordCoord', 'sec_ordCoord')}${ctrl(['coord'])}`,
    hard: `${head('ordHard', 'sec_ordHard')}${hard}`,
  };
}

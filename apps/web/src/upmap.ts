/**
 * KIHT: FRONTEND. Kaks kilet B all: B1 kõrgema ülema käsuga määratud vastutusalad, objektid ja jooned (joonised tunnusega `up`)
 * ning B2 poole oma vastase analüüs (`est`, heledas värvis). Teisele poolele neid ei saadeta. Siin on menüü sisu, klõpsud ühendab main.ts.
 */
import type { Side } from '@tkm/engine';
import { t, type Key } from './i18n';
import { info } from './help';
import { codeHtml, sectionCode } from './labels';
import { ENEMY_ARROWS } from './quickbar';
import type { GraphicFeature, GraphicType, LngLat, Plan } from './plan';

/** Ajajoone väli ja nupp: sisestatud aeg läheb joonega kaasa ajagraafikusse. */
export const timeField = (esc: (s: unknown) => string, on: boolean) =>
  `<div class="whenbox"><label class="f">${esc(t('upWhen'))}<input data-whenin maxlength="20" placeholder="D+3"></label><button data-whendraw class="${on ? 'on' : ''}"><span>${esc(t('upWhenDraw'))}</span></button></div>`;
/** Joonistatud ajajoone aeg muutmiseks. */
export const whenInput = (esc: (s: unknown) => string, f: GraphicFeature) =>
  `<label class="f">${esc(t('upWhen'))}<input data-gwhen="${esc(f.id)}" maxlength="20" value="${esc(f.when ?? '')}" placeholder="D+3"></label>`;
/** Selle poole käsu juurde ülevalt määratud märgid. */
export const upMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && !!f.up && !f.est && f.color === side);
/** Poole oma vastase analüüs: kõik tema hinnangud, ka need, mis on joonistatud D1.2 ja D1.3 all. */
export const estMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.est === side);

export const middle = (c: LngLat[]): LngLat => c.reduce<LngLat>((a, p) => [a[0] + p[0] / c.length, a[1] + p[1] / c.length], [0, 0]);

export interface UpMenu {
  side: Side; marks: GraphicFeature[]; estimate: GraphicFeature[];
  /** Kas see kasutaja tohib muuta kõrgema ülema käsku ja oma poole analüüsi. */
  edit: boolean; canEstimate: boolean;
  estShown: boolean;
  /** Käimasolev joonistamine selles menüüs. */
  active: { g: string; foe: boolean } | null;
  /** Oma poole struktuuri üksused, mida saab vastutajaks valida; kirjutada võib ka muu nime (näiteks naaber). */
  units: string[];
  name: (g: GraphicType) => string;
  esc: (s: unknown) => string;
}

export function upMenuHtml(m: UpMenu): string {
  const { esc } = m;
  const head = (id: string, title: Key) => `<h4>${codeHtml(sectionCode(id))}${esc(t(title))}${info(`sec.${id}`, t(title))}</h4>`;
  const tool = (g: GraphicType, label: string, foe: boolean, lab = '') =>
    `<button data-upg="${g}" data-upf="${foe ? 1 : 0}" data-lab="${esc(lab)}" class="${m.active?.g === g && m.active.foe === foe ? 'on' : ''}">${foe ? '<i class="foe"></i>' : ''}<span>${esc(label)}</span></button>`;
  const list = (marks: GraphicFeature[], foe: boolean, can: boolean) => marks.map((f) => {
    const kind = f.gtype === 'objective' ? t('upObj') : f.gtype === 'area' ? t(foe ? 'upFoeArea' : 'upArea') : m.name(f.gtype);
    const name = !f.label ? kind : f.label.startsWith(kind) ? f.label : `${kind}: ${f.label}`;
    const row = `<div class="srow"><button data-upgo="${esc(f.id)}"><span class="u"><b>${esc(name)}</b>${f.resp && !can ? `<small>${esc(t('upResp'))}: ${esc(f.resp)}</small>` : ''}</span></button>${can ? `<button data-updel="${esc(f.id)}" class="act" aria-label="${esc(t('del'))}">✕</button>` : ''}</div>`;
    // vastutusala juures kohe, kes selle sees vastutab
    return row + (can && !foe && f.gtype === 'phase' ? whenInput(esc, f) : '') + (can && !foe && f.gtype === 'area' ? `<label class="f">${esc(t('upResp'))}<input data-upresp="${esc(f.id)}" list="upUnits-${m.side}" maxlength="60" value="${esc(f.resp ?? '')}" placeholder="${esc(t('upRespPh'))}"></label>` : '');
  }).join('');
  const own = m.edit ? `<div class="tools">${tool('area', t('upArea'), false, t('upArea'))}${tool('objective', t('upObj'), false)}${tool('boundary', t('g_boundary'), false)}${tool('text', t('g_text'), false)}</div>${timeField(esc, m.active?.g === 'phase' && !m.active.foe)}` : '';
  const foe = m.canEstimate ? `<div class="tools">${tool('area', t('upFoeArea'), true)}${ENEMY_ARROWS.map(([g, k]) => tool(g, t(k), true)).join('')}${tool('text', t('g_text'), true)}</div>` : '';
  const units = `<datalist id="upUnits-${m.side}">${m.units.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;
  return `${head('ordMap', 'sec_ordMap')}${units}${own}${list(m.marks, false, m.edit) || (m.edit ? '' : `<p class="small">${esc(t('upNone'))}</p>`)}
    ${head('ordFoe', 'sec_ordFoe')}<label class="chk"><input type="checkbox" data-upfoe ${m.estShown ? 'checked' : ''}> ${esc(t('upFoeShow'))}</label>${foe}${list(m.estimate, true, m.canEstimate)}`;
}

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

/** Selle poole käsu juurde ülevalt määratud märgid. */
export const upMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && !!f.up && !f.est && f.color === side);
/** Poole oma vastase analüüs: kõik tema hinnangud, ka need, mis on joonistatud D1.2 ja D1.3 all. */
export const estMarks = (p: Plan, side: Side): GraphicFeature[] => p.features.filter((f): f is GraphicFeature => f.kind === 'graphic' && f.est === side);

export const middle = (c: LngLat[]): LngLat => c.reduce<LngLat>((a, p) => [a[0] + p[0] / c.length, a[1] + p[1] / c.length], [0, 0]);

export interface UpMenu {
  marks: GraphicFeature[]; estimate: GraphicFeature[];
  /** Kas see kasutaja tohib muuta kõrgema ülema käsku ja oma poole analüüsi. */
  edit: boolean; canEstimate: boolean;
  estShown: boolean;
  /** Käimasolev joonistamine selles menüüs. */
  active: { g: string; foe: boolean } | null;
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
    return `<div class="srow"><button data-upgo="${esc(f.id)}"><span class="u"><b>${esc(name)}</b></span></button>${can ? `<button data-updel="${esc(f.id)}" class="act" aria-label="${esc(t('del'))}">✕</button>` : ''}</div>`;
  }).join('');
  const own = m.edit ? `<div class="tools">${tool('area', t('upArea'), false, t('upArea'))}${tool('objective', t('upObj'), false)}${tool('boundary', t('g_boundary'), false)}${tool('phase', t('g_phase'), false)}${tool('text', t('g_text'), false)}</div>` : '';
  const foe = m.canEstimate ? `<div class="tools">${tool('area', t('upFoeArea'), true)}${ENEMY_ARROWS.map(([g, k]) => tool(g, t(k), true)).join('')}${tool('text', t('g_text'), true)}</div>` : '';
  return `${head('ordMap', 'sec_ordMap')}${own}${list(m.marks, false, m.edit) || (m.edit ? '' : `<p class="small">${esc(t('upNone'))}</p>`)}
    ${head('ordFoe', 'sec_ordFoe')}<label class="chk"><input type="checkbox" data-upfoe ${m.estShown ? 'checked' : ''}> ${esc(t('upFoeShow'))}</label>${foe}${list(m.estimate, true, m.canEstimate)}`;
}

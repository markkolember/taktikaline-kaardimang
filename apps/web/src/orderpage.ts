/**
 * KIHT: FRONTEND. Minu käsk (D) tervikuna: täidetud ridade arv menüüs ja kogu käsk ühel lehel lugemiseks, kopeerimiseks ja printimiseks.
 */
import { DRONE_FIELDS, ORDER_POINTS, POINT_TEXT, SOLVE_MAKE, SOLVE_TELL, type Brief, type BriefText, type OrgNode, type Role } from '@tkm/engine';
import { lang, t, type Key } from './i18n';
import { esc, hhmm, triggerText } from './orderbook';
import { unitTag } from './higher';
import type { Section } from './panels';

// --- Täidetud read: loeb tekst või loend, kaardijoonised mitte ---

/** Minu käsu read (D1 ja D3 on ainult pealkirjad oma alamridadele). */
const ROWS: Record<string, (b: Brief) => boolean> = {
  ...Object.fromEntries(([['foe', 'enemy'], ['coa', 'enemyCoa'], ['dng', 'enemyDng'], ['ours', 'own', 'attach'], ['pos', 'reserve', 'posPlan'], ['man', 'concept'], ['coo', 'coord']] as [string, ...BriefText[]][])
    .map(([id, ...keys]) => [id, (b: Brief) => keys.some((k) => b.text[k])])),
  ...Object.fromEntries((['env', 'up', 'sup', 'sig'] as const).map((id) => [id, (b: Brief) => ORDER_POINTS.find((x) => x.id === id)!.texts.some((k) => b.text[k])])),
  troops: (b) => b.tasks.some((x) => x.what || x.with || x.why || x.end), time: (b) => b.timeline.length > 0,
  fire: (b) => b.fires.length > 0 || !!b.text.firePlan, drones: (b) => !!b.drones?.length || !!b.text.dronePlan,
};
/** Lisab ridadele ✓ ja arvud: B ridadel ülema käsk, C-s lahenduskäik, D-s käsk, mida menüü parajasti näitab. */
export function markDone(list: Section[], higher: Brief | undefined, sol: Brief | undefined, own: Brief | undefined, higherRows: readonly (readonly [string, string])[]): Section[] {
  const part = (keys: readonly BriefText[], extra: boolean[] = []) => { const l = [...keys.map((k) => !!sol?.text[k]), ...extra]; return { count: `${l.filter(Boolean).length}/${l.length}`, done: l.every(Boolean) }; };
  const all = Object.values(ROWS).map((f) => !!own && f(own)), above = Object.fromEntries(higherRows);
  const walk = (s: Section): Section => {
    const kids = s.kids?.map(walk), pt = above[s.id];
    if (s.id === 'own') return { ...s, kids, count: `${all.filter(Boolean).length}/${all.length}`, done: all.every(Boolean) };
    if (s.id === 'make') return { ...s, ...part(SOLVE_MAKE, [!!sol && ROWS.troops(sol)]) };
    if (s.id === 'tell') return { ...s, ...part(SOLVE_TELL) };
    if (pt) return { ...s, done: ORDER_POINTS.find((x) => x.id === pt)!.texts.some((k) => higher?.text[k]) };
    if (ROWS[s.id]) return { ...s, kids, done: !!own && ROWS[s.id](own) };
    return { ...s, kids, ...((s.id === 'sit' || s.id === 'bat') && kids?.length ? { done: kids.every((k) => k.done) } : {}) };
  };
  return list.map(walk);
}

// --- Käsk ühel lehel ---

const two = (n: number) => String(n).padStart(2, '0');
/** „1k 3r käsk, 31.12.2026 kell 17.57“. Ilma ametikohata (mängu juht) on ees poole nimi. */
export function pageTitle(org: OrgNode[], role: Role | null, side: 'b' | 'r', now: Date): string {
  const tag = unitTag(org, role) || t(side === 'b' ? 'opOwnB' : 'opOwnR');
  return `${tag} ${t('opOrder')}, ${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()} ${lang() === 'en' ? `${two(now.getHours())}:${two(now.getMinutes())}` : `kell ${two(now.getHours())}.${two(now.getMinutes())}`}`;
}
interface Block { head: string; lines: { label: string; text: string }[] }
/** Punktid 0–6 järjest; tühje ei ole. Timeline, tuletoetus ning FPV ja ISR on punkti 3 sees. */
export function pageBlocks(b: Brief, name: (unit: string) => string, startMin: number): Block[] {
  const main: readonly string[] = Object.values(POINT_TEXT), out: Block[] = b.text.order ? [{ head: '', lines: [{ label: '', text: b.text.order }] }] : [];
  for (const no of ['0', '1', '2', '3', '4', '5', '6']) {
    const own = ORDER_POINTS.find((x) => x.no === no)!, lines: Block['lines'] = [];
    for (const x of ORDER_POINTS.filter((y) => y.no.split('.')[0] === no)) {
      for (const k of x.texts) if (b.text[k]) lines.push({ label: main.includes(k) ? '' : t(`bt_${k}`), text: b.text[k]! });
      if ('tasks' in x) for (const y of b.tasks) {
        const s = [y.what, y.with && `${t('task_with')}: ${y.with}`, y.why && `${t('task_why')}: ${y.why}`, y.end && `${t('task_end')}: ${y.end}`].filter(Boolean).join('. ');
        if (s) lines.push({ label: name(y.unit), text: s });
      }
      if ('timeline' in x && b.timeline.length) lines.push({ label: t('timeline'), text: [...b.timeline].sort((p, q) => p.start - q.start).map((y) => `${hhmm(y.start)}–${hhmm(y.end)} ${y.text}${y.who ? ` (${y.who})` : ''}`).join('\n') });
      if ('fires' in x) {
        for (const f of b.fires) lines.push({ label: `${t('sec_fire')} ${f.name}`, text: [triggerText(f, startMin), f.unit && name(f.unit), f.what, f.on, f.why, f.end].filter(Boolean).join('. ') });
        for (const d of b.drones ?? []) { const s = DRONE_FIELDS.filter((k) => d[k]).map((k) => `${t(`dr_${k}` as Key)}: ${d[k]}`).join('. '); if (s) lines.push({ label: d.kind.toUpperCase(), text: s }); }
      }
    }
    if (lines.length) out.push({ head: `${no}. ${t(`sec_${own.id}` as Key).replace(/\u00ad/g, '')}`, lines });
  }
  return out;
}
export const pageText = (title: string, l: Block[]) => [title, ...l.map((b) => [b.head, ...b.lines.map((x) => (x.label ? `${x.label}: ${x.text}` : x.text))].filter(Boolean).join('\n'))].join('\n\n');
export const pageHtml = (l: Block[]) => l.map((b) => `${b.head ? `<h3>${esc(b.head)}</h3>` : ''}${b.lines.map((x) => `<p>${x.label ? `<b>${esc(x.label)}:</b> ` : ''}${esc(x.text).replace(/\n/g, '<br>')}</p>`).join('')}`).join('');

/** Prindib ainult käsu, mitte kogu rakenduse. */
export function printPage(title: string, html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.title = title;
  document.body.appendChild(f);
  const d = f.contentDocument!, w = f.contentWindow!;
  d.title = title;
  d.head.innerHTML = '<style>body{font:12pt/1.45 sans-serif;color:#000;background:#fff;overflow-wrap:anywhere}h1{font-size:16pt}h3{font-size:13pt;margin:14pt 0 4pt;break-after:avoid}p{margin:3pt 0}</style>';
  d.body.innerHTML = `<h1>${esc(title)}</h1>${html}`;
  w.addEventListener('afterprint', () => setTimeout(() => f.remove()));
  w.focus(); w.print();
}

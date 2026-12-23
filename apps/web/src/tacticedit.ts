/**
 * KIHT: FRONTEND. Taktikalehtede redaktor adminile: kolonni elemendid (koosseis, vahed, teede valik, varjatus) ja lahingurivi.
 * Mustand on brauseris; andmebaasi (tabel tactics) läheb leht nupust "Salvesta" (POST /api/tactics/save), kus server selle üle
 * kontrollib. Kaardile pandud mäng saab lehest koopia, nii et hilisem muutmine tehtud mängu ei muuda.
 */
import {
  ELEMENT_TASKS, ROAD_KINDS, UNITS, UNIT_TYPES, columnDepth, newElement, newTactic, parseTactic, tacticUnits, type LineKind, type OrgNode, type RoadKind, type RoadUse, type Side, type Tactic, type TacticElement, type UnitType,
} from '@tkm/engine';
import { api, errText } from './account';
import { morph } from './morph';
import { t, type Key } from './i18n';

type Esc = (s: unknown) => string;
interface Saved { id: number; units: number; tactic: Tactic }
interface Opts { esc: Esc; toast: (s: string) => void; org: OrgNode[]; sides: Side[]; place: (tactic: Tactic, side: Side) => void }
const km = (m: number) => (m / 1000).toLocaleString('et', { maximumFractionDigits: 1 });
const TYPES = UNIT_TYPES.filter((k) => k !== 'boat');
const COLOR: Record<TacticElement['task'], string> = { attack: '#e2604f', join: '#f2b631', hold: '#6fa8dc', support: '#8fb573' };

export async function openTacticEditor({ esc, toast, org, sides, place }: Opts) {
  let list: Saved[];
  try { list = (await api<{ tactics: Saved[] }>('/api/tactics')).tactics; } catch (e) { return toast(errText(e)); }
  let id: number | null = list[0]?.id ?? null, x: Tactic = structuredClone(list[0]?.tactic ?? newTactic(t('tacNew'), t('tacFirst')));
  let tab: 'march' | 'battle' = 'march', pick = x.march[0].id, side: Side = sides.includes('r') ? 'r' : sides[0], dirty = !list.length, sure = '';
  const past: string[] = [];
  const change = (fn: () => void) => { past.push(JSON.stringify(x)); if (past.length > 50) past.shift(); fn(); dirty = true; };
  const load = (s: Saved | null) => { id = s?.id ?? null; x = structuredClone(s?.tactic ?? newTactic(t('tacNew'), t('tacFirst'))); pick = x.march[0].id; dirty = !s; past.length = 0; };
  const el = () => x.march.find((e) => e.id === pick) ?? x.march[0];
  const sel = (attrs: string, opts: [string | number, string][], v: string | number) => `<select ${attrs}>${opts.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const field = (label: string, input: string) => `<label class="f">${esc(label)}${input}</label>`;
  const num = (key: string, v: number, min: number, max: number, step = 1) => `<input type="number" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${v}">`;
  const sum = (e: TacticElement) => e.units.filter((u) => u.n).map((u) => `${u.n} × ${t(`ut_${u.type}` as Key)}`).join(', ') || '–';

  // --- Kolonn joonisena: õigetes proportsioonides, liikumine paremale ---
  const strip = () => {
    const d = columnDepth(x), all = Math.max(500, d.at(-1)!.to), W = 780, at = (m: number) => 40 + (1 - m / all) * (W - 80), tick = [500, 1000, 2000, 5000, 10000].find((s) => all / s <= 9) ?? 20000;
    let ticks = '';
    for (let m = 0; m <= all; m += tick) ticks += `<line x1="${at(m)}" x2="${at(m)}" y1="66" y2="72" stroke="#7d8d96"/><text x="${at(m)}" y="84" text-anchor="middle">${esc(km(m))}</text>`;
    return `<svg viewBox="0 0 ${W} 92" class="strip" role="img" aria-label="${esc(t('tacMarch'))}"><line x1="${at(all)}" x2="${W - 12}" y1="42" y2="42" stroke="#7d8d96" stroke-dasharray="5 4"/><path d="M${W - 14} 36 l10 6 -10 6z" fill="#7d8d96"/>
      ${d.map((p, i) => { const e = x.march[i], a = at(p.to), w = Math.max(14, at(p.from) - a), on = e.id === pick; return `<g data-e="${esc(e.id)}" style="cursor:pointer"><rect x="${a - 4}" y="30" width="${w + 8}" height="24" rx="4" fill="${COLOR[e.task]}" stroke="${on ? '#fff' : '#12191d'}" stroke-width="${on ? 2.5 : 1}"/><text x="${a + w / 2}" y="${i % 2 ? 24 : 14}" text-anchor="middle" fill="#e8eef0">${i + 1}</text></g>`; }).join('')}${ticks}<text x="${W - 8}" y="84" text-anchor="end">km</text></svg>`;
  };
  const march = () => {
    const e = el(), i = x.march.indexOf(e), road = (k: RoadKind) => `<div class="row rd"><span>${esc(t(`road_${k}`))}</span>${([0, 1, 2] as RoadUse[]).map((v) => `<button data-road="${k}" data-v="${v}" class="${e.roads[k] === v ? 'on' : ''}">${esc(t(`roadUse_${v}`))}</button>`).join('')}</div>`;
    const places = org.filter((n) => n.side === side && n.kind !== 'pos'), name = (n: OrgNode): string => { const p = org.find((o) => o.id === n.parent); return p?.parent ? `${name(p)} › ${n.name}` : n.name; };
    return `${strip()}<div class="cols"><div class="tree els">${x.march.map((m, k) => `<div class="erow ${m.id === pick ? 'on' : ''}"><button data-e="${esc(m.id)}"><b>${k + 1}. ${esc(m.name)}</b><small>${k ? `${esc(t('tacBehind'))} ${esc(km(m.gap[0]))}–${esc(km(m.gap[1]))} km · ` : ''}${esc(sum(m))}</small></button></div>`).join('')}
        <div class="acts"><button data-do="addEl">+ ${esc(t('tacAdd'))}</button></div></div>
      <div class="side">${field(t('oeName'), `<input data-k="name" maxlength="60" value="${esc(e.name)}">`)}
        <div class="acts"><button data-do="up" ${i ? '' : 'disabled'} aria-label="${esc(t('tacFwd'))}" title="${esc(t('tacFwd'))}">↑</button><button data-do="down" ${i < x.march.length - 1 ? '' : 'disabled'} aria-label="${esc(t('tacBack'))}" title="${esc(t('tacBack'))}">↓</button><button data-do="copyEl">${esc(t('tacCopy'))}</button><button data-do="delEl" class="danger" ${x.march.length > 1 ? '' : 'disabled'}>${esc(t(sure === 'delEl' ? 'deleteSure' : 'del'))}</button></div>
        <h4>${esc(t('tacUnits'))}</h4>
        ${e.units.map((u, k) => `<div class="row ur">${sel(`data-ut="${k}" aria-label="${esc(t('type'))}"`, TYPES.map((v) => [v, t(`ut_${v}` as Key)]), u.type)}<input type="number" data-un="${k}" min="0" max="30" value="${u.n}" aria-label="${esc(t('tacCount'))}" title="${esc(t('tacCount'))}"><input type="number" data-um="${k}" min="1" max="40" value="${u.men ?? UNITS[u.type].strength}" aria-label="${esc(t('men'))}" title="${esc(t('men'))}"><button data-ud="${k}" aria-label="${esc(t('del'))}">✕</button></div>`).join('')}
        <p class="small">${esc(t('tacUnitsHelp'))}</p><button data-do="addUnit">+ ${esc(t('tacAddUnit'))}</button>
        ${i ? `<h4>${esc(t('tacGap'))} (m)</h4><div class="row">${num('gap0', e.gap[0], 0, 20000, 100)}<span>–</span>${num('gap1', e.gap[1], 0, 20000, 100)}</div>` : ''}
        ${field(`${t('tacSpacing')} (m)`, num('spacing', e.spacing, 20, 500, 10))}
        ${field(t('tacTask'), sel('data-k="task"', ELEMENT_TASKS.map((v) => [v, t(`task_${v}`)]), e.task))}
        <h4>${esc(t('tacRoads'))}</h4>${ROAD_KINDS.map(road).join('')}
        ${field(`${t('tacHide')}: ${e.hide}%`, `<input type="range" data-k="hide" min="0" max="100" step="5" value="${e.hide}">`)}<div class="ends"><small>${esc(t('tacFast'))}</small><small>${esc(t('tacCover'))}</small></div>
        ${field(t('tacOrg'), sel('data-k="org"', [['', '–'], ...places.map((n): [string, string] => [n.id, name(n)])], e.org ?? ''))}</div></div>`;
  };

  // --- Lahingurivi joonisena: rünnak üles ---
  const front = () => {
    const b = x.battle, W = 380, k = 300 / Math.max(b.width, 200), depth = b.lines.length * 46, mark: Record<LineKind, string> = { inf: '<path d="M-9 -6h18v12h-18z M-9 -6l18 12 M9 -6l-18 12"/>', light: '<path d="M-9 -6h18v12h-18z"/><ellipse rx="6" ry="3.5"/>', tank: '<path d="M-9 -6h18v12h-18z M-9 0h18"/><ellipse rx="6" ry="3.5"/>' };
    const n = Math.max(2, Math.min(12, Math.round(b.width / b.spacing)));
    return `<svg viewBox="0 0 ${W} ${depth + 70}" class="front" role="img" aria-label="${esc(t('tacBattle'))}"><path d="M${W / 2} 26v-16 m-6 6 l6 -8 6 8" stroke="#e2604f" fill="none" stroke-width="2"/>
      ${b.edge ? `<path d="M30 34 q20 -10 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V${58} H30z" fill="#2f6b3a" opacity=".55"/>` : ''}
      ${b.lines.map((l, r) => `<g>${Array.from({ length: l === 'inf' ? n : Math.max(1, Math.round(n / (l === 'light' ? 2 : 4))) }, (_, i, a = l === 'inf' ? n : Math.max(1, Math.round(n / (l === 'light' ? 2 : 4)))) => `<g transform="translate(${W / 2 + (i - (a - 1) / 2) * Math.min(300 / a, b.spacing * k * (l === 'inf' ? 1 : 2))} ${48 + r * 46})" fill="none" stroke="#ff8a7a" stroke-width="1.5">${mark[l]}</g>`).join('')}<text x="${W - 4}" y="${r ? 48 + r * 46 - 20 : 0}" text-anchor="end">${r ? `${b.gap} m` : ''}</text></g>`).join('')}
      <path d="M${W / 2 - 150} ${depth + 34}h300 m-300 -5v10 m300 -10v10" stroke="#7d8d96"/><text x="${W / 2}" y="${depth + 54}" text-anchor="middle">${b.width} m</text></svg>`;
  };
  const battle = () => {
    const b = x.battle;
    return `<div class="cols half"><div>${front()}<h4>${esc(t('tacLines'))}</h4>${b.lines.map((l, i) => `<div class="row ln"><span>${i + 1}. ${esc(t(`line_${l}`))}</span><button data-ln="${i}" ${i ? '' : 'disabled'} aria-label="${esc(t('tacFwd'))}" title="${esc(t('tacFwd'))}">↑</button></div>`).join('')}</div>
      <div class="side">${field(`${t('tacDeploy')} (m)`, num('b.deployAt', b.deployAt, 200, 5000, 50))}${field(`${t('tacWidth')} (m)`, num('b.width', b.width, 100, 3000, 50))}<p class="small">${esc(t('tacWidthHelp'))}</p>
        ${field(`${t('tacLineGap')} (m)`, num('b.gap', b.gap, 30, 1000, 10))}${field(`${t('tacLineSpacing')} (m)`, num('b.spacing', b.spacing, 30, 400, 10))}
        <label class="chk"><input type="checkbox" data-k="b.edge" ${b.edge ? 'checked' : ''}> ${esc(t('tacEdge'))}</label>
        ${field(`${t('tacBound')} (m)`, num('b.bound', b.bound, 50, 1000, 50))}${field(`${t('tacCommit')} (%)`, num('b.commitLoss', b.commitLoss, 0, 100, 5))}</div></div>`;
  };

  const dlg = document.createElement('dialog');
  dlg.className = 'plans orged tactic';
  const draw = () => morph(dlg, `<h2>${esc(t('tacTitle'))}</h2>
    <div class="acts">${sel('data-k="open"', [...(id == null ? [['', x.name] as [string, string]] : []), ...list.map((s): [string, string] => [String(s.id), `${s.tactic.name} (${s.units})`])], id == null ? '' : String(id))}
      <button data-do="new">${esc(t(sure === 'new' ? 'oeDrop' : 'tacNewBtn'))}</button><button data-do="copy">${esc(t('tacCopySheet'))}</button><button data-do="del" class="danger" ${id == null ? 'disabled' : ''}>${esc(t(sure === 'del' ? 'deleteSure' : 'del'))}</button><span class="grow"></span><button data-do="undo" ${past.length ? '' : 'disabled'}>${esc(t('undo'))}</button></div>
    <div class="row">${field(t('tacName'), `<input data-k="t.name" maxlength="60" value="${esc(x.name)}">`)}</div>
    ${field(t('tacAbout'), `<textarea data-k="t.about" rows="2" maxlength="1000">${esc(x.about)}</textarea>`)}
    <div class="acts styles">${(['book', 'free'] as const).map((s) => `<button data-style="${s}" class="${x.style === s ? 'on' : ''}"><b>${esc(t(`style_${s}`))}</b><small>${esc(t(`styleAbout_${s}`))}</small></button>`).join('')}</div>
    <div class="acts tabs">${(['march', 'battle'] as const).map((k) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${esc(t(k === 'march' ? 'tacMarch' : 'tacBattle'))}</button>`).join('')}</div>
    <div class="tbody" id="tac_${tab}">${tab === 'march' ? march() : battle()}</div>
    <div class="acts end"><span class="small grow">${esc(t('tacTotal').replace('{n}', String(tacticUnits(x))).replace('{km}', km(columnDepth(x).at(-1)!.to)))}</span>
      <button data-do="close">${esc(t(sure === 'close' ? 'oeDrop' : 'close'))}</button><button data-do="save" ${dirty ? 'class="on"' : 'disabled'}>${esc(t('oeSave'))}</button>
      ${sel('data-k="side"', sides.map((s) => [s, t(s === 'b' ? 'sideB' : 'sideR')]), side)}<button data-do="place">${esc(t('forcePlace'))}</button></div>`);

  async function save(): Promise<boolean> {
    try {
      const r = await api<{ id: number; tactics: Saved[] }>('/api/tactics/save', { id, tactic: x });
      list = r.tactics; id = r.id; x = structuredClone(list.find((s) => s.id === id)!.tactic); if (!x.march.some((e) => e.id === pick)) pick = x.march[0].id;
      dirty = false; past.length = 0; toast(t('tacSaved')); return true;
    } catch (e) { toast(errText(e)); return false; }
  }
  const fresh = () => { let i = 1; while (x.march.some((e) => e.id === `e${i}`)) i++; return `e${i}`; };
  const swap = <T>(a: T[], i: number, j: number) => { [a[i], a[j]] = [a[j], a[i]]; };

  dlg.addEventListener('click', async (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>('button, [data-e]');
    if (!b) return;
    const act = b.dataset.do, was = sure, e = el(), i = x.march.indexOf(e);
    sure = '';
    if (b.dataset.e) pick = b.dataset.e;
    else if (b.dataset.t) tab = b.dataset.t as typeof tab;
    else if (b.dataset.style) change(() => { x.style = b.dataset.style as Tactic['style']; });
    else if (b.dataset.road) change(() => { el().roads[b.dataset.road as RoadKind] = +b.dataset.v! as RoadUse; });
    else if (b.dataset.ud) change(() => { el().units.splice(+b.dataset.ud!, 1); });
    else if (b.dataset.ln) change(() => swap(x.battle.lines, +b.dataset.ln!, +b.dataset.ln! - 1));
    else if (act === 'addUnit') change(() => { el().units.push({ type: 'inf', n: 1 }); });
    else if (act === 'addEl') { const n = newElement(fresh(), `${t('tacElement')} ${x.march.length + 1}`); change(() => x.march.push(n)); pick = n.id; }
    else if (act === 'copyEl') { const n = { ...structuredClone(e), id: fresh() }; change(() => x.march.splice(i + 1, 0, n)); pick = n.id; }
    else if (act === 'delEl') { if (was !== 'delEl') sure = 'delEl'; else { change(() => x.march.splice(i, 1)); pick = x.march[Math.max(0, i - 1)].id; } }
    else if (act === 'up' || act === 'down') change(() => swap(x.march, i, i + (act === 'up' ? -1 : 1)));
    else if (act === 'undo') { x = JSON.parse(past.pop()!); if (!x.march.some((m) => m.id === pick)) pick = x.march[0].id; dirty = true; }
    else if (act === 'new') { if (dirty && was !== 'new') sure = 'new'; else load(null); }
    else if (act === 'copy') { id = null; x.name = `${x.name} (2)`.slice(0, 60); dirty = true; }
    else if (act === 'del') {
      if (was !== 'del') sure = 'del';
      else try { list = (await api<{ tactics: Saved[] }>('/api/tactics/delete', { id })).tactics; load(list[0] ?? null); } catch (err) { toast(errText(err)); }
    } else if (act === 'save') await save();
    else if (act === 'place') { if (dirty && !(await save())) return; dlg.close(); return place(structuredClone(x), side); }
    else if (act === 'close') { if (dirty && past.length && was !== 'close') sure = 'close'; else return dlg.close(); }
    draw();
  });
  dlg.addEventListener('change', (ev) => {
    const f = ev.target as HTMLInputElement, k = f.dataset.k ?? '', v = f.value, n = Math.max(+f.min || 0, Math.min(+f.max || Infinity, Math.round(+v) || 0));
    if (k === 'open') {
      // salvestamata lehe vahetamine küsib enne üle
      if (dirty && past.length && sure !== 'open') { sure = 'open'; toast(t('tacUnsaved')); f.value = id == null ? '' : String(id); return draw(); }
      sure = ''; load(list.find((s) => s.id === +v) ?? null);
    } else if (k === 'side') side = v as Side;
    else change(() => {
      const e = el();
      if (f.dataset.ut) { const u = e.units[+f.dataset.ut]; u.type = v as UnitType; delete u.men; }
      else if (f.dataset.un) e.units[+f.dataset.un].n = n;
      else if (f.dataset.um) { const u = e.units[+f.dataset.um]; if (n === UNITS[u.type].strength) delete u.men; else u.men = n; }
      else if (k === 't.name') x.name = v.trim() || x.name;
      else if (k === 't.about') x.about = v.trim();
      else if (k === 'name') e.name = v.trim() || e.name;
      else if (k === 'gap0') e.gap = [n, Math.max(n, e.gap[1])];
      else if (k === 'gap1') e.gap = [Math.min(n, e.gap[0]), n];
      else if (k === 'spacing' || k === 'hide') e[k] = n;
      else if (k === 'task') e.task = v as TacticElement['task'];
      else if (k === 'org') { if (v) e.org = v; else delete e.org; }
      else if (k === 'b.edge') x.battle.edge = f.checked;
      else if (k.startsWith('b.')) (x.battle as unknown as Record<string, number>)[k.slice(2)] = n;
      try { x = { ...parseTactic(x), name: x.name }; } catch (err) { x = JSON.parse(past.pop()!); toast(errText(err)); }
    });
    draw();
  });
  dlg.addEventListener('cancel', (ev) => { if (dirty && past.length) { ev.preventDefault(); sure = 'close'; draw(); } });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg);
  draw();
  dlg.showModal();
}

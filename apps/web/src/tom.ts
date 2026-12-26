import { Terrain, bboxSize, clampMove, decodeTerrain, emptyBrief, terrainAt, toLngLat, toLocal, type BBox, type Pt, type Side, type TerrainGrid } from '@tkm/engine';
import { t, type Key } from './i18n';
import { esc } from './orderbook';
import { emptyPlan, uid, type GameArea, type LngLat, type Plan, type SymbolFeature } from './plan';
import { GAME_KEY, type TomStatus } from './session';
import { entry } from './symbols';

/** TOM ehk taktikaline otsustusmäng brauseris: seadete vorm, etapi ja kella näitamine ning näidisolukord. */

// --- Kell: server saadab seisu harva, vahepeal loeb aega brauser ---

export const leftNow = (s: TomStatus) => Math.max(0, s.left - (s.paused ? 0 : (performance.now() - s.at) / 1000));
export const mmss = (s: number) => { const n = Math.ceil(s); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };
const phaseName = (s: TomStatus) => t(`tom_${s.phase}` as Key);
const fill = (k: Key, v: Record<string, string | number>) => t(k).replace(/\{(\w+)\}/g, (_m, x) => String(v[x] ?? ''));

// --- Seaded paremal all: admin märgib plaani TOM-i olukorraks ja määrab ajad ---

const pick = (k: 'weather' | 'clock', label: Key, opts: [string, Key][], cur: string) =>
  `<label class="f">${esc(t(label))}<select data-tomsel="${k}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(t(l))}</option>`).join('')}</select></label>`;
/** Ootamise ekraanil: mis selgub alles kella käivitamisel. */
const drawNote = (s: TomStatus) => [s.set.weather === 'random' ? t('tomNoteWeather') : '', s.set.clock === 'random' ? t('tomNoteTime') : s.set.clock === 'real' ? t('tomNoteReal') : ''].filter(Boolean).join(' ');
export const tomSettingsHtml = (p: Plan) => `<h3>${esc(t('tomTitle'))}</h3>
  <label class="chk"><input type="checkbox" id="tomOn" ${p.tom.on ? 'checked' : ''}> ${esc(t('tomOn'))}</label>
  <p class="small">${esc(t('tomHelp'))}</p>
  ${p.tom.on ? `<div class="two">
    <label class="f">${esc(t('tomThinkMin'))}<input type="number" data-tom="thinkMin" min="1" max="600" value="${p.tom.thinkMin}"></label>
    <label class="f">${esc(t('tomPlanMin'))}<input type="number" data-tom="planMin" min="1" max="600" value="${p.tom.planMin}"></label></div>
    <label class="f">${esc(t('tomMoveM'))}<input type="number" data-tom="moveM" min="0" max="50000" step="50" value="${p.tom.moveM}"></label>
    <div class="two">${pick('weather', 'weather', [['plan', 'tomByPlan'], ['random', 'tomRandom']], p.tom.weather)}
    ${pick('clock', 'tomClock', [['plan', 'tomByPlan'], ['random', 'tomRandom'], ['real', 'tomReal']], p.tom.clock)}</div>
    ${p.tom.weather !== 'plan' || p.tom.clock !== 'plan' ? `<p class="small">${esc(t('tomDrawHelp'))}</p>` : ''}` : ''}
  <button id="tomSample" style="width:100%;margin-top:6px">${esc(t('tomSample'))}</button>`;

// --- Etapi riba kaardi kohal ja ootamise ekraan ---

export const tomBarHtml = (s: TomStatus) => `<b>${esc(phaseName(s))}</b><span class="t">${mmss(leftNow(s))}</span>${s.paused ? `<em>${esc(t('pause'))}</em>` : ''}`;

export const tomWaitHtml = (s: TomStatus, code: string, host: boolean) => `<div><p class="small">${esc(t('tomTitle'))}</p><h2>${esc(s.name)}</h2>
  <ol class="tomsteps"><li><b>${s.set.thinkMin} min</b> ${esc(t('tom_think'))}</li><li><b>${s.set.planMin} min</b> ${esc(t('tom_plan'))}</li><li>${esc(t('tomLocks'))}</li></ol>${drawNote(s) ? `<p class="small">${esc(drawNote(s))}</p>` : ''}
  <p class="small">${esc(t('joinCode'))}: <b>${esc(code)}</b></p><p>${esc(t(host ? 'tomWaitHost' : 'tomWaitOther'))}</p>
  <div class="row">${host ? `<button id="tomStart" class="on">${esc(t('tomStart'))}</button>` : ''}<button id="tomLeave">${esc(t('quit'))}</button></div></div>`;

// --- Esimese etapi selgitus: mida selle ajaga valmis teha (väljad on lahenduskäigu all) ---

const thinkHtml = (watch: boolean) => `<p class="small">${esc(t(watch ? 'tomDoWatch' : 'tomDoThink'))}</p>
  ${([['solveMake', 'tomMake'], ['solveTell', 'tomTell']] as [Key, Key][]).map(([h, k]) => `<b class="small">${esc(t(h))}</b><ul class="how">${t(k).split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}`;

// --- Vasaku menüü jaotis: mida selles etapis teha ja valmisolek ---

export function tomSectionHtml(s: TomStatus, side: Side | null, host: boolean, admin: boolean): string {
  const step = (k: 'think' | 'plan', min: number) => `<li class="${s.phase === k ? 'now' : ''}"><b>${min} min</b> ${esc(t(`tom_${k}`))}</li>`;
  const mine = side && s.ready[side];
  return `<ol class="tomsteps">${step('think', s.set.thinkMin)}${step('plan', s.set.planMin)}<li>${esc(t('tom_play'))}</li></ol>
    ${s.phase === 'think' ? thinkHtml(!side) : `<p class="small">${esc(fill(!side ? 'tomDoWatch' : 'tomDoPlan', { m: s.set.moveM }))}</p>`}
    ${side && !s.write ? `<p class="warnp">${esc(s.writer ? fill('tomWriterIs', { n: s.writer }) : t('tomNoWriter'))}</p>` : ''}
    ${s.write ? `<button id="tomReady" class="${mine ? 'on' : ''}">${esc(t(mine ? 'tomReadyOn' : s.phase === 'think' ? 'tomReadyThink' : 'tomReadyPlan'))}</button>
      ${mine ? `<p class="small">${esc(t('tomWaitFoe'))}</p>` : ''}` : ''}
    ${admin ? `<button id="tomNext">${esc(t(s.phase === 'think' ? 'tomNextPlan' : 'tomNextPlay'))}</button>` : ''}
    ${host && (s.paused || admin) ? `<button id="tomPause">${esc(t(s.paused ? 'resume' : 'pause'))}</button>` : ''}`;
}

// --- Üksuse nihutamise piir: kaardil sama arvutus mis serveris ---

export function clampPos(bbox: BBox, from: LngLat, to: LngLat, max: number): LngLat {
  const a = toLocal(bbox, from[0], from[1]), b = toLocal(bbox, to[0], to[1]), c = clampMove(a, b, max);
  return c === b ? to : toLngLat(bbox, c[0], c[1]);
}

// --- Näidisolukord: rühma rünnak. Üksused pannakse mänguala maastiku järgi, seega sobib see igasse kohta ---

/** Vaikimisi mänguala umbes 4,5 x 3,6 km, kui plaanis oma ala pole. */
export const SAMPLE_BBOX: BBox = [25.12, 59.169, 25.199, 59.201];

/** Kõige lähem koht punktile, mille maastikuklass on antud hulgas. Kui sellist pole, jääb punkt ise. */
export function nearestCell(g: TerrainGrid, p: Pt, classes: number[], max: number): Pt {
  for (let r = 0; r <= max; r += g.cell) for (let a = 0; a < 24; a++) {
    const x = p[0] + Math.cos((a * Math.PI) / 12) * r, y = p[1] + Math.sin((a * Math.PI) / 12) * r;
    if (x > 0 && y > 0 && x < g.w * g.cell && y < g.h * g.cell && classes.includes(terrainAt(g, x, y))) return [x, y];
  }
  return p;
}

export function samplePlan(area: GameArea): Plan {
  const { bbox } = area, { width, height } = bboxSize(bbox), g = decodeTerrain(area.terrain), T = Terrain;
  const DRY = [T.open, T.forest, T.town, T.road], HIDE = [T.forest, T.town];
  const inside = (x: number, y: number): Pt => [Math.max(100, Math.min(width - 100, x)), Math.max(100, Math.min(height - 100, y))];
  // varjatud koht soovitud punkti lähedal, muidu lihtsalt kuiv maa; sõiduk jääb teele või lagedale
  const cover = (p: Pt) => { const c = nearestCell(g, p, HIDE, 250); return c === p ? nearestCell(g, p, DRY, 800) : c; };
  const obj = nearestCell(g, [width * 0.6, height * 0.42], [T.town, T.road], 700);
  const at = (dx: number, dy: number) => inside(obj[0] + dx, obj[1] + dy);
  const ll = (p: Pt): LngLat => toLngLat(bbox, p[0], p[1]);

  const plan = emptyPlan();
  const [blue, red, known] = [t('tomLayBlue'), t('tomLayRed'), t('tomLayKnown')].map((name, i) => ({ id: uid(), name, visible: true, ...(i === 2 ? { shared: 'b' as const } : {}) }));
  const unit = (type: keyof typeof GAME_KEY, side: Side, designation: string, p: Pt, org: string, ch: Partial<SymbolFeature> = {}): SymbolFeature => {
    const e = entry(GAME_KEY[type]);
    return {
      id: uid(), kind: 'symbol', layer: side === 'b' ? blue.id : red.id, key: GAME_KEY[type], aff: side === 'b' ? 'F' : 'H', echelon: e.echelon ?? 'B', hq: false,
      pos: ll(p), designation, higher: '', info: '', roster: [...(e.roster ?? [])], route: [], roe: 'free', ...(org ? { org } : {}), ...ch,
    };
  };
  const ring = [[-110, -90], [110, -90], [110, 90], [-110, 90]].map(([x, y]) => ll([obj[0] + x, obj[1] + y]));
  const start = plan.startMin;
  return {
    ...plan, name: t('tomSampleName'), layers: [blue, red, known], activeLayer: blue.id, area, durationMin: 60, aiLevel: 'normal', friendlyAi: true,
    tom: { ...plan.tom, on: true },
    features: [
      { id: uid(), kind: 'graphic', layer: blue.id, gtype: 'objective', color: 'k', label: 'TAMM', coords: ring },
      unit('inf', 'b', '1', cover(at(-1700, 500)), 'b.1.1.1'), unit('inf', 'b', '2', cover(at(-1700, 850)), 'b.1.1.2'), unit('inf', 'b', '3', cover(at(-1950, 680)), 'b.1.1.3'),
      unit('rec', 'b', 'L', cover(at(-1400, 650)), 'b.1.1'), unit('mor', 'b', 'MP', cover(at(-2050, 950)), 'b.1.1'),
      unit('inf', 'r', '1', cover(at(-60, 40)), 'r.1.1.1'), unit('inf', 'r', '2', cover(at(120, -120)), 'r.1.1.2'),
      unit('mech', 'r', 'S', nearestCell(g, at(1300, -900), [T.road, T.open], 800), 'r.1.1.3'),
      // teadaolev vastane on ainult märk kaardil, mitte mängu üksus
      unit('inf', 'r', '?', at(40, -20), '', { layer: known.id, game: 'none', roster: [], info: t('tomKnownInfo') }),
    ],
    briefs: {
      ab: { ...emptyBrief(), text: { enemy: t('tomS_benemy'), own: t('tomS_bown'), mission: t('tomS_bmission'), upAim: t('tomS_bintent'), coord: t('tomS_bcoord') },
        timeline: [{ id: uid(), start: start + 45, end: start + 45, text: t('tomS_btl'), who: t('tomS_who'), indirect: false }] },
      ar: { ...emptyBrief(), text: { enemy: t('tomS_renemy'), own: t('tomS_rown'), mission: t('tomS_rmission'), upAim: t('tomS_rintent') } },
    },
  };
}

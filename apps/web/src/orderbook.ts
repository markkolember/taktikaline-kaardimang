import {
  parseShell, BRIEF_TEXTS, DRONE_FIELDS, type DroneField, BRIEF_TIERS, ORDER_POINTS, SOLVE_MAKE, SOLVE_TELL, briefEmpty, higherBrief, briefMax, pointFilled, Terrain, UNITS, specOf, clockMin, emptyBrief, lightAt, parseWeather, sunTimes,
  POINT_TEXT, type MainPoint, type Brief, type BriefText, type BriefTier, type FireTask, type PointId, type Side, type TimelineItem, type Weather, type WeatherMode,
} from '@tkm/engine';
import { lang, t, type Key } from './i18n';
import { info } from './help';
import { codeHtml, textCode } from './labels';
import { skyText } from './sky';
import { gameUnits } from './session';
import { areaTerrain, uid, type LngLat, type Plan } from './plan';

/**
 * Kõrgema üksuse lahinguplaan punktide 0–5 järgi (keskkond, olukord, kõrgema ülema tahe, lahinguplaan, tagamine, side)
 * ja mängija lahenduskäik (KOOSTA ja KIRJELDA).
 * Siin on ainult vormide sisu ja muutmine, kaardi ja menüü ühendab main.ts.
 */
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const hhmm = (min: number) => { const m = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`; };

/** Kelle käsku muudetakse (`edit`) ja kelle oma näidatakse selle kohal lugemiseks (`read`). */
export interface Tiers { edit: BriefTier; read: BriefTier; canEdit: boolean; canWeather: boolean; /** Mängu juhi kaks menüüd: väli, mis on täidetud ühel poolel, on tühjana ka teisel, et read jääksid kohakuti. */ both?: boolean }

// --- Ilm: lühike kirjeldus ja vorm ---

const DIRS = 8;
const cloudText = (c: number) => t(c < 10 ? 'cl_0' : c < 40 ? 'cl_1' : c < 65 ? 'cl_2' : c < 95 ? 'cl_3' : 'cl_4');
export function weatherText(w: Weather, clouds = true): string {
  const sky = w.precip === 'none' ? (w.visibility <= 1000 ? t('wFog') : t('wDry')) : `${t(w.precip === 'rain' ? 'wRain' : 'wSnow')} ${t(`wInt${w.intensity}` as Key)}`;
  const vis = w.visibility >= 1000 ? `${(w.visibility / 1000).toLocaleString(lang() === 'en' ? 'en' : 'et', { maximumFractionDigits: 1 })} km` : `${w.visibility} m`;
  const dir = t(`dir_${Math.round(w.windDir / 45) % DIRS}` as Key);
  return `${sky}${clouds ? `, ${cloudText(w.cloud)}` : ''} · ${t('wVis')} ${vis} · ${t('wWind')} ${Math.round(w.wind)} m/s (${dir}) · ${Math.round(w.temp)} °C${w.snow ? ` · ${t('wCover')} ${w.snow} cm` : ''}`;
}

const opt = (v: string, label: string, cur: unknown) => `<option value="${esc(v)}" ${v === String(cur) ? 'selected' : ''}>${esc(label)}</option>`;
function weatherForm(p: Plan, can: boolean) {
  const dis = can ? '' : 'disabled', w = p.weather;
  const num = (k: keyof Weather, label: Key, min: number, max: number, step = 1) =>
    `<label class="f">${esc(t(label))}<input type="number" data-w="${k}" min="${min}" max="${max}" step="${step}" value="${w[k]}" ${dis}></label>`;
  return `<h4>${esc(t('weather'))}</h4>
    <select data-w="mode" aria-label="${esc(t('weather'))}" ${dis}>${(['fixed', 'random', 'real'] as WeatherMode[]).map((m) => opt(m, t(`wMode_${m}`), p.weatherMode)).join('')}</select>
    ${p.weatherMode === 'random' ? `<p class="small">${esc(t('wRandomHelp'))}</p>` : `<p class="small">${esc(weatherText(w))}</p>`}
    ${p.weatherMode === 'fixed' ? `<div class="two">
      <label class="f">${esc(t('wPrecip'))}<select data-w="precip" ${dis}>${opt('none', t('wDry'), w.precip)}${opt('rain', t('wRain'), w.precip)}${opt('snow', t('wSnow'), w.precip)}</select></label>
      <label class="f">${esc(t('wIntensity'))}<select data-w="intensity" ${dis || (w.precip === 'none' ? 'disabled' : '')}>${[1, 2, 3].map((i) => opt(String(i), t(`wInt${i}` as Key), w.intensity)).join('')}</select></label>
      ${num('visibility', 'wVisM', 50, 50000, 50)}${num('temp', 'wTemp', -40, 40)}${num('wind', 'wWindS', 0, 40)}${num('windDir', 'wWindD', 0, 359, 5)}${num('snow', 'wSnowCm', 0, 150)}${num('cloud', 'wCloudP', 0, 100, 5)}</div>` : ''}
    ${p.weatherMode === 'real' ? `<button data-b="weather" ${dis}>${esc(t('wFetch'))}</button>
      <p class="small">${w.station ? `${esc(t('wStation'))}: ${esc(w.station)}. ` : ''}${esc(t('wSource'))} <a href="https://www.ilmateenistus.ee" target="_blank" rel="noopener">ilmateenistus.ee</a></p>` : ''}`;
}

// --- Keskkond kaardilt: maastiku osakaalud ja valge aeg arvutatakse, neid ei pea sisestama ---

let terKey = '', terText = '';
function terrainText(p: Plan): string {
  if (!p.area) return t('needArea');
  const key = p.area.terrain.rle.length + p.area.terrain.rle.slice(0, 60) + (p.area.ring?.join() ?? '') + lang();
  if (key !== terKey) {
    const d = areaTerrain(p.area).data.filter((c) => c !== Terrain.outside), n = Array<number>(10).fill(0);
    for (const c of d) n[c]++;
    const names: [number, Key][] = [[Terrain.open, 'tr_open'], [Terrain.forest, 'tr_forest'], [Terrain.swamp, 'tr_swamp'], [Terrain.bog, 'tr_bog'], [Terrain.water, 'tr_water'], [Terrain.town, 'tr_town']];
    // teed loetakse lageda maa hulka
    n[Terrain.open] += n.slice(Terrain.road, Terrain.track + 1).reduce((a, b) => a + b, 0);
    terText = names.filter(([c]) => n[c] / d.length >= 0.005).map(([c, k]) => `${t(k)} ${Math.round((100 * n[c]) / d.length)}%`).join(' · ');
    terKey = key;
  }
  return terText;
}
export type LightInput = Parameters<typeof lightAt>[0];
export function daylightText(sc: LightInput): string {
  const { rise, set } = sunTimes(sc);
  return rise === undefined || set === undefined ? t(lightAt({ ...sc, startMin: 0 }, 43200) > 0.5 ? 'allDay' : 'allNight') : `${t('daylight')} ${hhmm(rise)}–${hhmm(set)}`;
}
export const planLight = (p: Plan): LightInput => ({ startMin: p.startMin, month: p.month, date: p.date, bbox: p.area?.bbox ?? [25, 58.5, 25.5, 59] });

// --- Tekstiväljad: ülemuse kihi tekst on välja kohal lugemiseks ---

/** Välja nimi koos tähise ja selgitusega. */
const named = (k: BriefText, label: string) => `<label class="f">${codeHtml(textCode(k))}${esc(label)}${info(`bt.${k}`, label)}</label>`;
function field(p: Plan, k: BriefText, tr: Tiers, rows = 2) {
  const up = p.briefs[tr.read]?.text[k];
  return `${named(k, t(`bt_${k}`))}
    ${up ? `<blockquote><b>${esc(t(`tier_${tr.read}`))}</b>${esc(up)}</blockquote>` : ''}
    <textarea data-bt="${k}" rows="${rows}" aria-label="${esc(t(`bt_${k}`))}" ${tr.canEdit ? '' : 'disabled'}>${esc(p.briefs[tr.edit]?.text[k] ?? '')}</textarea>`;
}

// --- Punktid 0–2: keskkond, olukord ja kõrgema ülema tahe ---

export const textFields = (p: Plan, tr: Tiers, ...keys: BriefText[]) => keys.map((k) => field(p, k, tr)).join('');
const isMain = (k: BriefText) => (Object.values(POINT_TEXT) as BriefText[]).includes(k);
/** Punkti ühe väljana kirjutatud tekst on minu käsus näha siis, kui see on kõrgemalt antud või oma käsku kopeeritud. */
const inUse = (p: Plan, k: BriefText, tr: Tiers) => (tr.both ? BRIEF_TIERS : [tr.edit, tr.read]).some((x) => p.briefs[x]?.text[k]);
export const mainField = (p: Plan, id: MainPoint, tr: Tiers) => (inUse(p, POINT_TEXT[id], tr) ? field(p, POINT_TEXT[id], tr) : '');
/** Väljad, kuhu tekst tuleb lahenduskäigust: näha ainult siis, kui seal midagi on. */
export const filledFields = (p: Plan, tr: Tiers, ...keys: BriefText[]) => keys.filter((k) => inUse(p, k, tr)).map((k) => field(p, k, tr, 4)).join('');
const fields = (p: Plan, id: PointId, tr: Tiers) => (id in POINT_TEXT ? mainField(p, id as MainPoint, tr) : '') + ORDER_POINTS.find((x) => x.id === id)!.texts.filter((k) => !isMain(k)).map((k) => field(p, k, tr)).join('');
export const environmentHtml = (p: Plan, tr: Tiers) => `
  <h4>${esc(t('environment'))}</h4><p class="small">${esc(terrainText(p))}</p><p class="small">${esc(t('startTime'))} ${hhmm(p.startMin)} · ${esc(daylightText(planLight(p)))}</p><p class="small">${esc(skyText(planLight(p), 0))}</p>
  ${weatherForm(p, tr.canWeather)}
  ${fields(p, 'env', tr)}`;
/** Punktid, kus on ainult tekst: tagamine, side ja koordineerimised. */
export const pointHtml = (p: Plan, id: 'sup' | 'sig' | 'coo', tr: Tiers) => fields(p, id, tr);
/** D2: ülema tahe tuleb osast B2 iseenesest ja mängija lisab ainult oma ülesande. Täpsemad väljad on näha siis, kui neis on teksti; kopeeritud või ise kirjutatud tahe asendab B2 oma. */
export function intentHtml(p: Plan, tr: Tiers, higher: Brief | undefined, by = ''): string {
  const other = (tr.edit.slice(0, -1) + (tr.edit.endsWith('b') ? 'r' : 'b')) as BriefTier, mine = tr.both ? [tr.edit, other] : [tr.edit];
  const own = p.briefs[tr.edit]?.text, x = ORDER_POINTS.find((y) => y.id === 'up')!.texts.filter((k) => k !== 'mission');
  // sama kihi käsk (mängu juht kirjutab ülema käsku ise) on kohe väljana olemas
  const above = own?.pUp || higher === p.briefs[tr.edit] ? '' : x.filter((k) => higher?.text[k]).map((k) => esc(higher!.text[k]).replace(/\n/g, '<br>')).join('<br>');
  return `${above ? `<blockquote class="b2"><b>${codeHtml('B2')}${esc(by || t('sec_ordUp'))}</b>${above}</blockquote>` : ''}${x.filter((k) => mine.some((y) => p.briefs[y]?.text[k])).map((k) => field(p, k, tr)).join('')}${textFields(p, tr, 'mission')}`;
}
/** Kõrgema ülema käsk menüüs: kust tekst tuleb, kas seda tohib kirjutada ja kuhu kirjutatu läheb. */
export interface Higher { brief?: Brief; /** Mängija ise kirjutatud käsu märge; puudub, kui käsu andis mängu juht. */ self?: string; can: boolean; tier: BriefTier; /** Kirjutatakse poole enda kihti, sest ülema kiht on ühises mängus mängu juhi oma. */ inOwn: boolean }
/** Mängija tohib ülema käsu ise kirjutada seni, kuni mängu juht seda andnud ei ole. */
export function higherOf(p: Plan, own: Side, tr: Tiers, solo: boolean): Higher {
  const adm: BriefTier = own === 'b' ? 'ab' : 'ar';
  if (solo || tr.edit === adm) { const brief = p.briefs[adm]; return { brief, ...(brief?.by !== undefined && !briefEmpty(brief) ? { self: brief.by } : {}), can: tr.canEdit, tier: adm, inOwn: false }; }
  const open = briefEmpty(p.briefs[adm]);
  // ülem on ise mängus: tema käsk tuleb siia iseenesest ja mängija seda tema eest ei kirjuta
  return { ...higherBrief(p.briefs, own), can: tr.canEdit && open && !p.op?.boss, tier: open ? own : adm, inOwn: open };
}
const quote = (v: string) => `<blockquote>${esc(v).replace(/\n/g, '<br>')}</blockquote>`;
const higherArea = (h: Higher, k: BriefText, rows: number, label: string, ph = '') =>
  `<textarea data-bt="${k}" data-tier="${h.tier}"${h.inOwn ? ' data-up="1"' : ''} rows="${rows}" maxlength="${briefMax(k)}" aria-label="${esc(label)}" placeholder="${esc(ph)}">${esc(h.brief?.text[k] ?? '')}</textarea>`;
/** Käsk vaba tekstina ühes väljas: kõrgema ülema käsk või WARNO ja minu käsk. `solo` = enda plaan, kus mõlemad tohib ise kirjutada. */
export function orderTextHtml(p: Plan, h: Higher, own: Side, tr: Tiers, solo: boolean, name: (id: string) => string = () => '–'): { higher: string; own: string } {
  const none = `<p class="small">${esc(t('ordNone'))}</p>`, v = h.brief?.text.order, mine = p.briefs[own]?.text.order ?? '';
  // mängu juht andis käsu hiljem: mängija enda kirjutatu jääb selle alla lugemiseks alles
  const was = !solo && tr.edit === own && !h.inOwn ? p.briefs[own]?.up : undefined;
  const old = was ? `<details class="ut"><summary>${esc(t('byGiven'))} ${esc(was.by)}</summary>${BRIEF_TEXTS.filter((k) => was.text[k]).map((k) => `<label class="f">${esc(t(`bt_${k}`))}</label>${quote(was.text[k]!)}`).join('')}</details>` : '';
  // otsese ülema käsk on ees, mängu juhi oma jääb selle alla
  const lead = tr.edit === own && p.op?.given && p.op.lead && !briefEmpty(p.op.lead) ? `<details class="ut"><summary>${esc(t('byLeadWas'))}</summary>${briefReadHtml([[h.tier, p.op.lead]], name)}</details>` : '';
  const wait = tr.edit === own && h.inOwn && p.op?.boss ? `<p class="byline self"><span>${esc(t('byWait').replace('{n}', p.op.boss))}</span></p>` : '';
  return {
    higher: wait + (h.can ? higherArea(h, 'order', 5, t('ordHigher'), t('ordHigherPh')) : v ? quote(v) : briefEmpty(h.brief) && !wait ? none : '') + old + lead,
    own: tr.canEdit && (solo || tr.edit === own) ? `<textarea data-bt="order" data-tier="${own}" rows="10" aria-label="${esc(t('ordOwn'))}" placeholder="${esc(t('ordOwnPh'))}">${esc(mine)}</textarea>` : mine ? quote(mine) : none,
  };
}
/** Kõrgema ülema käsu üks punkt (B0–B5): üks tekstiväli. Varem täpsematele väljadele kirjutatud tekst jääb selle alla näha. */
export function higherPointHtml(id: MainPoint, h: Higher, name: (id: string) => string): string {
  const b = h.brief, main = POINT_TEXT[id], x = ORDER_POINTS.find((y) => y.id === id)!, title = t(`bt_${main}`);
  const more = ([...x.texts, ...(id === 'bat' ? ['firePlan', 'dronePlan', 'coord'] : [])] as BriefText[]).filter((k) => k !== main && b?.text[k]).map((k) => `<label class="f">${esc(t(`bt_${k}`))}</label>${h.can ? higherArea(h, k, 2, t(`bt_${k}`)) : quote(b!.text[k]!)}`).join('');
  // ülesanded, Timeline ja tuletoetus kuuluvad lahinguplaani juurde; siin on need lugemiseks
  const lists = id === 'bat' && b && (b.tasks.length || b.fires.length || b.timeline.length || b.drones?.length) ? briefReadHtml([[h.tier, { ...b, text: {} }]], name) : '';
  const body = (h.can ? higherArea(h, main, 4, title) : b?.text[main] ? quote(b.text[main]!) : '') + (more && `<div class="old">${more}</div>`) + lists;
  return body || `<p class="small">${esc(t('ordNone'))}</p>`;
}

// --- Punkt 3: lahinguplaan ja ülesanded üksuste kaupa ---

export interface UnitName { id: string; name: string; type?: string; pos: LngLat }
export const sideUnits = (p: Plan, side: Side): UnitName[] => gameUnits(p).filter(({ f }) => (f.aff === 'F') === (side === 'b'))
  .map(({ f, type }) => ({ id: f.id, name: [f.designation, t(`ut_${type}`)].filter(Boolean).join(' '), type, pos: f.pos }));

export function tasksHtml(p: Plan, tr: Tiers, units: UnitName[]) {
  const dis = tr.canEdit ? '' : 'disabled', mine = p.briefs[tr.edit]?.tasks ?? [], up = p.briefs[tr.read]?.tasks ?? [];
  const line = (u: UnitName) => {
    const x = mine.find((k) => k.unit === u.id), a = up.find((k) => k.unit === u.id);
    const inp = (k: 'what' | 'with' | 'why' | 'end') => `<label class="f">${esc(t(`task_${k}`))}<input data-ut="${esc(u.id)}" data-tier="${tr.edit}" data-k="${k}" value="${esc(x?.[k] ?? '')}" ${dis}></label>`;
    return `<details class="ut"><summary><b>${esc(u.name)}</b> <span>${esc(x?.what || a?.what || '–')}</span></summary>
      ${a ? `<blockquote><b>${esc(t(`tier_${tr.read}`))}</b>${esc(taskLine(a))}</blockquote>` : ''}${inp('what')}${inp('with')}${inp('why')}${inp('end')}</details>`;
  };
  return units.length ? units.map(line).join('') : `<p class="small">${esc(t('noOwnUnits'))}</p>`;
}
const taskLine = (x: { what: string; with: string; why: string; end: string }) =>
  [x.what, x.with && `${t('task_with')}: ${x.with}`, x.why && `${t('task_why')}: ${x.why}`, x.end && `${t('task_end')}: ${x.end}`].filter(Boolean).join('. ');

// --- Punkt 3.1: Timeline’i tegevused, etapijooned joonistatakse kaardile ---

export function coordinationHtml(p: Plan, tr: Tiers) {
  const dis = tr.canEdit ? '' : 'disabled', items = [...(p.briefs[tr.edit]?.timeline ?? [])].sort((a, b) => a.start - b.start), up = p.briefs[tr.read]?.timeline ?? [];
  return `<h4>${esc(t('timeline'))}</h4>
    ${up.length ? `<blockquote><b>${esc(t(`tier_${tr.read}`))}</b>${up.map((x) => `<div>${hhmm(x.start)}–${hhmm(x.end)} ${esc(x.text)}</div>`).join('')}</blockquote>` : ''}
    ${items.map((x) => `<div class="card"><div class="row"><input type="time" data-tl="${esc(x.id)}" data-k="start" value="${hhmm(x.start)}" aria-label="${esc(t('tlStart'))}" ${dis}>
      <input type="time" data-tl="${esc(x.id)}" data-k="end" value="${hhmm(x.end)}" aria-label="${esc(t('tlEnd'))}" ${dis}><button data-b="tlDel" data-id="${esc(x.id)}" aria-label="${esc(t('del'))}" ${dis}>✕</button></div>
      <input data-tl="${esc(x.id)}" data-k="text" value="${esc(x.text)}" placeholder="${esc(t('tlText'))}" ${dis}>
      <input data-tl="${esc(x.id)}" data-k="who" value="${esc(x.who)}" placeholder="${esc(t('tlWho'))}" ${dis}>
      <label class="chk"><input type="checkbox" data-tl="${esc(x.id)}" data-k="indirect" ${x.indirect ? 'checked' : ''} ${dis}> ${esc(t('tlIndirect'))}</label></div>`).join('')}
    <button data-b="tlAdd" ${dis}>+ ${esc(t('tlAdd'))}</button>`;
}

// --- Punkt 3.2: tuletoetus: päästik, kes, kus, millega, mida, miks ja lõppeesmärk ---

export const triggerText = (f: FireTask, startMin: number) => (f.trigger.kind === 'time' ? `${t('trig_time')} ${hhmm(startMin + f.trigger.at)}`
  : f.trigger.kind === 'enemy' ? t('trigEnemy').replace('{r}', String(f.trigger.r)) : t('trig_manual'));

const metres = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110540);

export function firesHtml(p: Plan, tr: Tiers, units: UnitName[], placing: string | null, sel: string | null = null) {
  const dis = tr.canEdit ? '' : 'disabled', list = p.briefs[tr.edit]?.fires ?? [], up = p.briefs[tr.read]?.fires ?? [];
  const mortars = units.filter((u) => u.type && UNITS[u.type as 'mor'].indirect);
  const card = (f: FireTask) => {
    const id = esc(f.id), g = f.trigger, u = units.find((x) => x.id === f.unit), spec = u?.type ? specOf(p, u.type as 'mor') : null;
    const d = u ? metres(u.pos, f.to) : 0, bad = !u ? t('fireNoUnit') : spec && (d > spec.range || d < spec.minRange) ? t('fireRange').replace('{d}', String(Math.round(d / 10) * 10)).replace('{a}', String(spec.minRange)).replace('{b}', String(spec.range)) : '';
    const text = (k: 'what' | 'on' | 'why' | 'end', label: Key) => `<label class="f">${esc(t(label))}<input data-ft="${id}" data-k="${k}" value="${esc(f[k] ?? '')}" ${dis}></label>`;
    return `<div class="card${f.id === sel ? ' cur' : ''}" id="ft-${id}"><div class="row"><input data-ft="${id}" data-k="name" value="${esc(f.name)}" aria-label="${esc(t('label'))}" ${dis}><button data-b="ftDel" data-id="${id}" aria-label="${esc(t('del'))}" ${dis}>✕</button></div>
      <label class="f">${esc(t('fTrigger'))}<select data-ft="${id}" data-k="kind" ${dis}>${(['time', 'enemy', 'manual'] as const).map((k) => opt(k, t(`trig_${k}`), g.kind)).join('')}</select></label>
      ${g.kind === 'time' ? `<label class="f">${esc(t('fAt'))}<input type="time" data-ft="${id}" data-k="at" value="${hhmm(p.startMin + g.at)}" ${dis}></label>` : ''}
      ${g.kind === 'enemy' ? `<label class="f">${esc(t('fRadius'))}<input type="number" min="25" max="2000" step="25" data-ft="${id}" data-k="r" value="${g.r}" ${dis}></label>` : ''}
      <label class="f">${esc(t('fWho'))}<select data-ft="${id}" data-k="unit" ${dis}><option value="">–</option>${mortars.map((m) => opt(m.id, m.name, f.unit)).join('')}</select></label>
      <button data-b="ftPlace" data-id="${id}" class="${placing === f.id ? 'on' : ''}" ${dis}>${esc(t(placing === f.id ? 'fPlaceNow' : 'fPlace'))}</button>
      <div class="two"><label class="f">${esc(t('fWith'))}<select data-ft="${id}" data-k="shell" ${dis}>${opt('he', t('shellHe'), f.shell)}${opt('air', t('shellAir'), f.shell)}${opt('smoke', t('smoke'), f.shell)}</select></label>
      <label class="f">${esc(t('fRounds'))}<input type="number" min="1" max="20" data-ft="${id}" data-k="rounds" value="${f.rounds}" ${dis}></label></div>
      ${text('what', 'fWhat')}${text('on', 'fOn')}${text('why', 'fWhy')}${text('end', 'fEnd')}${bad ? `<p class="warnp">${esc(bad)}</p>` : ''}</div>`;
  };
  return `<p class="small">${esc(t('firesHelp'))}</p>
    ${up.length ? `<blockquote><b>${esc(t(`tier_${tr.read}`))}</b>${up.map((f) => `<div>${esc(f.name)}: ${esc(triggerText(f, p.startMin))}, ${esc(f.what)}</div>`).join('')}</blockquote>` : ''}
    ${mortars.length ? '' : `<p class="warnp">${esc(t('noMortar'))}</p>`}${list.map(card).join('')}
    <button data-b="ftAdd" class="${placing === 'new' ? 'on' : ''}" ${dis || (mortars.length ? '' : 'disabled')}>+ ${esc(t(placing === 'new' ? 'fPlaceNow' : 'ftAdd'))}</button>`;
}

export const newFire = (p: Plan, tier: BriefTier, unit: string, to: LngLat): FireTask => ({
  id: uid(), name: `T${1 + Math.max(0, ...Object.values(p.briefs).flatMap((b) => b.fires).map((f) => +(/^T(\d+)$/.exec(f.name)?.[1] ?? 0)))}`,
  unit, to, shell: 'he', rounds: 6, trigger: { kind: 'manual' }, what: '', why: '', end: '',
});

// --- Kopeerimise nupud: kogu käsk või üks punkt oma plaani või lõikelauale, kust saab selle kleepida ka teise plaani ---

export interface CopyBar { mine: boolean; copy: boolean; paste: boolean }
export const copyBarHtml = (id: PointId | 'all', c: CopyBar, other?: CopyBar) => {
  // kogu käsu minu plaani viib nupp „Emuleeri“ (Markko 2026-12-31)
  const b = (act: 'mine' | 'copy' | 'paste', label: Key) => (c[act] || other?.[act] ? `<button data-cp="${act}" data-pt="${id}" ${c[act] ? '' : 'disabled'}>${esc(t(label))}</button>` : '');
  const s = (id === 'all' ? '' : b('mine', 'cpMine')) + b('copy', id === 'all' ? 'cpAll' : 'cpCopy') + b('paste', id === 'all' ? 'cpPasteAll' : 'cpPaste');
  return s && `<div class="cpbar">${s}</div>`;
};
/** Minu käsu (D) ülaosa nupud: B ja C siia kopeerida ja kogu käsk ühel lehel. Nupud on alati oma kohal ja hallid, kui neil midagi teha ei ole. */
export const ownBarHtml = (emulate: boolean, page: boolean) => `<div class="cpbar"><button data-emu title="${esc(t('emuH'))}" ${emulate ? '' : 'disabled'}>${esc(t('emu'))}</button><button data-page ${page ? '' : 'disabled'}>${esc(t('opBtn'))}</button></div>`;
export const pts = (id: PointId | 'all') => (id === 'all' ? 'all' as const : [id]);
export const hasPoint = (b: Brief | undefined, id: PointId | 'all') => pointFilled(b, pts(id));

// --- Lahenduskäik: mängija enda vastus kõrgema üksuse käsule. Seda näeb oma pool ja admin, vastane mitte ---

/** Ainult tekst: kaarditööriistad on minu käsu (D) ridade all (Markko 2026-12-31). */
export function solutionHtml(p: Plan, own: BriefTier, tr: Tiers, can: boolean, units: UnitName[]): { make: string; tell: string } {
  const box = (k: BriefText, rows: number, label = t(`bt_${k}`)) => `${named(k, label)}
    <textarea data-bt="${k}" data-tier="${own}" rows="${rows}" aria-label="${esc(label)}" ${can ? '' : 'disabled'}>${esc(p.briefs[own]?.text[k] ?? '')}</textarea>`;
  const tasks = `<h4>${codeHtml('C1.4')}${esc(t('solveTasks'))}</h4>${tasksHtml(p, { ...tr, edit: own, read: own === 'b' ? 'ab' : 'ar', canEdit: can }, units)}`;
  return { make: SOLVE_MAKE.map((k) => `${k === 'sPos' ? tasks : ''}${box(k, 2)}`).join(''),
    tell: `<p class="small">${esc(t('solveTellHelp'))}</p>${SOLVE_TELL.map((k, i) => (i < 5 ? box(k, 1, `${t('solveNo')} ${i + 1}`) : box(k, 2))).join('')}` };
}

// --- Vormi muudatused plaani: tagastab, kas väli kuulus käsule ---

const minutes = (v: string) => { const [h, m] = v.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
/** Kellaaeg enne mängu algust tähendab järgmist päeva. */
const dayMin = (p: Plan, m: number) => (m < p.startMin ? m + 1440 : m);
export const briefOf = (p: Plan, k: BriefTier): Brief => (p.briefs[k] ??= emptyBrief());

/** `by`: mängija ülema märge (higher.ts), tühi, kui ülemat ei ole; mängu juhil puudub. */
export function applyField(el: HTMLInputElement, cur: BriefTier, change: (fn: (p: Plan) => void) => void, by?: string): boolean {
  const d = el.dataset, v = el.value;
  // kõrgema ja enda üksuse käsu väljad on korraga ees, seega ütleb väli ise, kumba ta kuulub
  const tier = BRIEF_TIERS.includes(d.tier as BriefTier) ? d.tier as BriefTier : cur;
  if (d.bt && (BRIEF_TEXTS as readonly string[]).includes(d.bt)) change((p) => {
    const b = briefOf(p, tier), k = d.bt as BriefText, text = v.slice(0, briefMax(k));
    // ülema käsk, mille mängija ise kirjutas, saab tema ülema märke; mängu juhi muudetud käsk on jälle mängu juhi oma
    if (d.up) {
      const up = { by: by ?? '', text: { ...b.up?.text, [k]: text } };
      if (Object.values(up.text).some(Boolean)) b.up = up; else delete b.up;
      return;
    }
    b.text[k] = text;
    if (tier.startsWith('a')) { if (by === undefined) delete b.by; else b.by = by; }
  });
  else if (d.w === 'mode') change((p) => { p.weatherMode = v as WeatherMode; });
  else if (d.w) change((p) => {
    if (d.w === 'precip') p.weather = { ...p.weather, precip: v as Weather['precip'], intensity: v === 'none' ? 0 : p.weather.intensity || 1 };
    else if (Number.isFinite(+v)) p.weather = { ...p.weather, [d.w!]: Math.max(+(el.min || 1), Math.min(+(el.max || 3), +v)) };
    p.weather = parseWeather(p.weather);
    delete p.weather.station;
  });
  else if (d.ut) change((p) => {
    const b = briefOf(p, tier);
    let x = b.tasks.find((k) => k.unit === d.ut);
    if (!x) b.tasks.push(x = { unit: d.ut!, what: '', with: '', why: '', end: '' });
    x[d.k as 'what'] = v.slice(0, 500);
    b.tasks = b.tasks.filter((k) => k.what || k.with || k.why || k.end);
  });
  else if (d.tl) change((p) => {
    const x = briefOf(p, tier).timeline.find((k) => k.id === d.tl) as TimelineItem | undefined;
    if (!x) return;
    if (d.k === 'indirect') x.indirect = el.checked;
    else if (d.k === 'text' || d.k === 'who') x[d.k] = v.slice(0, 200);
    else {
      const m = minutes(v);
      if (m === null) return;
      const len = x.end - x.start;
      if (d.k === 'start') { x.start = dayMin(p, m); x.end = x.start + len; } else { x.end = m; while (x.end < x.start) x.end += 1440; }
    }
  });
  else if (d.dr) change((p) => {
    const x = briefOf(p, tier).drones?.find((k) => k.id === d.dr);
    if (x && (DRONE_FIELDS as readonly string[]).includes(d.k!)) x[d.k as 'pos'] = v.slice(0, 300);
  });
  else if (d.ft) change((p) => {
    const f = briefOf(p, tier).fires.find((k) => k.id === d.ft);
    if (!f) return;
    if (d.k === 'kind') f.trigger = v === 'time' ? { kind: 'time', at: 5 } : v === 'enemy' ? { kind: 'enemy', r: 150 } : { kind: 'manual' };
    else if (d.k === 'at') { const m = minutes(v); if (m !== null) f.trigger = { kind: 'time', at: Math.min(1440, dayMin(p, m) - p.startMin) }; }
    else if (d.k === 'r') f.trigger = { kind: 'enemy', r: Math.max(25, Math.min(2000, +v || 150)) };
    else if (d.k === 'rounds') f.rounds = Math.max(1, Math.min(20, Math.round(+v || 6)));
    else if (d.k === 'shell') f.shell = parseShell(v);
    else f[d.k as 'name'] = v.slice(0, 300);
  });
  else return false;
  return true;
}

/** Nupud, mis lisavad või kustutavad käsu osi. */
export function applyButton(b: string, id: string, tier: BriefTier, change: (fn: (p: Plan) => void) => void) {
  if (b === 'tlAdd') change((p) => { const l = briefOf(p, tier).timeline, s = l.length ? Math.max(...l.map((x) => x.end)) : p.startMin; l.push({ id: uid(), start: s, end: s + 15, text: '', who: '', indirect: false }); });
  if (b === 'tlDel') change((p) => { const x = briefOf(p, tier); x.timeline = x.timeline.filter((k) => k.id !== id); });
  if (b === 'drAdd') change((p) => { (briefOf(p, tier).drones ??= []).push({ id: uid(), kind: id === 'isr' ? 'isr' : 'fpv', ...Object.fromEntries(DRONE_FIELDS.map((k) => [k, ''])) as Record<DroneField, string> }); });
  if (b === 'drDel') change((p) => { const x = briefOf(p, tier); x.drones = x.drones?.filter((k) => k.id !== id); });
  if (b === 'ftDel') change((p) => { const x = briefOf(p, tier); x.fires = x.fires.filter((k) => k.id !== id); });
}

// --- Mängu ajal: käsk lugemiseks ---

export function briefReadHtml(briefs: [BriefTier, Brief | undefined][], name: (id: string) => string): string {
  const out = briefs.filter(([, b]) => b).map(([k, b]) => {
    const texts = (keys: readonly BriefText[], from = b!.text) => keys.filter((x) => from[x]).map((x) => `<p>${isMain(x) ? '' : `<b>${esc(t(`bt_${x}`))}</b><br>`}${esc(from[x]).replace(/\n/g, '<br>')}</p>`).join('');
    const part = (title: string, body: string) => (body ? `<h5>${esc(title)}</h5>${body}` : '');
    // sama järjekord mis planeerimisel: kõrgema ülema käsk, lahenduskäik, minu käsk
    const body = part(t('sec_sol'), texts([...SOLVE_MAKE, ...SOLVE_TELL])) + texts(['order']) + ORDER_POINTS.map((x) => part(t(`sec_${x.id}`), texts(x.texts)
      + ('tasks' in x ? b!.tasks.map((y) => `<p><b>${esc(name(y.unit))}</b><br>${esc(taskLine(y))}</p>`).join('') : '')
      + ('fires' in x ? (b!.drones ?? []).map((d) => `<p><b>${d.kind.toUpperCase()}</b><br>${DRONE_FIELDS.filter((k) => d[k]).map((k) => `${esc(t(`dr_${k}`))}: ${esc(d[k])}`).join('<br>')}</p>`).join('') : '')
      + ('timeline' in x ? b!.timeline.map((y) => `<p>${hhmm(y.start)}–${hhmm(y.end)} ${esc(y.text)}${y.who ? ` (${esc(y.who)})` : ''}</p>`).join('') : ''))).join('');
    const mark = (by: string) => `<p class="byline self">${by ? `<b class="bytag">${esc(by)}</b>` : ''}<span>${esc(t('bySelf'))}</span></p>`;
    const higher = b!.up ? `<h4>${esc(t('ordHigher'))}</h4>${mark(b!.up.by)}${texts(BRIEF_TEXTS.filter((x) => b!.up!.text[x]), b!.up.text)}` : '';
    return higher + (body ? `<h4>${esc(t(`tier_${k}`))}</h4>${b!.by === undefined ? '' : mark(b!.by)}${body}` : '');
  }).join('');
  return out || `<p class="small">${esc(t('noBrief'))}</p>`;
}
export const clockOf = (sc: { startMin?: number }, sec: number) => hhmm(clockMin(sc, sec));

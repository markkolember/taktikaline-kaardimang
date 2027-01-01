/**
 * KIHT: FRONTEND. Admini osa mängu ajal: kuidas mängijad näevad ja kuidas admin ise näeb, korrektuurid pausi ajal ja hetkeseisu
 * salvestamine. Siin on ainult vormide sisu; õigusi ja väärtusi kontrollib server (apps/server/src/rooms.ts), salvestatud
 * olukorrad on andmebaasi tabelis snaps.
 */
import { VISIONS, type Eye, type Side, type UnitView, type Vision } from '@tkm/engine';
import { t, type Key } from './i18n';

type Esc = (s: unknown) => string;

// --- Nähtavuse valik: sama loend mängijate ja admini enda vaate jaoks ---

const visionOptions = (cur: Vision, esc: Esc, own = false) => VISIONS.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(t((own ? `eye_${k}` : `vis_${k}`) as Key))}</option>`).join('');
export const visionSelect = (id: string, cur: Vision, esc: Esc, dis = '') => `<select id="${id}" ${dis}>${visionOptions(cur, esc)}</select><p class="small">${esc(t(`visH_${cur}`))}</p>`;
export const visionHtml = (vision: Vision, eye: Eye, pickSide: boolean, esc: Esc) => `<label for="gVision">${esc(t('visTitle'))}</label>${visionSelect('gVision', vision, esc)}
    ${eyeHtml(eye, pickSide, esc)}`;
/** Ainult enda vaade, mängijaid see ei mõjuta: admini ja vaatleja oma. */
export function eyeHtml(eye: Eye, pickSide: boolean, esc: Esc, title: Key = 'eyeTitle'): string {
  const side = (s: Side) => `<button data-eyes="${s}" class="p-${s}${eye.side === s ? ' on' : ''}" aria-pressed="${eye.side === s}">${esc(t(s === 'b' ? 'eyeB' : 'eyeR'))}</button>`;
  return `<label for="gEye">${esc(t(title))}</label><select id="gEye">${visionOptions(eye.vision, esc, true)}</select>
    ${pickSide && eye.vision !== 'all' ? `<div class="row side2 eyes">${side('b')}${side('r')}</div>` : ''}`;
}

// --- Korrektuurid: peata mäng, paranda üksust, jätka mängu ---

export function fixHtml(o: { paused: boolean; on: boolean; unit?: UnitView; host: boolean }, esc: Esc): string {
  if (!o.paused) return `<h4>${esc(t('fixTitle'))}</h4><button data-ad="stop">${esc(t('fixStop'))}</button>`;
  const u = o.unit, num = (id: string, label: Key, v: number, min: number) => `<label class="f">${esc(t(label))}<input type="number" id="${id}" min="${min}" max="100" value="${Math.round(v)}"></label>`;
  return `<h4>${esc(t('fixTitle'))}</h4>
    ${o.on ? `<p class="small">${esc(t('fixHelp'))}</p>${u ? `<div class="card"><b>${esc(u.name || t(`ut_${u.type}`))}</b>
      <div class="two">${num('fixHp', 'fixHp', u.hp, 1)}${num('fixAmmo', 'ammo', u.ammo ?? 100, 0)}</div>
      <div class="col"><button data-ad="save">${esc(t('fixSave'))}</button><button data-ad="out">${esc(t('fixOut'))}</button></div></div>` : ''}` : `<button data-ad="fix">${esc(t('fixStart'))}</button>`}
    <button data-ad="go" class="on">${esc(t('fixGo'))}</button>`;
}

// --- Hetkeseis nimega andmebaasi ---

export const snapHtml = (esc: Esc) => `<h4>${esc(t('snapTitle'))}</h4><p class="small">${esc(t('snapHelp'))}</p>
  <div class="row"><input id="snapName" maxlength="80" placeholder="${esc(t('snapName'))}" aria-label="${esc(t('snapName'))}"><button data-ad="snap" style="flex:none;width:auto">${esc(t('saveBtn'))}</button></div>`;

export interface Snap { id: number; name: string; minutes: number; at: number; by: string; tom: boolean }
/** Salvestatud olukorrad mängude aknas ja juhend, mida kuidas salvestada ning taasesitada. */
export const snapsHtml = (list: Snap[], when: (ms: number) => string, busy: boolean, esc: Esc) => `<h3>${esc(t('snaps'))}</h3>
  ${list.map((s) => `<div class="card game"><b>${esc(s.name)}</b> ${s.tom ? '<span class="tag">TOM</span> ' : ''}<span class="small">${esc(when(s.at))} · ${s.minutes} ${esc(t('resMin'))}${s.by ? ` · ${esc(s.by)}` : ''}</span>
    <div class="acts"><button data-so="${s.id}" class="on" ${busy ? 'disabled' : ''}>${esc(t('snapOpen'))}</button><button data-sd="${s.id}">${esc(t('del'))}</button></div></div>`).join('') || `<p class="small">${esc(t('snapEmpty'))}</p>`}
  <details class="card"><summary><b>${esc(t('saveHow'))}</b></summary><ul class="how">${(['saveHow1', 'saveHow2', 'saveHow3', 'saveHow4'] as Key[]).map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul></details>`;

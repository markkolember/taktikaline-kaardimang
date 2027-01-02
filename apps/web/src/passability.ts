/**
 * KIHT: FRONTEND. Maastiku läbitavus (Z8): värv ütleb, kas valitud liikuja saab läbi, muster ütleb, mis maastik see on.
 * Aken kaardil on korraga legend ja lüliti: kes liigub, millised liigid on näha ja mis on kursori või klõpsu kohas.
 * Värvid ja kiirused tulevad mootorist (passage.ts), seega samast kohast, mille järgi üksused mängus liiguvad.
 */
import { GROUNDS, GROUND_KEYS, Terrain, UNITS, UNIT_TYPES, groundOf, isRoad, passageOn, terrainAt, toLocal, type BBox, type Ground, type Passage, type TerrainGrid, type UnitType } from '@tkm/engine';
import './passability.css';
import { info } from './help';
import { t, type Key } from './i18n';

/** Kasutaja valik: kiht sees, kes liigub, kas järgida kaardil valitud üksust, nähtavad liigid, aken lahti. */
export interface PassState { on: boolean; who: UnitType; sel: boolean; kinds: Ground[]; open: boolean }
export const PASS_DEFAULT: PassState = { on: false, who: 'inf', sel: false, kinds: ['road', 'water', 'forest', 'wet'], open: true };
/** Kontrollib salvestatud valikut. */
export function parsePass(raw: any): PassState {
  const d = PASS_DEFAULT;
  return {
    on: raw?.on === true, who: UNIT_TYPES.includes(raw?.who) ? raw.who : d.who, sel: raw?.sel === true,
    kinds: Array.isArray(raw?.kinds) ? GROUND_KEYS.filter((k) => raw.kinds.includes(k)) : [...d.kinds], open: raw?.open !== false,
  };
}

/** Peamised liikujad nuppudena; ülejäänud on rippmenüüs. */
const MOVERS: [UnitType, Key][] = [['inf', 'pa_foot'], ['pasi', 'pa_wheel'], ['cv90', 'pa_track'], ['sisu', 'pa_truck']];
const CLASS_KEY: Record<number, Key> = {
  [Terrain.open]: 'tr_open', [Terrain.forest]: 'tr_forest', [Terrain.swamp]: 'tr_swamp', [Terrain.bog]: 'tr_bog', [Terrain.water]: 'pa_water', [Terrain.town]: 'tr_town',
  [Terrain.road]: 'pa_road', [Terrain.smallRoad]: 'pa_small', [Terrain.gravel]: 'pa_gravel', [Terrain.track]: 'pa_trackroad',
};
export const LEVEL_RGB: Record<Passage, [number, number, number]> = { ok: [38, 166, 80], slow: [250, 190, 20], no: [220, 40, 30] };

// --- Muster: iga liik on äratuntav ka siis, kui värv on sama ---

type Rgb = [number, number, number];
const INK: Record<number, Rgb> = {
  [Terrain.water]: [8, 60, 190], [Terrain.forest]: [5, 70, 30], [Terrain.swamp]: [90, 25, 120], [Terrain.bog]: [105, 60, 10], [Terrain.town]: [60, 60, 60],
};
/** Kas mustri joon läbib pikslit. Mustrid jooksevad üle lahtrite, et suur ala oleks ühtlane. */
function inked(cls: number, x: number, y: number): boolean {
  if (cls === Terrain.water) return (y + Math.round(1.5 * Math.sin((x * Math.PI) / 6)) + 2) % 8 < 2; // lained
  if (cls === Terrain.forest) { const row = Math.floor(y / 9), u = (x + (row % 2) * 6) % 12, v = y % 9; return v > 0 && v < 7 && Math.abs(u - 5.5) <= v / 2; } // kuused
  if (cls === Terrain.swamp) { const row = Math.floor(y / 6); return y % 6 < 2 && (x + (row % 2) * 8) % 16 < 10; } // katkendlikud rõhtjooned nagu topokaardil
  if (cls === Terrain.bog) { const row = Math.floor(y / 9), u = (x + (row % 2) * 7) % 14, v = y % 9; return (v === 7 && u < 11) || (v > 1 && v < 7 && (u === 5 || (v > 3 && (u === 2 || u === 8)))); } // turbatutid joone peal
  if (cls === Terrain.town) return x % 8 < 1 || y % 8 < 1; // ruudud
  return false;
}
/** Tee äär on tume, et tee paistaks iga tausta peal: suur ja väike tee pidevana, kruusatee ja metsarada katkendlikuna. */
const edged = (cls: number, x: number, y: number) => cls === Terrain.road || cls === Terrain.smallRoad || (x + y) % (cls === Terrain.gravel ? 8 : 12) < (cls === Terrain.gravel ? 5 : 4);

/** Pildi pikslid: `scale` pikslit lahtri kohta. Peidetud liigid on läbipaistvad. */
export function passPixels(g: TerrainGrid, type: UnitType, kinds: readonly Ground[], scale = 5) {
  const width = g.w * scale, height = g.h * scale, data = new Uint8ClampedArray(width * height * 4);
  const fill = Array.from({ length: 256 }, (_, c) => (c !== Terrain.outside && kinds.includes(groundOf(c)) ? LEVEL_RGB[passageOn(g, type, c).level] : null));
  const road = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= g.w || cy >= g.h || isRoad(g.data[cy * g.w + cx]);
  for (let cy = 0; cy < g.h; cy++) for (let cx = 0; cx < g.w; cx++) {
    const cls = g.data[cy * g.w + cx], c = fill[cls];
    if (!c) continue;
    const r = isRoad(cls), up = r && !road(cx, cy - 1), down = r && !road(cx, cy + 1), left = r && !road(cx - 1, cy), right = r && !road(cx + 1, cy);
    for (let v = 0; v < scale; v++) for (let u = 0; u < scale; u++) {
      const x = cx * scale + u, y = cy * scale + v, i = (y * width + x) * 4;
      const dark = r && ((up && v === 0) || (down && v === scale - 1) || (left && u === 0) || (right && u === scale - 1)) && edged(cls, x, y);
      const ink = dark ? [20, 20, 20] : !r && inked(cls, x, y) ? INK[cls] : null, p = ink ?? c;
      data[i] = p[0]; data[i + 1] = p[1]; data[i + 2] = p[2]; data[i + 3] = ink ? 225 : r ? 240 : 120;
    }
  }
  return { width, height, data };
}
function canvasOf(px: ReturnType<typeof passPixels>): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px.width; c.height = px.height;
  c.getContext('2d')!.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
  return c;
}
/** Suurel alal on lahtri kohta vähem piksleid, et pilt telefonis mällu mahuks. */
export const passCanvas = (g: TerrainGrid, type: UnitType, kinds: readonly Ground[]) => canvasOf(passPixels(g, type, kinds, Math.max(4, Math.min(8, Math.floor(2400 / Math.max(g.w, g.h))))));

/** Legendi näidis: sama joonistus mis kaardil, väike tükk ühest klassist (teel riba keset tühja). */
function swatch(g: TerrainGrid, type: UnitType, cls: number): string {
  const w = 6, h = 3, data = new Uint8Array(w * h).fill(isRoad(cls) ? Terrain.open : cls);
  if (isRoad(cls)) data.fill(cls, w, 2 * w);
  return canvasOf(passPixels({ w, h, cell: 25, data, go: g.go }, type, [groundOf(cls)], 6)).toDataURL();
}

// --- Aken kaardil ---

export const speedText = (kmh: number) => `${(kmh < 10 ? Math.round(kmh * 10) / 10 : Math.round(kmh)).toString().replace('.', ',')} km/h`;
/** „läbimatu“, „aeglane, 2,3 km/h“ või „läbitav, 5 km/h“. */
export function passText(g: Pick<TerrainGrid, 'go'>, type: UnitType, cls: number): string {
  const p = passageOn(g, type, cls);
  return t(`pa_${p.level}`) + (p.level === 'no' ? '' : `, ${speedText(p.kmh)}`);
}
export const className = (cls: number) => t(CLASS_KEY[cls] ?? 'tr_open');
const moverName = (type: UnitType) => { const m = MOVERS.find((x) => x[0] === type); return m ? t(m[1]) : UNITS[type].name; };

export interface PassArea { bbox: BBox; grid: TerrainGrid; key: string }
interface Ctx { state: PassState; area: PassArea | null; /** Kaardil valitud üksuse liik. */ picked: UnitType | null; esc: (x: unknown) => string; change: (s: PassState) => void }

/** Kelle järgi kaart praegu värvitakse. */
export const moverOf = (s: PassState, picked: UnitType | null): UnitType => (s.sel && picked ? picked : s.who);

let shown = '', ctx: Ctx | null = null, last: [number, number] | null = null;

/** Mis on selles kohas ja kuidas liikuja sealt läbi saab. Kutsutakse hiire liikumisel ja klõpsul; kaardi muud klõpsud jäävad samaks. */
export function passProbe(at: [number, number] | null) {
  last = at;
  const out = document.querySelector<HTMLElement>('#passbox .pa-at');
  if (!out || !ctx?.area) return;
  const { bbox, grid } = ctx.area, p = at && toLocal(bbox, at[0], at[1]);
  const inside = p && p[0] >= 0 && p[1] >= 0 && p[0] < grid.w * grid.cell && p[1] < grid.h * grid.cell;
  const cls = p && inside ? terrainAt(grid, p[0], p[1]) : Terrain.outside;
  if (cls === Terrain.outside) { out.textContent = t('pa_hint'); delete out.dataset.level; return; }
  const type = moverOf(ctx.state, ctx.picked);
  out.textContent = `${className(cls)}: ${passText(grid, type, cls)}`;
  out.dataset.level = passageOn(grid, type, cls).level;
}

/** Joonistab akna; sama sisu korral ei puututa midagi, sest mängus kutsutakse seda mitu korda sekundis. */
export function renderPassBox(host: HTMLElement, c: Ctx) {
  ctx = c;
  const s = c.state, type = moverOf(s, c.picked);
  let box = document.getElementById('passbox');
  if (!s.on) { box?.remove(); shown = ''; return; }
  const key = [JSON.stringify(s), c.picked, c.area?.key, t('pa_title')].join('|');
  if (box && key === shown) return;
  shown = key;
  if (!box) { box = document.createElement('div'); box.id = 'passbox'; box.setAttribute('role', 'region'); host.appendChild(box); }
  box.setAttribute('aria-label', t('pa_title'));
  const { esc } = c, g = c.area?.grid, main = MOVERS.some((m) => m[0] === s.who);
  const here = new Set(g?.data ?? []);
  const line = (cls: number) => (!g ? '' : `<span class="pa-row${here.has(cls) ? '' : ' none'}" data-cls="${cls}"><img src="${swatch(g, type, cls)}" alt=""><span>${esc(className(cls))}</span><b data-level="${passageOn(g, type, cls).level}">${esc(passText(g, type, cls))}</b></span>`);
  const kind = (k: Ground) => {
    const many = GROUNDS[k].length > 1, on = s.kinds.includes(k);
    return `<div class="pa-kind${on ? '' : ' off'}"><label class="chk"><input type="checkbox" data-pakind="${k}" ${on ? 'checked' : ''} aria-label="${esc(t(`pa_k_${k}`))}">${many || !g ? `<span>${esc(t(`pa_k_${k}`))}</span>` : line(GROUNDS[k][0])}</label>${many && on ? GROUNDS[k].map(line).join('') : ''}</div>`;
  };
  const top = box.querySelector('.pa-body')?.scrollTop ?? 0;
  box.innerHTML = `<header><button type="button" data-paopen aria-expanded="${s.open}">${s.open ? '▾' : '▸'} ${esc(t('pa_title'))}: ${esc(moverName(type))}</button>${info('pass', t('pa_title'))}<button type="button" data-paclose aria-label="${esc(t('close'))}" title="${esc(t('close'))}">✕</button></header>
    ${!g ? `<p>${esc(t('pa_noArea'))}</p>` : `<p class="pa-at" aria-live="polite"></p>`}
    ${s.open ? `<div class="pa-body"><div class="chips" role="group" aria-label="${esc(t('pa_who'))}">${MOVERS.map(([m, k]) => `<button type="button" data-pawho="${m}" class="${type === m && !(s.sel && c.picked) ? 'on' : ''}">${esc(t(k))}</button>`).join('')}
      ${c.picked ? `<button type="button" data-pasel class="${s.sel ? 'on' : ''}">${esc(t('pa_sel'))}: ${esc(UNITS[c.picked].name)}</button>` : ''}</div>
      <select data-paother aria-label="${esc(t('pa_other'))}"><option value="">${esc(t('pa_other'))}</option>${UNIT_TYPES.filter((u) => !MOVERS.some((m) => m[0] === u)).map((u) => `<option value="${u}" ${!main && s.who === u && !(s.sel && c.picked) ? 'selected' : ''}>${esc(UNITS[u].name)}</option>`).join('')}</select>
      <div class="pa-levels">${(['ok', 'slow', 'no'] as Passage[]).map((l) => `<span><i style="background:rgb(${LEVEL_RGB[l].join()})"></i>${esc(t(`pa_${l}`))}</span>`).join('')}</div>
      ${GROUND_KEYS.map(kind).join('')}${here.has(Terrain.swamp) && !here.has(Terrain.bog) ? `<p class="small" data-nobog>${esc(t('pa_noBog'))}</p>` : ''}<p class="small">${esc(t('pa_note'))}</p></div>` : ''}`;
  const body = box.querySelector('.pa-body');
  if (body) body.scrollTop = top;
  const set = (x: Partial<PassState>) => c.change({ ...s, ...x });
  box.onclick = (e) => {
    const d = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset;
    if (!d) return;
    if (d.paclose !== undefined) set({ on: false });
    else if (d.paopen !== undefined) set({ open: !s.open });
    else if (d.pasel !== undefined) set({ sel: true });
    else if (d.pawho) set({ who: d.pawho as UnitType, sel: false });
  };
  box.onchange = (e) => {
    const x = e.target as HTMLInputElement, k = x.dataset.pakind as Ground | undefined;
    if (k) set({ kinds: GROUND_KEYS.filter((y) => (y === k ? x.checked : s.kinds.includes(y))) });
    else if (x.dataset.paother !== undefined && x.value) set({ who: x.value as UnitType, sel: false });
  };
  passProbe(last);
}

/**
 * KIHT: FRONTEND. Kaardikihtide nupp kaardi paremas ülanurgas, suuminuppudest vasakul.
 * Avab väikese akna, kus saab valida ühe või mitu aluskaarti ja pealiskihte ning iga kihi läbipaistvuse protsentides.
 */
import type { IControl } from 'maplibre-gl';
import { BASEMAPS, OVERLAYS, type MapLayerDef } from './maplayers';
import { ANALYSIS_KEYS, type AnalysisKey } from './analysis';
import { t } from './i18n';
import { info } from './help';
import { nameOf } from './symbols';
import type { PassState } from './passability';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5-10-5Zm-7.6 8.2L2 12.4l10 5 10-5-2.4-1.2L12 15l-7.6-3.8Zm0 4L2 16.4l10 5 10-5-2.4-1.2L12 19l-7.6-3.8Z" fill="currentColor"/></svg>';

export interface LayerState { bases: string[]; overlays: string[]; opacity: Record<string, number>; analysis: AnalysisKey[]; mgrs: boolean; showTerrain: boolean; pass: PassState }

export class LayerPicker implements IControl {
  private box = document.createElement('div');
  private pop = document.createElement('div');
  private open = false;
  /** Kasutaja oma kiled (kiled.ts) akna ülaosas. */
  extra: { html(): string; bind(root: HTMLElement): void } | null = null;
  /** get = praegused seaded, set = kutsutakse pärast muutmist (salvestab ja joonistab kaardi uuesti), live = liuguri lohistamise ajal. */
  constructor(private get: () => LayerState, private set: (s: LayerState) => void, private live: (s: LayerState) => void) {}

  onAdd() {
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group layerpick';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = ICON;
    btn.title = t('layersBtn');
    btn.setAttribute('aria-label', t('layersBtn'));
    btn.onclick = () => { this.open = !this.open; this.render(); };
    this.pop.className = 'layerpop';
    this.box.append(btn, this.pop);
    // klõps mujal sulgeb akna
    document.addEventListener('pointerdown', (e) => { if (this.open && !this.box.contains(e.target as Node)) { this.open = false; this.render(); } });
    this.render();
    return this.box;
  }
  onRemove() { this.box.remove(); }

  close() { this.open = false; this.render(); }

  /** Joonistab akna uuesti (ka siis, kui seaded muutusid mujal). */
  render() {
    this.pop.hidden = !this.open;
    this.box.querySelector('button')!.classList.toggle('on', this.open);
    if (!this.open) return;
    const s = this.get();
    // iga sisselülitatud kihi all on läbipaistvus: 0% = katab kõik enda all, 100% = pole näha
    const row = (l: MapLayerDef, on: boolean, attr: string) => {
      const pct = Math.round((1 - (s.opacity[l.id] ?? l.opacity ?? 1)) * 100);
      return `<label><input type="checkbox" ${attr}="${esc(l.id)}" ${on ? 'checked' : ''}> ${esc(nameOf(l))}</label>${on ? `<div class="lpop"><input type="range" data-lpo="${esc(l.id)}" min="0" max="95" step="5" value="${pct}" aria-label="${esc(t('opacity'))}: ${esc(nameOf(l))}"><output>${pct}%</output></div>` : ''}`;
    };
    const top = this.pop.scrollTop;
    this.pop.innerHTML = `${this.extra?.html() ?? ''}<b>${esc(t('basemap'))}${info('basemap')}</b><small>${esc(t('basesHelp'))}</small>
      ${BASEMAPS.slice().reverse().map((b) => row(b, s.bases.includes(b.id), 'data-lpb')).join('')}
      <b>${esc(t('overlays'))}${info('overlays')}</b>
      ${OVERLAYS.slice().reverse().map((o) => row(o, s.overlays.includes(o.id), 'data-lp')).join('')}
      <b>${esc(t('an_title'))}${info('analysis')}</b><small>${esc(t('an_help'))}</small>
      ${ANALYSIS_KEYS.map((k) => `<label><input type="checkbox" data-lpa="${k}" ${s.analysis.includes(k) ? 'checked' : ''}> ${esc(t(`an_${k}`))}</label>`).join('')}
      <b>${esc(t('gridGroup'))}${info('mgrs')}</b><label><input type="checkbox" id="lpPass" ${s.pass.on ? 'checked' : ''}> ${esc(t('pa_layer'))}${info('pass')}</label><label><input type="checkbox" id="lpMgrs" ${s.mgrs ? 'checked' : ''}> ${esc(t('mgrsGrid'))}</label>
      <label><input type="checkbox" id="lpTer" ${s.showTerrain ? 'checked' : ''}> ${esc(t('showTerrain'))}${info('showTerrain')}</label>`;
    this.pop.scrollTop = top;
    this.extra?.bind(this.pop);
    const g = this.pop.querySelector<HTMLInputElement>('#lpMgrs')!, ter = this.pop.querySelector<HTMLInputElement>('#lpTer')!;
    g.onchange = () => this.set({ ...this.get(), mgrs: g.checked });
    ter.onchange = () => this.set({ ...this.get(), showTerrain: ter.checked });
    const pa = this.pop.querySelector<HTMLInputElement>('#lpPass')!;
    pa.onchange = () => this.set({ ...this.get(), pass: { ...this.get().pass, on: pa.checked } });
    const flip = (list: string[], id: string, on: boolean) => (on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id));
    this.pop.querySelectorAll<HTMLInputElement>('[data-lpb]').forEach((c) => (c.onchange = () => {
      const cur = this.get(), id = c.dataset.lpb!, bases = flip(cur.bases, id, c.checked), opacity = { ...cur.opacity };
      // vähemalt üks aluskaart jääb alles
      if (!bases.length) return this.render();
      // teise aluskaardi lisamisel muutub ülemine poolläbipaistvaks, et mõlemad oleksid kohe näha
      const top = BASEMAPS.filter((l) => bases.includes(l.id)).at(-1)!.id;
      if (c.checked && bases.length > 1 && (opacity[top] ?? 1) === 1) opacity[top] = 0.5;
      if (bases.length === 1) delete opacity[bases[0]];
      this.set({ ...cur, bases, opacity });
    }));
    this.pop.querySelectorAll<HTMLInputElement>('[data-lp]').forEach((c) => (c.onchange = () => { const cur = this.get(); this.set({ ...cur, overlays: flip(cur.overlays, c.dataset.lp!, c.checked) }); }));
    this.pop.querySelectorAll<HTMLInputElement>('[data-lpa]').forEach((c) => (c.onchange = () => { const cur = this.get(); this.set({ ...cur, analysis: ANALYSIS_KEYS.filter((k) => (k === c.dataset.lpa ? c.checked : cur.analysis.includes(k))) }); }));
    this.pop.querySelectorAll<HTMLInputElement>('[data-lpo]').forEach((c) => {
      const next = (): LayerState => ({ ...this.get(), opacity: { ...this.get().opacity, [c.dataset.lpo!]: 1 - +c.value / 100 } });
      c.oninput = () => { (c.nextElementSibling as HTMLElement).textContent = `${c.value}%`; this.live(next()); };
      c.onchange = () => this.set(next());
    });
  }
}

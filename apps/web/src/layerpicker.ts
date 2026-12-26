/**
 * KIHT: FRONTEND. Kaardikihtide nupp kaardi paremas ülanurgas, suuminuppudest vasakul.
 * Avab väikese akna, kus saab valida aluskaardi ja lülitada pealiskihte (samad, mis seadete lehel).
 */
import type { IControl } from 'maplibre-gl';
import { BASEMAPS, OVERLAYS, } from './maplayers';
import { t } from './i18n';
import { info } from './help';
import { nameOf } from './symbols';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5-10-5Zm-7.6 8.2L2 12.4l10 5 10-5-2.4-1.2L12 15l-7.6-3.8Zm0 4L2 16.4l10 5 10-5-2.4-1.2L12 19l-7.6-3.8Z" fill="currentColor"/></svg>';

export interface LayerState { basemap: string; overlays: string[]; mgrs: boolean }

export class LayerPicker implements IControl {
  private box = document.createElement('div');
  private pop = document.createElement('div');
  private open = false;
  /** get = praegused seaded, set = kutsutakse pärast muutmist (salvestab ja joonistab kaardi uuesti). */
  constructor(private get: () => LayerState, private set: (s: LayerState) => void) {}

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

  /** Joonistab akna uuesti (ka siis, kui seaded muutusid mujal). */
  render() {
    this.pop.hidden = !this.open;
    this.box.querySelector('button')!.classList.toggle('on', this.open);
    if (!this.open) return;
    const s = this.get();
    this.pop.innerHTML = `<b>${esc(t('basemap'))}${info('basemap')}</b>
      ${BASEMAPS.map((b) => `<label><input type="radio" name="lpBase" value="${esc(b.id)}" ${b.id === s.basemap ? 'checked' : ''}> ${esc(nameOf(b))}</label>`).join('')}
      <b>${esc(t('overlays'))}${info('overlays')}</b>
      ${OVERLAYS.slice().reverse().map((o) => `<label><input type="checkbox" data-lp="${esc(o.id)}" ${s.overlays.includes(o.id) ? 'checked' : ''}> ${esc(nameOf(o))}</label>`).join('')}
      <b>${esc(t('gridGroup'))}${info('mgrs')}</b><label><input type="checkbox" id="lpMgrs" ${s.mgrs ? 'checked' : ''}> ${esc(t('mgrsGrid'))}</label>`;
    const g = this.pop.querySelector<HTMLInputElement>('#lpMgrs')!;
    g.onchange = () => this.set({ ...this.get(), mgrs: g.checked });
    this.pop.querySelectorAll<HTMLInputElement>('input[name=lpBase]').forEach((r) => (r.onchange = () => this.set({ ...this.get(), basemap: r.value })));
    this.pop.querySelectorAll<HTMLInputElement>('[data-lp]').forEach((c) => (c.onchange = () => {
      const cur = this.get(), id = c.dataset.lp!;
      this.set({ ...cur, overlays: c.checked ? [...cur.overlays.filter((x) => x !== id), id] : cur.overlays.filter((x) => x !== id) });
    }));
  }
}

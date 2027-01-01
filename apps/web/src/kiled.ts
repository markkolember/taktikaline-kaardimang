/**
 * KIHT: FRONTEND. Kasutaja oma kaardikiled (JPG või PDF) kaardil: nimekiri kaardikihtide aknas, järjekord, läbipaistvus, peitmine ja kustutamine.
 * Kile on ainult selles brauseris. Kilede andmeid ei tohi panna plaani (store), seadetesse (settings lähevad kontoga serverisse) ega mujale,
 * kust need võrku jõuaksid. Faili avamine ja hoidmine on failis kilefile.ts, paigutamine failis kileplace.ts.
 */
import type { Map as MLMap } from 'maplibre-gl';
import { t, type Key } from './i18n';
import { info } from './help';
import { corners } from './kilegeo';
import { canvasOf, dropKile, openFile, picture, saveKile, savedKiled, savedPicture, toBlob, type Kile } from './kilefile';
import { placeKile, type Placed } from './kileplace';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const LAYER = 'kile:';
/** Mis kaardil on: pilt poole kaupa vähendatult (levels[0] on täissuurus) ja praegu näidatav vähendus. */
interface Shown { levels: HTMLCanvasElement[]; level: number; opacity: number; px: Kile['px']; at: Kile['at'] }

export class Kiled {
  private list: Kile[] = [];
  /** Mälus olevate kilede pildid; alles jäetud kilede omad on brauseri andmebaasis. */
  private pics = new Map<string, Blob>();
  private shown = new Map<string, Shown>();
  private user: string | null = null;
  private busy = false;
  /** Kiled, mille pilti praegu avatakse. */
  private opening = new Set<string>();
  /** Kile, mille kustutamist küsitakse. */
  private sure = '';
  private input = document.createElement('input');
  render = () => {};
  close = () => {};

  constructor(private map: MLMap, private toast: (s: string) => void) {
    this.input.type = 'file'; this.input.accept = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
    this.input.onchange = () => { const f = this.input.files?.[0]; this.input.value = ''; if (f) void this.add(f); };
    map.on('zoomend', () => { for (const id of this.shown.keys()) this.sharpen(id); });
  }

  /** Kelle kiled on näha. Teine kasutaja samas brauseris neid ei näe; külalise kilet andmebaasi ei panda. */
  async use(user: string | null) {
    if (user === this.user) return;
    this.user = user;
    for (const k of this.list) this.hide(k.id);
    this.list = []; this.pics.clear();
    if (!user) return;
    const saved = await savedKiled(user).catch(() => [] as Kile[]);
    if (this.user !== user) return;
    this.list = [...saved, ...this.list].sort((a, b) => a.order - b.order);
    this.render();
    await this.draw();
  }

  // --- nimekiri kaardikihtide aknas ---
  html(): string {
    const row = (k: Kile, i: number, all: Kile[]) => {
      const b = (act: string, sign: string, key: Key, off = false) => `<button type="button" data-k${act}="${k.id}" title="${esc(t(key))}" aria-label="${esc(t(key))}: ${esc(k.name)}" ${off ? 'disabled' : ''}>${sign}</button>`, pct = Math.round((1 - k.opacity) * 100);
      return `<div class="krow"><label><input type="checkbox" data-kshow="${k.id}" ${k.visible ? 'checked' : ''}> <span title="${esc(k.name)}">${esc(k.name)}</span></label>
        ${k.visible ? `<div class="lpop"><input type="range" data-kop="${k.id}" min="0" max="95" step="5" value="${pct}" aria-label="${esc(t('opacity'))}: ${esc(k.name)}"><output>${pct}%</output></div>` : ''}
        ${this.sure === k.id ? `<div class="kacts"><span>${esc(t('kileSure'))}</span><button type="button" data-kyes="${k.id}">${esc(t('kileYes'))}</button><button type="button" data-kno>${esc(t('cancel'))}</button></div>`
          : `<div class="kacts">${b('up', '▲', 'kileUp', !i)}${b('down', '▼', 'kileDown', i === all.length - 1)}${b('fix', '⌖', 'kileFix')}${b('del', '✕', 'kileDel')}</div>`}
        ${this.local ? '' : `<label class="kkeep"><input type="checkbox" data-kkeep="${k.id}" ${k.keep ? 'checked' : ''}> ${esc(t('kileKeep'))}</label>`}</div>`;
    };
    return `<b>${esc(t('kiled'))}${info('kiled')}</b><small>${esc(t('kileHelp'))}</small>${this.list.slice().reverse().map(row).join('')}
      <button type="button" class="kadd" data-kadd ${this.busy ? 'disabled' : ''}>${esc(t(this.busy ? 'kileBusy' : 'kileAdd'))}</button>`;
  }
  bind(root: HTMLElement) {
    const each = (act: string, run: (k: Kile, e: HTMLInputElement) => void, ev: 'onclick' | 'onchange' | 'oninput' = 'onclick') => root.querySelectorAll<HTMLInputElement>(`[data-k${act}]`).forEach((e) => (e[ev] = () => { const k = this.list.find((x) => x.id === e.getAttribute(`data-k${act}`)); if (k) run(k, e); }));
    root.querySelector<HTMLButtonElement>('[data-kadd]')!.onclick = () => this.input.click();
    each('show', (k, e) => { k.visible = e.checked; void this.changed(k); }, 'onchange');
    each('op', (k, e) => { (e.nextElementSibling as HTMLElement).textContent = `${e.value}%`; k.opacity = 1 - +e.value / 100; this.paint(k); }, 'oninput');
    each('op', (k) => void this.changed(k), 'onchange');
    each('up', (k) => this.move(k, 1)); each('down', (k) => this.move(k, -1));
    each('fix', (k) => void this.again(k));
    each('del', (k) => { this.sure = k.id; this.render(); });
    each('yes', (k) => void this.remove(k));
    root.querySelector<HTMLButtonElement>('[data-kno]')?.addEventListener('click', () => { this.sure = ''; this.render(); });
    each('keep', (k, e) => void this.keep(k, e.checked), 'onchange');
  }
  private get local() { return this.user === 'guest'; }

  // --- muutmine ---
  private async add(f: File) {
    this.busy = true; this.render();
    try {
      const file = await openFile(f), c = await file.page(1).catch((e) => { file.close(); throw e; });
      this.place(file, c, null);
    } catch { this.toast(t('kileBad')); }
    this.busy = false; this.render();
  }
  private async again(k: Kile) {
    try { const c = await picture(await this.blob(k)); this.place({ name: k.name, pages: 1, page: async () => c, close: () => {} }, c, k); } catch { this.toast(t('kileBad')); }
  }
  private place(file: Parameters<typeof placeKile>[1], c: HTMLCanvasElement, old: Kile | null) {
    const user = this.user;
    this.close();
    // vana paigutus läheb uue tegemise ajaks eest ära
    if (old) this.hide(old.id);
    placeKile(this.map, file, c, {
      preview: (p) => { this.hide('proov'); if (p) this.put('proov', p.canvas, p, 0.6); },
      done: (p) => void (p && user && user === this.user ? this.placed(file.name, p, old) : this.draw()),
    });
  }
  private async placed(name: string, p: Placed, old: Kile | null) {
    const k: Kile = { ...(old ?? { id: crypto.getRandomValues(new Uint32Array(2)).join('-'), user: this.user!, name, order: 1 + Math.max(0, ...this.list.map((x) => x.order)), visible: true, opacity: 0.6, keep: false }), w: p.canvas.width, h: p.canvas.height, px: p.px, at: p.at };
    k.visible = true;
    if (old) this.list = this.list.map((x) => (x.id === k.id ? k : x));
    else { this.pics.set(k.id, await toBlob(p.canvas)); this.list.push(k); }
    this.put(k.id, p.canvas, k, k.opacity);
    await this.changed(k);
    this.toast(t('kileOn'));
  }
  private move(k: Kile, by: 1 | -1) {
    const i = this.list.indexOf(k), other = this.list[i + by];
    if (!other) return;
    this.list[i] = other; this.list[i + by] = k;
    this.list.forEach((x, n) => { x.order = n + 1; });
    for (const x of this.list) this.write(x);
    void this.changed(k);
  }
  private async keep(k: Kile, on: boolean) {
    const blob = await this.blob(k).catch(() => null);
    try {
      if (!blob) throw new Error('pilt');
      if (on) await saveKile({ ...k, keep: true }, blob); else await dropKile(k.id);
      k.keep = on;
      if (on) this.pics.delete(k.id); else this.pics.set(k.id, blob);
    } catch { this.toast(t('kileNoKeep')); }
    this.render();
  }
  private async remove(k: Kile) {
    this.sure = '';
    // kui brauser kustutada ei lasknud, jääb kile nimekirja, et kasutaja ei arvaks seda kadunud olevat
    if (k.keep) try { await dropKile(k.id); } catch { this.toast(t('kileNoDel')); this.render(); return; }
    this.hide(k.id); this.pics.delete(k.id);
    this.list = this.list.filter((x) => x !== k);
    this.render();
  }
  private write(k: Kile) { if (k.keep) saveKile(k).catch(() => this.toast(t('kileNoKeep'))); }
  private async changed(k: Kile) { this.write(k); this.render(); await this.draw(); }
  private async blob(k: Kile): Promise<Blob> { const b = this.pics.get(k.id) ?? (await savedPicture(k.id)); if (!b) throw new Error('pilt'); return b; }

  // --- kaart ---
  /** Viib kaardi vastavusse nimekirjaga. Kutsutakse ka siis, kui kaart sai just valmis. */
  async draw() {
    if (!this.map.getLayer('night')) return;
    for (const k of this.list.slice()) {
      if (!k.visible) { this.hide(k.id); continue; }
      if (!this.shown.has(k.id)) {
        if (this.opening.has(k.id)) continue;
        this.opening.add(k.id);
        const c = await this.blob(k).then(picture).catch(() => null);
        this.opening.delete(k.id);
        if (!this.list.includes(k) || !k.visible || this.shown.has(k.id)) continue;
        if (!c) { k.visible = false; this.toast(t('kileBad')); this.render(); continue; }
        this.put(k.id, c, k, k.opacity);
      }
      this.paint(k);
    }
    const want = this.list.map((k) => LAYER + k.id).filter((id) => this.map.getLayer(id)), now = this.map.getLayersOrder().filter((id) => want.includes(id));
    if (want.join() !== now.join()) for (const id of want) this.map.moveLayer(id, this.before());
  }
  /** Kiled on aluskaardi ja pealiskihtide peal, aga koordinaatvõrgu, jooniste ja üksuste all. */
  private before() { return this.map.getLayer('mgrs-l') ? 'mgrs-l' : 'night'; }
  private put(id: string, c: HTMLCanvasElement, g: Pick<Kile, 'px' | 'at'>, opacity: number) {
    const at = corners(c.width, c.height, g.px, g.at);
    this.hide(id);
    if (!at || !this.map.getLayer('night')) return;
    const s: Shown = { levels: [c], level: -1, opacity, px: g.px, at: g.at };
    this.shown.set(id, s);
    this.sharpen(id);
  }
  /** Kaardi raster võtab kaugelt vaates iga mitmenda piksli ja peenikesed võrgujooned kaoksid: selleks puhuks on vähendatud pildid. */
  private sharpen(id: string) {
    const s = this.shown.get(id);
    if (!s) return;
    const { px, at } = s, a = this.map.project(at[0]), b = this.map.project(at[1]), dense = Math.hypot(px[1][0] - px[0][0], px[1][1] - px[0][1]) / (Math.hypot(a.x - b.x, a.y - b.y) * devicePixelRatio);
    const level = Math.max(0, Math.min(5, Math.round(Math.log2(dense)) || 0));
    if (level === s.level) return;
    while (s.levels.length <= level) {
      const from = s.levels.at(-1)!, half = canvasOf(from.width / 2, from.height / 2), ctx = half.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(from, 0, 0, half.width, half.height);
      s.levels.push(half);
    }
    s.level = level;
    const src = LAYER + id, above = this.map.getLayer(src) ? this.next(src) : this.before();
    this.clear(src);
    this.map.addSource(src, { type: 'canvas', canvas: s.levels[level], coordinates: corners(s.levels[0].width, s.levels[0].height, px, at)!, animate: false });
    this.map.addLayer({ id: src, type: 'raster', source: src, paint: { 'raster-opacity': s.opacity, 'raster-opacity-transition': { duration: 0 }, 'raster-fade-duration': 0 } }, above);
  }
  private next(layer: string) { const ids = this.map.getLayersOrder(); return ids[ids.indexOf(layer) + 1]; }
  private paint(k: Kile) { const s = this.shown.get(k.id); if (s) s.opacity = k.opacity; if (this.map.getLayer(LAYER + k.id)) this.map.setPaintProperty(LAYER + k.id, 'raster-opacity', k.opacity); }
  private clear(src: string) { if (this.map.getLayer(src)) this.map.removeLayer(src); if (this.map.getSource(src)) this.map.removeSource(src); }
  private hide(id: string) { this.shown.delete(id); this.clear(LAYER + id); }

  /** Kaardipilt (PNG) läheb sageli teistele edasi: kiled jäävad sellest välja. */
  without(run: () => void) {
    const ids = [...this.shown.keys()].map((id) => LAYER + id).filter((id) => this.map.getLayer(id));
    for (const id of ids) this.map.setLayoutProperty(id, 'visibility', 'none');
    this.map.once('render', () => { run(); for (const id of ids) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', 'visible'); });
    this.map.triggerRepaint();
  }
}

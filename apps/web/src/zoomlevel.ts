/**
 * KIHT: FRONTEND. Suumi näit suuminuppude kõrval (0,25x, 0,5x, 1x, 2x …) ja selle taga aken, kus kasutaja määrab,
 * millisest suumist mis tase (üksikvõitleja … kompanii) kaardil on, keda näidatakse ja kui suur on iga taseme märk.
 * Sama kehtib planeerimisel, mängus ja järelarutelus ning mõlema poole kohta. Valikud on kasutaja seadetes (settings.ts).
 *
 * 1x on suum, kus iga jagu on eraldi märk (kaardi suum 15); iga kahekordne suurendus on üks kaardi suumiaste.
 */
import type { IControl, Map as MLMap } from 'maplibre-gl';
import type { UnitTier } from './aggregate';
import { info } from './help';
import { lang, t, type Key } from './i18n';
import { DEFAULT_SETTINGS, SIZE_MAX, SIZE_MIN, type Settings } from './settings';

const BASE_ZOOM = 15;
/** Kaardi suum ↔ mitu korda. */
export const zoomToX = (z: number) => 2 ** (z - BASE_ZOOM);
export const xToZoom = (x: number) => Math.round((BASE_ZOOM + Math.log2(x)) * 1000) / 1000;
/** Loetav näit: 0,004x, 0,25x, 1,5x, 16x. */
export function xText(x: number): string {
  const n = x >= 9.95 ? Math.round(x) : x >= 0.995 ? Math.round(x * 10) / 10 : x >= 0.095 ? Math.round(x * 100) / 100 : +x.toPrecision(1);
  return `${lang() === 'et' ? String(n).replace('.', ',') : n}x`;
}
/** Kiirnupud aknas ja valikud „alates“. */
const JUMPS = [0.25, 0.5, 1, 2, 3, 4, 8];
const FROM = [0.0625, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 6, 8, 16];
const SCALE_MIN = 0.4, SCALE_MAX = 3;

/** Valik „alates suumist“; kasutaja enda vahepealne väärtus on samuti loendis. */
export function fromSelect(attr: string, zoom: number, label: string): string {
  const same = (x: number) => Math.abs(xToZoom(x) - zoom) < 0.01, xs = FROM.some(same) ? FROM : [...FROM, zoomToX(zoom)].sort((a, b) => a - b);
  return `<select ${attr} aria-label="${label}">${xs.map((x) => `<option value="${same(x) ? zoom : xToZoom(x)}" ${same(x) ? 'selected' : ''}>${xText(x)}</option>`).join('')}</select>`;
}

/** Mis tase on sellel suumil kaardil (ekraani keskel): nime võti. */
export function levelAt(s: Settings, zoom: number): Key {
  const part = s.levels.find((l) => l.enabled && zoom >= l.minZoom);
  if (part) return part.label;
  const on = (k: UnitTier) => s.show[k] || s.showE[k];
  if (on('sqd') && (zoom >= s.from.sqd || !(on('plt') || on('coy')))) return 'l_squad';
  return on('plt') && (zoom >= s.from.plt || !on('coy')) ? 'rel_plt' : 'rel_coy';
}

interface Row { id: string; label: Key; tier?: UnitTier; level?: number }
/** Suuremast väiksemani, samas järjekorras nagu sisse suumides. */
const rows = (s: Settings): Row[] => [
  { id: 'coy', label: 'rel_coy', tier: 'coy' }, { id: 'plt', label: 'rel_plt', tier: 'plt' }, { id: 'sqd', label: 'l_squad', tier: 'sqd' },
  ...s.levels.map((l, i) => ({ id: l.key, label: l.label, level: i })).reverse(),
];

export class ZoomLevel implements IControl {
  private box = document.createElement('div');
  private btn = document.createElement('button');
  private pop = document.createElement('div');
  private map!: MLMap;
  private open = false;
  /** `change` salvestab seaded ja joonistab kaardi uuesti. */
  constructor(private get: () => Settings, private change: () => void) {}

  onAdd(map: MLMap) {
    this.map = map;
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group zoomlevel';
    this.btn.type = 'button';
    this.btn.onclick = () => { this.open = !this.open; this.render(); };
    this.pop.className = 'layerpop zoompop';
    this.box.append(this.btn, this.pop);
    document.addEventListener('pointerdown', (e) => { if (this.open && !this.box.contains(e.target as Node)) { this.open = false; this.render(); } });
    map.on('zoom', () => this.show());
    this.render();
    return this.box;
  }
  onRemove() { this.box.remove(); }

  /** Ainult näit: suumimise ajal akent uuesti ei joonistata. */
  private show() {
    const s = this.get(), z = this.map.getZoom(), now = levelAt(s, z), x = xText(zoomToX(z));
    this.btn.innerHTML = `<b>${x}</b><small>${t(now)}</small>`;
    this.btn.title = `${t('zoomNow')} ${x}: ${t(now)}. ${t('zlOpen')}`;
    this.pop.querySelectorAll<HTMLElement>('[data-zx]').forEach((b) => b.classList.toggle('on', Math.abs(xToZoom(+b.dataset.zx!) - z) < 0.02));
    this.pop.querySelectorAll<HTMLElement>('.zr').forEach((r) => r.classList.toggle('now', r.dataset.label === now));
  }

  /** Joonistab näidu ja akna uuesti (ka siis, kui seaded muutusid mujal). */
  render() {
    const s = this.get();
    this.pop.hidden = !this.open;
    this.btn.setAttribute('aria-expanded', String(this.open));
    if (!this.open) return this.show();
    const top = this.pop.scrollTop, from = (r: Row) => (r.tier ? s.from[r.tier as 'sqd' | 'plt'] : s.levels[r.level!].minZoom);
    const tick = (attr: string, on: boolean, name: string) => `<input type="checkbox" ${attr} ${on ? 'checked' : ''} aria-label="${name}">`;
    const list = rows(s).map((r) => {
      const name = t(r.label), scale = r.tier ? s.rel[r.tier] : s.levels[r.level!].rel;
      return `<div class="zr" data-label="${r.label}"><span>${name}</span>
        ${r.tier ? tick(`data-zf="${r.tier}"`, s.show[r.tier], `${name}: ${t('zlOwn')}`) + tick(`data-ze="${r.tier}"`, s.showE[r.tier], `${name}: ${t('zlFoe')}`) : `<i>${tick(`data-zl="${r.level}"`, s.levels[r.level!].enabled, name)}</i>`}
        ${r.tier === 'coy' ? `<em>${t('zlFar')}</em>` : fromSelect(`data-zfrom="${r.id}"`, from(r), `${name}: ${t('fromZoom')}`)}
        <span class="zs"><button type="button" data-zs="${r.id}" data-d="-1" aria-label="${name}: ${t('smaller')}">−</button><output>${Math.round(scale * 100)}%</output><button type="button" data-zs="${r.id}" data-d="1" aria-label="${name}: ${t('larger')}">+</button></span></div>`;
    }).join('');
    this.pop.innerHTML = `<b>${t('zoomNow')}${info('levels')}</b><div class="zj">${JUMPS.map((x) => `<button type="button" data-zx="${x}">${xText(x)}</button>`).join('')}</div>
      <div class="zr zh"><span>${t('zlLevel')}</span><span>${t('zlOwn')}${info('f.data-zf+', t('zlOwn'))}</span><span>${t('zlFoe')}${info('f.data-ze+', t('zlFoe'))}</span><span>${t('zlFrom')}${info('f.data-zfrom+', t('zlFrom'))}</span><span>${t('zlSize')}${info('f.data-rel+', t('zlSize'))}</span></div>${list}
      <label class="za">${t('zlAll')}<input type="range" data-zall min="${SIZE_MIN}" max="${SIZE_MAX}" value="${s.symbolSize}"><output>${s.symbolSize} px</output></label>
      <button type="button" class="zd" data-zreset>${t('zlReset')}</button><small>${t('zlHelp')}</small>`;
    this.pop.scrollTop = top;
    const done = () => { this.change(); this.render(); };
    const on = <E extends HTMLElement>(sel: string, ev: 'onclick' | 'onchange', fn: (e: E) => void) => this.pop.querySelectorAll<E>(sel).forEach((e) => { e[ev] = () => { fn(e); done(); }; });
    this.pop.querySelectorAll<HTMLElement>('[data-zx]').forEach((b) => (b.onclick = () => this.map.easeTo({ zoom: xToZoom(+b.dataset.zx!), duration: 300 })));
    on<HTMLInputElement>('[data-zf]', 'onchange', (e) => { s.show[e.dataset.zf as UnitTier] = e.checked; });
    on<HTMLInputElement>('[data-ze]', 'onchange', (e) => { s.showE[e.dataset.ze as UnitTier] = e.checked; });
    on<HTMLInputElement>('[data-zl]', 'onchange', (e) => { s.levels[+e.dataset.zl!].enabled = e.checked; });
    on<HTMLSelectElement>('[data-zfrom]', 'onchange', (e) => {
      const k = e.dataset.zfrom!, l = s.levels.find((x) => x.key === k);
      if (l) l.minZoom = +e.value; else s.from[k as 'sqd' | 'plt'] = +e.value;
    });
    on<HTMLElement>('[data-zs]', 'onclick', (e) => {
      const k = e.dataset.zs!, l = s.levels.find((x) => x.key === k), to = (v: number) => Math.round(Math.max(SCALE_MIN, Math.min(SCALE_MAX, v + 0.1 * +e.dataset.d!)) * 100) / 100;
      if (l) l.rel = to(l.rel); else s.rel[k as UnitTier] = to(s.rel[k as UnitTier]);
    });
    on('[data-zreset]', 'onclick', () => {
      const d = structuredClone(DEFAULT_SETTINGS);
      s.symbolSize = d.symbolSize; s.rel = d.rel; s.levels = d.levels; s.from = d.from;
      for (const k of ['sqd', 'plt', 'coy'] as const) s.show[k] = s.showE[k] = true;
    });
    const all = this.pop.querySelector<HTMLInputElement>('[data-zall]')!;
    all.oninput = () => { s.symbolSize = +all.value; (all.nextElementSibling as HTMLOutputElement).value = `${all.value} px`; this.change(); };
    this.show();
  }
}

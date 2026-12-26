/**
 * KIHT: FRONTEND. Ruudustiku kiht kaardil (nähtavuse udu ja "Mida siit näeb"): üks piksel on üks maastiku ruut.
 * Uus pilt ei hüppa ette, vaid läheb sujuvalt üle, ja kaarti joonistatakse uuesti ainult siis, kui pilt päriselt muutub.
 */
import type { CanvasSource, Map as MLMap } from 'maplibre-gl';
import { HIDDEN, viewshed, type TerrainGrid, type Viewshed } from '@tkm/engine';

export type Rgba = readonly [number, number, number, number];
type Corners = [[number, number], [number, number], [number, number], [number, number]];

/** Ülemineku pikkus ja sammude arv. 3D-vaates on iga samm kallis, seal on neid vähem. */
const FADE_MS = 480, STEPS = 8, STEPS_3D = 3;

// --- Kiht ise: hoiab praegust pilti ja viib selle sammhaaval uue pildini ---
export class GridLayer {
  private canvas = document.createElement('canvas');
  private img: ImageData;
  private from: Uint8ClampedArray;
  private to: Uint8ClampedArray;
  private left = 0;
  private steps = STEPS;
  private timer = 0;
  private flip = false;

  constructor(private map: MLMap, private id: string, private g: { w: number; h: number }, bbox: readonly [number, number, number, number], before: string, fill: Rgba) {
    this.canvas.width = g.w; this.canvas.height = g.h;
    this.img = new ImageData(g.w, g.h);
    this.to = gridOf(g, fill);
    this.from = this.to.slice();
    this.img.data.set(this.to);
    this.canvas.getContext('2d')!.putImageData(this.img, 0, 0);
    const [w, s, e, n] = bbox, coordinates: Corners = [[w, n], [e, n], [e, s], [w, s]];
    // animate: false – muidu joonistaks MapLibre kogu kaarti vahetpidamata, ka siis, kui midagi ei muutu
    map.addSource(id, { type: 'canvas', canvas: this.canvas, coordinates, animate: false });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 1, 'raster-opacity-transition': { duration: 0 }, 'raster-fade-duration': 0 } }, before);
    // kui kiht oli muutumise ajal ekraanilt väljas, jõuab uus pilt kaardile pärast kaardi liigutamist
    map.on('moveend', this.upload);
  }

  /** Uus pilt: 4 baiti ruudu kohta. `now` = ilma üleminekuta. */
  show(rgba: Uint8ClampedArray, now = false) {
    this.from = this.img.data.slice();
    this.to = rgba;
    this.steps = now ? 1 : this.map.getTerrain() ? STEPS_3D : STEPS;
    this.left = this.steps;
    clearTimeout(this.timer);
    this.step();
  }

  private step = () => {
    this.left--;
    const k = 1 - this.left / this.steps, d = this.img.data, a = this.from, b = this.to;
    for (let i = 0; i < d.length; i += 4) {
      // läbipaistva ruudu värv ei loe: siis kasutatakse teise otsa värvi, et vahepeal tumedat äärt ei tekiks
      const pa = a[i + 3] ? i : -1, pb = b[i + 3] ? i : -1;
      for (let c = 0; c < 3; c++) { const x = pa < 0 ? b[i + c] : a[i + c], y = pb < 0 ? a[i + c] : b[i + c]; d[i + c] = x + (y - x) * k; }
      d[i + 3] = a[i + 3] + (b[i + 3] - a[i + 3]) * k;
    }
    this.canvas.getContext('2d')!.putImageData(this.img, 0, 0);
    this.upload();
    if (this.left > 0) this.timer = window.setTimeout(this.step, FADE_MS / this.steps);
  };

  /** Saadab pildi ühe korra videokaardile (play + pause). 3D-maastik joonistab kihi uuesti alles stiili muutuse peale. */
  private upload = () => {
    const src = this.map.getSource(this.id) as CanvasSource | undefined;
    src?.play?.(); src?.pause?.();
    if (this.map.getTerrain() && this.map.getLayer(this.id)) { this.flip = !this.flip; this.map.setPaintProperty(this.id, 'raster-opacity', this.flip ? 0.999 : 1); }
  };

  visible(on: boolean) { this.map.setLayoutProperty(this.id, 'visibility', on ? 'visible' : 'none'); }

  remove() {
    clearTimeout(this.timer);
    this.map.off('moveend', this.upload);
    if (this.map.getLayer(this.id)) this.map.removeLayer(this.id);
    if (this.map.getSource(this.id)) this.map.removeSource(this.id);
  }
}

/** Ühevärviline ruudustik. */
export function gridOf(g: { w: number; h: number }, fill: Rgba): Uint8ClampedArray {
  const out = new Uint8ClampedArray(g.w * g.h * 4);
  for (let i = 0; i < out.length; i += 4) out.set(fill, i);
  return out;
}

// --- Nähtavuse udu: tume seal, kuhu ükski oma üksus ega luuredroon ei näe ---

const FOG: Rgba = [8, 12, 16, 128];
/** Kui kaua tohib nähtavust korraga arvutada ja kui kaua oodata enne jätkamist (ms), et kaart ei hanguks. */
const SLICE = 8, REST = 24;

export interface Eye { id: string; x: number; y: number; r: number }

export class FogLayer {
  private layer: GridLayer;
  /** Üksuse viimane nähtav ala; arvutatakse uuesti alles siis, kui üksus läheb teise ruutu või nägemisulatus muutub. */
  private views = new Map<string, { key: string; view: Viewshed }>();
  private eyes: Eye[] = [];
  private drones: { x: number; y: number; r: number }[] = [];
  private open = false;
  private shown = '';
  private shownAt = 0;
  private timer = 0;

  constructor(map: MLMap, private g: TerrainGrid, bbox: readonly [number, number, number, number], before: string) {
    this.layer = new GridLayer(map, 'fog', g, bbox, before, FOG);
  }

  /** `open` = kogu kaart on avatud (admin või lõppenud mäng). */
  update(eyes: Eye[], drones: { x: number; y: number; r: number }[], open: boolean) {
    this.eyes = open ? [] : eyes; this.drones = open ? [] : drones; this.open = open;
    if (!this.timer) this.work();
  }

  private keyOf = (e: Eye) => `${Math.floor(e.x / this.g.cell)}|${Math.floor(e.y / this.g.cell)}|${e.r}`;

  /** Arvutab puuduvad alad väikeste portsudena; seni kehtib üksuse eelmine ala. */
  private work = () => {
    this.timer = 0;
    const end = performance.now() + SLICE;
    const late = this.eyes.filter((e) => this.views.get(e.id)?.key !== this.keyOf(e));
    while (late.length && performance.now() < end) { const e = late.shift()!; this.views.set(e.id, { key: this.keyOf(e), view: viewshed(this.g, e.x, e.y, e.r) }); }
    if (!late.length || performance.now() - this.shownAt > 400) this.paint();
    if (late.length) this.timer = window.setTimeout(this.work, REST);
  };

  private paint() {
    const { w, h, cell } = this.g, areas = this.eyes.flatMap((e) => this.views.get(e.id) ?? []);
    const drones = this.drones.map((d) => ({ x: Math.floor(d.x / cell), y: Math.floor(d.y / cell), r: d.r / cell }));
    const key = this.open ? 'all' : [...areas.map((a) => a.key), ...drones.map((d) => `${d.x}/${d.y}`)].join();
    if (key === this.shown) return;
    const first = !this.shown;
    this.shown = key; this.shownAt = performance.now();
    const out = gridOf(this.g, this.open ? [0, 0, 0, 0] : FOG);
    const see = (x: number, y: number) => { out[(y * w + x) * 4 + 3] = 0; };
    for (const { view: v } of areas) for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) {
      const c = v.data[j * v.w + i];
      if (c !== HIDDEN && c !== 255) see(v.cx + i, v.cy + j);
    }
    for (const d of drones) for (let y = Math.max(0, Math.ceil(d.y - d.r)); y <= Math.min(h - 1, d.y + d.r); y++) for (let x = Math.max(0, Math.ceil(d.x - d.r)); x <= Math.min(w - 1, d.x + d.r); x++) {
      if (Math.hypot(x - d.x, y - d.y) <= d.r) see(x, y);
    }
    this.layer.show(out, first);
  }

  /** Peidab udu, kui kaardil on "Mida siit näeb" ala. Iga kihi muutmine sunnib 3D-kaarti kõike uuesti joonistama, seega ainult muutusel. */
  private hidden = false;
  hide(on: boolean) { if (on !== this.hidden) { this.hidden = on; this.layer.visible(!on); } }

  remove() { clearTimeout(this.timer); this.layer.remove(); }
}

import maplibregl from 'maplibre-gl';

/**
 * Maa- ja Ruumiameti L-EST97 (EPSG:3301) plaatide näitamine MapLibre'is (mis kasutab EPSG:3857).
 * Iga 3857 plaadi jaoks laaditakse vajalikud L-EST97 plaadid ja joonistatakse need ümber projitseerituna.
 * Kasutus kihi aadressis: lest://<kiht>/{z}/{x}/{y}?min=9&max=14  (nt lest://epk_vv/{z}/{x}/{y}),
 * või WMS kihi jaoks lestwms://<teenus>/<kihid>/{z}/{x}/{y} (nt lestwms://alus/mullaraster/{z}/{x}/{y}).
 *
 * Maa-ameti plaadiserver ei talu palju samaaegseid ühendusi, seepärast käib korraga kuni MAX_PARALLEL päringut.
 */

// --- L-EST97: Lamberti koonusprojektsioon (EPSG 9802), GRS80 ---
const A = 6378137, F_ = 1 / 298.257222101, E = Math.sqrt(2 * F_ - F_ * F_);
const D = Math.PI / 180;
const PHI1 = 59.33333333333333 * D, PHI2 = 58 * D, PHI0 = 57.51755393055556 * D, LAM0 = 24 * D;
const FE = 500000, FN = 6375000;
const m = (p: number) => Math.cos(p) / Math.sqrt(1 - E * E * Math.sin(p) ** 2);
const tt = (p: number) => Math.tan(Math.PI / 4 - p / 2) / ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2);
const N_ = (Math.log(m(PHI1)) - Math.log(m(PHI2))) / (Math.log(tt(PHI1)) - Math.log(tt(PHI2)));
const FF = m(PHI1) / (N_ * tt(PHI1) ** N_);
const R0 = A * FF * tt(PHI0) ** N_;

/** WGS84/ETRS89 kraadid -> L-EST97 [ida, põhi] meetrites. */
export function toLest(lon: number, lat: number): [number, number] {
  const r = A * FF * tt(lat * D) ** N_;
  const th = N_ * (lon * D - LAM0);
  return [FE + r * Math.sin(th), FN + R0 - r * Math.cos(th)];
}

// --- L-EST97 plaadiruudustik (tiles.maaamet.ee ...@LEST) ---
const X0 = 40500, Y0 = 5993000, TILE = 256;
const res = (level: number) => 4000 / 2 ** level;
const MAX_PARALLEL = 3, TIMEOUT_MS = 4000, RETRIES = 2;
const url = (layer: string, z: number, x: number, y: number) =>
  `https://tiles.maaamet.ee/tm/tms/1.0.0/${layer}@LEST/${z}/${x}/${y}.png&ASUTUS=MAAAMET&KESKKOND=LIVE&IS=TKM`;

// lihtne järjekord, et korraga oleks lahti kuni MAX_PARALLEL ühendust
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

async function fetchTile(u: string): Promise<ImageBitmap | null> {
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      return await slot(async () => {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
        try {
          const r = await fetch(u, { signal: ac.signal });
          if (r.status === 404) return null;
          if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image')) throw new Error(String(r.status));
          return await createImageBitmap(await r.blob());
        } finally { clearTimeout(timer); }
      });
    } catch { /* proovime uuesti */ }
  }
  return null;
}

// viimati kasutatud L-EST plaadid mälus (dekodeeritud)
const cache = new Map<string, Promise<ImageBitmap | null>>();
function tile(layer: string, z: number, x: number, y: number) {
  const u = url(layer, z, x, y);
  let p = cache.get(u);
  if (p) { cache.delete(u); cache.set(u, p); return p; }
  p = fetchTile(u);
  cache.set(u, p);
  p.then((b) => { if (!b) cache.delete(u); });
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return p;
}

const R_MERC = 6378137;
const mercToLL = (mx: number, my: number): [number, number] => [mx / R_MERC / D, (2 * Math.atan(Math.exp(my / R_MERC)) - Math.PI / 2) / D];
const OUT = 256, GRID = 16;

let emptyPng: ArrayBuffer | null = null;
async function empty(): Promise<ArrayBuffer> {
  if (!emptyPng) emptyPng = await (await new OffscreenCanvas(1, 1).convertToBlob({ type: 'image/png' })).arrayBuffer();
  return emptyPng;
}

/** 3857 plaadi ruudustiku punktide L-EST koordinaadid (vahepealsed punktid arvutatakse lineaarselt). */
function lestGrid(z: number, x: number, y: number) {
  // 3857 plaadi nurgad meetrites
  const size = (2 * Math.PI * R_MERC) / 2 ** z;
  const left = -Math.PI * R_MERC + x * size, top = Math.PI * R_MERC - y * size;
  // L-EST koordinaadid ruudustiku punktides (vahepealsed punktid lineaarselt)
  const g = new Float64Array((GRID + 1) * (GRID + 1) * 2);
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    const [lon, lat] = mercToLL(left + (i / GRID) * size, top - (j / GRID) * size);
    const [e, n] = toLest(lon, lat);
    const k = (j * (GRID + 1) + i) * 2;
    g[k] = e; g[k + 1] = n;
  }
  let eMin = Infinity, eMax = -Infinity, nMin = Infinity, nMax = -Infinity;
  for (let k = 0; k < g.length; k += 2) {
    eMin = Math.min(eMin, g[k]); eMax = Math.max(eMax, g[k]); nMin = Math.min(nMin, g[k + 1]); nMax = Math.max(nMax, g[k + 1]);
  }
  // väljundpiksli suurus meetrites
  const dE = Math.hypot(g[2 * GRID] - g[0], g[2 * GRID + 1] - g[1]) / OUT;
  return { g, eMin, eMax, nMin, nMax, dE };
}

async function renderTile(layer: string, z: number, x: number, y: number, min: number, max: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  const { g, eMin, eMax, nMin, nMax, dE } = lestGrid(z, x, y);
  // sobiv L-EST tase: lähim plaadi lahutusvõimele
  const level = Math.round(Math.log2(4000 / dE));
  if (level < min) return empty();
  const lv = Math.min(level, max);
  const r = res(lv), span = TILE * r;
  const tx0 = Math.floor((eMin - X0) / span), tx1 = Math.floor((eMax - X0) / span);
  const ty0 = Math.floor((nMin - Y0) / span), ty1 = Math.floor((nMax - Y0) / span);
  if (tx0 < 0 || ty0 < 0 || (tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 16) return empty();
  const cols = tx1 - tx0 + 1, rows = ty1 - ty0 + 1;
  const imgs = await Promise.all(Array.from({ length: cols * rows }, (_, k) => tile(layer, lv, tx0 + (k % cols), ty0 + Math.floor(k / cols))));
  // kaarti liigutati edasi: seda plaati pole enam vaja, joonistamine jääb ära (laaditud plaadid jäävad vahemällu)
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (imgs.every((b) => !b)) return empty();
  // lähtepiltide mosaiik: rida 0 on põhjapoolseim
  const mos = new OffscreenCanvas(cols * TILE, rows * TILE);
  const mc = mos.getContext('2d', { willReadFrequently: true })!;
  imgs.forEach((b, k) => { if (b) mc.drawImage(b, (k % cols) * TILE, (rows - 1 - Math.floor(k / cols)) * TILE); });
  const eLeft = X0 + tx0 * span, nTop = Y0 + (ty1 + 1) * span;
  return reproject(g, mc, eLeft, nTop, r);
}

/**
 * WMS kiht, mis on olemas ainult EPSG:3301-s (nt mullakaart, kõrgusmudel): üks GetMap pilt plaadi ala kohta,
 * mis projitseeritakse ümber. min/max on veebikaardi suumid.
 */
async function renderWms(service: string, layers: string, z: number, x: number, y: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  const { g, eMin, eMax, nMin, nMax, dE } = lestGrid(z, x, y);
  const pad = 2 * dE;
  // Maa-ameti WMS paneb iga pildi vasakusse alanurka vesimärgi: küsime pildi allservast WM_PX võrra suurema,
  // nii jääb vesimärk alale, mida ümberprojitseerimisel ei kasutata
  const WM_PX = 40;
  const e0 = eMin - pad, e1 = eMax + pad, n0 = nMin - pad - WM_PX * dE, n1 = nMax + pad;
  const w = Math.min(1024, Math.ceil((e1 - e0) / dE)), h = Math.min(1024, Math.ceil((n1 - n0) / dE));
  // WMS 1.3.0 ja EPSG:3301: telgede järjekord BBOX-is on põhi, ida
  const u = `https://kaart.maaamet.ee/wms/${service}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layers}&STYLES=`
    + `&CRS=EPSG:3301&BBOX=${n0.toFixed(1)},${e0.toFixed(1)},${n1.toFixed(1)},${e1.toFixed(1)}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/png&TRANSPARENT=TRUE`;
  const img = await fetchTile(u);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!img) return empty();
  const mc = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  mc.drawImage(img, 0, 0);
  return reproject(g, mc, e0, n1, (e1 - e0) / w);
}

/** Võtab lähtepildist (vasak ülanurk eLeft/nTop, piksel r meetrit) iga väljundpiksli jaoks värvi. */
async function reproject(g: Float64Array, mc: OffscreenCanvasRenderingContext2D, eLeft: number, nTop: number, r: number): Promise<ArrayBuffer> {
  const mos = mc.canvas;
  const out = new ImageData(OUT, OUT);
  const o = out.data;
  const step = OUT / GRID;
  const W = mos.width, H = mos.height;
  const src = mc.getImageData(0, 0, W, H).data;
  for (let py = 0; py < OUT; py++) {
    const gj = Math.min(GRID - 1, Math.floor(py / step)), fy = py / step - gj;
    for (let px = 0; px < OUT; px++) {
      const gi = Math.min(GRID - 1, Math.floor(px / step)), fx = px / step - gi;
      const k00 = (gj * (GRID + 1) + gi) * 2, k10 = k00 + 2, k01 = k00 + (GRID + 1) * 2, k11 = k01 + 2;
      const e = (g[k00] * (1 - fx) + g[k10] * fx) * (1 - fy) + (g[k01] * (1 - fx) + g[k11] * fx) * fy;
      const n = (g[k00 + 1] * (1 - fx) + g[k10 + 1] * fx) * (1 - fy) + (g[k01 + 1] * (1 - fx) + g[k11 + 1] * fx) * fy;
      // bilineaarne proovivõtt, et tekst ja jooned oleksid sujuvad
      const fxs = (e - eLeft) / r - 0.5, fys = (nTop - n) / r - 0.5;
      const sx = Math.floor(fxs), sy = Math.floor(fys);
      if (sx < 0 || sy < 0 || sx + 1 >= W || sy + 1 >= H) continue;
      const ax = fxs - sx, ay = fys - sy;
      const i00 = (sy * W + sx) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4;
      const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
      const oi = (py * OUT + px) * 4;
      for (let c = 0; c < 4; c++) o[oi + c] = src[i00 + c] * w00 + src[i10 + c] * w10 + src[i01 + c] * w01 + src[i11 + c] * w11;
    }
  }
  const oc = new OffscreenCanvas(OUT, OUT);
  oc.getContext('2d')!.putImageData(out, 0, 0);
  return (await oc.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

let registered = false;
export function registerLest() {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol('lest', async (params, abort) => {
    // lest://kiht/z/x/y?min=..&max=..
    const m = /^lest:\/\/([\w-]+)\/(\d+)\/(\d+)\/(\d+)(?:\?(.*))?$/.exec(params.url);
    if (!m) throw new Error('vigane lest aadress');
    const q = new URLSearchParams(m[5] || '');
    const data = await renderTile(m[1], +m[2], +m[3], +m[4], +(q.get('min') ?? 0), +(q.get('max') ?? 14), abort.signal);
    return { data };
  });
  maplibregl.addProtocol('lestwms', async (params, abort) => {
    // lestwms://teenus/kihid/z/x/y
    const m = /^lestwms:\/\/([\w-]+)\/([\w,-]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
    if (!m) throw new Error('vigane lestwms aadress');
    return { data: await renderWms(m[1], m[2], +m[3], +m[4], +m[5], abort.signal) };
  });
}

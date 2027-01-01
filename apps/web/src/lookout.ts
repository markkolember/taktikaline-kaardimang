import {
  EYE, HOUSE_TOP, SEEN, SPOTTED, TREE_TOP, Terrain, blocks, heightAt, lineOfSight, sightline, terrainAt, viewshed,
  type TerrainGrid, type Viewshed, type Weather,
} from '@tkm/engine';
import { t, type Key } from './i18n';

/**
 * "Mida siit näeb": nähtav ala kaardil ja lihtne silmapiirivaade valitud suunas.
 * Nähtavuse reegel ise on mängumootoris (sight.ts), siin on ainult joonistamine.
 */

/** Kust ja kelle silmadega vaadatakse. Märgid on ainult need, mida kasutaja niikuinii kaardil näeb. */
export interface Lookout {
  grid: TerrainGrid; x: number; y: number; name: string;
  vision: number; light: number; weather: Weather; smokes: { x: number; y: number; r: number }[];
  marks: { x: number; y: number; name: string; color: string }[];
}

/** Nii kaugele näidatakse maastikku; udus vähem. */
const FAR = 3000;
/** Vaate laius (90 kraadi) ja pööramise samm. */
export const FOV = Math.PI / 2;
export const TURN = Math.PI / 4;
export const farOf = (o: Lookout) => Math.min(FAR, o.weather.visibility);
export const compass = (dir: number) => ((Math.round(dir / TURN) % 8) + 8) % 8;

// --- Nähtav ala kaardil: roheline, kollane ja tume ---

export const LOOK_RGBA: Record<number, [number, number, number, number]> = { 0: [12, 16, 22, 125], 1: [255, 214, 64, 85], 2: [52, 211, 100, 110], 255: [0, 0, 0, 0] };

export const lookArea = (o: Lookout): Viewshed => viewshed(o.grid, o.x, o.y, farOf(o), { vision: o.vision, light: o.light, weather: o.weather, smokes: o.smokes });

/** Nähtav ala kogu mänguala ruudustikuna (4 baiti ruudu kohta), et üksuse liikudes ala sujuvalt muutuks. */
export function areaGrid(g: { w: number; h: number }, v: Viewshed): Uint8ClampedArray {
  const out = new Uint8ClampedArray(g.w * g.h * 4);
  for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) out.set(LOOK_RGBA[v.data[j * v.w + i]], ((v.cy + j) * g.w + v.cx + i) * 4);
  return out;
}

/** Kui suur osa ümbruse maastikust on näha (protsentides). */
export function seenShare(v: Viewshed): number {
  let seen = 0, all = 0;
  for (const c of v.data) { if (c !== 255) all++; if (c === SEEN || c === SPOTTED) seen++; }
  return all ? Math.round((100 * seen) / all) : 0;
}

/** Üks lause otse ees oleva suuna kohta. */
export function lookText(o: Lookout, dir: number): string {
  const s = sightline(o.grid, o.x, o.y, dir, farOf(o));
  return `${t(`look_dir_${compass(dir)}` as Key)}: ${t(`look_${s.by ?? 'free'}` as Key).replace('{d}', String(Math.round(s.d / 10) * 10))}`;
}

// --- Silmapiirivaade: iga veerg joonistatakse kaugemast lähemani, lähem maapind katab kaugema ---

type Rgb = [number, number, number];
const GROUND: Record<number, Rgb> = {
  [Terrain.open]: [150, 168, 92], [Terrain.forest]: [86, 104, 62], [Terrain.swamp]: [140, 132, 84], [Terrain.water]: [86, 140, 178], [Terrain.town]: [160, 148, 134], [Terrain.road]: [150, 146, 138],
  [Terrain.smallRoad]: [150, 146, 138], [Terrain.gravel]: [170, 150, 118], [Terrain.track]: [120, 112, 84], [Terrain.bog]: [150, 128, 84],
};
const TREE: Rgb = [34, 74, 44], HOUSE: Rgb = [138, 84, 70], SKY: Rgb = [196, 214, 224], SMOKE: Rgb = [226, 228, 230];
/** Kõrgust venitatakse, sest Eesti maastik on muidu peaaegu sirge joon: pikslit ühe kraadi kohta. */
const PX_DEG = 16;

export function drawSketch(canvas: HTMLCanvasElement, o: Lookout, dir: number) {
  const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!W || !H) return;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const far = farOf(o), g = o.grid, eye = heightAt(g, o.x, o.y) + EYE, mid = H * 0.6, night = 1 - 0.55 * (1 - o.light);
  const yOf = (rise: number, d: number) => mid - (Math.atan2(rise, d) * 180 * PX_DEG) / Math.PI;
  // kaugus muudab värvi taevakarva, öösel on kõik tumedam
  const paint = (c: Rgb, d: number) => { const k = 0.6 * Math.min(1, d / far); return `rgb(${c.map((v, i) => Math.round((v * (1 - k) + SKY[i] * k) * night)).join()})`; };
  ctx.fillStyle = paint(SKY, 0); ctx.fillRect(0, 0, W, H);
  const dist: number[] = [];
  for (let d = g.cell; d <= far; d += d < 1000 ? g.cell : 2 * g.cell) dist.push(d);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= g.w * g.cell && y <= g.h * g.cell;
  const COL = 2;
  for (let px = 0; px < W; px += COL) {
    const a = dir + ((px + COL / 2) / W - 0.5) * FOV, dx = Math.sin(a), dy = -Math.cos(a);
    let top = Infinity;
    for (let i = dist.length - 1; i >= 0; i--) {
      const d = dist[i], x = o.x + dx * d, y = o.y + dy * d;
      if (!inside(x, y)) continue;
      const cls = terrainAt(g, x, y), rise = heightAt(g, x, y) - eye, gy = yOf(rise, d);
      ctx.fillStyle = paint(GROUND[cls] ?? GROUND[0], d); ctx.fillRect(px, gy, COL, H - gy);
      // harja joon seal, kus lähem maapind varjab kaugema
      if (gy < top - 0.5 && top !== Infinity) { ctx.fillStyle = paint([70, 78, 48], d); ctx.fillRect(px, gy, COL, 1); }
      top = Math.min(top, gy);
      if (blocks(cls)) {
        // hõre metsariba kumab läbi, umbes 100 m metsa on juba läbipaistmatu (sama reegel mis mängus)
        const step = i ? d - dist[i - 1] : d, ty = yOf(rise + (cls === Terrain.forest ? TREE_TOP * (0.88 + 0.12 * Math.sin(x * 0.11 + y * 0.17)) : HOUSE_TOP), d);
        ctx.globalAlpha = 1 - 0.45 ** (step / 25);
        ctx.fillStyle = paint(cls === Terrain.forest ? TREE : HOUSE, d); ctx.fillRect(px, ty, COL, gy - ty);
        ctx.globalAlpha = 1;
      }
      if (o.smokes.some((s) => Math.hypot(s.x - x, s.y - y) < s.r)) {
        const ty = yOf(rise + 20, d);
        ctx.globalAlpha = 0.7; ctx.fillStyle = paint(SMOKE, d); ctx.fillRect(px, ty, COL, gy - ty); ctx.globalAlpha = 1;
      }
    }
  }
  labels(ctx, o, dir, W, yOf, eye, far);
}

/** Ilmakaared, otse ees suuna joon ja nähtavad märgid koos kaugusega. */
function labels(ctx: CanvasRenderingContext2D, o: Lookout, dir: number, W: number, yOf: (rise: number, d: number) => number, eye: number, far: number) {
  const H = ctx.canvas.clientHeight, off = (a: number) => Math.atan2(Math.sin(a - dir), Math.cos(a - dir)), xOf = (a: number) => (off(a) / FOV + 0.5) * W;
  const text = (s: string, x: number, y: number, color: string) => {
    const half = ctx.measureText(s).width / 2, cx = Math.max(half + 3, Math.min(W - half - 3, x));
    ctx.strokeStyle = 'rgba(8,12,16,.85)'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeText(s, cx, y);
    ctx.fillStyle = color; ctx.fillText(s, cx, y);
  };
  ctx.textAlign = 'center'; ctx.font = '600 12px system-ui, sans-serif';
  for (let k = 0; k < 8; k++) {
    if (Math.abs(off(k * TURN)) > FOV / 2 + 0.001) continue;
    ctx.fillStyle = 'rgba(8,12,16,.7)'; ctx.fillRect(xOf(k * TURN) - 0.5, H - 22, 1, 6);
    text(t(`look_c_${k}` as Key), xOf(k * TURN), H - 5, '#fff');
  }
  ctx.font = '11px system-ui, sans-serif';
  const seen = o.marks.map((m) => ({ ...m, d: Math.hypot(m.x - o.x, m.y - o.y), a: Math.atan2(m.x - o.x, o.y - m.y) }))
    .filter((m) => m.d > 15 && m.d <= far && Math.abs(off(m.a)) < FOV / 2 && lineOfSight(o.grid, o.x, o.y, m.x, m.y))
    .sort((a, b) => a.d - b.d).slice(0, 9);
  seen.forEach((m, i) => {
    const x = xOf(m.a), y = yOf(heightAt(o.grid, m.x, m.y) + EYE - eye, m.d), row = 13 + (i % 3) * 14;
    ctx.strokeStyle = m.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, row + 3); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = m.color; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    text(`${m.name} ${Math.round(m.d / 10) * 10} m`, x, row, '#fff');
  });
}

// --- Vaate kast kaardi all servas ---

const EYE_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
export const eyeIcon = EYE_SVG;

export function lookBoxHtml(o: Lookout, dir: number, share: number, esc: (s: unknown) => string): string {
  const b = (id: string, label: Key, text: string) => `<button data-look="${id}" title="${esc(t(label))}" aria-label="${esc(t(label))}">${text}</button>`;
  const key = (cls: number, label: Key) => `<span><i style="background:rgb(${LOOK_RGBA[cls].slice(0, 3).join()})"></i>${esc(t(label))}</span>`;
  return `<header><b>${esc(t('look'))}: ${esc(o.name)}</b><button data-look="pick">${esc(t('lookPick'))}</button>${b('close', 'close', '✕')}</header>
    <p>${esc(lookText(o, dir))}</p>
    <div class="pic">${b('left', 'lookLeft', '◀')}<canvas data-keep role="img" aria-label="${esc(lookText(o, dir))}"></canvas>${b('right', 'lookRight', '▶')}</div>
    <p class="keys">${key(SPOTTED, 'lookSpot')}${key(SEEN, 'lookSeen')}${key(0, 'lookHidden')}</p>
    <p class="small">${esc(t('lookShare').replace('{n}', String(share)).replace('{d}', String(Math.round(farOf(o) / 100) / 10).replace('.', t('lookComma'))))} ${esc(t(o.grid.elev ? 'lookNote' : 'lookNoElev'))}</p>`;
}

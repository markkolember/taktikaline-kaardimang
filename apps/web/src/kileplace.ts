/**
 * KIHT: FRONTEND. Kile paigutamise vaade: kile on kaardi kõrval (telefonis kohal) ja kasutaja klõpsab kordamööda sama koordinaatvõrgu
 * punkti kilel ja kaardil, kaks korda. Mõlemat saab samal ajal nihutada ja suumida. Kaardi peal on läbipaistev kate, et klõps ei
 * valiks üksusi ega annaks käske.
 */
import { Marker, type Map as MLMap } from 'maplibre-gl';
import { forward } from 'mgrs';
import { lang, t } from './i18n';
import { info } from './help';
import { meters, turn, type Px } from './kilegeo';
import type { LngLat } from './plan';
import type { Opened } from './kilefile';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Placed { canvas: HTMLCanvasElement; px: [Px, Px]; at: [LngLat, LngLat] }
interface Options {
  /** Näitab kilet kaardil proovina; null võtab selle ära. */
  preview: (p: Placed | null) => void;
  /** Kasutaja vajutas „Valmis“ või loobus (null). */
  done: (p: Placed | null) => void;
}

/** Nihutamine, suumimine ja klõps ühes elemendis: hiir, rullik, üks või kaks sõrme. */
function gestures(el: HTMLElement, o: { pan: (dx: number, dy: number) => void; zoom: (k: number, x: number, y: number) => void; click: (x: number, y: number) => void }) {
  const on = new Map<number, { x: number; y: number }>();
  let moved = 0, many = false;
  const at = (e: PointerEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  el.onpointerdown = (e) => { if (e.button > 1) return; e.preventDefault(); el.setPointerCapture(e.pointerId); if (!on.size) { moved = 0; many = false; } on.set(e.pointerId, at(e)); if (on.size > 1) many = true; };
  el.onpointermove = (e) => {
    const was = on.get(e.pointerId), now = at(e);
    if (!was) return;
    const other = [...on].find(([id]) => id !== e.pointerId)?.[1];
    on.set(e.pointerId, now);
    moved += Math.hypot(now.x - was.x, now.y - was.y);
    // alla paari piksli on käe värin, mitte nihutamine
    if (!other) { if (moved > (e.pointerType === 'touch' ? 8 : 3)) o.pan(now.x - was.x, now.y - was.y); return; }
    o.pan((now.x - was.x) / 2, (now.y - was.y) / 2);
    const d0 = Math.hypot(was.x - other.x, was.y - other.y), d1 = Math.hypot(now.x - other.x, now.y - other.y);
    if (d0 > 5) o.zoom(d1 / d0, (now.x + other.x) / 2, (now.y + other.y) / 2);
  };
  el.onpointerup = (e) => {
    if (!on.delete(e.pointerId) || on.size || many || e.button || moved > (e.pointerType === 'touch' ? 8 : 3)) return;
    const p = at(e); o.click(p.x, p.y);
  };
  el.onpointercancel = (e) => { on.delete(e.pointerId); };
  el.onwheel = (e) => { e.preventDefault(); const p = at(e); o.zoom(2 ** (-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 30 : e.deltaY)) / 200), p.x, p.y); };
  el.oncontextmenu = (e) => e.preventDefault();
}

/** Avab paigutamise vaate. `first` = juba joonistatud esimene leht. */
export function placeKile(map: MLMap, file: Opened, first: HTMLCanvasElement, o: Options) {
  let canvas = first, pts: Px[] = [], at: LngLat[] = [], s = 1, x = 0, y = 0, marks: Marker[] = [], over = false;
  const app = document.getElementById('app')!, box = document.createElement('section'), cover = document.createElement('div');
  box.id = 'kile'; cover.className = 'kcover';
  box.innerHTML = `<header><b>${esc(t('kilePlace'))}${info('kiled')}</b><button type="button" class="kx" aria-label="${esc(t('cancel'))}">✕</button></header>
    <p class="kstep" role="status" aria-live="polite"></p>
    ${file.pages > 1 ? `<label class="kpage">${esc(t('kilePage'))} <input type="number" data-kpage min="1" max="${file.pages}" value="1"> / ${file.pages}</label>` : ''}
    <div class="kview"></div>
    <footer><button type="button" class="kminus" aria-label="${esc(t('kileOut'))}">−</button><button type="button" class="kplus" aria-label="${esc(t('kileIn'))}">+</button><button type="button" class="kback">${esc(t('kileBack'))}</button><button type="button" class="kok on">${esc(t('kileDone'))}</button></footer>`;
  const q = <T extends HTMLElement>(c: string) => box.querySelector<T>(c)!, view = q<HTMLDivElement>('.kview');
  app.prepend(box); map.getContainer().append(cover); document.body.classList.add('kile-on');

  // --- kile vaade ---
  const draw = () => {
    canvas.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    view.querySelectorAll('.kpt').forEach((e) => e.remove());
    pts.forEach((p, i) => { const e = document.createElement('i'); e.className = 'kpt'; e.dataset.n = String(i + 1); e.style.left = `${x + p[0] * s}px`; e.style.top = `${y + p[1] * s}px`; view.append(e); });
  };
  const whole = () => { const w = view.clientWidth, h = view.clientHeight; s = Math.min(w / canvas.width, h / canvas.height) || 1; x = (w - canvas.width * s) / 2; y = (h - canvas.height * s) / 2; draw(); };
  const zoom = (k: number, cx: number, cy: number) => { const n = Math.max(0.01, Math.min(8, s * k)); x = cx - ((cx - x) * n) / s; y = cy - ((cy - y) * n) / s; s = n; draw(); };
  const show = (c: HTMLCanvasElement) => { view.replaceChildren(c); canvas = c; whole(); };

  // --- sammud ---
  const onKile = () => pts.length < 2 && pts.length === at.length, onMap = () => pts.length > at.length;
  const ready = (): Placed | null => (at.length === 2 ? { canvas, px: [pts[0], pts[1]], at: [at[0], at[1]] } : null);
  const step = () => {
    const n = pts.length + at.length, p = ready(), deg = p ? turn(p.px, p.at) : 0;
    const num = (v: number, d: number) => v.toFixed(d).replace('.', lang() === 'en' ? '.' : ','), far = p ? meters(...p.at) : 0;
    const place = (c: LngLat) => { try { return forward(c, 4).replace(/^(\d+[A-Z])([A-Z]{2})(\d{4})(\d{4})$/, '$1 $2 $3 $4'); } catch { return ''; } };
    q('.kstep').innerHTML = p
      ? `<b>${esc(t('kileCheck'))}</b> ${esc(t('kileFit').replace('{m}', far >= 1000 ? `${num(far / 1000, 2)} km` : `${Math.round(far)} m`).replace('{d}', num(deg, 1)))}${Math.abs(deg) > 15 ? ` <em>${esc(t('kileTurned'))}</em>` : ''}`
      : `<b>${n + 1}/4</b> ${esc(t((['kile1', 'kile2', 'kile3', 'kile4'] as const)[n]))}${at.length ? ` <small>1: ${esc(place(at[0]))}</small>` : ''}`;
    box.classList.toggle('now', onKile()); cover.classList.toggle('now', onMap());
    q<HTMLButtonElement>('.kback').disabled = !n; q<HTMLButtonElement>('.kok').disabled = !p;
    for (const m of marks) m.remove();
    marks = at.map((c, i) => { const e = document.createElement('i'); e.className = 'kpt'; e.dataset.n = String(i + 1); return new Marker({ element: e }).setLngLat(c).addTo(map); });
    draw(); o.preview(p);
  };
  gestures(view, { zoom, pan: (dx, dy) => { x += dx; y += dy; draw(); }, click: (cx, cy) => {
    const p: Px = [(cx - x) / s, (cy - y) / s];
    if (!onKile() || p[0] < 0 || p[1] < 0 || p[0] > canvas.width || p[1] > canvas.height) return;
    // liiga lähestikku punktidest tuleks vale mõõtkava
    if (pts.length && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < Math.max(canvas.width, canvas.height) / 20) { q('.kstep').innerHTML = `<em>${esc(t('kileNear'))}</em>`; return; }
    pts.push(p); step();
  } });
  gestures(cover, {
    pan: (dx, dy) => map.panBy([-dx, -dy], { duration: 0 }),
    zoom: (k, cx, cy) => map.zoomTo(map.getZoom() + Math.log2(k), { around: map.unproject([cx, cy]), duration: 0 }),
    click: (cx, cy) => {
      if (!onMap()) return;
      const c = map.unproject([cx, cy]);
      if (at.length && meters(at[0], [c.lng, c.lat]) < 20) { q('.kstep').innerHTML = `<em>${esc(t('kileNear'))}</em>`; return; }
      at.push([c.lng, c.lat]); step();
    },
  });

  // --- nupud ja lõpetamine ---
  const end = (p: Placed | null) => {
    if (over) return;
    over = true;
    removeEventListener('keydown', key, true); size.disconnect();
    for (const m of marks) m.remove();
    box.remove(); cover.remove(); document.body.classList.remove('kile-on');
    file.close(); o.preview(null); o.done(p);
  };
  // klahvid ei tohi paigutamise ajal mängule mõjuda (tühik paneks selle seisma)
  const key = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(null); } };
  addEventListener('keydown', key, true);
  const mid = (k: number) => zoom(k, view.clientWidth / 2, view.clientHeight / 2);
  q('.kminus').onclick = () => mid(1 / 1.5); q('.kplus').onclick = () => mid(1.5);
  q('.kx').onclick = () => end(null); q('.kok').onclick = () => end(ready());
  q('.kback').onclick = () => { (pts.length > at.length ? pts : at).pop(); step(); };
  const page = box.querySelector<HTMLInputElement>('.kpage input');
  if (page) page.onchange = async () => {
    const n = Math.max(1, Math.min(file.pages, Math.round(+page.value) || 1));
    page.value = String(n); page.disabled = true;
    const c = await file.page(n).catch(() => null);
    page.disabled = false;
    if (over) return;
    if (!c) { q('.kstep').innerHTML = `<em>${esc(t('kileBad'))}</em>`; return; }
    pts = []; at = []; show(c); step();
  };
  // akna suuruse muutudes jääb kile keskkoht paigale
  let w0 = 0, h0 = 0;
  const size = new ResizeObserver(() => { const w = view.clientWidth, h = view.clientHeight; if (!w0) whole(); else { x += (w - w0) / 2; y += (h - h0) / 2; draw(); } w0 = w; h0 = h; });
  show(canvas); step(); size.observe(view);
}

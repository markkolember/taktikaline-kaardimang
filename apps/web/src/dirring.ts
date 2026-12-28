/**
 * KIHT: FRONTEND. Ring aktiivsete üksuste ümber: nupust „Liikumine“ tõmmatakse nool sinna, kuhu üksused lähevad, ja nupust „Vaatlus“
 * sinna, kuhu nad vaatavad. Siin on ainult kuju ja lohistamine; käsu või plaani muudatuse teeb main.ts.
 */
import type { Map as MLMap } from 'maplibre-gl';
import { t } from './i18n';
import type { LngLat } from './plan';
import { farEnough } from './picker';

export type RingKind = 'move' | 'look';
export interface RingState {
  /** Üksuste kohad kaardil. */
  pts: LngLat[];
  /** Praegused suunad kraadides põhjast päripäeva. */
  move: number; look: number;
}
const SVG = 'http://www.w3.org/2000/svg', KINDS: RingKind[] = ['move', 'look'];
/** Nupud ei tohi teineteist katta. */
const GAP = 50;

export const middle = (pts: LngLat[]): LngLat => [0, 1].map((i) => pts.reduce((n, p) => n + p[i], 0) / pts.length) as LngLat;

export class DirRing {
  private el = document.createElement('div');
  private ring = document.createElementNS(SVG, 'circle');
  private arrow = document.createElementNS(SVG, 'line');
  private label = document.createElement('output');
  private btn: Record<RingKind, HTMLButtonElement>;
  private state: RingState | null = null;
  private drag: { kind: RingKind; from: { x: number; y: number }; to: { x: number; y: number } | null } | null = null;

  constructor(private map: MLMap, private done: (kind: RingKind, to: LngLat, add: boolean) => void) {
    this.el.id = 'dirring'; this.el.hidden = true;
    const svg = document.createElementNS(SVG, 'svg');
    svg.innerHTML = '<defs><marker id="drTip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="context-stroke"/></marker></defs>';
    this.arrow.setAttribute('marker-end', 'url(#drTip)');
    svg.append(this.ring, this.arrow);
    this.btn = Object.fromEntries(KINDS.map((k) => [k, this.handle(k)])) as Record<RingKind, HTMLButtonElement>;
    this.el.append(svg, this.btn.move, this.btn.look, this.label);
    map.getContainer().append(this.el);
    map.on('move', () => this.paint());
    map.on('resize', () => this.paint());
  }

  private handle(kind: RingKind) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.dir = kind;
    const at = (e: PointerEvent) => { const r = this.map.getContainer().getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    b.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); this.drag = { kind, from: at(e), to: null }; };
    b.onpointermove = (e) => { const d = this.drag; if (!d || (!d.to && !farEnough(d.from, at(e)))) return; d.to = at(e); this.paint(); };
    b.onpointerup = (e) => { const d = this.drag; this.drag = null; this.paint(); if (d?.to) this.done(kind, this.map.unproject([d.to.x, d.to.y]).toArray() as LngLat, e.shiftKey); };
    b.onpointercancel = () => this.cancel();
    return b;
  }
  /** Katkestab pooleli noole. */
  cancel(): boolean { const on = !!this.drag; this.drag = null; this.paint(); return on; }

  set(s: RingState | null) { this.state = s?.pts.length ? s : null; if (!this.state) this.drag = null; this.paint(); }

  private paint() {
    const s = this.state;
    this.el.hidden = !s;
    if (!s) return;
    const mid = middle(s.pts), c = this.map.project(mid), box = this.map.getContainer(), max = Math.min(box.clientWidth, box.clientHeight) * 0.38;
    const r = Math.max(58, Math.min(max, 28 + Math.max(...s.pts.map((p) => { const q = this.map.project(p); return Math.hypot(q.x - c.x, q.y - c.y); }))));
    const set = (el: Element, o: Record<string, number>) => { for (const [k, v] of Object.entries(o)) el.setAttribute(k, String(Math.round(v))); };
    set(this.ring, { cx: c.x, cy: c.y, r });
    const off = ((s.look - s.move + 540) % 360) - 180, look = Math.abs(off) < GAP ? s.move + (off < 0 ? -GAP : GAP) : s.look, d = this.drag;
    for (const k of KINDS) {
      const a = (((k === 'move' ? s.move : look) - this.map.getBearing()) * Math.PI) / 180, at = d?.to && d.kind === k ? d.to : { x: c.x + Math.sin(a) * r, y: c.y - Math.cos(a) * r };
      Object.assign(this.btn[k].style, { left: `${at.x}px`, top: `${at.y}px` });
      const name = t(k === 'move' ? 'ringMove' : 'ringLook');
      if (this.btn[k].textContent !== name) { this.btn[k].textContent = name; this.btn[k].title = t(k === 'move' ? 'ringMoveH' : 'ringLookH'); }
    }
    this.arrow.style.display = d?.to ? '' : 'none';
    this.label.hidden = !(d?.to && d.kind === 'move');
    if (!d?.to) return;
    this.arrow.dataset.kind = d.kind;
    set(this.arrow, { x1: c.x, y1: c.y, x2: d.to.x, y2: d.to.y });
    const m = this.map.unproject([d.to.x, d.to.y]).distanceTo(this.map.unproject(c));
    this.label.textContent = m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
    Object.assign(this.label.style, { left: `${(c.x + d.to.x) / 2}px`, top: `${(c.y + d.to.y) / 2}px` });
  }
}

/**
 * KIHT: FRONTEND. Mitme üksuse valimine kaardil ja kaardi nihutamine.
 * Vasaku nupuga tühjalt kohalt vedades tekib vaba kontuur, kaks klõpsu tühjal kohal annavad ristküliku. Kaarti nihutab hiire keskmine nupp
 * või tühik koos vasaku nupuga. Puuteekraanil nihutab sõrm kaarti; paigal hoitud sõrm hakkab joonistama ja liigutamata avab menüü.
 * Siin on ainult liigutused; kes ala sisse jäi ja kas teda valida tohib, otsustab main.ts.
 */
import type { Map as MLMap, MapMouseEvent, MapTouchEvent } from 'maplibre-gl';
import type { LngLat } from './plan';

export type XY = [number, number];
type At = { x: number; y: number };
/** Väiksem nihe on klõps, mitte lohistamine: käsi võib nupule vajutades väriseda. Sama piir on kaardi enda klõpsul. */
const DRAG_MIN = 3;
export const farEnough = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y) >= DRAG_MIN;
/** Valikule lisamise klahv nagu enamikus programmides: Ctrl, Macil Cmd. */
export const adding = (e: { ctrlKey: boolean; metaKey: boolean }) => e.ctrlKey || e.metaKey;
/** Kui kaua sõrm peab paigal olema, enne kui kaardi nihutamise asemel algab joonistamine. */
const HOLD_MS = 350;

/** Kas punkt on kontuuri sees. Kontuur suletakse ise. */
export function inside([x, y]: XY, ring: XY[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
export const rect = (a: At, b: At): XY[] => [[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y]];

export interface PickerOptions {
  /** Kas praegu tohib üksusi valida (joonistamise ja muude tööriistade ajal ei tohi). */
  can: () => boolean;
  /** Kas selles kohas pole midagi, mida lohistada. */
  empty: (at: At, touch: boolean) => boolean;
  /** Valmis ala ekraani punktides. `add` = Ctrl (Macil Cmd) all: ala lisab valikule, muidu teeb uue valiku. */
  done: (ring: XY[], add: boolean) => void;
  /** Sõrme hoiti tühjal kohal paigal ja lasti lahti: paremklõpsu vaste. */
  held: (at: At) => void;
}

export class Picker {
  /** Nupp „Vali ala“: järgmine klõps on nurk ka siis, kui klõps muidu annaks liikumiskäsu, ja sõrm joonistab kohe. */
  armed = false;
  private line: XY[] = [];
  private corner: LngLat | null = null;
  private mouse: At = { x: 0, y: 0 };
  private press: At = { x: 0, y: 0 };
  private hold = 0;
  private pan: At | null = null;
  private space = false;
  private svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');

  constructor(private map: MLMap, private o: PickerOptions) {
    this.svg.classList.add('picker'); this.svg.append(this.shape);
    map.getContainer().append(this.svg);
    // MapLibre enda tõstuklahviga raam suumiks kaarti
    map.boxZoom.disable();
    map.getContainer().addEventListener('pointerdown', (e) => { this.press = { x: e.clientX, y: e.clientY }; }, true);
    map.on('mousedown', (e) => this.down(e));
    map.on('touchstart', (e) => this.touch(e));
    map.on('touchmove', (e) => { if (this.line.length) { this.quiet(e); this.draw(e.point); } else clearTimeout(this.hold); });
    map.on('touchend', (e) => { if (this.line.length > 1) this.quiet(e); this.up(true, false); });
    map.on('touchcancel', () => this.cancel());
    map.on('move', () => this.paint());
    // hiire võib lahti lasta ka väljaspool kaarti
    window.addEventListener('mousemove', (e) => {
      const r = map.getContainer().getBoundingClientRect(), at = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (this.pan) { map.panBy([this.pan.x - at.x, this.pan.y - at.y], { animate: false }); this.pan = at; }
      this.mouse = at;
      if (this.line.length) this.draw(at); else if (this.corner) this.paint();
    });
    window.addEventListener('mouseup', (e) => { if (this.pan) { this.pan = null; this.cursor(); } this.up(false, adding(e)); });
    window.addEventListener('blur', () => { this.space = false; this.pan = null; this.cursor(); });
  }

  /** Joonistatakse kontuuri: üksuste lohistamine ja pikk vajutus ootavad. */
  get busy() { return this.line.length > 0; }
  /** Kaarti nihutatakse või tühik on all: üksused jäävad paigale. */
  get panning() { return this.space || !!this.pan; }
  get spaceDown() { return this.space; }
  /** Kaardi nihutamise lõpp ei ole klõps: MapLibre unustab nihutades vajutuse koha ja saadaks selle klõpsuna edasi. */
  dragged(e: MouseEvent) { return farEnough(this.press, { x: e.clientX, y: e.clientY }); }
  /** Esimene nurk on pandud ja oodatakse vastasnurka. */
  get waiting() { return !!this.corner; }

  /** Tühik all või lahti. Tagastab lahtilaskmisel, kas vahepeal nihutati kaarti. */
  private panned = false;
  spaceKey(on: boolean): boolean {
    if (on && !this.space) this.panned = false;
    this.space = on; this.cursor();
    return this.panned;
  }
  private cursor() { this.map.getContainer().classList.toggle('panning', this.panning); }

  private down(e: MapMouseEvent) {
    const b = e.originalEvent.button, at = { x: e.point.x, y: e.point.y };
    if (b === 1 || (b === 0 && this.space)) {
      e.preventDefault(); e.originalEvent.preventDefault();
      this.pan = at; this.panned = true; this.cursor();
      return;
    }
    if (b !== 0 || !this.o.can() || !(this.armed || this.o.empty(at, false))) return;
    e.preventDefault();
    this.start(at);
  }
  private touch(e: MapTouchEvent) {
    clearTimeout(this.hold);
    if (e.points.length !== 1) return this.stop();
    const at = { x: e.point.x, y: e.point.y };
    if (!this.o.can() || !(this.armed || this.o.empty(at, true))) return;
    if (this.armed) { e.preventDefault(); return this.start(at); }
    this.hold = window.setTimeout(() => { this.start(at); navigator.vibrate?.(15); }, HOLD_MS);
  }
  /** Brauser ei tohi joonistamist kerimiseks pidada: muidu jääks järgmine puudutus klõpsuta. */
  private quiet(e: MapTouchEvent) { if (e.originalEvent.cancelable) e.originalEvent.preventDefault(); }
  private start(at: At) { this.map.dragPan.disable(); this.line = [[at.x, at.y]]; this.paint(); }
  private draw(at: At) {
    const [x, y] = this.line[this.line.length - 1];
    if (!farEnough({ x, y }, at)) return;
    this.line.push([at.x, at.y]); this.paint();
  }
  private up(touch: boolean, add: boolean) {
    clearTimeout(this.hold);
    if (!this.line.length) return;
    const ring = this.line, armed = this.armed;
    this.stop();
    // liigutamata vajutus on klõps (selle saab kaardi klõpsu kuulaja), sõrmega paigal hoidmine aga menüü
    if (ring.length === 1) { if (touch && !armed) this.o.held({ x: ring[0][0], y: ring[0][1] }); return; }
    this.finish(ring, add);
  }
  private finish(ring: XY[], add: boolean) { this.cancel(); this.o.done(ring, add); }

  /** Klõps tühjal kohal: esimene on nurk, teine vastasnurk. Samas kohas korratud klõps loobub. */
  click(ll: LngLat, at: At, add: boolean) {
    if (!this.corner) { this.corner = ll; this.mouse = at; return this.paint(); }
    const a = this.map.project(this.corner);
    if (farEnough(a, at)) this.finish(rect(a, at), add); else this.cancel();
  }

  private stop() {
    clearTimeout(this.hold);
    if (this.line.length) this.map.dragPan.enable();
    this.line = []; this.paint();
  }
  cancel() { this.armed = false; this.corner = null; this.stop(); }

  private paint() {
    const a = this.corner && this.map.project(this.corner);
    const pts = this.line.length ? this.line : a ? rect(farEnough(a, this.mouse) ? a : { x: a.x - 5, y: a.y - 5 }, farEnough(a, this.mouse) ? this.mouse : { x: a.x + 5, y: a.y + 5 }) : [];
    this.shape.setAttribute('points', pts.map((p) => p.map(Math.round).join()).join(' '));
  }
}

/**
 * KIHT: FRONTEND. Päike või öösel kuu kaardi servas, õiges ilmakaares, ja pilved selle ümber pilvisuse järgi.
 * Asukoha arvutab mängumootor (packages/engine/src/sky.ts). Pilt on kaardi peal, kuid menüüde all ega püüa klõpse.
 */
import type { Map as MLMap } from 'maplibre-gl';
import { skyAt, type SkyBody, type SkyPlace } from '@tkm/engine';
import { t } from './i18n';
import './sky.css';

/** Mis hetke ja kohta näidata; `cloud` on pilvisus protsentides. */
export interface SkyNow { sc: SkyPlace; t: number; cloud: number }

// --- Kirjeldus tekstina: ilma juures menüüs ja ekraanilugejale ---

const describe = (b: SkyBody) => t(b.kind === 'sun' ? 'sky_sun' : b.alt < 0 ? 'sky_down' : 'sky_moon')
  .replace('{az}', String(Math.round(b.az) % 360)).replace('{alt}', String(Math.max(0, Math.round(b.alt)))).replace('{lit}', String(Math.round(b.lit * 100)));
export const skyText = (sc: SkyPlace, sec: number) => describe(skyAt(sc, sec));

// --- Pildid: päike, kuu õiges faasis ja pilved ---

const sunSvg = (alt: number) => {
  const color = alt < 6 ? '#ff9a3c' : '#ffd23f';
  const rays = Array.from({ length: 8 }, (_, i) => `<path d="M32 13V7" transform="rotate(${i * 45} 32 32)"/>`).join('');
  return `<g stroke="#5a3a00" stroke-width="5" stroke-linecap="round">${rays}</g><g stroke="${color}" stroke-width="3" stroke-linecap="round">${rays}</g><circle cx="32" cy="32" r="14" fill="${color}" stroke="#5a3a00" stroke-width="1.2"/>`;
};
/** Valge osa: pool ringi ja varjupiir, mis on ellipsi kaar. Kahanev kuu on peegelpildis. */
function moonSvg(b: SkyBody): string {
  const r = 14, rx = (Math.abs(1 - 2 * b.lit) * r).toFixed(2);
  return `<circle cx="32" cy="32" r="${r}" fill="#26324a" stroke="#dfe7f5" stroke-width="1.2" ${b.alt < 0 ? 'stroke-dasharray="3 3"' : ''}/>
    <path transform="translate(32 32) scale(${b.waxing ? 1 : -1} 1)" d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx} ${r} 0 0 ${b.lit < 0.5 ? 0 : 1} 0 ${-r}Z" fill="#f4f1df"/>`;
}
/** Pilvede kohad ketta ümber lisamise järjekorras: [x, y, suurus]. Lauspilves taevas katab ka suure osa kettast. */
const PUFFS = [[47, 45, 1], [17, 43, 0.9], [46, 19, 0.75], [18, 20, 0.75], [32, 50, 1.05], [33, 35, 1]];
function cloudsSvg(cloud: number, night: boolean): string {
  const n = cloud < 10 ? 0 : Math.min(PUFFS.length, Math.ceil(cloud / 19)), k = cloud / 100;
  // tihedam pilv on tumedam
  const shade = Math.round((night ? 150 : 250) - 60 * k), fill = `rgb(${shade},${shade + 3},${shade + (night ? 18 : 5)})`;
  return PUFFS.slice(0, n).map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M-10 6a5 5 0 0 1 0-10a7 7 0 0 1 12.5-2.5a5.5 5.5 0 0 1 7.5 5.5a3.6 3.6 0 0 1 0 7z" fill="${fill}" fill-opacity=".93" stroke="#37444d" stroke-width="1"/>`).join('');
}

// --- Koht kaardi servas ---

/** Nupud ja kastid kaardi peal, mille alla pilt ei tohi jääda. */
const BUSY = '#left, #right, #flyout, #mapBtns, .handle, .hud, #whoami, #compass, #mapshow, #advice, #tombar, #lookbox, #radio, #map .maplibregl-ctrl';

/** Kõrvalekalded õigest suunast proovimise järjekorras: 0, ±5 … ±60 kraadi. */
const OFFSETS = [0, ...Array.from({ length: 12 }, (_, i) => [i + 1, -i - 1]).flat()].map((k) => (k * 5 * Math.PI) / 180);

/**
 * Suund ekraanil arvestab kaardi pööret ja kallet: kaldu vaates lüheneb maapind vaatesuunas, nii et pilt
 * jääb samasse suunda kui kaardil keskpunktist sinna tõmmatud joon. Kui serval on nupp, nihkub pilt sama joont pidi sissepoole.
 */
function place(map: MLMap, host: HTMLElement, size: number, az: number): [number, number] {
  const a = ((az - map.getBearing()) * Math.PI) / 180, box = host.getBoundingClientRect();
  const dir = Math.atan2(Math.sin(a), Math.cos(a) * Math.cos((map.getPitch() * Math.PI) / 180));
  const half = size / 2 + 4, cx = box.width / 2, cy = box.height / 2;
  const busy = [...document.querySelectorAll(BUSY)].map((e) => ({ r: e.getBoundingClientRect(), on: getComputedStyle(e).visibility !== 'hidden' }))
    .filter(({ r, on }) => on && r.width && r.height).map(({ r }) => r);
  const free = (x: number, y: number) => !busy.some((r) => box.left + x + half > r.left && box.left + x - half < r.right && box.top + y + half > r.top && box.top + y - half < r.bottom);
  const ray = (angle: number) => {
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    return { dx, dy, edge: Math.max(0, Math.min((cx - half) / Math.abs(dx || 1e-9), (cy - half) / Math.abs(dy || 1e-9))) };
  };
  // väikesel ekraanil võib kogu joon olla nuppude all: siis lähim vaba koht kõrvalsuunas
  for (const off of OFFSETS) {
    const { dx, dy, edge } = ray(dir + off);
    for (let d = edge; d > edge * 0.35; d -= 4) if (free(cx + dx * d, cy + dy * d)) return [cx + dx * d, cy + dy * d];
  }
  const { dx, dy, edge } = ray(dir);
  return [cx + dx * edge, cy + dy * edge];
}

// --- Element kaardil: joonistatakse uuesti, kui muutub kell, ilm, vaade või menüüde asend ---

export function createSky(map: MLMap, host: HTMLElement, now: () => SkyNow | null) {
  const el = document.createElement('div');
  el.id = 'sky'; el.hidden = true; el.setAttribute('role', 'img');
  host.appendChild(el);
  let frame = 0, html = '';
  const draw = () => {
    frame = 0;
    const n = now();
    el.hidden = !n;
    if (!n) return;
    const b = skyAt(n.sc, n.t), svg = `<svg viewBox="0 0 64 64" aria-hidden="true">${b.kind === 'sun' ? sunSvg(b.alt) : moonSvg(b)}${cloudsSvg(n.cloud, b.kind === 'moon')}</svg>`;
    if (svg !== html) el.innerHTML = html = svg;
    el.classList.toggle('down', b.alt < -0.833);
    el.setAttribute('aria-label', describe(b));
    const [x, y] = place(map, host, el.offsetWidth, b.az);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
  };
  const update = () => { frame ||= requestAnimationFrame(draw); };
  map.on('move', update); map.on('resize', update);
  document.addEventListener('transitionend', update);
  return { update };
}

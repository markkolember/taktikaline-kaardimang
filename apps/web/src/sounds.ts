/**
 * KIHT: FRONTEND (kõlar ja kaart). Lahingu helid: mida oma pool kuuleb (SideView.sounds), nähtavad tulistajad, oma sõitvad
 * masinad ja plahvatused. Heli tuleb sellest kõlarist, kummal pool ekraani allikas kuulajast on, ja vaibub kaugusega.
 * Kõik helid tehakse brauseris arvutades (Web Audio), helifaile ei laadita. Nägemata vastase juurde läheb kaardil
 * tekstimull, mis imiteerib häält. Kuulduse otsustab mängumootor (heardBy): brauser ei saa midagi, mida pool ei kuule.
 */
import type { Sound } from '@tkm/engine';
import type { SymbolImage } from './symbols';
import { t, type Key } from './i18n';

export type NoiseKind = Sound['kind'] | 'blast';
/** Allikas ekraani suhtes: `right` = −1 vasakul … 1 paremal, `near` = 1 kõrval … 0 vaevu kuuldav. */
export interface Noise { key: string; kind: NoiseKind; right: number; near: number }

/** Suund ja valjus: `dx`, `dy` meetrites kuulajast (y alla), kaardi pööre kraadides ja kaugus, kus heli kaob. */
export function placeNoise(dx: number, dy: number, bearing: number, reach: number): { right: number; near: number } {
  const d = Math.hypot(dx, dy), a = (bearing * Math.PI) / 180;
  const right = d < 1 ? 0 : (dx * Math.cos(a) + dy * Math.sin(a)) / d;
  return { right: Math.round(right * 100) / 100, near: Math.max(0, 1 - d / reach) };
}

// --- Heli tegemine ---
const LOUD: Record<NoiseKind, number> = { engine: 0.16, tracks: 0.2, steps: 0.16, fire: 0.3, blast: 0.55 };
/** Kui tihti lühike heli kordub (sekundites); mootor kostab ühtlaselt. */
const EVERY: Partial<Record<NoiseKind, number>> = { steps: 0.55, fire: 1.6, tracks: 0.13 };
const MAX_VOICES = 8;

interface Voice { gain: GainNode; pan: StereoPannerNode; hum?: OscillatorNode[]; next: number; kind: NoiseKind; seen: number }
let ctx: AudioContext | null = null, master: GainNode | null = null, hiss: AudioBuffer | null = null;
const voices = new Map<string, Voice>();
let timer = 0, round = 0;

/** Brauser lubab heli alles pärast kasutaja klõpsu, seega luuakse heliseade esimese klõpsu ajal. */
export function wakeAudio() {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') return;
    ctx = new AudioContext();
    master = ctx.createGain();
    const limit = ctx.createDynamicsCompressor();
    master.connect(limit).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

/** Lühike müraheli: samm, lask, roomiku kolks või plahvatus. */
function burst(v: Voice, at: number, len: number, low: number, vol: number) {
  const src = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  src.buffer = hiss; f.type = 'lowpass'; f.frequency.value = low;
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  src.connect(f).connect(g).connect(v.gain);
  src.start(at, Math.random() * 0.4, len);
}

function open(n: Noise): Voice {
  const gain = ctx!.createGain(), pan = ctx!.createStereoPanner(), v: Voice = { gain, pan, next: ctx!.currentTime, kind: n.kind, seen: round };
  gain.gain.value = 0;
  gain.connect(pan).connect(master!);
  if (n.kind === 'engine' || n.kind === 'tracks') {
    const f = ctx!.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = n.kind === 'tracks' ? 170 : 240;
    f.connect(gain);
    v.hum = (n.kind === 'tracks' ? [38, 57.5] : [52, 78.6]).map((hz) => { const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); return o; });
  }
  if (n.kind === 'blast') { burst(v, v.next, 1.6, 180, 1); burst(v, v.next, 0.3, 900, 0.5); }
  return v;
}

function close(v: Voice) {
  const at = ctx!.currentTime, end = v.kind === 'blast' ? 1.8 : 0.4;
  if (v.kind !== 'blast') v.gain.gain.setTargetAtTime(0, at, 0.12);
  v.hum?.forEach((o) => o.stop(at + end));
  window.setTimeout(() => v.pan.disconnect(), end * 1000 + 200);
}

/** Korduvad lühikesed helid planeeritakse veidi ette. */
function tick() {
  if (!ctx) return;
  for (const v of voices.values()) {
    const gap = EVERY[v.kind];
    if (!gap) continue;
    if (v.next < ctx.currentTime) v.next = ctx.currentTime;
    for (; v.next < ctx.currentTime + 0.3; v.next += gap * (0.85 + Math.random() * 0.3)) {
      if (v.kind === 'fire') { const n = 3 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) burst(v, v.next + i * 0.09, 0.08, 2600, 0.9); }
      else burst(v, v.next, v.kind === 'steps' ? 0.09 : 0.05, v.kind === 'steps' ? 700 : 2200, v.kind === 'steps' ? 0.9 : 0.25);
    }
  }
}

/** Seab kõlama täpselt need helid; tühi loend vaigistab (paus, ajahüpe, heli välja lülitatud). */
export function playNoises(list: Noise[]) {
  if (!ctx || !master) return;
  round++;
  const loud = list.filter((n) => n.near > 0.02).sort((a, b) => b.near * LOUD[b.kind] - a.near * LOUD[a.kind]).slice(0, MAX_VOICES);
  for (const n of loud) {
    let v = voices.get(n.key);
    if (!v) { v = open(n); voices.set(n.key, v); }
    v.seen = round;
    v.gain.gain.setTargetAtTime(LOUD[n.kind] * n.near ** 1.5, ctx.currentTime, n.kind === 'blast' ? 0.005 : 0.15);
    v.pan.pan.setTargetAtTime(n.right * 0.9, ctx.currentTime, 0.1);
  }
  for (const [k, v] of voices) if (v.seen !== round) { close(v); voices.delete(k); }
  if (voices.size && !timer) timer = window.setInterval(tick, 120);
  if (!voices.size && timer) { clearInterval(timer); timer = 0; }
}

// --- Tekstimull kaardil ---
const cache = new Map<string, SymbolImage>();
/** Mull hääle imitatsiooniga; teravik näitab ligikaudset kohta. */
export function bubbleImage(kind: Sound['kind'], ratio = 2): SymbolImage {
  const text = t(`snd_${kind}` as Key), id = `snd|${text}`, hit = cache.get(id);
  if (hit) return hit;
  const c = document.createElement('canvas'), ctx2 = c.getContext('2d')!, font = `italic 700 ${13 * ratio}px Arial, sans-serif`;
  ctx2.font = font;
  const w = Math.ceil(ctx2.measureText(text).width) + 18 * ratio, h = 24 * ratio, tail = 9 * ratio, k = 2 * ratio;
  c.width = w + 2 * k; c.height = h + tail + 2 * k;
  const g = c.getContext('2d')!, mid = c.width / 2;
  g.beginPath(); g.roundRect(k, k, w, h, 10 * ratio);
  g.moveTo(mid - 6 * ratio, k + h - 1); g.lineTo(mid, k + h + tail); g.lineTo(mid + 6 * ratio, k + h - 1);
  g.fillStyle = '#fff6e5'; g.strokeStyle = '#b45f06'; g.lineWidth = 2 * ratio; g.lineJoin = 'round';
  g.stroke(); g.fill();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7a3d00';
  g.fillText(text, mid, k + h / 2);
  const out: SymbolImage = { id, width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data, offset: [0, 0] };
  cache.set(id, out);
  return out;
}

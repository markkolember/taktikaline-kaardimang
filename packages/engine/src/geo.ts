import type { BBox, Pt } from './types.js';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Mänguala laius ja kõrgus meetrites (kuni ~20 km alade jaoks piisavalt täpne). */
export function bboxSize(b: BBox): { width: number; height: number } {
  const lat = rad((b[1] + b[3]) / 2);
  return {
    width: rad(b[2] - b[0]) * R * Math.cos(lat),
    height: rad(b[3] - b[1]) * R,
  };
}

/** Geograafiline punkt [lon, lat] mänguala kohalikeks meetriteks [x itta, y lõunasse]. */
export function toLocal(b: BBox, lon: number, lat: number): Pt {
  const { width, height } = bboxSize(b);
  return [((lon - b[0]) / (b[2] - b[0])) * width, ((b[3] - lat) / (b[3] - b[1])) * height];
}

export function toLngLat(b: BBox, x: number, y: number): [number, number] {
  const { width, height } = bboxSize(b);
  return [b[0] + (x / width) * (b[2] - b[0]), b[3] - (y / height) * (b[3] - b[1])];
}

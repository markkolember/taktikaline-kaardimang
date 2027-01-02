/**
 * KIHT: FRONTEND. Raskesti läbitav maastik (D0.6): veetõkked ja soo samast ruudustikust, mille järgi mäng liikumist arvutab.
 * Raba on soost eraldi alal, mille maastik loeti koos ETAK-i märgaladega (bogs.ts); vanemal alal on mõlemad „soo“.
 */
import { Terrain, type TerrainGrid } from '@tkm/engine';
import type { ObstacleGraphic } from './plan';

export const OB_SHORT: Record<ObstacleGraphic, string> = { ob_water: 'Veetõke', ob_swamp: 'Soo', ob_bog: 'Raba', ob_other: 'Raskesti läbitav' };

/** Ruudustiku lahtri täitevärv ja viiru värv. */
const FILL: Record<number, [number[], number[]]> = {
  [Terrain.water]: [[21, 101, 216, 120], [8, 52, 130, 230]],
  [Terrain.swamp]: [[154, 63, 160, 90], [100, 30, 110, 230]],
  [Terrain.bog]: [[138, 100, 20, 90], [96, 66, 8, 230]],
};

/** Pildi pikslid: `scale` pikslit lahtri kohta, et viirutus oleks näha. Muu maastik on läbipaistev. */
export function hardPixels(g: TerrainGrid, scale = 4) {
  const width = g.w * scale, height = g.h * scale, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = FILL[g.data[Math.floor(y / scale) * g.w + Math.floor(x / scale)]];
    if (c) data.set(c[(x + y) % (scale * 3) < scale ? 1 : 0], (y * width + x) * 4);
  }
  return { width, height, data };
}

export function hardCanvas(g: TerrainGrid): HTMLCanvasElement {
  const px = hardPixels(g), c = document.createElement('canvas');
  c.width = px.width; c.height = px.height;
  c.getContext('2d')!.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
  return c;
}

import { bboxSize, encodeTerrain, flatTerrain, type BBox } from '@tkm/engine';
import type { GameArea } from '../src/plan';

/** Testide mänguala: lage tasane maa umbes 5 x 5 km. */
export function blankTerrain(): GameArea {
  const bbox: BBox = [25, 58.5, 25.086, 58.545], { width, height } = bboxSize(bbox);
  return { bbox, terrain: encodeTerrain(flatTerrain(width, height)) };
}

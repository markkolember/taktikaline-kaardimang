/**
 * Oma serveri kaardiplaadid (vt server tiles.ts): Maa-ameti täpne maapinna kõrgusmudel ("korgus")
 * ja 3D hooned ("hooned"). Kui serveris neid pole, kasutatakse avalikke allikaid (AWS kõrgused, OpenFreeMap hooned).
 */
export interface TileSetInfo {
  name: string;
  format: string;
  minzoom: number;
  maxzoom: number;
  encoding?: string;
  layer?: string;
  attribution?: string;
  bounds?: number[];
}

let sets: Promise<TileSetInfo[]> | null = null;

/** Loeb serveri plaadikogude nimekirja (üks kord lehe kohta). */
export function tileSets(): Promise<TileSetInfo[]> {
  sets ??= fetch('/tiles/index.json', { signal: AbortSignal.timeout(10_000) })
    .then((r) => (r.ok ? r.json() : []))
    .then((l) => (Array.isArray(l) ? l : []))
    .catch(() => []);
  return sets;
}

export async function tileSet(name: string): Promise<TileSetInfo | undefined> {
  return (await tileSets()).find((s) => s.name === name);
}

/** Plaadi aadress MapLibre'ile. */
export const tileUrl = (s: TileSetInfo) => `/tiles/${s.name}/{z}/{x}/{y}.${s.format}`;

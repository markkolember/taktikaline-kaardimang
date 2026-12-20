import { ms, std2525c } from 'milsymbol-lite';

// ainult MIL-STD-2525C tähtkoodid, et rakendus oleks väiksem
ms.addIcons(std2525c);
import type { UnitType } from '@tkm/engine';
import { lang } from './i18n';

/**
 * Tingmärkide kataloog (MIL-STD-2525C / APP-6 sarnane), rühmitatud relvaliikide kaupa.
 * Uue tingmärgi lisamiseks lisa rida CATALOG massiivi. `game` seob tingmärgi mängumootori üksusetüübiga;
 * ilma selleta on tingmärk ainult kaardil.
 */
export interface CatalogEntry {
  key: string;
  et: string;
  en: string;
  branch: BranchKey;
  /** Dimensioon: G maa, S meri, A õhk. */
  dim: 'G' | 'S' | 'A';
  /** 6-märgiline funktsiooni kood. */
  func: string;
  game?: UnitType;
  /** Vaikimisi koosseis ametikohtade kaupa. */
  roster?: RoleKey[];
  echelon?: string;
}

export const BRANCHES = {
  inf: { et: 'Jalavägi', en: 'Infantry' },
  armor: { et: 'Soomus', en: 'Armour' },
  recon: { et: 'Luure', en: 'Reconnaissance' },
  fires: { et: 'Kaudtuli', en: 'Indirect fire' },
  eng: { et: 'Pioneerid', en: 'Engineers' },
  signal: { et: 'Side ja juhtimine', en: 'Signals and command' },
  med: { et: 'Meditsiin', en: 'Medical' },
  log: { et: 'Logistika ja transport', en: 'Logistics and transport' },
  ad: { et: 'Õhutõrje', en: 'Air defence' },
  support: { et: 'Muu toetus', en: 'Other support' },
  navy: { et: 'Merevägi', en: 'Navy' },
  air: { et: 'Õhk', en: 'Air' },
} as const;
export type BranchKey = keyof typeof BRANCHES;

/** Ametikohad üksikvõitleja tasemel. Iga ametikoht kasutab oma relvaliigi märki ja lühendit. */
export const ROLES = {
  sl: { et: 'Jaoülem', en: 'Squad leader', abbr: 'JÜ', func: 'UCI---' },
  asl: { et: 'Jaoülema abi', en: 'Assistant leader', abbr: 'JA', func: 'UCI---' },
  rifle: { et: 'Laskur', en: 'Rifleman', abbr: 'L', func: 'UCI---' },
  mg: { et: 'Kuulipildur', en: 'Machine gunner', abbr: 'KP', func: 'UCI---' },
  amg: { et: 'Abikuulipildur', en: 'Assistant gunner', abbr: 'AKP', func: 'UCI---' },
  at: { et: 'Tankitõrjuja', en: 'Anti-tank', abbr: 'TT', func: 'UCAA--' },
  sniper: { et: 'Täpsuslaskur', en: 'Marksman', abbr: 'TL', func: 'UCI---' },
  medic: { et: 'Sanitar', en: 'Medic', abbr: 'SAN', func: 'USM---' },
  driver: { et: 'Autojuht', en: 'Driver', abbr: 'AJ', func: 'UST---' },
  gunner: { et: 'Relvaoperaator', en: 'Vehicle gunner', abbr: 'RO', func: 'UCIZ--' },
  radio: { et: 'Sidemees', en: 'Radio operator', abbr: 'SM', func: 'UUS---' },
  eng: { et: 'Pioneer', en: 'Combat engineer', abbr: 'PI', func: 'UCE---' },
  scout: { et: 'Luuraja', en: 'Scout', abbr: 'LU', func: 'UCR---' },
  mortar: { et: 'Miinipildur', en: 'Mortarman', abbr: 'MP', func: 'UCFM--' },
  crew: { et: 'Meeskonnaliige', en: 'Crew member', abbr: 'M', func: 'UCI---' },
} as const;
export type RoleKey = keyof typeof ROLES;

export const CATALOG: CatalogEntry[] = [
  { key: 'inf', et: 'Jalavägi', en: 'Infantry', branch: 'inf', dim: 'G', func: 'UCI---', game: 'inf', roster: ['sl', 'asl', 'mg', 'amg', 'at', 'rifle', 'rifle', 'medic'] },
  { key: 'motinf', et: 'Motoriseeritud jalavägi', en: 'Motorised infantry', branch: 'inf', dim: 'G', func: 'UCIM--', game: 'inf', roster: ['sl', 'driver', 'mg', 'amg', 'at', 'rifle', 'rifle', 'medic'] },
  { key: 'mechinf', et: 'Mehhaniseeritud jalavägi', en: 'Mechanised infantry', branch: 'inf', dim: 'G', func: 'UCIZ--', game: 'mech', roster: ['sl', 'driver', 'gunner', 'mg', 'at', 'rifle', 'rifle', 'medic'] },
  { key: 'at', et: 'Tankitõrje', en: 'Anti-tank', branch: 'inf', dim: 'G', func: 'UCAA--', game: 'inf', roster: ['sl', 'at', 'at', 'rifle'] },
  { key: 'armor', et: 'Tankid', en: 'Armour', branch: 'armor', dim: 'G', func: 'UCA---', game: 'mech', roster: ['sl', 'driver', 'gunner', 'crew'] },
  { key: 'recon', et: 'Luure', en: 'Reconnaissance', branch: 'recon', dim: 'G', func: 'UCR---', game: 'rec', roster: ['sl', 'scout', 'scout', 'radio', 'sniper', 'driver'] },
  { key: 'mortar', et: 'Miinipildujad', en: 'Mortars', branch: 'fires', dim: 'G', func: 'UCFM--', game: 'mor', echelon: 'C', roster: ['sl', 'mortar', 'mortar', 'mortar', 'radio', 'driver'] },
  { key: 'artillery', et: 'Suurtükivägi', en: 'Field artillery', branch: 'fires', dim: 'G', func: 'UCF---', echelon: 'D' },
  { key: 'engineer', et: 'Pioneerid', en: 'Engineers', branch: 'eng', dim: 'G', func: 'UCE---', game: 'inf', roster: ['sl', 'eng', 'eng', 'eng', 'eng', 'driver'] },
  { key: 'hq', et: 'Staap', en: 'Headquarters', branch: 'signal', dim: 'G', func: 'UH----', echelon: 'D' },
  { key: 'signal', et: 'Side', en: 'Signals', branch: 'signal', dim: 'G', func: 'UUS---', roster: ['sl', 'radio', 'radio', 'driver'] },
  { key: 'medical', et: 'Meditsiin', en: 'Medical', branch: 'med', dim: 'G', func: 'USM---', roster: ['sl', 'medic', 'medic', 'driver'] },
  { key: 'supply', et: 'Varustus', en: 'Supply', branch: 'log', dim: 'G', func: 'USS---', echelon: 'C' },
  { key: 'transport', et: 'Transport', en: 'Transportation', branch: 'log', dim: 'G', func: 'UST---', roster: ['driver', 'driver'] },
  { key: 'maint', et: 'Hooldus', en: 'Maintenance', branch: 'log', dim: 'G', func: 'USX---', echelon: 'C' },
  { key: 'ad', et: 'Õhutõrje', en: 'Air defence', branch: 'ad', dim: 'G', func: 'UCD---', roster: ['sl', 'crew', 'crew', 'driver'] },
  { key: 'mp', et: 'Sõjaväepolitsei', en: 'Military police', branch: 'support', dim: 'G', func: 'UUM---' },
  { key: 'cbrn', et: 'KBRT kaitse', en: 'CBRN defence', branch: 'support', dim: 'G', func: 'UUA---' },
  { key: 'combatant', et: 'Sõjalaev', en: 'Surface combatant', branch: 'navy', dim: 'S', func: 'CL----', game: 'boat', echelon: '-' },
  { key: 'patrol', et: 'Patrullkaater', en: 'Patrol boat', branch: 'navy', dim: 'S', func: 'CLCC--', game: 'boat', echelon: '-', roster: ['sl', 'driver', 'gunner', 'crew'] },
  { key: 'uav', et: 'Droon', en: 'UAV', branch: 'air', dim: 'A', func: 'MFQ---', echelon: '-' },
  { key: 'heli', et: 'Helikopter', en: 'Helicopter', branch: 'air', dim: 'A', func: 'MH----', echelon: '-' },
];

export const ECHELONS: { code: string; et: string; en: string }[] = [
  { code: '-', et: 'Puudub', en: 'None' },
  { code: 'A', et: 'Meeskond (Ø)', en: 'Team / crew (Ø)' },
  { code: 'B', et: 'Jagu (•)', en: 'Squad (•)' },
  { code: 'C', et: 'Rühma osa (••)', en: 'Section (••)' },
  { code: 'D', et: 'Rühm (•••)', en: 'Platoon (•••)' },
  { code: 'E', et: 'Kompanii (I)', en: 'Company (I)' },
  { code: 'F', et: 'Pataljon (II)', en: 'Battalion (II)' },
  { code: 'G', et: 'Polk (III)', en: 'Regiment (III)' },
  { code: 'H', et: 'Brigaad (X)', en: 'Brigade (X)' },
];

export type Aff = 'F' | 'H' | 'N' | 'U';

export const entry = (key: string) => CATALOG.find((c) => c.key === key) ?? CATALOG[0];
export const nameOf = (o: { et: string; en: string }) => (lang() === 'en' ? o.en : o.et);

export function buildSidc(dim: string, aff: Aff, func: string, echelon: string, hq = false): string {
  return 'S' + aff + dim + 'P' + func.padEnd(6, '-').slice(0, 6) + (hq ? 'A' : '-') + (echelon || '-') + '---';
}

export function sidcFor(key: string, aff: Aff, echelon?: string, hq = false): string {
  const e = entry(key);
  return buildSidc(e.dim, aff, e.func, echelon ?? e.echelon ?? 'B', hq);
}

export function roleSidc(role: RoleKey, aff: Aff): string {
  return buildSidc('G', aff, ROLES[role].func, '-');
}

// --- Pildid MapLibre jaoks ---

export interface SymbolImage {
  id: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  /** Nihe pikslites, et tingmärgi keskpunkt (mitte pildi keskpunkt) oleks asukohas. */
  offset: [number, number];
}

const cache = new Map<string, SymbolImage>();

export interface SymbolText {
  designation?: string;
  higher?: string;
  info?: string;
}

/** Joonistab tingmärgi pildiks. `size` on raami kõrgus pikslites. */
export function symbolImage(sidc: string, size: number, text: SymbolText = {}, ratio = 2): SymbolImage {
  const id = `ms|${sidc}|${size}|${text.designation ?? ''}|${text.higher ?? ''}|${text.info ?? ''}|${ratio}`;
  const hit = cache.get(id);
  if (hit) return hit;
  // NB: milsymbol ei talu võtmeid väärtusega undefined, nii et tekstiväljad lisatakse ainult siis, kui need on olemas
  const opts: Record<string, unknown> = {
    size: size * ratio,
    outlineWidth: 2 * ratio,
    outlineColor: 'rgba(255,255,255,0.9)',
    infoOutlineWidth: 3 * ratio,
    infoOutlineColor: 'rgba(255,255,255,0.95)',
    fontfamily: 'Arial',
  };
  if (text.designation) opts.uniqueDesignation = text.designation;
  if (text.higher) opts.higherFormation = text.higher;
  if (text.info) opts.additionalInformation = text.info;
  const s = new (ms as any).Symbol(sidc, opts);
  const canvas: HTMLCanvasElement = s.asCanvas();
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const a = s.getAnchor();
  const out: SymbolImage = {
    id, width: canvas.width, height: canvas.height, data: img.data,
    offset: [(canvas.width / 2 - a.x) / ratio, (canvas.height / 2 - a.y) / ratio],
  };
  cache.set(id, out);
  return out;
}

/** SVG eelvaade galerii ja menüüde jaoks. */
export function symbolSvg(sidc: string, size = 26): string {
  return new (ms as any).Symbol(sidc, { size }).asSVG();
}

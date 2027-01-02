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
  { key: 'armor', et: 'Tankid', en: 'Armour', branch: 'armor', dim: 'G', func: 'UCA---', game: 'tank', roster: ['sl', 'driver', 'gunner', 'crew'] },
  // mängu masinad (mootori units.ts); jalavägi, keda nad veavad, on eraldi üksus
  { key: 'cv90', et: 'CV90', en: 'CV90', branch: 'armor', dim: 'G', func: 'EVAI--', game: 'cv90', echelon: '-', roster: ['sl', 'driver', 'gunner'] },
  { key: 'pasi', et: 'Pasi', en: 'Pasi', branch: 'armor', dim: 'G', func: 'EVAA--', game: 'pasi', echelon: '-', roster: ['driver', 'gunner'] },
  { key: 'sisu', et: 'Sisu veok', en: 'Sisu truck', branch: 'log', dim: 'G', func: 'EVUT--', game: 'sisu', echelon: '-', roster: ['driver', 'crew'] },
  { key: 'man', et: 'MAN veok', en: 'MAN truck', branch: 'log', dim: 'G', func: 'EVUT--', game: 'man', echelon: '-', roster: ['driver'] },
  { key: 'mtlb', et: 'MT-LB', en: 'MT-LB', branch: 'armor', dim: 'G', func: 'EVAA--', game: 'mtlb', echelon: '-', roster: ['driver', 'gunner'] },
  { key: 'bmd2', et: 'BMD-2', en: 'BMD-2', branch: 'armor', dim: 'G', func: 'EVAI--', game: 'bmd2', echelon: '-', roster: ['driver', 'gunner'] },
  { key: 'brdm', et: 'BRDM-2', en: 'BRDM-2', branch: 'recon', dim: 'G', func: 'UCRVA-', game: 'brdm', echelon: '-', roster: ['sl', 'driver', 'gunner', 'scout'] },
  { key: 'nona', et: '2S9 Nona (120 mm)', en: '2S9 Nona (120 mm)', branch: 'fires', dim: 'G', func: 'UCFMS-', game: 'nona', echelon: '-', roster: ['sl', 'driver', 'gunner', 'crew'] },
  { key: 'spg', et: 'Iseliikuv haubits', en: 'Self-propelled howitzer', branch: 'fires', dim: 'G', func: 'UCFHE-', game: 'spg', echelon: '-', roster: ['sl', 'driver', 'gunner', 'crew', 'crew'] },
  { key: 'mlrs', et: 'Reaktiivsuurtükk', en: 'Multiple rocket launcher', branch: 'fires', dim: 'G', func: 'UCFRMS', game: 'mlrs', echelon: '-', roster: ['sl', 'driver', 'gunner'] },
  { key: 'recon', et: 'Luure', en: 'Reconnaissance', branch: 'recon', dim: 'G', func: 'UCR---', game: 'rec', roster: ['sl', 'scout', 'scout', 'radio', 'sniper', 'driver'] },
  { key: 'mortar', et: 'Miinipildujad', en: 'Mortars', branch: 'fires', dim: 'G', func: 'UCFM--', game: 'mor', echelon: 'C', roster: ['sl', 'mortar', 'mortar', 'mortar', 'radio', 'driver'] },
  { key: 'mortar81', et: '81 mm miinipildujad', en: '81 mm mortars', branch: 'fires', dim: 'G', func: 'UCFML-', game: 'mor81', echelon: 'B', roster: ['sl', 'mortar', 'mortar', 'mortar', 'mortar', 'radio'] },
  { key: 'ags', et: 'Automaatgranaadiheitja (AGM)', en: 'Automatic grenade launcher', branch: 'inf', dim: 'G', func: 'EWZM--', game: 'ags', echelon: '-', roster: ['sl', 'gunner', 'crew'] },
  { key: 'artillery', et: 'Suurtükivägi', en: 'Field artillery', branch: 'fires', dim: 'G', func: 'UCF---', echelon: 'D' },
  { key: 'engineer', et: 'Pioneerid', en: 'Engineers', branch: 'eng', dim: 'G', func: 'UCE---', game: 'eng', roster: ['sl', 'eng', 'eng', 'eng', 'eng', 'driver'] },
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

/** Kogu NATO kataloogist (APP-6D) valitud märk. Mängus seda ei ole, ainult kaardil. */
export const NATO_ENTRY: CatalogEntry = { key: 'nato', et: 'NATO tingmärk (APP-6D)', en: 'NATO symbol (APP-6D)', branch: 'support', dim: 'G', func: '------' };
export const entry = (key: string) => (key === 'nato' ? NATO_ENTRY : CATALOG.find((c) => c.key === key) ?? CATALOG[0]);
export const nameOf = (o: { et: string; en: string }) => (lang() === 'en' ? o.en : o.et);

export function buildSidc(dim: string, aff: Aff, func: string, echelon: string, hq = false): string {
  return 'S' + aff + dim + 'P' + func.padEnd(6, '-').slice(0, 6) + (hq ? 'A' : '-') + (echelon || '-') + '---';
}

export function sidcFor(key: string, aff: Aff, echelon?: string, hq = false): string {
  const e = entry(key);
  return buildSidc(e.dim, aff, e.func, echelon ?? e.echelon ?? 'B', hq);
}

// --- APP-6D (20-kohaline numbrikood) ---

const SI20: Record<Aff, string> = { F: '3', H: '6', N: '4', U: '1' };
const ECH20: Record<string, string> = { '-': '00', A: '11', B: '12', C: '13', D: '14', E: '15', F: '16', G: '17', H: '18' };

/**
 * `code` on 12 numbrit: komplekt (2) + üksus (6) + modifikaator 1 (2) + modifikaator 2 (2).
 * Suurusmärk ja staap kehtivad ainult maaüksustele (komplektid 10 ja 11).
 */
export function app6Sidc(code: string, aff: Aff, echelon = '-', hq = false): string {
  const set = code.slice(0, 2);
  const unit = set === '10' || set === '11';
  return '100' + SI20[aff] + set + '0' + (hq && unit ? '2' : '0') + (unit ? ECH20[echelon] ?? '00' : '00') + code.slice(2, 12).padEnd(10, '0');
}

/** Plaani tingmärgi kood: NATO kataloogist valitud märgil APP-6D, muidu 2525C. */
export function unitSidc(u: { key: string; app6?: string; aff: Aff; echelon: string; hq: boolean }, echelon = u.echelon, hq = u.hq): string {
  return u.app6 ? app6Sidc(u.app6, u.aff, echelon, hq) : sidcFor(u.key, u.aff, echelon, hq);
}

let app6Loading: Promise<void> | null = null;
let app6Ready = false;
/** Kuni APP-6D märgid pole laaditud, joonistatakse nende asemel tundmatu maaüksuse märk (sama poole värviga). */
function drawable(sidc: string): { sidc: string; final: boolean } {
  if (sidc.length !== 20 || app6Ready) return { sidc, final: true };
  const aff = ({ '3': 'F', '6': 'H', '4': 'N' } as Record<string, string>)[sidc[3]] ?? 'U';
  return { sidc: `S${aff}GP-----------`, final: false };
}
/** Laeb APP-6D märgid ja kataloogi (umbes 20 KB). Pärast laadimist tuleb kaart uuesti joonistada. */
export function loadApp6(): Promise<void> {
  app6Loading ??= import('./app6').then((m) => { m.register(); app6Ready = true; cache.clear(); });
  return app6Loading;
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
  /** Kaotused 0–1: raam on poole värvi (sinine või punane) ja sisemus nii palju läbipaistvam, kui palju on kaotatud. */
  loss?: number;
  /** Oletatav vastase üksus: katkendlik raam ja küsimärk nurgas. */
  est?: boolean;
}
/** Raami värv kaotustega üksusel; teised pooled jäävad mustaks. */
const LOSS_FRAME = { Civilian: '#111111', Friend: '#0a5fd6', Hostile: '#d61f1f', Neutral: '#111111', Unknown: '#111111', Suspect: '#d61f1f' };

/** Küsimärk märgi paremas ülanurgas. Pildile lisatakse igale poole sama palju ruumi, et küsimärk ära mahuks. */
const markPad = (h: number) => Math.ceil(h * 0.35);
function withMark(from: HTMLCanvasElement, at: { x: number; y: number }, h: number): HTMLCanvasElement {
  const pad = markPad(h), c = document.createElement('canvas');
  c.width = from.width + 2 * pad; c.height = from.height + 2 * pad;
  const g = c.getContext('2d')!, r = h * 0.3, x = at.x + pad + h * 0.72, y = at.y + pad - h * 0.5;
  g.drawImage(from, pad, pad);
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#f2b631'; g.fill();
  g.lineWidth = Math.max(1, h * 0.05); g.strokeStyle = '#201600'; g.stroke();
  g.fillStyle = '#201600'; g.font = `bold ${r * 1.6}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', x, y + r * 0.08);
  return c;
}

/** Joonistab tingmärgi pildiks. `size` on raami kõrgus pikslites. */
export function symbolImage(sidc: string, size: number, text: SymbolText = {}, ratio = 2): SymbolImage {
  if (text.est) sidc = sidc.length === 20 ? `${sidc.slice(0, 6)}1${sidc.slice(7)}` : `${sidc.slice(0, 3)}A${sidc.slice(4)}`;
  // ajutisel asendusmärgil on oma id, muidu jääks see kaardile ka pärast õigete märkide laadimist
  const d = drawable(sidc);
  const id = `ms${d.final ? '' : '-tmp'}|${sidc}|${size}|${text.designation ?? ''}|${text.higher ?? ''}|${text.info ?? ''}|${text.loss ?? 0}|${text.est ? 1 : 0}|${ratio}`;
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
  if (text.loss) { opts.fillOpacity = 1 - text.loss; opts.frameColor = LOSS_FRAME; opts.strokeWidth = 6; }
  if (text.higher) opts.higherFormation = text.higher;
  if (text.info) opts.additionalInformation = text.info;
  const s = new (ms as any).Symbol(d.sidc, opts);
  const canvas: HTMLCanvasElement = text.est ? withMark(s.asCanvas(), s.getAnchor(), size * ratio) : s.asCanvas();
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pad = text.est ? markPad(size * ratio) : 0, a = { x: s.getAnchor().x + pad, y: s.getAnchor().y + pad };
  const out: SymbolImage = {
    id, width: canvas.width, height: canvas.height, data: img.data,
    offset: [(canvas.width / 2 - a.x) / ratio, (canvas.height / 2 - a.y) / ratio],
  };
  if (d.final && s.isValid()) cache.set(id, out);
  return out;
}

/** SVG eelvaade galerii ja menüüde jaoks. */
/** `outline`: hele äär ümber musta joone, et suurusmärk paistaks ka tumedal taustal. */
export function symbolSvg(sidc: string, size = 26, outline = false): string {
  return new (ms as any).Symbol(drawable(sidc).sidc, { size, ...(outline ? { outlineWidth: 5, outlineColor: '#e6edf0' } : {}) }).asSVG();
}

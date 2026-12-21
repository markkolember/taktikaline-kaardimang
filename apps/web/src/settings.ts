import type { Key } from './i18n';
import { ROLES, roleSidc, unitSidc, type Aff, type RoleKey } from './symbols';
import type { LngLat } from './plan';

/** Üks kuvatase: mitu meest ühe märgi kohta ja millisest suumist alates see tase on nähtav. */
export interface Level {
  key: 'ind' | 'pair' | 'team' | 'half' | 'group';
  label: Key;
  size: number;
  minZoom: number;
  enabled: boolean;
  /** Ühe märgi suurusmärk (2525C): - puudub, A meeskond. */
  echelon: string;
  /** Lühend tähise jaoks, näiteks PJ1 ja PJ2. */
  abbr: string;
}

export interface Settings {
  symbolSize: number;
  /** Aluskaardi id (maplayers.ts BASEMAPS). */
  basemap: string;
  /** Sisse lülitatud pealiskihid (maplayers.ts OVERLAYS). */
  overlays: string[];
  /** Pealiskihtide läbipaistmatus 0–1 kihi id järgi (puudub = kihi vaikeväärtus). */
  opacity: Record<string, number>;
  showTerrain: boolean;
  /** Väikseimast suurimani. Kui ükski pole nähtav, näidatakse tervet üksust. */
  levels: Level[];
}

export const DEFAULT_SETTINGS: Settings = {
  symbolSize: 26,
  basemap: 'topo',
  overlays: [],
  opacity: {},
  showTerrain: false,
  levels: [
    { key: 'ind', abbr: '', label: 'l_ind', size: 1, minZoom: 18, enabled: true, echelon: '-' },
    { key: 'pair', abbr: 'LP', label: 'l_pair', size: 2, minZoom: 17.3, enabled: true, echelon: '-' },
    { key: 'team', abbr: 'MK', label: 'l_team', size: 3, minZoom: 16.7, enabled: true, echelon: 'A' },
    { key: 'half', abbr: 'PJ', label: 'l_half', size: 4, minZoom: 16.2, enabled: true, echelon: 'A' },
    { key: 'group', abbr: 'GR', label: 'l_group', size: 6, minZoom: 15.8, enabled: false, echelon: 'A' },
  ],
};

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('tkm-settings') || 'null');
    if (s && Array.isArray(s.levels)) {
      // vanemates seadetes võib mõni väli puududa
      const levels = DEFAULT_SETTINGS.levels.map((d) => ({ ...d, ...(s.levels.find((l: Level) => l.key === d.key) ?? {}) }));
      // vanemates seadetes oli üks linnuke "hybrid" pealiskihtide asemel
      const overlays = Array.isArray(s.overlays) ? s.overlays.map(String) : s.hybrid && s.basemap === 'foto' ? ['hybriid'] : [];
      // vanad seaded: vaikimisi aluskaart on nüüd topo
      if (!Array.isArray(s.overlays)) s.basemap = DEFAULT_SETTINGS.basemap;
      delete s.hybrid;
      return { ...structuredClone(DEFAULT_SETTINGS), ...s, overlays, levels };
    }
  } catch { /* */ }
  return structuredClone(DEFAULT_SETTINGS);
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem('tkm-settings', JSON.stringify(s)); } catch { /* */ }
}

export interface DisplaySymbol {
  pos: LngLat;
  sidc: string;
  designation: string;
  /** Kas see on terve üksus (mitte osa). */
  whole: boolean;
}

/**
 * Jagab üksuse suumi järgi kuvatavateks märkideks: koosseis jagatakse järjest tükkideks,
 * iga tükk on üks märk. Üksikvõitlejal on tema ametikoha märk ja lühend.
 */
export function splitUnit(
  u: { key: string; app6?: string; aff: Aff; echelon: string; hq: boolean; pos: LngLat; designation: string; roster: RoleKey[] },
  zoom: number, s: Settings, alive = u.roster.length,
): DisplaySymbol[] {
  const whole: DisplaySymbol = { pos: u.pos, sidc: unitSidc(u), designation: u.designation, whole: true };
  const roster = u.roster.slice(0, Math.max(0, alive));
  if (roster.length < 2) return [whole];
  const level = s.levels.find((l) => l.enabled && zoom >= l.minZoom && l.size < roster.length);
  if (!level) return [whole];
  const chunks: RoleKey[][] = [];
  for (let i = 0; i < roster.length; i += level.size) chunks.push(roster.slice(i, i + level.size));
  // paigutus: märgid on üksteisest umbes kahe märgi laiuse kaugusel ekraanil, et need ei kattuks
  const mPerPx = (156543.03 * Math.cos((u.pos[1] * Math.PI) / 180)) / 2 ** zoom;
  const spacing = s.symbolSize * 2.4 * mPerPx;
  const cols = Math.ceil(Math.sqrt(chunks.length * 2));
  const lat = u.pos[1];
  const mx = 1 / (111320 * Math.cos((lat * Math.PI) / 180)), my = 1 / 111320;
  return chunks.map((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const dx = (col - (Math.min(cols, chunks.length) - 1) / 2) * spacing;
    const dy = row * spacing * 0.9;
    const pos: LngLat = [u.pos[0] + dx * mx, u.pos[1] - dy * my];
    if (c.length === 1) return { pos, sidc: roleSidc(c[0], u.aff), designation: ROLES[c[0]].abbr, whole: false };
    return { pos, sidc: unitSidc(u, level.echelon, false), designation: `${level.abbr}${i + 1}`, whole: false };
  });
}

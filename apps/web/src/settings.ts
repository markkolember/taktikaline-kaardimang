import { PASS_DEFAULT, parsePass, type PassState } from './passability';
import { ANALYSIS_KEYS, type AnalysisKey } from './analysis';
import type { Key } from './i18n';
import { partSlots, soldiers, type OrgNode, type Stance, type UnitType } from '@tkm/engine';
import { ROLES, entry, roleSidc, unitSidc, type Aff, type RoleKey } from './symbols';
import type { LngLat } from './plan';
import { metersPerPixel, offset } from './soldierview';
import { ENEMY_KEYS, WHO_KEYS, type EnemyKey, type WhoKey } from './showmenu';
import { parseUsed, type Used } from './freqsym';
import { SHOW_KEYS, type ShowKey, type UnitTier } from './aggregate';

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
  /** Märgi suurus jao osade suuruse suhtes (1 = sama). */
  rel: number;
}

/** Tingmärkide liigid, mille suurust saab üldise suuruse suhtes eraldi muuta. 'part' on jao osad (võitleja, paar, meeskond). */
export const REL_KEYS = ['part', 'sqd', 'plt', 'coy'] as const;
export type RelKey = (typeof REL_KEYS)[number];
export const SIZE_MIN = 10, SIZE_MAX = 72;

export interface Settings {
  /** Üldine tingmärgi suurus pikslites. */
  symbolSize: number;
  /** Suhteline suurus liigi kaupa (1 = üldine suurus). */
  rel: Record<RelKey, number>;
  /** Milliseid kihte kaardil näidatakse. */
  show: Record<ShowKey, boolean>;
  /** Sama vastase kohta ja kelle omi üksusi näidatakse (showmenu.ts). */
  showE: Record<EnemyKey, boolean>;
  who: WhoKey;
  /** Aluskaardid (maplayers.ts BASEMAPS); mitu korraga, ülemised läbipaistvusega. */
  bases: string[];
  /** Sisse lülitatud pealiskihid (maplayers.ts OVERLAYS). */
  overlays: string[];
  /** Pealiskihtide läbipaistmatus 0–1 kihi id järgi (puudub = kihi vaikeväärtus). */
  opacity: Record<string, number>;
  /** Olukorra analüüsi kihid (analysis.ts). */
  analysis: AnalysisKey[];
  showTerrain: boolean;
  /** Raskesti läbitava maastiku kiht (D0.6). */
  showHard: boolean;
  /** Läbitavuse kiht ja selle aken (passability.ts). */
  pass: PassState;
  /** Kas planeerimisel näidatakse oma vastase analüüsi kilet (menüüd D1.1b ja D1.1c). */
  estMap: boolean;
  /** 3D-vaade: maapind kõrguste järgi ja kui mitu korda kõrgusi võimendatakse. */
  relief: boolean;
  exag: number;
  /** 3D-vaates hooned kõrgustega (Maa-amet serverist või OpenStreetMap). */
  buildings3d: boolean;
  /** MGRS koordinaatvõrk kaardil. */
  mgrs: boolean;
  /** Lahingu helid kõlarist. */
  sound: boolean;
  /** Mitu korda on kasutaja tingmärki kaardile pannud (freqsym.ts). */
  used: Used;
  /** Väikseimast suurimani. Kui ükski pole nähtav, näidatakse tervet üksust. */
  levels: Level[];
  /** Millisest suumist on jaod ja rühmad eraldi märgid; kaugemal koondatakse need suuremaks. Kompanii on näha kõige kaugemalt. */
  from: Record<'sqd' | 'plt', number>;
  /** Mis suumi vaikeväärtuste järgi `levels` salvestati (LEVELS_NEWS). */
  levelsNews: number;
  /** Menüüde olek: avatud ja kinnitatud osad, Timeline, kinni lükatud küljemenüüd, kiirmenüü. */
  ui: { open: string[]; pins: string[]; timeline: boolean; /** Timeline’i sündmused on lahti; suletult on näha ainult kellaajad. */ tlOpen: boolean; hidden: string[]; /** Riba „Lahingutoimingud“: 0 ainult kiri, 1 üks rida, 2 kaks rida. */ quick: 0 | 1 | 2; news: number; /** Ettekannete aken on lahti ja kasutaja valitud suurus. */ log: boolean; logBox: { w: number; h: number } | null; /** Abiline on lahti (nupp ülaribal). */ assist: boolean };
}
/** Kui menüüde ülesehitus muutub, suurenda seda: siis algavad avatud ja kinnitatud osad kõigil üks kord algusest. */
const UI_NEWS = 3;
/** Suumi vaikeväärtused muutusid (üksikvõitlejad 18 → 17, siis täisarvulised x-id, zoomlevel.ts): salvestatud vanad vaikeväärtused asendatakse üks kord, kasutaja enda muudetud jäävad. */
const LEVELS_NEWS = 3, OLD_ZOOM: Record<Level['key'], number[]> = { ind: [18], pair: [17.3, 16.7], team: [16.7, 16.4], half: [16.2], group: [15.8] };
/** Sellest suumist lähemal on üksikvõitlejad näha kõigil üksustel, mitte ainult ekraani keskel. */
export const ALL_MEN_ZOOM = 17.5;
export const DEFAULT_SETTINGS: Settings = {
  symbolSize: 26,
  rel: { part: 1, sqd: 1, plt: 1.15, coy: 1.3 },
  show: { sqd: true, plt: true, coy: true, works: true, tasks: true, graphics: true, objectives: true, sky: true },
  showE: { sqd: true, plt: true, coy: true, contacts: true, sounds: true, works: true, tasks: true, graphics: true },
  who: 'all',
  bases: ['topo'],
  overlays: [],
  opacity: {},
  analysis: [],
  showTerrain: false,
  showHard: false,
  pass: PASS_DEFAULT,
  estMap: true,
  relief: false,
  exag: 2,
  buildings3d: true,
  mgrs: false,
  sound: true,
  used: { F: {}, H: {} },
  ui: { open: ['role', 'own', 'run', 'troops', 'orders', 'props', 'players'], pins: [], timeline: true, tlOpen: false, hidden: [], quick: 1, news: UI_NEWS, log: true, logBox: null, assist: false },
  levelsNews: LEVELS_NEWS,
  from: { sqd: 15, plt: 14 },
  // 4x, 3,5x, 3x, 2x ja 1,75x
  levels: [
    { key: 'ind', abbr: '', label: 'l_ind', size: 1, minZoom: 17, enabled: true, rel: 1, echelon: '-' },
    { key: 'pair', abbr: 'LP', label: 'l_pair', size: 2, minZoom: 16.807, enabled: true, rel: 1, echelon: '-' },
    { key: 'team', abbr: 'MK', label: 'l_team', size: 3, minZoom: 16.585, enabled: true, rel: 1, echelon: 'A' },
    { key: 'half', abbr: 'PJ', label: 'l_half', size: 4, minZoom: 16, enabled: true, rel: 1, echelon: 'A' },
    { key: 'group', abbr: 'GR', label: 'l_group', size: 6, minZoom: 15.807, enabled: false, rel: 1, echelon: 'A' },
  ],
};

export function loadSettings(): Settings {
  try { return parseSettings(JSON.parse(localStorage.getItem('tkm-settings') || 'null')); } catch { return structuredClone(DEFAULT_SETTINGS); }
}

/** Kontrollib brauserist või kasutaja kontolt loetud seadeid. */
export function parseSettings(s: any): Settings {
  try {
    if (s && Array.isArray(s.levels)) {
      // vanemates seadetes võib mõni väli puududa
      const levels = DEFAULT_SETTINGS.levels.map((d) => ({ ...d, ...(s.levels.find((l: Level) => l.key === d.key) ?? {}) }));
      if (s.levelsNews !== LEVELS_NEWS) levels.forEach((l, i) => { if (OLD_ZOOM[l.key as Level['key']].includes(l.minZoom)) l.minZoom = DEFAULT_SETTINGS.levels[i].minZoom; });
      s.levelsNews = LEVELS_NEWS;
      // vanemates seadetes oli üks linnuke "hybrid" pealiskihtide asemel
      const overlays = Array.isArray(s.overlays) ? s.overlays.map(String) : s.hybrid && s.basemap === 'foto' ? ['hybriid'] : [];
      // vanad seaded: vaikimisi aluskaart on nüüd topo
      if (!Array.isArray(s.overlays)) s.basemap = 'topo';
      delete s.hybrid;
      const d = structuredClone(DEFAULT_SETTINGS);
      // varem oli korraga üks aluskaart (basemap)
      const bases = (Array.isArray(s.bases) ? s.bases : [s.basemap]).filter((x: unknown): x is string => typeof x === 'string').slice(0, 20);
      delete s.basemap;
      const showE = { ...d.showE }, who = WHO_KEYS.find((k) => k === s.who) ?? 'all';
      for (const k of ENEMY_KEYS) if (typeof s.showE?.[k] === 'boolean') showE[k] = s.showE[k];
      const from = { ...d.from };
      for (const k of ['sqd', 'plt'] as const) if (Number.isFinite(s.from?.[k])) from[k] = s.from[k];
      for (const l of levels) if (!Number.isFinite(l.rel)) l.rel = 1;
      const rel = { ...d.rel }, show = { ...d.show };
      for (const k of REL_KEYS) if (Number.isFinite(s.rel?.[k])) rel[k] = s.rel[k];
      for (const k of SHOW_KEYS) if (typeof s.show?.[k] === 'boolean') show[k] = s.show[k];
      // „r:“ oli punase menüü eraldi olek; nüüd on seis mõlemal menüül ühine
      const strs = (v: unknown, def: string[]) => (Array.isArray(v) ? v.map(String).filter((x) => !x.startsWith('r:')).slice(0, 80) : def), u = s.ui ?? {};
      const ui: Settings['ui'] = {
        open: u.news === UI_NEWS ? strs(u.open, d.ui.open) : d.ui.open, news: UI_NEWS, pins: u.news === UI_NEWS ? strs(u.pins, d.ui.pins) : [], timeline: u.timeline !== false, tlOpen: u.tlOpen === true, hidden: strs(u.hidden, d.ui.hidden), quick: u.quick === false || u.quick === 0 ? 0 : u.quick === 2 ? 2 : 1, log: u.log !== false, logBox: u.logBox && Number.isFinite(u.logBox.w) && Number.isFinite(u.logBox.h) ? { w: Math.max(220, Math.min(3000, u.logBox.w)), h: Math.max(96, Math.min(3000, u.logBox.h)) } : null, assist: u.assist === true,
      };
      return { ...d, ...s, pass: parsePass(s.pass), overlays, analysis: ANALYSIS_KEYS.filter((k) => Array.isArray(s.analysis) && s.analysis.includes(k)), bases: bases.length ? bases : d.bases, levels, from, rel, show, showE, who, used: parseUsed(s.used), ui };
    }
  } catch { /* */ }
  return structuredClone(DEFAULT_SETTINGS);
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem('tkm-settings', JSON.stringify(s)); } catch { /* */ }
  onSave?.(s);
}
/** Seaded salvestatakse ka kasutaja kontole serveris (main.ts paneb siia saatja). */
let onSave: ((s: Settings) => void) | null = null;
export function onSettingsSave(fn: (s: Settings) => void) { onSave = fn; }

/** Jao osa märgi suurus: jao osade suurus korda selle taseme enda suurus. */
export const partSize = (s: Settings, rel = 1) => Math.round(Math.max(SIZE_MIN, Math.min(SIZE_MAX * 2, s.symbolSize * s.rel.part * rel)));
/**
 * Üksikvõitleja märk: kaugemal väiksem, et 5–7 m vahega mehed üksteist ei kataks, aga lühend jääb loetavaks.
 * Kui kasutaja tegi märgid vaikimisi suurusest suuremaks, kasvab võitleja samavõrra: tema valik loeb rohkem kui kattumine.
 */
export const manSize = (s: Settings, lat: number, zoom: number) => {
  const want = partSize(s, s.levels.find((l) => l.key === 'ind')?.rel), fit = Math.max(16, 7 / metersPerPixel(lat, zoom));
  return Math.round(Math.min(want, fit * Math.max(1, want / DEFAULT_SETTINGS.symbolSize)));
};
/** Tingmärgi suurus pikslites antud liigi jaoks. */
export const sizeFor = (s: Settings, k: RelKey | UnitTier) => Math.round(Math.max(SIZE_MIN, Math.min(SIZE_MAX * 2, s.symbolSize * s.rel[k])));

const VEHICLES: UnitType[] = ['pasi', 'cv90', 'sisu', 'man', 'mtlb', 'bmd2', 'brdm', 'nona', 'spg', 'mlrs', 'tank'];

export interface DisplaySymbol {
  pos: LngLat;
  sidc: string;
  designation: string;
  /** Kas see on terve üksus (mitte osa). */
  whole: boolean;
  /** Millised võitlejad koosseisus see märk on (ainult osal). */
  slots?: number[];
  /** Üksikvõitleja roll ja vaatlussuund (tuhandikes). */
  role?: RoleKey;
  look?: number;
  /** Selle taseme märgi suurus (Level.rel). */
  rel?: number;
}

/**
 * Jagab üksuse suumi järgi kuvatavateks märkideks: koosseis jagatakse järjest tükkideks,
 * iga tükk on üks märk. Üksikvõitlejal on tema ametikoha märk ja lühend.
 */
export function splitUnit(
  u: { key: string; app6?: string; aff: Aff; echelon: string; hq: boolean; pos: LngLat; designation: string; roster: RoleKey[]; slots?: number[]; org?: string; stance?: Stance },
  zoom: number, s: Settings, alive = u.roster.length, org: OrgNode[] = [], open = true,
): DisplaySymbol[] {
  const whole: DisplaySymbol = { pos: u.pos, sidc: unitSidc(u), designation: u.designation, whole: true };
  const roster = u.roster.slice(0, Math.max(0, alive));
  // masina meeskonda ei jagata kaardil võitlejateks
  const game = entry(u.key).game;
  if (roster.length < 2 || (!u.app6 && game && VEHICLES.includes(game))) return [whole];
  // ekraani keskel olev üksus on suumi järgi lahti, teised ühe taseme võrra koondatumad (kõige rohkem terve üksus)
  const levels = s.levels.filter((l) => l.enabled && l.size < roster.length), first = levels.findIndex((l) => zoom >= l.minZoom);
  const level = first < 0 ? undefined : levels[first + (open ? 0 : 1)];
  if (!level) return [whole];
  // osad tulevad struktuurist: seotud lahingpaarid ja pooljaod jäävad kokku, üksikvõitlejad on paaride kaupa kõrvuti
  const all = u.slots ?? u.roster.map((_, i) => i), role = new Map(all.map((k, i) => [k, u.roster[i]])), left = all.slice(0, roster.length);
  const chunks = level.size === 1 ? partSlots(org, u.org, left, 2).flat().map((k) => [k]) : partSlots(org, u.org, left, level.size);
  // üksikvõitlejad on oma tegelikul kohal maastikul
  if (level.size === 1) return soldiers(u.stance ?? {}, chunks.flat()).map((m) => {
    const r = role.get(m.slot)!;
    return { pos: offset(u.pos, m.dx, m.dy), sidc: roleSidc(r, u.aff), designation: ROLES[r].abbr, whole: false, slots: [m.slot], role: r, look: m.look };
  });
  // paigutus: märgid on üksteisest umbes kahe märgi laiuse kaugusel ekraanil, et need ei kattuks
  const mPerPx = (156543.03 * Math.cos((u.pos[1] * Math.PI) / 180)) / 2 ** zoom;
  const spacing = partSize(s, level.rel) * 2.4 * mPerPx;
  const cols = Math.ceil(Math.sqrt(chunks.length * 2));
  const lat = u.pos[1];
  const mx = 1 / (111320 * Math.cos((lat * Math.PI) / 180)), my = 1 / 111320;
  return chunks.map((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const dx = (col - (Math.min(cols, chunks.length) - 1) / 2) * spacing;
    const dy = row * spacing * 0.9;
    const pos: LngLat = [u.pos[0] + dx * mx, u.pos[1] - dy * my];
    if (c.length === 1) return { pos, sidc: roleSidc(role.get(c[0])!, u.aff), designation: ROLES[role.get(c[0])!].abbr, whole: false, slots: c, rel: level.rel };
    return { pos, sidc: unitSidc(u, level.echelon, false), designation: `${level.abbr}${i + 1}`, whole: false, slots: c, rel: level.rel };
  });
}

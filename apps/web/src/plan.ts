import type { BBox, Roe } from '@tkm/engine';
import type { Aff, RoleKey } from './symbols';

export type LngLat = [number, number];

export interface SymbolFeature {
  id: string;
  kind: 'symbol';
  layer: string;
  /** Kataloogi võti (symbols.ts CATALOG). */
  key: string;
  /** Kogu NATO kataloogist valitud märk (APP-6D, 12 numbrit); siis on key 'nato'. */
  app6?: string;
  aff: Aff;
  echelon: string;
  hq: boolean;
  pos: LngLat;
  designation: string;
  higher: string;
  info: string;
  /** Koosseis ametikohtade kaupa. Tühi = ei jagata võitlejateks. */
  roster: RoleKey[];
  /** Planeeritud marsruut, mida üksus mängu alguses järgib. */
  route: LngLat[];
  roe: Roe;
  /** Struktuurisõlm, mille alla üksus mängus kuulub (määrab, kes seda käsutab). */
  org?: string;
}

export type GraphicType = 'boundary' | 'phase' | 'attack' | 'axis' | 'area' | 'objective' | 'minefield' | 'text';
export const GRAPHIC_TYPES: GraphicType[] = ['boundary', 'phase', 'attack', 'axis', 'area', 'objective', 'minefield', 'text'];
export const IS_AREA: Record<GraphicType, boolean> = {
  boundary: false, phase: false, attack: false, axis: false, area: true, objective: true, minefield: true, text: false,
};
/** Mitu punkti on vaja vähemalt. */
export const MIN_POINTS: Record<GraphicType, number> = {
  boundary: 2, phase: 2, attack: 2, axis: 2, area: 3, objective: 3, minefield: 3, text: 1,
};

export interface GraphicFeature {
  id: string;
  kind: 'graphic';
  layer: string;
  gtype: GraphicType;
  color: 'b' | 'r' | 'k';
  label: string;
  coords: LngLat[];
}

export type PlanFeature = SymbolFeature | GraphicFeature;

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
}

export interface GameArea {
  bbox: BBox;
  terrain: { w: number; h: number; cell: number; rle: string };
}

export interface Plan {
  version: 1;
  name: string;
  layers: Layer[];
  activeLayer: string;
  features: PlanFeature[];
  area: GameArea | null;
  durationMin: number;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function emptyPlan(): Plan {
  const l = { id: uid(), name: 'Plaan', visible: true };
  return { version: 1, name: 'Uus plaan', layers: [l], activeLayer: l.id, features: [], area: null, durationMin: 30 };
}

/** Plaani hoidja: muudatused, tagasivõtmine ja automaatne salvestus brauserisse. */
export class PlanStore {
  plan: Plan;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners: (() => void)[] = [];

  constructor() {
    this.plan = load() ?? emptyPlan();
  }

  onChange(fn: () => void) { this.listeners.push(fn); }

  /** Kõik muudatused käivad selle kaudu, et neid saaks tagasi võtta. */
  change(fn: (p: Plan) => void) {
    this.undoStack.push(JSON.stringify(this.plan));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    fn(this.plan);
    this.emit();
  }

  /** Muudatus ilma uue tagasivõtmise sammuta (näiteks lohistamise ajal). */
  live(fn: (p: Plan) => void) { fn(this.plan); this.emit(); }
  checkpoint() {
    this.undoStack.push(JSON.stringify(this.plan));
    this.redoStack = [];
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(JSON.stringify(this.plan));
    this.plan = JSON.parse(s);
    this.emit();
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(JSON.stringify(this.plan));
    this.plan = JSON.parse(s);
    this.emit();
  }

  replace(p: Plan) {
    this.undoStack.push(JSON.stringify(this.plan));
    this.plan = p;
    this.emit();
  }

  find(id: string | null) { return id ? this.plan.features.find((f) => f.id === id) ?? null : null; }

  private emit() {
    save(this.plan);
    for (const l of this.listeners) l();
  }
}

const KEY = 'tkm-plan';
function load(): Plan | null {
  try {
    const s = localStorage.getItem(KEY);
    return s ? validatePlan(JSON.parse(s)) : null;
  } catch { return null; }
}
function save(p: Plan) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* täis või puudub */ }
}

const isLL = (p: unknown): p is LngLat => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Kontrollib failist loetud plaani üle. */
export function validatePlan(raw: any): Plan {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.layers) || !Array.isArray(raw.features)) throw new Error('Vigane plaanifail');
  const layers: Layer[] = raw.layers.map((l: any) => ({ id: String(l.id), name: String(l.name ?? '').slice(0, 60), visible: l.visible !== false }));
  if (!layers.length) layers.push({ id: uid(), name: 'Plaan', visible: true });
  const ids = new Set(layers.map((l) => l.id));
  const features: PlanFeature[] = [];
  for (const f of raw.features) {
    const layer = ids.has(f.layer) ? f.layer : layers[0].id;
    if (f.kind === 'symbol' && isLL(f.pos)) {
      features.push({
        id: String(f.id), kind: 'symbol', layer, key: String(f.key), aff: ['F', 'H', 'N', 'U'].includes(f.aff) ? f.aff : 'F',
        echelon: String(f.echelon ?? 'B').slice(0, 1), hq: !!f.hq, pos: f.pos,
        designation: String(f.designation ?? '').slice(0, 30), higher: String(f.higher ?? '').slice(0, 30), info: String(f.info ?? '').slice(0, 60),
        roster: Array.isArray(f.roster) ? f.roster.slice(0, 60).map(String) : [],
        route: Array.isArray(f.route) ? f.route.filter(isLL).slice(0, 50) : [],
        roe: ['free', 'return', 'hold'].includes(f.roe) ? f.roe : 'free',
        ...(typeof f.org === 'string' && f.org ? { org: f.org.slice(0, 64) } : {}),
        ...(typeof f.app6 === 'string' && /^\d{12}$/.test(f.app6) ? { app6: f.app6 } : {}),
      });
    } else if (f.kind === 'graphic' && Array.isArray(f.coords) && f.coords.every(isLL)) {
      features.push({
        id: String(f.id), kind: 'graphic', layer, gtype: f.gtype, color: ['b', 'r', 'k'].includes(f.color) ? f.color : 'k',
        label: String(f.label ?? '').slice(0, 60), coords: f.coords.slice(0, 500),
      });
    }
  }
  return {
    version: 1, name: String(raw.name ?? 'Plaan').slice(0, 80), layers,
    activeLayer: ids.has(raw.activeLayer) ? raw.activeLayer : layers[0].id, features,
    area: raw.area && Array.isArray(raw.area.bbox) && raw.area.terrain ? raw.area : null,
    durationMin: Number.isFinite(raw.durationMin) ? raw.durationMin : 30,
  };
}

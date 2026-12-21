import type { Mode, Order, Pace, Roe, Shell, UnitView } from '@tkm/engine';
import { UNITS, canSplit } from '@tkm/engine';
import type { Key } from './i18n';
import { t } from './i18n';

/** Mida järgmine klõps kaardil teeb. */
export type Aim = 'move' | 'waypoint' | Shell;

export interface OrderContext {
  /** Valitud üksused, mida mängija võib käsutada. */
  units: UnitView[];
  aim: Aim;
  setAim: (a: Aim) => void;
  send: (o: Order) => void;
}

/**
 * Üks käsunupp mängu vasakus menüüs. Uue käsu lisamiseks lisa kirje massiivi ORDERS
 * (ja kui käsk on mootorile uus, siis ka tüüp Order ja selle täitmine sim.ts-is, vt README).
 */
export interface OrderDef {
  id: string;
  group: 'mode' | 'move' | 'pace' | 'fire' | 'support' | 'team';
  label: (c: OrderContext) => string;
  /** Kiirklahv (KeyboardEvent.code). */
  key: string;
  active?: (c: OrderContext) => boolean;
  /** Vaikimisi on nupp lubatud, kui mõni üksus on valitud. */
  enabled?: (c: OrderContext) => boolean;
  /** Kui false, siis nuppu valitud üksustele ei näidata. */
  visible?: (c: OrderContext) => boolean;
  run: (c: OrderContext) => void;
}

export const ORDER_GROUPS: { id: OrderDef['group']; label: Key }[] = [
  { id: 'move', label: 'og_move' }, { id: 'pace', label: 'og_pace' }, { id: 'mode', label: 'og_mode' }, { id: 'fire', label: 'og_fire' }, { id: 'support', label: 'og_support' }, { id: 'team', label: 'og_team' },
];

const all = (c: OrderContext, f: (u: UnitView) => boolean) => c.units.length > 0 && c.units.every(f);
const each = (c: OrderContext, make: (id: string) => Order) => { for (const u of c.units) c.send(make(u.id)); };
export const canFireAt = (u: UnitView) => UNITS[u.type].indirect;

const aimOrder = (id: string, aim: Aim, label: Key, key: string, group: OrderDef['group'], extra: Partial<OrderDef> = {}): OrderDef => ({
  id, group, key, label: () => t(label), active: (c) => c.units.length > 0 && c.aim === aim, run: (c) => c.setAim(c.aim === aim ? 'move' : aim), ...extra,
});
const roe = (r: Roe, key: string): OrderDef => ({
  id: 'roe-' + r, group: 'fire', key, label: () => t(`roe_${r}`), active: (c) => all(c, (u) => u.roe === r),
  run: (c) => each(c, (unitId) => ({ kind: 'roe', unitId, roe: r })),
});
const pace = (p: Pace, key: string): OrderDef => ({
  id: 'pace-' + p, group: 'pace', key, label: () => t(`pace_${p}`), active: (c) => all(c, (u) => u.pace === p),
  run: (c) => each(c, (unitId) => ({ kind: 'pace', unitId, pace: p })),
});
const mode = (m: Mode, key: string): OrderDef => ({
  id: 'mode-' + m, group: 'mode', key, label: () => t(`mode_${m}`), active: (c) => all(c, (u) => u.mode === m),
  run: (c) => each(c, (unitId) => ({ kind: 'mode', unitId, mode: m })),
});
const indirect: Partial<OrderDef> = {
  visible: (c) => c.units.some(canFireAt), enabled: (c) => c.units.some((u) => canFireAt(u) && (u.ammo ?? 0) > 0),
};

export const ORDERS: OrderDef[] = [
  aimOrder('move', 'move', 'move', 'KeyM', 'move'),
  aimOrder('waypoint', 'waypoint', 'waypoint', 'KeyV', 'move'),
  { id: 'stop', group: 'move', key: 'KeyX', label: () => t('stop'), run: (c) => each(c, (unitId) => ({ kind: 'stop', unitId })) },
  pace('fast', 'Digit1'), pace('normal', 'Digit2'), pace('stealth', 'Digit3'),
  mode('manual', 'Digit4'), mode('defend', 'Digit5'), mode('attack', 'Digit6'), mode('recon', 'Digit7'),
  roe('return', 'KeyE'), roe('free', 'KeyF'), roe('hold', 'KeyH'),
  {
    id: 'smoke', group: 'support', key: 'KeyS',
    label: (c) => `${t('smoke')} (${c.units.reduce((n, u) => n + (u.smoke ?? 0), 0)})`,
    enabled: (c) => c.units.some((u) => (u.smoke ?? 0) > 0),
    run: (c) => { for (const u of c.units) if (u.smoke) c.send({ kind: 'smoke', unitId: u.id }); },
  },
  aimOrder('fire-he', 'he', 'fireHe', 'KeyT', 'support', indirect),
  aimOrder('fire-smoke', 'smoke', 'fireSmoke', 'KeyY', 'support', indirect),
  // meeskonnad: jaga jagu kaheks või võta lähedal olevad osad kokku
  {
    id: 'split', group: 'team', key: 'KeyJ', label: () => t('teamSplit'), visible: (c) => c.units.some((u) => canSplit(u)),
    run: (c) => { for (const u of c.units) if (canSplit(u)) c.send({ kind: 'split', unitId: u.id }); },
  },
  {
    id: 'merge', group: 'team', key: 'KeyU', label: () => t('teamMerge'), visible: (c) => c.units.some((u) => u.part),
    // sama jao kohta piisab ühest käsust
    run: (c) => { const done = new Set<string>(); for (const u of c.units) if (u.part && !done.has(u.part.of)) { done.add(u.part.of); c.send({ kind: 'merge', unitId: u.id }); } },
  },
];

export const orderEnabled = (o: OrderDef, c: OrderContext) => c.units.length > 0 && (o.enabled?.(c) ?? true);
export const keyLabel = (code: string) => code.replace(/^(Key|Digit)/, '');

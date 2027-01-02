import type { DigLevel, Mode, Order, Pace, Roe, Shell, UnitView } from '@tkm/engine';
import { UNITS, canShell, canSplit } from '@tkm/engine';
import type { Key } from './i18n';
import { t } from './i18n';

/** Mida järgmine klõps kaardil teeb. */
export type Aim = 'move' | 'waypoint' | 'dropoff' | 'look' | 'fpv' | 'isr' | Shell;
/** Sihtimine, mis kehtib ainult ühe klõpsu ja sobivate üksuste kohta. */
export const isFireAim = (a: Aim): a is 'fpv' | 'isr' | Shell => a !== 'move' && a !== 'waypoint' && a !== 'dropoff' && a !== 'look';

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
  group: 'mode' | 'move' | 'pace' | 'fire' | 'support' | 'dig' | 'drone' | 'team' | 'ride';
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
  { id: 'move', label: 'og_move' }, { id: 'ride', label: 'og_ride' }, { id: 'pace', label: 'og_pace' }, { id: 'mode', label: 'og_mode' }, { id: 'fire', label: 'og_fire' }, { id: 'support', label: 'og_support' }, { id: 'dig', label: 'og_dig' }, { id: 'drone', label: 'og_drone' }, { id: 'team', label: 'og_team' },
];

const all = (c: OrderContext, f: (u: UnitView) => boolean) => c.units.length > 0 && c.units.every(f);
const each = (c: OrderContext, make: (id: string) => Order) => { for (const u of c.units) c.send(make(u.id)); };
/** Kas üksus saab lasta kaartult selle moonaga: automaatgranaadiheitja laseb ainult tavalist. */
export const canFireAt = (u: UnitView, shell: Shell = 'he') => (UNITS[u.type].indirect || !!UNITS[u.type].lob) && canShell(u.type, shell);
export const SHELL_NAME: Record<Shell, Key> = { he: 'shellHe', air: 'shellAir', smoke: 'smoke' };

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
const dig = (level: DigLevel, key: string): OrderDef => ({
  id: 'dig-' + level, group: 'dig', key, label: () => t(`dig_${level}`), active: (c) => all(c, (u) => u.digTo === level),
  visible: (c) => c.units.some((u) => UNITS[u.type].dismounted),
  run: (c) => { for (const u of c.units) if (UNITS[u.type].dismounted) c.send({ kind: 'dig', unitId: u.id, level }); },
});
/** Üksus saab selle sihtimisega käsu täita: miinipilduja kaudtuli, droonidega üksus FPV või luuredroon. */
export const canAim = (u: UnitView, a: Aim) => (a === 'fpv' || a === 'isr' ? (u.drones?.[a] ?? 0) > 0 : !isFireAim(a) || canFireAt(u, a));
const drone = (k: 'fpv' | 'isr', label: Key, key: string): OrderDef => aimOrder(k, k, label, key, 'drone', {
  label: (c) => `${t(label)} (${c.units.reduce((n, u) => n + (u.drones?.[k] ?? 0), 0)})`,
  visible: (c) => c.units.some((u) => u.drones), enabled: (c) => c.units.some((u) => canAim(u, k)),
});
/** Mõni valitud masin veab mehi. */
const hasRiders = (c: OrderContext) => c.units.some((u) => u.cargo?.length);
const indirect = (shell: Shell): Partial<OrderDef> => ({
  visible: (c) => c.units.some((u) => canFireAt(u, shell)), enabled: (c) => c.units.some((u) => canFireAt(u, shell) && (u.ammo ?? 0) > 0),
});

export const ORDERS: OrderDef[] = [
  aimOrder('move', 'move', 'move', 'KeyM', 'move'),
  aimOrder('waypoint', 'waypoint', 'waypoint', 'KeyV', 'move'),
  aimOrder('look', 'look', 'lookDir', 'KeyR', 'move'),
  { id: 'stop', group: 'move', key: 'KeyX', label: () => t('stop'), run: (c) => each(c, (unitId) => ({ kind: 'stop', unitId })) },
  // jalavägi masina peale ja maha
  {
    id: 'mount', group: 'ride', key: 'KeyG', label: () => t('mount'), visible: (c) => c.units.some((u) => UNITS[u.type].dismounted),
    // koos jalaväega valitud masin: minnakse just selle juurde, ka kaugemalt
    run: (c) => { const v = c.units.filter((u) => UNITS[u.type].seats > 0), on = v.length === 1 ? { on: v[0].id } : {}; for (const u of c.units) if (UNITS[u.type].dismounted) c.send({ kind: 'mount', unitId: u.id, ...on }); },
  },
  // koos masinaga edasi: kas sihtkohas maha või jäädakse peale
  aimOrder('dropoff', 'dropoff', 'dropoff', 'KeyA', 'ride', { visible: hasRiders }),
  aimOrder('stayon', 'move', 'stayOn', 'KeyC', 'ride', { visible: hasRiders, run: (c) => c.setAim('move') }),
  {
    id: 'dismount', group: 'ride', key: 'KeyN', label: () => t('dismount'), visible: (c) => c.units.some((u) => UNITS[u.type].seats > 0), enabled: (c) => c.units.some((u) => u.cargo?.length),
    run: (c) => { for (const u of c.units) if (u.cargo?.length) c.send({ kind: 'dismount', unitId: u.id }); },
  },
  pace('fast', 'Digit1'), pace('normal', 'Digit2'), pace('stealth', 'Digit3'),
  mode('manual', 'Digit4'), mode('defend', 'Digit5'), mode('attack', 'Digit6'), mode('recon', 'Digit7'),
  roe('return', 'KeyE'), roe('free', 'KeyF'), roe('hold', 'KeyH'),
  {
    id: 'smoke', group: 'support', key: 'KeyS',
    label: (c) => `${t('smoke')} (${c.units.reduce((n, u) => n + (u.smoke ?? 0), 0)})`,
    enabled: (c) => c.units.some((u) => (u.smoke ?? 0) > 0),
    run: (c) => { for (const u of c.units) if (u.smoke) c.send({ kind: 'smoke', unitId: u.id }); },
  },
  aimOrder('fire-he', 'he', 'fireHe', 'KeyT', 'support', indirect('he')),
  aimOrder('fire-air', 'air', 'fireAir', 'KeyQ', 'support', indirect('air')),
  aimOrder('fire-smoke', 'smoke', 'fireSmoke', 'KeyY', 'support', indirect('smoke')),
  dig(1, 'KeyK'), dig(2, 'KeyL'), dig(3, 'KeyO'),
  drone('isr', 'droneIsr', 'KeyI'),
  { id: 'drop', group: 'drone', key: 'KeyB', label: () => t('droneDrop'), visible: (c) => c.units.some((u) => u.drones?.isr), run: (c) => { for (const u of c.units) if (u.drones?.isr) c.send({ kind: 'drop', unitId: u.id }); } },
  drone('fpv', 'droneFpv', 'KeyP'),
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

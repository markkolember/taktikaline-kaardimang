import type { GameEvent } from '@tkm/engine';
import { t, type Key } from './i18n';

/** Ettekande tähtsus: värvib rea ja otsustab, kas seda kaardil raadiosõnumina näidata. */
const LEVEL: Record<GameEvent['code'], 'info' | 'warn' | 'bad' | 'good'> = {
  contact: 'warn', arrived: 'info', underFire: 'warn', pinned: 'bad', losses: 'bad', ammoLow: 'warn', ammoOut: 'bad', resupplied: 'good',
  noRoute: 'warn', smoke: 'info', split: 'info', merge: 'info', mergeFar: 'warn', fireMission: 'info', fireDone: 'info', firePlan: 'good', firePlanFail: 'bad', lost: 'bad', killed: 'good', captured: 'good', mines: 'bad', over: 'info',
};
export const reportLevel = (e: GameEvent) => LEVEL[e.code] ?? 'info';

/** Ettekanne valitud keeles. Mall on sõnastikus võtmega ev_<kood>, väärtused {nimi} kujul. */
export function reportText(e: GameEvent): string {
  const v: Record<string, string> = Object.fromEntries(Object.entries(e.p).map(([k, x]) => [k, String(x)]));
  if (v.type) v.type = t(('ut_' + v.type) as Key).toLowerCase();
  if (e.code === 'contact') v.dir = t(('dir_' + v.dir) as Key);
  if (v.shell) v.shell = t(v.shell === 'smoke' ? 'smoke' : 'shellHe').toLowerCase();
  if (v.side) v.side = t(v.side === 'b' ? 'sideB' : 'sideR');
  if (v.reason) v.reason = t(('over_' + v.reason) as Key);
  return t(('ev_' + e.code) as Key).replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '');
}

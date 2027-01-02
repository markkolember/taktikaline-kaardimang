import { parseShell, type GameEvent, type Side } from '@tkm/engine';
import { SHELL_NAME } from './orders';
import { t, type Key } from './i18n';

/** Ettekande tähtsus: värvib rea ja otsustab, kas seda kaardil raadiosõnumina näidata. */
const LEVEL: Record<GameEvent['code'], 'info' | 'warn' | 'bad' | 'good'> = {
  contact: 'warn', arrived: 'info', missionDone: 'good', fixed: 'info', fixedOut: 'warn', attached: 'info', detached: 'info', underFire: 'warn', pinned: 'bad', losses: 'bad', vehicleHit: 'bad', ammoLow: 'warn', ammoOut: 'bad', resupplied: 'good',
  noRoute: 'warn', smoke: 'info', split: 'info', mount: 'info', mountNone: 'warn', dismount: 'info', drill: 'warn', ambush: 'bad', bailOut: 'bad', dugIn: 'good', droneUp: 'info', noFly: 'warn', droneDown: 'good', droneLost: 'bad', droneBack: 'info', fpvMiss: 'warn', dropMiss: 'warn', dropNone: 'warn',
  damage: 'bad', bda: 'good', bdaNone: 'info', bdaUnknown: 'warn', merge: 'info', mergeFar: 'warn', fireMission: 'info', fireDone: 'info', firePlan: 'good', firePlanFail: 'bad', lost: 'bad', killed: 'good', captured: 'info', fallBack: 'bad', mines: 'bad', over: 'info',
};
/** `me` on vaataja pool (null = mängu juht): eesmärgi võtmine on hea uudis ainult võtjale. */
export const reportLevel = (e: GameEvent, me: Side | null) => (e.code === 'captured' && me ? (e.p.side === me ? 'good' : 'bad') : LEVEL[e.code] ?? 'info');

/** Ettekanne valitud keeles. Mall on sõnastikus võtmega ev_<kood>, väärtused {nimi} kujul. */
export function reportText(e: GameEvent): string {
  const v: Record<string, string> = Object.fromEntries(Object.entries(e.p).map(([k, x]) => [k, String(x)]));
  if (v.type) v.type = t(('ut_' + v.type) as Key).toLowerCase();
  if (e.code === 'contact') v.dir = t(('dir_' + v.dir) as Key);
  if (v.shell) v.shell = t(SHELL_NAME[parseShell(v.shell)]).toLowerCase();
  if (v.drone) v.drone = t(('dr_' + v.drone) as Key);
  if (v.cause) v.cause = t(('cause_' + v.cause) as Key);
  if (v.grade) v.grade = t(('grade_' + v.grade) as Key);
  if (v.dug) v.dugName = e.code === 'damage' && v.dug === '0' ? `${t('dugLevel').toLowerCase()} ${t('dug_0')}` : t((v.dug === '0' ? 'dug_0' : 'dig_' + v.dug) as Key).toLowerCase();
  if (v.mission) v.mission = t(('ms_' + v.mission) as Key).toLowerCase();
  if (v.side) v.side = t(v.side === 'b' ? 'sideB' : 'sideR');
  if (v.why) v.why = t(('why_' + v.why) as Key);
  if (v.reason) v.reason = t(('over_' + v.reason) as Key);
  return t(('ev_' + e.code) as Key).replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '');
}

/**
 * Kahjude hindamise jaotis: oma kahjud põhjuste kaupa (täpsed) ja vastase kahjud (ainult see, mida nähti).
 * Arvud tulevad ettekannetest, mida server saadab iga mängijale ühe korra.
 */
export function damageHtml(list: GameEvent[], all: boolean, side: 'b' | 'r', esc: (s: string) => string): string {
  const own = (who: 'b' | 'r') => {
    const by = new Map<string, { hits: number; lost: number }>();
    for (const e of list) if (e.code === 'damage' && (!e.to || e.to === who)) {
      const c = by.get(String(e.p.cause)) ?? { hits: 0, lost: 0 };
      c.hits++; c.lost += Number(e.p.lost);
      by.set(String(e.p.cause), c);
    }
    if (!by.size) return `<p class="small">${esc(t('dmgNo'))}</p>`;
    return `<table class="sum"><tr><td>${esc(t('dmgCause'))}</td><td>${esc(t('dmgHits'))}</td><td>${esc(t('dmgLost'))}</td></tr>${[...by].map(([c, x]) =>
      `<tr><th>${esc(t(('cause_' + c) as Key))}</th><td>${x.hits}</td><td>${x.lost}</td></tr>`).join('')}</table>`;
  };
  // admin näeb mõlema poole täpseid kahjusid, hinnanguid tal vaja pole
  if (all) return (['b', 'r'] as const).map((s) => `<div class="grp">${esc(t(s === 'b' ? 'sideB' : 'sideR'))}</div>${own(s)}`).join('');
  const foe = list.filter((e) => e.code === 'bda' && (!e.to || e.to === side)).slice(-12).reverse();
  return `<div class="grp">${esc(t('dmgOwn'))}</div>${own(side)}<div class="grp">${esc(t('dmgFoe'))}</div>
    ${foe.length ? foe.map((e) => `<p class="small">${esc(reportText(e))}</p>`).join('') : `<p class="small">${esc(t('dmgNo'))}</p>`}<p class="small">${esc(t('dmgFoeHelp'))}</p>`;
}

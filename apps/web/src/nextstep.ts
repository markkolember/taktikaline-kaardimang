/**
 * KIHT: FRONTEND (puhas arvutus, ilma ekraanita). Mida Abiline soovitab järgmisena teha: planeerimisel mängu alustamiseks tegemata sammud ja
 * siis soovitused, TOM-i etapis kuni valmisolekuni ja lahingus see, mida mängumootori vihjed (advisor.ts) ei kata.
 * Reeglid, mitte väline teenus. Teise poole kohta öeldakse ainult seda, mida mängija ise juba näeb.
 */
import { SOLVE_MAKE, SOLVE_TELL, briefEmpty, tiersOf, type BriefTier, type Side, type UnitView } from '@tkm/engine';
import { outside } from './areabox';
import type { Key } from './i18n';
import type { Where } from './guide';
import type { Plan, SymbolFeature } from './plan';
import { gameTypeOf, startNeeds, type StartNeed, type TomStatus } from './session';

/** Üks soovitus. `where` viib menüüs õigesse kohta, `unit` valib üksuse, `start` avab mängu alustamise akna. */
export interface NextItem { id: string; text: Key; v?: Record<string, string | number>; where?: Where; unit?: string; start?: true; /** Võib vahele jätta: mängu alustamist see ei takista. */ skip?: true; warn?: true }

const sec = (side: 'left' | 'right', id: string, ...open: string[]): Where => ({ side, open: [id, ...open], find: `.sec[data-s="${id}"]` });
const AREA: Where = { side: 'right', open: ['setup', 'area'], find: '#gArea' }, STRUCT: Where = { side: 'right', open: ['players'], find: '.strs' };

// --- Planeerimine ---

export interface PlanCtx { /** Pool, kellena planeeritakse; mängu juhil puudub. */ side: Side | null; /** Mänguala ja reeglid määrab mängu juht. */ areaLock: boolean; canAdd: (s: Side) => boolean; saved: boolean }

/** Mida mängu alustamiseks veel vaja on. Tingimused on samad, mille järgi mäng käivitub (startNeeds). */
export function planTodo(p: Plan, c: PlanCtx): NextItem[] {
  const item = (n: StartNeed): NextItem => {
    if (n === 'area') return c.areaLock ? { id: n, text: 'nxAreaLock' } : { id: n, text: 'nxArea', where: AREA };
    const s: Side = n === 'unitsB' ? 'b' : 'r', name = s === 'b' ? 'B' : 'R';
    // üksused on olemas, aga jäid mängualast välja
    if (p.area && p.features.some((f) => f.kind === 'symbol' && f.aff === (s === 'b' ? 'F' : 'H') && !f.reserve && gameTypeOf(f))) return { id: n, text: `nxInside${name}`, unit: outside(p).find((f) => f.aff === (s === 'b' ? 'F' : 'H'))?.id };
    return c.canAdd(s) ? { id: n, text: `nxUnits${name}`, where: STRUCT } : { id: n, text: 'nxUnitsLock' };
  };
  // valmis mängus ei ole teise poole üksusi mängijale näha: nende puudumisest ei räägita
  const mine = p.op && p.op.as !== 'a' ? (p.op.as === 'b' ? 'unitsB' : 'unitsR') : null;
  return startNeeds(p).filter((n) => !mine || n === 'area' || n === mine).map(item);
}

/** Soovitused, mis teevad plaani paremaks, aga mängu alustamist ei takista. */
export function planTips(p: Plan, c: PlanCtx): NextItem[] {
  const out: NextItem[] = [], sides: Side[] = c.side ? [c.side] : ['b', 'r'];
  const own = p.features.filter((f): f is SymbolFeature => f.kind === 'symbol' && !f.reserve && !!gameTypeOf(f) && sides.includes(f.aff === 'F' ? 'b' : 'r') && (f.aff === 'F' || f.aff === 'H'));
  // kõrgemalt käsku ei pruugi olla: tühja B kohta midagi ei öelda, meelde tuletatakse ainult oma käsku
  if (sides.some((s) => tiersOf(s).every((k) => briefEmpty(p.briefs[k])))) out.push({ id: 'order', text: 'nxOrder', where: sec('left', 'own'), skip: true });
  if (own.length && !own.some((f) => f.task || f.route.length) && !sides.some((s) => tiersOf(s).some((k) => p.briefs[k]?.tasks.length))) out.push({ id: 'tasks', text: 'nxTasks', unit: own[0].id, skip: true });
  if (!c.saved) out.push({ id: 'save', text: 'nxSave', where: sec('right', 'games'), skip: true });
  return out;
}

// --- TOM: enne lahingut ---

const TOM = (find: string): Where => ({ side: 'left', open: ['tom'], find });
export function tomTodo(p: Plan, s: TomStatus, side: Side | null, host: boolean): NextItem[] {
  if (s.phase === 'wait') return [{ id: 'clock', text: host ? 'nxTomStart' : 'nxTomWait' }];
  if (!side) return [{ id: 'lead', text: 'nxTomLead', where: TOM('.sec[data-s="tom"]') }];
  if (!s.write) return [{ id: 'read', text: s.text ? 'nxTomText' : 'nxTomRead', where: sec('left', 'ord') }];
  if (s.ready[side]) return [{ id: 'foe', text: 'nxTomFoe' }];
  const b = p.briefs[side as BriefTier], out: NextItem[] = [];
  if (![...SOLVE_MAKE, ...SOLVE_TELL].some((k) => b?.text[k])) out.push({ id: 'sol', text: 'nxTomSol', where: sec('left', 'sol'), skip: true });
  if (s.phase === 'plan' && !b?.tasks.length) out.push({ id: 'own', text: 'nxTomOwn', where: sec('left', 'own'), skip: true });
  return [...out, { id: 'ready', text: 'nxTomReady', where: TOM('#tomReady') }];
}

// --- Lahing: vihjete järel see, mis hoiab mängu kinni või üksused jõude ---

export interface BattleCtx { over: boolean; paused: boolean; canPause: boolean; replay: boolean; /** Üksused, keda mängija ise juhib (mängu juhil ja vaatajal tühi). */ own: UnitView[] }
/** Käsuta üksus: seisab, missiooni ei ole või on see täidetud (kaitse kestab edasi), kaevik ei ole valmis, ei tulista ja arvuti teda ei juhi. */
export const idle = (u: UnitView) => !u.auto && !u.path?.length && !u.route?.length && (!u.mission || (!!u.mission.done && u.mission.kind !== 'defend')) && (u.dug ?? 0) < 100 && !u.firing && !u.fire && u.hp > 0;
export function battleTodo(c: BattleCtx): NextItem[] {
  if (c.replay) return [{ id: 'replay', text: 'nxReplay', where: sec('left', 'aar') }];
  if (c.over) return [{ id: 'over', text: 'nxOver', where: { side: 'right', open: ['players'], find: '#gQuit' } }];
  const out: NextItem[] = [], free = c.own.filter(idle);
  if (free.length) out.push({ id: 'idle', text: free.length > 1 ? 'nxIdleN' : 'nxIdle', v: { unit: free[0].name, n: free.length - 1 }, unit: free[0].id, skip: true });
  if (c.paused) out.push(c.canPause ? { id: 'pause', text: 'nxPause', where: { side: 'left', open: ['run'], find: '#gPause' } } : { id: 'pause', text: 'nxPauseHost' });
  return out;
}

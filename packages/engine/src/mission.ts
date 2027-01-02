import type { DigLevel, GameState, MissionKind, Mode, Pace, Pt, Roe, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { specOf } from './arms.js';
import { PINNED, dist, say, setPath } from './sim.js';
import { spotTaken } from './spacing.js';

// --- Missioonid: üks valik määrab liikumisviisi, tulereeglid, käitumise teel ja tegevuse kohal ---

interface MissionSpec {
  pace: Pace;
  roe: Roe;
  /** Käitumine pärast kohalejõudmist. */
  after: Mode;
  /** Millise tasemeni kohal kaevutakse. */
  dig?: DigLevel;
  /** Nähtava vastase korral teel: võtab lahingu vastu, jääb vaatlema või läheb edasi. */
  meet: 'fight' | 'watch' | 'go';
}
export const MISSIONS: Record<MissionKind, MissionSpec> = {
  seize: { pace: 'normal', roe: 'free', after: 'defend', meet: 'fight' },
  defend: { pace: 'normal', roe: 'free', after: 'defend', dig: 2, meet: 'go' },
  recon: { pace: 'stealth', roe: 'return', after: 'defend', meet: 'watch' },
  support: { pace: 'normal', roe: 'free', after: 'defend', dig: 1, meet: 'go' },
  move: { pace: 'normal', roe: 'return', after: 'manual', meet: 'go' },
  sneak: { pace: 'stealth', roe: 'hold', after: 'manual', meet: 'go' },
  withdraw: { pace: 'fast', roe: 'return', after: 'manual', meet: 'go' },
};
export const MISSION_KINDS = Object.keys(MISSIONS) as MissionKind[];
export const parseMission = (v: unknown): MissionKind | undefined => MISSION_KINDS.find((k) => k === v);

/** Kui kaua (sekundites) rünnakul olev üksus teel tulevahetuses peatub, enne kui edasi surub, ja kui kaua enne uut peatust liigub. */
const FIGHT_HOLD = 90;
const PUSH_ON = 60;

/** Paneb üksusele missiooni kehtima. Teekonna annab kutsuja. */
export function startMission(u: Unit, kind: MissionKind, to: Pt) {
  const m = MISSIONS[kind];
  u.mission = { kind, to };
  u.mode = 'manual'; u.pace = m.pace; u.roe = m.roe; u.fire = null;
  if (UNITS[u.type].dismounted) u.digTo = m.dig ?? 1;
}

/** Missiooniga üksused tegutsevad teel ja kohal ise. `vis` on vastased, mida oma pool näeb. */
export function runMissions(g: GameState, vis: Record<Side, Set<string>>) {
  for (const u of g.units) {
    const m = u.mission;
    if (!m || m.done) continue;
    // arvuti juhitud üksusel on oma otsused
    if (g.ai.includes(u.side) || (g.auto.includes(u.id) && u.manualUntil <= g.t)) { delete u.mission; continue; }
    if (u.supp >= PINNED) continue;
    const spec = MISSIONS[m.kind], range = specOf(g.scenario, u.type).range;
    const near = spec.meet === 'go' || UNITS[u.type].indirect ? Infinity
      : Math.min(...g.units.filter((e) => e.side !== u.side && vis[u.side].has(e.id)).map((e) => dist(u, e)));
    const met = near <= range * (spec.meet === 'watch' ? 1.2 : 0.8);
    if (m.rest) {
      // luure ootab, kuni vastast enam ei ole näha; rünnakul surutakse mõne aja pärast edasi
      if (met && (spec.meet === 'watch' || g.t - m.since! < FIGHT_HOLD)) continue;
      u.route = m.rest; delete m.rest; m.since = g.t;
      continue;
    }
    const busy = u.path.length > 0 || u.route.length > 0;
    if (busy && met && (spec.meet === 'watch' || m.since === undefined || g.t - m.since > PUSH_ON)) {
      m.rest = [...u.path.slice(-1), ...u.route]; m.since = g.t;
      u.path = []; u.route = [];
      continue;
    }
    if (busy) continue;
    // rivis kõrvuti minnes ei pruugi täpselt samasse punkti pääseda, seega piisab lähedusest; oma üksuse hõivatud kohta ei trügita
    if (dist(u, { x: m.to[0], y: m.to[1] }) > 60 && !m.tried && !spotTaken(g, u, m.to)) { m.tried = true; if (setPath(g, u, m.to)) continue; }
    m.done = true;
    u.mode = spec.after;
    say(g, u, 'missionDone', 0, { mission: m.kind });
  }
}

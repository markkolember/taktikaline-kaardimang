import {
  COURSE_TEXT, damageOf, firstSeen, fireOutcome, frameAt, keyEvents, parseScenario, planAt, planOutcome, replayOrders, replayView, trails,
  type FireOutcome, type OrderEntry, type PlanAct, type PlanStep, type Pt, type Replay, type Role, type Scenario, type Side, type UnitOutcome,
} from '@tkm/engine';
import { SHELL_NAME } from './orders';
import { reportLevel } from './reports';
import { api, currentRole } from './account';
import { t, type Key } from './i18n';
import { esc } from './orderbook';
import type { Session } from './session';

/**
 * Järelarutelu: lõppenud mäng ajajoonel. Salvestis näeb äpi jaoks välja nagu mäng (sama Session liides),
 * nii et kaart, udu ja märgid joonistatakse sama koodiga. Vahetada saab vaatajat: mõlemad pooled, sinine või punane.
 */
export type Who = Side | 'all';
/** Kui kaua üks planeerimise samm esitamisel ees on (sekundites). */
const STEP_S = 1.5;
export const AAR_SPEEDS = [5, 10, 30, 60, 120];

export class ReplaySession implements Session {
  side: Side = 'b';
  role: Role = { kind: 'admin' };
  cmd = new Set<string>();
  isHost = true;
  onState: Session['onState'] = () => {};
  onInfo: Session['onInfo'] = () => {};
  who: Who = 'all';
  /** Mida kaardil lisaks näidata: planeeritud marsruudid ja tegelikud teekonnad. */
  show = { plan: true, trail: true };
  t = 0;
  /** Planeerimise samm, mida parajasti vaadatakse; null = lahing. */
  step: number | null = null;
  private stepAcc = 0;
  private paused = true;
  private speed = 30;
  private timer: number;
  private last = performance.now();
  private frame = -1;
  private outcomes: Partial<Record<Side, { units: UnitOutcome[]; fires: FireOutcome[] }>> = {};
  readonly seen: ReturnType<typeof firstSeen>;

  constructor(readonly replay: Replay, readonly name: string, readonly game: string) {
    this.seen = firstSeen(replay);
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  get scenario(): Scenario { return this.replay.scenario; }
  get end() { return this.replay.frames.at(-1)?.t ?? 0; }

  // --- Esitamine ja kerimine ---

  private tick() {
    const now = performance.now(), dt = (now - this.last) / 1000;
    this.last = now;
    if (this.paused) return;
    if (this.step !== null) {
      // planeerimise sammud käivad ükshaaval, pärast viimast algab lahing
      this.stepAcc += dt;
      if (this.stepAcc >= STEP_S) { this.stepAcc = 0; this.nextStep(1); }
      return;
    }
    this.t = Math.min(this.end, this.t + dt * this.speed);
    if (this.t >= this.end) { this.paused = true; this.emit(); } else if (frameAt(this.replay, this.t) !== this.frame) this.emit();
  }
  emit() {
    this.frame = frameAt(this.replay, this.t);
    const view = replayView(this.replay, this.frame, this.who);
    if (this.step !== null) {
      const at = new Map(planAt(this.plan, this.step).map((u) => [u[0], u]));
      for (const u of view.units) { const p = at.get(u.id); if (p) { u.x = p[1]; u.y = p[2]; } }
      view.contacts = []; view.sounds = [];
    }
    this.onState({ view, paused: this.paused, speed: this.speed });
  }
  get plan(): PlanStep[] { return this.replay.plan ?? []; }
  /** Näitab planeerimise sammu; null viib lahingu algusesse. */
  showStep(i: number | null) { this.step = i === null || !this.plan.length ? null : Math.max(0, Math.min(this.plan.length - 1, i)); this.stepAcc = 0; this.t = 0; this.emit(); }
  /** Järgmine samm, mida valitud vaataja näha tohib. */
  private nextStep(dir: 1 | -1) {
    let i = this.step! + dir;
    while (i >= 0 && i < this.plan.length && !this.sides.includes(this.plan[i].side)) i += dir;
    if (i >= this.plan.length) this.showStep(null); else if (i >= 0) this.showStep(i);
  }
  seek(sec: number) { this.step = null; this.t = Math.max(0, Math.min(this.end, sec)); this.emit(); }
  /** Eelmine või järgmine pöördepunkt. */
  jumpKey(dir: 1 | -1) {
    if (this.step !== null) return this.nextStep(dir);
    if (dir < 0 && this.t < 1 && this.plan.length) return this.showStep(this.plan.length - 1);
    const ts = keyEvents(this.replay, this.who).map((e) => e.t);
    const to = dir > 0 ? ts.find((x) => x > this.t + 1) ?? this.end : [...ts].reverse().find((x) => x < this.t - 1) ?? 0;
    this.seek(to);
  }
  /** Kerib minuti tagasi või edasi. Planeerimise ajal liigub ühe sammu, algusest tagasi viib planeerimisse. */
  skip(dir: 1 | -1) { if (this.step !== null || (dir < 0 && this.t < 1)) this.jumpKey(dir); else this.seek(this.t + dir * 60); }
  watch(who: Who) { this.who = who; this.side = who === 'r' ? 'r' : 'b'; this.emit(); }

  order() { /* salvestises käske ei anta */ }
  control(c: { paused?: boolean; speed?: number }) {
    if (c.paused !== undefined) { if (!c.paused && this.t >= this.end) this.t = 0; this.paused = c.paused; }
    if (c.speed !== undefined) this.speed = c.speed;
    this.emit();
  }
  close() { clearInterval(this.timer); }

  // --- Kaardi lisakihid ja võrdlus plaaniga ---

  /** Pooled, mille plaani ja teekondi praegune vaade näitab. */
  get sides(): Side[] { return this.who === 'all' ? ['b', 'r'] : [this.who]; }
  /** Viimase minuti käskude sihtkohad: joon üksuse juurest sinna, kuhu ta käsu sai. */
  orderLines(): Pt[][] {
    if (this.step !== null) return [];
    const f = this.replay.frames[this.frame], at = new Map((f?.u ?? []).map((u) => [u[0], [u[1], u[2]] as Pt]));
    return replayOrders(this.replay, this.who).flatMap((x) => (x.t <= f.t && f.t - x.t < 60 && 'to' in x.o && at.has(x.o.unitId) ? [[at.get(x.o.unitId)!, x.o.to]] : []));
  }
  lines(): { side: Side; planned: Pt[][]; actual: Pt[][] }[] {
    if (this.step !== null) {
      const now = new Map(planAt(this.plan, this.step).map((u) => [u[0], u]));
      return this.sides.map((side) => ({ side, actual: [], planned: this.scenario.units.flatMap((u) => { const p = u.side === side ? now.get(u.id) : undefined; return p?.[3].length ? [[[p[1], p[2]] as Pt, ...p[3]]] : []; }) }));
    }
    const all = this.show.trail ? trails(this.replay, this.frame) : new Map<string, Pt[]>();
    const sideOf = new Map(this.replay.frames.flatMap((f) => (f.m ?? []).map((m) => [m.id, m.side] as const)));
    return this.sides.map((side) => ({
      side,
      planned: this.show.plan ? this.scenario.units.filter((u) => u.side === side && u.route.length).map((u) => [[u.x, u.y] as Pt, ...u.route]) : [],
      actual: [...all].filter(([id, l]) => sideOf.get(id) === side && l.length > 1).map(([, l]) => l),
    }));
  }
  outcome(side: Side) { return (this.outcomes[side] ??= { units: planOutcome(this.replay, side), fires: fireOutcome(this.replay, side) }); }
}

/** Laeb salvestise serverist. Server annab selle ainult osalejale või adminile ja alles pärast mängu lõppu. */
export async function loadReplay(code: string): Promise<ReplaySession> {
  const r = await api<any>('/api/aar', { code, role: currentRole() });
  return new ReplaySession({ scenario: parseScenario(r.head.scenario), ai: r.head.ai ?? [], command: r.head.command, frames: r.frames, plan: r.head.plan ?? [], hide: r.head.hide, over: { winner: r.info.winner ?? null, reason: r.info.reason } }, r.name, code);
}

// --- Menüü: vaataja, võrdlus plaaniga ja pöördepunktid ---

const chip = (attr: string, on: boolean, label: string) => `<button ${attr} class="${on ? 'on' : ''}">${esc(label)}</button>`;

export function watchHtml(s: ReplaySession, speed: number): string {
  return `${s.replay.hide?.length ? `<p class="warnp">${esc(t('aarHidden'))}</p>` : ''}<div class="chips" role="group" aria-label="${esc(t('aarWho'))}">${(['all', 'b', 'r'] as Who[]).map((w) => chip(`data-who="${w}"`, s.who === w, t(w === 'all' ? 'aarAll' : w === 'b' ? 'sideB' : 'sideR'))).join('')}</div>
    <p class="small">${esc(t(s.who === 'all' ? 'aarAllHelp' : 'aarSideHelp'))}</p>
    <div class="chips" role="group" aria-label="${esc(t('speed'))}">${AAR_SPEEDS.map((x) => chip(`data-sp="${x}"`, speed === x, `${x}×`)).join('')}</div>
    <label class="chk"><input type="checkbox" data-aar="plan" ${s.show.plan ? 'checked' : ''}> ${esc(t('aarPlanLines'))}</label>
    <label class="chk"><input type="checkbox" data-aar="trail" ${s.show.trail ? 'checked' : ''}> ${esc(t('aarTrails'))}</label>`;
}

/** Vastase kavatsus: valitud tegevusvariant, põhjendus, raskusaste ja kas valis keelemudel või reeglid. */
export function commandHtml(s: ReplaySession): string {
  return Object.entries(s.replay.command ?? {}).map(([side, c]) => `<div class="card"><b class="s-${side}">${esc(t(side === 'b' ? 'sideB' : 'sideR'))}: ${esc(COURSE_TEXT[c.coa]?.name ?? c.coa)}</b>
    <p>${esc(c.why)}</p>
    <p class="small">${esc(t(c.by === 'ollama' ? 'cmdByModel' : c.by === 'learned' ? 'cmdByLearned' : 'cmdByRules'))}${c.model ? ` (${esc(c.model)})` : ''}. ${esc(t('aiLevel'))}: ${esc(t(`ai_${c.level}` as Key).toLowerCase())}.</p></div>`).join('');
}

/** Iga üksuse kohta: kas jõudis plaanitud kohta, kui kaugele marsruudist kaldus ja mitu meest alles jäi. */
export function compareHtml(s: ReplaySession, clock: (sec: number) => string): string {
  const fill = (k: Key, v: Record<string, string | number>) => t(k).replace(/\{(\w+)\}/g, (_m, x) => String(v[x] ?? ''));
  const at = (sec: number) => `<button class="lnk" data-at="${sec}">${clock(sec)}</button>`;
  return s.sides.map((side) => {
    const o = s.outcome(side), seen = s.seen[side];
    return `<h4 class="s-${side}">${esc(t(side === 'b' ? 'sideB' : 'sideR'))}</h4>
      <p class="small">${seen === null ? esc(t('aarNeverSaw')) : `${esc(t('aarFirstSaw'))} ${at(seen)}`}</p>
      ${o.units.map((u) => `<div class="card"><b>${esc(u.name)}</b> <span class="small">${esc(fill('aarMen', { a: u.men, b: u.of }))}</span>
        <p>${!u.planned ? esc(t('aarNoRoute')) : u.arrived !== null ? `${esc(t('aarArrived'))} ${at(u.arrived)}` : esc(fill('aarNotArrived', { m: u.closest }))}</p>
        ${u.planned && u.off >= 50 ? `<p>${esc(fill('aarOff', { m: u.off }))} ${at(u.offAt)}</p>` : ''}
        ${u.lostAt !== null ? `<p class="s-r">${esc(t('aarLost'))} ${at(u.lostAt)}</p>` : ''}</div>`).join('')}
      ${o.fires.map((f) => `<div class="card"><b>${esc(f.name)}</b> <span class="small">${esc(t('tlFire'))}</span>
        <p>${f.plannedAt !== null ? `${esc(t('aarFirePlan'))} ${clock(f.plannedAt)}. ` : ''}${f.firedAt === null ? esc(t('aarNotFired')) : `${esc(t(f.ok ? 'aarFired' : 'aarFireFail'))} ${at(f.firedAt)}`}</p></div>`).join('')}`;
  }).join('');
}

/** Kahjude loend: kokkuvõte põhjuste kaupa ja iga tabamus koos ajaga, mis kerib lahingu sinna. */
export function damageListHtml(s: ReplaySession, clock: (sec: number) => string): string {
  const fill = (k: Key, v: Record<string, string | number>) => t(k).replace(/\{(\w+)\}/g, (_m, x) => String(v[x] ?? ''));
  const all = damageOf(s.replay, s.sides), names = new Map(s.replay.frames.flatMap((f) => (f.m ?? []).map((m) => [m.id, m.name] as const)));
  const side = (x: Side) => t(x === 'b' ? 'sideB' : 'sideR'), cause = (c: string) => t(`cause_${c}` as Key);
  if (!all.length) return `<p class="small">${esc(t('dmgNo'))}</p>`;
  const sum = (x: Side) => {
    const by = new Map<string, { hits: number; lost: number }>();
    for (const d of all) if (d.side === x) { const c = by.get(d.cause) ?? { hits: 0, lost: 0 }; c.hits++; c.lost += d.lost; by.set(d.cause, c); }
    return by.size ? `<h4 class="s-${x}">${esc(side(x))}</h4><table class="sum"><tr><td>${esc(t('dmgCause'))}</td><td>${esc(t('dmgHits'))}</td><td>${esc(t('dmgLost'))}</td></tr>${[...by].map(([c, n]) =>
      `<tr><th>${esc(cause(c))}</th><td>${n.hits}</td><td>${n.lost}</td></tr>`).join('')}</table>` : '';
  };
  return `${sum('b')}${sum('r')}${all.map((d) => `<div class="card"><button class="lnk" data-at="${Math.round(d.t)}">${clock(d.t)}</button> <b class="s-${d.side}">${esc(d.name)}</b>
    <p>${esc(cause(d.cause))}${d.src ? ` (${esc(names.get(d.src) ?? '')})` : ''}. ${esc(fill('aarDmg', { n: d.lost, hp: Math.round(d.hp) }))}</p>
    <p class="small">${esc(t('dugLevel'))}: ${esc(t(d.dug >= 1 ? `dig_${Math.floor(d.dug)}` as Key : 'dug_0').toLowerCase())}</p></div>`).join('')}`;
}

// --- Mängija enda tegevus: planeerimise sammud ja lahingus antud käsud ---

const fillText = (k: Key, v: object) => t(k).replace(/\{(\w+)\}/g, (_m, x) => String((v as Record<string, unknown>)[x] ?? ''));
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const actText = (a: PlanAct) => (a.k === 'text' ? `${t(`bt_${a.f}` as Key)}: ${a.text}` : fillText(`pa_${a.k}` as Key, a));
export function planStepsHtml(s: ReplaySession): string {
  return `${s.step !== null ? `<button data-step="end">${esc(t('aarToBattle'))}</button>` : ''}${s.plan.map((p, i) => (s.sides.includes(p.side) ? `<div class="card"><button class="lnk" data-step="${i}" ${s.step === i ? 'aria-current="step"' : ''}>${mmss(p.t)}</button>
    <b class="s-${p.side}">${esc(p.by || t(p.side === 'b' ? 'sideB' : 'sideR'))}</b> <span class="small">${esc(t(`tom_${p.phase}` as Key))}</span>${p.acts.map((a) => `<p>${esc(actText(a)).replace(/\n/g, '<br>')}</p>`).join('')}</div>` : '')).join('')}`;
}

/** Käsk sõnadega. `f` on üksuse kaader käsu andmise hetkel: sellest tuleb kaugus. */
export function orderText(x: OrderEntry, sc: Scenario, f?: Replay['frames'][number]['u'][number]): string {
  const o = x.o;
  const far = 'to' in o && f ? `, ${Math.round(Math.hypot(o.to[0] - f[1], o.to[1] - f[2]))} m` : '';
  switch (o.kind) {
    case 'move': return t(o.drop ? 'dropoff' : o.append ? 'waypoint' : 'move') + far;
    case 'mission': return `${t('mission')}: ${t(`ms_${o.mission}`).toLowerCase()}${far}`;
    case 'roe': return t(`roe_${o.roe}`);
    case 'pace': return `${t('og_pace')}: ${t(`pace_${o.pace}`).toLowerCase()}`;
    case 'mode': return `${t('og_mode')}: ${t(`mode_${o.mode}`).toLowerCase()}`;
    case 'dig': return `${t('og_dig')}: ${t(`dig_${o.level}`).toLowerCase()}`;
    case 'fire': return `${t('oFire')} (${t(SHELL_NAME[o.shell]).toLowerCase()})${far}`;
    case 'fireTask': return `${t('oFireTask')}: ${(['ab', 'ar', 'b', 'r'] as const).flatMap((k) => sc.briefs?.[k]?.fires ?? []).find((z) => z.id === o.task)?.name ?? ''}`;
    case 'fpv': return t('droneFpv') + far;
    case 'isr': return t('droneIsr') + far;
    default: return t(({ drop: 'droneDrop', mount: 'mount', dismount: 'dismount', stop: 'stop', smoke: 'smoke', post: 'oPost', look: 'lookDir', split: 'oSplit', merge: 'oMerge' } as const)[o.kind]);
  }
}
export function ordersLogHtml(s: ReplaySession, clock: (sec: number) => string): string {
  const list = replayOrders(s.replay, s.who);
  return list.length ? list.map((x) => `<div class="card"><button class="lnk" data-at="${x.t}">${clock(x.t)}</button> <b class="s-${x.side}">${esc(x.name)}</b> <span class="small">${esc(x.by)}</span><p>${esc(orderText(x, s.scenario, s.replay.frames[frameAt(s.replay, x.t)]?.u.find((u) => u[0] === x.o.unitId)))}</p></div>`).join('') : `<p class="small">${esc(t('aarOrdersNone'))}</p>`;
}

/** Riba kaardi all: esita, eelmine ja järgmine pöördepunkt, kerimine. */
export function scrubHtml(s: ReplaySession, paused: boolean, clock: (sec: number) => string): string {
  const pct = (x: number) => `${((x / Math.max(1, s.end)) * 100).toFixed(2)}%`;
  return `<button id="aarPlay" class="on">${esc(t(paused ? 'aarPlay' : 'pause'))}</button><button id="aarPrev" title="${esc(t('aarPrev'))}" aria-label="${esc(t('aarPrev'))}">|◂</button><button id="aarNext" title="${esc(t('aarNext'))}" aria-label="${esc(t('aarNext'))}">▸|</button>
    <div class="track"><div class="marks">${keyEvents(s.replay, s.who).map((e) => `<i class="${e.code === 'lost' ? 'bad' : e.code === 'captured' && s.who !== 'all' ? reportLevel(e, s.who) : ''}" style="left:${pct(e.t)}"></i>`).join('')}</div>
    <input type="range" id="aarSeek" min="0" max="${s.end}" step="1" value="${Math.round(s.t)}" aria-label="${esc(t('aarSeek'))}"></div><b>${s.step !== null ? `${esc(t('aarPlanNow'))} ${mmss(s.plan[s.step].t)}` : clock(s.t)}</b>`;
}

import {
  COURSE_TEXT, damageOf, firstSeen, fireOutcome, frameAt, keyEvents, parseScenario, planOutcome, replayView, trails,
  type FireOutcome, type Pt, type Replay, type Role, type Scenario, type Side, type UnitOutcome,
} from '@tkm/engine';
import { api } from './account';
import { t, type Key } from './i18n';
import { esc } from './orderbook';
import type { Session } from './session';

/**
 * Järelarutelu: lõppenud mäng ajajoonel. Salvestis näeb äpi jaoks välja nagu mäng (sama Session liides),
 * nii et kaart, udu ja märgid joonistatakse sama koodiga. Vahetada saab vaatajat: mõlemad pooled, sinine või punane.
 */
export type Who = Side | 'all';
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
  private paused = true;
  private speed = 30;
  private timer: number;
  private last = performance.now();
  private frame = -1;
  private outcomes: Partial<Record<Side, { units: UnitOutcome[]; fires: FireOutcome[] }>> = {};
  readonly seen: ReturnType<typeof firstSeen>;

  constructor(readonly replay: Replay, readonly name: string) {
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
    this.t = Math.min(this.end, this.t + dt * this.speed);
    if (this.t >= this.end) { this.paused = true; this.emit(); } else if (frameAt(this.replay, this.t) !== this.frame) this.emit();
  }
  emit() {
    this.frame = frameAt(this.replay, this.t);
    this.onState({ view: replayView(this.replay, this.frame, this.who), paused: this.paused, speed: this.speed });
  }
  seek(sec: number) { this.t = Math.max(0, Math.min(this.end, sec)); this.emit(); }
  /** Eelmine või järgmine pöördepunkt. */
  jumpKey(dir: 1 | -1) {
    const ts = keyEvents(this.replay, this.who).map((e) => e.t);
    const to = dir > 0 ? ts.find((x) => x > this.t + 1) ?? this.end : [...ts].reverse().find((x) => x < this.t - 1) ?? 0;
    this.seek(to);
  }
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
  lines(): { side: Side; planned: Pt[][]; actual: Pt[][] }[] {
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
  const r = await api<any>('/api/aar', { code });
  return new ReplaySession({ scenario: parseScenario(r.head.scenario), ai: r.head.ai ?? [], command: r.head.command, frames: r.frames, over: { winner: r.info.winner ?? null, reason: r.info.reason } }, r.name);
}

// --- Menüü: vaataja, võrdlus plaaniga ja pöördepunktid ---

const chip = (attr: string, on: boolean, label: string) => `<button ${attr} class="${on ? 'on' : ''}">${esc(label)}</button>`;

export function watchHtml(s: ReplaySession, speed: number): string {
  return `<div class="chips" role="group" aria-label="${esc(t('aarWho'))}">${(['all', 'b', 'r'] as Who[]).map((w) => chip(`data-who="${w}"`, s.who === w, t(w === 'all' ? 'aarAll' : w === 'b' ? 'sideB' : 'sideR'))).join('')}</div>
    <p class="small">${esc(t(s.who === 'all' ? 'aarAllHelp' : 'aarSideHelp'))}</p>
    <div class="chips" role="group" aria-label="${esc(t('speed'))}">${AAR_SPEEDS.map((x) => chip(`data-sp="${x}"`, speed === x, `${x}×`)).join('')}</div>
    <label class="chk"><input type="checkbox" data-aar="plan" ${s.show.plan ? 'checked' : ''}> ${esc(t('aarPlanLines'))}</label>
    <label class="chk"><input type="checkbox" data-aar="trail" ${s.show.trail ? 'checked' : ''}> ${esc(t('aarTrails'))}</label>`;
}

/** Vastase kavatsus: valitud tegevusvariant, põhjendus, raskusaste ja kas valis keelemudel või reeglid. */
export function commandHtml(s: ReplaySession): string {
  return Object.entries(s.replay.command ?? {}).map(([side, c]) => `<div class="card"><b class="s-${side}">${esc(t(side === 'b' ? 'sideB' : 'sideR'))}: ${esc(COURSE_TEXT[c.coa]?.name ?? c.coa)}</b>
    <p>${esc(c.why)}</p>
    <p class="small">${esc(t(c.by === 'ollama' ? 'cmdByModel' : 'cmdByRules'))}${c.model ? ` (${esc(c.model)})` : ''}. ${esc(t('aiLevel'))}: ${esc(t(`ai_${c.level}` as Key).toLowerCase())}.</p></div>`).join('');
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

/** Riba kaardi all: esita, eelmine ja järgmine pöördepunkt, kerimine. */
export function scrubHtml(s: ReplaySession, paused: boolean, clock: (sec: number) => string): string {
  const pct = (x: number) => `${((x / Math.max(1, s.end)) * 100).toFixed(2)}%`;
  return `<button id="aarPlay" class="on">${esc(t(paused ? 'aarPlay' : 'pause'))}</button><button id="aarPrev" title="${esc(t('aarPrev'))}" aria-label="${esc(t('aarPrev'))}">|◂</button><button id="aarNext" title="${esc(t('aarNext'))}" aria-label="${esc(t('aarNext'))}">▸|</button>
    <div class="track"><div class="marks">${keyEvents(s.replay, s.who).map((e) => `<i class="${e.code === 'lost' ? 'bad' : e.code === 'captured' ? 'good' : ''}" style="left:${pct(e.t)}"></i>`).join('')}</div>
    <input type="range" id="aarSeek" min="0" max="${s.end}" step="1" value="${Math.round(s.t)}" aria-label="${esc(t('aarSeek'))}"></div><b>${clock(s.t)}</b>`;
}

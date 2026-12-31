import { api } from './account';
import { validatePlan, type Plan } from './plan';
import { signature, type Bases } from './saved';

/**
 * Mustand serveris. Brauser hoiab iga muudatuse kohe enda juures (plan.ts), siin saadetakse see mõne sekundi pärast ka serverisse,
 * et töö oleks teises arvutis sama. Kui server ei vasta, proovitakse hiljem uuesti. Kahes kohas muudetud mustandit üle ei kirjutata:
 * kasutaja valib, kumb jääb, ja teine läheb varasemate seisude hulka.
 */

/** Millega mustand seotud on: avatud oma plaan, selle salvestus ja algseisu jäljed. */
export interface Link { planId: number | null; planRev: number | null; shared: boolean; bases: Bases }
export interface DraftState { id: number; at: number; name: string; count: number }
interface ServerDraft { rev: number; data: unknown; link: Link | null }
/** Kelle mustand selles brauseris on ja mis seisus see viimati serveriga kokku läks. */
interface Tag { user: number; rev: number | null; mark: string }
/** idle = midagi saata ei olnud, ok = serveris, wait = proovitakse uuesti, big = liiga suur, clash = muudetud kahes kohas. */
export type DraftStatus = 'idle' | 'ok' | 'wait' | 'big' | 'clash';

const TAG = 'tkm-draft', stashKey = (user: number) => `tkm-plan-u${user}`;
const DELAY_MS = 3000, MAX_WAIT_MS = 15_000, RETRY_MS = 15_000;

export const markOf = (p: Plan, l: Link) => `${signature(p)}|${p.op ? p.op.id + p.op.as : ''}|${l.planId ?? ''}|${l.planRev ?? ''}|${l.shared ? 1 : 0}${p.prep ? `|${p.prep.stage}${p.prep.run ? 1 : 0}` : ''}`;
export const isEmpty = (p: Plan) => !p.features.length && !Object.keys(p.briefs).length && !p.area && !p.op;

/** Mida teha, kui brauseris ja serveris on mustand: saata, võtta serverist või küsida. */
export function decide(local: { mark: string; empty: boolean }, tag: Pick<Tag, 'rev' | 'mark'> | null, server: { rev: number; mark: string } | null): 'none' | 'push' | 'same' | 'take' | 'ask' {
  if (!server) return local.empty ? 'none' : 'push';
  if (tag?.rev === server.rev) return local.mark === tag.mark ? 'none' : 'push';
  if (local.mark === server.mark) return 'same';
  return local.empty || (tag?.rev != null && local.mark === tag.mark) ? 'take' : 'ask';
}

export interface DraftHost {
  plan(): Plan;
  link(): Link;
  /** Praegu on redaktoris mängutoa plaan, mitte kasutaja oma. */
  busy(): boolean;
  /** Paneb mustandi redaktorisse. */
  take(p: Plan, l: Link | null): void;
  ask(mine: Plan, server: Plan, at: number): Promise<'mine' | 'server' | null>;
  changed(): void;
  /** Server leidis pealkirjast kellegi endise kasutajanime ja salvestas praeguse: redaktoris tuleb sama teha. */
  renamed(): void;
}

export class DraftSync {
  status: DraftStatus = 'idle';
  private tag: Tag | null = null;
  private user = 0;
  private timer = 0;
  private since = 0;
  /** Eelmine seis tuleb kindlasti alles jätta: redaktorisse avati midagi muud. */
  private keep = false;
  /** Redaktorisse avati midagi muud, `state` = varasem seis: käskude arhiiv algab uuesti või tuleb selle seisuga kaasa. */
  private opened: { state?: number } | null = null;
  private area: unknown = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private host: DraftHost) {
    window.addEventListener('online', () => { if (this.status === 'wait') void this.flush(); });
  }

  get at() { return this.status === 'ok' ? this.tag?.rev ?? 0 : 0; }

  // --- Sisselogimine: kelle mustand brauseris on ja kas serveris on uuem ---

  async start(user: number) {
    this.user = user; this.tag = null; this.area = null;
    try { this.tag = JSON.parse(localStorage.getItem(TAG) ?? 'null'); } catch { /* */ }
    if (this.tag && this.tag.user !== user && !this.swap(this.tag, user)) { this.user = 0; return; }
    if (!this.tag) this.setTag(null, '');
    await this.run(() => this.sync());
  }

  /** Samas brauseris oli enne teine kasutaja: tema mustand pannakse kõrvale, et uus seda ei näeks ega enda omaks salvestaks. */
  private swap(old: Tag, user: number): boolean {
    try {
      localStorage.setItem(stashKey(old.user), JSON.stringify({ tag: old, plan: this.host.plan(), link: this.host.link() }));
      const mine = JSON.parse(localStorage.getItem(stashKey(user)) ?? 'null');
      this.tag = mine?.tag ?? null;
      this.host.take(mine ? validatePlan(mine.plan) : validatePlan({ version: 1, name: 'Uus plaan', layers: [], features: [] }), mine?.link ?? null);
      this.keep = false;
      if (!this.tag) this.setTag(null, '');
      localStorage.removeItem(stashKey(user));
      return true;
    } catch { return false; }
  }

  private setTag(rev: number | null, mark: string) {
    this.tag = { user: this.user, rev, mark };
    try { localStorage.setItem(TAG, JSON.stringify(this.tag)); } catch { /* */ }
  }
  private set(s: DraftStatus) { this.status = s; this.host.changed(); }
  private mine() { return markOf(this.host.plan(), this.host.link()); }

  // --- Saatmine ---

  /** Plaan muutus. `replaced` = redaktorisse avati midagi muud. */
  touch(replaced = false) {
    if (!this.user || this.host.busy()) return;
    if (replaced) { this.keep = true; this.opened = {}; }
    const now = Date.now();
    this.since ||= now;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), Math.max(0, Math.min(DELAY_MS, this.since + MAX_WAIT_MS - now)));
  }

  /** Saadab kohe. Tagastab, kas praegune seis on serveris. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer); this.since = 0;
    return this.run(() => this.push());
  }
  /** Üks päring korraga, muidu läheks oma eelmine salvestus vastuollu järgmisega. */
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => { /* */ });
    return next;
  }

  private async push(): Promise<boolean> {
    if (!this.user || this.host.busy() || this.status === 'clash') return false;
    const p = structuredClone(this.host.plan()), link = structuredClone(this.host.link()), mark = markOf(p, link), rev = this.tag?.rev ?? null;
    if (rev !== null && mark === this.tag!.mark) { this.set('ok'); return true; }
    if (rev === null && isEmpty(p)) return true;
    const keep = this.keep, opened = this.opened;
    this.keep = false; this.opened = null;
    // maastik on plaani suurim osa ja muutub harva: sama maastikku uuesti ei saadeta
    const area = p.area ? JSON.stringify(p.area) : null, same = !!area && area === this.area && rev !== null;
    try {
      const r = await api<{ rev: number; fixed?: boolean }>('/api/draft/save', { rev, link, keep, ...(opened ? { opened: true, ...opened } : {}), sameArea: same, data: same ? { ...p, area: null } : p });
      this.area = area;
      this.setTag(r.rev, mark);
      this.set('ok');
      if (r.fixed) this.host.renamed();
      return true;
    } catch (e) {
      this.keep ||= keep; this.opened ??= opened;
      const code = (e as Error).message;
      if (code === 'draftChanged') return this.sync();
      this.set(code === 'tooBig' ? 'big' : 'wait');
      if (code !== 'tooBig') { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.flush(), RETRY_MS); }
      return false;
    }
  }

  // --- Võrdlus serveriga ---

  private async sync(): Promise<boolean> {
    let d: ServerDraft | null, server: Plan | null;
    try { ({ draft: d } = await api<{ draft: ServerDraft | null }>('/api/draft')); server = d && validatePlan(d.data); } catch {
      this.set('wait');
      clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.run(() => this.sync()), RETRY_MS);
      return false;
    }
    if (!this.user || this.host.busy()) return false;
    const mark = d ? markOf(server!, d.link ?? { planId: null, planRev: null, shared: false, bases: {} }) : '';
    if (!d) this.setTag(null, '');
    const act = decide({ mark: this.mine(), empty: isEmpty(this.host.plan()) }, this.tag, d && { rev: d.rev, mark });
    if (act === 'none') { this.set(d ? 'ok' : 'idle'); return true; }
    if (act === 'same') { this.setTag(d!.rev, mark); this.set('ok'); return true; }
    if (act === 'take') { this.take(server!, d!, mark); return true; }
    if (act === 'ask') {
      this.set('clash');
      const a = await this.host.ask(this.host.plan(), server!, d!.rev);
      if (!a) return false;
      if (a === 'server') {
        // oma seis läheb enne varasemate seisude hulka; kui see ei õnnestu, jääb kõik nii nagu oli
        try { await api('/api/draft/keep', { data: this.host.plan(), link: this.host.link() }); } catch { return false; }
        this.take(server!, d!, mark);
        return true;
      }
      this.keep = true;
      this.setTag(d!.rev, '');
    }
    this.set('wait');
    return this.push();
  }
  private take(p: Plan, d: ServerDraft, mark: string) {
    this.host.take(p, d.link);
    this.keep = false; this.opened = null; this.area = null; this.since = 0;
    clearTimeout(this.timer);
    this.setTag(d.rev, mark);
    this.set('ok');
  }
  /** Kasutaja tahab kahes kohas muudetud mustandi vahel valida. */
  resolve() { return this.run(() => this.sync()); }

  // --- Varasemad seisud ---

  states() { return api<{ states: DraftState[] }>('/api/draft/states').then((r) => r.states); }
  /** Avab varasema seisu. Praegune töö peab enne serveris olema: siis jääb see ise varasemate seisude hulka. */
  async restore(id: number): Promise<boolean> {
    if (!(await this.flush())) return false;
    const { state } = await api<{ state: { data: unknown; link: Link | null } }>('/api/draft/state', { id });
    this.host.take(validatePlan(state.data), state.link);
    this.keep = true; this.opened = { state: id };
    return this.flush();
  }
}

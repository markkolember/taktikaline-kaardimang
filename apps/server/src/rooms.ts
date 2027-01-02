import { WebSocket } from 'ws';
import { randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import {
  mergeSide, openOrders, plannedStarts, presentStarts, parseShell, gameAt, AI_LEVELS, AI_MODES, sheetCommand, withAiMode, parseOdds, ruleCommand, JUMP_MINUTES, MODES, attachUnit, commandNode, foreignMark, squadOf, SPEEDS, TICK, advise, allUnits, applyOrder, commandSets, createGame, drawConditions, endGame, fixUnit, jump, newRecorder, noteOrder, notePlan, planActs, parseGame, parseRole, parseScenario, parseSidePart, record, resolvePart, parseMission, scenarioForSide, serializeGame, serializeScenario, VISIONS, step, tomPlanning, viewAll, viewFor,
  BRIEF_TIERS, tiersOf, type BriefTier, type AiLevel, type Replay, type Command, type Scenario, type Attach, type Eye, type Fix, type GameState, type Order, type OrgNode, type Recorder, type Role, type Side,
} from '@tkm/engine';
import type { AiSide, ClientMsg, NewGame, Peers, ServerMsg } from './protocol.js';
import { Limiter } from './auth.js';
import { gameName } from './names.js';
import type { OpGame } from './ops.js';
import { tierParts, type OrderVersion, type Parts } from './orderlog.js';
import { renameIn, renameTitle } from './rename.js';
import { nextPhase, newTom, openScenario, parseTomState, planFor, saveDraft, saveOrder, writesOrder, lockPlan, tomStatus, writerOf, type Tom } from './tom.js';

/** Sisseloginud mängija, kelle server WebSocketi ühendusel tuvastas. */
export interface Account { id: number; username: string; admin: boolean; /** Koodiga liitunud külaline: tema ainus mäng. */ guest?: string }

interface Player {
  ws: WebSocket;
  account: Account;
  role: Role;
  /** Mängu juht: näeb ja parandab mõlemat poolt. Poole valinud admin on ainult see pool; erand on TOM arvuti vastu, kus juht kirjutab ise ühe poole plaani. */
  lead: boolean;
  /** Üksused, mida see mängija võib käsutada. */
  cmd: Set<string>;
  /** Vaatleja: on ruumi hulgas `watchers`, mitte `players`. Roll on tal admini oma ainult selleks, et näha mõlemat poolt. */
  watch?: boolean;
  /** Viimase saadetud ettekande number ja viimati saadetud seis (sama seisu uuesti ei saadeta). */
  seen: number;
  last: string;
  /** Viimati saadetud TOM-i seis (ilma kellata) ja saatmise aeg. */
  tomLast?: string;
  tomAt?: number;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Vaatleja kood on pikem kui mängu kood (kuni 6 märki): nii on kohe teada, kumb see on, ja need ei lähe kunagi kokku. */
const WATCH_LEN = 8, WATCH_CODE = /^[A-Z0-9]{8}$/, WATCHERS_MAX = 20;

interface Room {
  code: string;
  game: GameState;
  /** Mängu looja konto. Tema ja admin juhivad pausi ja kiirust. */
  host: number | null;
  players: Set<Player>;
  /** Vaatlejad näevad kõike, aga mängu käiku, käsuõigusi ega mängijate arvu nad ei mõjuta. */
  watchers: Set<Player>;
  /** Vaatleja kood, kui admin on selle teinud. Mängu koodist seda tuletada ei saa. */
  watch?: string;
  /** Kontod, mis on mängu vaatlejana näinud: lahingu ajal nad mängijaks enam ei saa. */
  watched: number[];
  paused: boolean;
  speed: number;
  acc: number;
  emptySince: number | null;
  /** Kas seis on pärast viimast salvestust muutunud. */
  dirty: boolean;
  /** Millal arvutada ümber, milliseid üksusi juhib arvuti (mängija lahkumise järel väikese viitega). */
  autoAt: number | null;
  /** Ajahüppe siht mänguajas, kui hüpe on pooleli. */
  jumpTo: number | null;
  /** Kas ajahüpe peatub olulise sündmuse peale (vaikimisi jah). */
  jumpStop: boolean;
  /** Kas lõppenud mängu tulemus on juba andmebaasis. */
  recorded: boolean;
  /** Mäng on kustutatud, aga keegi vaatab seda veel. */
  gone?: boolean;
  /** Aegumistähtaeg, mille mängu looja määras: siis mäng suletakse. Kustutamise otsustab hiljem admin. */
  expires: number;
  /** Taktikalise otsustusmängu etapid (vt tom.ts). Tavalisel mängul puudub. */
  tom: Tom | null;
  /** Järelarutelu salvestaja. Puudub, kui mäng on läbi või algas enne salvestamise lisamist. */
  rec: Recorder | null;
  /** Arvuti juhitava poole tegevusvariant; TOM-is kantakse see lahingu algul mängu üle. */
  command: Partial<Record<Side, Command>> | null;
  /** Kõik kontod, kes on mängus osalenud: nemad tohivad järelarutelu avada. */
  who: number[];
  /** Osalejate kasutajanimed ja lahingu algus: nendest tuleb mängu salvestuse nimi. */
  names: string[];
  started?: number;
  /** Kumma poole eest konto selles mängus on. Lahingu ajal teist poolt võtta ei saa. */
  sides: Record<number, Side>;
  /** Pooled, millel on teise inimese salvestatud plaan, aga mida ükski inimene selles mängus ei mängi: mängija seda plaani ka pärast lõppu ei näe. */
  hide: Side[];
  /** Admin-kontode enda valitud vaade (konto järgi, et see jääks ühenduse katkemisel alles). */
  eyes: Map<number, Eye>;
  /** Avalik mäng on kõigi liitumise loendis, privaatsega liitutakse koodiga. Puudub, kui looja ei ole valinud (vanemad mängud). */
  pub?: boolean;
  /** Valmis mäng, millest see tuba tehti: selle järgi leiavad pooled üksteist ilma koodita. */
  op?: number;
  /** Kood tehti valmis mängule ette: tuba ootab kuni tähtajani ja võtab mängu viimase seisu, kui esimene mängija liitub. */
  prep?: boolean;
}
/** Kõik, kellele mängu seis saadetakse: mängijad ja vaatlejad. */
const seats = (room: Room): Player[] => [...room.players, ...room.watchers];
/** Enne kahe arvuti mängu oli salvestatud mängus üks ülema otsus ilma pooleta: see kuulub poolele, mida juhib arvuti. */
function oldCommand(c: any, ai?: Side[]): Room['command'] {
  if (!c || typeof c !== 'object') return null;
  return typeof c.coa === 'string' ? { [ai?.[0] ?? 'r']: c } : c;
}
/** Salvestatud mängijate pooled. Vanemas salvestuses neid ei ole: siis lukustub pool järgmisel liitumisel. */
function parseSides(x: any): Room['sides'] {
  return Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, s]) => Number.isInteger(+k) && (s === 'b' || s === 'r'))) as Room['sides'];
}
/** Pooled, mida juhib arvuti. Mängija enda pool see olla ei saa, mõlemat poolt korraga saab arvutile anda ainult admini rollis. */
function aiSides(ai: AiSide | undefined, role: Role): Side[] {
  const sides: Side[] = ai === undefined ? [] : ai === 'both' ? ['b', 'r'] : [ai];
  if (sides.some((s) => s !== 'b' && s !== 'r') || (role.kind === 'side' && sides.includes(role.side))) throw new Error('badMessage');
  return sides;
}
/** Kiirus, millega algab arvuti mäng arvuti vastu. */
const WATCH_SPEED = 5;
/** Käimasolev mäng valmis mängust, mille saab loendist valida. */
/** Mäng, millega külaline koodi järgi liitub. */
export interface GuestGame { code: string; name: string; until: number; ai?: AiSide; /** Kood on vaatleja oma: poolt ja üksust ei valita. */ watch?: boolean }
/** Kõige rohkem osalejaid ühes mängus (külaliste piir). */
const PLAYERS_MAX = 60;
/** Mäng liitumise loendis. `host` on looja konto, `mine` = kasutaja on selles mängus juba osalenud. */
export interface JoinGame { code: string; name: string; host: number | null; b: number; r: number; a: number; ai?: AiSide; started: boolean; expires: number; pub: boolean; mine: boolean }
export interface OpenGame { op: number; code: string; b: number; r: number; a: number; ai?: AiSide; started: boolean; expires: number; /** Vaatleja kood, ainult adminile. */ watch?: string; /** Liituda saab ainult koodiga. Nii näevad mängu loendis ainult selle looja ja admin. */ closed: boolean }

/** Nii mitu kaadrit kogutakse, enne kui need andmebaasi kirjutatakse (vähem kirjutamist kettale). */
const REPLAY_CHUNK = 24;
/** TOM-i kell salvestatakse vähemalt nii tihti, et taaskäivitus ei muudaks järelejäänud aega palju. */
const TOM_SAVE_MS = 60_000;

/** Nii kaua ootab arvuti katkenud ühendusega mängijat, enne kui tema üksused üle võtab. */
const TAKEOVER_MS = 60_000;
/** Mängu säilitamise aeg tundides: vaikimisi ööpäev, kõige rohkem 90 päeva. */
const DEFAULT_KEEP_H = 24, MAX_KEEP_H = 90 * 24;
/** Ette tehtud kood kehtib nädala. */
const PREP_KEEP_H = 7 * 24;

/** Mängud, mida parajasti ei mängita: need ei ole mälus ega korduvalt kirjutatavas failis. */
export interface GameStore {
  put(code: string, name: string, expires: number, data: string): void;
  /** Mäng koodi järgi. `take` eemaldab selle hoidlast (mäng läheb tagasi mällu). */
  get(code: string): { expires: number; data: string } | null;
  take(code: string): void;
  /** Mängu kood vaatleja koodi järgi. */
  watched?(watch: string): string | null;
}

/** Nimega salvestatud olukorrad: mängu seis ühel hetkel, millest saab igal ajal uue mängu alustada. */
export interface SnapStore {
  put(owner: number, name: string, minutes: number, data: string): void;
  get(id: number, owner: number, admin: boolean): string | null;
}

export interface RoomsOptions {
  tickMs?: number;
  sendEvery?: number;
  /** Kaust, kuhu mängude seis salvestatakse. Ilma selleta on mängud ainult mälus. */
  dataDir?: string;
  /** Salvestamise samm millisekundites. */
  saveMs?: number;
  /** Valikuline vastase ülem (kohalik keelemudel). Null = reeglite valik jääb kehtima. */
  redCommander?: (scenario: Scenario, side: Side) => Promise<Pick<Command, 'coa' | 'why' | 'model'> | null>;
  /** Struktuuripuu (käsuõiguste arvutamiseks). */
  org?: () => OrgNode[];
  /** Operatsiooni stsenaarium andmebaasist. */
  loadOp?: (id: number, admin: boolean) => OpGame;
  /** Valmis mängu poole lukustus (ops.ts): viga, kui mängija on selles mängus juba teisel poolel. */
  claimSide?: (op: number, account: Account, side: Side, keep: boolean) => void;
  /** Valmis mängust tehtud mäng sai läbi: mängijad võivad järgmisel korral poolt vahetada. */
  releaseSides?: (op: number, sides: Record<number, Side>) => void;
  /** Mängu ainus kirje andmebaasis: tekib lahingu alguses (`running`), seda uuendatakse mängu ajal ja lõpus. */
  onResult?: (name: string, data: object, code: string) => void;
  /** Lahing sai läbi või mäng aegus: tulemus ja salvestis on andmebaasis, sealt saab õppida (lessons.ts). */
  onEnd?: (code: string) => void;
  /** Varasematest mängudest õpitu võib reeglite valikut muuta. */
  learned?: (scenario: Scenario, side: Side, rule: Command) => Command;
  /** Kas selle koodiga mäng on juba salvestatud: uus mäng ei tohi vana salvestust üle kirjutada. */
  usedCode?: (code: string) => boolean;
  /** Asendab brauserist tulnud pealkirjades endised kasutajanimed (db.freshNames). */
  freshNames?: (x: unknown) => void;
  /** Seisvate ja aegunud mängude hoidla andmebaasis. */
  store?: GameStore;
  /** Käskude arhiiv: kaasa plaanist või valmis mängust, TOM-i mustandi muudatused ja lugemine. */
  orders?: {
    fromPlan(owner: number, code: string, briefs: unknown): void;
    fromOp(op: number, code: string, tom: boolean): void;
    record(code: string, parts: Parts, by: string): void;
    answer(code: string, tiers: BriefTier[], id: unknown): { list: OrderVersion[] } | { data: string | null };
  };
  snaps?: SnapStore;
  /** Lõppenud mängu salvestis, kui konto tohib seda avada. */
  loadReplay?: (account: Account, code: string) => Replay | null;
  /** Järelarutelu salvestise jupid andmebaasi (jupp 0 on stsenaarium). */
  replay?: { put(game: string, n: number, data: Uint8Array): void; trim(game: string, last: number): void };
}

/**
 * Mängutoad. Server on ainus, kes mängu arvutab: mängijad saadavad käske ja saavad tagasi
 * ainult oma poole vaate (viewFor), nii et vastase peidetud üksusi ei saa näha.
 */
export class Rooms {
  private rooms = new Map<string, Room>();
  private where = new WeakMap<WebSocket, { room: Room; player: Player }>();
  private org: () => OrgNode[];
  private timer: NodeJS.Timeout;
  private saveTimer: NodeJS.Timeout | null = null;
  private sendTick = 0;
  private lastTick = Date.now();
  private tickMs: number;
  private sendEvery: number;
  private file: string | null;
  /** Kas mõni tuba kustutati pärast viimast salvestust. */
  private removed = false;

  /** Valed koodid konto kaupa. */
  private wrong = new Limiter(20, 15 * 60_000);

  constructor(private opts: RoomsOptions = {}) {
    this.tickMs = opts.tickMs ?? 100;
    this.sendEvery = opts.sendEvery ?? 3;
    this.org = opts.org ?? (() => []);
    this.file = opts.dataDir ? join(opts.dataDir, 'rooms.json') : null;
    if (opts.dataDir) {
      mkdirSync(opts.dataDir, { recursive: true });
      this.load();
      this.saveTimer = setInterval(() => this.save(), opts.saveMs ?? 10_000);
    }
    this.timer = setInterval(() => this.tick(), this.tickMs);
  }

  /** Pärast sulgemist ühenduste katkemisi enam ei töödelda (andmebaas on siis juba kinni). */
  private closed = false;
  close() {
    this.closed = true;
    clearInterval(this.timer);
    if (this.saveTimer) clearInterval(this.saveTimer);
  }

  /** Mängija vahetas kasutajanime: pooleli mängude käskude ja plaani sammude juures asendatakse see samuti. */
  rename(old: string, name: string) {
    for (const room of this.rooms.values()) {
      if (renameIn({ log: room.tom?.log, plan: room.tom?.plan, rec: room.rec, names: room.names }, old, name)) room.dirty = true;
      const sc = room.game.scenario, title = renameTitle(sc.name, old, name);
      if (title !== sc.name) { sc.name = title; room.dirty = true; }
      if (room.tom) this.sendTom(room);
    }
    this.save();
  }

  /** Salvestab kohe (näiteks enne teenuse peatamist). */
  saveNow() { this.save(true); }

  /**
   * Kirjutab kõik mängutoad ühte faili: kõigepealt ajutisse faili ja siis ümbernimetamine,
   * et pooleli kirjutamise ajal toimunud restart ei rikuks eelmist salvestust.
   * Kirjutab ainult siis, kui midagi muutus, et kettale kirjutataks võimalikult vähe.
   */
  private save(force = false) {
    this.logOrders();
    if (!this.file) return;
    const rooms = [...this.rooms.values()].filter((r) => !r.gone);
    if (!force && !this.removed && !rooms.some((r) => r.dirty)) return;
    const data = rooms.map((r) => this.dump(r));
    try {
      writeFileSync(this.file + '.tmp', JSON.stringify(data));
      renameSync(this.file + '.tmp', this.file);
      for (const r of rooms) r.dirty = false;
      this.removed = false;
    } catch (e) {
      console.error('Mängude salvestamine ebaõnnestus:', (e as Error).message);
    }
  }

  // --- Käskude arhiiv: TOM-i mustand tuleb iga tähega, arhiivi läheb see salvestamise sammuga ---

  private edited = new Map<string, { room: Room; side: Side; by: string }>();
  private logOrders() {
    for (const { room, side, by } of this.edited.values()) {
      const d = room.tom?.sides[side]?.data;
      try { if (d) this.opts.orders?.record(room.code, tierParts(side, d.brief, d.features), by); } catch (e) { console.error('Käsu arhiivimine ebaõnnestus:', (e as Error).message); }
    }
    this.edited.clear();
  }
  /** Pool näeb ainult oma käskude arhiivi, mängu juht mõlemat. Enne TOM-i kella käivitumist on olukord mängijatele peidus. */
  private orderLog(room: Room, p: Player, id: unknown) {
    this.logOrders();
    const tiers = p.lead || p.watch ? BRIEF_TIERS : p.role.kind === 'side' ? tiersOf(p.role.side) : [];
    if (!tiers.length || !this.opts.orders || (room.tom?.phase === 'wait' && (p.watch || p.role.kind !== 'admin'))) return { list: [] };
    return this.opts.orders.answer(room.code, tiers, id);
  }

  // --- Hoidla: mäng läheb mälust andmebaasi ja tuleb koodi peale tagasi ---

  /** Lõppenud mäng kustutati. Kes seda veel vaatab, saab lõpuni vaadata, aga hoidlasse see enam ei lähe. */
  forget(code: string) {
    const room = this.rooms.get(code);
    if (!room) return;
    room.gone = true;
    if (!room.players.size && !room.watchers.size) { this.rooms.delete(code); this.removed = true; }
  }

  private park(room: Room) {
    // kaadrid, mis on veel mälus, lähevad enne salvestusse: mäng võib jäädagi lõpetamata
    if (room.rec?.chunks && !room.gone) this.flush(room);
    for (const p of seats(room)) { this.send(p.ws, { t: 'error', message: 'gameExpired' }); this.where.delete(p.ws); }
    try {
      if (!room.gone) this.opts.store?.put(room.code, room.game.scenario.name, room.expires, JSON.stringify(this.dump(room)));
    } catch (e) { return console.error('Mängu hoidlasse panek ebaõnnestus:', (e as Error).message); }
    this.rooms.delete(room.code); this.removed = true;
  }

  private find(code: string): Room | undefined {
    const live = this.rooms.get(code);
    if (live) return live;
    const kept = this.opts.store?.get(code);
    if (!kept) return undefined;
    if (kept.expires <= Date.now()) throw new Error('gameExpired');
    const room = this.revive({ ...JSON.parse(kept.data), expires: kept.expires });
    if (!room) return undefined;
    this.opts.store!.take(code);
    this.rooms.set(code, room);
    room.dirty = true;
    return room;
  }

  /** Mäng vaatleja koodi järgi, vajadusel hoidlast. */
  private findWatch(watch: string): Room | undefined {
    for (const r of this.rooms.values()) if (r.watch === watch) return r;
    const code = this.opts.store?.watched?.(watch);
    return code ? this.find(code) : undefined;
  }

  private dump(r: Room) { return { code: r.code, host: r.host, speed: r.speed, recorded: r.recorded, jumpStop: r.jumpStop, expires: r.expires, op: r.op, pub: r.pub, prep: r.prep, watch: r.watch, watched: r.watched, tom: r.tom, rec: r.rec, who: r.who, names: r.names, started: r.started, sides: r.sides, hide: r.hide, command: r.command, game: serializeGame(r.game) }; }

  private load() {
    if (!this.file) return;
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return; }
    if (!Array.isArray(raw)) return;
    for (const r of raw) { const room = this.revive(r); if (room) this.rooms.set(room.code, room); }
    if (this.rooms.size) console.log(`Taastasin ${this.rooms.size} pooleli mängu.`);
  }

  /** Salvestatud mäng tagasi toaks (pausil, ilma mängijateta). */
  private revive(r: any): Room | null {
    try {
      const code = String(r.code).toUpperCase();
      if (!/^[A-Z0-9]{4,6}$/.test(code)) return null;
      return {
        // vanemates salvestustes oli looja pool ('b'/'r'), siis juhib pausi ainult admin
        code, game: parseGame(r.game), host: typeof r.host === 'number' ? r.host : null, players: new Set(), watchers: new Set(),
        paused: true, speed: typeof r.speed === 'number' && SPEEDS.includes(r.speed) ? r.speed : 1,
        acc: 0, emptySince: Date.now(), dirty: false, autoAt: null, jumpTo: null, jumpStop: r.jumpStop !== false, recorded: r.recorded === true, expires: typeof r.expires === 'number' ? r.expires : Date.now() + DEFAULT_KEEP_H * 3600_000,
        eyes: new Map(), ...(WATCH_CODE.test(r.watch) ? { watch: r.watch } : {}), watched: Array.isArray(r.watched) ? r.watched.filter(Number.isInteger) : [], ...(typeof r.op === 'number' ? { op: r.op } : {}), ...(typeof r.pub === 'boolean' ? { pub: r.pub } : {}), ...(r.prep === true ? { prep: true } : {}), tom: parseTomState(r.tom), rec: r.rec && Array.isArray(r.rec.frames) && this.opts.replay ? r.rec : null, who: Array.isArray(r.who) ? r.who : [], names: Array.isArray(r.names) ? r.names.map(String) : [], ...(typeof r.started === 'number' ? { started: r.started } : {}), sides: parseSides(r.sides), hide: Array.isArray(r.hide) ? r.hide.filter((s: unknown) => s === 'b' || s === 'r') : [],
        command: oldCommand(r.command, r.game?.ai),
      };
    } catch (e) {
      console.error('Mängu taastamine ebaõnnestus:', (e as Error).message);
      return null;
    }
  }

  /** Mängud, millega kasutaja saab liituda: avalikud ja need, kus ta juba osaleb. */
  list(user: number): JoinGame[] {
    const now = Date.now();
    return [...this.rooms.values()].filter((r) => !r.game.over && r.expires > now && (r.pub || r.who.includes(user) || (r.prep && r.host === user))).map((r) => ({
      code: r.code, name: r.game.scenario.name, host: r.host, ...this.peers(r), started: r.game.t > 0 || (!!r.tom && r.tom.phase !== 'wait'), expires: r.expires, pub: r.pub === true, mine: r.who.includes(user) || r.host === user }));
  }
  /** Mängud, mis on tehtud valmis mängust: kõigile need, mida parajasti mängitakse ja mis pole privaatsed; loojale ja adminile ka ootavad ja privaatsed koos koodiga. */
  open(user: number, admin: boolean): OpenGame[] {
    const now = Date.now();
    return [...this.rooms.values()].filter((r) => r.op !== undefined && !r.game.over && r.expires > now && (admin || r.host === user || (r.pub !== false && r.players.size))).map((r) => ({ op: r.op!, code: r.code, ...this.peers(r), started: this.began(r), expires: r.expires, closed: r.pub === false, ...(admin && r.watch ? { watch: r.watch } : {}) }));
  }
  private began(r: Room) { return r.game.t > 0 || (!!r.tom && r.tom.phase !== 'wait'); }

  get size() { return this.rooms.size; }

  /** Mäng, kuhu külaline selle koodiga pääseb. Lõppenud mängu uusi külalisi ei võeta, varem osalenu saab tagasi. */
  guestGame(code: string, guest: number | null): GuestGame | null {
    let room: Room | undefined;
    if (WATCH_CODE.test(code)) {
      try { room = this.findWatch(code); } catch { return null; }
      if (!room || room.expires <= Date.now() || ((guest === null || !room.watched.includes(guest)) && !!room.game.over)) return null;
      return { code, name: room.game.scenario.name, until: room.expires, watch: true };
    }
    try { room = this.find(code); } catch { return null; }
    if (!room || room.expires <= Date.now() || (guest === null || !room.who.includes(guest)) && (!!room.game.over || room.who.length >= PLAYERS_MAX)) return null;
    return { code: room.code, name: room.game.scenario.name, until: room.expires, ...(room.game.ai.length ? { ai: room.game.ai.length > 1 ? 'both' : room.game.ai[0] } : {}) };
  }

  handle(ws: WebSocket, raw: string, account: Account) {
    let m: ClientMsg;
    try { m = JSON.parse(raw); } catch { return this.send(ws, { t: 'error', message: 'badMessage' }); }
    try {
      // külaline pääseb ainult sellesse mängu, mille koodi ta sisestas, ja ise mängu luua ei saa
      if (account.guest && (m.t === 'create' || m.t === 'snapshot' || ((m.t === 'join' || m.t === 'watch') && String(m.code || '').toUpperCase() !== account.guest))) throw new Error('guestOnly');
      if (m.t === 'create' || m.t === 'snapshot') this.opts.freshNames?.(m);
      if (m.t === 'create') return this.create(ws, account, m, this.checkRole(m.role, account), 'ai' in m ? m.ai : undefined, m.keepH, 'level' in m ? m.level : undefined, 'help' in m ? m.help === true : undefined, m as NewGame, (m as NewGame).lead === true);
      if (m.t === 'join') return this.join(ws, account, String(m.code || '').toUpperCase(), this.checkRole(m.role, account), m.lead === true);
      if (m.t === 'watch') return this.watch(ws, account, String(m.code || '').toUpperCase());
      const at = this.where.get(ws);
      if (!at) return this.send(ws, { t: 'error', message: 'notInGame' });
      const { room, player } = at;
      // vaatleja ainus luba on küsida: kõik, mis mängu või plaani muudaks, lõpeb siin, ka siis, kui vaatleja on admini konto
      if (player.watch) {
        if (m.t === 'control' && m.eye) return this.setEye(room, player, m.eye);
        if (m.t === 'foeStart') return this.send(ws, { t: 'foeStart', points: room.tom?.phase === 'wait' ? [] : this.foeStart(room, player, m.side) });
        if (m.t === 'orders') return this.send(ws, { t: 'orders', ...this.orderLog(room, player, m.id) });
        throw new Error('watchOnly');
      }
      if (m.t === 'plan' || m.t === 'ready') return this.tomMessage(room, player, m);
      if (m.t === 'order') {
        if (room.tom && tomPlanning(room.tom.phase)) return;
        const raw = sanitizeOrder(m.order);
        if (!player.cmd.has(raw.unitId)) return this.send(ws, { t: 'error', message: 'noCommand' });
        // käsk jao osale (pooljagu, lahingpaar): osa eraldub enne omaette üksuseks ja käsuõigused arvutatakse uuesti
        const holder = room.game.units.find((x) => x.id === raw.unitId), count = room.game.units.length;
        const o = holder && !room.game.over ? resolvePart(room.game, holder.side, raw) : raw;
        if (room.game.units.length !== count) { room.dirty = true; this.updateCommands(room); }
        if (!o) return;
        const u = room.game.units.find((x) => x.id === o.unitId);
        // käsk läheb järelarutelu salvestisse; nimi võetakse enne, sest ühinemisel üksus kaob
        const rec = room.rec, was = rec?.orders?.length ?? 0;
        if (u && rec) noteOrder(rec, room.game, account.username, o);
        if (u && !applyOrder(room.game, u.side, o)) { if (rec?.orders) rec.orders.length = was; } else if (u) {
          room.dirty = true;
          for (const w of room.watchers) this.send(w.ws, { t: 'act', act: { t: Math.round(room.game.t), side: u.side, by: account.username, name: u.name, o } });
          // jagunemisel tekkis või ühinemisel kadus üksus
          if (o.kind === 'split' || o.kind === 'merge') this.updateCommands(room);
        }
        return;
      }
      if (m.t === 'foeStart') return this.send(ws, { t: 'foeStart', points: this.foeStart(room, player, m.side) });
      if (m.t === 'orders') return this.send(ws, { t: 'orders', ...this.orderLog(room, player, m.id) });
      if (m.t === 'snapshot') return this.snapshot(room, player, String(m.name ?? ''));
      if (m.t === 'attach') return this.attach(room, player, m.attach, m.take === true);
      if (m.t === 'fix') return this.fix(room, player, m.fix);
      if (m.t === 'control') {
        if (m.eye && player.lead) this.setEye(room, player, m.eye);
        // aeg üksi etappi ei lõpeta: admin alustab järgmist etappi igal ajal, mängu looja siis, kui aeg on läbi
        if (m.next === true) {
          if (!room.tom || !tomPlanning(room.tom.phase)) return;
          if (!account.admin && !(this.isHost(room, player) && room.tom.phase !== 'wait' && room.tom.left <= 0)) throw new Error('adminOnly');
          room.paused = false; room.dirty = true;
          return this.advance(room);
        }
        // jõudude suhe kehtib kohe ja jääb mängu salvestusse
        if (m.odds && account.admin) { room.game.scenario.odds = parseOdds(m.odds); room.dirty = true; this.broadcast(room); }
        if (VISIONS.includes(m.vision!) && account.admin) { room.game.vision = m.vision; room.dirty = true; this.broadcast(room); }
        if (!this.isHost(room, player)) return;
        // TOM-is on aeg osa ülesandest: seisma saab selle panna ainult admin
        if (room.tom && m.paused === true && !account.admin) return this.send(ws, { t: 'error', message: 'tomPause' });
        if (room.tom && tomPlanning(room.tom.phase)) {
          if (typeof m.paused !== 'boolean') return;
          room.paused = m.paused; room.dirty = true;
          if (!m.paused && room.tom.phase === 'wait') this.advance(room); else this.sendTom(room);
          return;
        }
        // ajapiirangut ei ole, seega lõpetab lahingu selle looja või admin
        if (m.end === true && !room.game.over) {
          endGame(room.game); room.jumpTo = null; room.paused = true; room.dirty = true;
          this.capture(room); this.record(room); this.broadcast(room);
          return;
        }
        if (typeof m.paused === 'boolean') { room.paused = m.paused; room.jumpTo = null; }
        if (typeof m.jumpStop === 'boolean') room.jumpStop = m.jumpStop;
        if (typeof m.speed === 'number' && SPEEDS.includes(m.speed)) room.speed = m.speed;
        if (JUMP_MINUTES.includes(m.jump!) && this.ready(room) && !room.game.over) room.jumpTo = room.game.t + m.jump! * 60;
        room.dirty = true;
        this.broadcast(room);
      }
    } catch (e) {
      this.send(ws, { t: 'error', message: (e as Error).message || 'server' });
    }
  }

  /** Roll peab olema olemas struktuuris; admini rolli saab ainult admin-konto. */
  private checkRole(raw: unknown, account: Account): Role {
    const role = parseRole(raw);
    if (!role) throw new Error('chooseRole');
    if (role.kind === 'admin') { if (!account.admin) throw new Error('adminOnly'); return role; }
    if (!this.org().some((n) => n.id === role.node && n.side === role.side)) throw new Error('chooseRole');
    return role;
  }

  private isHost(room: Room, p: Player) { return p.role.kind === 'admin' || (room.host !== null && room.host === p.account.id); }

  private peers(room: Room): Peers {
    const c: Peers = { b: 0, r: 0, a: 0 };
    for (const p of room.players) c[p.role.kind === 'admin' ? 'a' : p.role.side]++;
    if (room.watchers.size) c.v = room.watchers.size;
    if (room.game.ai.length) c.ai = room.game.ai.length > 1 ? 'both' : room.game.ai[0];
    return c;
  }

  /** Kas mäng saab käia: mõlemal poolel on keegi (mängija või arvuti) või admin jälgib. */
  private ready(room: Room) {
    const c = this.peers(room);
    return c.a > 0 || (['b', 'r'] as Side[]).every((s) => c[s] > 0 || room.game.ai.includes(s)) && c.b + c.r > 0;
  }

  /**
   * Oma poole üksusi, mida ükski ühendatud mängija ei juhi, juhib arvuti (kui see on mängus lubatud).
   * Admini juhtimine ei loe: tema käsk peatab arvuti juhtimise selle üksuse üle ajutiselt.
   */
  private updateAuto(room: Room) {
    room.autoAt = null;
    const g = room.game;
    const led = new Set<string>();
    for (const p of room.players) if (p.role.kind !== 'admin') for (const id of p.cmd) led.add(id);
    // arvuti vastu mängides juhib admin ise seda poolt, millel ühtegi mängijat ei ole
    const list = [...room.players], hand = (s: Side) => g.ai.length > 0 && list.some((p) => p.role.kind === 'admin') && !list.some((p) => p.role.kind === 'side' && p.role.side === s);
    g.auto = g.scenario.friendlyAi ? allUnits(g).filter((u) => !g.ai.includes(u.side) && !led.has(u.id) && !hand(u.side)).map((u) => u.id) : [];
    room.dirty = true;
  }

  /** Arvutab ühe mängu mängijate käsuõigused uuesti ja saadab need laiali. */
  private updateCommands(room: Room) {
    this.assign(room);
    for (const p of room.players) this.send(p.ws, { t: 'cmd', cmd: [...p.cmd] });
  }

  /** Õigused sõltuvad ka teistest mängijatest: jao liige juhib jagu, kuni jaoülem liitub. Tagastab need, kelle õigused muutusid. */
  private assign(room: Room): Player[] {
    const list = [...room.players], sets = commandSets(this.org(), list.map((p) => p.role), allUnits(room.game));
    return list.filter((p, i) => {
      const same = p.cmd.size === sets[i].length && sets[i].every((id) => p.cmd.has(id));
      if (!same) p.cmd = new Set(sets[i]);
      return !same;
    });
  }

  /** Struktuur muutus: arvuta kõigi mängijate käsuõigused ümber. */
  refreshCommands() {
    for (const room of this.rooms.values()) this.updateCommands(room);
    for (const room of this.rooms.values()) if (room.players.size) this.updateAuto(room);
  }

  leave(ws: WebSocket) {
    const at = this.where.get(ws);
    if (!at || this.closed) return;
    const { room, player } = at;
    this.where.delete(ws);
    if (player.watch) {
      room.watchers.delete(player);
      if (room.gone) this.forget(room.code); else this.sendPeers(room);
      return;
    }
    room.players.delete(player);
    for (const p of this.assign(room)) this.send(p.ws, { t: 'cmd', cmd: [...p.cmd] });
    // kui ühel poolel ei ole enam kedagi (ja admin ei jälgi), läheb mäng pausile
    if (room.tom && tomPlanning(room.tom.phase) ? !room.players.size : !this.ready(room)) room.paused = true;
    room.autoAt = Date.now() + TAKEOVER_MS;
    if (!room.players.size) { if (room.gone) return this.forget(room.code); room.emptySince = Date.now(); }
    this.sendPeers(room);
    this.broadcast(room);
  }

  /**
   * Pool jääb mängijale mängu lõpuni, et ta ei saaks teise poole rollis vastase plaani ja üksusi näha.
   * Vabad on admini konto, lõppenud mäng ja TOM enne kella käivitumist (siis pole veel midagi näidatud).
   */
  private lockSide(room: Room, account: Account, role: Role) {
    if (role.kind !== 'side' || account.admin || room.game.over) return;
    // vaatleja on näinud mõlema poole plaani
    if (room.watched.includes(account.id)) throw new Error('watchedGame');
    const open = room.tom?.phase === 'wait', mine = room.sides[account.id];
    if (!open && mine && mine !== role.side) throw new Error('sideLocked');
    if (room.op !== undefined && !account.guest) this.opts.claimSide?.(room.op, account, role.side, !open);
    if (mine !== role.side) { room.sides[account.id] = role.side; room.dirty = true; }
  }

  // --- Vaatleja: eraldi koodiga, mille annab admin; näeb mõlemat poolt, muuta ei saa midagi ---

  /** Admin teeb mängule vaatleja koodi (`on`) või tühistab selle; tühistamisel lähevad vaatlejad mängust välja. Olemasolev kood jääb samaks. */
  watchCode(code: string, on: boolean): string | null {
    const room = this.find(code);
    if (!room) throw new Error('noGame');
    if (on) room.watch ??= this.newCode(WATCH_LEN);
    else {
      delete room.watch;
      for (const w of room.watchers) { this.send(w.ws, { t: 'error', message: 'watchEnded' }); this.where.delete(w.ws); }
      room.watchers.clear();
    }
    room.dirty = true;
    this.save();
    this.sendPeers(room);
    return room.watch ?? null;
  }

  private watch(ws: WebSocket, account: Account, code: string) {
    const key = String(account.id);
    if (this.wrong.blocked(key)) throw new Error('tooMany');
    const room = WATCH_CODE.test(code) ? this.findWatch(code) : undefined;
    if (!room) { this.wrong.hit(key); throw new Error('noGame'); }
    // mängija ei saa pooleli mängus vaatleja koodiga vastase plaani vaatama minna
    if (!account.admin && !room.game.over && room.sides[account.id]) throw new Error('watchPlayer');
    if (room.watchers.size >= WATCHERS_MAX) throw new Error('gameFull');
    this.leave(ws);
    if (room.prep && !room.who.length) this.refresh(room);
    const p: Player = { ws, account, role: { kind: 'admin' }, lead: false, watch: true, cmd: new Set(), seen: 0, last: '' };
    room.watchers.add(p);
    if (!room.watched.includes(account.id)) { room.watched.push(account.id); room.dirty = true; }
    this.where.set(ws, { room, player: p });
    this.sendJoined(room, p);
    this.sendPeers(room);
    this.broadcast(room);
  }

  private addPlayer(ws: WebSocket, account: Account, room: Room, role: Role, lead = false): Player {
    // arvuti juhitavale poolele mängijad ei tule (kontroll enne lukku, et ebaõnnestunud katse poolt ei lukustaks)
    if (role.kind === 'side' && room.game.ai.includes(role.side)) throw new Error('aiSide');
    this.lockSide(room, account, role);
    this.leave(ws);
    const p: Player = { ws, account, role, lead: account.admin && (role.kind === 'admin' || lead), cmd: new Set(), seen: 0, last: '' };
    room.players.add(p);
    // liituja saab oma õigused koos mängu andmetega
    for (const x of this.assign(room)) if (x !== p) this.send(x.ws, { t: 'cmd', cmd: [...x.cmd] });
    // pool, mille salvestatud plaani järgi mängib inimene ise, ei ole enam peidus
    if (role.kind === 'side' && room.hide.includes(role.side)) { room.hide = room.hide.filter((s) => s !== role.side); if (room.rec?.chunks) this.putHead(room); }
    const known = room.who.includes(account.id) && room.names.includes(account.username);
    if (!room.who.includes(account.id)) room.who.push(account.id);
    if (!room.names.includes(account.username)) room.names.push(account.username);
    // käiva mängu salvestus saab uue osaleja nime kohe
    if (!known && room.started && !room.game.over) this.saveResult(room);
    this.updateAuto(room);
    room.emptySince = null;
    this.where.set(ws, { room, player: p });
    return p;
  }

  private create(ws: WebSocket, account: Account, from: { scenario?: unknown; op?: number; snap?: number; replay?: string; at?: number }, role: Role, ai?: AiSide, keepH?: number, level?: AiLevel, help?: boolean, own: NewGame = {}, lead = false) {
    if (from.snap !== undefined) return this.createFromSnap(ws, account, Number(from.snap), role, keepH);
    if (from.replay !== undefined) return this.createFromReplay(ws, account, String(from.replay), Number(from.at), role, ai, keepH, own.name);
    const fromOp = 'op' in from;
    if (fromOp && !this.opts.loadOp) throw new Error('noOp');
    const loaded: OpGame = fromOp ? this.opts.loadOp!(Number(from.op), account.admin) : { scenario: parseScenario(from.scenario) };
    const { tom } = loaded;
    // mängu looja valitud raskusaste kehtib ainult arvuti juhitavale vastasele
    const base = ai && AI_LEVELS.includes(level!) ? { ...loaded.scenario, aiLevel: level } : loaded.scenario;
    // admini valik „arvuti aitab“ kehtib ainult selles mängus, valmis mängu algseisu see ei muuda
    const scenario = fromOp && account.admin && typeof help === 'boolean' ? { ...base, friendlyAi: help } : { ...base };
    // mängul on oma nimi, plaani nimi jääb plaanile
    const name = typeof own.name === 'string' ? own.name.trim().slice(0, 80) : '';
    if (name) scenario.name = name;
    // kogu vastast tohib algusest peale näidata ainult admin
    if (!fromOp && !account.admin && scenario.vision === 'all') scenario.vision = 'memory';
    const sides = aiSides(ai, role);
    if (ai && AI_MODES.includes(own.aiMode!)) scenario.aiMode = own.aiMode;
    const code = this.newCode();
    const room: Room = {
      code, game: createGame(withAiMode(scenario, sides), sides), host: account.id, players: new Set(), watchers: new Set(), watched: [],
      // arvuti mäng arvuti vastu algab kohe ja vaatamiseks paraja kiirusega
      paused: ai !== 'both', speed: ai === 'both' ? WATCH_SPEED : 1, acc: 0, emptySince: null, dirty: true, autoAt: null, jumpTo: null, jumpStop: true, recorded: false,
      expires: expiry(keepH), eyes: new Map(), ...(fromOp ? { op: Number(from.op) } : {}), ...(typeof own.pub === 'boolean' ? { pub: own.pub } : {}),
      // ilma inimmängijata ei ole kellelegi lahtimõtlemise aega vaja
      tom: tom && ai !== 'both' ? newTom(tom.set, tom.plan) : null, rec: this.opts.replay ? newRecorder() : null, who: [], names: [], sides: {}, hide: [...(loaded.planned ?? [])], command: null,
    };
    const p = this.addPlayer(ws, account, room, role, lead);
    this.rooms.set(code, room);
    if (fromOp) this.opts.orders?.fromOp(Number(from.op), code, !!room.tom); else if (own.archive === true) this.opts.orders?.fromPlan(account.id, code, (from.scenario as any)?.briefs);
    for (const s of sides) this.planEnemy(room, s);
    // operatsiooni puhul ei tohi looja vastase plaani näha, seega saab ta ainult oma poole osa
    if (fromOp) this.sendJoined(room, p); else this.send(ws, { t: 'created', code, role, cmd: [...p.cmd] });
    this.sendPeers(room);
    this.broadcast(room);
  }

  // --- Liitumiskood valmis mängule enne, kui keegi seda mängima hakkab ---

  /** Teeb valmis mängule koodi. Keegi ei ole veel sees ja aeg seisab, kuni mängu looja või admin selle käivitab. */
  prepare(op: number, user: number): { code: string; expires: number } {
    const code = this.newCode();
    const room: Room = {
      code, ...this.fromReady(op), host: user, players: new Set(), watchers: new Set(), watched: [], paused: true, speed: 1, acc: 0, emptySince: Date.now(), dirty: true, autoAt: null, jumpTo: null, jumpStop: true, recorded: false,
      expires: expiry(PREP_KEEP_H), eyes: new Map(), op, pub: false, prep: true, rec: this.opts.replay ? newRecorder() : null, who: [], names: [], sides: {}, command: null,
    };
    this.rooms.set(code, room);
    return { code, expires: room.expires };
  }
  /** Valmis mängu viimane seis tuppa, mida keegi veel mängima ei ole hakanud. Vaatleja võis tulla enne: temagi saab uue seisu. */
  private refresh(room: Room) {
    Object.assign(room, this.fromReady(room.op!));
    for (const w of room.watchers) { w.seen = 0; w.last = ''; this.send(w.ws, { t: 'scene', scenario: this.scenarioFor(room, w), cmd: [] }); }
  }
  private fromReady(op: number): Pick<Room, 'game' | 'tom' | 'hide'> {
    if (!this.opts.loadOp) throw new Error('noOp');
    const { scenario, tom, planned } = this.opts.loadOp(op, true);
    return { game: createGame({ ...scenario }, []), tom: tom ? newTom(tom.set, tom.plan) : null, hide: [...(planned ?? [])] };
  }

  // --- Vastase ülem: reeglid valivad variandi kohe, sisse lülitatud keelemudel võib selle enne lahingu algust asendada ---

  private planEnemy(room: Room, side: Side) {
    // admini enda taktikalehe järgi liikuval poolel varianti ei valita: järelarutelu näitaks muidu plaani, mida ei järgitud
    if (room.game.scenario.doctrine?.[side] === 'custom') return;
    // ainult tüüptaktika: ei õpitu ega keelemudel ei vali midagi
    if (room.game.scenario.aiMode === 'sheet') return this.setCommand(room, side, sheetCommand(room.game.scenario, side));
    const sc = room.game.scenario, rule = ruleCommand(sc, side);
    this.setCommand(room, side, this.opts.learned?.(sc, side, rule) ?? rule);
    void this.opts.redCommander?.(sc, side).then((c) => {
      if (!c || this.rooms.get(room.code) !== room) return;
      // käimasoleva lahingu plaani ei vahetata; järelarutelu päis on siis juba kirjas
      const planning = room.tom && tomPlanning(room.tom.phase);
      if (!planning && room.game.t >= 60) return;
      this.setCommand(room, side, { ...c, by: 'ollama', level: sc.aiLevel ?? 'normal' });
    }).catch((e) => console.error('Vastase ülema viga:', (e as Error).message));
  }

  private setCommand(room: Room, side: Side, command: Command) {
    room.command = { ...room.command, [side]: command };
    room.game.command = room.command;
    // päis on lahingu alguses juba kirjas: hiljem tulnud otsus lisatakse sinna
    if (room.rec?.chunks) this.putHead(room);
    room.dirty = true;
  }

  /** Kuus märki turvalisest juhuarvust: privaatse mängu koodi ei saa ära arvata. Vanemate mängude 4-kohalised koodid kehtivad edasi. */
  private newCode(len = 6) {
    let code = '';
    do code = Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (this.rooms.has(code) || (len === WATCH_LEN && this.findWatch(code)) || this.opts.store?.get(code) || this.opts.usedCode?.(code));
    return code;
  }

  // --- Salvestatud olukorrad: mängu hetkeseis nimega andmebaasi ja sealt uueks mänguks ---

  private snapshot(room: Room, p: Player, raw: string) {
    if (!this.isHost(room, p) && !p.account.admin) throw new Error('hostOnly');
    if (!this.opts.snaps) throw new Error('server');
    if (room.game.over) throw new Error('snapOver');
    const name = raw.trim().slice(0, 80);
    if (!name) throw new Error('noName');
    // järelarutelu salvestis jääb algse mängu juurde
    this.opts.snaps.put(p.account.id, name, Math.round(room.game.t / 60), JSON.stringify({ ...this.dump(room), op: undefined, pub: undefined, prep: undefined, watch: undefined, watched: [], rec: null, who: [], names: [], started: undefined, recorded: false }));
    this.send(p.ws, { t: 'saved', name });
  }

  private createFromSnap(ws: WebSocket, account: Account, id: number, role: Role, keepH?: number) {
    const data = this.opts.snaps?.get(id, account.id, account.admin);
    if (!data) throw new Error('noSnap');
    const room = this.revive({ ...JSON.parse(data), code: this.newCode(), host: account.id, expires: expiry(keepH) });
    if (!room) throw new Error('noSnap');
    room.rec = this.opts.replay ? newRecorder() : null;
    room.dirty = true; room.emptySince = null;
    const p = this.addPlayer(ws, account, room, role);
    this.rooms.set(room.code, room);
    this.sendJoined(room, p);
    this.sendPeers(room);
    this.broadcast(room);
  }

  /** Uus mäng lõppenud mängu salvestise hetkest. Algab pausil, et mängijad jõuaksid liituda ja olukorda vaadata. */
  private createFromReplay(ws: WebSocket, account: Account, from: string, at: number, role: Role, ai?: AiSide, keepH?: number, own?: unknown) {
    const sides = aiSides(ai, role), replay = this.opts.loadReplay?.(account, from);
    if (!replay?.frames.length) throw new Error('noAar');
    // peidetud plaaniga poolt juhib ka uues mängus arvuti, muidu saaks selle plaani kätte teise poole rollis
    if (!account.admin && replay.hide?.some((s) => !sides.includes(s))) throw new Error('planHidden');
    if (!Number.isFinite(at) || at < 0 || at > replay.frames.at(-1)!.t) throw new Error('badMessage');
    const name = typeof own === 'string' ? own.trim().slice(0, 80) : '';
    if (name) replay.scenario.name = name;
    const code = this.newCode(), game = gameAt(replay, at, sides);
    const room: Room = {
      code, game, host: account.id, players: new Set(), watchers: new Set(), watched: [], paused: true, speed: 1, acc: 0, emptySince: null, dirty: true, autoAt: null, jumpTo: null, jumpStop: true, recorded: false,
      expires: expiry(keepH), eyes: new Map(), tom: null, rec: this.opts.replay ? newRecorder() : null, who: [], names: [], sides: {}, hide: sides.filter((s) => replay.hide?.includes(s)), command: null,
    };
    for (const s of sides) if (replay.command?.[s]) this.setCommand(room, s, replay.command[s]!); else this.planEnemy(room, s);
    const p = this.addPlayer(ws, account, room, role);
    this.rooms.set(code, room);
    this.sendJoined(room, p);
    this.sendPeers(room);
    this.broadcast(room);
  }

  // --- Admin: enda vaade ja korrektuurid pausi ajal ---

  /** Vaade, mille järgi mängu juhile mängu näidatakse. Mängijal ja poole valinud adminil seda ei ole. */
  private eyeOf(room: Room, p: Player): Eye | null {
    if (!p.lead && !p.watch) return null;
    const mine = room.eyes.get(p.account.id);
    if (p.role.kind === 'side') return mine ? { ...mine, side: p.role.side } : { vision: room.game.vision ?? 'memory', side: p.role.side };
    return mine ?? { vision: 'all', side: room.game.ai.length === 1 && room.game.ai[0] === 'b' ? 'r' : 'b' };
  }

  private setEye(room: Room, p: Player, e: Eye) {
    if (!VISIONS.includes(e.vision) || (e.side !== 'b' && e.side !== 'r')) throw new Error('badMessage');
    room.eyes.set(p.account.id, { vision: e.vision, side: e.side });
    if (room.tom && tomPlanning(room.tom.phase)) return;
    this.send(p.ws, { t: 'scene', scenario: this.scenarioFor(room, p), cmd: [...p.cmd] });
    this.broadcast(room);
  }

  // --- Ajutine allutamine: annab see, kes üksust käsutab; enda alla tohib võtta iga oma poole ülem ---

  private attach(room: Room, p: Player, a: Attach, take: boolean) {
    const id = String(a?.unitId ?? ''), u = room.game.units.find((x) => x.id === id), org = this.org();
    if (!u || (room.tom && tomPlanning(room.tom.phase))) throw new Error('badOrder');
    const mine = take ? commandNode(org, p.role) ?? squadOf(org, p.role) : null;
    if (take ? !mine || mine.side !== u.side : !p.cmd.has(id)) throw new Error('noCommand');
    const slots = Array.isArray(a.slots) && a.slots.length && a.slots.length <= 200 && a.slots.every((i) => Number.isInteger(i) && i >= 0 && i < 200) ? a.slots : undefined;
    if (!attachUnit(room.game, org, u.side, { unitId: id, slots, to: mine ? mine.id : typeof a.to === 'string' ? a.to : null })) throw new Error('badOrder');
    this.updateCommands(room);
    this.updateAuto(room);
    this.broadcast(room);
  }

  private fix(room: Room, p: Player, f: Fix) {
    if (!p.lead) throw new Error('adminOnly');
    if (!room.paused) throw new Error('fixPause');
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const to = Array.isArray(f?.to) && num(f.to[0]) !== undefined && num(f.to[1]) !== undefined ? [f.to[0], f.to[1]] as [number, number] : undefined;
    if (room.tom && tomPlanning(room.tom.phase) || !fixUnit(room.game, { unitId: String(f?.unitId ?? ''), to, hp: num(f?.hp), ammo: num(f?.ammo), out: f?.out === true })) throw new Error('badFix');
    room.dirty = true;
    this.updateCommands(room);
    this.broadcast(room);
  }

  /** Liitumine koodiga valitud rollis. Sama rolli saab võtta ka pärast ühenduse katkemist. */
  private join(ws: WebSocket, account: Account, code: string, role: Role, lead = false) {
    // koodi ei saa proovimise teel ära arvata
    const key = String(account.id);
    if (this.wrong.blocked(key)) throw new Error('tooMany');
    const room = this.find(code);
    // lõppenud mängu näeb ainult see, kes selles osales
    if (!room || (room.game.over && !account.admin && !room.who.includes(account.id))) { this.wrong.hit(key); throw new Error('noGame'); }
    if (account.guest && !room.who.includes(account.id) && room.who.length >= PLAYERS_MAX) throw new Error('gameFull');
    // pärast koodi tegemist võis mängu juht valmis mängu veel muuta: esimene liituja saab viimase seisu
    const first = room.prep && !room.who.length;
    if (first) this.refresh(room);
    const p = this.addPlayer(ws, account, room, role, lead);
    if (first) this.opts.orders?.fromOp(room.op!, code, !!room.tom);
    this.sendJoined(room, p);
    this.sendPeers(room);
    this.broadcast(room);
  }

  /** Mängu andmed liitujale. Vastase plaani (algpaigutust, marsruute, käsku) ei saadeta, muidu paljastaks see udu. */
  private sendJoined(room: Room, p: Player) {
    this.send(p.ws, { t: 'joined', code: p.watch ? room.watch! : room.code, role: p.role, host: !p.watch && this.isHost(room, p), ...(p.watch ? { watch: true } : {}), scenario: this.scenarioFor(room, p), cmd: [...p.cmd],
      ...(room.tom ? { tom: tomStatus(room.tom, room, p, this.org()) } : {}) });
    if (room.tom) { p.tomLast = ''; this.sendTom(room); this.sendPlan(room, p); }
  }

  /** Stsenaariumist see osa, mida mängija praegu näha tohib. */
  private scenarioFor(room: Room, p: Player) {
    const sc = room.tom ? openScenario(room.tom, room.game.scenario) : room.game.scenario;
    const eye = room.tom && tomPlanning(room.tom.phase) ? null : this.eyeOf(room, p);
    const side = p.role.kind === 'side' ? p.role.side : null;
    if (eye) return serializeScenario(eye.vision !== 'all' ? scenarioForSide(sc, eye.side)
      // poole valinud admin näeb kõiki üksusi, aga mitte teise poole vastutusalasid; mõlemad on näha ainult mängu juhile
      : side ? { ...sc, graphics: sc.graphics?.filter((g) => !foreignMark(g, side)) } : sc);
    return serializeScenario(p.role.kind === 'admin' ? sc : scenarioForSide(sc, p.role.side));
  }

  // --- TOM: etappide vahetus, plaani mustandid ja lukustus ---

  private sendPlan(room: Room, p: Player) {
    const tom = room.tom!;
    if (tom.phase === 'think' || tom.phase === 'plan') this.send(p.ws, { t: 'tomPlan', ...planFor(tom, p.role) });
  }

  /** Etapp, kell ja plaani kirjutaja. Kell käib brauseris ise edasi, seega saadetakse seis muutumisel ja muidu harva. */
  private sendTom(room: Room) {
    const now = Date.now();
    for (const p of seats(room)) {
      const tom = tomStatus(room.tom!, room, p, this.org()), key = JSON.stringify({ ...tom, left: tom.left <= 0 });
      if (p.tomLast === key && now - (p.tomAt ?? 0) < 10_000) continue;
      p.tomLast = key; p.tomAt = now;
      this.send(p.ws, { t: 'tom', tom });
    }
  }

  /** Vastase alguspunktid: TOM-i planeerimisel tema viimase mustandi järgi, lahingus ainult need, kust üksus ei ole ära liikunud. Enne kella käivitumist on olukord peidus. */
  private foeStart(room: Room, p: Player, as?: Side): [number, number][] {
    const foe: Side = (p.role.kind === 'side' ? p.role.side : as) === 'r' ? 'b' : 'r', { tom } = room, sc = room.game.scenario;
    if (!tom || !tomPlanning(tom.phase)) return presentStarts(room.game, foe);
    const part = tom.sides[foe]?.part;
    // lahtimõtlemise ajal on mustandis ainult tekst, üksused on algplaani kohtadel
    return plannedStarts(openScenario(tom, part ? mergeSide(sc, foe, part) : sc), foe);
  }

  private tomMessage(room: Room, player: Player, m: Extract<ClientMsg, { t: 'plan' | 'ready' }>) {
    const tom = room.tom;
    // hilinenud mustand pärast lukustust jäetakse vahele
    if (!tom || player.role.kind !== 'side' || (tom.phase !== 'think' && tom.phase !== 'plan')) return;
    const side = player.role.side;
    const writes = writerOf(room.players, side, this.org()) === player;
    if (!writes && (m.t !== 'plan' || !writesOrder(room.players, player, this.org()))) throw new Error('tomWriter');
    room.dirty = true;
    if (m.t === 'plan') {
      let part;
      try { part = parseSidePart(m.part); } catch { throw new Error('badPlan'); }
      if (!m.data || !Array.isArray(m.data.features) || !Array.isArray(m.data.layers)) throw new Error('badPlan');
      const base = room.game.scenario, was = tom.sides[side]?.part;
      // uue kirjutaja töö ei tohi minna eelmise nime alla
      const other = this.edited.get(room.code + side);
      if (other && other.by !== player.account.username) this.logOrders();
      if (writes) saveDraft(tom, base, side, m.data, part, player.role, this.org()); else saveOrder(tom, side, m.data, part, player.role, this.org());
      this.edited.set(room.code + side, { room, side, by: player.account.username });
      const now = tom.sides[side]!.part;
      notePlan(tom.log, base, { t: tom.used, phase: tom.phase, side, by: player.account.username }, planActs(base, side, was, now), now);
      for (const p of seats(room)) if (p !== player && (p.role.kind === 'admin' || p.role.side === side)) this.send(p.ws, { t: 'sidePlan', side, data: openOrders(tom.sides[side]!.data) });
    } else {
      if (tom.ready[side] !== (m.ready === true)) notePlan(tom.log, room.game.scenario, { t: tom.used, phase: tom.phase, side, by: player.account.username }, [{ k: m.ready === true ? 'ready' : 'unready' }], tom.sides[side]?.part);
      tom.ready[side] = m.ready === true;
      if ((['b', 'r'] as Side[]).every((s) => tom.ready[s] || room.game.ai.includes(s))) return this.advance(room);
    }
    this.sendTom(room);
  }

  /** Järgmine etapp. Viimase lõpus läheb plaan lukku ja algab lahing. */
  private advance(room: Room) {
    // lukustamisel mustandid kaovad: viimane muudatus läheb enne arhiivi
    this.logOrders();
    const tom = room.tom!, opening = tom.phase === 'wait';
    nextPhase(tom);
    if (opening && (tom.set.weather !== 'plan' || tom.set.clock !== 'plan')) {
      const { vision, ai } = room.game, drawn = drawConditions(tom.set, room.game.scenario, tom.plan);
      tom.plan = drawn.plan;
      room.game = { ...createGame(drawn.scenario, ai), vision };
    }
    // kell käivitus ja olukord avaneb: nüüdsest on ka valmis mängu pool lukus
    if (opening) for (const p of room.players) try { this.lockSide(room, p.account, p.role); } catch { /* sama mängija on mujal teisel poolel; siin jääb tema pool samaks */ }
    if (opening) for (const side of ['b', 'r'] as Side[]) notePlan(tom.log, room.game.scenario, { t: 0, phase: tom.phase, side, by: '' }, [{ k: 'start' }]);
    if (tom.phase === 'play') {
      const { vision, ai } = room.game;
      room.game = { ...createGame(lockPlan(tom, room.game.scenario), ai), vision };
      if (room.command) room.game.command = room.command;
      room.acc = 0;
      room.rec = this.opts.replay ? newRecorder() : null;
      this.assign(room);
      for (const p of seats(room)) { p.seen = 0; p.last = ''; }
      this.updateAuto(room);
    }
    this.sendTom(room);
    if (opening || tom.phase === 'play') for (const p of seats(room)) {
      this.send(p.ws, { t: 'scenario', scenario: this.scenarioFor(room, p), cmd: [...p.cmd] });
      this.sendPlan(room, p);
    }
    if (tom.phase === 'play') { this.sendPeers(room); this.broadcast(room); }
    // etapi vahetus salvestatakse kohe, et taaskäivitus ei avaks lukus plaani uuesti
    this.save(true);
  }

  // --- Järelarutelu salvestamine: kaadrid kogutakse mällu ja kirjutatakse juppidena andmebaasi ---

  private capture(room: Room) {
    const rec = room.rec, store = this.opts.replay;
    if (!rec || !store || !record(rec, room.game)) return;
    // esimene kaader (mängu alguse plaan) kirjutatakse kohe, järgmised juppidena
    if (rec.chunks && rec.frames.length < REPLAY_CHUNK && !rec.done) return;
    this.flush(room);
  }

  private put(room: Room, n: number, x: unknown) { this.opts.replay!.put(room.code, n, deflateRawSync(JSON.stringify(x))); }
  private putHead(room: Room) {
    try { this.put(room, 0, { scenario: serializeScenario({ ...room.game.scenario, weather: room.game.weather }), ai: room.game.ai, ...(room.hide.length ? { hide: room.hide } : {}), command: room.game.command, ...(room.tom?.log.length ? { plan: room.tom.log } : {}) }); } catch (e) { console.error('Järelarutelu päise salvestamine ebaõnnestus:', (e as Error).message); }
  }
  /** Mälus olevad kaadrid andmebaasi. Igal mängul on üks salvestis ja üks kirje, mida täiendatakse. */
  private flush(room: Room) {
    const rec = room.rec, store = this.opts.replay;
    if (!rec || !store || !rec.frames.length) return;
    try {
      if (!rec.chunks) this.putHead(room);
      this.put(room, ++rec.chunks, rec.frames);
      rec.frames = [];
      if (!room.game.over) this.saveResult(room);
      if (rec.done) { store.trim(room.code, rec.chunks); room.rec = null; if (room.tom) room.tom.log = []; }
    } catch (e) { console.error('Järelarutelu salvestamine ebaõnnestus:', (e as Error).message); room.rec = null; }
  }

  /** Mängu kirje: nimi on plaani nimi, osalejad ja lahingu alguse aeg. Pooleli mängul on `running` ja lõpptulemust ei ole. */
  private saveResult(room: Room) {
    const g = room.game, at = (room.started ??= Date.now());
    const data = { started: at, minutes: Math.round(g.t / 60), ai: g.ai, who: room.who, sides: room.sides, ...(room.tom ? { tom: room.tom.used } : {}),
      players: [...room.players].map((p) => ({ name: p.account.username, side: p.role.kind === 'admin' ? 'a' : p.role.side })),
      ...(g.over ? { winner: g.over.winner, reason: g.over.reason, summary: viewAll(g, g.eventN).summary } : { running: true, winner: null }) };
    try { this.opts.onResult?.(gameName(g.scenario.name, room.names, new Date(at)), data, room.code); } catch (e) { console.error('Mängu kirje salvestamine ebaõnnestus:', (e as Error).message); }
  }

  /** Lõppenud mängu tulemus läheb andmebaasi üks kord, ka siis, kui server vahepeal taaskäivitub. */
  private record(room: Room) {
    const g = room.game;
    if (!g.over || room.recorded) return;
    room.recorded = true; room.dirty = true;
    this.saveResult(room);
    this.opts.onEnd?.(room.code);
    if (room.op !== undefined) this.opts.releaseSides?.(room.op, room.sides);
    if (room.tom) { room.tom.phase = 'done'; this.sendTom(room); }
    this.save(true);
  }

  private sendPeers(room: Room) {
    const peers = this.peers(room);
    for (const p of seats(room)) this.send(p.ws, { t: 'peers', peers, ...(p.account.admin && !p.watch && room.watch ? { watch: room.watch } : {}) });
  }

  private tick() {
    const now = Date.now(), elapsed = now - this.lastTick;
    this.lastTick = now;
    this.sendTick = (this.sendTick + 1) % this.sendEvery;
    for (const room of this.rooms.values()) {
      // aegunud mäng suletakse, 2 tundi tühjana seisnud mäng pannakse hoidlasse (sealt saab sama koodiga jätkata); ette tehtud kood jääb mängijaid ootama
      if (now >= room.expires || (room.emptySince && !(room.prep && !this.began(room)) && now - room.emptySince > 2 * 60 * 60_000)) { this.park(room); if (now >= room.expires && !room.game.over) this.opts.onEnd?.(room.code); continue; }
      if (room.autoAt !== null && now >= room.autoAt) this.updateAuto(room);
      if (room.tom && tomPlanning(room.tom.phase)) {
        // planeerimise ajal käib ainult kell; nulli jõudes loeb see edasi üle läinud aega
        if (!room.paused) {
          const before = room.tom.left;
          room.tom.left -= elapsed; room.tom.used += elapsed / 1000;
          if (Math.floor(before / TOM_SAVE_MS) !== Math.floor(room.tom.left / TOM_SAVE_MS)) room.dirty = true;
        }
        if (this.sendTick === 0) this.sendTom(room);
        continue;
      }
      const keep = () => this.capture(room), crew = () => room.game.units.filter((u) => u.part?.crew).length, had = crew();
      // esimene kaader on lahingu algseis
      if (room.rec?.next === 0 && (room.jumpTo !== null || !room.paused)) keep();
      if (room.jumpTo !== null) {
        // hüpe arvutatakse jupiti; peatub sihtajal, olulise sündmuse peale või kui mängijad lahkuvad, ja jääb pausile
        const human = (['b', 'r'] as Side[]).filter((s) => !room.game.ai.includes(s));
        if (!this.ready(room) || jump(room.game, room.jumpTo, human, undefined, keep, room.jumpStop)) { room.jumpTo = null; room.paused = true; room.acc = 0; this.record(room); }
        room.dirty = true;
      } else if (!room.paused && this.ready(room) && !room.game.over) {
        room.acc += (this.tickMs / 1000) * room.speed;
        let n = 0;
        while (room.acc >= TICK && n++ < 200) { step(room.game, TICK); keep(); room.acc -= TICK; room.dirty = true; }
        this.record(room);
      }
      // hävinud masinast pääsenud juht on uus üksus: ka tema on masina ülema käsutada
      if (crew() !== had) for (const p of this.assign(room)) this.send(p.ws, { t: 'cmd', cmd: [...p.cmd] });
      if (this.sendTick === 0) this.broadcast(room);
    }
  }

  /**
   * Iga pool saab oma vaate (udu), admin näeb kõike või seda, mille ta ise on valinud. Samas seisus mängijatele arvutatakse vaade üks kord.
   * Ettekandeid saadetakse iga mängijale üks kord ja muutumatut seisu (näiteks pausi ajal) uuesti ei saadeta.
   */
  private broadcast(room: Room) {
    if ((!room.players.size && !room.watchers.size) || (room.tom && tomPlanning(room.tom.phase))) return;
    const views = new Map<string, string>();
    for (const p of seats(room)) {
      if (p.ws.readyState !== WebSocket.OPEN) continue;
      const adm = p.account.admin && !p.watch;
      const advice = p.role.kind === 'side' ? advise(room.game, p.role.side, p.cmd) : [];
      const eye = this.eyeOf(room, p), side = eye?.side ?? (p.role as { side: Side }).side;
      const k = side + (eye ? eye.vision : '') + (adm ? 'a' : '') + ' ' + p.seen + JSON.stringify(advice);
      let msg = views.get(k);
      if (!msg) {
        const view = eye?.vision === 'all' ? viewAll(room.game, p.seen, side) : viewFor(room.game, side, p.seen, eye?.vision, !p.account.admin && !p.watch && room.hide.some((s) => s !== side));
        msg = encode({ t: 'state', view, paused: room.paused, speed: room.speed, ...(eye ? { eye } : {}), ...(adm ? { odds: parseOdds(room.game.scenario.odds) } : {}), ...(advice.length ? { advice } : {}), ...(room.jumpTo !== null ? { jumping: true } : {}), ...(room.jumpStop ? {} : { jumpThrough: true }) });
        views.set(k, msg);
      }
      p.seen = room.game.eventN;
      if (msg === p.last) continue;
      p.last = msg;
      p.ws.send(msg);
    }
  }

  private send(ws: WebSocket, m: ServerMsg) {
    // numbrid ümardatakse meetri täpsusele, et andmemaht jääks väikeseks
    // (ainult mänguseisus, stsenaariumi kraadid peavad jääma täpseks)
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(encode(m));
  }
}

/** Mängu tähtaeg millisekundites: soovitud tunnid lubatud piirides. */
const expiry = (keepH?: number) => Date.now() + Math.max(1, Math.min(MAX_KEEP_H, Number.isFinite(keepH) ? Number(keepH) : DEFAULT_KEEP_H)) * 3600_000;

function encode(m: ServerMsg) {
  return m.t === 'state' ? JSON.stringify(m, (k, v) => (k !== 'speed' && typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v)) : JSON.stringify(m);
}

function sanitizeOrder(raw: Order): Order {
  const o = sanitizeBody(raw);
  if (raw.slots === undefined) return o;
  if (!Array.isArray(raw.slots) || !raw.slots.length || raw.slots.length > 200 || !raw.slots.every((i) => Number.isInteger(i) && i >= 0 && i < 200)) throw new Error('badOrder');
  return { ...o, slots: raw.slots };
}
function sanitizeBody(o: Order): Order {
  const id = String(o?.unitId ?? '').slice(0, 64);
  if (o?.kind === 'mission' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    const mission = parseMission(o.mission);
    if (!mission) throw new Error('badOrder');
    return { kind: 'mission', unitId: id, mission, to: [o.to[0], o.to[1]] };
  }
  if (o?.kind === 'stop') return { kind: 'stop', unitId: id };
  if (o?.kind === 'post' || o?.kind === 'look') {
    const slot = o.slot, ok = Number.isInteger(slot) && slot! >= 0 && slot! < 200;
    if (!Array.isArray(o.to) || !Number.isFinite(o.to[0]) || !Number.isFinite(o.to[1]) || ((o.kind === 'post' || slot !== undefined) && !ok)) throw new Error('badOrder');
    return o.kind === 'post' ? { kind: 'post', unitId: id, slot: slot!, to: [o.to[0], o.to[1]] } : { kind: 'look', unitId: id, ...(ok ? { slot } : {}), to: [o.to[0], o.to[1]] };
  }
  if (o?.kind === 'dig') {
    if (o.level !== 1 && o.level !== 2 && o.level !== 3) throw new Error('badOrder');
    return { kind: 'dig', unitId: id, level: o.level };
  }
  if (o?.kind === 'drop') return { kind: 'drop', unitId: id };
  if ((o?.kind === 'fpv' || o?.kind === 'isr') && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: o.kind, unitId: id, to: [o.to[0], o.to[1]] };
  }
  if (o?.kind === 'mount') return { kind: 'mount', unitId: id, ...(typeof o.on === 'string' && o.on ? { on: o.on.slice(0, 64) } : {}) };
  if (o?.kind === 'dismount') return { kind: 'dismount', unitId: id };
  if (o?.kind === 'split' || o?.kind === 'merge') return { kind: o.kind, unitId: id };
  if (o?.kind === 'smoke') return { kind: 'smoke', unitId: id };
  if (o?.kind === 'roe') {
    if (o.roe !== 'free' && o.roe !== 'return' && o.roe !== 'hold') throw new Error('badOrder');
    return { kind: 'roe', unitId: id, roe: o.roe };
  }
  if (o?.kind === 'pace') {
    if (o.pace !== 'fast' && o.pace !== 'normal' && o.pace !== 'stealth') throw new Error('badOrder');
    return { kind: 'pace', unitId: id, pace: o.pace };
  }
  if (o?.kind === 'mode') {
    if (!MODES.includes(o.mode)) throw new Error('badOrder');
    return { kind: 'mode', unitId: id, mode: o.mode };
  }
  if (o?.kind === 'fire' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'fire', unitId: id, to: [o.to[0], o.to[1]], shell: parseShell(o.shell) };
  }
  if (o?.kind === 'fireTask') return { kind: 'fireTask', unitId: id, task: String(o.task ?? '').slice(0, 64) };
  if (o?.kind === 'move' && Array.isArray(o.to) && Number.isFinite(o.to[0]) && Number.isFinite(o.to[1])) {
    return { kind: 'move', unitId: id, to: [o.to[0], o.to[1]], append: !!o.append, ...(o.drop === true ? { drop: true } : {}) };
  }
  throw new Error('badOrder');
}

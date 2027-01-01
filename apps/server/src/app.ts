import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { WebSocketServer } from 'ws';
import { Rooms, type Account, type RoomsOptions } from './rooms.js';
import { Db } from './db.js';
import { Sessions, sameOrigin } from './auth.js';
import { Api } from './api.js';
import { WeatherSource } from './weather.js';
import { Lessons } from './lessons.js';
import { MapFiles } from './maps.js';
import { Ollama, redPrompt, type OllamaOptions } from './ollama.js';
import type { Mailer } from './mail.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

export interface AppOptions {
  /** Andmete kaust (andmebaas, sisselogimise võti, mängude seis) või ':memory:' testideks. */
  dataDir: string | ':memory:';
  /** Kokku ehitatud veebiäpi kaust. */
  webDir: string;
  rooms?: Omit<RoomsOptions, 'dataDir' | 'org' | 'loadOp' | 'onOver' | 'store' | 'replay' | 'loadReplay' | 'redCommander'>;
  /** Kohalik Ollama (vaikimisi OLLAMA_URL või http://127.0.0.1:11434). */
  ollama?: OllamaOptions;
  /** Enda kaartide kaust (MBTiles), vt maps.ts. */
  mapsDir?: string;
  /** E-kirjade saatja (vaikimisi keskkonnamuutujast MAIL_CMD, vt mail.ts). */
  mailer?: Mailer;
  /** Ilmaandmete allikas (testides asendatav). */
  weather?: WeatherSource;
}

/**
 * Mänguserver: veebiäpp, API (/api/...) ja mänguühendus (/ws).
 * Veebiäpi failid on avalikud (need sisaldavad ainult programmi), kõik andmed ja mäng
 * (API ja /ws) nõuavad sisselogimist.
 */
export function createApp(opts: AppOptions): { http: Server; db: Db; rooms: Rooms; close: () => void } {
  const db = new Db(opts.dataDir);
  const sessions = new Sessions(opts.dataDir, db);
  const ollama = new Ollama(opts.ollama), lessons = new Lessons(db);
  const api = new Api(db, sessions, opts.mailer, opts.weather, new MapFiles(opts.mapsDir ?? null), ollama, lessons);
  const rooms = new Rooms({ ...opts.rooms, dataDir: opts.dataDir === ':memory:' ? undefined : opts.dataDir, org: () => db.org(),
    redCommander: async (sc, side) => {
      const { on, model } = api.redCommander();
      if (!on || !model) return null;
      const c = await ollama.choose(model, redPrompt(sc, side));
      return c && { ...c, model };
    },
    loadOp: (id, admin) => api.ops.game(id, admin), claimSide: (...a) => api.ops.claim(...a), releaseSides: (...a) => api.ops.release(...a),
    onResult: (name, data, code) => db.putResult(name, data, code),
    onEnd: (code) => lessons.learnSoon(code), learned: (...a) => lessons.command(...a),
    freshNames: (x) => db.freshNames(x),
    usedCode: (code) => !!db.resultOf(code),
    store: { put: (...a) => db.putGame(...a), get: (c) => db.game(c), take: (c) => db.takeGame(c), watched: (w) => db.watchedGame(w) },
    orders: {
      fromPlan: (...a) => db.gameOrders(...a), record: (code, parts, by) => db.orders.record(`g:${code}`, parts, by), answer: (code, ...a) => db.orders.answer(`g:${code}`, ...a),
      // TOM-is teevad pooled plaani mängutoas otsast peale, kaasa läheb ainult kõrgema ülema käsk
      fromOp: (op, code, tom) => db.orders.copy(`o:${op}`, `g:${code}`, { visible: true, ...(tom ? { tiers: ['ab', 'ar'] } : {}) }),
    },
    snaps: { put: (...a) => db.addSnap(...a), get: (...a) => db.snap(...a) },
    loadReplay: (account, code) => api.replayFor(account, code),
    replay: { put: (...a) => db.putReplay(...a), trim: (...a) => db.trimReplay(...a) } });
  api.openGames = (user, admin) => rooms.open(user, admin);
  api.prepareGame = (op, user) => rooms.prepare(op, user);
  api.watchCode = (code, on) => rooms.watchCode(code, on);
  api.joinGames = (user) => rooms.list(user);
  api.guestGame = (code, guest) => rooms.guestGame(code, guest);
  api.onOrgChange = () => rooms.refreshCommands();
  // avatud mänguühenduste kontod: uus kasutajanimi jõuab ka juba käivasse mängu
  const online = new Set<Account>();
  api.onDelete = (code) => rooms.forget(code);
  api.onRename = (id, old, name) => { for (const a of online) if (a.id === id) a.username = name; rooms.rename(old, name); };
  const WEB = opts.webDir;

  const http = createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    // Vigane aadress (nt "//" või "/%zz") ei tohi serverit kukutada: vastame 400.
    let path: string;
    try { path = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname); }
    catch { res.writeHead(400).end(); return; }
    if (path === '/health') { res.end('ok'); return; }
    if (path.startsWith('/api/')) { await api.handle(req, res, path); return; }
    let p = normalize(join(WEB, path));
    if (!p.startsWith(WEB)) { res.writeHead(403).end(); return; }
    try {
      if ((await stat(p)).isDirectory()) p = join(p, 'index.html');
      const body = await readFile(p);
      res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body);
    } catch {
      try {
        // fail loetakse enne päise saatmist, muidu jääks puuduva faili korral päring rippuma
        const index = await readFile(join(WEB, 'index.html'));
        res.writeHead(200, { 'content-type': MIME['.html'] }).end(index);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Veebiäpp pole ehitatud. Käivita "npm run build" või kasuta "npm run dev".');
      }
    }
  });

  // Mänguühendus (/ws) ainult sisseloginud kasutajale või koodiga liitunud külalisele ja ainult sama saidi lehelt.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024,
    // järjestikused seisud on väga sarnased, pakkimine vähendab andmemahtu mitu korda
    perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 4, memLevel: 7 } },
  });
  http.on('upgrade', (req, socket, head) => {
    let path = '';
    try { path = new URL(req.url || '/', 'http://x').pathname; } catch { /* */ }
    const own = path === '/ws' && sameOrigin(req), user = own ? sessions.user(req) : null, guest = own && !user ? sessions.guest(req) : null;
    if (!user && !guest) {
      socket.end(`HTTP/1.1 ${path === '/ws' ? '401 Unauthorized' : '404 Not Found'}\r\nConnection: close\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const account = user ? { id: user.id, username: user.username, admin: user.admin } : { id: guest!.id, username: guest!.username, admin: false, guest: guest!.code };
      ws.on('message', (d) => rooms.handle(ws, d.toString(), account));
      online.add(account);
      ws.on('close', () => { online.delete(account); rooms.leave(ws); });
    });
  });

  const close = () => { rooms.saveNow(); rooms.close(); lessons.close(); wss.close(); http.close(); http.closeAllConnections(); api.maps.close(); db.close(); };
  return { http, db, rooms, close };
}

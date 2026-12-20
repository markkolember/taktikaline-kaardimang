import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';
import { Rooms } from './rooms.js';

const PORT = Number(process.env.PORT) || 8787;
const WEB = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../web/dist');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

/** Serveerib kokku ehitatud veebiäppi (apps/web/dist), kui see on olemas. */
const http = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  if (url.pathname === '/health') { res.end('ok'); return; }
  let p = normalize(join(WEB, decodeURIComponent(url.pathname)));
  if (!p.startsWith(WEB)) { res.writeHead(403).end(); return; }
  try {
    if ((await stat(p)).isDirectory()) p = join(p, 'index.html');
    const body = await readFile(p);
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body);
  } catch {
    try {
      res.writeHead(200, { 'content-type': MIME['.html'] }).end(await readFile(join(WEB, 'index.html')));
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Veebiäpp pole ehitatud. Käivita "npm run build" või kasuta "npm run dev".');
    }
  }
});

const rooms = new Rooms();
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 2 * 1024 * 1024 });
wss.on('connection', (ws) => {
  ws.on('message', (d) => rooms.handle(ws, d.toString()));
  ws.on('close', () => rooms.leave(ws));
});

http.listen(PORT, '0.0.0.0', () => {
  console.log(`Mänguserver töötab: http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) {
    if (a.family === 'IPv4' && !a.internal) console.log(`Teisest arvutist samas võrgus: http://${a.address}:${PORT}`);
  }
});

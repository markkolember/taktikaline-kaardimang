import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 8787;
const here = fileURLToPath(new URL('.', import.meta.url));
// Mängude seis ja andmebaas (kontod, struktuur) on siin, et kõik jääks alles ka pärast serveri taaskäivitust.
const DATA_DIR = process.env.DATA_DIR || resolve(here, '../../../data');
// Enda kaardid on andmekausta kõrval, et andmete varukoopiad neid ei paljundaks.
const MAPS_DIR = process.env.MAPS_DIR || resolve(DATA_DIR, '../kaardimang-kaardid');
const app = createApp({ dataDir: DATA_DIR, mapsDir: MAPS_DIR, webDir: resolve(here, '../../web/dist') });

const shutdown = () => { app.close(); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

app.http.listen(PORT, '0.0.0.0', () => {
  console.log(`Mänguserver töötab: http://localhost:${PORT}`);
  if (!app.db.users().some((u) => u.admin)) {
    console.log('Admin-kontot veel ei ole. Loo see serveris käsuga: npm run admin -- admin <kasutajanimi> --url <mängu aadress>');
  }
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) {
    if (a.family === 'IPv4' && !a.internal) console.log(`Teisest arvutist samas võrgus: http://${a.address}:${PORT}`);
  }
});

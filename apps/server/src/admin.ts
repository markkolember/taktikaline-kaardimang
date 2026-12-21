/**
 * Kontode haldus serveri käsurealt. Käivita serveris (samas kaustas, kus mäng):
 *
 *   npm run admin -- admin <kasutajanimi> [--url https://aadress] [--out fail]
 *       Loob admin-konto (või teeb olemasoleva adminiks) ja annab ühekordse lingi,
 *       mille kaudu konto omanik paneb ise parooli. Link kehtib 24 tundi.
 *   npm run admin -- admin <kasutajanimi> --default-password
 *       Sama, aga lingi asemel on parool sama mis kasutajanimi. Esimesel sisselogimisel pakutakse
 *       parooli vahetamist (võib ka samaks jätta).
 *   npm run admin -- reset <kasutajanimi> [--url ...] [--out fail] [--default-password]
 *       Uus parooli seadmise link (unustatud parool). Vanad sisselogimised jäävad kehtima kuni uue parooli panemiseni.
 *   npm run admin -- list
 *
 * --out kirjutab lingi faili (loetav ainult omanikule) ega näita seda ekraanil.
 * Parooli ise käsureal ei anta, et see ei jääks käsuajalukku ega logidesse.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { Db } from './db.js';
import { hashPassword, makeSetupToken, normUsername } from './auth.js';

const DATA_DIR = process.env.DATA_DIR || resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../data');
const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const base = (opt('--url') || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const out = opt('--out');
const defIdx = args.indexOf('--default-password');
const defaultPassword = defIdx >= 0;
if (defaultPassword) args.splice(defIdx, 1);
const [cmd, rawName] = args;
const db = new Db(DATA_DIR);

function giveLink(userId: number, username: string) {
  const link = `${base || '<mängu aadress>'}/#setup=${makeSetupToken(db, userId)}`;
  if (out) {
    writeFileSync(out, link + '\n', { mode: 0o600 });
    console.log(`Konto "${username}": parooli seadmise link on failis ${out} (kehtib 24 h, ühe korra).`);
  } else {
    console.log(`Konto "${username}": ava see link ja pane parool (kehtib 24 h, ühe korra):\n${link}`);
  }
}

try {
  if (cmd === 'list') {
    for (const u of db.users()) console.log(`${u.id}\t${u.username}\t${u.admin ? 'admin' : ''}\t${!u.pass ? '(parool panemata)' : u.pwDefault ? '(vaikeparool)' : ''}`);
  } else if (cmd === 'admin' || cmd === 'reset') {
    const username = normUsername(rawName);
    if (!username) throw new Error('Anna kasutajanimi (3–64 märki: tähed, numbrid või . _ - @ +)');
    let u = db.userByName(username);
    if (cmd === 'admin') {
      if (!u) u = db.createUser(username, '', username.includes('@') ? username : null, true);
      else db.setAdmin(u.id, true);
    } else if (!u) throw new Error(`Kontot "${username}" ei ole`);
    if (defaultPassword) {
      db.setDefaultPassword(u.id, await hashPassword(username));
      db.verifyEmailById(u.id);
      console.log(`Konto "${username}": parool on sama mis kasutajanimi. Esimesel sisselogimisel pakutakse selle vahetamist.`);
    } else giveLink(u.id, username);
  } else {
    console.log('Kasutus: npm run admin -- admin <kasutajanimi> | reset <kasutajanimi> | list   [--url https://aadress] [--out fail] [--default-password]');
    process.exitCode = 1;
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  db.close();
}

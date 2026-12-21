import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * E-kirjade saatmine (unustatud parooli link). Seadistus keskkonnamuutujatega:
 *   MAIL_CMD         sendmaili moodi käsk, mis loeb kirja stdin-ist, näiteks "/usr/bin/msmtp" (saaja lisatakse lõppu)
 *   PUBLIC_URL       mängu avalik aadress linkide jaoks, või
 *   PUBLIC_URL_FILE  fail, kuhu tunnel kirjutab oma praeguse aadressi
 * Kui käsk puudub, e-kirju ei saadeta ja "Unustasid parooli?" on peidus.
 */
export interface Mailer {
  enabled: boolean;
  send(to: string, subject: string, text: string): Promise<boolean>;
}

/** Range kuju: aadress läheb käsu argumendiks ja kirja päisesse. */
const SAFE_ADDRESS = /^[A-Za-z0-9_][\w.+-]*@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;

export function createMailer(cmd = process.env.MAIL_CMD): Mailer {
  const [bin, ...args] = (cmd || '').split(/\s+/).filter(Boolean);
  if (!bin) return { enabled: false, send: async () => false };
  return {
    enabled: true,
    send(to, subject, text) {
      if (!SAFE_ADDRESS.test(to)) return Promise.resolve(false);
      const b64 = (s: string) => Buffer.from(s).toString('base64');
      const message = [
        // saatja (From) lisab saatmiskäsk oma seadistusest
        `To: ${to}`, `Subject: =?UTF-8?B?${b64(subject)}?=`,
        `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64', '', b64(text).replace(/.{76}/g, '$&\n'), '',
      ].join('\n');
      return new Promise((resolve) => {
        const p = spawn(bin, [...args, '--', to], { stdio: ['pipe', 'ignore', 'pipe'], timeout: 60_000 });
        let err = '';
        p.stderr.on('data', (d) => { if (err.length < 500) err += d; });
        p.stdin.on('error', () => { /* käsk lõpetas enne lugemist; tulemuse annab close */ });
        p.on('error', (e) => { console.error('E-kirja saatmine ebaõnnestus:', e.message); resolve(false); });
        p.on('close', (code) => {
          if (code !== 0) console.error(`E-kirja saatmine ebaõnnestus (kood ${code}): ${err.trim()}`);
          resolve(code === 0);
        });
        p.stdin.end(message);
      });
    },
  };
}

/**
 * Mängu avalik aadress ainult serveri seadistusest, mitte päringu päisest: muidu saaks
 * keegi lasta teisele saata lingi, mis viib võõrale saidile.
 */
export function publicUrl(): string {
  let url = process.env.PUBLIC_URL || '';
  if (!url && process.env.PUBLIC_URL_FILE) { try { url = readFileSync(process.env.PUBLIC_URL_FILE, 'utf8'); } catch { /* */ } }
  return url.trim().replace(/\/+$/, '');
}

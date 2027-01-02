import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { makeSetupToken } from '../src/auth.js';
import { createMailer } from '../src/mail.js';

// e-kirjad kogutakse siia, et testis saaks linke kasutada
const mails: { to: string; subject: string; text: string }[] = [];
const mailer = { enabled: true, send: async (to: string, subject: string, text: string) => { mails.push({ to, subject, text }); return true; } };
const linkIn = (to: string, kind: string) => {
  const m = [...mails].reverse().find((x) => x.to === to && x.text.includes(`#${kind}=`));
  return m?.text.match(new RegExp(`#${kind}=([\\w-]+)`))?.[1] ?? '';
};

let dir = '', base = '', app: ReturnType<typeof createApp>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tkm-auth-'));
  app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as any).port}`;
});
afterAll(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(path: string, body?: unknown, cookie = '', method?: string) {
  const r = await fetch(base + path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = r.headers.get('set-cookie');
  return { status: r.status, data: await r.json() as any, cookie: set ? set.split(';')[0] : '' };
}

function ws(cookie: string, origin?: string): Promise<'open' | number> {
  return new Promise((res) => {
    const s = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}) } });
    s.on('open', () => { s.close(); res('open'); });
    s.on('unexpected-response', (_q, r) => res(r.statusCode ?? 0));
    s.on('error', () => {});
  });
}

describe('kontod', () => {
  it('konto ilma e-postita, sisselogimine, väljalogimine', async () => {
    expect((await call('/api/me')).data.user).toBeNull();
    const reg = await call('/api/register', { username: 'Laskur1', password: 'salajane123' });
    expect(reg.status).toBe(200);
    expect(reg.data.user).toMatchObject({ username: 'laskur1', email: null, admin: false });
    expect(reg.cookie).toMatch(/^tkm_s=/);
    expect((await call('/api/me', undefined, reg.cookie)).data.user.username).toBe('laskur1');

    // parool on andmebaasis ainult räsina
    const row = app.db.userByName('laskur1')!;
    expect(row.pass).toMatch(/^scrypt\$/);
    expect(row.pass).not.toContain('salajane123');

    expect((await call('/api/register', { username: 'laskur1', password: 'teinepar00l' })).status).toBe(409);
    expect((await call('/api/register', { username: 'x', password: 'teinepar00l' })).data.error).toBe('badUsername');
    expect((await call('/api/register', { username: 'lühike', password: '123' })).data.error).toBe('shortPassword');
    // e-post on valikuline, aga kui antakse, peab olema õige kujuga
    expect((await call('/api/register', { username: 'meil', password: 'salajane123', email: 'pole' })).data.error).toBe('badEmail');
    const withMail = await call('/api/register', { username: 'meil', password: 'salajane123', email: 'Meil@Naide.ee' });
    expect(withMail.data.user.email).toBe('meil@naide.ee');

    expect((await call('/api/login', { username: 'laskur1', password: 'vale-parool' })).status).toBe(401);
    const login = await call('/api/login', { username: 'LASKUR1', password: 'salajane123' });
    expect(login.status).toBe(200);
    const out = await call('/api/logout', {}, login.cookie);
    expect(out.cookie).toBe('tkm_s=');
  });

  it('võltsitud või vana küpsis ei kehti; parooli vahetus logib vanad seadmed välja', async () => {
    const { cookie } = await call('/api/register', { username: 'vahetaja', password: 'esimene123' });
    expect((await call('/api/me', undefined, cookie + 'x')).data.user).toBeNull();
    const ch = await call('/api/password', { old: 'esimene123', password: 'teine12345' }, cookie);
    expect(ch.status).toBe(200);
    expect((await call('/api/me', undefined, cookie)).data.user).toBeNull();
    expect((await call('/api/me', undefined, ch.cookie)).data.user.username).toBe('vahetaja');
  });

  it('registreerumine ei tee adminiks; admin luuakse käsuga ja parool pannakse ühekordse lingiga', async () => {
    const first = await call('/api/register', { username: 'kiire', password: 'salajane123' });
    expect(first.data.user.admin).toBe(false);
    expect((await call('/api/org', { parent: 'b', kind: 'coy', name: 'X' }, first.cookie)).status).toBe(403);

    // sama mis "npm run admin -- admin markko@example.com"
    const u = app.db.createUser('markko@example.com', '', 'markko@example.com', true);
    const tok = makeSetupToken(app.db, u.id);
    expect((await call('/api/login', { username: 'markko@example.com', password: '' })).status).toBe(401);
    const set = await call('/api/setup', { token: tok, password: 'omaparool1' });
    expect(set.status).toBe(200);
    expect(set.data.user.admin).toBe(true);
    // link kehtib ainult ühe korra
    expect((await call('/api/setup', { token: tok, password: 'kolmas12345' })).data.error).toBe('badLink');
    const admin = (await call('/api/login', { username: 'markko@example.com', password: 'omaparool1' })).cookie;

    // admin muudab struktuuri
    const add = await call('/api/org', { parent: 'b', kind: 'coy', name: '3. kompanii' }, admin);
    expect(add.status).toBe(200);
    const coy = add.data.nodes.find((n: any) => n.name === '3. kompanii');
    expect(coy.side).toBe('b');
    expect((await call('/api/org', { parent: coy.id, kind: 'half', name: 'vale' }, admin)).data.error).toBe('badChild');
    expect((await call(`/api/org/${coy.id}`, { name: 'C kompanii' }, admin, 'PATCH')).data.nodes.some((n: any) => n.name === 'C kompanii')).toBe(true);
    expect((await call(`/api/org/${coy.id}`, undefined, admin, 'DELETE')).data.nodes.some((n: any) => n.id === coy.id)).toBe(false);
    expect((await call('/api/org/b', undefined, admin, 'DELETE')).data.error).toBe('rootDelete');

    // admin sulgeb registreerumise
    await call('/api/admin/registration', { open: false }, admin);
    expect((await call('/api/register', { username: 'hiline', password: 'salajane123' })).data.error).toBe('regClosed');
    await call('/api/admin/registration', { open: true }, admin);
  });

  it('võõralt saidilt tehtud päring ja ühendus keelatakse; /ws nõuab sisselogimist', async () => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://kuri.example' }, body: '{}' });
    expect(r.status).toBe(403);
    const { cookie } = await call('/api/login', { username: 'laskur1', password: 'salajane123' });
    expect(await ws('')).toBe(401);
    expect(await ws(cookie, 'https://kuri.example')).toBe(401);
    expect(await ws(cookie, base)).toBe('open');
  });

  it('sisselogimine jääb kehtima pärast serveri taaskäivitust', async () => {
    const { cookie } = await call('/api/login', { username: 'laskur1', password: 'salajane123' });
    app.close();
    app = createApp({ dataDir: dir, webDir: join(dir, 'web'), mailer });
    await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(app.http.address() as any).port}`;
    expect((await call('/api/me', undefined, cookie)).data.user.username).toBe('laskur1');
  });

  it('unustatud parool: link läheb ainult registreeritud aadressile, kehtib ühe korra', async () => {
    // ilma avaliku aadressita on taastamine välja lülitatud
    expect((await call('/api/me')).data.mail).toBe(false);
    expect((await call('/api/forgot', { username: 'meil' })).data.error).toBe('noMail');
    process.env.PUBLIC_URL = 'https://mang.example/';
    try {
      expect((await call('/api/me')).data.mail).toBe(true);
      const old = (await call('/api/login', { username: 'meil', password: 'salajane123' })).cookie;
      // olematu konto ja aadressita konto: sama vastus, kirja ei lähe
      for (const username of ['olematu', 'laskur1', 'keegi@naide.ee']) expect((await call('/api/forgot', { username })).data).toEqual({ ok: true });
      expect(mails).toHaveLength(0);
      // kasutajanime ja e-posti järgi
      expect((await call('/api/forgot', { username: 'MEIL' })).data).toEqual({ ok: true });
      expect((await call('/api/forgot', { username: 'Meil@Naide.ee' })).data).toEqual({ ok: true });
      expect(mails.map((m) => m.to)).toEqual(['meil@naide.ee', 'meil@naide.ee']);
      const [t1, t2] = mails.map((m) => m.text.match(/https:\/\/mang\.example\/#setup=([\w-]+)/)![1]);
      expect((await call('/api/setup', { token: t1, password: 'uusparool99' })).data.error).toBe('badLink'); // uuem link asendas selle
      expect((await call('/api/setup', { token: t2, password: 'uusparool99' })).status).toBe(200);
      expect((await call('/api/setup', { token: t2, password: 'veelkord999' })).data.error).toBe('badLink');
      expect((await call('/api/me', undefined, old)).data.user).toBeNull();
      expect((await call('/api/login', { username: 'meil', password: 'uusparool99' })).status).toBe(200);
      // ühele kontole kuni 3 kirja tunnis
      for (let i = 0; i < 3; i++) await call('/api/forgot', { username: 'meil' });
      expect(mails).toHaveLength(3);
    } finally { delete process.env.PUBLIC_URL; }
  });

  it('kirja saatmise käsk saab saaja argumendina ja vigase aadressi korral ei käivitu', async () => {
    const out = join(dir, 'kiri.txt'), sh = join(dir, 'saada.sh');
    writeFileSync(sh, `#!/bin/sh\nprintf '%s\\n' "$@" > "${out}"\ncat >> "${out}"\n`, { mode: 0o755 });
    const m = createMailer(`${sh} -x`);
    expect(await m.send('a@b.ee', 'Pealkiri', 'Tere õhtust')).toBe(true);
    const got = readFileSync(out, 'utf8');
    expect(got.startsWith('-x\n--\na@b.ee\n')).toBe(true);
    expect(Buffer.from(got.split('\n\n')[1], 'base64').toString()).toBe('Tere õhtust');
    expect(await m.send('-oQ@b.ee', 'x', 'x')).toBe(false);
    expect(await m.send('a,b@c.ee', 'x', 'x')).toBe(false);
    expect(createMailer('').enabled).toBe(false);
  });

  it('variant 2: admin loob konto, parool = kasutajanimi, esimesel korral pakub vahetamist', async () => {
    const admin = (await call('/api/login', { username: 'markko@example.com', password: 'omaparool1' })).cookie;
    const add = await call('/api/admin/users', { username: 'jaoylem1' }, admin);
    expect(add.status).toBe(200);
    const first = await call('/api/login', { username: 'jaoylem1', password: 'jaoylem1' });
    expect(first.data.user.pwDefault).toBe(true);
    // jätab samaks -> enam ei küsita
    expect((await call('/api/password/keep', {}, first.cookie)).data.user.pwDefault).toBe(false);
    expect((await call('/api/login', { username: 'jaoylem1', password: 'jaoylem1' })).data.user.pwDefault).toBe(false);
    // admin paneb parooli tagasi vaikimisi väärtusele
    const id = add.data.users.find((u: any) => u.username === 'jaoylem1').id;
    await call(`/api/admin/users/${id}`, { resetPassword: true }, admin, 'PATCH');
    expect((await call('/api/login', { username: 'jaoylem1', password: 'jaoylem1' })).data.user.pwDefault).toBe(true);
  });

  it('parool tagurpidi: sisselogimine õnnestub, kõik teised saavad häire', async () => {
    const watcher = (await call('/api/login', { username: 'meil', password: 'uusparool99' })).cookie;
    // teise kasutaja avatud sündmuste ühendus
    const ctrl = new AbortController();
    const got: string[] = [];
    const r = await fetch(base + '/api/events', { headers: { cookie: watcher }, signal: ctrl.signal });
    const reader = r.body!.getReader();
    const reading = (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; got.push(Buffer.from(value).toString()); } } catch { /* */ } })();
    mails.length = 0;

    const duress = await call('/api/login', { username: 'jaoylem1', password: '1melyoaj' });
    expect(duress.status).toBe(200);
    expect(duress.data.user.username).toBe('jaoylem1');
    await new Promise((res) => setTimeout(res, 100));
    expect(got.join('')).toContain('ANDMEKANAL KOMPROMITEERITUD');
    expect(got.join('')).toContain('jaoylem1');
    // e-kiri läheb kõigile, kellel on aadress, aga mitte häire andjale endale
    expect(mails.some((m) => m.to === 'meil@naide.ee' && m.subject.includes('KOMPROMITEERITUD'))).toBe(true);
    expect((await call('/api/alerts', undefined, watcher)).data.alerts.at(-1).text).toContain('KOMPROMITEERITUD');
    expect((await call('/api/alerts', undefined, duress.cookie)).data.alerts).toHaveLength(0);
    // vale parool ei anna häiret
    expect((await call('/api/login', { username: 'jaoylem1', password: 'midagimuud' })).status).toBe(401);
    ctrl.abort(); await reading;
  });

  it('variant 1: konto kinnitamine e-postiga ja unustatud parool', async () => {
    process.env.PUBLIC_URL = 'https://mang.example';
    const admin = (await call('/api/login', { username: 'markko@example.com', password: 'omaparool1' })).cookie;
    expect((await call('/api/admin/email-verify', { on: true }, admin)).data.emailVerify).toBe(true);
    expect((await call('/api/register', { username: 'uus1', password: 'salajane123' })).data.error).toBe('emailRequired');
    const reg = await call('/api/register', { username: 'uus1', password: 'salajane123', email: 'uus1@naide.ee' });
    expect(reg.data).toEqual({ verify: true });
    expect(reg.cookie).toBe('');
    expect((await call('/api/login', { username: 'uus1', password: 'salajane123' })).data.error).toBe('notVerified');
    await new Promise((r) => setTimeout(r, 20));
    const tok = linkIn('uus1@naide.ee', 'verify');
    expect(tok).not.toBe('');
    const v = await call('/api/verify', { token: tok });
    expect(v.data.user.username).toBe('uus1');
    expect((await call('/api/login', { username: 'uus1', password: 'salajane123' })).status).toBe(200);
    await call('/api/admin/email-verify', { on: false }, admin);

    // unustatud parool: link tuleb e-postiga
    expect((await call('/api/forgot', { username: 'uus1' })).data.ok).toBe(true);
    expect((await call('/api/forgot', { username: 'olematu' })).data.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    const reset = linkIn('uus1@naide.ee', 'setup');
    expect((await call('/api/setup', { token: reset, password: 'uusparool99' })).status).toBe(200);
    expect((await call('/api/login', { username: 'uus1', password: 'uusparool99' })).status).toBe(200);
    delete process.env.PUBLIC_URL;
  });

  it('liiga palju valesid paroole -> ootamine', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await call('/api/login', { username: 'meil', password: 'vale' + i })).status;
    expect(last).toBe(429);
  });
});

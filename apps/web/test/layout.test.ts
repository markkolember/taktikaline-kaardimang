// Kujunduse test päris brauseris: käivitab ajutise mänguserveri, avab menüüd eri ekraanilaiustega
// ja kukub läbi, kui nupud kattuvad või nupu kiri ulatub nupust välja.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');

// Playwright ei ole projekti sõltuvus: kasutame seda, mis arvutis juba on. Kui seda pole, jääb test vahele.
let chromium: any = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* brauserit ei ole */ }
if (!chromium) console.warn('HOIATUS: Playwright puudub, menüüde kujunduse testi EI TEHTUD.');

// Ekraanilaiused: arvuti kahe kõrvuti menüüga, telefon ja väike telefon.
const SIZES = [[1100, 700], [390, 844], [320, 640]] as const;
// Kasutaja seade võib näidata laiemat või suuremat kirja ja menüü võib tulevikus kitsamaks minna.
const STRESS = {
  'tavaline kiri': '',
  'laiem kiri': '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }',
  'suurem kiri': '#left button { font-size: 16px !important; }',
  'kitsam menüü': 'body { --col: 200px !important; }',
};

/** Vaba port, et test ei segaks töötavat mängu. */
const freePort = () => new Promise<number>((ok) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); });
});

describe.skipIf(!chromium)('menüüde kujundus', () => {
  const data = mkdtempSync(join(tmpdir(), 'tkm-kujundus-'));
  const env = { ...process.env, DATA_DIR: join(data, 'andmed'), MAPS_DIR: join(data, 'kaardid') };
  let server: ChildProcess, browser: any, base = '';

  // Ettevalmistus: värske veebileht, ajutine andmebaas ühe adminiga, server ja brauser.
  beforeAll(async () => {
    const run = (args: string[]) => { const r = spawnSync('npm', args, { cwd: root, env, encoding: 'utf8' }); if (r.status) throw new Error(r.stdout + r.stderr); };
    run(['exec', '-w', '@tkm/web', '--', 'vite', 'build']);
    run(['run', 'admin', '--', 'admin', 'test', '--default-password']);
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], { cwd: join(root, 'apps/server'), env: { ...env, PORT: String(port) }, stdio: 'ignore' });
    for (let i = 0; ; i++) {
      if (await fetch(base).then((r) => r.ok, () => false)) break;
      if (i > 60) throw new Error('mänguserver ei käivitunud');
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  }, 120_000);

  afterAll(async () => { await browser?.close();
    if (server && server.exitCode === null) { const gone = new Promise((ok) => server!.once('exit', ok)); server.kill(); await gone; }
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it.each(SIZES)('välja A nupud ja nende kirjad ei kattu, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    await ctx.request.post(`${base}/api/password/keep`, { data: {} });
    // mängu juhil on väljal A kõige rohkem nuppe (kolm)
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })));
    const page = await ctx.newPage();
    await page.goto(base);
    await page.waitForSelector('#left .rs button', { state: 'attached' });

    for (const [name, css] of Object.entries(STRESS)) {
      const style = css ? await page.addStyleTag({ content: css }) : null;
      const found = await page.evaluate(() => {
        const out: string[] = [];
        let seen = 0;
        for (const bar of document.querySelectorAll('#left .rs')) {
          const area = bar.getBoundingClientRect();
          if (!area.width) continue; // suletud menüü
          const buttons = [...bar.querySelectorAll('button')].map((b) => {
            const r = document.createRange(); r.selectNodeContents(b);
            return { name: b.textContent, box: b.getBoundingClientRect(), text: r.getBoundingClientRect() };
          });
          seen += buttons.length;
          buttons.forEach((a, i) => {
            if (a.text.left < a.box.left || a.text.right > a.box.right || a.text.top < a.box.top || a.text.bottom > a.box.bottom) out.push(`kiri „${a.name}“ ulatub nupust välja`);
            if (a.box.left < area.left - 1 || a.box.right > area.right + 1) out.push(`nupp „${a.name}“ ulatub väljast välja`);
            for (const b of buttons.slice(i + 1)) if (a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom) out.push(`nupud „${a.name}“ ja „${b.name}“ kattuvad`);
          });
        }
        return { out, seen };
      });
      expect(found.seen, `${name}: nupud on nähtaval`).toBeGreaterThanOrEqual(3);
      expect(found.out, name).toEqual([]);
      await style?.evaluate((e: Element) => e.remove());
    }
    await ctx.close();
  }, 60_000);
});

// Kujunduse test päris brauseris: käivitab ajutise mänguserveri, avab menüüd eri ekraanilaiustega
// ja kukub läbi, kui nupud kattuvad või nupu kiri ulatub nupust välja. Samas brauseris kontrollitakse ka algseisu kaitset.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { blankTerrain } from './blank';
import { presetPlan } from '../src/presets';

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
    // server salvestab peatudes veel mängud: kaust kustutatakse alles pärast seda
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

  // Markko 2026-12-27: kui algne seadistus on paika pandud, ei tohi seda miski ise üle salvestada.
  it('algseisu kirjutab üle ainult kinnitus: mängu alustamine ja poole vahetus küsivad, uus plaan hoiatab', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
    await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    await ctx.request.post(`${base}/api/password/keep`, { data: {} });
    const plan = { ...presetPlan('defend', blankTerrain()), name: 'Algseis' };
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify(plan));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    const chip = page.locator('#saveNow'), ask = page.locator('dialog:has(.ask)');
    const rename = async (name: string) => { await page.fill('#planName', name); await page.press('#planName', 'Enter'); await page.locator('#planName').blur(); };
    const ops = async () => (await (await ctx.request.get(`${base}/api/ops`)).json()).ops as { id: number; name: string; updated: number }[];
    await chip.waitFor();
    // salvestamise olek mahub ülaribal nuppu ära
    expect(await chip.evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await chip.getAttribute('class')).toContain('none');

    // uus plaan ei viska salvestamata tööd ära ilma küsimata
    await chip.click();
    await page.click('#fNew'); await ask.locator('[data-x]').click();
    expect(await page.inputValue('#planName')).toBe('Algseis');

    // mäng algseisust: salvestatud, muutmisel „muudetud“, ka pärast lehe uuesti laadimist
    await page.click('#fOps'); await page.click('#gmAdd');
    await page.waitForSelector('#saveNow.saved', { state: 'attached' });
    await page.locator('dialog.games [data-x]').click();
    await page.reload(); await page.waitForSelector('#saveNow.saved');
    const first = (await ops())[0];
    await rename('Muudetud'); await page.waitForSelector('#saveNow.dirty');
    await page.reload(); await page.waitForSelector('#saveNow.dirty');

    // poole vahetus ja salvestamise nupp küsivad; „Tagasi“ ei muuda midagi
    await page.locator('#left [data-rp="side"][data-v="b"]').first().click(); await ask.locator('[data-x]').click();
    if (!(await page.locator('#fOpSave').isVisible())) await chip.click();
    await page.click('#fOpSave'); await ask.locator('[data-x]').click();
    expect(await ops()).toEqual([first]);

    // koopia uue nimega jätab algseisu puutumata, ülekirjutamine käib eraldi nupust
    await page.click('#fOpSave'); await ask.locator('[data-ask="copy"]').click(); await page.waitForSelector('#saveNow.saved');
    const two = await ops();
    expect(two.map((o) => o.name).sort()).toEqual(['Algseis', 'Muudetud 2']);
    expect(two.find((o) => o.id === first.id)!.updated).toBe(first.updated);

    // mängu alustamine salvestatud algseisust: serveris ei muutu midagi ja muudatused on pärast mängu mustandis alles
    await rename('Proov'); await page.waitForSelector('#saveNow.dirty');
    await page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await page.locator('#gAI, #gHost').first().click();
    await ask.locator('[data-ask="asis"]').click();
    await page.waitForSelector('#gQuit');
    expect(await ops()).toEqual(two);
    await page.click('#gQuit'); await page.waitForSelector('#saveNow.dirty');
    expect(await page.inputValue('#planName')).toBe('Proov');
    await page.click('#fOpSave'); await ask.locator('[data-ask="over"]').click(); await page.waitForSelector('#saveNow.saved');
    expect((await ops()).map((o) => o.name).sort()).toEqual(['Algseis', 'Proov']);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  it.each([[1100, 700], [390, 844]])('Minu konto: uus kasutajanimi kehtib kohe ja viga ei kustuta sisestatut, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    const name = `nimi${width}`;
    expect((await ctx.request.post(`${base}/api/register`, { data: { username: name, password: 'pikkparool1' } })).ok()).toBe(true);
    const page = await ctx.newPage();
    await page.goto(base);
    await page.click('#gate .mine summary');
    await page.fill('#mName', `mang.${name}@example.com`);
    await page.fill('#mOld', 'vale');
    await page.click('#mSave');
    await page.waitForFunction(() => document.querySelector('#gate .err')?.textContent);
    expect(await page.inputValue('#mName')).toBe(`mang.${name}@example.com`);
    // väljad ja nupp mahuvad kaardile
    expect(await page.evaluate(() => {
      const card = document.querySelector('#gate .card')!.getBoundingClientRect();
      return ['mName', 'mMail', 'mOld', 'mSave'].filter((id) => { const r = document.getElementById(id)!.getBoundingClientRect(); return !r.width || r.left < card.left || r.right > card.right; });
    })).toEqual([]);
    await page.fill('#mOld', 'pikkparool1');
    await page.click('#mSave');
    await page.waitForFunction((n: string) => document.querySelector('#gate h2 + span')?.textContent === n, `mang.${name}@example.com`);
    await ctx.close();
  }, 60_000);

  // Markko 2026-12-27: linnuke avalik või privaatne; teise avaja saab koopia nimega, kasutaja ja ajaga.
  it('avalik plaan avaneb teisele kasutajale tema koopiana', async () => {
    const owner = await browser.newContext(), a = owner.request;
    await a.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    const data = { ...presetPlan('defend', blankTerrain()), name: 'Ühine' };
    const { plan } = await (await a.post(`${base}/api/plans/save`, { data: { name: 'Ühine', data, shared: true } })).json();
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
    expect((await ctx.request.post(`${base}/api/register`, { data: { username: 'teine', password: 'pikkparool1' } })).ok()).toBe(true);
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })));
    const page = await ctx.newPage();
    await page.goto(base);
    await page.click('#saveNow'); await page.click('#fSrvList'); await page.click('[data-pp]');
    await page.waitForSelector('#saveNow.saved');
    expect(await page.inputValue('#planName')).toMatch(/^Ühine teine \d{8} \d{4}$/);
    expect(await page.locator('#fShared').isChecked()).toBe(false);
    // linnuke teeb avatud plaani avalikuks ja jääb alles ka pärast uuesti laadimist
    await page.click('#fShared'); await expect.poll(async () => (await (await a.get(`${base}/api/plans`)).json()).publics.length).toBe(1);
    await page.waitForFunction(() => localStorage.getItem('tkm-plan-shared') === '1');
    await page.reload(); await page.click('#saveNow');
    expect(await page.locator('#fShared').isChecked()).toBe(true);
    expect((await (await a.get(`${base}/api/plans`)).json()).plans.find((p: { id: number }) => p.id === plan.id)).toEqual(plan);
    await owner.close(); await ctx.close();
  }, 60_000);
});

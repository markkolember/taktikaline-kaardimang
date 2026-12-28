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
    await page.click('#gStart'); await page.click('#ngGo');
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

  // Markko 2026-12-27: mustand salvestub ise serverisse, viimased 10 seisu jäävad alles ja töö ei lähe kaduma.
  it('mustand on serveris: avaneb teises arvutis, vastuolu küsib, varasem seis tuleb tagasi', async () => {
    const open = async (user: string, fresh: boolean, plan?: object) => {
      const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
      await enter(ctx, user, fresh);
      await ctx.addInitScript((p: string | null) => {
        if (localStorage.getItem('tkm-role')) return;
        localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
        if (p) localStorage.setItem('tkm-plan', p);
      }, plan ? JSON.stringify(plan) : null);
      const page = await ctx.newPage();
      page.on('pageerror', (e: Error) => errors.push(e.message));
      await page.goto(base);
      return { ctx, page };
    };
    const enter = async (ctx: any, user: string, fresh: boolean) => expect((await ctx.request.post(`${base}/api/${fresh ? 'register' : 'login'}`, { data: { username: user, password: 'pikkparool1' } })).ok()).toBe(true);
    const errors: string[] = [], pick = 'dialog:has(.ask)';
    const rename = async (page: any, name: string) => { await page.fill('#planName', name); await page.press('#planName', 'Enter'); await page.locator('#planName').blur(); };
    const a = await open('kolmas', true, { ...presetPlan('defend', blankTerrain()), name: 'Kaitse' });
    const draft = async () => (await (await a.ctx.request.get(`${base}/api/draft`)).json()).draft?.data;
    const states = async () => (await (await a.ctx.request.get(`${base}/api/draft/states`)).json()).states.map((s: { name: string }) => s.name) as string[];
    const name = (page: any) => expect.poll(() => page.inputValue('#planName'), { timeout: 8000 });
    await expect.poll(async () => (await draft())?.name, { timeout: 12_000 }).toBe('Kaitse');
    const count = (await draft()).features.length, terrain = (await draft()).area;
    await rename(a.page, 'Esimene'); await expect.poll(async () => (await draft()).name, { timeout: 12_000 }).toBe('Esimene');
    expect((await draft()).area).toEqual(terrain);
    // olek mahub ülaribal nuppu ära
    await a.page.waitForFunction(() => /\d\d:\d\d/.test(document.querySelector('#saveNow')!.textContent!));
    expect(await a.page.locator('#saveNow').evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth)).toBe(true);

    // teine arvuti: sama mustand; mõlemas muudetud mustandi kohta küsitakse ja valimata jäänu läheb varasemate seisude hulka
    const b = await open('kolmas', false);
    await name(b.page).toBe('Esimene');
    await rename(b.page, 'Teises arvutis'); await expect.poll(async () => (await draft()).name, { timeout: 12_000 }).toBe('Teises arvutis');
    await rename(a.page, 'Siin arvutis');
    await a.page.locator(`${pick} [data-x]`).click();
    expect((await draft()).name).toBe('Teises arvutis');
    expect(await a.page.inputValue('#planName')).toBe('Siin arvutis');
    await a.page.click('#saveNow'); await a.page.locator('[data-drpick]').first().click();
    await a.page.locator(`${pick} [data-ask="server"]`).click();
    await name(a.page).toBe('Teises arvutis');
    expect(await states()).toContain('Siin arvutis');

    // varasema seisu avamine ei kaota praegust
    await a.page.click('#fStates');
    await a.page.locator('dialog tr', { hasText: 'Siin arvutis' }).locator('[data-ds]').click();
    await name(a.page).toBe('Siin arvutis');
    await expect.poll(states).toContain('Teises arvutis');

    // ühenduseta töö jõuab serverisse, kui ühendus taastub; uus plaan jätab eelmise seisu alles
    await a.ctx.setOffline(true); await rename(a.page, 'Ühenduseta'); await a.page.waitForTimeout(3500);
    expect(await a.page.locator('#saveNow').textContent()).not.toMatch(/\d\d:\d\d/);
    await a.ctx.setOffline(false); await expect.poll(async () => (await draft()).name, { timeout: 20_000 }).toBe('Ühenduseta');
    await a.page.click('#fNew'); await a.page.locator(`${pick} [data-ask="drop"]`).click();
    await expect.poll(states, { timeout: 12_000 }).toContain('Ühenduseta');

    // sama brauser, teine kasutaja: eelmise mustandit ta ei näe ja eelmisele jääb see alles
    await rename(a.page, 'Kolmanda oma');
    await enter(a.ctx, 'neljas', true); await a.page.reload();
    await name(a.page).not.toBe('Kolmanda oma');
    await enter(a.ctx, 'kolmas', false); await a.page.reload();
    await name(a.page).toBe('Kolmanda oma');
    expect(count).toBeGreaterThan(0); expect(errors).toEqual([]);
    await a.ctx.close(); await b.ctx.close();
  }, 120_000);

  // Markko 2026-12-27: mäng algab ühest aknast (nimi, tähtaeg, avalik või privaatne, plaan, struktuur) ja kood on nähtaval.
  it.each([[1400, 850], [390, 844]])('„Alusta mängu“ aken ja koodiga liitumine, ekraan %i x %i', async (width, height) => {
    const errors: string[] = [], plan = { ...presetPlan('defend', blankTerrain()), name: `Kaitse ${width}` };
    const open = async (user: string, side: 'b' | 'r', hash = '', p?: object) => {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      // admin loob kontod: ise registreerida saab ühelt aadressilt tunnis ainult viis
      await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
      expect((await ctx.request.post(`${base}/api/admin/users`, { data: { username: user } })).ok()).toBe(true);
      await ctx.request.post(`${base}/api/login`, { data: { username: user, password: user } });
      await ctx.request.post(`${base}/api/password/keep`, { data: {} });
      await ctx.addInitScript(([s, p]: [string, string | null]) => {
        if (localStorage.getItem('tkm-role')) return;
        localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: s, node: s }));
        if (p) localStorage.setItem('tkm-plan', p);
      }, [side, p ? JSON.stringify(p) : null]);
      const page = await ctx.newPage();
      page.on('pageerror', (e: Error) => errors.push(e.message));
      await page.goto(base + hash);
      return { ctx, page };
    };
    // teise kasutaja avalik plaan on loendis looja nimega ja looja saab peita
    const c = await open(`looja${width}`, 'b');
    await c.ctx.request.post(`${base}/api/plans/save`, { data: { name: `Teise plaan ${width}`, data: plan, shared: true } });
    const a = await open(`ann${width}`, 'b', '', plan), dlg = a.page.locator('dialog.newgame');
    await a.page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await a.page.click('#gStart');
    expect(await dlg.locator('.ng-h').allTextContents()).toEqual(['1Mäng', '2Plaan', '3Struktuuriüksused', '4Mängijad']);
    // aken ega ükski selle rida ei ulatu üle ääre
    await dlg.locator('#ngPlans summary').click(); await dlg.locator('#ngStrs summary').click();
    expect(await dlg.evaluate((d: HTMLElement) => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth)).toBe(true);
    const row = dlg.locator('#ngPlans tr', { hasText: `Teise plaan ${width}` }), maker = dlg.locator(`#ngPlans [data-maker="looja${width}"]`);
    await row.waitFor(); await maker.uncheck(); await expect.poll(() => row.count()).toBe(0);
    await maker.check(); await row.waitFor();
    // selgitus avaneb akna peal
    await dlg.locator('h2 [data-info]').click(); expect(await dlg.locator('.infopop').isVisible()).toBe(true); await dlg.locator('h2 [data-info]').click();

    await dlg.locator('#ngName').fill(`Reede ${width}`); await dlg.locator('[data-ngpub="1"]').click(); await dlg.locator('[data-pm="hh"]').click();
    expect(await dlg.locator('#ngName').inputValue()).toBe(`Reede ${width}`);
    expect(await dlg.locator('#ngSave').isChecked()).toBe(true);
    await dlg.locator('#ngGo').click();
    const code = (await a.page.locator('dialog.codebox .code').textContent())!;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const link = await a.page.locator('dialog.codebox [data-copy*="#join="]').getAttribute('data-copy');
    // plaan jäi nimega alles, mängu nimi seda ei muutnud
    const mine = (await (await a.ctx.request.get(`${base}/api/plans`)).json()).plans;
    expect(mine.map((p: { name: string }) => p.name)).toEqual([`Kaitse ${width}`]);

    // teine mängija avab lingi, kinnitab poole ja on mängus
    const b = await open(`bob${width}`, 'r', link!.slice(link!.indexOf('#')));
    await b.page.locator('dialog [data-ask="go"]').click();
    await b.page.waitForSelector('#gQuit', { state: 'attached' });
    expect(await b.page.locator('#rb_players .code').textContent()).toBe(code);
    // kolmas näeb avalikku mängu loendis ja lahter „Liitu koodiga“ on kohe olemas
    await c.page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await c.page.locator('.ng-game', { hasText: `Reede ${width}` }).waitFor();
    expect(await c.page.locator('#gCode').isVisible()).toBe(true);

    // ilma kontota: sisselogimise lehel „Liitu koodiga“, siis pool ja struktuuriüksus. Samas brauseris olev mustand jääb puutumata
    const g = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await g.addInitScript((p: string) => { if (!localStorage.getItem('tkm-plan')) localStorage.setItem('tkm-plan', p); }, JSON.stringify({ ...plan, name: 'Kellegi mustand' }));
    const guest = await g.newPage();
    guest.on('pageerror', (e: Error) => errors.push(e.message));
    await guest.goto(base); await guest.click('#aCode');
    expect(await guest.locator('#gate .card').evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('.tabs2 button')].every((b) => b.scrollWidth <= b.clientWidth))).toBe(true);
    expect(await guest.locator('#gate .how li').count()).toBe(4);
    await guest.fill('#cCode', code.toLowerCase()); await guest.fill('#cName', 'Mari'); await guest.click('#codeForm [type="submit"]');
    await guest.click('#gate [data-side="r"]'); await guest.locator('#gate [data-node]').nth(1).click(); await guest.click('#lGo');
    await guest.waitForSelector('#gQuit', { state: 'attached' });
    expect(await guest.locator('#rb_players .code').textContent()).toBe(code);
    expect(await guest.locator('#gQuit').textContent()).toBe('Lahku mängust');
    expect(await guest.locator('#rb_games, #rb_templates, #rb_replay, #saveNow').count()).toBe(0);
    // uuesti laadides on külaline kohe samas mängus, lahkudes sisselogimise lehel
    await guest.reload(); await guest.waitForSelector('#gQuit', { state: 'attached' });
    await guest.evaluate(() => (document.querySelector('#gQuit') as HTMLElement).click());
    await guest.waitForSelector('#aCode');
    expect(await guest.evaluate(() => [JSON.parse(localStorage.getItem('tkm-plan')!).name, localStorage.getItem('tkm-role')])).toEqual(['Kellegi mustand', null]);
    await g.close();
    expect(errors).toEqual([]);
    await Promise.all([a, b, c].map((x) => x.ctx.close()));
  }, 90_000);

  /** Uus konto oma brauseriaknas, et teise testi mustand ette ei tuleks. */
  const fresh = async (user: string, width: number, height: number, admin = false) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    if (admin) expect(spawnSync('npm', ['run', 'admin', '--', 'admin', user, '--default-password'], { cwd: root, env }).status).toBe(0);
    else expect((await ctx.request.post(`${base}/api/admin/users`, { data: { username: user } })).ok()).toBe(true);
    expect((await ctx.request.post(`${base}/api/login`, { data: { username: user, password: user } })).ok()).toBe(true);
    await ctx.request.post(`${base}/api/password/keep`, { data: {} });
    ctx.setDefaultTimeout(8000);
    return ctx;
  };

  // Markko 2026-12-28: punasena mängides olid vastase oletatavad löögid punased ja oma pealööki ei leidnud üles.
  // Oma löök on oma poole värvi ja vastase oma vastase värvi: nuppudel, joonistades ja kaardil, mõlemal poolel peegelpildis.
  it.each([['b', 'side'], ['r', 'side'], ['r', 'admin']] as const)('oma ja vastase löögid on eraldi ja õiget värvi: pool %s, roll %s', async (side, kind) => {
    const foe = side === 'b' ? 'r' : 'b', errors: string[] = [];
    const ctx = await fresh(`look-${side}-${kind}`, 1500, 900, kind === 'admin');
    // vanas plaanis on nool ilma hinnangu märketa: see peab avanema muutmata kujul
    const plan = { ...presetPlan('defend', blankTerrain()), name: `Löögid ${side} ${kind}` };
    const old = { id: 'vana', kind: 'graphic', layer: plan.layers[0].id, gtype: 'axis', color: side, label: 'Vana', coords: [[25.01, 58.51], [25.02, 58.515]] };
    await ctx.addInitScript(([r, p]: [string, string]) => { localStorage.setItem('tkm-role', r); localStorage.setItem('tkm-plan', p); },
      [JSON.stringify(kind === 'admin' ? { kind } : { kind, side, node: side }), JSON.stringify({ ...plan, features: [...plan.features, old] })]);
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    const own = page.locator('#quick [role="group"][aria-label="Minu löögid"]'), est = page.locator('#quick [role="group"][aria-label="VA löögid, oletatav"]');
    await own.waitFor();
    // mängu juht valib poole samal ribal; mängija näeb ainult oma poolt
    if (kind === 'admin') await page.click(`#quick [data-qs="${side}"]`); else expect(await page.locator('#quick [data-qs]').count()).toBe(0);
    await page.locator(`#quick .as-${side}.on`).waitFor();
    const last = () => page.evaluate(() => { const f = (window as any).tkm.store.plan.features.at(-1); return [f.gtype, f.color, f.est ?? null]; });
    expect(await page.evaluate(() => { const f = (window as any).tkm.store.plan.features.find((x: any) => x.id === 'vana'); return [f.color, f.est ?? null]; })).toEqual([side, null]);

    expect((await own.locator('button').allTextContents()).slice(0, 3)).toEqual(['Minu pealöök', 'Minu kõrvallöök', 'Minu varulöök']);
    expect(await est.locator('button').allTextContents()).toEqual(['VA pealöök', 'VA kõrvallöök', 'VA varulöök']);
    const tint = (g: any) => g.locator('button').evaluateAll((l: Element[]) => [...new Set(l.map((b) => { const [r, , bl] = getComputedStyle(b).borderColor.match(/\d+/g)!.map(Number), [r2, , bl2] = getComputedStyle(b.querySelector('svg')!).stroke.match(/\d+/g)!.map(Number); return (r > bl ? 'r' : 'b') + (r2 > bl2 ? 'r' : 'b'); }))]);
    expect(await tint(own)).toEqual([side + side]);
    expect(await tint(est)).toEqual([foe + foe]);
    // sama reegel menüüdel „Omad kaardil“ ja „VA kaardil“
    const edge = (id: string) => page.locator(`#mapshow .msh.${id}`).evaluate((e: Element) => { const [r, , b] = getComputedStyle(e).borderLeftColor.match(/\d+/g)!.map(Number); return r > b ? 'r' : 'b'; });
    if (kind === 'side') expect([await edge('showF'), await edge('showH')]).toEqual([side, foe]);

    // joonistades: punktid ja valmis nool
    const box = (await page.locator('#map').boundingBox())!;
    const draw = async (y: number, color: string) => {
      const x = box.x + box.width / 2;
      await page.mouse.click(x - 60, box.y + y);
      expect(await page.evaluate(() => (window as any).tkm.map.getSource('draft').serialize().data.features[0]?.properties.color)).toBe(color);
      await page.waitForTimeout(400); await page.mouse.dblclick(x + 60, box.y + y - 30);
      await page.waitForTimeout(100);
    };
    await page.waitForFunction(() => (window as any).tkm.map.getSource('draft'));
    await own.locator('[data-qg="axis"]').click(); await draw(330, side === 'b' ? '#1d6fe0' : '#e0261d');
    expect(await last()).toEqual(['axis', side, null]);
    expect(await page.locator('#unitMenu header b').textContent()).toBe('Minu pealöök');
    await est.locator('[data-qf="axis"]').click(); await draw(430, foe === 'b' ? '#5ba8ff' : '#ff6f66');
    expect(await last()).toEqual(['axis', foe, side]);
    expect(await page.locator('#unitMenu header b').textContent()).toBe('VA pealöök');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);

  // Markko 2026-12-28: klõps ribal vahetab ringiga ainult kiri, üks rida, kaks rida; tegevusnupp olekut ei vaheta.
  it.each([[1400, 850], [390, 844], [320, 640]])('riba „Lahingutoimingud“ käib klõpsuga ringi ega kata Timeline’i, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`riba${width}`, width, height), errors: string[] = [];
    await ctx.addInitScript((p: string) => { if (localStorage.getItem('tkm-role')) return; localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'r', node: 'r' })); localStorage.setItem('tkm-plan', p); },
      JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Riba' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    const title = page.locator('#quick .handle');
    await title.waitFor();
    // telefonis on käsu menüü alguses kaardi ja riba peal
    const drawer = async () => { if (width <= 900 && !(await page.evaluate(() => document.body.classList.contains('hide-left')))) await page.locator('.handle.left').click(); };
    await drawer();
    const look = () => page.evaluate(() => {
      const q = document.querySelector('#quick')!, shut = q.classList.contains('shut'), box = q.getBoundingClientRect(), tl = document.querySelector('#timeline')!.getBoundingClientRect(), h = q.querySelector('.handle')!.getBoundingClientRect();
      const rows = [...q.querySelectorAll('.qrow')].map((r) => r.getBoundingClientRect());
      const bad: string[] = [];
      if (tl.height && box.bottom > tl.top + 1) bad.push('riba katab Timeline’i');
      if (h.left < 0 || h.right > innerWidth) bad.push('kiri ulatub ekraanist välja');
      if (box.bottom > innerHeight + 1) bad.push('riba ulatub ekraanist välja');
      if (rows[1] && rows[1].top < rows[0].bottom - 1) bad.push('read kattuvad');
      if (!shut) for (const b of q.querySelectorAll('.qrow button')) { const x = b.getBoundingClientRect(), r = b.closest('.qrow')!.getBoundingClientRect(); if (x.bottom > r.bottom + 1 || x.top < r.top) bad.push(`nupp ${b.textContent} ei mahu ritta`); }
      return { rows: shut ? 0 : rows.length, buttons: q.querySelectorAll('.qrow button').length, bad };
    });
    const one = await look();
    expect(one).toMatchObject({ rows: 1, bad: [] });
    // tegevusnupp teeb oma töö ja read jäävad
    await page.locator('#quick [data-qf="axis"]').click();
    expect((await look()).rows).toBe(1);
    await title.click();
    expect(await look()).toEqual({ rows: 2, buttons: one.buttons, bad: [] });
    const inRow = (n: number, sel: string) => page.locator('#quick .qrow').nth(n).locator(sel).count();
    expect([await inRow(0, '[data-qg="axis"]'), await inRow(0, '[data-qf="axis"]'), await inRow(1, '[data-qg="phase"]'), await inRow(1, '[data-qg="axis"]')]).toEqual([1, 1, 1, 0]);
    // olek jääb meelde
    await page.waitForTimeout(300); await page.reload(); await title.waitFor(); await drawer();
    expect((await look()).rows).toBe(2);
    // klõps riba tühjal kohal (rühma pealkirjal) teeb sama mis kiri; keelatud nupp ei tee midagi
    await page.locator('#quick .qrow button:disabled').first().click({ force: true });
    expect((await look()).rows).toBe(2);
    await page.locator('#quick .qg small').first().click();
    expect(await look()).toMatchObject({ rows: 0, bad: [] });
    await title.click();
    expect((await look()).rows).toBe(1);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
});

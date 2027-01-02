// Kujunduse test päris brauseris: käivitab ajutise mänguserveri, avab menüüd eri ekraanilaiustega
// ja kukub läbi, kui nupud kattuvad või nupu kiri ulatub nupust välja. Samas brauseris kontrollitakse ka algseisu kaitset.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { blankTerrain, landscape } from './blank';
import { presetPlan } from '../src/presets';
import { emptyBrief } from '@tkm/engine';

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

  /** Testi oma kasutaja (vaikimisi admin). Admin loob konto, sest ise registreerida saab ühelt aadressilt tunnis ainult viis. Ühise kasutaja mustand serveris tooks teiste testide järel ette küsimuse, kumma mustandiga jätkata. */
  const ownAdmin = async (ctx: any, name: string) => {
    const r = ctx.request, login = (u: string) => r.post(`${base}/api/login`, { data: { username: u, password: u } });
    await login('test');
    const { users } = await (await r.post(`${base}/api/admin/users`, { data: { username: name } })).json();
    await r.patch(`${base}/api/admin/users/${users.find((u: { username: string }) => u.username === name).id}`, { data: { admin: true } });
    await login(name);
    await r.post(`${base}/api/password/keep`, { data: {} });
  };

  /** Ülariba vead: küsimärk või väljad kattuvad või riba lõpp ei ole kättesaadav. */
  const topbar = (page: any) => page.evaluate(() => {
    const top = document.querySelector('#top')!, q = document.querySelector('#helpBtn')!.getBoundingClientRect(), box = top.getBoundingClientRect(), out: string[] = [];
    if (q.left < box.right - 1) out.push('küsimärk katab ülariba');
    if (q.right > innerWidth || q.left < 0 || q.width < 34) out.push('küsimärk ei ole tervenisti näha');
    const items = [...top.children].map((e) => ({ id: e.id || e.className, r: e.getBoundingClientRect() })).filter((x) => x.r.width);
    items.forEach((a, i) => { for (const b of items.slice(i + 1)) if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1) out.push(`„${a.id}“ ja „${b.id}“ kattuvad`); });
    for (const l of top.querySelectorAll('label')) if (l.scrollWidth > l.clientWidth) out.push(`silt „${l.textContent}“ ei mahu ära`);
    top.scrollLeft = 1e5; // ka viimane väli peab olema kättesaadav
    if (items.length && [...top.children].at(-1)!.getBoundingClientRect().right > box.right + 1) out.push('ülariba lõpp ei ole kättesaadav');
    top.scrollLeft = 0;
    return out;
  });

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

  // Markko 2027-01-01: igal väljal on i. Märk ei tohi katta nuppu, välja teksti ega nime, ka telefonis.
  it.each([[1400, 900], [390, 844]])('igal nähtaval väljal on i-selgitus ja see ei kata midagi, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), errors: string[] = [], seen = new Set<string>();
    ctx.setDefaultTimeout(8000);
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], tri = [mid, [mid[0] + 0.002, mid[1]], [mid[0] + 0.002, mid[1] + 0.002]];
    const unit = (id: string, more: object) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff: 'F', echelon: 'B', hq: false, pos: mid, designation: id, higher: '', info: '', roster: ['sl', 'rifle'], route: [], roe: 'hold', ...more });
    const line = (id: string, gtype: string) => ({ id, kind: 'graphic', layer: 'l', gtype, color: 'b', up: true, label: id, coords: tri });
    const brief = { ...emptyBrief(), timeline: [{ id: 't', start: 600, end: 660, text: 'Algus', who: '1. jagu', indirect: false }], drones: [{ id: 'd', kind: 'fpv', task: '', pos: '', channel: '', time: '', line: '', notify: '', about: '', freq: '', stream: '', alt: '' }],
      fires: ['time', 'enemy'].map((kind) => ({ id: kind, name: kind, unit: '', to: [0, 0], shell: 'smoke', rounds: 2, trigger: kind === 'time' ? { kind, at: 10 } : { kind, r: 200 }, what: '', why: '', end: '' })) };
    await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } }); await ctx.request.post(`${base}/api/password/keep`, { data: {} });
    await ownAdmin(ctx, `margid${width}`);
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Selgitused', weatherMode: 'fixed', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', briefs: { ab: brief, b: brief }, tom: { ...base0.tom, on: true },
      features: [unit('sinine', {}), unit('oletus', { aff: 'H', est: 'b', pos: tri[1] }), line('ALA', 'area'), line('PIIR', 'boundary'), line('JOON', 'phase')] }));
    const look = async (page: any, name: string) => {
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => {
        const out: string[] = [], rect = (x: Element | Range) => x.getBoundingClientRect(), hit = (a: DOMRect, b: DOMRect) => b.width > 0 && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        // keritav loend ja kinnitatud alumine rida on eri kihid: kerimisel võib sisu rea alla minna
        const layer = (x: Element | null) => { for (; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.position === 'sticky' || /auto|scroll/.test(c.overflowY)) break; } return x; };
        const all = [...document.querySelectorAll<HTMLElement>('.info[data-auto], .zoompop .info')].filter((i) => i.getClientRects().length);
        for (const i of all) {
          const a = rect(i), over = i.classList.contains('over') ? i.nextElementSibling : null, near = i.closest('label, .row, .two, .card, .chips, tr, .acts, .kitrow, h3, h4, .zh')?.parentElement ?? i.parentElement!, mine = layer(i);
          for (const x of near.querySelectorAll<HTMLElement>('button, input, select, textarea, .info')) if (x !== i && x !== over && hit(a, rect(x)) && layer(x) === mine && x.checkVisibility()) out.push(`i „${i.dataset.head}“ katab: ${x.outerHTML.slice(0, 80)}`);
          if (over) { const b = rect(over); if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || parseFloat(getComputedStyle(over).paddingRight) < b.right - a.left) out.push(`i „${i.dataset.head}“ ei ole välja vabas servas`); }
          const walk = document.createTreeWalker(near, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeValue!.trim() && !i.contains(n) && !n.parentElement!.closest('option') && layer(n.parentElement) === mine && n.parentElement!.checkVisibility()) { const q = document.createRange(); q.selectNodeContents(n); if ([...q.getClientRects()].some((b) => hit(a, b))) out.push(`i „${i.dataset.head}“ katab kirja „${n.nodeValue!.trim().slice(0, 40)}“`); }
          if (a.width < 14 || a.height < 14) out.push(`i „${i.dataset.head}“ on kokku surutud`);
        }
        return { out, missing: (window as any).tkmNoInfo() as string[], keys: all.map((i) => i.dataset.info!) };
      });
      expect.soft(r.missing, `${name}: i puudub`).toEqual([]); expect.soft(r.out, name).toEqual([]);
      for (const k of r.keys) seen.add(k);
      if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/i-${name}-${width}.png` });
    };
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    const go = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await page.goto(base); await page.waitForSelector('.lcol .lbody', { state: 'attached' }); await page.waitForTimeout(800);
    for (let i = 0; i < 120 && await page.evaluate(() => { const b = document.querySelector<HTMLElement>('.lcol.c-b [data-sec][aria-expanded="false"], #right [data-sec][aria-expanded="false"]'); b?.click(); return !!b; }); i++) await page.waitForTimeout(20);
    await look(page, 'menuud');
    if (process.env.PILT && width > 1000) for (const s of ['ord', 'own', 'env', 'foe', 'time', 'fire', 'pos']) { await page.locator(`.c-b [data-s="${s}"]`).first().evaluate((e: HTMLElement) => e.scrollIntoView()); await page.screenshot({ path: `${process.env.PILT}/i-vasak-${s}.png` }); }
    if (process.env.PILT && width > 1000) for (const s of ['players', 'games', 'templates', 'layers', 'area', 'rules', 'tomset', 'config']) { await page.locator(`#right [data-s="${s}"]`).first().evaluate((e: HTMLElement) => e.scrollIntoView()); await page.screenshot({ path: `${process.env.PILT}/i-parem-${s}.png` }); }
    // i avab selgituse ega muuda välja enda väärtust; teksti keskel kirjutades jääb väli samaks
    const was = await page.isChecked('#gFriendly');
    await page.locator('label:has(#gFriendly) .info').evaluate((e: HTMLElement) => e.click());
    expect(await page.locator('.infopop').textContent()).toContain('ootavad nad käsku'); expect(await page.isChecked('#gFriendly')).toBe(was);
    await page.keyboard.press('Escape');
    for (const s of ['fires', 'drones']) { await go(`[data-sheet="${s}"]`); await look(page, s); }
    await go('#sheet [data-close]');
    // valitud märk ja joonis, tingmärkide aken, kihid, suum
    for (const id of ['sinine', 'oletus', 'ALA']) { await page.evaluate((f: string) => { const b = document.querySelector<HTMLElement>('#left [data-upgo]')!; b.dataset.upgo = f; b.click(); }, id); await look(page, `valitud-${id}`); }
    await go('.zoomlevel > button'); await look(page, 'suum'); await go('.zoomlevel > button');
    const layers = '.layerpick:not(.placefind) > button'; await go(layers); await look(page, 'kihid'); await go(layers);
    await go('[data-ms="showF"]'); await look(page, 'omad');
    // aknad
    for (const [sel, name] of [['#gStart', 'uus-mang'], ['#fOps', 'mangud'], ['#fSrvList', 'plaanid']]) {
      await go(sel); await page.waitForSelector('dialog[open]');
      if (name === 'uus-mang') await go('[data-pm="ah"]');
      await page.evaluate(() => document.querySelectorAll('dialog details').forEach((d) => d.setAttribute('open', ''))); await look(page, name);
      await page.evaluate(() => document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close()));
    }
    // haldus ja taktikalehed
    const hal = await ctx.newPage(); hal.on('pageerror', (e: Error) => errors.push(e.message));
    await hal.goto(`${base}/haldus.html`); await hal.click('[data-hs="r"]'); await hal.locator('[data-p="key:motor"].on').waitFor();
    for (const x of ['str', 'arms', 'tac']) { await hal.click(`[data-t="${x}"]`); await look(hal, `haldus-${x}`); }
    await hal.click('[data-do="sheets"]'); await hal.waitForSelector('#tac_march'); await look(hal, 'kolonn');
    await hal.click('dialog [data-t="battle"]'); await look(hal, 'rivi'); await hal.click('dialog [data-t="march"]'); await look(hal, 'kolonn2');
    // lahing ja mängu juhi vaade
    await go('#gStart'); await page.waitForSelector('#ngGo'); await go('[data-pm="aa"]'); await look(page, 'arvutid');
    // sisselogimine, koodiga liitumine ja admini aken
    const out = await browser.newContext({ viewport: { width, height } }), gate = await out.newPage(); await gate.goto(base); await gate.waitForSelector('#aUser'); await look(gate, 'sisse'); await out.close();
    const first = await ctx.newPage(); await first.addInitScript(() => localStorage.removeItem('tkm-role')); await first.goto(base);
    await first.waitForSelector('#gate [data-side="admin"]'); await look(first, 'pool'); await first.click('#gate [data-side="admin"]'); await first.waitForSelector('#lrnOn'); await look(first, 'admin');
    expect(seen.size).toBeGreaterThan(90);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

  // Markko 2026-12-28: lihtne mängujuhend küsimärgi taga ülaservas. Küsimärk ei tohi ülariba nuppe katta ja „Näita“ peab õige koha päriselt nähtavale tooma.
  it.each([[1500, 900], [1100, 700], [950, 700], [390, 844], [320, 640]])('mängujuhend: küsimärk ei kata midagi ja „Näita“ avab õige koha, ekraan %i x %i', async (width, height) => {
    const errors: string[] = [];
    /** Vajutab läbi kõik „Näita“ nupud; iga koht peab olema ekraanil näha, mitte ainult lehel olemas. */
    const walk = async (page: any, ids: string[]) => {
      expect(await topbar(page)).toEqual([]);
      await page.click('#helpBtn');
      const dlg = page.locator('dialog.guide');
      expect(await dlg.evaluate((d: HTMLElement) => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth)).toBe(true);
      expect(await dlg.locator('[data-show]').evaluateAll((l: HTMLElement[]) => l.map((b) => b.dataset.show))).toEqual(ids);
      await dlg.locator('[data-x]').click();
      for (const id of ids) {
        await page.click('#helpBtn'); await dlg.locator(`[data-show="${id}"]`).click();
        await expect.poll(() => dlg.count()).toBe(0);
        await page.waitForSelector('#spot', { state: 'attached' });
        const seen = () => page.evaluate(() => {
          const el = [...document.querySelectorAll<HTMLElement>(document.querySelector('#spot')!.textContent!.split('{')[0])].find((x) => x.offsetParent);
          if (!el) return 'puudub';
          const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 14));
          return hit && el.contains(hit) ? 'näha' : `kaetud: ${hit?.id || hit?.className}`;
        });
        await expect.poll(seen, { message: `samm ${id}`, timeout: 2000 }).toBe('näha');
      }
    };
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, `juhend${width}`);
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Juhend' }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#saveNow', { state: 'attached' });
    await walk(page, ['side', 'area', 'units', 'pick', 'order', 'save', 'start', 'review']);

    // mängu ajal on enne mängu tehtavate sammude asemel selgitus ja lahingu samm on esile tõstetud
    await page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await page.locator('#gStart.on').evaluate((e: HTMLElement) => e.click());
    await page.locator('[data-pm="hh"]').click(); await page.click('#ngGo');
    const code = (await page.locator('dialog.codebox .code').textContent())!;
    await page.locator('dialog.codebox [data-x]').click(); await page.waitForSelector('#gQuit', { state: 'attached' });
    await walk(page, ['side', 'pick', 'order', 'battle']);
    await page.click('#helpBtn');
    expect(await page.locator('dialog.guide li.now').getAttribute('data-step')).toBe('battle');

    // koodiga liitunud külaline: ainult tema sammud
    const g = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), guest = await g.newPage();
    guest.on('pageerror', (e: Error) => errors.push(e.message));
    await guest.goto(base); await guest.click('#aCode');
    await guest.fill('#cCode', code); await guest.fill('#cName', `Mari ${width}`); await guest.click('#codeForm [type="submit"]');
    await guest.click('#gate [data-side="r"]'); await guest.locator('#gate [data-node]').nth(1).click(); await guest.click('#lGo');
    await guest.waitForSelector('#gQuit', { state: 'attached' });
    await walk(guest, ['side', 'order', 'pick', 'battle', 'log', 'leave']);
    expect(errors).toEqual([]);
    await g.close(); await ctx.close();
  }, 90_000);

  // Markko 2026-12-28: ülal oli kogu planeerimise aja „Lahingu algus“ ja seisev kellaaeg. Peab olema 15 min, siis 30 min tagasilugemine,
  // üle aja punane, lahingus kulunud aeg ja mängu kellaaeg.
  it.each([[1500, 900], [1100, 700], [950, 700], [390, 844], [320, 640]])('ülariba kell: planeerimise etapid, üle läinud aeg ja lahing, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, `kell${width}`);
    await ctx.addInitScript((p: string) => {
      // vana valik „kohalik aeg“ ei tohi tagasilugemist ära peita
      localStorage.setItem('tkm-clock', 'real');
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Kell' }));
    const page = await ctx.newPage(), errors: string[] = []; page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#saveNow', { state: 'attached' });
    const clock = page.locator('#clockBtn'), text = () => clock.textContent() as Promise<string>;
    /** Kell on ilma kerimata tervenisti näha, kiri mahub nuppu ja ülaribal ei kattu midagi. */
    const fits = async () => {
      expect(await topbar(page)).toEqual([]);
      expect(await clock.evaluate((e: HTMLElement) => { const r = e.getBoundingClientRect(), q = document.querySelector('#top')!.getBoundingClientRect(); return r.left >= q.left && r.right <= q.right && e.scrollWidth <= e.clientWidth; })).toBe(true);
    };
    expect(await text()).toBe('1. Esmane lahtimõtestamine 15:00');
    await fits();

    await page.locator('#clockCtl [data-clk="go"]').click();
    await expect.poll(text, { timeout: 8000 }).toMatch(/^1\. Esmane lahtimõtestamine 14:5[0-7]$/);
    await fits();
    await page.reload(); await page.waitForSelector('#clockCtl [data-clk="next"]', { state: 'attached' });
    expect(await text()).toMatch(/ 14:[45]\d$/);

    // aeg saab täis: punane ja plussiga, kell loeb edasi
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('tkm-plan')!); p.prep = { ...p.prep, id: 'proov', used: 898 }; localStorage.setItem('tkm-plan', JSON.stringify(p)); });
    await page.reload(); await page.waitForSelector('#clockBtn.late', { state: 'attached', timeout: 10_000 });
    expect(await text()).toMatch(/^1\. Esmane lahtimõtestamine \+00:0\d$/);
    expect(await clock.evaluate((e: HTMLElement) => getComputedStyle(e).backgroundColor)).toBe('rgb(179, 38, 30)');
    await fits();

    await page.locator('#clockCtl [data-clk="next"]').click();
    expect(await text()).toMatch(/^2\. Paiknemisskeem (30:00|29:5\d)$/);
    expect(await clock.getAttribute('class') ?? '').not.toContain('late');
    await fits();

    // Markko 2026-12-31: osas C kella välju ega nuppe ei ole, selgitus on i all; algusesse viib ülariba nupp
    await page.evaluate(() => { const b = document.querySelector<HTMLElement>('[data-sec="sol"]')!; if (b.getAttribute('aria-expanded') === 'false') b.click(); });
    expect(await page.locator('.lcol [data-s="sol"] :is([data-clk], [data-clkmin], input[type="number"])').count()).toBe(0);
    await page.locator('#clockCtl [data-clk="again"]').click(); expect(await text()).toBe('1. Esmane lahtimõtestamine 15:00');
    await page.locator('#clockCtl [data-clk="go"]').click(); await page.locator('#clockCtl [data-clk="next"]').click();

    // lahing: kulunud mänguaeg ja mängu kellaaeg (algus 10:00), pausil aeg seisab
    await page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await page.locator('#gStart.on').evaluate((e: HTMLElement) => e.click());
    await page.locator('[data-pm="ah"]').click(); await page.click('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await expect.poll(text).toMatch(/^Kestnud 00:00:\d\d Kell 10:00$/);
    expect(await page.locator('[data-clk]').count()).toBe(0);
    await fits();
    await page.evaluate(() => (document.querySelector('#gQuit') as HTMLElement).click());
    await expect.poll(text).toMatch(/^2\. Paiknemisskeem .* Paus$/);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-28: D1.4 tingmärkide valikus on enamkasutatavad ülal, siis joon ja siis kõik märgid (ülemised on koopiad).
  it.each([[1500, 900], [390, 844], [320, 640]])('tingmärkide valik: enamkasutatavad ülal, joon, siis kõik märgid, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, `tingmark${width}`);
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Margid' }));
    const page = await ctx.newPage(), errors: string[] = []; page.on('pageerror', (e: Error) => errors.push(e.message));
    /** Avab D1.4 kolmnurga ja sealt oma märgi valiku. */
    const open = async () => {
      await page.goto(base); await page.waitForSelector('#saveNow', { state: 'attached' }); await page.waitForTimeout(1500);
      for (const id of ['own', 'sit', 'ours.drop']) {
        const b = page.locator(`#left [data-sec="${id}"]`).first();
        if (await b.getAttribute('aria-expanded') === 'false') await b.evaluate((e: HTMLElement) => e.click());
      }
      await page.locator('.sec[data-s="ours"] [data-add="F"]').first().evaluate((e: HTMLElement) => e.click());
      await page.waitForSelector('#flyout .freq button');
    };
    const ids = (sel: string, k: string) => page.locator(`#flyout ${sel}`).evaluateAll((l: HTMLElement[], x: string) => l.map((b) => b.dataset[x]), k);
    const check = async (k: 'k' | 'a6') => {
      const attr = `[data-${k}]`, top = await ids(`.freq ${attr}`, k), rest = await ids(`hr ~ .gal ${attr}`, k);
      expect(top).toHaveLength(6);
      expect(rest).toEqual(expect.arrayContaining(top)); // ülemised on koopiad, all on kõik alles
      expect(await page.locator('#flyout').evaluate((el: HTMLElement) => {
        const out: string[] = [], box = el.getBoundingClientRect(), line = el.querySelector('hr')!.getBoundingClientRect();
        const list = [...el.querySelectorAll<HTMLElement>('.freq .gal button')].map((b) => ({ name: b.textContent, b, r: b.getBoundingClientRect() }));
        if (el.scrollWidth > el.clientWidth) out.push('valik on laiem kui aken');
        if (!line.width || getComputedStyle(el.querySelector('hr')!).borderTopWidth === '0px') out.push('joont ei ole näha');
        list.forEach((a, i) => {
          if (a.r.bottom > line.top) out.push(`„${a.name}“ on joone all`);
          if (a.b.scrollWidth > a.b.clientWidth || a.b.scrollHeight > a.b.clientHeight) out.push(`„${a.name}“ ei mahu nuppu`);
          for (const b of list.slice(i + 1)) if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) out.push(`„${a.name}“ ja „${b.name}“ kattuvad`);
        });
        if (list[0].r.bottom > box.bottom) out.push(`esimene rida ei ole kerimata näha: ${Math.round(list[0].r.bottom - box.bottom)} px, aken ${Math.round(box.height)} px`);
        return out;
      })).toEqual([]);
      return { top, rest };
    };
    await open();
    await page.click('#flyout [data-gt="nato"]'); await page.waitForSelector('#flyout .freq [data-a6]');
    await check('a6');
    // teise väeliigi vaatamisel ülemise märgi valimine seda vaadet ei vaheta
    await page.click('#flyout [data-svc="air"]'); await page.locator('#flyout .freq [data-a6]').first().click();
    expect(await page.locator('#flyout [data-svc="air"]').getAttribute('class')).toBe('on');
    expect(await page.inputValue('#galSet')).toBe('01');
    await page.click('#flyout [data-gt="main"]');
    const { top, rest } = await check('k');
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/margid${width}.png` });
    const rare = rest.find((x: string) => !top.includes(x) && x !== 'nato')!;

    // otsingu ajal on ainult tulemused
    await page.fill('#galQ', 'a'); expect(await page.locator('#flyout .freq').count()).toBe(0); await page.fill('#galQ', '');

    // kaks korda kaardile pandud märk tõuseb ette alles järgmisel avamisel, mitte klõpsimise ajal
    await page.locator(`#flyout [data-k="${rare}"]`).click();
    const free = await page.evaluate(() => {
      const map = document.querySelector('#map canvas')!, out: [number, number][] = [];
      for (let y = innerHeight - 60; y > 60 && out.length < 2; y -= 50) for (let x = innerWidth - 40; x > 40 && out.length < 2; x -= 50) if (document.elementFromPoint(x, y) === map) out.push([x, y]);
      return out;
    });
    expect(free).toHaveLength(2);
    for (const [x, y] of free) { await page.mouse.click(x, y); await page.waitForTimeout(500); }
    expect(await ids('.freq [data-k]', 'k')).toEqual(top);
    await open(); await page.click('#flyout [data-gt="main"]');
    expect((await check('k')).top[0]).toBe(rare);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: kile on ainult kohalikus arvutis ja võrku ei liigu. Test paneb kaks näidiskilet kaardile, salvestab, alustab mängu
  // ja loeb läbi kõik, mis brauserist välja läks, ning serveri andmekausta.
  it.each([[1400, 900], [390, 844]])('oma kaardikile: kaks punktipaari, järjekord, peitmine, kustutamine ja midagi ei lähe võrku, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`kile${width}`, width, height, false, { acceptDownloads: true }), errors: string[] = [], sent: string[] = [];
    ctx.on('request', (r: any) => sent.push(`${r.method()} ${r.url()} ${JSON.stringify(r.headers())} ${r.postDataBuffer()?.toString('latin1') ?? ''}`));
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p); localStorage.setItem('tkm-view', JSON.stringify([25.04, 58.52, 13]));
    }, JSON.stringify(presetPlan('defend', blankTerrain())));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    page.on('websocket', (w: any) => w.on('framesent', (f: any) => sent.push(`WS ${f.payload.toString('latin1')}`)));
    await page.goto(base); await page.waitForSelector('#left section', { state: 'attached' }); await page.waitForFunction(() => (window as any).tkm.map.getLayer('mgrs-l'));
    const go = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    const shot = async (n: string) => { if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/kile-${n}-${width}.png` }); };
    // telefonis katavad lahti menüüd kaardi nupud
    const layers = async () => { if (width < 900) await page.evaluate(() => document.body.classList.add('hide-left', 'hide-right')); if (await page.locator('.layerpop [data-kadd]').count() && await page.locator('.layerpop [data-kadd]').isVisible()) return; await page.click('.layerpick > button[aria-label="Kaardikihid"]'); await page.waitForSelector('[data-kadd]'); };
    const choose = async (file: object) => { await layers(); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-kadd]')]); await c.setFiles(file); await page.waitForSelector('#kile .kview canvas', { timeout: 30_000 }); expect(await page.evaluate(() => (window as any).tkmNoInfo())).toEqual([]); };
    const names = () => page.locator('.krow label span').allTextContents();
    /** Kilede kihid kaardil alt üles. */
    const onMap = () => page.evaluate(() => (window as any).tkm.map.getLayersOrder().filter((x: string) => x.startsWith('kile:')) as string[]);

    // näidiskaart: 10 x 10 ruudu võrk ja väljamõeldud tekst. PDF-is on kiri kaasa panemata, seega läheb vaja ka kaasas olevaid kirju
    const draw = Array.from({ length: 11 }, (_, i) => `${20 + i * 20} 20 m ${20 + i * 20} 220 l S 20 ${20 + i * 20} m 220 ${20 + i * 20} l S`).join('\n');
    const body = `0 0 1 RG ${draw}\nBT /F1 14 Tf 60 230 Td (SALASISU-7731) Tj ET`, objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 240 240]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${body.length}>>stream\n${body}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 240 240]/Resources<<>>>>'];
    const pdf = Buffer.from(`%PDF-1.4\n${objs.map((o, i) => `${i + 1} 0 obj${o}endobj\n`).join('')}trailer<</Root 1 0 R/Size 7>>`);
    const jpg = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#d00'; x.fillRect(100, 100, 600, 400); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');

    // selgitus algab keeluga
    await layers(); await page.click('.layerpop [data-info="kiled"]');
    expect(await page.locator('.infopop').textContent()).toContain('AK-märkega (asutusesiseseks kasutamiseks) dokumente siia sisestada ei tohi.');
    await shot('selgitus'); await page.keyboard.press('Escape');

    /** Koht kilel osades (0–1) ekraani punktina ja vaba koht kaardil. */
    const spot = (fx: number, fy: number) => page.evaluate(([a, b]: number[]) => { const r = document.querySelector('#kile canvas')!.getBoundingClientRect(); return [r.left + r.width * a, r.top + r.height * b]; }, [fx, fy]);
    const ground = (fx: number, fy: number) => page.evaluate(([a, b]: number[]) => { const r = document.querySelector('.kcover')!.getBoundingClientRect(); return [r.left + r.width * a, r.top + r.height * b]; }, [fx, fy]);
    const clicked: string[] = [];
    const place = async (pairs: [number, number, number, number][]) => {
      for (const [a, b, c, d] of pairs) {
        const [x, y] = await spot(a, b); await page.mouse.click(x, y);
        const [u, v] = await ground(c, d);
        clicked.push(await page.evaluate(([p, q]: number[]) => { const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(); return m.unproject([p - r.left, q - r.top]).lng.toFixed(6) as string; }, [u, v]));
        await page.mouse.click(u, v);
      }
    };

    // PDF: kaks lehte, kaks punktipaari; kile punkt langeb täpselt klõpsatud kohale
    const before = await page.evaluate(() => JSON.stringify((window as any).tkm.store.plan));
    await choose({ name: 'SALAKILE-7731.pdf', mimeType: 'application/pdf', buffer: pdf });
    await shot('avatud');
    expect(await page.locator('.kpage').textContent()).toContain('/ 2');
    // kiri on päriselt joonistatud, mitte ainult jooned
    expect(await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('#kile canvas')!, k = c.width / 240, d = c.getContext('2d')!.getImageData(55 * k, 0, 130 * k, 11 * k).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; })).toBeGreaterThan(200);
    expect(await page.locator('.kstep').textContent()).toContain('1/4');
    const [m0, m1] = [await ground(0.3, 0.3), await ground(0.7, 0.7)];
    await page.mouse.click(m0[0], m0[1]); expect(await page.locator('.kstep').textContent()).toContain('1/4'); // kaardi klõps enne kilet ei loe
    await place([[1 / 12, 1 / 12, 0.3, 0.3]]);
    // märk on täpselt seal, kuhu klõpsati: äär ega raam ei tohi kohta nihutada
    await expect.poll(() => page.evaluate(() => { const m = document.querySelector('.kview .kpt')?.getBoundingClientRect(), c = document.querySelector('#kile canvas')!.getBoundingClientRect(); return m ? Math.hypot(m.x - c.x - c.width / 12, m.y - c.y - c.height / 12) : 99; })).toBeLessThan(0.6);
    expect(await page.locator('.kstep').textContent()).toContain('3/4');
    await shot('paigutamine');
    await page.mouse.wheel(0, -120); await page.mouse.wheel(0, 120); await page.waitForTimeout(200); // kaardi suum paigutamise ajal töötab ja tuleb tagasi
    await place([[11 / 12, 11 / 12, 0.7, 0.7]]);
    await page.waitForFunction(() => (window as any).tkm.map.getLayer('kile:proov')); await page.waitForTimeout(600); await shot('kontroll');
    const miss = await page.evaluate(([x0, y0, x1, y1]: number[]) => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), c = m.getSource('kile:proov').coordinates.map((p: number[]) => m.project(p));
      const at = (f: number) => ({ x: r.left + c[0].x + (c[1].x - c[0].x) * f + (c[3].x - c[0].x) * f, y: r.top + c[0].y + (c[1].y - c[0].y) * f + (c[3].y - c[0].y) * f }), a = at(1 / 12), b = at(11 / 12);
      return Math.max(Math.hypot(a.x - x0, a.y - y0), Math.hypot(b.x - x1, b.y - y1));
    }, [...m0, ...m1]);
    expect(miss).toBeLessThan(1.5);
    await page.click('#kile .kok'); await page.waitForSelector('#kile', { state: 'detached' }); await expect.poll(onMap).toHaveLength(1);
    const first = (await onMap())[0];

    // JPG läheb selle peale; järjekorda saab muuta ja kiled jäävad võrgu ning üksuste alla
    await choose({ name: 'SALAKILE-7732.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await place([[0.2, 0.2, 0.3, 0.4], [0.8, 0.8, 0.6, 0.6]]); await page.click('#kile .kok'); await expect.poll(onMap).toHaveLength(2);
    expect((await onMap())[0]).toBe(first);
    await layers(); expect(await names()).toEqual(['SALAKILE-7732.jpg', 'SALAKILE-7731.pdf']); expect(await page.evaluate(() => (window as any).tkmNoInfo())).toEqual([]);
    await page.locator('.krow').nth(1).locator('[data-kup]').click();
    expect(await names()).toEqual(['SALAKILE-7731.pdf', 'SALAKILE-7732.jpg']); await expect.poll(async () => (await onMap())[1]).toBe(first);
    expect(await page.evaluate((id: string) => { const l = (window as any).tkm.map.getLayersOrder(); return l.indexOf(id) < l.indexOf('mgrs-l') && l.indexOf(id) < l.indexOf('sym') && l.indexOf(id) > l.indexOf('foto'); }, first)).toBe(true);
    await page.locator('.krow').first().locator('[data-kop]').evaluate((e: HTMLInputElement) => { e.value = '70'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
    await expect.poll(() => page.evaluate((id: string) => (window as any).tkm.map.getPaintProperty(id, 'raster-opacity'), first)).toBeCloseTo(0.3);
    expect(await page.evaluate(() => { const p = document.querySelector('.layerpick .layerpop')!; return [p.scrollWidth - p.clientWidth, ...[...p.querySelectorAll('.krow button, .kadd')].map((b) => b.scrollWidth - b.clientWidth)].filter((x) => x > 1); })).toEqual([]);
    await page.waitForTimeout(500); await shot('nimekiri');
    await page.locator('.krow').first().locator('[data-kshow]').uncheck(); await expect.poll(onMap).toHaveLength(1);
    await page.locator('.krow').first().locator('[data-kshow]').check(); await expect.poll(onMap).toHaveLength(2);
    await page.locator('.krow').first().locator('[data-kkeep]').check();
    const kept = () => page.evaluate(() => new Promise<number[]>((ok) => { const o = indexedDB.open('tkm-kiled', 1); o.onupgradeneeded = () => { o.result.createObjectStore('info'); o.result.createObjectStore('pilt'); }; o.onsuccess = () => { const tx = o.result.transaction(['info', 'pilt']), a = tx.objectStore('info').count(), b = tx.objectStore('pilt').count(); tx.oncomplete = () => { o.result.close(); ok([a.result, b.result]); }; }; }));
    await expect.poll(kept).toEqual([1, 1]);

    // alla laaditud kaardipilt on ilma kiledeta: kile keskkoht on pildil aluskaardi värvi, pärast on kiled kaardil tagasi
    if (!(await page.locator('#fPng').count())) for (const id of ['setup', 'file']) if (await page.locator(`#right [data-sec="${id}"]`).count() && !(await page.locator('#fPng').count())) await go(`#right [data-sec="${id}"]`);
    const look = (png: string | null) => page.evaluate(async (src: string | null) => { // sama koht pildil ja ekraanil: punase kile sisu kaardi koordinaatides
      const m = (window as any).tkm.map, cv = m.getCanvas(), id = m.getLayersOrder().find((x: string) => x.startsWith('kile:')), q = m.getSource(id).coordinates.map((p: number[]) => m.project(p)), k = cv.width / cv.clientWidth, c = document.createElement('canvas'), x = c.getContext('2d')!;
      let im: CanvasImageSource = cv; if (src) { const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode(); im = i; }
      c.width = cv.width; c.height = cv.height; x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let f = 0.2; f < 0.8; f += 0.03) for (let g = 0.25; g < 0.75; g += 0.03) { const px = Math.round((q[0].x + (q[1].x - q[0].x) * f + (q[3].x - q[0].x) * g) * k), py = Math.round((q[0].y + (q[1].y - q[0].y) * f + (q[3].y - q[0].y) * g) * k), o = (py * c.width + px) * 4; if (d[o] > d[o + 1] + 40 && d[o] > d[o + 2] + 20) n++; }
      return n;
    }, png);
    await expect.poll(() => look(null)).toBeGreaterThan(50);
    const [png] = await Promise.all([page.waitForEvent('download'), go('#fPng')]);
    expect(await look(readFileSync(await png.path()).toString('base64'))).toBeLessThan(10);
    await expect.poll(() => look(null)).toBeGreaterThan(50);

    // plaan ei muutunud; muudetud plaan salvestub ja mäng algab ilma kiledeta
    expect(await page.evaluate(() => JSON.stringify((window as any).tkm.store.plan))).toBe(before);
    await page.keyboard.press('Escape'); await page.mouse.click(width / 2, height - 5);
    await page.evaluate(() => (window as any).tkm.store.change((p: any) => { p.name = 'Kiledeta plaan'; }));
    await expect.poll(() => sent.some((x) => x.includes('Kiledeta plaan')), { timeout: 15_000 }).toBe(true);
    await go('#mPlay'); await go('#gStart'); await page.waitForSelector('#ngGo'); await go('#ngGo'); await page.waitForSelector('.hud', { state: 'attached' });
    expect(await onMap()).toHaveLength(2);
    await page.waitForTimeout(1500); await shot('mang');
    const secret = /SALA|7731|7732|%PDF|kile:|"px":|data:image/, leaks = () => sent.filter((x) => secret.test(x) || clicked.some((c) => x.includes(c))).map((x) => x.slice(0, 200));
    expect(clicked).toHaveLength(4); expect(leaks()).toEqual([]);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toMatch(secret);
    expect(spawnSync('grep', ['-rlaE', 'SALAKILE|SALASISU', join(data, 'andmed')], { encoding: 'utf8' }).stdout).toBe('');

    // pärast lehe uuesti avamist on alles ainult see, mille juures on „Jäta alles“; kustutatud kile kaob ka brauseri andmebaasist
    await page.reload(); await page.waitForSelector('#left section', { state: 'attached' });
    await expect.poll(onMap, { timeout: 15_000 }).toEqual([first]);
    await layers(); expect(await names()).toEqual(['SALAKILE-7731.pdf']);
    await page.click('[data-kdel]'); await page.click('[data-kyes]');
    await expect.poll(onMap).toEqual([]); expect(await names()).toEqual([]); await expect.poll(kept).toEqual([0, 0]);
    expect(leaks()).toEqual([]); expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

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

  // Nime vahetus ühes aknas, plaan lahti teises: vana nimi ei tohi pealkirja tagasi tulla.
  it('pärast kasutajanime vahetamist saab ka teises aknas lahti olev plaan uue pealkirja', async () => {
    const stale = 'Algseis vananimi 20261227 1200', fresh = 'Algseis uuemnimi 20261227 1200', admin = await browser.newContext();
    await admin.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    await admin.request.post(`${base}/api/admin/users`, { data: { username: 'vananimi' } }); await admin.close();
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' }), post = (p: string, data: object) => ctx.request.post(base + p, { data });
    await post('/api/login', { username: 'vananimi', password: 'vananimi' }); await post('/api/password/keep', {});
    await post('/api/plans/save', { name: stale, data: { ...presetPlan('defend', blankTerrain()), name: stale } });
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.click('#saveNow'); await page.click('#fSrvList'); await page.locator('dialog table button').first().click();
    await page.waitForFunction((n: string) => (document.querySelector('#planName') as HTMLInputElement).value === n, stale);
    expect((await post('/api/account', { username: 'uuemnimi', email: '', password: 'vananimi' })).ok()).toBe(true);
    // lahti jäänud aken salvestab muudatuse: server ja aken saavad mõlemad uue nime
    await page.waitForSelector('#saveNow.saved');
    await page.evaluate(() => { const w = document.querySelector('#planName') as HTMLInputElement; w.value += ' öö'; w.dispatchEvent(new Event('change')); });
    await page.waitForFunction((n: string) => (document.querySelector('#planName') as HTMLInputElement).value === n, `${fresh} öö`, { timeout: 15_000 });
    expect(await page.evaluate(() => localStorage.getItem('tkm-plan'))).not.toContain('vananimi');
    expect(JSON.stringify(await (await ctx.request.get(`${base}/api/draft`)).json())).not.toContain('vananimi');
    expect(errors).toEqual([]);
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

  // Markko 2026-12-28: kaks kompaniid peab saama korraga aktiveerida ja liigutada, mitte rühmhaaval.
  it.each([false, true])('mitu üksust korraga: kontuur, ristkülik, klõps, ring, menüü ja ühine liikumine (puuteekraan: %s)', async (hasTouch) => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce', hasTouch });
    await ctx.request.post(`${base}/api/login`, { data: { username: 'test', password: 'test' } });
    // oma kasutaja: teise testi mustand ei tule vahele
    const user = `grupp${hasTouch ? 2 : 1}`;
    expect((await ctx.request.post(`${base}/api/admin/users`, { data: { username: user } })).ok()).toBe(true);
    await ctx.request.post(`${base}/api/login`, { data: { username: user, password: user } });
    await ctx.request.post(`${base}/api/password/keep`, { data: {} });
    const plan = { ...presetPlan('attack', blankTerrain()), name: 'Kaks kompaniid' };
    // teine kompanii: esimese koopia lõuna pool
    plan.features.push(...plan.features.flatMap((f) => (f.kind === 'symbol' && f.aff === 'F' && f.org ? [{ ...f, id: `${f.id}x`, org: f.org.replace(/^b\.1/, 'b.2'), pos: [f.pos[0], f.pos[1] - 0.012] as [number, number] }] : [])));
    const blue = plan.features.flatMap((f) => (f.kind === 'symbol' && f.aff === 'F' ? [f.id] : []));
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-role')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify(plan));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    const cdp = await ctx.newCDPSession(page);
    type P = [number, number];
    /** Vedamine läbi punktide hiirega või sõrmega. `hold`: sõrm on enne paigal, siis tekib kaardi nihutamise asemel kontuur. */
    const path = async (pts: P[], hold = false, button: 'left' | 'middle' = 'left') => {
      const steps = pts.slice(1).flatMap((b, i) => [0.05, 0.4, 0.7, 1].map((k): P => [pts[i][0] + (b[0] - pts[i][0]) * k, pts[i][1] + (b[1] - pts[i][1]) * k]));
      if (hasTouch) {
        const send = (type: string, p?: P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
        await send('touchStart', pts[0]); if (hold) await page.waitForTimeout(450); for (const p of steps) await send('touchMove', p); await send('touchEnd');
      } else {
        await page.mouse.move(...pts[0]); await page.mouse.down({ button }); for (const p of steps) await page.mouse.move(...p); await page.mouse.up({ button });
      }
      await page.waitForTimeout(400);
    };
    const drag = (a: P, b: P) => path([a, b]);
    const click = async (p: P, ctrl = false) => { if (hasTouch) await page.touchscreen.tap(...p); else { if (ctrl) await page.keyboard.down('Control'); await page.mouse.click(...p); if (ctrl) await page.keyboard.up('Control'); } await page.waitForTimeout(400); };
    /** Paremklõps või pikk vajutus. */
    const menu = async (p: P) => {
      if (hasTouch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p[0], y: p[1] }] }); await page.waitForTimeout(700); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(800); } else await page.mouse.click(...p, { button: 'right' });
      await page.waitForSelector('#unitMenu');
    };
    /** Kaardil olevad märgid: id, kas valitud, koht ekraanil ja kaardil. */
    const marks = () => page.evaluate(async () => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), d = await m.getSource('symbols').getData();
      return d.features.filter((f: any) => f.properties.icon).map((f: any) => { const q = m.project(f.geometry.coordinates); return { id: f.properties.fid as string, sel: !!f.properties.sel, at: [q.x + r.left, q.y + r.top], ll: f.geometry.coordinates }; });
    }) as Promise<{ id: string; sel: boolean; at: P; ll: P }[]>;
    const picked = async () => (await marks()).filter((x) => x.sel).map((x) => x.id).sort();
    const centre = () => page.evaluate(() => (window as any).tkm.map.getCenter().toArray().map((x: number) => x.toFixed(6)).join());
    /** Raam kõigi antud märkide ümber. */
    const round = (list: { at: P }[]): [P, P] => [[Math.min(...list.map((x) => x.at[0])) - 14, Math.min(...list.map((x) => x.at[1])) - 14], [Math.max(...list.map((x) => x.at[0])) + 14, Math.max(...list.map((x) => x.at[1])) + 14]];
    const outline = (list: { at: P }[]) => { const [[x, y], [x2, y2]] = round(list); return path([[x, y], [x2, y], [x2, y2], [x, y2], [x, y + 4]], true); };
    /** Ringi nupu lohistamine. */
    const pull = async (kind: 'move' | 'look', by: P) => { const b = (await page.locator(`#dirring [data-dir="${kind}"]`).boundingBox())!, a: P = [b.x + b.width / 2, b.y + b.height / 2]; await path([a, [a[0] + by[0], a[1] + by[1]]]); };
    const own = (list: { id: string; at: P; ll: P }[]) => list.filter((x) => blue.includes(x.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const show = async () => {
      await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols') && (window as any).tkm.map.loaded());
      await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.settings.from = { sqd: 11, plt: 11 }; const m = (window as any).tkm.map; document.querySelector('#maphint')?.remove(); m.resize(); m.jumpTo({ center: [25.043, 58.519], zoom: 12.8 }); }); // selles testis peab iga jagu ka kaugelt eraldi märk olema
      await page.waitForTimeout(800);
    };
    await show();

    // planeerimine: kontuur valib mõlemad kompaniid ja kaart jääb paigale
    const still = await centre(), before = own(await marks());
    expect(before.length).toBe(blue.length);
    await outline(before);
    expect(await picked()).toEqual([...blue].sort());
    expect(await centre()).toBe(still);
    // üht lohistades liiguvad kõik ja paigutus jääb samaks
    await drag(before[0].at, [before[0].at[0] + 90, before[0].at[1] - 20]);
    const after = own(await marks()), shift = [0, 1].map((i) => after[0].ll[i] - before[0].ll[i]);
    expect(shift[0]).toBeGreaterThan(0.001);
    after.forEach((x, k) => [0, 1].forEach((i) => expect(x.ll[i] - before[k].ll[i]).toBeCloseTo(shift[i], 6)));
    expect(await picked()).toEqual([...blue].sort());
    expect(await centre()).toBe(still);

    // Markko 2026-12-28: klõps valib ühe, Ctrl (puuteekraanil „Vali mitu“) lisab ja võtab ära nagu enamikus programmides, ka siis, kui käsi nihkub klõpsates piksli võrra
    const top = await page.evaluate((list: { id: string; at: [number, number] }[]) => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect();
      // ainult märgid, mille keskkoht ei ole teise märgi ega menüü all
      return list.filter((x) => { if (document.elementFromPoint(...x.at) !== m.getCanvas()) return false; const a = x.at[0] - r.left, b = x.at[1] - r.top; return m.queryRenderedFeatures([[a - 6, b - 6], [a + 6, b + 6]], { layers: ['sym'] }).every((f: any) => f.properties.fid === x.id); }).map((x) => x.id);
    }, after);
    const far = after.filter((x) => top.includes(x.id)).slice(0, 3);
    expect(far.length).toBe(3);
    await page.locator('#quick [data-g="none"]').click();
    await click(far[1].at); await click(far[0].at);
    expect(await picked()).toEqual([far[0].id]);
    if (hasTouch) await page.locator('#quick [data-g="multi"]').click();
    for (const x of far.slice(1)) await click(x.at, true);
    expect(await picked()).toEqual(far.map((x) => x.id).sort());
    if (!hasTouch) {
      await page.keyboard.down('Control'); await page.mouse.move(...far[2].at); await page.mouse.down(); await page.mouse.move(far[2].at[0] + 1, far[2].at[1]); await page.mouse.up(); await page.keyboard.up('Control');
      await page.waitForTimeout(400);
    } else await click(far[2].at);
    expect(await picked()).toEqual(far.slice(0, 2).map((x) => x.id).sort());

    if (hasTouch) await page.locator('#quick [data-g="multi"]').click();

    // ring: ühine marsruut ja vaatlussuund kõigile aktiivsetele
    const plans = () => page.evaluate((ids: string[]) => (window as any).tkm.store.plan.features.filter((f: any) => ids.includes(f.id)).map((f: any) => ({ watch: f.watch, route: f.route.at(-1) ?? null, pos: f.pos })), far.slice(0, 2).map((x) => x.id)) as Promise<{ watch?: number; route: P | null; pos: P }[]>;
    await pull('move', [150, 0]); await pull('look', [0, -200]);
    const two = await plans(), go = two.map((x) => [x.route![0] - x.pos[0], x.route![1] - x.pos[1]]);
    expect(go[0][0]).toBeGreaterThan(0.001); expect(go[1][0]).toBeCloseTo(go[0][0], 6); expect(go[1][1]).toBeCloseTo(go[0][1], 6);
    expect(two[0].watch).toBeDefined(); expect(two[1].watch).toBe(two[0].watch);
    // paremklõps tühjal kohal: aktiivsete üksuste menüü, planeerimise tegevused
    const [corner, end] = round(after);
    await menu([corner[0] - 40, corner[1]]);
    expect(await page.locator('#unitMenu [data-g="line"]').count()).toBe(1);
    expect(await page.locator('#unitMenu [data-o]').count()).toBe(0);
    await page.locator('#unitMenu [data-g="none"]').click();

    // ristkülik kahe klõpsuga
    await click(corner); await click(end);
    expect(await picked()).toEqual([...blue].sort());
    // kaarti liigutab keskmine nupp ja tühik koos vasakuga, puuteekraanil sõrm; valik ei muutu
    const spot: P = [corner[0] - 40, corner[1]], to: P = [spot[0] + 30, spot[1] + 20];
    if (hasTouch) { await path([spot, to]); expect(await centre()).not.toBe(still); } else {
      await path([spot, to], false, 'middle'); expect(await centre()).not.toBe(still);
      await page.keyboard.down('Space'); await path([to, spot]); await page.keyboard.up('Space');
    }
    expect(await picked()).toEqual([...blue].sort());
    await show();
    await page.locator('#quick [data-g="none"]').click();

    // üksuse menüüst terve kompanii
    await menu(far[0].at);
    await page.locator('#unitMenu [data-mates]', { hasText: 'kompanii' }).click();
    expect((await picked()).length).toBe(blue.length / 2);

    // tuleülesande sihtmärk: sealt vedades liigub sihtmärk, mitte ei teki kontuuri, ja Ctrl-klõps ei kaota üksuste valikut
    const aim: P = [800, 600], fire = () => page.evaluate(() => (window as any).tkm.store.plan.briefs.b.fires[0].to[0]) as Promise<number>;
    await page.evaluate(([x, y]: [number, number]) => {
      const k = (window as any).tkm, r = k.map.getCanvas().getBoundingClientRect();
      k.store.change((p: any) => { p.briefs.b ??= { ...structuredClone(p.briefs.ab), fires: [] }; p.briefs.b.fires = [{ id: 'siht', name: 'T1', unit: '', to: k.map.unproject([x - r.left, y - r.top]).toArray(), shell: 'he', rounds: 6, trigger: { kind: 'manual' }, what: '', why: '', end: '' }]; });
    }, aim);
    if (!hasTouch) { await click(aim, true); expect((await picked()).length).toBe(blue.length / 2); await page.keyboard.press('Escape'); }
    const target = await fire();
    await click(aim); await path([aim, [aim[0] + 60, aim[1]]]);
    expect(await fire()).toBeGreaterThan(target + 0.001);
    expect(await picked()).toEqual([]);
    await page.evaluate(() => (window as any).tkm.store.change((p: any) => { p.briefs.b.fires = []; }));
    await show();

    // jaod peidus: rühma koondmärk teeb aktiivseks ja liigutab kogu rühma
    await page.evaluate(() => { const k = (window as any).tkm; k.settings.show.sqd = false; k.renderAll(); });
    const plt = (await marks()).find((x) => x.id.startsWith('grp:b.'))!;
    await click(plt.at);
    expect(await picked()).toEqual([plt.id]);
    await drag(plt.at, [plt.at[0] + 60, plt.at[1]]);
    const moved = (await marks()).find((x) => x.id === plt.id)!;
    expect(moved.at[0] - plt.at[0]).toBeGreaterThan(50);
    await page.evaluate(() => { const k = (window as any).tkm; k.settings.show.sqd = true; k.renderAll(); });

    // mäng: kontuur, klõps sihtkohta ja kõik saavad käsu sama paigutusega
    await page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await page.click('#gStart'); await page.click('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await show();
    const start = own(await marks()), place = await centre();
    expect(start.length).toBe(blue.length);
    await outline(start);
    expect((await picked()).filter((id) => blue.includes(id))).toEqual([...blue].sort());
    expect(await centre()).toBe(place);
    const wide = Math.max(...start.map((x) => x.at[1])) - Math.min(...start.map((x) => x.at[1]));
    const mid = [0, 1].map((i) => start.reduce((n, x) => n + x.at[i], 0) / start.length);
    await click([mid[0] + 330, mid[1] + 40]);
    // sihtkohad on sama laialt kui üksused ise, mitte kokku surutud
    const goals = () => page.evaluate(async () => {
      const m = (window as any).tkm.map, d = await m.getSource('routes').getData();
      return d.features.filter((f: any) => f.geometry.type === 'LineString').map((f: any) => m.project(f.geometry.coordinates.at(-1)).y);
    }) as Promise<number[]>;
    await expect.poll(async () => (await goals()).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(blue.length);
    const ends = await goals();
    expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(wide * 0.9);
    // lahingu menüüs on käsud; tühik koos vedamisega ei muuda pausi, tühik üksi muudab
    await menu([round(start)[0][0] - 40, round(start)[0][1]]);
    expect(await page.locator('#unitMenu [data-o="look"]').count()).toBeGreaterThan(0);
    expect(await page.locator('#unitMenu [data-g]').count()).toBe(0);
    await page.keyboard.press('Escape');
    if (!hasTouch) {
      const paused = () => page.evaluate(() => document.querySelector('#quick [data-q="pause"]')!.className), was = await paused(), a = round(start)[0];
      await page.keyboard.down('Space'); await path([[a[0] - 40, a[1]], [a[0] - 60, a[1]]]); await page.keyboard.up('Space');
      await page.waitForTimeout(300); expect(await paused()).toBe(was); expect(await centre()).not.toBe(place);
      await page.keyboard.press('Space'); await expect.poll(paused).not.toBe(was);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-28: vastase struktuur, relvastus ja taktika on ühes admini aknas „Vastane“ ning mäng kasutab muudetud arve.
  it.each(SIZES)('tüübi koosseis, relvastus ja taktika halduses: väljad mahuvad ära, muudatus salvestub ja läheb plaani, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), errors: string[] = [];
    ctx.setDefaultTimeout(8000);
    await ownAdmin(ctx, `vastane${width}`);
    await ctx.request.post(`${base}/api/enemy/reset`, { data: { key: 'motor' } });
    await ctx.addInitScript((p: string) => {
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' }));
      if (!localStorage.getItem('tkm-plan')) localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Vastane', enemy: undefined, doctrine: {} }));
    const org0 = (await (await ctx.request.get(`${base}/api/org`)).json()).nodes, map = await ctx.newPage();
    map.on('pageerror', (e: Error) => errors.push(e.message));
    await map.goto(base); await map.waitForSelector('#rHal', { state: 'attached' });
    // vanad read on kaardi menüüdest läinud: struktuuri, relvi ja taktikat muudetakse ainult halduses
    for (const sec of ['templates', 'org', 'kits', 'kitlist']) await map.evaluate((x: string) => { const b = document.querySelector<HTMLElement>(`#right [data-sec="${x}"]`); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); }, sec);
    await map.waitForSelector('#fcPlace', { state: 'attached' });
    expect(await map.locator('#oEdit, #oTac, #oEnemy, #kEdit, #fcTplEdit, #fcOrg, #fcSave, [data-tpledit]').count()).toBe(0);
    const [page] = await Promise.all([ctx.waitForEvent('page'), map.locator('#rHal').evaluate((e: HTMLElement) => e.click())]), dlg = page.locator('#hal');
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.click('[data-hs="r"]'); await page.locator('[data-p="key:motor"].on').waitFor();
    const faults = () => dlg.evaluate((d: HTMLElement) => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`leht on laiem kui ekraan: ${document.documentElement.scrollWidth}`);
      for (const b of d.querySelectorAll<HTMLElement>('button')) if (b.scrollWidth > b.clientWidth + 1) out.push(`kiri „${b.textContent}“ ei mahu nupule`);
      for (const c of d.querySelectorAll('.card')) {
        const r = c.getBoundingClientRect();
        for (const x of c.querySelectorAll('input, select, button')) { const q = x.getBoundingClientRect(); if (q.left < r.left || q.right > r.right + 1) out.push(`väli „${x.closest('label, .row')?.textContent}“ ulatub kastist välja`); }
        for (const l of c.querySelectorAll<HTMLElement>('label.f')) if (l.scrollWidth > l.clientWidth + 1) out.push(`silt „${l.textContent}“ ei mahu`);
      }
      return out;
    });
    const shot = async (n: string) => { if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/haldus-${n}-${width}.png` }); };
    const k = (x: string) => dlg.locator(`[data-k="${x}"]`), set = async (x: string, v: string) => { await k(x).fill(v); await k(x).blur(); }, act = (x: string) => dlg.locator(`.hright [data-do="${x}"]`);
    expect(await faults()).toEqual([]);
    expect(await dlg.locator('#enSum').textContent()).toContain('27 jagu, 27 jao masinat, 0 tanki, 9 miinipildujat, 9 AGS-i');
    await set('structure.coys', '2'); expect(await dlg.locator('#enSum').textContent()).toContain('18 jagu');
    await dlg.locator('[data-t="arms"]').click(); expect(await faults()).toEqual([]);
    expect([await k('arms.mtlb.range').inputValue(), await k('arms.mtlb.far').inputValue()]).toEqual(['1800', '2000']);
    await set('arms.mtlb.far', '2200'); await set('go.mtlb.swamp', '0'); await shot('relvastus');
    await dlg.locator('[data-t="tac"]').click(); expect(await faults()).toEqual([]);
    await set('attack.width', '99999'); expect(+(await k('attack.width').inputValue())).toBeLessThan(99999);
    await set('attack.width', '700'); await dlg.locator('[data-use="march.roads.large"][data-v="0"]').click();
    expect(await k('attack.width').inputValue()).toBe('700');
    await act('save').click(); await expect.poll(() => act('save').isDisabled()).toBe(true);
    const saved = (await (await ctx.request.get(`${base}/api/enemy`)).json()).enemy.motor.sheet;
    expect([saved.structure.coys, saved.arms.mtlb.far, saved.go.mtlb.swamp, saved.attack.width, saved.march.roads.large]).toEqual([2, 2200, 0, 700, 0]);
    await dlg.locator('[data-t="arms"]').click(); await act('use').click();
    await expect.poll(() => map.evaluate(() => { const p = JSON.parse(localStorage.getItem('tkm-plan')!); return [p.doctrine?.r, p.enemy?.r?.sheet.attack.width, p.arms?.mtlb?.far, p.go?.mtlb?.swamp]; })).toEqual(['motor', 700, 2200, 0]);
    // sama tüüpi saab kasutada ka siniste poolel
    await page.selectOption('#halFor', 'b'); await act('use').click();
    await expect.poll(() => map.evaluate(() => { const p = JSON.parse(localStorage.getItem('tkm-plan')!); return [p.doctrine?.b, p.doctrine?.r]; })).toEqual(['motor', 'motor']);
    await dlg.locator('[data-t="str"]').click(); await act('live').click(); await act('live').click();
    await expect.poll(async () => (await (await ctx.request.get(`${base}/api/org`)).json()).nodes.some((n: any) => n.side === 'b' && n.name.includes('motolaskurkompanii'))).toBe(true);
    await ctx.request.post(`${base}/api/org/import`, { data: { nodes: org0 } });
    // vaikeväärtused tagasi: avatud plaani koopia ei muutu
    await act('reset').click(); await act('reset').click(); await dlg.locator('[data-t="str"]').click();
    await expect.poll(() => dlg.locator('#enSum').textContent()).toContain('27 jagu');
    expect(await map.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).enemy.r.sheet.attack.width)).toBe(700);
    // siniste relvastus on samasugune leht, mängu struktuuril eraldi relvastust ei ole
    await page.click('[data-hs="b"]'); await page.locator('[data-p="key:own"].on').waitFor(); await dlg.locator('[data-t="arms"]').click();
    expect(await dlg.locator('#h_arms .card').evaluateAll((l: HTMLElement[]) => l.map((x) => x.dataset.type))).toEqual(['inf', 'cv90', 'pasi', 'sisu', 'man', 'rec', 'mor', 'spg']); expect(await faults()).toEqual([]); await shot('sinine-relvastus');
    await page.click('[data-p="live"]'); await expect.poll(() => dlg.locator('#h_arms').textContent()).toContain('Vali vasakult');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: „tahtsin ise struktuuri teha aga see oli jube ebamugav“
  it.each([[1400, 850], [390, 844]])('haldus: uus pataljon tekstist ja pildil ehitades, samasugused korraga, lohistamine, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), errors: string[] = [];
    ctx.setDefaultTimeout(8000);
    await ownAdmin(ctx, `ehitus${width}`);
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    const shot = async (n: string) => { if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/ehitus-${n}-${width}.png` }); };
    const fits = () => page.evaluate(() => [...(document.documentElement.scrollWidth > innerWidth ? [`leht ${document.documentElement.scrollWidth}`] : []), ...[...document.querySelectorAll<HTMLElement>('#orgPic button, #orgPic input, #orgPic select, #orgPic textarea')].filter((x) => { const r = x.getBoundingClientRect(), c = x.closest('.ucard, .otext')?.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || (c && r.right > c.right + 1) || (x.tagName === 'BUTTON' && x.scrollWidth > x.clientWidth + 1)); }).map((x) => x.outerHTML.slice(0, 90))]);
    await page.goto(`${base}/haldus.html`);
    let clicks = 0;
    const tap = async (s: string, n = 0) => { await page.locator(s).nth(n).click(); clicks++; };
    await tap('[data-do="fresh"]'); await page.locator('[data-p^="tpl:"].on').waitFor();
    await tap('[data-do="text"]');
    await page.fill('[data-orgtext]', 'Juhtkond: ülem, staabiülem, 2 sidemeest, auto\n3 kompaniid: ülem, veebel, 2 veoautot\n  3 rühma: ülem, sidemees\n    3 jagu: jaoülem, kuulipildur, 4 laskurit\nDroonirühm: ülem\n  2 droonimeeskonda: ülem, 2 droonioperaatorit, auto\nTagamismeeskond: ülem, 2 autojuhti, 2 veoautot\nmidagi muud: ülem');
    expect(await page.locator('#orgPrev > b').textContent()).toBe('Eelvaade: 44 üksust, 200 meest, 11 masinat');
    expect(await page.locator('.otext .note').allTextContents()).toEqual(['„midagi muud“: taset ei ole öeldud, sellest saab jagu.']);
    expect(await page.locator('#orgPrev li > b').allTextContents()).toEqual(['1.–3. kompanii', '1.–3. rühm', '1.–3. jagu', 'Droonirühm', '1.–2. droonimeeskond', 'Tagamismeeskond', 'Midagi muud']);
    await shot('tekst'); expect(await fits()).toEqual([]);
    await tap('[data-do="textGo"]'); expect(clicks).toBe(3);
    expect(await page.locator('#orgPic .ugrid > .ucard .uh b').allTextContents()).toEqual(['1. kompanii', '2. kompanii', '3. kompanii', 'Droonirühm', 'Tagamismeeskond', 'Midagi muud']);
    // sõiduki nimi ei murdu tähthaaval
    expect(await page.locator('#orgPic .sub .chip.veh').evaluateAll((l) => Math.max(...l.map((x) => x.clientHeight)))).toBeLessThan(45);
    await shot('pataljon'); expect(await fits()).toEqual([]);
    // kustutamine kohapeal, teine vajutus kinnitab
    const card = (n: string) => page.locator('#orgPic .ugrid > .ucard', { has: page.locator('.uh b', { hasText: n }) }).first();
    await card('Midagi muud').locator('.uh').click(); await card('Midagi muud').locator('[data-do="del"]').click(); await card('Midagi muud').locator('[data-do="del"]').click();
    expect(await card('Midagi muud').count()).toBe(0);
    // tagamismeeskonda mees, auto ja uus nimi otse pildil
    const sup = card('Tagamismeeskond'), man = () => sup.locator('.man .who').allTextContents();
    await sup.locator('[data-plus]').click(); await sup.locator('[data-post="Parameedik"]').click(); await sup.locator('[data-putveh="car"]').click();
    expect([await man(), (await sup.locator('.common .chip').allTextContents()).map((x) => x.trim())]).toEqual([['Meeskonnaülem ★', 'Autojuht', 'Autojuht', 'Parameedik'], ['2× Sisu', 'Maastikusõiduk']]);
    expect(await fits()).toEqual([]); await shot('lisa');
    await sup.locator('[data-less="veh"]').first().click(); expect((await sup.locator('.common .chip').first().textContent())!.trim()).toBe('Sisu');
    await sup.locator('.man').nth(3).locator('button').first().click(); await sup.locator('[data-nm]').fill('Sanitar'); await sup.locator('[data-nm]').press('Enter'); await sup.locator('[data-do="again"]').click();
    expect(await man()).toEqual(['Meeskonnaülem ★', 'Autojuht', 'Autojuht', 'Sanitar', 'Sanitar']); expect(await fits()).toEqual([]);
    await sup.locator('[data-do="off"]').click(); expect(await man()).toHaveLength(4);
    // valmis plokk ja kopeerimine koos sisuga
    await page.locator('#orgPic .ucard.top .uh').click(); await page.locator('#orgPic .ucard.top [data-plus]').click(); await page.locator('#orgPic .ucard.top [data-block="sup"]').click();
    expect(await page.locator('#orgPic .ugrid > .ucard').count()).toBe(6);
    await page.locator('#orgPic .ucard.top [data-plus=""]').click(); await page.locator('.hright [data-do="undo"]').click();
    await card('3. kompanii').locator('.uh').click(); await page.locator('#orgPic .ucard.top [data-times]').fill('2'); await page.locator('#orgPic .ucard.top [data-do="clone"]').click();
    expect(await page.locator('.tree .k-coy').count()).toBe(5);
    await page.locator('.hright [data-do="undo"]').click(); expect(await page.locator('.tree .k-coy').count()).toBe(3);
    // samasugused korraga: ühe jao uus mees läheb kõigisse 27 jakku
    await page.locator('#orgPic .ugrid .ucard .uh').first().click();
    await page.locator('#orgPic .ugrid .ucard .uh').first().click();
    expect(await page.locator('#orgPic .build .chk').textContent()).toContain('(26)'); await page.locator('[data-same]').check();
    const sq = page.locator('#orgPic .ugrid > .ucard').first();
    await sq.locator('[data-plus]').click(); await sq.locator('[data-post="Parameedik"]').click();
    expect(await page.locator('#toast').textContent()).toBe('Sama muudatus läks veel 26 üksusesse.'); expect(await fits()).toEqual([]); await shot('samasugused');
    await page.locator('[data-same]').uncheck();
    if (width > 800) {
      // lohistamine: parameedik esimesest jaost teise, siis jagu teise kompanii alla puus
      await sq.locator('.man', { hasText: 'Parameedik' }).locator('.grip').dragTo(page.locator('#orgPic .ugrid > .ucard').nth(1).locator('.uh'));
      expect(await page.locator('#orgPic .ugrid > .ucard').evaluateAll((l) => l.map((x) => x.querySelectorAll('.man').length))).toEqual([6, 8, 7]);
      await sq.locator('.grip').first().dragTo(page.locator('.tree .k-coy').nth(1));
      // vaade läheb tõstetud jaoga kaasa: 2. kompanii kolm rühma ja see jagu
      expect([await page.locator('#orgPic .ucard.top .uh b').first().textContent(), await page.locator('#orgPic .ugrid > .ucard').count()]).toEqual(['2. kompanii', 4]);
    }
    await page.locator('.hright [data-do="save"]').click(); await expect.poll(() => page.locator('#toast').textContent()).toBe('Salvestatud.');
    const tpl = (await (await ctx.request.get(`${base}/api/org/templates`)).json()).templates.find((x: any) => x.mine && x.name.startsWith('Uus pataljon')), got = (await (await ctx.request.post(`${base}/api/org/templates/get`, { data: { id: tpl.id } })).json()).nodes;
    expect([got.filter((n: any) => n.kind === 'pos' && n.name === 'Parameedik').length, got.find((n: any) => n.kind === 'plt' && n.name === 'Droonirühm').parent]).toEqual([27, 'b']);
    await ctx.request.post(`${base}/api/org/templates/delete`, { data: { id: tpl.id } });
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: struktuure ja taktikaid hallatakse eraldi vahekaardil, mõlemal poolel samad väljad.
  it.each([[1400, 850], [390, 844]])('haldus eraldi vahekaardil: struktuur, taktika, koopia ja avatud plaan, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), errors: string[] = [];
    ctx.setDefaultTimeout(8000);
    await ownAdmin(ctx, `haldus${width}`);
    for (const key of ['motor', 'own']) await ctx.request.post(`${base}/api/enemy/reset`, { data: { key } });
    const org0 = (await (await ctx.request.get(`${base}/api/org`)).json()).nodes;
    await ctx.addInitScript((p: string) => {
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' }));
      if (!localStorage.getItem('tkm-plan')) localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Halduse plaan', enemy: undefined, doctrine: {} }));
    const map = await ctx.newPage();
    map.on('pageerror', (e: Error) => errors.push(e.message));
    await map.goto(base);
    await map.waitForSelector('#rHal', { state: 'attached' });
    const [page] = await Promise.all([ctx.waitForEvent('page'), map.locator('#rHal').evaluate((e: HTMLElement) => e.click())]);
    page.on('pageerror', (e: Error) => errors.push(e.message));
    const plan = () => map.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!)), act = (x: string) => page.locator(`.hright [data-do="${x}"]`);
    const set = async (k: string, v: string) => { const f = page.locator(`[data-k="${k}"]`); await f.fill(v); await f.blur(); };
    const shot = async (n: string) => { if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/haldus-${n}-${width}.png` }); };
    const faults = () => page.evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`leht on laiem kui ekraan: ${document.documentElement.scrollWidth}`);
      for (const b of document.querySelectorAll<HTMLElement>('#hal button, #hal label.f')) if (b.scrollWidth > b.clientWidth + 1) out.push(`„${b.textContent}“ ei mahu ära`);
      for (const x of document.querySelectorAll<HTMLElement>('.hright input, .hright select, .hright button')) { const r = x.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) out.push(`väli ${x.id || x.dataset.k || x.textContent} ulatub üle ääre`); }
      return out;
    });
    await expect.poll(() => page.locator('#halMap').textContent()).toContain('Halduse plaan');
    // sinised: valmis tüübi puud muuta ei saa, taktika väljad on samad mis punastel
    await shot('sinine-tuup'); expect(await faults()).toEqual([]);
    expect(await page.locator('#oeName').isDisabled()).toBe(true);
    await page.click('[data-t="tac"]'); expect(await faults()).toEqual([]);
    expect(await page.locator('#halOwn').count()).toBe(1);
    const fields = () => page.locator('.hbody [data-k], .hbody [data-use]').evaluateAll((l: HTMLElement[]) => l.map((x) => x.dataset.k ?? x.dataset.use));
    const blue = await fields(); await shot('sinine-taktika');
    await page.click('[data-hs="r"]'); await page.locator('[data-p="key:motor"].on').waitFor();
    expect(await fields()).toEqual(blue);
    // punased: arvud muudavad kohe puud, salvestamata muudatus küsib enne ära viskamist üle
    await page.click('[data-t="str"]'); await set('structure.coys', '2');
    expect(await page.locator('.tree .k-coy', { hasText: 'motolaskur' }).count()).toBe(2); await shot('punane-struktuur'); expect(await faults()).toEqual([]);
    await page.click('[data-p="key:airborne"]'); expect(await page.locator('[data-p="key:airborne"]').textContent()).toContain('kaotsi');
    await page.click('[data-t="tac"]'); await set('attack.width', '700'); await shot('punane-taktika');
    await act('save').click(); await expect.poll(() => page.locator('#toast').textContent()).toBe('Salvestatud.');
    expect((await plan()).enemy?.r).toBeUndefined(); // salvestamine avatud plaani ei muuda
    await act('use').click();
    await expect.poll(async () => { const p = await plan(); return [p.doctrine?.r, p.enemy?.r?.sheet.attack.width]; }).toEqual(['motor', 700]);
    // koopia: puu on muudetav, algne jääb alles
    await act('copyAll').click(); await page.locator('[data-p^="tpl:"].on').waitFor();
    await page.click('[data-t="str"]'); await page.locator('.tree .k-coy .nm', { hasText: 'motolaskur' }).first().click();
    await page.fill('#oeName', 'Proovikompanii'); await page.locator('#oeName').blur(); await page.click('[data-add="plt"]');
    expect(await page.locator('.hname').textContent()).toContain('koopia'); expect(await faults()).toEqual([]); await shot('koopia');
    await act('save').click(); await expect.poll(() => page.locator('#toast').textContent()).toBe('Salvestatud.');
    const tpl = (await (await ctx.request.get(`${base}/api/org/templates`)).json()).templates.find((x: any) => x.mine), got = await (await ctx.request.post(`${base}/api/org/templates/get`, { data: { id: tpl.id } })).json();
    expect([tpl.base, got.sheet.attack.width, got.nodes.some((n: any) => n.name.startsWith('Proovikompanii'))]).toEqual(['motor', 700, true]);
    // pilt: jagu lahti, ühine varustus võitlejatele, siis jaoülemale kuulipilduja ja laskurile auto samas reas
    await page.locator('.tree .k-plt .nm').first().evaluate((e: HTMLElement) => e.click());
    await page.locator('#orgPic .ugrid [data-deal]').first().click();
    const squad = page.locator('#orgPic .ugrid .ucard').first(), chips = (n: number) => squad.locator('.man').nth(n).locator('button .chip').allTextContents();
    expect([await chips(0), (await chips(7)).includes('MT-LB')]).toEqual([['AK-74M'], true]);
    expect(await squad.locator('.fire').textContent()).toContain('Tulejõud 100% · tankitõrje 250 m');
    await squad.locator('.man').nth(0).locator('button').first().click(); await squad.locator('[data-man="wpn"]').selectOption('c:pkm');
    expect(await squad.locator('.fire').textContent()).toContain('Tulejõud 124%');
    await squad.locator('.man').nth(5).locator('button').first().click(); await squad.locator('[data-man="veh"]').selectOption('c:kamaz');
    expect(await chips(0)).toEqual(['AK-74M', 'PKM']); expect(await chips(5)).toContain('KamAZ/Ural');
    // püstol on lisarelv: jao tuli jääb samaks
    await squad.locator('.man').nth(0).locator('button').first().click(); await squad.locator('[data-man="wpn"]').selectOption('c:pistol');
    expect([await chips(0), (await squad.locator('.fire').textContent())!.includes('Tulejõud 124%')]).toEqual([['AK-74M', 'PKM', 'Püstol 9 mm'], true]);
    expect(await faults()).toEqual([]); await shot('pilt');
    await act('save').click(); await expect.poll(async () => JSON.stringify((await (await ctx.request.post(`${base}/api/org/templates/get`, { data: { id: tpl.id } })).json()).nodes.filter((n: any) => n.kind === 'pos' && n.kit?.veh.length).map((n: any) => n.kit.veh[0].key))).toBe('["kamaz","mtlb"]');
    // kasutuselevõtt asendab ainult punaste struktuuri, teine vajutus kinnitab
    await act('live').click(); await act('live').click();
    await expect.poll(async () => (await (await ctx.request.get(`${base}/api/org`)).json()).nodes.some((n: any) => n.side === 'r' && n.name.startsWith('Proovikompanii'))).toBe(true);
    const org1 = (await (await ctx.request.get(`${base}/api/org`)).json()).nodes;
    expect(org1.filter((n: any) => n.side === 'b')).toEqual(org0.filter((n: any) => n.side === 'b'));
    // mängu struktuur: salvestamine ei puutu teist poolt
    await page.click('[data-p="live"]'); await page.locator('[data-p="live"].on').waitFor();
    await page.fill('#oeName', 'Punaste pataljon'); await page.locator('#oeName').blur(); await act('save').click();
    await expect.poll(async () => { const n = (await (await ctx.request.get(`${base}/api/org`)).json()).nodes; return [n.find((x: any) => x.id === 'r').name, n.filter((x: any) => x.side === 'b').length]; }).toEqual(['Punaste pataljon', org0.filter((n: any) => n.side === 'b').length]);
    // omade salvestatud taktika jõuab plaani
    await page.click('[data-hs="b"]'); await page.click('[data-t="tac"]'); await set('defend.width', '1200'); await act('use').click();
    await expect.poll(async () => (await plan()).enemy?.b?.sheet.defend.width).toBe(1200);
    expect((await plan()).doctrine.b).toBe('own');
    // mängija halduse lehte kasutada ei saa
    await ctx.request.post(`${base}/api/org/import`, { data: { nodes: org0 } });
    for (const key of ['motor', 'own']) await ctx.request.post(`${base}/api/enemy/reset`, { data: { key } });
    await ctx.request.post(`${base}/api/admin/users`, { data: { username: `hmangija${width}` } });
    await ctx.request.post(`${base}/api/login`, { data: { username: `hmangija${width}`, password: `hmangija${width}` } });
    await page.goto(`${base}/haldus.html`); await expect.poll(() => page.locator('#hal').textContent()).toContain('ainult adminile');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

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
  const fresh = async (user: string, width: number, height: number, admin = false, more = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ...more });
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

  // Markko 2026-12-28: struktuuriüksus oli valitud, aga kaardil polnud ühtegi üksust ja miski ei öelnud, miks (mänguala puudus).
  it.each([[1280, 900], [390, 844]])('valitud struktuuriüksus ilma mängualata: selgitus ja nupp jäävad näha, nupp toob üksused kaardile, ekraan %i x %i', async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, `alata${width}`);
    const empty = { ...presetPlan('defend', blankTerrain()), name: 'Alata', features: [], area: null };
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' }));
      localStorage.setItem('tkm-plan', p);
      // kaart on alguses liiga kaugel: ala ei mahu lubatud suurusesse
      localStorage.setItem('tkm-view', JSON.stringify([25.04, 58.52, 9]));
    }, JSON.stringify(empty));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForSelector('#saveNow', { state: 'attached' });
    const units = () => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).features.filter((f: any) => f.kind === 'symbol' && !f.reserve).map((f: any) => f.aff).sort().join(''));
    const choose = (sel: string, name: string) => page.locator(sel).evaluate((e: HTMLSelectElement, n: string) => {
      e.value = [...e.options].find((o) => o.textContent!.trim() === n)!.value; e.dispatchEvent(new Event('change', { bubbles: true }));
    }, name);
    if (!(await page.locator('[data-str="b"]').count())) await page.evaluate(() => (document.querySelector('#mPlay') as HTMLElement).click());
    await page.waitForSelector('[data-str="b"]', { state: 'attached' });
    expect(await page.locator('.areawait').count()).toBe(0);

    // osa K: selgitus on valiku all ka siis, kui lühike teade on ammu kadunud
    await choose('[data-str="b"]', '1. kompanii');
    await page.waitForTimeout(4000);
    const wait = page.locator('#right .areawait');
    expect(await wait.count()).toBe(1);
    expect(await wait.evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await units()).toBe('');
    // liiga suur ala: põhjus jääb nupu juurde kirja, mitte ainult lühikesse teatesse
    await wait.locator('[data-strarea]').evaluate((e: HTMLElement) => e.click());
    await page.waitForTimeout(4000);
    expect(await wait.textContent()).toContain('Ala on liiga suur');
    await page.evaluate((k: string) => localStorage.setItem(k, JSON.stringify([25.04, 58.52, 13])), 'tkm-view');
    await page.reload();
    await page.waitForSelector('#right .areawait', { state: 'attached' });

    // kahe klõpsu juhis on tervenisti näha: ükski nupp ega menüü ei kata seda
    await wait.locator('[data-strarea2]').evaluate((e: HTMLElement) => e.click());
    await page.waitForTimeout(500);
    const covered = () => page.locator('#areaHint').evaluate((e: HTMLElement) => {
      const r = e.getBoundingClientRect(), out: string[] = [];
      for (let x = r.left + 6; x < r.right - 5; x += 8) for (let y = r.top + 6; y < r.bottom - 5; y += 8) { const at = document.elementFromPoint(x, y); if (!at || !e.contains(at)) out.push(at?.id || at?.className?.toString() || 'väljas'); }
      return [...new Set(out)];
    });
    expect(await covered()).toEqual([]);
    await page.locator('#areaHint button').click();
    expect(await page.locator('#areaHint').count()).toBe(0);

    // sama „Alusta mängu“ aknas: ka punase valik ootab, üks nupp toob mõlemad kaardile
    await page.locator('#gStart.on').evaluate((e: HTMLElement) => e.click());
    await choose('[data-ngstr="r"]', '2. rühm');
    await page.locator('dialog .areawait [data-strarea]').click();
    await expect.poll(units, { timeout: 40_000 }).toMatch(/^F+H+$/);
    await expect.poll(() => page.locator('.areawait').count()).toBe(0);
    expect(await page.locator('[data-ngstr="b"]').evaluate((e: HTMLSelectElement) => e.selectedOptions[0].textContent!.trim())).toBe('1. kompanii');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-28: mänguala saab teha ka kahe klõpsuga ja valmis ala kaardil muuta nagu vastutusala.
  it('mänguala kahe klõpsuga, nurgast lohistamine, välja jäänud üksused ja tagasivõtmine', async () => {
    // oma kasutaja: teiste testide mustandid serveris ei sega. Admin loob selle, sest ise saab ühelt aadressilt teha tunnis ainult viis kontot
    const ctx = await fresh('alategija', 1400, 900);
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
      localStorage.setItem('tkm-view', JSON.stringify([25.04, 58.52, 12]));
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Klõpsud', features: [], area: null }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('[data-str="b"]', { state: 'attached' });
    const plan = () => page.evaluate(() => { const p = JSON.parse(localStorage.getItem('tkm-plan')!); return { box: p.area?.bbox as number[] | undefined, units: p.features.filter((f: any) => f.kind === 'symbol' && !f.reserve).length as number, all: p.features.length as number }; });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    // kaardi vaba osa menüüde vahel
    const free = await page.evaluate(() => { const c = document.querySelector('#map canvas')!.getBoundingClientRect(), l = document.querySelector('#left')!.getBoundingClientRect(), r = document.querySelector('#right')!.getBoundingClientRect(); return { x0: Math.max(c.left, l.right) + 80, x1: Math.min(c.right, r.left) - 80, y0: c.top + 260, y1: c.bottom - 220 }; });

    // „Alusta mängu“ aknast: üksus valitud, aken läheb eest, kaks klõpsu, aken tuleb tagasi ja üksused on kaardil
    await press('#gStart.on');
    await page.locator('[data-ngstr="b"]').evaluate((e: HTMLSelectElement) => { e.value = [...e.options].find((o) => o.textContent!.trim() === '1. kompanii')!.value; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.locator('dialog [data-strarea2]').click();
    expect(await page.locator('dialog[open]').allTextContents()).toEqual([]);
    expect(await page.locator('#areaHint').textContent()).toContain('ühte nurka');
    await page.mouse.click(free.x0, free.y0);
    expect(await page.locator('#areaHint').textContent()).toContain('vastasnurka');
    await page.mouse.move(free.x1, free.y1); await page.mouse.click(free.x1, free.y1);
    await page.waitForSelector('dialog.newgame[open]', { timeout: 40_000 });
    const made = await plan();
    expect(made.box).toHaveLength(4); expect(made.units).toBeGreaterThan(3);
    expect(await page.locator('#areaHint').count()).toBe(0);
    await page.locator('dialog.newgame [data-x]').first().click();

    // muutmine: käepidemest lohistades liigub ainult see nurk, välja jäänud üksused jäävad plaani ja nende kohta on hoiatus
    if (!(await page.locator('#gAreaEdit').count())) { await press('#right [data-sec="setup"]'); if (!(await page.locator('#gAreaEdit').count())) await press('#right [data-sec="area"]'); }
    await press('#gAreaEdit'); await page.waitForTimeout(800);
    // terve ala on nüüd kaardi keskel; loodenurk otsitakse kursori järgi (käepide on selle all)
    const nw = await page.evaluate((b: number[]) => {
      const c = document.querySelector('#map canvas')!.getBoundingClientRect(), merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const w = ((b[2] - b[0]) * Math.PI) / 180, h = merc(b[3]) - merc(b[1]), k = Math.min((c.width - 100) / w, (c.height - 100) / h);
      return { x: c.left + c.width / 2 - (w * k) / 2, y: c.top + c.height / 2 - (h * k) / 2, w: w * k };
    }, made.box!);
    await page.mouse.move(nw.x, nw.y); await page.mouse.down();
    await page.mouse.move(nw.x + 40, nw.y + 10, { steps: 4 }); await page.mouse.move(nw.x + nw.w / 2, nw.y + 20, { steps: 6 }); await page.mouse.up();
    await expect.poll(async () => (await plan()).box!.join(), { timeout: 40_000 }).not.toBe(made.box!.join());
    const now = await plan();
    expect(now.box![0]).toBeGreaterThan(made.box![0]); expect(now.box![3]).toBeLessThan(made.box![3]);
    expect([now.box![1], now.box![2]]).toEqual([made.box![1], made.box![2]]);
    expect(now.all).toBe(made.all);
    await page.waitForSelector('.areaout', { state: 'attached' });

    // tagasivõtmine toob vana ala tagasi
    await page.locator('body').press('Control+z');
    await expect.poll(async () => (await plan()).box!.join()).toBe(made.box!.join());
    expect(errors).toEqual([]);
    await ctx.close();
  }, 150_000);

  // Markko 2027-01-01: ala on ristkülik, aga joone keskkohast haarates saab selle ebasümmeetriliseks tõmmata nagu vastutusala.
  it.each([false, true])('mänguala serva keskelt tekib uus nurk, sirgele tagasi lohistades kaob; mäng kasutab sama kuju (puuteekraan: %s)', async (hasTouch) => {
    type P = [number, number];
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce', hasTouch });
    await ownAdmin(ctx, `alakuju${hasTouch ? 2 : 1}`);
    const made = presetPlan('defend', blankTerrain()), b = made.area!.bbox, at = (x: number, y: number): P => [b[0] + (b[2] - b[0]) * x, b[3] - (b[3] - b[1]) * y];
    const unit = (id: string, aff: string, pos: P) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos, designation: id, higher: '', info: '', roster: [], route: [], roe: 'hold' });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-maphint', '1');
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...made, name: 'Alakuju', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', at(0.2, 0.4)), unit('punane', 'H', at(0.75, 0.1)), unit('idas', 'H', at(0.95, 0.5))] }));
    const page = await ctx.newPage(), errors: string[] = [], cdp = await ctx.newCDPSession(page);
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => (window as any).tkm?.map.getSource('handles'), null, { timeout: 30_000 });
    await page.evaluate((c: P) => { document.body.classList.add('hide-left', 'hide-right'); const m = (window as any).tkm.map; m.resize(); m.jumpTo({ center: c, zoom: 12.3 }); }, at(0.5, 0.5));
    await page.waitForTimeout(800);
    const px = (p: P): Promise<P> => page.evaluate((c: P) => { const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), q = m.project(c); return [r.left + q.x, r.top + q.y]; }, p);
    const click = async (p: P) => { const q = await px(p); if (hasTouch) await page.touchscreen.tap(...q); else await page.mouse.click(...q); await page.waitForTimeout(450); };
    const drag = async (from: P, to: P) => {
      // koormuse all joonistab kaart hiljem: vedada saab alles siis, kui täpp on selles kohas päriselt näha
      await page.waitForFunction((g: P) => { const m = (window as any).tkm.map, q = m.project(g); return m.queryRenderedFeatures([[q.x - 4, q.y - 4], [q.x + 4, q.y + 4]]).some((f: any) => f.source === 'handles'); }, from, { timeout: 10_000 });
      const a = await px(from), c = await px(to), pts = Array.from({ length: 8 }, (_, i): P => [a[0] + ((c[0] - a[0]) * (i + 1)) / 8, a[1] + ((c[1] - a[1]) * (i + 1)) / 8]);
      if (hasTouch) {
        const send = (type: string, p?: P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
        await send('touchStart', a); for (const p of pts) await send('touchMove', p); await send('touchEnd');
      } else { await page.mouse.move(...a); await page.mouse.down(); for (const p of pts) await page.mouse.move(...p); await page.mouse.up(); }
      await page.waitForTimeout(500);
    };
    const area = () => page.evaluate(() => { const a = JSON.parse(localStorage.getItem('tkm-plan')!).area; return { bbox: a.bbox as number[], ring: (a.ring ?? null) as P[] | null }; });
    const shown = () => page.evaluate(async () => (await (window as any).tkm.map.getSource('area').getData()).features[0].geometry.coordinates.length as number);

    await click(at(1, 0.25)); // klõps joonel toob täpid nähtavale
    await drag(at(1, 0.5), at(0.6, 0.5));
    let now = await area();
    expect(now.bbox).toEqual(b); expect(now.ring).toHaveLength(5); expect(await shown()).toBe(6);
    const near = (p: P, q: P) => { expect(Math.abs(p[0] - q[0]) / (b[2] - b[0])).toBeLessThan(0.02); expect(Math.abs(p[1] - q[1]) / (b[3] - b[1])).toBeLessThan(0.02); };
    near(now.ring![2], at(0.6, 0.5));
    expect(await page.locator('#toast').textContent()).toContain('Mängualast väljas on üksusi: 1'); // „idas“
    if (process.env.SHOT && !hasTouch) await page.screenshot({ path: process.env.SHOT });
    // uus nurk liigub edasi, teised jäävad paigale; tagasivõtmine toob eelmise kuju
    await drag(now.ring![2], at(0.7, 0.6));
    const moved = await area(); near(moved.ring![2], at(0.7, 0.6)); expect(moved.ring!.filter((p, i) => p.join() !== now.ring![i].join())).toHaveLength(1);
    await page.locator('body').press('Control+z'); expect((await area()).ring).toEqual(now.ring);
    // sirgele tagasi: nurk kaob ja ala on jälle ristkülik
    await drag(now.ring![2], at(1, 0.5));
    now = await area(); expect(now).toEqual({ bbox: b, ring: null });
    await page.locator('body').press('Control+z');

    // mäng algab sama kujuga, välja jäänud üksust selles ei ole
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await expect.poll(shown).toBe(6);
    expect(await page.evaluate(async () => JSON.stringify(await (window as any).tkm.map.getSource('symbols').getData()).includes('idas'))).toBe(false);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

  // Markko 29.12.2026: „liiga seljas on üksused“ ja „laskemoona kulu ja DOS, kus on“
  it.each([[1400, 900], [390, 844]])('läbitavus: liikuja vahetus, liigid eraldi, koha selgitus ja senised kihid, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`labitavus${width}`, width, height), errors: string[] = [];
    const base0 = presetPlan('defend', landscape()), bb = base0.area!.bbox, at = (x: number, y: number) => [bb[0] + (bb[2] - bb[0]) * x, bb[3] - (bb[3] - bb[1]) * y];
    const tank = { id: 'tank', kind: 'symbol', layer: 'l', key: 'mtlb', aff: 'F', echelon: '-', hq: false, pos: at(0.6, 0.5), designation: 'V1', higher: '', info: '', roster: [], route: [], roe: 'hold' };
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Läbitavus', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [tank] }));
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('.layerpick > button');
    // senised kihid on alles
    expect(await page.locator('#lpTer, #lpMgrs, [data-lpa]').count()).toBeGreaterThan(3);
    await press('#lpPass');
    await page.waitForFunction(() => (window as any).tkm.map.getLayer('pass'));
    await press('.layerpick > button');
    await page.evaluate((c: number[]) => { document.body.classList.add('hide-left', 'hide-right'); const m = (window as any).tkm.map; m.resize(); m.jumpTo({ center: c, zoom: 12.6 }); }, at(0.5, 0.5));
    const level = (cls: number) => page.locator(`#passbox [data-cls="${cls}"] b`).textContent();
    expect([await level(3), await level(1), await level(2), await level(9), await level(8)]).toEqual(['läbimatu', 'läbitav, 3,5 km/h', 'aeglane, 2,3 km/h', 'aeglane, 0,8 km/h', 'läbitav, 5,5 km/h']);
    await press('[data-pawho="cv90"]');
    expect([await level(3), await level(1), await level(2), await level(9), await level(5)]).toEqual(['läbimatu', 'läbimatu', 'läbimatu', 'läbimatu', 'läbitav, 52 km/h']);
    // aken mahub kaardile ja nupud ei ulatu aknast välja
    const fits = () => page.evaluate(() => { const m = document.querySelector('#map')!.getBoundingClientRect(), b = document.querySelector('#passbox')!, r = b.getBoundingClientRect(); return [r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom, [...b.querySelectorAll('button, .pa-row')].filter((e) => e.scrollWidth > e.clientWidth + 1).length]; });
    expect(await fits()).toEqual([true, 0]);
    // küljemenüüde sakid ei kata akna nuppe
    const covered = () => page.evaluate(() => [...document.querySelectorAll('#passbox header button')].filter((e) => { const r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) || [...document.querySelectorAll('.handle')].some((h) => { const q = h.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }); }).length);
    expect(await covered()).toBe(0);
    expect(await page.evaluate(() => (window as any).tkmNoInfo())).toEqual([]); // igal väljal on i
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/labitavus-i-${width}.png` });
    // koha selgitus: hiir või puudutus vee kohal
    const tap = async (x: number, y: number) => { const p = await page.evaluate((c: number[]) => { const m = (window as any).tkm.map, q = m.project(c), r = m.getCanvas().getBoundingClientRect(); return [q.x + r.left, q.y + r.top]; }, at(x, y)); await page.mouse.click(p[0], p[1]); };
    if (width < 900) await page.evaluate((c: number[]) => (window as any).tkm.map.jumpTo({ center: c }), at(0.25, 0.32));
    await tap(0.2, 0.2);
    expect(await page.locator('.pa-at').textContent()).toBe('Veekogu: läbimatu');
    // üks liik korraga maha
    await press('[data-pakind="forest"]');
    expect(await page.evaluate(() => (window as any).tkm.settings.pass.kinds)).toEqual(['road', 'water', 'wet']);
    await press('[data-pakind="forest"]');
    // valitud üksuse järgi: MT-LB pääseb soost läbi ja ujub, CV90 mitte
    await page.evaluate(() => (window as any).tkm.map.fire('movestart'));
    if (width > 900) {
      await page.keyboard.press('Escape'); await tap(0.6, 0.5); await press('[data-pasel]');
      expect([await level(3), await level(2)]).toEqual(['aeglane, 4,9 km/h', 'aeglane, 8,6 km/h']);
    }
    await press('[data-pawho="inf"]');
    await press('[data-paclose]');
    expect(await page.evaluate(() => [!!document.querySelector('#passbox'), !!(window as any).tkm.map.getLayer('pass')])).toEqual([false, false]);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  it.each([[1400, 900], [390, 844]])('lahing: lähestikku üksuste märgid ei kattu ja on klõpsatavad, laskemoon ja DOS on menüüs, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`vahed${width}`, width, height), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const unit = (id: string, aff: string, dx: number, dy: number) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: [mid[0] + dx, mid[1] + dy], designation: id, higher: '', info: '', roster: [], route: [], roe: 'hold' });
    // kuus jagu 40 m vahega ja kaks täpselt samas punktis
    const own = [...Array.from({ length: 6 }, (_, i) => unit(`j${i}`, 'F', i * 0.0007, 0)), unit('j6', 'F', 0, -0.002), unit('j7', 'F', 0, -0.002)];
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Vahed', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [...own, unit('punane', 'H', 0.02, 0)] }));
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await page.evaluate((c: number[]) => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.settings.from = { sqd: 11, plt: 11 }; const m = (window as any).tkm.map; m.resize(); m.jumpTo({ center: [c[0] + 0.0015, c[1] - 0.0005], zoom: 14 }); }, mid); // selles testis peab iga jagu ka kaugelt eraldi märk olema
    const marks = () => page.evaluate(async () => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), d = await m.getSource('symbols').getData();
      return d.features.filter((f: any) => f.properties.icon && /^j/.test(f.properties.fid)).map((f: any) => { const q = m.project(f.geometry.coordinates); return { id: f.properties.fid, size: f.properties.whole, x: q.x + r.left, y: q.y + r.top }; });
    }) as Promise<{ id: string; size: number; x: number; y: number }[]>;
    await expect.poll(async () => (await marks()).length).toBe(8);
    await page.waitForTimeout(500);
    const list = await marks();
    expect(list.flatMap((a, i) => list.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < a.size * 1.5 && Math.abs(a.y - b.y) < a.size).map((b) => `${a.id} ja ${b.id} kattuvad`))).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/margid-${width}.png` });
    // klõps märgil valib just selle üksuse, ka nihutatud märgi puhul
    const picked = async () => (await page.evaluate(async () => (await (window as any).tkm.map.getSource('symbols').getData()).features.filter((f: any) => f.properties.icon && f.properties.sel).map((f: any) => f.properties.fid))) as string[];
    for (const id of ['j2', 'j7']) {
      const at = (await marks()).find((x) => x.id === id)!;
      await page.mouse.click(at.x, at.y);
      await expect.poll(picked).toEqual([id]);
    }
    // vasak menüü D3.9: iga üksuse kulu, kaasas olev moon ja päevavaru
    await page.evaluate(() => document.body.classList.remove('hide-left'));
    for (const s of ['own', 'bat', 'ammo']) if (!(await page.locator(`#left [data-s="${s}"].open`).count())) await press(`#left [data-sec="${s}"]`);
    const rows = page.locator('#left .supply button');
    expect(await rows.count()).toBe(8);
    expect(await rows.first().textContent()).toMatch(/Kaasas: 15\/15 min tuld \(1 DOS\)Kulunud: 0 min tuld \(0 DOS\)Varu laos: 3 DOS/);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#left .supply button, #left .supply small')].filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
    if (process.env.SHOTS) { await rows.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/dos-${width}.png` }); }
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Mänguproov 28.12.2026: aknad katsid lahingu ajal üksused, vastasel ei pakutud missioone ja sihtkohta pidi teist korda klõpsama.
  it.each([[1400, 900], [390, 844]])('lahing: abiline ei kata kaarti, paremklõps vastasel annab missiooni sinna, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`lahing${width}`, width, height), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const unit = (id: string, aff: string, dx: number) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: [mid[0] + dx, mid[1]], designation: id, higher: '', info: '', roster: [], route: [], roe: 'hold' });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Lahing', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', 0), unit('punane', 'H', 0.005)] }));
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await page.evaluate((c: number[]) => { document.body.classList.add('hide-left', 'hide-right'); const m = (window as any).tkm.map; m.resize(); m.jumpTo({ center: [c[0] + 0.0025, c[1]], zoom: 14 }); }, mid);

    /** Riba ei ulatu kaardi peale ja selle kõrgus ei sõltu sisust. */
    const bar = () => page.evaluate(() => {
      const m = document.querySelector('#map')!, c = m.getBoundingClientRect(), b = document.querySelector('#battle')!.getBoundingClientRect(), out: string[] = [];
      for (const id of ['advice']) {
        const e = document.getElementById(id), r = e?.getBoundingClientRect();
        if (!e || !r) continue;
        if (m.contains(e) || r.top < c.bottom - 1) out.push(`${id} katab kaarti`);
        if (r.bottom > b.bottom + 1 || r.left < 0 || r.right > innerWidth + 1) out.push(`${id} ei mahu ribale`);
      }
      if (b.bottom > innerHeight + 1) out.push('riba ulatub ekraanist välja');
      return { out, map: Math.round(c.height), log: document.querySelectorAll('#radio .rep').length };
    });
    await page.waitForSelector('#radio');
    // Abiline avaneb ainult nupust (Markko 2026-12-28)
    expect(await page.locator('#advice').count()).toBe(0);
    await page.click('#assistBtn');
    const early = await bar();
    expect(early.out).toEqual([]);
    // mäng algab pausil; poole mängu minuti järel on nii ettekandeid kui ka abilise vihje
    const paused = async () => (await page.locator('.hud').textContent())!.includes('Paus');
    await page.keyboard.press('Space'); await expect.poll(paused).toBe(false);
    await press('[data-sp="5"]');
    // vihje mängumootorilt, mitte ainult üldine soovitus
    await page.waitForSelector('#advice .adv[data-id*=":"]', { timeout: 30_000 });
    await page.keyboard.press('Space'); await expect.poll(paused).toBe(true);
    expect((await bar()).log).toBeGreaterThan(0);
    const mark = (id: string) => page.evaluate(async (x: string) => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), d = await m.getSource('symbols').getData(), f = d.features.find((k: any) => k.properties.icon && k.properties.fid === x);
      if (!f) return null;
      const q = m.project(f.geometry.coordinates);
      return [q.x + r.left, q.y + r.top] as [number, number];
    }, id);
    const own = (await mark('sinine'))!, foe = (await mark('punane'))!;
    expect(foe).toBeTruthy();
    // kinnine ja lahtine logi: kumbki ei kata kaarti; sisu kasvades kaardi kõrgus ei muutu
    const late = await bar();
    expect([late.out, late.map]).toEqual([[], early.map]);
    await press('#radio .rhead'); await page.waitForTimeout(300);
    expect((await bar()).out).toEqual([]);
    await press('#radio .rhead'); await page.waitForTimeout(300);
    expect((await bar()).map).toBe(early.map);

    // paremklõps vastase märgil: menüü käib valitud üksuse kohta ja missioon läheb kohe sinna, teist klõpsu ei ole
    await page.mouse.click(...own); await page.waitForTimeout(400);
    await page.mouse.click(...foe, { button: 'right' });
    await page.waitForSelector('#unitMenu [data-ms]');
    expect(await page.locator('#unitMenu header b').first().textContent()).toContain('sinine');
    await press('#unitMenu [data-ms="seize"]');
    const goal = () => page.evaluate(async () => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), d = await m.getSource('routes').getData(), f = d.features.find((k: any) => k.geometry.type === 'LineString');
      if (!f) return null;
      const q = m.project(f.geometry.coordinates.at(-1));
      return [q.x + r.left, q.y + r.top];
    }) as Promise<number[] | null>;
    await expect.poll(async () => { const g = await goal(); return g ? Math.hypot(g[0] - foe[0], g[1] - foe[1]) : 999; }, { timeout: 10_000 }).toBeLessThan(25);

    // oma märgil avatud menüüst küsitakse sihtkohta nagu enne
    await page.mouse.click(...own, { button: 'right' });
    await page.waitForSelector('#unitMenu [data-ms]');
    await press('#unitMenu [data-ms="move"]');
    expect(await page.locator('#toast').textContent()).toContain('Klõpsa kaardil');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: autojuht on autos, peale läheb nii palju mehi, kui mahub, sihtkohas tullakse maha; auto kindlustuseks liivakotid.
  it.each([[1400, 900], [390, 844]])('autoga liikumine: liivakotid, kes peale läheb, vabad kohad ning sõida siia ja jalastu, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`auto${width}`, width, height), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const unit = (id: string, key: string, aff: string, dx: number, roster: string[] = [], org?: string) => ({ id, kind: 'symbol', layer: 'l', key, aff, echelon: key === 'man' ? '-' : 'B', hq: false, pos: [mid[0] + dx, mid[1]], designation: id, higher: '', info: '', roster, route: [], roe: 'hold', ...(org ? { org } : {}) });
    const nine = ['sl', 'asl', 'driver', 'mg', 'at', 'rifle', 'rifle', 'medic', 'rifle'];
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Auto', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [
      unit('auto', 'man', 'F', 0, ['driver'], 'b.1.1.1'), unit('esimene', 'inf', 'F', -0.002, nine, 'b.1.1.1'), unit('teine', 'inf', 'F', 0.002, nine, 'b.1.1.2'), unit('punane', 'inf', 'H', 0.035, nine)] }));
    const page = await ctx.newPage();
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    const look = () => page.evaluate((c: number[]) => { if (innerWidth < 800) document.body.classList.add('hide-left', 'hide-right'); const m = (window as any).tkm.map; m.resize(); m.jumpTo({ center: c, zoom: 15 }); }, mid);
    const mark = (id: string) => page.evaluate(async (x: string) => {
      const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), d = await m.getSource('symbols').getData(), f = d.features.find((k: any) => k.properties.icon && k.properties.fid === x);
      if (!f) return null;
      const q = m.project(f.geometry.coordinates);
      return [q.x + r.left, q.y + r.top] as [number, number];
    }, id);
    // koormuse all joonistab kaart hiljem: klõpsatakse alles siis, kui märk on oma kohas päriselt näha
    const drawn = (id: string) => page.evaluate(async (x: string) => {
      const m = (window as any).tkm.map, d = await m.getSource('symbols').getData(), f = d.features.find((k: any) => k.properties.icon && k.properties.fid === x);
      if (!f || m.isMoving()) return false;
      const q = m.project(f.geometry.coordinates); return m.queryRenderedFeatures([q.x, q.y], { layers: ['sym'] }).some((k: any) => k.properties.fid === x);
    }, id);
    const pick = async (id: string, o = {}) => { await expect.poll(() => drawn(id), { timeout: 10_000 }).toBe(true); await page.waitForTimeout(300); await page.mouse.click(...(await mark(id))!, o); await page.waitForTimeout(300); };

    // planeerimisel: liivakotid auto andmetes, selgitusega; jalaväel seda valikut ei ole
    await look(); await pick('auto');
    await page.waitForSelector('#pBags', { state: 'attached' });
    expect(await page.locator('label:has(#pBags) .info').count()).toBe(1);
    await press('#pBags');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).features.find((f: any) => f.id === 'auto').bags)).toBe(true);
    await pick('esimene'); expect(await page.locator('#pBags').count()).toBe(0);

    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    await look();
    // paremklõps autol: vabad kohad ja kes peale läheb. Juht on autos, seega on esimeses jaos 8 meest
    await pick('auto', { button: 'right' });
    await page.waitForSelector('#unitMenu .board');
    const text = () => page.locator('#unitMenu .board').innerText();
    expect(await text()).toContain('0/12'); expect(await text()).toContain('vabu kohti 12'); expect(await text()).toContain('Kindlustus: liivakotid');
    expect(await page.locator('#unitMenu [data-board="esimene"]').innerText()).toContain('(8)');
    expect(await page.locator('#unitMenu [data-o="dropoff"]').count()).toBe(0);
    await page.screenshot({ path: join(process.env.SHOTS ?? data, `peale-${width}.png`) });
    await press('#unitMenu [data-board="esimene"]');
    // mäng käima: jagu läheb jalgsi auto juurde ja peale
    await page.keyboard.press('Space'); await press('[data-sp="10"]');
    await expect.poll(() => page.locator('#right .board').first().textContent(), { timeout: 40_000 }).toContain('8/12');
    await page.keyboard.press('Space');
    // teine jagu on 9-meheline ja kõik ei mahu: pakutakse nelja meest
    await pick('auto', { button: 'right' });
    expect(await page.locator('#unitMenu [data-board="teine"]').innerText()).toContain('4 meest 9-st');
    // nupud ei ulatu menüüst ega menüü kaardilt välja
    expect(await page.evaluate(() => { const m = document.querySelector('#unitMenu')!.getBoundingClientRect(); return [...document.querySelectorAll('#unitMenu button')].filter((b) => { const r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.right > m.right + 1 || r.left < m.left - 1; }).map((b) => b.textContent); })).toEqual([]);
    await page.screenshot({ path: join(process.env.SHOTS ?? data, `soida-${width}.png`) });
    await press('#unitMenu [data-o="dropoff"]');
    const at = (await mark('auto'))!;
    await page.mouse.click(at[0], at[1] - 150);
    await expect.poll(() => page.locator('#right .board').first().textContent()).toContain('Sihtkohas tullakse maha');
    await page.keyboard.press('Space');
    await expect.poll(() => page.locator('#right .board').first().textContent(), { timeout: 40_000 }).toContain('0/12');
    await page.keyboard.press('Space');
    expect(await mark('esimene')).toBeTruthy();
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

  // Markko 2026-12-29: kiiruse nuppu ei leidnud üles, sisse suumides ei olnud mehi näha ja toimuva kohal ei olnud punast ringi.
  it.each([[1400, 900], [950, 700], [620, 800], [390, 844], [320, 640]])('lahing: kiirus ülaribal, mehed ikoonidega ja punane ring märkega, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`kiirus${width}`, width, height), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const unit = (id: string, aff: string, dx: number) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: [mid[0] + dx, mid[1]], designation: id, higher: '', info: '', roster: [], route: [], roe: 'free' });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Kiirus', briefs: {}, layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', 0), unit('punane', 'H', 0.003)] }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' }); await page.waitForSelector('#clockCtl .spd');
    await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.map.resize(); });

    // kiiruse nupud on kerimata näha ja hiirega vajutatavad, kell jääb samuti näha
    expect(await topbar(page)).toEqual([]);
    expect(await page.evaluate(() => [...document.querySelectorAll('#clockBtn, #clockCtl .spd, #clockCtl [data-run]')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width && !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }).map((e) => e.id || e.textContent))).toEqual([]);
    const speed = () => page.locator('#clockCtl .spd').textContent();
    expect(await speed()).toBe('1×');
    await page.locator('#clockCtl [data-run]').last().click(); await expect.poll(speed).toBe('1,5×');
    await page.locator('#clockCtl [data-run]').last().click(); await expect.poll(speed).toBe('2×');
    await page.locator('#clockCtl [data-run="1.5"]').click(); await expect.poll(speed).toBe('1,5×');

    // sisse suumides on kõik kaheksa meest oma ikooniga, kaugemal on jagu üks märk
    const men = async (zoom: number) => {
      await page.evaluate(([c, z]: any) => (window as any).tkm.map.jumpTo({ center: c, zoom: z }), [mid, zoom]);
      return page.evaluate(async () => (await (window as any).tkm.map.getSource('symbols').getData()).features.filter((f: any) => f.properties.fid === 'sinine' && String(f.properties.icon).startsWith('man|')).length);
    };
    await expect.poll(() => men(15)).toBe(0);
    await expect.poll(() => men(17)).toBe(8);
    await expect.poll(() => men(19)).toBe(8);

    // tulevahetus: ring ja märge on kaardil näha, tingmärkide all
    await men(15); await page.keyboard.press('Space');
    const marks = () => page.evaluate(() => (window as any).tkm.map.queryRenderedFeatures({ layers: ['act-ring', 'act-text'] }).map((f: any) => f.properties.text));
    await expect.poll(marks, { timeout: 20_000 }).toContainEqual(expect.stringMatching(/laskmine|tule all/i));
    expect(await page.evaluate(() => { const l = (window as any).tkm.map.getStyle().layers.map((x: any) => x.id); return l.indexOf('act-text') < l.indexOf('sym'); })).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: terve Eesti vaates olid näha jaod; suumi märgistus, tasemed suumi järgi, kes on näha ja ikooni suurus peavad olema luubi kõrval.
  it.each([['plaan', 1400, 900], ['mäng', 1400, 900], ['plaan', 390, 844]])('suumi näit ja tasemed: %s, ekraan %i x %i', async (where, width, height) => {
    const play = where === 'mäng', ctx = await fresh(`suum${play ? 'm' : 'p'}${width}`, width, height, true), errors: string[] = [];
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Suum' }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    if (play) {
      const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
      await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo'); await page.waitForSelector('#clockCtl .spd');
    }
    await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.map.resize(); });
    const mid = await page.evaluate(() => (window as any).tkm.store.plan.features.find((f: any) => f.kind === 'symbol' && f.aff === 'F' && f.key === 'inf').pos);
    /** Mitu märki on igal tasemel (sinised ja punased koos) , väikseima koondatud märgi ja suurima üksikvõitleja raadius. */
    const marks = async (zoom: number) => {
      await page.evaluate(([c, z]: any) => (window as any).tkm.map.jumpTo({ center: c, zoom: z }), [mid, zoom]);
      await page.waitForTimeout(150);
      return page.evaluate(async () => {
        const fs = (await (window as any).tkm.map.getSource('symbols').getData()).features.filter((f: any) => f.properties.icon);
        const grp = fs.filter((f: any) => String(f.properties.fid).startsWith('grp:')), r = (l: any[]) => Math.max(0, ...l.map((f: any) => f.properties.r)), men = fs.filter((f: any) => String(f.properties.icon).startsWith('man|'));
        return { grp: grp.length, single: fs.filter((f: any) => f.properties.whole).length - grp.length, parts: fs.filter((f: any) => f.properties.slots && !String(f.properties.icon).startsWith('man|')).length, men: men.length, rGrp: Math.min(...grp.map((f: any) => f.properties.r)), rMen: r(men) };
      });
    };
    const label = () => page.locator('.zoomlevel > button').innerText().then((x: string) => x.replace(/\s+/g, ' '));
    // 1. näit luubi kõrval; 2. igal suumil oma tase
    const far = await marks(7); expect(await label()).toBe('0,004x Kompanii');
    expect(far.single, 'terve Eesti vaates ei ole jagusid').toBe(0); expect(far.grp).toBeGreaterThanOrEqual(2);
    expect((await marks(13)).single).toBe(0); expect(await label()).toBe('0,25x Kompanii');
    const plt = await marks(14); expect(await label()).toBe('0,5x Rühm'); expect(plt.grp).toBeGreaterThan(far.grp);
    const sqd = await marks(15); expect(await label()).toBe('1x Jagu'); expect(sqd.grp).toBe(0); expect(sqd.single).toBeGreaterThan(plt.grp);
    expect((await marks(16)).parts).toBeGreaterThan(0); expect(await label()).toBe('2x Pooljagu');
    await marks(16.585); expect(await label()).toBe('3x Meeskond');
    const men = await marks(17); expect(await label()).toBe('4x Üksikvõitleja'); expect(men.men).toBeGreaterThan(0);

    // näit ja lahti aken on tervenisti näha ega jää teiste nuppude alla
    const seen = () => page.evaluate(() => ['.zoomlevel > button', '.maplibregl-ctrl-zoom-in', '.layerpick > button', '.placefind > button'].filter((x) => { const e = document.querySelector(x)!, r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
    expect(await seen()).toEqual([]);
    await page.click('.zoomlevel > button');
    expect(await page.evaluate(() => { const p = document.querySelector('.zoompop')!, r = p.getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, wide: p.scrollWidth <= p.clientWidth, top: p.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 20)) }; })).toEqual({ in: true, wide: true, top: true });
    if (process.env.SHOT) { await marks(14); await page.screenshot({ path: `${process.env.SHOT}/suum-${where}-${width}.png` }); await marks(17); }
    // kiirnupp viib suumile
    await page.click('[data-zx="0.5"]'); await expect.poll(label).toBe('0,5x Rühm');
    // 3. millisest suumist: jaod juba 0,5x juures
    await page.selectOption('[data-zfrom="sqd"]', '14'); expect((await marks(14)).grp).toBe(0); expect(await label()).toBe('0,5x Jagu');
    await page.selectOption('[data-zfrom="sqd"]', '15');
    // 4. keda: vastase rühmad välja, siis on 0,5x juures kolme rühma asemel üks kompanii
    await page.click('[data-ze="plt"]'); expect((await marks(14)).grp).toBeLessThan(plt.grp); await page.click('[data-ze="plt"]');
    await page.click('[data-zl="0"]'); expect((await marks(17)).men).toBe(0); await page.click('[data-zl="0"]');
    // 5. ikooni suurus: rühm eraldi ja kõik korraga, ka üksikvõitleja
    await page.click('[data-zs="plt"][data-d="1"]'); expect((await marks(14)).rGrp).toBeGreaterThan(plt.rGrp);
    await page.click('[data-zs="ind"][data-d="1"]'); await page.click('[data-zs="ind"][data-d="1"]'); const bigger = (await marks(17)).rMen; expect(bigger).toBeGreaterThan(men.rMen);
    await page.locator('[data-zall]').evaluate((e: HTMLInputElement) => { e.value = '40'; e.dispatchEvent(new Event('input')); }); expect((await marks(17)).rMen).toBeGreaterThan(bigger);
    // koondatud märgi klõps valib kõik selle all olevad üksused
    if (!play && width > 900) {
      await page.keyboard.press('Escape'); await page.mouse.click(700, 760); await marks(14);
      const at = await page.evaluate(async () => { const m = (window as any).tkm.map, r = m.getCanvas().getBoundingClientRect(), f = (await m.getSource('symbols').getData()).features.find((x: any) => /^grp:b/.test(x.properties.fid)), q = m.project(f.geometry.coordinates); return [q.x + r.left, q.y + r.top]; });
      await page.waitForTimeout(400); await page.mouse.click(at[0], at[1]);
      await expect.poll(() => page.evaluate(async () => (await (window as any).tkm.map.getSource('symbols').getData()).features.some((x: any) => /^grp:b/.test(x.properties.fid) && x.properties.sel))).toBe(true);
    }
    // valikud jäävad alles
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-settings')!)); expect([kept.symbolSize, kept.rel.plt, kept.levels[0].rel]).toEqual([40, 1.25, 1.2]);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-29: kell, paus, nähtavus, mängija ning S1 ja S2 olid eri ridadel.
  // Markko 2026-12-30: kiiruse riba kaardil kustutada, sest see on juba üleval kella juures.
  it('lahing: kaardi ülaserva aknad on ühel real, kursori all suureneb ainult üks ja kiirus on ainult ülaribal', async () => {
    const ctx = await fresh('uksrida', 1500, 900), errors: string[] = [];
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Rida' }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#clockCtl .spd'); await page.waitForSelector('#whoami');
    const row = () => page.evaluate(() => {
      const all = [...document.querySelectorAll('#mapshow .msh, .hud .tile, #whoami, .maplibregl-ctrl-top-right .placefind')].map((e) => ({ id: e.id || e.className, r: e.getBoundingClientRect() })).filter((x) => x.r.width).sort((a, b) => a.r.left - b.r.left);
      const out = all.slice(1).filter((x, i) => x.r.left < all[i].r.right - 0.5).map((x) => `${x.id} kattub eelmisega`), tiles = all.filter((x) => !x.id.includes('placefind'));
      if (new Set(tiles.map((x) => Math.round(x.r.top))).size > 1) out.push('eri kõrgusel');
      return { out, ids: tiles.map((x) => x.id), left: tiles.map((x) => Math.round(x.r.left)) };
    });
    // mõlemad menüüd lahti ja siis kinni, eri laiusega kaart
    for (const [width, open] of [[1700, true], [1400, true], [1400, false], [1000, false], [830, false], [700, false], [640, false]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((o: boolean) => { for (const c of ['hide-left', 'hide-right']) document.body.classList.toggle(c, !o); (window as any).tkm.map.resize(); }, open);
      await page.mouse.move(width / 2, 500); await page.waitForTimeout(200);
      const now = await row();
      expect(now.out, `laius ${width}, menüüd ${open ? 'lahti' : 'kinni'}`).toEqual([]);
      for (const x of ['whoami', 'tile el', 'showF', 'showH', 'msh fs']) expect(now.ids.some((k: string) => k.includes(x)), x).toBe(true);
      // kiirus on ainult ülaribal ja paus koos sellega hiirega vajutatav
      expect(await page.locator('#map [data-run]').count()).toBe(0);
      expect(await page.evaluate(() => [...document.querySelectorAll('#clockCtl [data-run], #clockCtl .spd')].map((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }))).toEqual([true, true, true, true]);
      // teised aknad jäävad paigale
      for (const sel of ['.hud .el', '#whoami', '#mapshow .showF', '#mapshow .fs']) {
        await page.hover(sel); await page.waitForTimeout(50);
        const size = await page.locator(`${sel}`).evaluate((e: HTMLElement) => { const b = e.querySelector('.big'); return b ? b.getBoundingClientRect().height : e.getBoundingClientRect().height; });
        expect(size, `${sel} suureneb`).toBeGreaterThan(36);
        const hov = await row();
        expect(hov.left.filter((x: number, k: number) => Math.abs(x - now.left[k]) > 2)).toEqual([]);
        // suurenenud aken ei kata kella, punkte ega teisi naabreid (serveri kontroll 2026-12-31)
        expect(await page.evaluate((x: string) => {
          const me = document.querySelector(x)!, b = me.querySelector('.big')!.getBoundingClientRect(), m = me.getBoundingClientRect();
          return [...document.querySelectorAll('#mapshow .msh, .hud .tile, #whoami, .maplibregl-ctrl-top-right > *')].filter((e) => e !== me && !e.contains(me)).filter((e) => { const r = e.getBoundingClientRect(); return r.width && [b, m].some((q) => q.left < r.right - 0.5 && r.left < q.right - 0.5 && q.top < r.bottom - 0.5 && r.top < q.bottom - 0.5); }).map((e) => e.id || e.className);
        }, sel), `${sel} katab, laius ${width}`).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.locator('#clockCtl [data-run]').last().click();
    await expect.poll(() => page.locator('#clockCtl .spd').textContent()).toBe('1,5×');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-30: ENDEX nupureas lõpetab mängu ja näitab kokkuvõtet, kerimine jääb tööle; „Planeeri uuesti“ ja „Alusta mängu uuesti“.
  it.each([[1400, 900], [390, 844]])('ENDEX: kinnitus, kokkuvõte, kerimine ja uuesti alustamine, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`endex${width}`, width, height), errors: string[] = [], wide = width > 900;
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Lõpp' }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    const code = () => page.evaluate(() => sessionStorage.getItem('tkm-code')), clock = () => page.locator('#clockBtn').textContent();
    // telefonis on ENDEX kiirmenüüs, sest ülaribale see ei mahu
    const end = page.locator(wide ? '#clockCtl [data-endex]' : '#quick [data-endex]'); await end.waitFor();
    expect(await page.locator(wide ? '#quick [data-endex]' : '#clockCtl [data-endex]').isVisible()).toBe(false);
    await press('[data-sp="30"]'); await press('#clockCtl [data-run="pause"]');
    await expect.poll(clock, { timeout: 30_000 }).toMatch(/0[3-9]:\d\d|10:0[3-9]/);
    // topeltklõps mängu ei lõpeta, teine teadlik vajutus lõpetab
    await end.evaluate((e: HTMLElement) => { e.click(); e.click(); });
    await expect.poll(() => end.textContent()).toBe('Lõpetan? Vajuta uuesti');
    await page.waitForTimeout(700); expect(await page.locator('#banner').count()).toBe(0);
    await end.click(); await page.waitForSelector('#banner');
    const text = await page.locator('#banner').innerText();
    for (const x of ['ENDEX', 'Kestnud', 'Punktid', 'Kaotatud mehi', 'Mis juhtus']) expect(text).toContain(x);
    expect(await page.evaluate(() => { const r = document.querySelector('#banner > div')!.getBoundingClientRect(), m = document.querySelector('#map')!.getBoundingClientRect(); return r.top >= m.top && r.bottom <= m.bottom; })).toBe(true);
    // lõpu nupud ei lükka „Logi välja“ nuppu peitu (serveri kontroll 2026-12-31)
    if (wide) for (const w of [1920, 1600, 1500, 1400]) {
      await page.setViewportSize({ width: w, height }); await page.waitForTimeout(100);
      expect(await page.evaluate(() => { const top = document.querySelector('#top')!.getBoundingClientRect(); return ['#logoutBtn', '#roleBtn', '#clockCtl [data-again="game"]'].filter((x) => { const r = document.querySelector(x)!.getBoundingClientRect(); return !r.width || r.right > top.right + 0.5 || r.left < top.left; }); }), `laius ${w}`).toEqual([]);
    }
    // kerimine pärast lõppu
    const first = await code(), at = clock, over = await at();
    await page.locator('#clockCtl [data-rw="-1"]').click(); await page.waitForSelector('#aarbar');
    const back = await at(); expect(back).not.toBe(over);
    await page.locator('#clockCtl [data-rw="-1"]').click(); await expect.poll(at).not.toBe(back);
    await page.locator('#clockCtl [data-rw="1"]').click(); await expect.poll(at).toBe(back);
    await press('#clockCtl [data-info]'); expect(await page.locator('.infopop').textContent()).toContain('ENDEX'); await page.keyboard.press('Escape');
    // sama mäng algusest: uus kood, kell nullis, vana salvestis alles
    await press('#clockCtl [data-again="game"]'); await expect.poll(code).toMatch(/^(?!null)/);
    const second = await code(); expect(second).not.toBe(first);
    await expect.poll(clock).toMatch(/00:00/); await end.waitFor();
    // tagasi algplaani juurde
    const finish = async () => { await press('[data-endex]'); await page.waitForTimeout(700); await press('[data-endex]'); await page.waitForSelector('#banner'); };
    await finish(); await press('#banner [data-again="plan"]');
    await expect.poll(() => page.locator('#planName').inputValue()).toBe('Lõpp');
    // vana mäng teises brauseris või pärast plaani muutmist: algseisust saab uue plaani
    await page.evaluate(() => { for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close(); });
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo'); await end.waitFor();
    await page.evaluate(() => sessionStorage.removeItem('tkm-planof')); await finish(); await press('#banner [data-again="plan"]');
    await page.waitForFunction(() => document.querySelector('dialog[open]') || (document.querySelector('#planName') as HTMLInputElement).value === 'Lõpp uuesti');
    if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] button').nth(1).click();
    await expect.poll(() => page.locator('#planName').inputValue()).toBe('Lõpp uuesti');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

  // Markko 2027-01-01: ettevalmistatud mängul peab olema kood, millega mängijad liituvad ning poole ja rolli valivad.
  it.each([[1400, 900], [390, 844]])('valmis mängul on liitumiskood ja liituja valib poole ning rolli, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`kood${width}`, width, height, true), errors: string[] = [], ours = `Koodiga ${width}`, { scenarioFromPlan } = await import('../src/session'), { serializeScenario } = await import('@tkm/engine');
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })));
    const data = { ...presetPlan('defend', blankTerrain()), name: ours };
    expect((await ctx.request.post(`${base}/api/ops/publish`, { data: { name: ours, data, scenario: serializeScenario(scenarioFromPlan(data, true)) } })).ok()).toBe(true);
    const start = async (c: typeof ctx, hash = '') => { const p = await c.newPage(); p.on('pageerror', (e: Error) => errors.push(e.message)); await p.goto(base + hash); await p.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 }); return p; };
    const shot = async (p: any, n: string) => { if (process.env.PILDID) { await p.waitForTimeout(600); await p.screenshot({ path: `${process.env.PILDID}/${n}-${width}.png` }); } };
    const inside = (p: any, sel: string) => p.locator(sel).evaluate((d: HTMLElement) => d.scrollWidth <= d.clientWidth + 1 && [...d.querySelectorAll('button')].filter((b) => b.checkVisibility()).every((b) => b.getBoundingClientRect().right <= innerWidth + 1));
    const boss = await start(ctx), press = (p: any, sel: string) => p.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    const list = async () => { if (!(await boss.locator('#fOps').count())) await press(boss, '#saveNow'); await boss.locator('#fOps').waitFor({ state: 'attached' }); await press(boss, '#fOps'); await boss.locator('.gl-pick', { hasText: ours }).evaluate((e: HTMLElement) => e.click()); };
    await list(); await boss.locator('[data-ocode]').click();
    const code = (await boss.locator('.opcode .code').textContent())!;
    expect(code).toMatch(/^[A-Z2-9]{6}$/); expect(await inside(boss, 'dialog.games')).toBe(true);
    expect(await boss.locator('.opcode [data-copy]').evaluateAll((l) => l.map((b) => (b as HTMLElement).dataset.copy))).toEqual([code, `${base}/#join=${code}`]);
    await shot(boss, 'kood');

    // mängija, kelle roll on sinine, liitub koodiga ja valib punase poole ning teise ametikoha
    const other = await fresh(`liituja${width}`, width, height);
    await other.addInitScript(() => { if (!localStorage.getItem('tkm-role')) localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); });
    const p = await start(other); await press(p, '#mPlay'); await p.locator('#gCode').fill(code.toLowerCase()); await press(p, '#gJoin');
    await p.locator('.joinas [data-v="r"]').click();
    const post = await p.locator('.joinas [data-rp="post"] option').nth(2).getAttribute('value'); await p.locator('.joinas [data-rp="post"]').selectOption(post!);
    const node = await p.locator('.joinas [data-rp="unit"]').inputValue(); expect(node).toMatch(/^r\./); expect(await inside(p, 'dialog.joinas')).toBe(true); await shot(p, 'liitun');
    await p.locator('.joinas [data-ask="go"]').click(); await p.waitForSelector('#gQuit', { state: 'attached' });
    expect(await p.evaluate(() => JSON.parse(localStorage.getItem('tkm-role')!))).toEqual({ kind: 'side', side: 'r', node });
    await expect.poll(() => p.locator('#roleBtn b').getAttribute('class')).toBe('t-r');

    // mängu juht näeb sama koodi edasi ja läheb ise sama mängu
    await press(boss, 'dialog.games [data-x]'); await list(); expect(await boss.locator('.opcode .code').textContent()).toBe(code); expect(await boss.locator('.opcode').innerText()).toContain('Punane 1');
    await press(boss, '.opcode [data-oj]'); await boss.locator('.joinas [data-ask="go"]').click(); await boss.waitForSelector('#gQuit', { state: 'attached' });
    expect(await boss.locator('#rb_players .code').textContent()).toBe(code);
    expect(errors).toEqual([]);
    for (const c of [ctx, other]) await c.close();
  }, 120_000);

  // Markko 2027-01-01: vaatleja on väiksem nupp Sinise, Punase ja mängu juhi kõrval; näeb mõlemat poolt reaalajas, sekkuda ei saa, koodi annab admin.
  it.each([[1400, 900], [390, 844]])('vaatleja: kood mängu juhilt, mõlema poole menüüd ja käsud reaalajas, muuta ei saa, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`vjuht${width}`, width, height, true), errors: string[] = [], ours = `Vaadatav ${width}`, { scenarioFromPlan } = await import('../src/session'), { serializeScenario } = await import('@tkm/engine');
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })));
    const data = { ...presetPlan('defend', blankTerrain()), name: ours };
    expect((await ctx.request.post(`${base}/api/ops/publish`, { data: { name: ours, data, scenario: serializeScenario(scenarioFromPlan(data, true)) } })).ok()).toBe(true);
    const open = async (c: typeof ctx, hash = '') => { const p = await c.newPage(); p.on('pageerror', (e: Error) => errors.push(e.message)); await p.goto(base + hash); return p; };
    const press = (p: any, sel: string) => p.locator(sel).first().evaluate((e: HTMLElement) => e.click()), shot = async (p: any, n: string) => { if (process.env.PILDID) { await p.waitForTimeout(800); await p.screenshot({ path: `${process.env.PILDID}/${n}-${width}.png` }); } };
    const boss = await open(ctx); await boss.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    if (!(await boss.locator('#fOps').count())) await press(boss, '#saveNow');
    await boss.locator('#fOps').waitFor({ state: 'attached' }); await press(boss, '#fOps'); await boss.locator('.gl-pick', { hasText: ours }).evaluate((e: HTMLElement) => e.click());
    await boss.locator('[data-ocode]').click(); const code = (await boss.locator('.opcode .code').first().textContent())!;
    await boss.locator('.opcode [data-wcode]').click(); await boss.locator('.watchbox .code').waitFor();
    const watch = (await boss.locator('.watchbox .code').textContent())!; expect(watch).toMatch(/^[A-Z2-9]{8}$/); await shot(boss, 'vaatleja-kood');

    // kontoga: nupp on väljal A teistest väiksem, vale kood jääb aknasse, õige viib mängu
    const other = await fresh(`vaatleja${width}`, width, height); await other.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })));
    const p = await open(other); await p.waitForSelector('#left [data-watchgo]', { state: 'attached' });
    if (width > 800) expect(await p.evaluate(() => { const h = (q: string) => document.querySelector(`#left .rs ${q}`)!.getBoundingClientRect(); const w = h('.p-watch'), b = h('.p-b'); return w.height < b.height && w.width <= b.width + 30 && w.width > 0; })).toBe(true);
    await press(p, '#left [data-watchgo]'); await p.fill('#wtIn', code); await p.click('#wtGo'); await expect.poll(() => p.locator('.joinas .err').textContent()).toContain('8 märki'); await shot(p, 'vaatleja-kusib'); expect(await p.evaluate(() => (window as any).tkmNoInfo())).toEqual([]);
    await p.fill('#wtIn', watch.toLowerCase()); await p.click('#wtGo'); await p.waitForSelector('#gQuit', { state: 'attached' });
    await expect.poll(() => p.locator('#whoami .sm').textContent()).toContain('VAATLEJA'); expect(await p.locator('#roleBtn b').textContent()).toBe('Vaatleja');
    expect(await p.locator('#left .lcol').count()).toBe(2);

    // mängu juht paneb mängu käima ja punane mängija annab käsu: vaatleja näeb mõlemat kohe
    await boss.evaluate(([c]: string[]) => new Promise<void>((ok) => {
      const ws = (window as any).juht = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code: c, role: { kind: 'admin' } }));
      ws.onmessage = (e: MessageEvent) => { const m = JSON.parse(e.data); if (m.t !== 'joined') return; const u = m.scenario.units.find((x: any) => x.side === 'r' && m.cmd.includes(x.id)); ws.send(JSON.stringify({ t: 'control', paused: false })); ws.send(JSON.stringify({ t: 'order', order: { kind: 'move', unitId: u.id, to: [1500, 1500] } })); ok(); };
    }), [code]);
    const sec = async (id: string) => { const h = p.locator(`#left [data-sec="${id}"]`).first(); if (await h.getAttribute('aria-expanded') === 'false') await h.evaluate((e: HTMLElement) => e.click()); };
    await sec('log'); await sec('acts'); await expect.poll(() => p.locator('#left [data-s="acts"]').first().textContent()).toContain(`vjuht${width}`);
    await sec('run'); await sec('adm'); await expect.poll(() => p.locator('#gPause').first().evaluate((b: HTMLButtonElement) => b.disabled && b.classList.contains('on'))).toBe(true);
    expect(await p.locator('#left [data-sp]:not([disabled]), #left [data-jp]:not([disabled]), #gEnd, #left [data-ad], #gVision').count()).toBe(0); await shot(p, 'vaatleja-mangus');
    await p.keyboard.press('Space'); await p.waitForTimeout(200); expect(await p.locator('#gPause').first().evaluate((b: HTMLElement) => b.classList.contains('on'))).toBe(true);
    // oma vaade: ainult punase silmadega
    await p.locator('#gEye').first().evaluate((e: HTMLSelectElement) => { e.value = 'memory'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.locator('#left [data-eyes="r"]').first().waitFor({ state: 'attached' });

    // ilma kontota avab link kohe vaate: poolt ja üksust ei küsita. Uus konto leiab nupu rolli valikust
    const guest = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), g = await open(guest, `/#join=${watch}`);
    await g.fill('#cName', 'Külaline'); await g.locator('#codeForm [type=submit]').click(); await g.waitForSelector('#gQuit', { state: 'attached' }); await expect.poll(() => g.locator('#whoami .sm').textContent()).toContain('VAATLEJA');
    const newbie = await fresh(`uusvaatleja${width}`, width, height), q = await open(newbie); await q.locator('#gate .sides .sw').click(); await shot(q, 'vaatleja-rollivalik'); await q.fill('#lWatch', watch); await q.click('#lGo'); await q.waitForSelector('#gQuit', { state: 'attached' });

    // tühistatud kood viib vaatlejad mängust välja
    expect((await ctx.request.post(`${base}/api/games/watch`, { data: { code, on: false } })).ok()).toBe(true);
    await p.waitForSelector('#gStart', { state: 'attached' });
    expect(errors).toEqual([]);
    for (const c of [ctx, other, guest, newbie]) await c.close();
  }, 150_000);

  it('vaatleja TOM-i planeerimisel: mõlema poole käsud täituvad tema ees, kirjutada ega etappi vahetada ei saa ka admini kontoga', async () => {
    const ctx = await fresh('tomvaatleja', 1400, 900, true), errors: string[] = [];
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })));
    const { scenarioFromPlan } = await import('../src/session'), { serializeScenario } = await import('@tkm/engine');
    const data = { ...presetPlan('defend', blankTerrain()), name: 'Vaadatav TOM', tom: { on: true, thinkMin: 15, planMin: 30, moveM: 300, clock: 'plan', weather: 'plan' } } as ReturnType<typeof presetPlan>, post = async (path: string, d: object) => (await ctx.request.post(base + path, { data: d })).json();
    const { op } = await post('/api/ops/publish', { name: data.name, data, scenario: serializeScenario(scenarioFromPlan(data, true)) }), { code } = await post('/api/ops/code', { id: op.id }), { watch } = await post('/api/games/watch', { code, on: true });
    const host = await ctx.newPage(); await host.goto(base);
    const say = (k: string, m: object) => host.evaluate(([n, x]: any[]) => (window as any)[n].send(JSON.stringify(x)), [k, m]);
    for (const [k, role] of [['juht', { kind: 'admin' }], ['mees', { kind: 'side', side: 'r', node: 'r' }]] as const) await host.evaluate(([n, c, r]: any[]) => new Promise<void>((ok) => {
      const ws = (window as any)[n] = new WebSocket(location.origin.replace('http', 'ws') + '/ws'); ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code: c, role: r })); ws.onmessage = (e: MessageEvent) => { if (JSON.parse(e.data).t === 'joined') ok(); };
    }), [k, code, role]);
    const p = await ctx.newPage(); p.on('pageerror', (e: Error) => errors.push(e.message)); await p.goto(`${base}/#join=${watch}`);
    await p.waitForSelector('#tomwait'); expect(await p.locator('#tomStart').count()).toBe(0); expect(await p.locator('#tomwait').textContent()).not.toContain(watch);
    await say('juht', { t: 'control', next: true }); await p.waitForSelector('#left .lcol.c-r [data-s="own"]', { state: 'attached' });
    const brief = { ...emptyBrief(), text: { order: 'PUNASE UUS KÄSK' } };
    await say('mees', { t: 'plan', data: { layers: [], features: [], brief }, part: { units: [], graphics: [], brief } });
    await expect.poll(() => p.locator('#left').evaluate((l: HTMLElement) => l.textContent! + [...l.querySelectorAll('textarea')].map((x) => x.value).join())).toContain('PUNASE UUS KÄSK');
    for (let i = 0; i < 80 && await p.evaluate(() => { const b = document.querySelector<HTMLElement>('#left [data-sec][aria-expanded="false"]'); b?.click(); return !!b; }); i++) await p.waitForTimeout(20);
    expect(await p.locator('#left :is(textarea, input[type=text]):not([disabled]):not([readonly]), #tomNext, #tomPause, #tomReady, #left [data-draw]:not([disabled])').count()).toBe(0);
    if (process.env.PILDID) await p.screenshot({ path: `${process.env.PILDID}/vaatleja-tom.png` });
    expect(errors).toEqual([]); await ctx.close();
  }, 90_000);

  // Markko 2027-01-01: plaani ja mängu saab ümber nimetada ja uue nimega kopeerida, mängust saab plaani, millega uute mängijatega mängida.
  it.each([[1400, 900], [390, 844]])('plaani ja mängu uus nimi, koopia ja plaan mängust, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`nimed${width}`, width, height, true), errors: string[] = [], ours = `Valmis ${width}`;
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })));
    await ctx.request.post(`${base}/api/plans/save`, { data: { name: 'Vana', data: { ...presetPlan('defend', blankTerrain()), name: 'Vana' } } });
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click()), title = () => page.locator('#planName').inputValue();
    const plans = async () => (await (await ctx.request.get(`${base}/api/plans`)).json()).plans as { id: number; name: string }[];
    const sec = async (sel: string) => { if (!(await page.locator(sel).count())) await press(sel === '#fRes' ? '#right [data-sec="replay"]' : '#saveNow'); await page.locator(sel).waitFor({ state: 'attached' }); await press(sel); };
    /** Nimekirja esimene mäng eelvaatesse; arvutis on see seal kohe. */
    const first = async () => { await page.waitForSelector('.gl-pick'); if (width < 800) await press('.gl-pick'); };
    /** Nime küsimus: pakutud nimi, uus nimi ja kinnitus. */
    const name = async (offer: string, to: string) => { await expect.poll(() => page.locator('#askName').inputValue()).toBe(offer); await page.fill('#askName', to); await page.keyboard.press('Enter'); await page.waitForSelector('#askName', { state: 'detached' }); };
    /** Akna nupud mahuvad ekraanile ega kattu. */
    const fits = async (what: string) => {
      if (process.env.PILDID) await page.screenshot({ path: `${process.env.PILDID}/${what}-${width}.png` });
      expect(await page.evaluate(() => {
        const d = [...document.querySelectorAll('dialog[open]')].at(-1)!, box = d.getBoundingClientRect(), all = [...d.querySelectorAll('button')].filter((b) => b.checkVisibility() && /* keritava nimekirja peidetud read */ !b.matches('.gl-pick')).map((b) => b.getBoundingClientRect()).filter((r) => r.width), out: string[] = [];
        if (d.scrollWidth > d.clientWidth + 1) out.push('aken läheb laiusest üle');
        all.forEach((a, i) => { if (a.right > box.right + 1 || a.right > innerWidth) out.push(`nupp ${i} on väljas`); for (const b of all.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`nupud ${i} kattuvad`); });
        return out;
      }), what).toEqual([]);
    };

    await sec('#fSrvList'); await press('[data-po]'); await expect.poll(title).toBe('Vana');
    // lahti oleval plaanil on salvestamata muudatus: see jääb alles, tagasivõtmine vana nime tagasi ei too
    await page.evaluate(() => { const w = document.querySelector('#planName') as HTMLInputElement; w.value = 'Pooleli'; w.dispatchEvent(new Event('change')); });
    await sec('#fSrvList'); await page.waitForSelector('dialog .mine'); await fits('plaanid'); await press('[data-pn]'); await fits('nimi'); await name('Vana', 'Uus nimi');
    await expect.poll(title).toBe('Uus nimi'); await expect.poll(async () => (await plans()).map((p) => p.name)).toEqual(['Uus nimi']);
    await page.waitForSelector('dialog .mine');
    await press('[data-pc]'); await name('Uus nimi 2', 'Teine'); await expect.poll(async () => (await plans()).map((p) => p.name).sort()).toEqual(['Teine', 'Uus nimi']);
    expect(await title()).toBe('Uus nimi');
    await press('#pClose'); await page.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
    expect(await title()).toBe('Uus nimi');

    // mäng: lõpust plaan uue nimega, siis mängu enda nimi
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.locator('[data-endex]').first().waitFor({ state: 'attached' });
    await press('[data-sp="30"]'); await press('#clockCtl [data-run="pause"]'); await page.waitForTimeout(2500);
    await press('[data-endex]'); await page.waitForTimeout(700); await press('[data-endex]'); await page.waitForSelector('#banner'); await press('#banner [data-again="plan"]');
    await expect.poll(title).toBe('Uus nimi');
    await sec('#fRes'); await first(); await page.waitForSelector('[data-ap]'); await page.waitForSelector('.gl-mini[data-units="36"]'); await page.waitForTimeout(600); await fits('tulemused');
    await press('[data-ap]'); await name('Uus nimi', 'Kordus'); await page.waitForFunction(() => (document.querySelector('#planName') as HTMLInputElement).value === 'Kordus' || document.querySelector('[data-ask]'));
    if (await page.locator('[data-ask="drop"]').count()) await press('[data-ask="drop"]');
    await expect.poll(title).toBe('Kordus'); await page.waitForSelector('#saveNow.saved'); expect((await plans()).map((p) => p.name)).toContain('Kordus');
    const copy = await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!)); expect(copy.features.filter((f: any) => f.kind === 'symbol').length).toBeGreaterThan(3); expect(copy.op).toBeUndefined();
    await sec('#fRes'); await first(); await press('[data-an]'); await page.waitForSelector('#askName'); await page.fill('#askName', `Õppus ${width}`); await press('dialog [data-ok]');
    await expect.poll(async () => (await (await ctx.request.get(`${base}/api/results`)).json()).results.map((r: any) => r.name)).toContain(`Õppus ${width}`);
    await expect.poll(() => page.locator('dialog').last().innerText()).toContain(`Õppus ${width}`);
    await press('[data-ag]'); await page.waitForSelector('#askName'); await page.fill('#askName', 'Uus ring'); await press('dialog [data-ok]');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('tkm-code'))).toMatch(/^\w{6}$/);

    // valmis mängud: mängu juht nimetab, kopeerib ja teeb plaaniks; mõlemad pooled tulevad kaasa
    await ctx.addInitScript(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })));
    const { data } = (await (await ctx.request.post(`${base}/api/plans/get`, { data: { id: (await plans()).find((p) => p.name === 'Teine')!.id } })).json()).plan, { scenarioFromPlan } = await import('../src/session'), { serializeScenario } = await import('@tkm/engine');
    expect((await ctx.request.post(`${base}/api/ops/publish`, { data: { name: ours, data, scenario: serializeScenario(scenarioFromPlan(data, true)) } })).ok()).toBe(true);
    await page.evaluate(() => sessionStorage.clear()); await page.reload(); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const card = (n: string) => page.locator('.gl-row', { has: page.locator('b', { hasText: new RegExp(`^${n}$`) }) }), click = async (n: string, sel: string) => { await card(n).locator('.gl-pick').evaluate((e: HTMLElement) => e.click()); await expect.poll(() => page.locator('.gl-pane h3').textContent()).toBe(n); await press(`.gl-pane ${sel}`); };
    await sec('#fOps'); await card(ours).waitFor(); await first(); await page.waitForSelector('.gl-mini[data-units="36"]'); await fits('mangud');
    await click(ours, '[data-gr]'); await name(ours, `${ours} uus`); await card(`${ours} uus`).waitFor();
    await click(`${ours} uus`, '[data-gc]'); await name(`${ours} uus 2`, `${ours} koopia`); await card(`${ours} koopia`).waitFor(); expect(await card(`${ours} uus`).count()).toBe(1);
    await click(`${ours} koopia`, '[data-gp]'); await name(`${ours} koopia`, 'Plaan mängust'); await page.waitForTimeout(500);
    if (await page.locator('[data-ask="drop"]').count()) await press('[data-ask="drop"]');
    await expect.poll(title).toBe('Plaan mängust'); await page.waitForSelector('#saveNow.saved');
    const own = await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!)); expect(own.op).toBeUndefined(); expect(new Set(own.features.filter((f: any) => f.kind === 'symbol').map((f: any) => f.aff))).toEqual(new Set(['F', 'H']));

    // järjestus ja mitme mängu kustutamine korraga: küsib üle, „Tagasi“ ei kustuta
    await sec('#fOps'); await card(`${ours} uus`).waitFor();
    const names = () => page.locator('.gl-pick b').allTextContents(), mark = (n: string) => card(n).locator('[data-glk]').evaluate((e: HTMLElement) => e.click());
    await page.selectOption('[data-glsort]', 'name'); const sorted = await names(); expect(sorted).toEqual([...sorted].sort((x, y) => x.localeCompare(y, 'et', { numeric: true })));
    expect(await page.locator('[data-gldel]').isDisabled()).toBe(true);
    await mark(`${ours} uus`); await mark(`${ours} koopia`); expect(await page.locator('[data-gldel]').textContent()).toBe('Kustuta valitud (2)');
    await press('[data-gldel]'); await page.waitForSelector('[data-ask="yes"]'); await fits('kustutan'); await press('dialog:has(.ask) [data-x]'); await page.waitForTimeout(200); expect(await names()).toEqual(sorted);
    await press('[data-gldel]'); await press('[data-ask="yes"]'); await expect.poll(names).toEqual(sorted.filter((n) => !n.startsWith(ours)));
    expect((await plans()).map((p) => p.name)).toContain('Plaan mängust');
    await page.evaluate(() => { for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close(); });
    // teiste testide pooleli mängud samas serveris võivad vahepeal lõppeda ja nimekirja esimeseks tõusta: valitakse enda mäng nime järgi
    await sec('#fRes'); await page.waitForSelector('.gl-pick'); await page.locator('.gl-pick', { hasText: `Õppus ${width}` }).first().evaluate((e: HTMLElement) => e.click()); await expect.poll(() => page.locator('.gl-pane h3').textContent()).toContain(`Õppus ${width}`);
    const game = (await page.locator('.gl-pane h3').textContent())!; await press('[data-ad]'); await press('[data-ask="yes"]');
    await expect.poll(async () => (await (await ctx.request.get(`${base}/api/results`)).json()).results.map((r: any) => r.name)).not.toContain(game);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);

  // Markko 2026-12-29: ettekanded kaardi peal vasakus servas, taust läbipaistev, keritav ning laius ja kõrgus muudetav.
  it.each([[1400, 900], [390, 844]])('ettekanded: läbipaistev aken kaardi vasakus servas, keritav ja muudetava suurusega, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`ettekanne${width}`, width, height), errors: string[] = [], wide = width > 900;
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Ettekanded' }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('symbols'), null, { timeout: 30_000 });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await press('#mPlay'); await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#radio', { state: 'attached' });
    await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.map.resize(); document.querySelector('#toast')?.remove(); });
    // eraldi riba all enam ei ole
    expect(await page.locator('#battle').isVisible()).toBe(false);
    if (!wide) await press('#radio .rhead');
    await press('[data-sp="30"]'); await press('#clockCtl [data-run="pause"]');
    await expect.poll(async () => `${Math.min(15, await page.locator('#radio .rep').count())} ${await page.locator('#clockBtn').textContent()} ${await page.locator('#clockCtl').textContent()}`, { timeout: 25_000 }).toMatch(/^15 /);
    await press('#clockCtl [data-run="pause"]');
    await expect.poll(async () => (await page.locator('.hud').textContent())!.includes('Paus')).toBe(true);
    const look = () => page.evaluate(() => {
      const e = document.querySelector('#radio')!, r = e.getBoundingClientRect(), m = document.querySelector('#map')!.getBoundingClientRect(), l = e.querySelector('.rlist')!;
      return { in: r.left >= m.left && r.bottom <= m.bottom && r.top > m.top && r.right <= m.right, left: r.left - m.left, bottom: r.bottom, w: r.width, h: r.height, alpha: +getComputedStyle(e).backgroundColor.split(',')[3].replace(')', ''), top: l.scrollTop, end: l.scrollHeight - l.clientHeight, x: r.right, y: r.top, sideways: l.scrollWidth > l.clientWidth };
    });
    const a = await look();
    expect(a.in).toBe(true); expect(a.left).toBeLessThan(60); expect(a.alpha).toBeLessThan(0.7);
    // Markko 2026-12-30: hele taust, kirjad sellel tumedad
    const shade = (sel: string, k: 'color' | 'backgroundColor') => page.locator(sel).first().evaluate((e: HTMLElement, p: string) => Math.max(...(getComputedStyle(e) as any)[p].match(/[\d.]+/g).slice(0, 3).map(Number)), k);
    expect(await shade('#radio', 'backgroundColor')).toBeGreaterThan(230);
    for (const x of ['#radio .rep', '#radio .rep time', '#radio .rhead', '#radio .rtally .b', '#radio .rtally .r']) expect(await shade(x, 'color'), x).toBeLessThan(145);
    expect(a.sideways).toBe(false);
    // rattaga kerimine liigutab ettekandeid, mitte kaarti
    const zoom = () => page.evaluate(() => (window as any).tkm.map.getZoom()), z0 = await zoom();
    expect(a.end).toBeGreaterThan(20); expect(a.top).toBeGreaterThan(a.end - 3);
    await page.mouse.move(a.x - 60, a.bottom - 30); await page.mouse.wheel(0, -2000);
    await expect.poll(async () => (await look()).top).toBe(0);
    await page.mouse.wheel(0, 40); await expect.poll(async () => (await look()).top).toBeGreaterThan(0);
    expect(await zoom()).toBe(z0);
    // nurgast lohistades muutub suurus, vasak alumine nurk jääb paigale ja valik jääb pärast lehe värskendamist alles
    const dx = wide ? 160 : -60, dy = wide ? 90 : 50;
    await page.mouse.move(a.x - 1, a.y + 1); await page.mouse.down(); await page.mouse.move(a.x + dx, a.y - dy, { steps: 5 }); await page.mouse.up();
    const b = await look();
    expect(Math.abs(b.w - a.w - dx)).toBeLessThan(4); expect(Math.abs(b.h - a.h - dy)).toBeLessThan(4);
    expect([b.left, b.bottom, b.in]).toEqual([a.left, a.bottom, true]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-settings')!).ui.logBox)).toEqual({ w: Math.round(b.w), h: Math.round(b.h) });
    // üle kaardi suuremaks ei lähe
    await page.mouse.move(b.x - 1, b.y + 1); await page.mouse.down(); await page.mouse.move(width - 5, 60, { steps: 5 }); await page.mouse.up();
    expect((await look()).in).toBe(true);
    // kinni jääb viimane ettekanne
    await press('#radio .rhead');
    expect(await page.locator('#radio .rep').count()).toBe(1); expect((await look()).h).toBeLessThan(130);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-28: abiline avaneb klõpsuga, ütleb järgmise sammu ja loeb üles, mis on tegemata, kuni mängu alustada ei saa.
  it.each([[1500, 900], [950, 700], [390, 844], [320, 640]])('abiline: järgmine samm ja tegemata sammud kuni mängu saab alustada, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`abiline${width}`, width, height), errors: string[] = [];
    const ready = presetPlan('defend', blankTerrain()), bb = ready.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const unit = (id: string, aff: string) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: mid, designation: id, higher: '', info: '', roster: [], route: [], roe: 'free' });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...ready, name: 'Abiline', area: null, briefs: {}, layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [] }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#saveNow', { state: 'attached' });
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    const next = () => page.locator('#advice .next .tx').textContent(), todo = () => page.locator('#advice .todo li').allTextContents();
    const change = (o: object) => page.evaluate((x: any) => (window as any).tkm.store.change((p: any) => Object.assign(p, x)), o);
    /** Riba on tervenisti ekraanil, ei kata kaarti ja järgmine samm on kerimata loetav. */
    const fits = () => page.evaluate(() => {
      const b = document.querySelector('#battle')!.getBoundingClientRect(), m = document.querySelector('#map')!.getBoundingClientRect(), a = document.querySelector('#advice')!, out: string[] = [];
      if (b.bottom > innerHeight + 1) out.push('riba ulatub ekraanist välja');
      if (b.top < m.bottom - 1) out.push('riba katab kaarti');
      if (m.height < 200) out.push('kaardile ei jää ruumi');
      if (a.scrollWidth > a.clientWidth + 1) out.push('abiline on laiem kui riba');
      for (const e of a.querySelectorAll('.next button')) { const r = e.getBoundingClientRect(); if (r.bottom > b.bottom + 1 || r.right > innerWidth + 1) out.push(`„${e.textContent}“ ei ole näha`); }
      return out;
    });

    // kinni: riba ei ole; klõps avab, teine klõps sulgeb
    expect(await page.locator('#battle').isVisible()).toBe(false);
    expect(await topbar(page)).toEqual([]);
    await page.click('#assistBtn');
    expect(await page.locator('#assistBtn').getAttribute('aria-expanded')).toBe('true');
    await page.click('#assistBtn');
    expect(await page.locator('#battle').isVisible()).toBe(false);

    // „Mäng“ ei ole veel võimalik: nupp on tuhm ja klõps toob tegemata sammud ette
    expect(await page.locator('#mPlay').getAttribute('class')).toBe('notyet');
    await press('#mPlay');
    expect(await next()).toBe('Määra kaardil mänguala.');
    expect(await todo()).toEqual(['Määra kaardil mänguala.', 'Pane sinised üksused mängualale.', 'Pane punased üksused mängualale.']);
    expect(await fits()).toEqual([]);
    await page.click('#advice .next [data-go]:not(.tx)');
    await page.waitForSelector('#spot', { state: 'attached' });
    await expect.poll(() => page.locator('#gArea').evaluate((e: HTMLElement) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), { timeout: 3000 }).toBe(true);

    // sammud kaovad loendist, kui need on tehtud
    await change({ area: ready.area });
    expect(await todo()).toEqual(['Pane sinised üksused mängualale.', 'Pane punased üksused mängualale.']);
    await change({ features: [unit('sinine', 'F')] });
    expect(await next()).toBe('Pane punased üksused mängualale.');
    // mängu alustamise aken ütleb sama
    await press('#gStart'); await page.waitForSelector('#ngGo'); await press('#ngGo');
    await expect.poll(() => page.locator('#toast').textContent()).toBe('Pane punased üksused mängualale.');
    await page.locator('dialog.newgame [data-x]').click();
    await change({ features: [unit('sinine', 'F'), unit('punane', 'H')] });
    expect(await page.locator('#mPlay').getAttribute('class')).toBe('');
    expect(await page.locator('#advice .todo > b').textContent()).toContain('Mängu saab alustada');
    // soovitused on nüüd ees, aga neid saab vahele jätta
    expect(await next()).toContain('Kirjuta oma käsk');
    expect(await page.locator('#advice .todo > button.on').evaluate((e: HTMLElement) => e.getBoundingClientRect().bottom <= document.querySelector('#battle')!.getBoundingClientRect().bottom)).toBe(true);
    expect(await fits()).toEqual([]);
    while (await page.locator('#advice .next [data-ok]').count()) await page.locator('#advice .next [data-ok]').click();
    await page.locator('#advice .next [data-go="start"]').last().click();
    await page.waitForSelector('#ngGo'); await press('#ngGo');
    await page.waitForSelector('#gQuit', { state: 'attached' });
    // lahing algab pausil: üksus on käsuta ja mäng tuleb käima panna
    await expect.poll(next, { timeout: 10_000 }).toContain('seisab ilma käsuta');
    await page.locator('#advice .next [data-ok]').click();
    expect(await next()).toContain('Mäng on pausil');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Mänguproov 28.12.2026: punase plaani tehes jäi märkide aknas valituks sinine ja punase üksused tulid oletatavad.
  // Markko 2026-12-30: sinised ei tohi näha punaste vastutusala ega vastupidi. Ala ei ole mängija kaardil ja sellele ei saa ka klõpsata.
  it.each([['b', 'SINI', 'Oled: Sinine'], ['r', 'PUNA KAEVIK', 'Oled: Punane'], ['a', 'SINI PUNA KAEVIK', 'Mängu juht']])('vastutusalad kaardil: roll %s näeb ainult %s ala', async (who, want, label) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, `alad${who}`);
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, w = bb[2] - bb[0], h = bb[3] - bb[1], mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const area = (id: string, color: string, dx: number) => { const x = mid[0] + dx * w, a = w / 16, b = h / 10;
      return { id, kind: 'graphic', layer: 'l', gtype: 'area', color, up: true, label: id, resp: `${id} vastutaja`, coords: [[x - a, mid[1] - b], [x + a, mid[1] - b], [x + a, mid[1] + b], [x - a, mid[1] + b]] }; };
    await ctx.addInitScript(([p, r]: string[]) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', r); localStorage.setItem('tkm-plan', p);
    }, [JSON.stringify({ ...base0, name: 'Alad', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [area('SINI', 'b', -1 / 8), area('PUNA', 'r', 1 / 8), { ...area('KAEVIK', 'r', 1 / 4), gtype: 'strongpoint', up: undefined, resp: undefined }] }), JSON.stringify(who === 'a' ? { kind: 'admin' } : { kind: 'side', side: who, node: who })]);
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#roleBtn'); await page.waitForTimeout(2500);
    expect(await page.locator('#roleBtn').textContent()).toContain(label);
    const at = await page.evaluate(() => { const c = document.querySelector('#map canvas')!.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2, step: 92 }; }); // mänguala on lehe avamisel 740 px lai ka siis, kui mängu juhi teine menüü kaarti kitsendab
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/alad-${who}.png` });
    const seen: string[] = [];
    for (const [id, dx] of [['SINI', -1], ['PUNA', 1], ['KAEVIK', 2]] as const) {
      // klõps ala nimel avab selle menüü ainult siis, kui ala on kaardil
      await page.mouse.click(at.x + dx * at.step, at.y); await page.waitForTimeout(500);
      const name = page.locator('#umName');
      if (await name.count() && await name.inputValue() === id) seen.push(id);
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    }
    expect(seen.join(' ')).toBe(want);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);

  // Markko 2026-12-31: mõlemad käsumenüüd on ühesugused, samad read, väljad ja nupud samas järjekorras; ainult sisu on kummagi poole oma.
  it('mängu juhi sinise ja punase käsumenüü read, väljad ja nupud on ühesugused ka siis, kui käsk on ainult ühel', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, 'samad');
    const base0 = presetPlan('defend', blankTerrain());
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Samad', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [{ id: 'ylevalt', kind: 'graphic', layer: 'l', gtype: 'area', color: 'r', up: true, label: 'PUNASTE ALA', coords: [[25, 59], [25.01, 59], [25.01, 59.01]] }, { id: 'sinine', kind: 'graphic', layer: 'l', gtype: 'area', color: 'b', up: true, label: 'SINISTE ALA', coords: [[25, 59], [25.01, 59], [25.01, 59.01]] }], briefs: { ar: { ...emptyBrief(), text: { order: 'PUNASTE KÄSK', enemy: 'PUNASTE VANA VÄLI', coord: 'PUNASTE AJAD', upAim: 'PUNASTE TAHE', signal: 'PUNASTE SIDE' } } } }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('.lcol.c-r .lbody'); await page.waitForTimeout(1500);
    // klõps ühes menüüs avab ja sulgeb sama osa ka teises
    const opened = () => page.evaluate(() => ['b', 'r'].map((s) => [...document.querySelectorAll<HTMLElement>(`.lcol.c-${s} [data-sec][aria-expanded="true"]`)].map((e) => e.dataset.sec).join()));
    for (const [side, sec] of [['b', 'ord'], ['b', 'own.drop'], ['r', 'sol'], ['b', 'sol']]) {
      const was = (await opened())[0].split(',').includes(sec);
      await page.locator(`.c-${side} [data-sec="${sec}"]`).evaluate((e: HTMLElement) => e.click()); await page.waitForTimeout(100);
      const [l, m] = await opened();
      expect(m, sec).toBe(l); expect(l.split(',').includes(sec), sec).toBe(!was);
    }
    // „Admini käsk“ või „plaan“ valitakse samuti mõlemas korraga
    const tier = () => page.evaluate(() => ['b', 'r'].map((s) => document.querySelector<HTMLElement>(`.lcol.c-${s} [data-s="ord"] [data-bs].on`)?.dataset.bs));
    expect(await tier()).toEqual(['ab', 'ar']);
    await page.locator('.c-r [data-s="ord"] [data-bs="r"]').evaluate((e: HTMLElement) => e.click()); await page.waitForTimeout(100); expect(await tier()).toEqual(['b', 'r']);
    await page.locator('.c-b [data-s="ord"] [data-bs="ab"]').evaluate((e: HTMLElement) => e.click()); await page.waitForTimeout(100); expect(await tier()).toEqual(['ab', 'ar']);
    // kõik osad ja kolmnurgad lahti mõlemas menüüs
    for (let i = 0; i < 80; i++) {
      const more = await page.evaluate(() => { const b = document.querySelector<HTMLElement>('#left .lcol [data-sec][aria-expanded="false"]'); b?.click(); return !!b; });
      if (!more) break;
      await page.waitForTimeout(30);
    }
    const rows = (s: string) => page.evaluate((side: string) => [...document.querySelectorAll<HTMLElement>(`.lcol.c-${side} .lbody :is(.sh, .dropb, h4, label, button, textarea, select, input)`)].filter((e) => !e.closest('.old'))
      .map((e) => [e.tagName, e.matches('.sh') ? 'osa' : '', /^(TEXTAREA|SELECT|INPUT)$/.test(e.tagName) ? e.getAttribute('aria-label') ?? '' : (e.tagName === 'LABEL' && e.querySelector('select') ? e.firstChild! : e).textContent!.trim().replace(/\s+/g, ' ').replace(/sinis|punas/gi, 'POOL')].join('|')), s);
    expect(await page.locator('.c-b [data-cp="copy"][data-pt="all"]').isDisabled()).toBe(true);
    const b = await rows('b'), r = await rows('r');
    for (const code of ['A', 'B', 'B0', 'B1', 'B1.1', 'B1.2', 'B1.3', 'B2', 'B3', 'B3.1', 'B3.2', 'B4', 'B5', 'C', 'C1', 'C2', 'D', 'D0', 'D0.6', 'D1.1', 'D1.1b', 'D1.1c', 'D2.6', 'D3.1', 'D3.2b', 'D5', 'D6', 'D6.2']) expect(b.some((x) => new RegExp(`^(BUTTON\\|osa|H4\\|)\\|${code.replace('.', '\\.')}\\D`).test(x)), code).toBe(true);
    expect(r).toEqual(b);
    // Markko 2026-12-31: B read on B0–B5 selles järjekorras, igaühel tekstiväli; varem täpsemale väljale kirjutatud tekst on õige rea all
    expect(b.filter((x) => /^BUTTON\|osa\|B\d\D/.test(x)).map((x) => x.split('|')[2])).toEqual(['B0Keskkond', 'B1Olukord', 'B2Kõrgema ülema tahe', 'B3Lahinguplaan', 'B4Tagamine', 'B5Side']);
    expect(await page.locator('.c-r [data-s="ordSit"] textarea[data-bt="enemy"]').inputValue()).toBe('PUNASTE VANA VÄLI');
    // D punktid 0–6, viimane on koordineerimised; vana koordineerivate juhiste tekst on seal
    expect(b.filter((x) => /^BUTTON\|osa\|D\d[^.\d]/.test(x)).map((x) => x.split('|')[2].slice(0, 2))).toEqual(['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6']);
    expect(await page.locator('.c-r [data-s="coo"] textarea[data-bt="coord"]').inputValue()).toBe('PUNASTE AJAD');
    // C on ainult tekst; B-s on tööriistad B1 ja B3 all, D omad jäävad alles; ülevalt antud ja B või C all joonistatu on seal loendis alles
    expect(await page.locator('.lcol [data-s="sol"] :is(.dropb, .tools, [data-draw], [data-upg])').count()).toBe(0);
    for (const c of ['b', 'r']) expect(await page.locator(`.c-${c} [data-s="ord"] .dropb`).count()).toBe(2);
    expect(await page.locator('.c-r [data-s="up"] [data-upgo]').allTextContents()).toEqual(['Vastutusala: PUNASTE ALA']);
    expect(await page.locator('.c-b [data-s="up"] [data-upgo]').allTextContents()).toEqual(['Vastutusala: SINISTE ALA']);
    for (const [c, name] of [['b', 'SINISTE ALA'], ['r', 'PUNASTE ALA']]) expect(await page.locator(`.c-${c} [data-s="ordSit"] [data-upgo]`).allTextContents()).toEqual([`Vastutusala: ${name}`]);
    const field = page.locator('.c-b [data-s="ordEnv"] textarea');
    await field.fill('SINISTE KESKKOND'); await field.blur(); await page.waitForTimeout(300);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).briefs.ab.text)).toEqual({ pEnv: 'SINISTE KESKKOND' });
    expect(await page.locator('.c-r [data-s="ordEnv"] textarea').inputValue()).toBe('');
    // sisu on poole oma: punaste käsk ei ole sinise menüüs, sinise kopeerimise nupp on hall
    const text = (s: string) => page.evaluate((side: string) => [...document.querySelectorAll<HTMLTextAreaElement>(`.lcol.c-${side} textarea`)].map((x) => x.value).join(' '), s);
    expect(await text('r')).toContain('PUNASTE KÄSK'); expect(await text('b')).not.toContain('PUNASTE');
    expect(await page.locator('.c-r [data-cp="copy"][data-pt="all"]').isDisabled()).toBe(false);
    if (process.env.PILT) { await page.evaluate(() => { for (const x of ['ordEnv', 'ordSit', 'ordUp', 'ordBat', 'ordSup', 'ordSig', 'role', 'make', 'tell', 'env', 'foe', 'coa', 'dng', 'ours', 'up', 'troops', 'pos', 'man', 'time', 'fire', 'drones', 'sup', 'sig', 'coo', 'bat', 'sit', 'env.drop', 'up.drop', 'bat.drop', 'sup.drop', 'sig.drop', 'coo.drop', 'own.drop']) document.querySelector<HTMLElement>(`.c-b [data-sec="${x}"][aria-expanded="true"]`)?.click(); }); await page.setViewportSize({ width: 1400, height: 1960 }); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.PILT}/kasumenuud.png`, clip: { x: 0, y: 0, width: 500, height: 1860 } }); await page.setViewportSize({ width: 1400, height: 900 }); }
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-31: „Emuleeri“ viib B ja C ühe klõpsuga D õigetele väljadele, mõlemas menüüs ühtemoodi, ja tulbad kerivad koos
  it('mängu juht: Emuleeri täidab ainult oma poole käsu, tagasi saab ühe klõpsuga, menüüd kerivad koos ja käsk on ühel lehel', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, 'emuleerija');
    const text = (x: object) => ({ text: x, tasks: [], fires: [], timeline: [] });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'admin' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Emu', briefs: { ab: text({ pEnv: 'SOO', pSit: 'VASTANE IDAS' }), b: text({ sPos: 'KÜNGAS', sFire: 'TULI' }), ar: text({ pSit: 'PUNASTE OLUKORD\n'.repeat(30) }) } }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('.lcol.c-r .lbody'); await page.waitForTimeout(1200);
    for (let i = 0; i < 80; i++) if (!await page.evaluate(() => { const b = document.querySelector<HTMLElement>('#left .lcol [data-sec][aria-expanded="false"]'); b?.click(); return !!b; })) break; else await page.waitForTimeout(20);
    const click = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click()), briefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).briefs);
    expect(await page.locator('.c-r [data-emu]').isDisabled()).toBe(false);
    await click('.c-b [data-emu]'); await page.waitForTimeout(400);
    const one = await briefs();
    expect(one.b.text).toMatchObject({ pEnv: 'B-st: SOO', pSit: 'B-st: VASTANE IDAS', sPos: 'KÜNGAS' }); expect(one.b.text.posPlan).toBe('C-st, Jagude positsioonid: KÜNGAS'); expect(one.b.text.firePlan).toBe('C-st: TULI');
    expect(one.r?.text ?? {}).toEqual({}); expect(one.ar.text.pSit).toContain('PUNASTE');
    expect(await page.locator('.c-b [data-s="pos"] textarea[data-bt="posPlan"]').inputValue()).toContain('KÜNGAS');
    expect(await page.locator('.c-r [data-s="own"] textarea[data-bt="posPlan"]').inputValue()).toBe('');
    // samad väljad mõlemas menüüs, ✓ ja arv
    const fields = (c: string) => page.locator(`.c-${c} textarea`).evaluateAll((l: HTMLTextAreaElement[]) => l.map((x) => x.dataset.bt));
    expect(await fields('r')).toEqual(await fields('b'));
    expect(await page.locator('.c-b [data-sec="own"]').getAttribute('data-count')).toBe('3/15'); expect(await page.locator('.c-b [data-sec="pos"][data-done]').count()).toBe(1);
    await click('.c-b [data-emu]'); await page.waitForTimeout(300); expect((await briefs()).b.text).toEqual(one.b.text);
    // ühel lehel
    await click('.c-b [data-page]'); const sheet = page.locator('dialog.orderpage'); expect(await sheet.locator('h2').textContent()).toMatch(/^Siniste käsk, \d\d\.\d\d\.\d{4} kell \d\d\.\d\d$/);
    expect(await sheet.locator('.page').textContent()).toContain('VASTANE IDAS'); expect(await sheet.locator('textarea, input').count()).toBe(0);
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/leht.png` });
    await sheet.locator('[data-x]').click();
    // kerimine: sama rida on mõlemas menüüs samal kõrgusel, kuigi punaste tekst on pikem
    for (const [from, to] of [['b', 'r'], ['r', 'b']]) {
      const gap = await page.evaluate(async ([a, z]: string[]) => {
        const body = (c: string) => document.querySelector<HTMLElement>(`.c-${c} .lbody`)!, y = (c: string) => body(c).querySelector('[data-s="up"] > header')!.getBoundingClientRect().top;
        body(a).scrollTop += y(a) - body(a).getBoundingClientRect().top; await new Promise((r) => setTimeout(r, 200)); const gap = Math.abs(y(a) - y(z));
        body(a).scrollTop = 0; await new Promise((r) => setTimeout(r, 200)); return [gap, body(z).scrollTop];
      }, [from, to]);
      expect(gap[0]).toBeLessThan(4); expect(gap[1]).toBe(0);
    }
    if (process.env.PILT) { await page.evaluate(() => { const b = document.querySelector<HTMLElement>('.c-b .lbody')!; b.scrollTop += b.querySelector('[data-s="own"]')!.getBoundingClientRect().top - b.getBoundingClientRect().top; }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.PILT}/emu.png` }); }
    await click('.c-b [id="aUndo"]'); await page.waitForTimeout(300); expect((await briefs()).b.text).toEqual({ sPos: 'KÜNGAS', sFire: 'TULI' });
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);

  // Markko 2026-12-31: kui kompaniiülem kirjutab käsu (D), tuleb see ise tema rühmaülema osasse B; rühmaülema enda tekst ei kao
  it('ülema käsk tuleb ise alluva osasse B: valmis mängus ja TOM-is', async () => {
    const boss = await browser.newContext(); await ownAdmin(boss, 'vooboss');
    const data = (tom: boolean) => ({ ...presetPlan('defend', blankTerrain()), name: tom ? 'Voog TOM' : 'Voog', tom: { on: tom, thinkMin: 15, planMin: 30, moveM: 300, clock: 'plan', weather: 'plan' }, briefs: { ab: { text: { pEnv: 'JUHI KÄSK' }, tasks: [], fires: [], timeline: [] } } });
    const errors: string[] = [], watch = await boss.newPage(); await watch.goto(base);
    // stsenaariumi paneb kokku brauser ise: mängu juht avab plaani ja salvestab selle valmis mänguks
    const publish = async (tom: boolean) => {
      const plan = data(tom), units = plan.features.filter((f: any) => f.kind === 'symbol').map((f: any, i: number) => ({ id: f.id, side: f.aff === 'H' ? 'r' : 'b', type: 'inf', name: f.designation || `Ü${i}`, x: 500 + i * 60, y: 500, route: [] }));
      const r = await boss.request.post(`${base}/api/ops/publish`, { data: { name: plan.name, data: plan, scenario: { version: 1, width: 5000, height: 4000, id: 's', name: plan.name, bbox: plan.area!.bbox, terrain: plan.area!.terrain, durationMin: 60, seed: 1, objectives: [], graphics: [], briefs: plan.briefs, units } } });
      expect(r.status(), await r.text()).toBe(200);
      const { op } = await r.json(); await boss.request.post(`${base}/api/ops/meta`, { data: { id: op.id, shared: true } }); return op.id as number;
    };
    const player = async (name: string, node: string, op?: number, hash = '') => {
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' }); await ownAdmin(ctx, name);
      await ctx.addInitScript(([n, p]: string[]) => { if (localStorage.getItem('tkm-role')) return; localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: n })); if (p) localStorage.setItem('tkm-plan', p); },
        [node, op ? JSON.stringify({ ...data(false), op: { id: op, name: 'Voog', as: 'b', rev: null, post: '-' } }) : '']);
      const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
      await page.goto(base + hash); return page;
    };
    const all = async (page: any) => { for (let i = 0; i < 80; i++) if (!await page.evaluate(() => { const b = document.querySelector<HTMLElement>('#left [data-sec][aria-expanded="false"]'); b?.click(); return !!b; })) break; else await page.waitForTimeout(20); };
    const own = '#left [data-s="own"] textarea[data-bt="order"]', type = async (page: any, sel: string, v: string) => { await page.locator(sel).first().evaluate((e: HTMLTextAreaElement, x: string) => { e.focus(); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }, v); await page.waitForTimeout(150); };
    const save = async (page: any) => { await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#right [data-sec][aria-expanded="false"]')].forEach((b) => b.click())); await page.locator('#fOpSave').first().evaluate((e: HTMLElement) => e.click()); const over = page.locator('[data-ask="over"]'); await page.waitForTimeout(400); if (await over.count()) await over.click(); await page.waitForTimeout(600); };
    const higher = (page: any) => page.locator('#left [data-s="ord"]').textContent();

    const op = await publish(false), sub = await player('voorühm', 'b.1.1', op), top = await player('vookomp', 'b.1', op);
    for (const p of [sub, top]) { await p.waitForFunction(() => JSON.parse(localStorage.getItem('tkm-plan')!).op?.post !== '-'); await all(p); }
    expect(await higher(sub)).toContain('JUHI KÄSK');
    await type(sub, own, 'RÜHMA ENDA KÄSK'); await type(top, own, 'KOMPANII KÄSK'); await save(top);
    // alluval on mäng lahti: käsk tuleb ise, tema enda pooleli tekst jääb, ka pärast tagasivõtmist ja lehe värskendamist
    await sub.waitForFunction(() => document.querySelector('#left [data-s="ord"]')!.textContent!.includes('KOMPANII KÄSK'), undefined, { timeout: 25_000 });
    expect(await sub.locator(own).inputValue()).toBe('RÜHMA ENDA KÄSK'); expect(await higher(sub)).toContain('JUHI KÄSK');
    expect(await sub.locator('#left [data-s="ord"] textarea').count()).toBe(0);
    await sub.locator('[id="aUndo"]').first().evaluate((e: HTMLElement) => e.click()); expect(await higher(sub)).toContain('KOMPANII KÄSK');
    await sub.locator('[id="aRedo"]').first().evaluate((e: HTMLElement) => e.click());
    if (process.env.PILT) { await sub.evaluate(() => document.querySelector('#left [data-s="ord"]')!.scrollIntoView()); await sub.screenshot({ path: `${process.env.PILT}/alluv.png` }); }
    await save(sub); await sub.reload(); await sub.waitForTimeout(1500); await all(sub);
    expect(await sub.locator(own).inputValue()).toBe('RÜHMA ENDA KÄSK'); expect(await higher(sub)).toContain('KOMPANII KÄSK');
    const saved = (await (await boss.request.post(`${base}/api/ops/get`, { data: { id: op, role: { kind: 'admin' } } })).json()).sides.b.data;
    expect([saved.orders['b.1'].brief.text.order, saved.orders['b.1.1'].brief.text.order]).toEqual(['KOMPANII KÄSK', 'RÜHMA ENDA KÄSK']);
    for (const p of [sub, top]) await p.context().close();

    // TOM: mängu juht loob mängu ja viib etappe edasi
    const tom = await publish(true), code: string = await watch.evaluate((id: number) => new Promise((ok) => {
      const ws = (window as any).juht = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
      ws.onopen = () => ws.send(JSON.stringify({ t: 'create', op: id, role: { kind: 'admin' }, pub: true }));
      ws.onmessage = (e: MessageEvent) => { const m = JSON.parse(e.data); if (m.t === 'joined') ok(m.code); };
    }), tom), step = () => watch.evaluate(() => (window as any).juht.send(JSON.stringify({ t: 'control', next: true })));
    const c = await player('tomkomp', 'b.1', undefined, `/#join=${code}`), p = await player('tomrühm', 'b.1.1', undefined, `/#join=${code}`);
    for (const x of [c, p]) await x.locator('[data-ask="go"]').click();
    if (process.env.PILT) { await c.waitForTimeout(3000); await c.screenshot({ path: `${process.env.PILT}/tom.png` }); }
    for (const x of [c, p]) await x.waitForSelector('#left [data-s="tom"]', { state: 'attached' });
    await step(); await p.waitForSelector('#left [data-s="own"]', { state: 'attached' }); await step(); await p.waitForTimeout(500);
    for (const x of [c, p]) await all(x);
    expect(await p.locator('#left [data-s="tom"]').textContent()).toContain('kirjuta oma üksuse käsk');
    await type(p, own, 'RÜHM TOM-IS'); await type(c, own, 'KOMPANII TOM-IS');
    await p.waitForFunction(() => document.querySelector('#left [data-s="ord"]')!.textContent!.includes('KOMPANII TOM-IS'));
    expect([await p.locator(own).inputValue(), await c.locator(own).inputValue()]).toEqual(['RÜHM TOM-IS', 'KOMPANII TOM-IS']);
    // alluv kaarti ei muuda: joonistamise nuppe tal ei ole, ülemal on
    expect([await p.locator('#left [data-draw]').count(), await c.locator('#left [data-draw]').count() > 0]).toEqual([0, true]);
    // ülem lahkub: alluvast saab plaani kirjutaja ja mõlema tekst jääb alles
    await c.context().close(); await p.waitForSelector('#tomReady', { state: 'attached' });
    expect(await p.locator(own).inputValue()).toBe('RÜHM TOM-IS'); expect(await higher(p)).toContain('KOMPANII TOM-IS');
    expect(await p.locator('#left [data-draw]').count()).toBeGreaterThan(0);
    expect(errors).toEqual([]);
    await p.context().close(); await boss.close();
  }, 150_000);

  // Markko 2026-12-31: kui ülem ei ole käsku andnud, kirjutab mängija selle ise; kõik B-s tehtu on märkega „1k kü“ menüüs ja kaardil
  it('mängija kirjutab ülema käsu ise: B1 ja B3 tööriistad panevad kaardile märke, D omad mitte, teine pool ei näe', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: process.env.PILT ? 2 : 1 });
    await ownAdmin(ctx, 'marge');
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b.1.2' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Märge', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [] }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#roleBtn'); await page.waitForTimeout(2000);
    const open = async (...secs: string[]) => { for (const x of secs) { const b = page.locator(`#left [data-sec="${x}"]`).first(); if (await b.getAttribute('aria-expanded') === 'false') await b.evaluate((e: HTMLElement) => e.click()); } };
    const press = (sel: string) => page.locator(`#left ${sel}`).first().evaluate((e: HTMLElement) => e.click());
    const plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!));
    const c = await page.evaluate(() => { const x = document.querySelector('#map canvas')!.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
    const draw = async (...pts: number[][]) => { for (const [x, y] of pts) { await page.mouse.click(c.x + x, c.y + y); await page.waitForTimeout(350); } await page.keyboard.press('Enter'); await page.waitForTimeout(300); };
    const one = async (x: number, y: number) => { await page.mouse.click(c.x + x, c.y + y); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(400); };
    await open('ord', 'ordSit', 'ordSit.drop', 'ordBat', 'ordBat.drop');
    expect(await page.locator('#left [data-s="ord"] .bytag').first().textContent()).toBe('1k kü');
    const text = page.locator('#left [data-s="ordSit"] textarea[data-bt="pSit"]');
    await text.fill('Vastane liigub idast'); await text.blur(); await page.waitForTimeout(300);
    expect((await plan()).briefs.ab).toMatchObject({ by: '1k kü', text: { pSit: 'Vastane liigub idast' } });
    expect(await page.locator('#left [data-s="ord"]').textContent()).toContain('kirjutas mängija ise');

    const b1 = '[data-s="ordSit"]', b3 = '[data-s="ordBat"]';
    await press(`${b1} [data-upg="area"][data-upf="0"]`); await draw([-90, -170], [120, -170], [120, 120], [-90, 120]);
    await press(`${b1} [data-upsym="own"]`); await one(15, -80);
    const foeNode = await page.locator(`#left ${b1} [data-upunit="foe"] option`).nth(2).getAttribute('value');
    await page.locator(`#left ${b1} [data-upunit="foe"]`).selectOption(foeNode!); await one(240, -80);
    await press(`${b3} [data-upg="axis"][data-upf="1"]`); await draw([250, 0], [60, 10]);
    await press(`${b3} [data-upg="axis"][data-upf="0"]`); await draw([-60, 70], [100, 80]);
    await press(`${b3} [data-uptasks]`); const task = page.locator('#flyout [data-g]').first(); await task.click();
    expect(await page.locator(`#left ${b3} [data-uptasks]`).getAttribute('class')).toContain('on');
    await page.keyboard.press('Escape');
    // D tööriist pärast B oma: joonis on minu käsu oma ja märget ei saa
    await open('own', 'bat', 'man', 'man.drop'); await press(`${b3} [data-uptasks]`); await press('[id="fTasks"]');
    expect(await page.locator(`#left ${b3} [data-uptasks]`).getAttribute('class')).not.toContain('on');
    await page.locator('#flyout [data-g]').first().click(); await draw([0, 170], [80, 170]);
    const f = (await plan()).features as any[];
    expect(f.map((x) => [x.kind === 'symbol' ? 'üksus' : x.gtype, x.aff ?? x.color, x.est ?? '', !!x.up, x.by ?? ''])).toEqual([
      ['area', 'b', '', true, '1k kü'], ['üksus', 'F', '', true, '1k kü'], ['üksus', 'H', 'b', true, '1k kü'], ['axis', 'r', 'b', true, '1k kü'], ['axis', 'b', '', true, '1k kü'], [f[5]?.gtype, 'b', '', false, '']]);
    // B loendid: igaüks oma rea all
    expect(await page.locator(`#left ${b1} [data-upgo]`).count()).toBe(3); expect(await page.locator(`#left ${b3} [data-upgo]`).count()).toBe(2);
    if (process.env.PILT) { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.PILT}/marge.png` }); }
    // punane (sama arvuti, sama plaan) ei näe sinise ülema käsku ega märke
    await page.evaluate(() => localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'r', node: 'r.1.1' })));
    await page.goto(base); await page.waitForSelector('#roleBtn'); await page.waitForTimeout(1500);
    await open('ord', 'ordSit', 'ordSit.drop', 'ordBat', 'ordBat.drop');
    expect(await page.locator('#left [data-s="ord"] [data-upgo]').count()).toBe(0);
    expect(await page.locator('#left [data-s="ordSit"] textarea[data-bt="pSit"]').inputValue()).toBe('');
    for (const [x, y] of [[15, -80], [240, -80]]) { await page.mouse.click(c.x + x, c.y + y); await page.waitForTimeout(400); expect(await page.locator('#unitMenu .estline').count()).toBe(0); await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  it('punase plaanis avaneb märkide aken punase poolega ja pandud üksus on päris', async () => {
    const ctx = await fresh('punanemark', 1400, 900);
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'r', node: 'r' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...presetPlan('defend', blankTerrain()), name: 'Punane', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [] }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#quick .handle'); await page.waitForTimeout(2500);
    const press = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    const side = () => page.locator('#flyout [data-gaff].on').getAttribute('data-gaff');
    await press('#quick [data-q="symbol"]');
    expect(await side()).toBe('H');
    // teadlik valik jääb kehtima, uuesti avades on jälle oma pool
    await press('#flyout [data-gaff="F"]'); expect(await side()).toBe('F');
    await press('#quick [data-q="symbol"]'); await press('#quick [data-q="symbol"]');
    expect(await side()).toBe('H');
    await press('#flyout [data-gt="main"]'); await press('#flyout [data-k="inf"]');
    const c = await page.evaluate(() => { const r = document.querySelector('#map canvas')!.getBoundingClientRect(); return [r.left + r.width / 2 + 100, r.top + r.height / 2]; });
    await page.mouse.click(c[0], c[1]);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).features.map((f: any) => [f.aff, f.est ?? 'päris']))).toEqual([['H', 'päris']]);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);

  it('punasena sinise päris üksust liigutada ei saa, oma oletus on märgiga; ülariba sildilt saab rollist välja', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
    await ownAdmin(ctx, 'pooletegija');
    const unit = (id: string, aff: string, pos: number[]) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos, designation: id, higher: '', info: '', roster: [], route: [], roe: 'free' });
    // leht avab kaardi nii, et mänguala on keskel: sinine on ala keskel ja punane kaheksandiku ala laiust sellest paremal
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], east = [mid[0] + (bb[2] - bb[0]) / 8, mid[1]];
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      // admini konto, kes on valinud punase poole
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'r', node: 'r' }));
      localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Pooled', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', mid), unit('punane', 'H', east)] }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#roleBtn'); await page.waitForTimeout(2500);
    const pos = (id: string) => page.evaluate((x: string) => JSON.parse(localStorage.getItem('tkm-plan')!).features.find((f: any) => f.id === x).pos.join(), id);
    const at = await page.evaluate(() => { const c = document.querySelector('#map canvas')!.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
    const step = await page.evaluate(() => (document.querySelector('#map canvas')!.getBoundingClientRect().width - 80) / 8);
    const drag = async (x: number) => { await page.mouse.move(x, at.y); await page.mouse.down(); await page.mouse.move(x + 20, at.y + 30, { steps: 4 }); await page.mouse.move(x + 30, at.y + 80, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(500); };
    const label = () => page.locator('#roleBtn').textContent();
    expect(await label()).toContain('Oled: Punane');

    // Ctrl-klõps, ristkülik (kaks klõpsu) ja kontuur (lohistamine) ümber mõlema võtavad ainult oma poole päris üksuse
    const picked = async () => (await page.locator('#quick').textContent())!.match(/Aktiivseid: (\d+)/)?.[1];
    await page.mouse.click(at.x + step, at.y); expect(await picked()).toBe('1');
    await page.keyboard.down('Control'); await page.mouse.click(at.x, at.y); await page.keyboard.up('Control');
    expect(Number(await picked())).toBeLessThan(2);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    const [x0, y0, x1, y1] = [at.x - 70, at.y - 70, at.x + step + 70, at.y + 70];
    await page.mouse.click(x0, y0); await page.waitForTimeout(500); await page.mouse.click(x1, y1); await page.waitForTimeout(300);
    expect(await picked()).toBe('1');
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.mouse.move(x0, y0); await page.mouse.down();
    for (const [x, y] of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 10]]) await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up(); await page.waitForTimeout(300);
    expect(await picked()).toBe('1');
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);

    // valik maha, et suunaring sinise üksuse kohal ees ei oleks
    await page.locator('#quick [data-g="none"]').evaluate((e: HTMLElement) => e.click()); await page.waitForTimeout(300);
    // päris üksus: menüü ütleb, mis see on, ja nupud on kinni
    await page.mouse.click(at.x, at.y);
    expect(await page.locator('#unitMenu .estline').textContent()).toContain('Vastase päris üksus');
    expect(await page.locator('#unitMenu #umName').isDisabled()).toBe(true);
    await page.keyboard.press('Escape'); await page.keyboard.press('Delete');
    const blue = await pos('sinine');
    await drag(at.x + step); expect(await pos('punane')).not.toBe(east.join());
    await drag(at.x); expect(await pos('sinine')).toBe(blue);

    // oma oletus: D1.1 nupp paneb märgi, menüüs on „i“ ja hinnang
    await page.goto(base); await page.waitForTimeout(2500);
    await page.evaluate(() => { for (const x of ['own', 'sit', 'foe', 'foe.drop']) { const b = document.querySelector<HTMLElement>(`[data-sec="${x}"]`)!; if (b.getAttribute('aria-expanded') === 'false') b.click(); } });
    await page.locator('[data-estsym]').first().evaluate((e: HTMLElement) => e.click());
    const c = { x: at.x + 200, y: at.y - 140 };
    await page.mouse.click(c.x, c.y); await page.keyboard.press('Escape');
    // aeglases arvutis jõuab uus märk kaardile hiljem: klõpsatakse, kuni menüü avaneb
    await expect.poll(async () => { await page.waitForTimeout(700); await page.mouse.click(c.x, c.y); return page.locator('#unitMenu .estline').count(); }, { timeout: 20_000 }).toBe(1);
    expect(await page.locator('#unitMenu .estline').textContent()).toContain('Vastase oletatav struktuur analüüsi alusel');
    await page.locator('#unitMenu .estline .info').click();
    expect(await page.locator('.infopop').first().textContent()).toContain('See on oletus');
    await page.locator('#unitMenu [data-est="info"]').fill('nähtud 2 masinat');
    const est = await page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).features.find((f: any) => f.est));
    expect(est).toMatchObject({ est: 'r', aff: 'F' });
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tkm-plan')!).features.find((f: any) => f.est).info)).toBe('nähtud 2 masinat');
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/oletus.png` });

    // rollist välja: mängu juht liigutab ka sinist
    await page.locator('#roleBtn').click();
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/roll.png` });
    await page.locator('dialog [data-to="admin"]').click(); await page.waitForTimeout(800);
    expect(await label()).toContain('Oled: Mängu juht');
    expect(await page.evaluate(() => localStorage.getItem('tkm-role'))).toBe('{"kind":"admin"}');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 150_000);

  // Markko 2026-12-30: lüliti näitab vastase alguspunkte; mängija ei tohi näha vastase tegelikku plaani, rünnakusuund on tema enda poole oletus.
  it.each([[1400, 900], [390, 844]])('VA algpositsioon: klõps näitab alguspunkti ja oletatud suunda, teine peidab, ka lahingus, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`algus${width}`, width, height, false, { hasTouch: width < 900 }), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], east = [mid[0] + (bb[2] - bb[0]) / 8, mid[1]];
    const unit = (id: string, aff: string, pos: number[]) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos, designation: id, higher: '', info: '', roster: [], route: aff === 'H' ? [mid] : [], roe: 'hold' });
    const arrow = (id: string, dy: number, o = {}) => ({ id, kind: 'graphic', layer: 'l', gtype: 'axis', color: 'r', label: id, coords: [east, [mid[0], mid[1] + dy]], ...o });
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Algus', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', mid), unit('punane', 'H', east), arrow('PARIS', 0.004), arrow('OLETUS', -0.004, { est: 'b' })] }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => (window as any).tkm?.map.getSource('foestart'), null, { timeout: 30_000 });
    await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.map.resize(); });
    const shown = () => page.evaluate(async () => {
      const d = await (window as any).tkm.map.getSource('foestart').getData();
      return { points: d.features.filter((f: any) => f.properties.role === 'start').length, names: d.features.filter((f: any) => f.properties.role === 'label').map((f: any) => f.properties.text), lines: d.features.filter((f: any) => f.properties.role === 'line').length };
    });
    const btn = page.locator('[data-foestart]'), press = () => (width < 900 ? btn.tap() : btn.click());
    expect(await shown()).toEqual({ points: 0, names: [], lines: 0 });
    const check = async (at: string) => {
      await press();
      await expect.poll(async () => (await shown()).points, { message: at }).toBe(1);
      const s = await shown();
      expect(s.lines, at).toBeGreaterThan(0);
      expect(JSON.stringify(s.names), at).not.toContain('PARIS');
      expect(await btn.getAttribute('aria-pressed')).toBe('true');
      expect(await page.locator('#toast').textContent()).toContain('Vastase alguspunkte: 1');
      if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/algus-${at}-${width}.png` });
      await press();
      await expect.poll(async () => (await shown()).points).toBe(0);
      expect(await btn.getAttribute('aria-pressed')).toBe('false');
    };
    await check('plaan');
    // vastast ei ole: midagi ei näidata ja seda öeldakse
    await page.evaluate(() => (window as any).tkm.store.change((p: any) => { p.features = p.features.filter((f: any) => f.id === 'sinine'); }));
    await press(); await expect.poll(() => page.locator('#toast').textContent()).toContain('ei ole praegu alguspunktides');
    expect((await shown()).points).toBe(0);
    // lüliti jääb sisse: hiljem lisatud vastane ilmub ise
    await page.evaluate(() => (window as any).tkm.store.undo());
    await expect.poll(async () => (await shown()).points).toBe(1);
    await press();
    const go = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await go('#mPlay'); await go('#gStart'); await page.waitForSelector('#ngGo'); await go('#ngGo');
    await page.waitForSelector('.hud', { state: 'attached' });
    await page.evaluate(() => { document.body.classList.add('hide-left', 'hide-right'); (window as any).tkm.map.resize(); });
    await check('lahing');
    // nupp mahub kaardile ega kattu naabritega (kursor eemal, sest selle all aken suureneb)
    if (width > 900) { await page.mouse.move(width / 2, height / 2); await page.waitForTimeout(100); }
    const over = await page.evaluate(() => {
      const r = (e: Element) => e.getBoundingClientRect(), me = r(document.querySelector('#mapshow .msh.fs')!), m = r(document.querySelector('#map')!);
      return { inside: me.left >= m.left && me.right <= m.right, hit: [...document.querySelectorAll('#mapshow .msh:not(.fs), .hud .tile, #whoami, #compass, .maplibregl-ctrl-top-right')].filter((e) => { const b = r(e); return b.width && me.left < b.right - 0.5 && b.left < me.right - 0.5 && me.top < b.bottom - 0.5 && b.top < me.bottom - 0.5; }).map((e) => e.id || e.className) };
    });
    expect(over).toEqual({ inside: true, hit: [] });
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  // Markko 2026-12-31: iga käsu muudatus jääb kellaajaga arhiivi ja vana versiooni saab lugeda, plaanis ja mängus.
  it.each([[1400, 900], [390, 844]])('käskude arhiiv: muudetud käsu vana versioon avaneb menüüst, ka mängus, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`arhiiv${width}`, width, height, false, { hasTouch: width < 900 }), errors: string[] = [];
    const base0 = presetPlan('defend', blankTerrain()), bb = base0.area!.bbox, mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], d = (bb[2] - bb[0]) / 8;
    const unit = (id: string, aff: string, x: number) => ({ id, kind: 'symbol', layer: 'l', key: 'inf', aff, echelon: 'B', hq: false, pos: [mid[0] + x, mid[1]], designation: id, higher: '', info: '', roster: [], route: [], roe: 'hold' });
    const area = { id: 'a', kind: 'graphic', layer: 'l', gtype: 'area', color: 'b', label: 'ALA 1', coords: [[mid[0], mid[1]], [mid[0] + d, mid[1]], [mid[0], mid[1] + d / 2]] };
    await ctx.addInitScript((p: string) => {
      if (localStorage.getItem('tkm-plan')) return;
      localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p);
    }, JSON.stringify({ ...base0, name: 'Arhiiv', layers: [{ id: 'l', name: 'l', visible: true }], activeLayer: 'l', features: [unit('sinine', 'F', 0), unit('punane', 'H', d), area], briefs: { ab: { ...emptyBrief(), text: { pSit: 'VANA OLUKORD' } } } }));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#left section', { state: 'attached' });
    const go = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    // esimene seis jõuab serverisse, siis muutub käsu teine osa (sama osa uus versioon tekib alles 1 minuti pärast, seda kontrollib serveri test)
    await page.waitForFunction(() => /\d\d:\d\d/.test(document.querySelector('#saveNow')?.textContent ?? ''), null, { timeout: 15_000 });
    await page.evaluate(() => (window as any).tkm.store.change((p: any) => { p.briefs.ab.text.pUp = 'UUS TAHE'; }));
    const open = async () => {
      if (!(await page.locator('[data-olog]').count())) for (const id of ['ord', 'brief']) if (await page.locator(`#left [data-sec="${id}"]`).count()) await go(`#left [data-sec="${id}"]`);
      await go('[data-olog]'); await page.waitForSelector('dialog.orderlog table, dialog.orderlog #olBody > p:not(.small)');
    };
    const check = async (at: string) => {
      await open(); await go('[data-olb="ord"]');
      const rows = page.locator('dialog.orderlog tr'), list = (await rows.allTextContents()).join('|');
      expect(list, at).toContain('B1Olukord'); expect(list, at).toContain('B2');
      await rows.filter({ hasText: 'Olukord' }).locator('button').click();
      await expect.poll(() => page.locator('.oltext').textContent()).toContain('VANA OLUKORD');
      await go('[data-olback]'); await go('[data-olb="own"]');
      await rows.filter({ hasText: 'Kaardijoonised' }).locator('button').click();
      await expect.poll(() => page.locator('.oltext').textContent()).toContain('ALA 1');
      expect(await page.locator('.olmap polyline').count()).toBe(1);
      await go('[data-olback]'); await go('[data-olb="ord"]');
      const wide = await page.evaluate(() => { const e = document.querySelector('dialog.orderlog')!; return e.scrollWidth - e.clientWidth; });
      const cut = await page.evaluate(() => [...document.querySelectorAll('dialog.orderlog button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
      expect(cut, `${at}: nupu kiri ei tohi nupust välja ulatuda`).toEqual([]);
      expect(wide, `${at}: aken ei tohi külgsuunas keritav olla`).toBeLessThanOrEqual(1);
      if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/arhiiv-${at}-${width}.png` });
      await go('dialog.orderlog [data-x]');
    };
    await check('plaan');
    await go('#mPlay'); await go('#gStart'); await page.waitForSelector('#ngGo'); await go('#ngGo');
    await page.waitForSelector('.hud', { state: 'attached' });
    await check('mang');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);

  it.each([[1100, 800], [390, 844]])('VA õpitu: fail sisse ja välja, lüliti ja kustutamine, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`opitu${width}`, width, height, true, { acceptDownloads: true }), page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    const side = (s: string, who: string, posture: string, course: string, result: number) => ({ side: s, who, posture, course, ratio: 1, result });
    const lessons = ['attack', 'flank_left', 'attack', 'flank_left'].map((c, i) => ({ id: `${width}${i}`.padStart(32, '0'), at: 1000 + i, lesson: { minutes: 45, level: 'hard', sides: [side('r', 'ai', 'take', c, c === 'attack' ? -0.5 : 0.6), side('b', 'player', 'hold', i ? 'defend' : 'delay', 0)] } }));
    const file = (x: unknown) => ({ name: 'va-opitu.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(x)) }), note = (x: string) => page.waitForFunction((n: string) => document.querySelector('#gate .err')?.textContent?.includes(n), x);
    // sama serveri varem lõppenud mängud jätavad samuti õpitut alles: alusta tühjalt
    expect((await ctx.request.post(`${base}/api/admin/learned/forget`, { data: {} })).ok()).toBe(true);
    await page.goto(base); await page.waitForSelector('#gate [data-side="admin"]');
    await page.click('#gate [data-side="admin"]'); await page.waitForSelector('#lrnFile', { state: 'attached' });
    await page.setInputFiles('#lrnFile', file({ format: 'vale' })); await note('ei ole õpitu fail');
    await page.setInputFiles('#lrnFile', file({ format: 'tkm-learned', version: 1, lessons })); await note('Failist lisati mänge: 4');
    const text = await page.locator('#gate .lrn').first().textContent();
    expect(text).toContain('haarang vasakult2');
    if (process.env.PILT) { await page.locator('#lrnOn').evaluate((e: HTMLElement) => e.closest('label')!.previousElementSibling!.scrollIntoView()); await page.screenshot({ path: `${process.env.PILT}/opitu-${width}.png` }); }
    expect(await page.evaluate(() => { const c = document.querySelector('#gate .card')!; return [c.scrollWidth - c.clientWidth, ...['lrnSave', 'lrnLoad', 'lrnForget'].map((i) => { const b = document.getElementById(i)!; return b.scrollWidth - b.clientWidth; })].filter((x) => x > 1); })).toEqual([]);
    const [down] = await Promise.all([page.waitForEvent('download'), page.click('#lrnSave')]);
    expect(down.suggestedFilename()).toBe('va-opitu.json');
    await page.uncheck('#lrnOn'); await page.waitForFunction(() => !(document.querySelector('#lrnOn') as HTMLInputElement).checked);
    await page.check('#lrnOn');
    await page.click('#lrnForget'); expect(await page.locator('#lrnForget').textContent()).toContain('Kindel'); await page.click('#lrnForget');
    await note('Õpitu on kustutatud'); expect(await page.locator('#gate .lrn').count()).toBe(0);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);

  it.each([[1100, 800], [390, 844]])('mängu alustades saab valida, kas punast juhib tüüptaktika, AI või mõlemad, ekraan %i x %i', async (width, height) => {
    const ctx = await fresh(`viis${width}`, width, height, true), errors: string[] = [];
    await ctx.addInitScript((p: string) => { if (localStorage.getItem('tkm-plan')) return; localStorage.setItem('tkm-role', JSON.stringify({ kind: 'side', side: 'b', node: 'b' })); localStorage.setItem('tkm-plan', p); }, JSON.stringify(presetPlan('defend', blankTerrain())));
    const page = await ctx.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#left section', { state: 'attached' });
    const go = (sel: string) => page.locator(sel).first().evaluate((e: HTMLElement) => e.click());
    await go('#mPlay'); await go('#gStart'); await page.waitForSelector('#ngGo'); await go('[data-pm="ah"]');
    expect(await page.inputValue('#gAiMode')).toBe('both');
    for (const k of ['sheet', 'ai']) { await page.selectOption('#gAiMode', k); expect(await page.inputValue('#gAiMode')).toBe(k); }
    expect(await page.evaluate(() => (window as any).tkm.store.plan.aiMode)).toBe('ai');
    await page.locator('#gAiMode').scrollIntoViewIfNeeded();
    if (process.env.PILT) await page.screenshot({ path: `${process.env.PILT}/viis-${width}.png` });
    expect(await page.evaluate(() => { const d = document.querySelector('#gAiMode')!.closest('dialog')!; return d.scrollWidth - d.clientWidth; })).toBeLessThanOrEqual(1);
    await go('#ngGo'); await page.waitForSelector('.hud', { state: 'attached' });
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
});

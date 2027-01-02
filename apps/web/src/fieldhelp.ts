/**
 * KIHT: FRONTEND. Paneb i-tähe iga sisestusvälja juurde, millel lehe enda HTML-is seda ei ole. Tekstid on failis fieldtext.ts,
 * selgituse akna avab help.ts. Nii ei pea iga väli ise i-tähte lisama ja uus väli vajab ainult ühte rida tekstis.
 *
 * i koht, et see ühtegi kirja ei kataks: välja nime järel; tabelis veeru päises; kui nime ei ole, siis välja järel reas
 * või välja paremas servas, kuhu jäetakse tekstist vaba ruum (klass „over“).
 */
import { FIELDS } from './fieldtext';
import { sectionCode } from './labels';

/** Nupud, mis on tegelikult valikuväli: üks mitmest. */
const CHOICES = ['pm', 'am', 'ngpub', 'road', 'use', 'style'];
const QUERY = ['input:not([type=file]):not([type=hidden])', 'select', 'textarea', ...CHOICES.map((x) => `button[data-${x}]`)].join(',');
/** Piir, mille sees on ühine i kõigil sama selgitusega väljadel. */
const BOX = '.card, .sec, details, .layerpop, #mapshow, #passbox, fieldset, dialog, section, form, body';

/** Välja võimalikud tunnused täpsemast üldisemani; `star` on väärtus, mis läheb help.ts-i võtmes tärni asemele. */
export function signs(id: string, data: [name: string, value: string][]): { sign: string; star: string }[] {
  const out: { sign: string; star: string }[] = [];
  if (id) out.push({ sign: `#${id}`, star: '' }, { sign: `#${id.replace(/-[^-]*$/, '-')}`, star: '' });
  const get = (k: string) => data.find(([n]) => n === k)?.[1];
  for (const [name, value] of data.slice(0, 1)) {
    const sub = name === 'data-k' ? undefined : get('data-k') ?? get('data-f'), part = value.split('.');
    if (sub !== undefined) out.push({ sign: `${name}.${sub}`, star: sub });
    out.push({ sign: `${name}=${value}`, star: value });
    // relvastuse ja maastiku lahtritel on vahel üksuse liik: arms.tank.range
    if (name === 'data-k' && part.length > 1) out.push({ sign: `${name}=${part[0]}`, star: part.at(-1)! });
    out.push({ sign: name, star: sub ?? value });
  }
  return out;
}

/** Selgituse võti help.ts jaoks ja kas i on mitme välja peale ühine. */
export function fieldKey(id: string, data: [string, string][]): { key: string; one: boolean } | null {
  for (const { sign, star } of signs(id, data)) {
    const k = sign in FIELDS ? sign : `${sign}+` in FIELDS ? `${sign}+` : '';
    if (!k) continue;
    const x = FIELDS[k];
    return { key: typeof x === 'string' ? x.replace('*', star) : `f.${k}`, one: k.endsWith('+') };
  }
  return null;
}
const keyOf = (el: Element) => fieldKey(el.id, [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name, a.value]));

/** Kas lehel endal on see selgitus või on see siia lisatud. */
const isInfo = (x: Element | null | undefined) => !!x?.classList.contains('info');
const isAuto = (x: Element) => isInfo(x) && x.hasAttribute('data-auto');
const before = (el: Element) => { let x = el.previousElementSibling; while (x && isAuto(x)) x = x.previousElementSibling; return x; };
/** Pealkiri, mis ei ole mõne teise välja nimi. */
const isTitle = (x: Element) => /^(H[2-4]|B|SUMMARY)$/.test(x.tagName) || (x.tagName === 'LABEL' && !(x as HTMLLabelElement).control);

interface Place { host: Element; /** Mille ette; null = lõppu. */ ref: Element | null; over?: boolean; /** Kust võtta välja nimi. */ name: Element | null }
function placeOf(el: HTMLElement, one: boolean): Place {
  // ühine pealkiri võib olla ka kaartide loendi kohal
  const box = el.parentElement!.closest(BOX.replace('.card, ', ''));
  const cell = el.closest('td'), th = cell?.closest('table')?.querySelectorAll('tr')[0]?.children[cell.cellIndex];
  if (th?.tagName === 'TH') return { host: th, ref: null, name: th };
  const own = CHOICES.some((x) => el.hasAttribute(`data-${x}`)), group = own ? el.closest('.chips, .styles') : null;
  if (group) return { host: group, ref: null, name: null };
  const label = (el as HTMLInputElement).labels?.[0] ?? null, wrap = label?.contains(el) ? label : null, tick = (el as HTMLInputElement).type === 'checkbox';
  if (one) for (let x: Element | null = el; x && x !== box; x = x.parentElement) for (let y = before(x); y; y = before(y)) if (isTitle(y)) return { host: y, ref: null, name: y };
  if (wrap) return tick ? { host: wrap, ref: null, name: wrap } : { host: wrap, ref: [...wrap.children].find((x) => x.contains(el)) ?? null, name: wrap };
  const prev = before(el);
  if (label) return { host: label, ref: null, name: label };
  if (prev && (isTitle(prev) ? prev.tagName !== 'B' : !!el.id && (prev as HTMLLabelElement).htmlFor === el.id)) return { host: prev, ref: null, name: prev };
  const line = /flex|grid/.test(getComputedStyle(el.parentElement!).display);
  return line ? { host: el.parentElement!, ref: el.nextElementSibling, name: null } : { host: el.parentElement!, ref: el, over: true, name: null };
}

/** Kust otsida sama selgitusega i-d: tabelis on igal veerul oma. */
const around = (p: Place, box: Element) => (p.host.tagName === 'TH' ? p.host : box);
const nameOf = (el: Element, from: Element | null) => {
  const c = from?.cloneNode(true) as Element | undefined;
  c?.querySelectorAll('input, select, textarea, output, .info, .code').forEach((x) => x.remove());
  return (c?.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').replace(/:\s*$/, '').trim();
};
const autos = new Map<Element, HTMLElement>();

/** Lisab puuduvad i-tähed ja võtab ära need, mille väli on kadunud. */
function decorate(text: (key: string) => string) {
  const used = new Set<Element>();
  for (const el of document.querySelectorAll<HTMLElement>(QUERY)) {
    const k = keyOf(el), help = k && text(k.key);
    if (!k || !help) continue;
    const box = el.parentElement!.closest(BOX)!, had = autos.get(el), p = placeOf(el, k.one);
    const same = (x: Element) => x !== had && (x as HTMLElement).dataset.info === k.key;
    // nime taga on lehe enda i, või on sama selgitus samas kastis juba olemas
    if (p.name && [...p.name.querySelectorAll('.info')].some((x) => !isAuto(x) && (!k.one || same(x)))) continue;
    if ([...around(p, box).querySelectorAll('.info'), ...p.host.querySelectorAll('.info')].some((x) => same(x) && (k.one || !isAuto(x) || p.host.tagName === 'TH') && (!isAuto(x) || used.has(x)))) continue;
    const i = had ?? document.createElement('span'), code = p.name?.querySelector('.code')?.textContent || sectionCode(el.closest<HTMLElement>('.sec')?.dataset.s ?? '');
    const title = nameOf(el, p.name), head = code || title ? ['Inf', code, title].filter(Boolean).join(' ') : '', all = [head, help].filter(Boolean).join(': ');
    if (i.title !== all || i.dataset.info !== k.key) {
      i.className = `info${p.over ? ' over' : ''}`; i.tabIndex = 0; i.title = all; i.textContent = 'i';
      for (const [a, v] of [['role', 'button'], ['aria-label', all], ['data-auto', ''], ['data-info', k.key], ['data-head', head]]) i.setAttribute(a, v);
    }
    const next = p.ref === i ? i.nextElementSibling : p.ref;
    if (i.parentElement !== p.host || (next && i.nextElementSibling !== next)) p.host.insertBefore(i, next);
    autos.set(el, i); used.add(i);
  }
  for (const [el, i] of autos) if (!used.has(i)) { i.remove(); autos.delete(el); }
}

/** Nähtavad väljad, millel i puudub (testile). */
function missing(): string[] {
  return [...document.querySelectorAll<HTMLElement>(QUERY)].filter((el) => {
    if (!el.checkVisibility() || autos.has(el)) return false;
    const k = keyOf(el);
    if (!k) return true;
    const p = placeOf(el, k.one);
    return !p.name?.querySelector('.info') && ![...around(p, el.parentElement!.closest(BOX)!).querySelectorAll<HTMLElement>('.info')].some((x) => x.dataset.info === k.key);
  }).map((el) => el.outerHTML.slice(0, 120));
}

/** Üks kord lehe alguses. Edaspidi vaadatakse üle ainult siis, kui lehele tuli või sealt kadus mõni väli. */
export function initFieldHelp(text: (key: string) => string) {
  const field = (n: Node) => n instanceof Element && (n.matches(QUERY) || !!n.querySelector(QUERY) || (isInfo(n) && !isAuto(n)));
  new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes, ...m.removedNodes].some(field))) decorate(text); }).observe(document.body, { childList: true, subtree: true });
  decorate(text);
  (window as any).tkmNoInfo = missing;
}

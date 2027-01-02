/**
 * KIHT: FRONTEND. Struktuuri redaktor. `orgPanel` on mustand brauseris: puu, üksuse väljad ja pilt halduse lehel (haldus.ts), kus kogu puu
 * salvestub korraga ning server kontrollib õigust ja puu õigsust (validateOrg). `openOrgEditor` on sama puu aknana uue mängu aknas, kus
 * mängija teeb enda struktuure. Olemasolevate sõlmede id-d ei muutu, nii jäävad plaanide üksused oma ülema alla.
 */
import { BLOCKS, CHILD_KINDS, addBrigade, alike, chain, dropNode, growText, parseOrgText, spread, type OrgText, dealKit, forceOf, giveKit, takeKit, setPair, emptyKit, kitDef, kitEmpty, kitFromDef, sumKits, type KitKind, type OrgKind, type OrgNode, type Side } from '@tkm/engine';
import { kindName, roodNames } from './rood';
import { info } from './help';
import { kitEditHtml, kitTableHtml, readKitField } from './kitview';
import { dealable, pictureHtml, postsFor } from './orgpic';
import { api, errText } from './account';
import { morph } from './morph';
import { t, type Key } from './i18n';

type Esc = (s: unknown) => string;
const LEVELS: OrgKind[] = ['bde', 'bn', 'coy', 'plt', 'sqd', 'half', 'pos'];
/** Ametikohad, mida jao alla pakutakse. */
const POSTS = ['Brigaadiülem', 'Pataljoniülem', 'Jaoülem', 'Jaoülema abi', 'Laskur', 'Kuulipildur', 'Granaadiheitja', 'Täpsuslaskur', 'Parameedik', 'Masinajuht', 'Sihtur', 'Rühmaülem', 'Kompaniiülem'];

// --- Puu ja valitud üksuse väljad: sama osa on redaktori aknas ja halduse lehel (haldus.ts) ---

/** Mustand ühe poole puust. `naming` on pool, kelle nimetusi näidatakse (mallil on id-d alati siniste omad). */
export function orgPanel(esc: Esc, first: OrgNode[], start: Side, naming?: () => Side) {
  let nodes = first, side = start, pick: string = start, dirty = false, sure = '', count = 1;
  const nameSide = () => naming?.() ?? side;
  const past: OrgNode[][] = [], open = new Set<string>(nodes.filter((n) => n.kind === 'bde' || n.kind === 'bn' || n.kind === 'coy').map((n) => n.id));
  /** Lahti tehtud varustuse read (et joonistamine neid kinni ei paneks). */
  const kitOpen = new Set<string>();
  /** Pildil ehitamine: kelle „+ lisa“ on lahti, mitu koopiat tehakse, kas samasugused muutuvad kaasa ja mitu neid viimati oli. */
  let plus = '', times = 1, same = false, spreadN = 0, text: string | null = null;
  /** Kataloogist valitud, veel lisamata rida. */
  const kitPick: Record<KitKind, string> = { veh: '', wpn: '' };

  // --- Muudatused mustandis ---
  const kids = (id: string | null) => nodes.filter((n) => n.parent === id && n.side === side).sort((a, b) => Number(a.kind !== 'pos') - Number(b.kind !== 'pos') || a.sort - b.sort || a.name.localeCompare(b.name, 'et', { numeric: true }));
  const node = (id: string) => nodes.find((n) => n.id === id);
  const below = (id: string): string[] => [id, ...nodes.filter((n) => n.parent === id).flatMap((n) => below(n.id))];
  const change = (fn: () => void) => { past.push(structuredClone(nodes)); if (past.length > 50) past.shift(); fn(); spreadN = 0; if (same) ({ nodes, n: spreadN } = spread(past.at(-1)!, nodes, newId)); dirty = true; };
  /** Ühe muudatusega antud id-d ei ole veel puus, seepärast peetakse neid eraldi meeles. */
  const given = new Set<string>();
  const newId = () => { let id = ''; do id = `${side}.${Math.random().toString(36).slice(2, 8)}`; while (given.has(id) || node(id)); given.add(id); return id; };
  const lastSort = (parent: string) => Math.max(0, ...nodes.filter((n) => n.parent === parent).map((n) => n.sort));
  /** Järgmine vaba nimi: "3. rühm" järel "4. rühm". */
  const nextName = (parent: string, kind: OrgKind, like = '') => {
    if (kind === 'pos') return like || (nodes.some((n) => n.parent === parent && n.lead) ? 'Laskur' : t(`lead_${node(parent)!.kind}` as Key));
    const used = new Set(nodes.filter((n) => n.parent === parent && n.kind === kind).map((n) => parseInt(n.name, 10)));
    let i = 1; while (used.has(i)) i++;
    return /^\d+\./.test(like) ? like.replace(/^\d+/, String(i)) : like ? `${like} (${i})` : `${i}. ${kindName(kind, nameSide()).toLowerCase()}`;
  };
  const add = (kind: OrgKind) => change(() => {
    for (let i = 0; i < count; i++) {
      const lead = kind === 'pos' && !nodes.some((n) => n.parent === pick && n.lead);
      nodes.push({ id: newId(), side, parent: pick, kind, name: nextName(pick, kind).slice(0, 60), lead, sort: lead ? 0 : lastSort(pick) + 1 });
    }
    open.add(pick);
  });
  const copy = (n: OrgNode, count: number) => change(() => {
    const clone = (from: OrgNode, parent: string, name: string, sort: number) => {
      const id = newId(), under = nodes.filter((x) => x.parent === from.id);
      nodes.push({ ...from, id, parent, name, sort, lead: from.lead && from.id !== n.id });
      for (const k of under) clone(k, id, k.name, k.sort);
      return id;
    };
    for (let i = 0; i < count; i++) pick = clone(n, n.parent!, nextName(n.parent!, n.kind, n.name).slice(0, 60), lastSort(n.parent!) + 1);
  });
  const step = (n: OrgNode, d: number) => {
    const list = kids(n.parent).filter((x) => (x.kind === 'pos') === (n.kind === 'pos')), i = list.indexOf(n);
    if (!list[i + d]) return;
    change(() => { const ids = list.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; ids.forEach((id, k) => (node(id)!.sort = k + 1)); });
  };

  // --- Vaade ---
  const men = (id: string) => below(id).filter((x) => node(x)?.kind === 'pos').length;
  const tree = (parent: string | null): string => {
    const list = kids(parent);
    return list.length ? `<ul>${list.map((n) => {
      const has = nodes.some((x) => x.parent === n.id), isOpen = open.has(n.id);
      return `<li><div class="orow k-${n.kind}${n.id === pick ? ' on' : ''}" data-drop="${esc(n.id)}">${has ? `<button data-fold="${esc(n.id)}" aria-expanded="${isOpen}" aria-label="${esc(n.name)}">${isOpen ? '▾' : '▸'}</button>` : '<span class="nofold"></span>'}
        <button data-n="${esc(n.id)}" class="nm">${esc(n.name)}${n.lead ? ' ★' : ''}${n.pair ? ` <small>⇄ ${esc(node(n.pair)?.name ?? '')}</small>` : ''}</button>${n.kind === 'pos' ? '' : `<small>${esc(kindName(n.kind, nameSide()))} · ${men(n.id)}</small>`}</div>${has && isOpen ? tree(n.id) : ''}</li>`;
    }).join('')}</ul>` : '';
  };
  const tools = () => {
    const n = node(pick);
    if (!n) return `<p class="small">${esc(t('oePick'))}</p>`;
    const parents = n.parent ? nodes.filter((x) => x.side === side && CHILD_KINDS[x.kind].includes(n.kind) && !below(n.id).includes(x.id)) : [];
    const path = (x: OrgNode): string => (x.parent && node(x.parent)?.parent ? `${path(node(x.parent)!)} › ` : '') + x.name;
    return `<label for="oeName">${esc(kindName(n.kind, nameSide()))}: ${esc(t('oeName'))}</label><input id="oeName" maxlength="60" list="oePosts" value="${esc(n.name)}">
      ${n.kind === 'pos' ? `<label class="chk"><input type="checkbox" id="oeLead" ${n.lead ? 'checked' : ''}> ${esc(t('isLeader'))}${info('lead')}</label>` : ''}
      ${n.kind === 'pos' && ['sqd', 'half'].includes(node(n.parent ?? '')?.kind ?? '') ? `<label for="oePair">${esc(t('oePair'))}${info('pair')}</label><select id="oePair"><option value="">${esc(t('oePairNone'))}</option>${kids(n.parent).filter((x) => x.kind === 'pos' && x.id !== n.id).map((x) => `<option value="${esc(x.id)}" ${n.pair === x.id ? 'selected' : ''}>${esc(x.name)}${x.pair && x.pair !== n.id ? ` (${esc(t('oePairTaken'))})` : ''}</option>`).join('')}</select>` : ''}
      ${CHILD_KINDS[n.kind].length ? `<label>${esc(t('addChild'))}</label><div class="acts">${CHILD_KINDS[n.kind].map((k) => `<button data-add="${k}">+ ${esc(kindName(k, nameSide()))}</button>`).join('')}</div>` : ''}
      <label for="oeCount">${esc(t('oeCount'))}${info('oeCount')}</label><input id="oeCount" type="number" min="1" max="12" value="${count}">
      ${n.parent ? `<div class="acts"><button data-do="copy">${esc(t('oeCopy'))}</button><button data-do="up" aria-label="${esc(t('oeUp'))}" title="${esc(t('oeUp'))}">↑</button><button data-do="down" aria-label="${esc(t('oeDown'))}" title="${esc(t('oeDown'))}">↓</button></div>
      <label for="oeParent">${esc(t('oeUnder'))}${info('oeUnder')}</label><select id="oeParent">${parents.map((x) => `<option value="${esc(x.id)}" ${x.id === n.parent ? 'selected' : ''}>${esc(path(x))}</option>`).join('')}</select>
      <div class="acts"><button data-do="del" class="danger">${esc(t(sure === 'del' ? 'deleteSure' : 'deleteNode'))}</button></div>` : ''}
      ${!n.parent && n.kind === 'bn' ? `<div class="acts"><button data-do="bde">${esc(t('addBde'))}</button>${info('addBde')}</div>` : ''}
      <h4>${esc(t(n.kind === 'pos' ? 'kitMan' : 'kitTitle'))}${info(n.kind === 'pos' ? 'kitMan' : 'kit')}</h4>${kitEditHtml(n.kit ?? emptyKit(), side, esc, kitOpen, kitPick)}${below(n.id).length > 1 ? `<details class="kitsum"><summary>${esc(t('kitSum'))}${info('kitSum')}</summary>${kitTableHtml(sumKits(below(n.id).slice(1).map((x) => node(x)?.kit)), esc)}</details>` : ''}`;
  };
  /** Varustuse muutmine mustandis: tühi varustus kustutatakse sõlmelt. */
  const editKit = (fn: (k: NonNullable<OrgNode['kit']>) => void) => change(() => {
    const m = node(pick)!, k = structuredClone(m.kit ?? emptyKit());
    fn(k);
    if (kitEmpty(k)) delete m.kit; else m.kit = k;
  });
  // --- Ehitamine pildil ---
  /** Üksus, kus valitud koht on: mehe puhul tema üksus. */
  const unit = () => { const n = node(pick); return n?.kind === 'pos' ? node(n.parent!) : n; };
  const putKit = (id: string, kind: KitKind, key: string) => change(() => {
    const d = kitDef(key), m = node(id)!, k = structuredClone(m.kit ?? emptyKit()), old = d && k[kind].find((x) => x.name === d.name);
    if (!d) return;
    if (old) old.n++; else k[kind].push(kitFromDef(d));
    m.kit = k;
  });
  /** Tekst läheb valitud üksuse alla; kui see tase sinna ei sobi, siis lähima sobiva ülema alla. Terve pataljoni tekst asendab kogu struktuuri. */
  const reading = (): { x: OrgText; to: OrgNode } | null => {
    if (!text?.trim()) return null;
    const line = chain(nodes, unit()?.id).map((id) => node(id)!), tries = line.map((to) => ({ to, x: parseOrgText(text!, side, to.kind) })), whole = tries.find((r) => r.x.whole);
    return whole ? { x: whole.x, to: node(side)! } : tries.find((r) => !r.x.notes.some((n) => n.code === 'place')) ?? tries[0] ?? null;
  };
  /** Mis tekstist sünnib: uued sõlmed ja üksuse enda varustus. */
  const grown = (r: { x: OrgText; to: OrgNode }): OrgNode[] | null => {
    const base = r.x.whole ? nodes.filter((n) => n.side !== side) : nodes, add = growText(r.x.top, base, r.to.id, side, newId);
    return add && roodNames(add);
  };
  const applyText = () => {
    const r = reading(), add = r && grown(r);
    if (!r || !add) return;
    change(() => {
      const { kit: _, ...root } = r.to, had = r.x.whole ? emptyKit() : structuredClone(r.to.kit ?? emptyKit());
      for (const kind of ['veh', 'wpn'] as const) for (const i of r.x.top.kit[kind]) { const old = had[kind].find((x) => x.name === i.name); if (old) old.n += i.n; else had[kind].push(i); }
      const name = r.x.whole && !/^(pataljon|brigaad|battalion|brigade)$/i.test(r.x.top.name) ? r.x.top.name.charAt(0).toUpperCase() + r.x.top.name.slice(1) : r.to.name;
      const to: OrgNode = { ...root, name: name.slice(0, 60), kind: r.x.whole ? r.x.top.kind : root.kind, ...(kitEmpty(had) ? {} : { kit: had }) };
      nodes = [...(r.x.whole ? [...nodes.filter((n) => n.side !== side), to] : nodes.map((n) => (n.id === to.id ? to : n))), ...add];
    });
    for (const n of add) if (n.kind === 'coy') open.add(n.id);
    open.add(r.to.id); pick = r.to.id; text = null;
  };
  /** Eelvaade: üksused, ühesugused mehed kokku loetud, masinad ja relvad. */
  const textHtml = (): string => {
    if (text === null) return '';
    const r = reading(), add = r && grown(r), all = add ?? [], kids = (id: string) => all.filter((n) => n.parent === id).sort((a, b) => a.sort - b.sort);
    const crew = (id: string) => { const m = new Map<string, number>(); for (const n of kids(id)) if (n.kind === 'pos') { const k = n.name + (n.kit ? ` (${[...n.kit.veh, ...n.kit.wpn].map((i) => shortKit(i)).join(', ')})` : ''); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].map(([k, c]) => (c > 1 ? `${c}× ${k}` : k)).join(', '); };
    const kit = (k?: { veh: { name: string; n: number }[]; wpn: { name: string; n: number }[] }) => [...(k?.veh ?? []), ...(k?.wpn ?? [])].map(shortKit).join(', '), line = (id: string, k?: OrgNode['kit']) => [crew(id), kit(k)].filter(Boolean).join(' · ');
    const list = (id: string): string => { const u = kids(id).filter((n) => n.kind !== 'pos'); if (!u.length) return '';
      // järjestikused ühesugused üksused ühel real: "1.–3. jagu"
      const rows: { a: string; z: string; tail: string; body: string }[] = [];
      for (const n of u) {
        const [, no = '', tail] = n.name.match(/^(\d+)\.\s+(.*)$/) ?? [, '', n.name], l = line(n.id, n.kit), body = `</b>${l ? `: ${esc(l)}` : ''}${list(n.id)}`, last = rows.at(-1);
        if (no && last?.a && last.tail === tail && last.body === body) last.z = no; else rows.push({ a: no, z: no, tail: tail!, body });
      }
      return `<ul>${rows.map((r) => `<li><b>${r.a ? `${r.a}.${r.z !== r.a ? `–${r.z}.` : ''} ` : ''}${esc(r.tail)}${r.body}</li>`).join('')}</ul>`;
    };
    const menN = all.filter((n) => n.kind === 'pos').length, cars = [...all.map((n) => n.kit), r?.x.top.kit].reduce((s, k) => s + (k?.veh ?? []).reduce((a, i) => a + i.n, 0), 0), some = all.length || cars || r?.x.top.kit.wpn.length;
    return `<div class="otext"><p class="small">${esc(t('bldTextHelp'))}</p><textarea data-orgtext rows="9" maxlength="20000" spellcheck="false" aria-label="${esc(t('bldText'))}" placeholder="${esc(t('bldTextEx'))}">${esc(text)}</textarea>
      ${r && !add ? `<p class="note">${esc(t('bldMany'))}</p>` : ''}${r?.x.notes.map((n) => `<p class="note">${esc(t(n.code === 'place' ? 'bldNoPlace' : 'bldGuess').replace('{n}', n.name))}</p>`).join('') ?? ''}
      ${some ? `<div class="oprev" id="orgPrev"><b>${esc(t('bldPrev').replace('{u}', String(all.filter((n) => n.kind !== 'pos').length)).replace('{m}', String(menN)).replace('{c}', String(cars)))}</b>${line(r!.to.id, r!.x.top.kit) ? `<p>${esc(r!.to.name)}: ${esc(line(r!.to.id, r!.x.top.kit))}</p>` : ''}${list(r!.to.id)}</div>` : ''}
      <div class="acts"><button data-do="textGo" class="on" ${some ? '' : 'disabled'}>${esc(t(r?.x.whole ? 'bldWhole' : 'bldGo').replace('{n}', r?.to.name ?? ''))}</button><button data-do="text">${esc(t('cancel'))}</button></div></div>`;
  };
  const shortKit = (i: { name: string; n: number }) => `${i.n > 1 ? `${i.n}× ` : ''}${i.name.replace(/\s*\(.*$/, '') || i.name}`;
  /** Ehitamise nupp pildil. Tagastab false, kui nupp ei ole selle osa oma. */
  const build = (b: HTMLElement): boolean => {
    const d = b.dataset, n = node(pick), to = node(plus);
    if (d.plus !== undefined) plus = d.plus;
    else if (d.do === 'text') text = text === null ? '' : null;
    else if (d.do === 'textGo') applyText();
    else if (d.do === 'clone' && n?.parent) { const was = pick, k = times; copy(n, k); pick = was; times = 1; }
    else if (d.do === 'again' && n?.kind === 'pos') { const was = pick; copy(n, 1); pick = was; }
    else if (d.do === 'off' && n?.kind === 'pos') { change(() => { nodes = nodes.filter((x) => x.id !== n.id).map((x) => { if (x.pair !== n.id) return x; const { pair: _, ...r } = x; return r; }); }); pick = n.parent!; }
    else if (d.post && to) change(() => { const lead = d.post === t(`lead_${to.kind}` as Key) && !nodes.some((x) => x.parent === to.id && x.lead); nodes.push({ id: newId(), side, parent: to.id, kind: 'pos', name: d.post!, lead, sort: lead ? 0 : lastSort(to.id) + 1 }); });
    else if (d.block && to) change(() => { nodes = [...nodes, ...roodNames(growText(parseOrgText(BLOCKS.find((x) => x.key === d.block)!.text, side, to.kind).top, nodes, to.id, side, newId)!)]; open.add(to.id); });
    else if (d.putveh && to) putKit(to.id, 'veh', d.putveh);
    else if (d.less && to?.kit) change(() => { const m = node(to.id)!, k = structuredClone(m.kit!), l = k[d.less as KitKind], i = +d.i!; if (--l[i].n < 1) l.splice(i, 1); if (kitEmpty(k)) delete m.kit; else m.kit = k; });
    else return false;
    return true;
  };
  /** Nupp puus või üksuse väljade juures. Tagastab false, kui nupp ei ole selle osa oma. */
  const click = (b: HTMLElement): boolean => {
    const n = node(pick), act = b.dataset.do, was = sure;
    sure = '';
    if (build(b)) return true;
    if (b.dataset.fold) { if (!open.delete(b.dataset.fold)) open.add(b.dataset.fold); }
    else if (b.dataset.n) { if (pick !== b.dataset.n) kitOpen.clear(); pick = b.dataset.n; }
    else if (b.dataset.s) { side = b.dataset.s as Side; pick = side; }
    else if (b.dataset.add) add(b.dataset.add as OrgKind);
    else if (act === 'all') for (const x of nodes) open.add(x.id);
    else if (act === 'none') { open.clear(); open.add('b'); open.add('r'); }
    else if (act === 'undo') { nodes = past.pop() ?? nodes; dirty = true; if (!node(pick)) pick = side; }
    else if (act === 'copy' && n?.parent) copy(n, count);
    else if ((act === 'up' || act === 'down') && n) step(n, act === 'up' ? -1 : 1);
    else if (act === 'del' && n?.parent) {
      if (was !== 'del') sure = 'del';
      else { const gone = new Set(below(n.id)); change(() => { nodes = nodes.filter((x) => !gone.has(x.id)); }); pick = n.parent; }
    } else if (act === 'bde' && n && !n.parent) { const id = newId(); change(() => { nodes = addBrigade(nodes, side, `1. ${t('k_bde').toLowerCase()}`, id); }); open.add(side); open.add(id); pick = side; }
    else if (b.dataset.kitadd) {
      const kind = b.dataset.kitadd as KitKind, d = kitDef(kitPick[kind]);
      editKit((k) => { k[kind].push(d ? kitFromDef(d) : { name: t('kitNew'), n: 1, cap: '' }); kitOpen.add(`${kind}${k[kind].length - 1}`); });
    } else if (b.dataset.kitdel) {
      const kind = b.dataset.kitdel as KitKind, i = +b.dataset.i!;
      editKit((k) => { k[kind].splice(i, 1); });
      for (const x of [...kitOpen]) if (x.startsWith(kind)) kitOpen.delete(x);
    } else if (b.dataset.deal) { const list = dealable(nodes, b.dataset.deal); change(() => { for (const id of list) nodes = dealKit(nodes, id); }); }
    else return false;
    return true;
  };
  /** Muudetud väli. Tagastab true, kui pilt tuleb uuesti joonistada. */
  const input = (x: HTMLInputElement): boolean => {
    if (x.dataset.same !== undefined) { same = x.checked; return true; }
    if (x.dataset.times !== undefined) { times = Math.max(1, Math.min(12, Math.round(+x.value) || 1)); return true; }
    if (x.dataset.orgtext !== undefined) { text = x.value; return true; }
    if (x.dataset.putkit) { if (x.value && node(plus)) putKit(plus, x.dataset.putkit as KitKind, x.value); x.value = ''; return true; }
    if (x.dataset.nm) { const m = node(x.dataset.nm), v = x.value.trim(); if (m && v && v !== m.name) change(() => { node(m.id)!.name = v.slice(0, 60); }); else if (m) x.value = m.name; return true; }
    const n = node(pick);
    if (!n) return false;
    if (x.id === 'oeName' && x.value.trim() && x.value.trim() !== n.name) change(() => { node(pick)!.name = x.value.trim(); });
    // relv või sõiduk võitleja reas: kataloogist (c:võti) või tema üksuse ühisest varustusest (s:üksus:rida)
    if (x.dataset.man) {
      const [from, id, i] = x.value.split(':'), kind = x.dataset.man as KitKind, d = from === 'c' ? kitDef(id) : undefined;
      if (d) change(() => { nodes = giveKit(nodes, n.id, d); }); else if (from === 's') change(() => { nodes = takeKit(nodes, n.id, id, kind, +i); });
      x.value = '';
      return true;
    }
    if (x.dataset.kitpick) { kitPick[x.dataset.kitpick as KitKind] = x.value; return false; }
    if (x.dataset.kit) { editKit((k) => { readKitField(k, x); }); return true; }
    if (x.id === 'oePair') change(() => { nodes = setPair(nodes, n.id, x.value || null); });
    if (x.id === 'oeCount') count = Math.max(1, Math.min(12, Math.round(+x.value) || 1));
    // üksusel on üks ülem
    if (x.id === 'oeLead') change(() => { for (const k of nodes) if (k.parent === n.parent && k.kind === 'pos') k.lead = k.id === n.id && x.checked; });
    if (x.id === 'oeParent' && x.value !== n.parent) change(() => { const m = node(pick)!; m.sort = lastSort(x.value) + 1; m.parent = x.value; m.lead = false; open.add(x.value); });
    return true;
  };
  return {
    treeHtml: () => tree(null), toolsHtml: tools, click, input,
    /** Sama puu pildina (orgpic.ts). */
    picHtml: (can: boolean) => pictureHtml(nodes, pick, side, can, esc, nameSide(), { plus, sure: sure === 'del', same, peers: unit() ? alike(nodes, unit()!.id).length : 0, times, text: can ? textHtml() : '' }),
    /** Lohistamine: sõlm teise üksuse alla või samasuguse ette. Tagastab false, kui sinna ei sobi. */
    drop: (id: string, onto: string): boolean => { const next = dropNode(nodes, id, onto); if (next === nodes) return false; change(() => { nodes = next; }); open.add(node(id)?.parent ?? side); return true; },
    /** Mitut samasugust üksust viimane muudatus lisaks puudutas; loetakse üks kord. */
    get also() { const n = spreadN; spreadN = 0; return n; },
    /** Ametikohtade pakkumised nimeväljale. */
    postsHtml: () => `<datalist id="oePosts">${node(pick)?.kind === 'pos' ? [...new Set([...POSTS, ...postsFor('sqd'), ...postsFor('bn'), ...postsFor('coy'), ...postsFor('plt')])].map((x) => `<option value="${esc(x)}">`).join('') : ''}</datalist>`,
    toggle: (d: HTMLDetailsElement) => { const k = d.dataset?.open; if (k) { if (d.open) kitOpen.add(k); else kitOpen.delete(k); } },
    /** Sõlmed salvestamiseks: server loeb puud järjest, ülemad enne alluvaid. */
    list: () => [...nodes].sort((a, b) => LEVELS.indexOf(a.kind) - LEVELS.indexOf(b.kind)),
    /** Puu asendamine väljast (arvudest tehtud struktuur): valik ja lahti tehtud osad jäävad. */
    replace: (next: OrgNode[]) => { nodes = next; if (!node(pick)) pick = side; for (const n of nodes) if (n.kind === 'coy') open.add(n.id); },
    get side() { return side; }, get root() { return pick === side; }, get dirty() { return dirty; }, get undo() { return past.length > 0; },
    touch: (v: boolean) => { dirty = v; }, calm: () => { sure = ''; },
  };
}
export type OrgPanel = ReturnType<typeof orgPanel>;

/** Tüüpstruktuuri muutmine: valmis tüüp (key) avaneb koopiana, enda mall (id) salvestub enda peale või uue mallina. */
export interface TemplateEdit { id: number | null; key?: string; name: string }

export async function openOrgEditor(esc: Esc, onSaved: (nodes: OrgNode[]) => void, toast: (s: string) => void, tpl: TemplateEdit) {
  let nodes: OrgNode[], tplName = tpl.name;
  try {
    nodes = (await api<{ nodes: OrgNode[] }>('/api/org/templates/get', tpl.key ? { key: tpl.key } : { id: tpl.id })).nodes;
  } catch (e) { return toast(errText(e)); }
  // mallil poolt ei ole: vastase tüüpüksuse puhul kasutatakse vastase nimetusi
  const p = orgPanel(esc, nodes, 'b', () => forceOf(tpl.key)?.side ?? 'b');
  let sure = '';
  const dlg = document.createElement('dialog');
  dlg.className = 'plans orged';
  const draw = () => morph(dlg, `<h2>${esc(t('tplEditTitle'))}</h2><p class="small">${esc(t(tpl.key ? 'tplEditCopy' : 'tplEditHelp'))}</p>
    <label for="oeTpl">${esc(t('tplName'))}${info('tpl')}</label><input id="oeTpl" maxlength="60" value="${esc(tplName)}">
    <div class="acts"><span class="grow"></span>
      <button data-do="all">${esc(t('oeOpen'))}</button><button data-do="none">${esc(t('oeFold'))}</button><button data-do="undo" ${p.undo ? '' : 'disabled'}>${esc(t('undo'))}</button></div>
    <div class="cols"><div class="tree">${p.treeHtml()}</div><div class="side">${p.toolsHtml()}</div></div>
    ${p.postsHtml()}
    <div class="acts end"><button data-do="close">${esc(t(sure === 'close' ? 'oeDrop' : 'close'))}</button>${tpl.id != null ? `<button data-do="saveNew">${esc(t('tplSaveNew'))}</button>` : ''}<button data-do="save" class="on" ${p.dirty || tpl.id == null ? '' : 'disabled'}>${esc(t(tpl.id != null ? 'tplSave' : 'tplSaveNew'))}</button></div>`);

  // --- Klõpsud ja väljad ---
  dlg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const act = b.dataset.do, was = sure;
    sure = '';
    if (!p.click(b)) {
      if (act === 'close') { if (p.dirty && was !== 'close') sure = 'close'; else return dlg.close(); }
      else if (act === 'save') return void save();
      else if (act === 'saveNew') return void save(true);
    }
    draw();
  });
  dlg.addEventListener('change', (e) => {
    const x = e.target as HTMLInputElement;
    if (x.id === 'oeTpl') { tplName = x.value.trim(); p.touch(true); return draw(); }
    if (p.input(x)) draw();
  });
  dlg.addEventListener('toggle', (e) => p.toggle(e.target as HTMLDetailsElement), true);
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) { e.preventDefault(); (e.target as HTMLElement).blur(); } });
  // Esc ei viska pooleli tööd ära
  dlg.addEventListener('cancel', (e) => { if (p.dirty) { e.preventDefault(); sure = 'close'; draw(); } });
  dlg.addEventListener('close', () => dlg.remove());
  async function save(asNew = false) {
    const list = p.list();
    if (!tplName) return toast(t('err_noName'));
    try {
      await api('/api/org/templates/put', { id: asNew || tpl.id == null ? null : tpl.id, name: tplName, nodes: list });
      p.touch(false); onSaved(list); dlg.close(); toast(t('templateSaved'));
    } catch (e) { toast(errText(e)); }
  }
  document.body.appendChild(dlg);
  draw();
  dlg.showModal();
}

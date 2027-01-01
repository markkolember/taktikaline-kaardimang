/**
 * KIHT: MÄNGUMOOTOR. Struktuur tekstist: lihtne loend ("kompanii: ülem, veebel, sidemees, 4 veoautot") muutub struktuuripuuks.
 * Kõik käib siinsete reeglitega, teksti kuhugi ei saadeta. Valmis plokid (BLOCKS) on samas keeles kirjutatud näidiskoosseisud.
 *
 * Reeglid: real on üksus ja kooloni järel tema mehed, masinad, relvad ja alluvad. Number ees tähendab arvu ("3 rühma"), number punktiga
 * on nimi ("3. rühm"). Taandega rida kuulub selle rea alla, mis on temast vasakul; taandeta rida viimase kõrgema üksuse alla.
 * Kui "3 jagu" järel tuleb rida "jagu: ...", kirjeldab see neid kolme. Kirjeldamata jagu, rühm ja kompanii saavad tavalise koosseisu.
 */
import { kitDef, kitFromDef, type Kit, type KitItem, type KitKind } from './equipment.js';
import { CHILD_KINDS, type OrgKind, type OrgNode } from './org.js';
import type { Side } from './types.js';

interface Man { name: string; lead?: boolean; kit?: Kit }
/** Üks üksus tekstist; `n` ühesugust. `base` on nimi, mille ette käib number ("rühm" -> "2. rühm"). */
export interface UnitText { kind: OrgKind; name: string; base: string; n: number; men: Man[]; kids: UnitText[]; kit: Kit; /** Koosseis on vaikimisi plokist. */ usual?: boolean }
/** `place`: üksus ei sobi siia alla ja jäi välja; `guess`: taset ei olnud öeldud, sai jagu; `many`: liiga suur. */
export interface TextNote { code: 'place' | 'guess' | 'many'; name: string }
/** `top` on koht, kuhu tekst läheb: tema mehed ja alluvad lisatakse valitud üksusele. `whole`: tekst kirjeldab tervet pataljoni või brigaadi. */
export interface OrgText { top: UnitText; whole: boolean; notes: TextNote[] }

export interface OrgBlock { key: string; kind: OrgKind; et: string; en: string; text: string }
export const BLOCKS: OrgBlock[] = [
  { key: 'half', kind: 'half', et: 'Pooljagu', en: 'Half-squad', text: 'pooljagu: pooljao ülem, kuulipildur, 2 laskurit' },
  { key: 'sqd', kind: 'sqd', et: 'Jagu', en: 'Squad', text: 'jagu: jaoülem, jaoülema abi, kuulipildur, granaadiheitja, 2 laskurit, täpsuslaskur, parameedik' },
  { key: 'drone', kind: 'sqd', et: 'Droonimeeskond', en: 'Drone team', text: 'droonimeeskond: meeskonnaülem, 2 droonioperaatorit, autojuht, auto, luuredroon, 2 fpv-drooni' },
  { key: 'sup', kind: 'sqd', et: 'Tagamismeeskond', en: 'Support team', text: 'tagamismeeskond: meeskonnaülem, parameedik, 2 laskurit, 2 autojuhti, 2 veoautot' },
  { key: 'plt', kind: 'plt', et: 'Rühm', en: 'Platoon', text: 'rühm: rühmaülem, rühmavanem, sidemees, 3 jagu' },
  { key: 'dplt', kind: 'plt', et: 'Droonirühm', en: 'Drone platoon', text: 'droonirühm: rühmaülem, sidemees, 3 droonimeeskonda' },
  { key: 'coy', kind: 'coy', et: 'Kompanii', en: 'Company', text: 'kompanii: kompaniiülem, veebel, sidemees, autojuht, veoauto, 3 rühma' },
];
const LEAD: Record<OrgKind, string> = { bde: 'Brigaadiülem', bn: 'Pataljoniülem', coy: 'Kompaniiülem', plt: 'Rühmaülem', sqd: 'Jaoülem', half: 'Pooljao ülem', pos: '' };
const WORDS = ['null', 'üks', 'kaks', 'kolm', 'neli', 'viis', 'kuus', 'seitse', 'kaheksa', 'üheksa', 'kümme', 'üksteist', 'kaksteist'];
/** Üksuse sõnad: [lõpp mis tahes käändes, algvorm, tase]. */
const UNITS_ET: [RegExp, string, OrgKind][] = [
  [/brigaadi?(d|sid)?$/, 'brigaad', 'bde'], [/pataljoni?(d|sid)?$/, 'pataljon', 'bn'], [/kompanii\/roo(d|da|did)$/, 'kompanii/rood', 'coy'], [/kompanii(d|sid)?$/, 'kompanii', 'coy'], [/roo(d|da|did|dasid)$/, 'rood', 'coy'], [/patarei(d|sid)?$/, 'patarei', 'coy'],
  [/rühm(a|ad|i|asid)?$/, 'rühm', 'plt'], [/pool(jagu|jaod|jagusid)$/, 'pooljagu', 'half'], [/(jagu|jaod|jagusid)$/, 'jagu', 'sqd'], [/meeskon(d|da|nad|di)$/, 'meeskond', 'sqd'], [/sal(k|ka|gad|ku)$/, 'salk', 'sqd'], [/gru(pp|ppi|pid)$/, 'grupp', 'sqd'],
  [/brigades?$/, 'brigade', 'bde'], [/battalions?$/, 'battalion', 'bn'], [/compan(y|ies)$/, 'company', 'coy'], [/platoons?$/, 'platoon', 'plt'], [/half-squads?$/, 'half-squad', 'half'], [/squads?$/, 'squad', 'sqd'], [/teams?$/, 'team', 'sqd'],
];
/** Üksuse enda juhtkond ei ole eraldi üksus: mehed ja autod on üksusel endal. */
const STAFF = /^(juhtkond|juhtkonda|juhatus|juhtimine|staap|command|hq)$/i;
/** Masinad ja relvad: [tekst, sinise kataloogi võti, punase võti]. Esimene sobiv loeb. */
const THINGS: [RegExp, string, string?][] = [
  [/cv-?\s?90/, 'cv90'], [/^pasi|xa-?18/, 'pasi'], [/^sisu/, 'sisu'], [/^man\b/, 'man'], [/mt-?lb/, 'mtlb'], [/bmd/, 'bmd2'], [/btr/, 'btr82'], [/brdm/, 'brdm2'], [/^t-?72|^tank$/, 'tankr'], [/kamaz|^ural/, 'kamaz'], [/nona|2s9/, 'nona'],
  [/veoauto|veok$|^trucks?$/, 'sisu', 'kamaz'], [/soomuk$|soomustransport|^apcs?$/, 'pasi', 'mtlb'], [/^(auto|sõiduk|masin|maastur|džiip|cars?)$|^maastiku(auto|sõiduk)/, 'car'],
  [/püstolkuulip/, ''], [/^rahe|r20/, 'rahe'], [/ak-?74|kala[sš]nikov/, 'ak74'], [/raskekuulipilduja|12,7/, 'm2', 'kord'], [/^mag$|ksp/, 'mag'], [/^pkm/, 'pkm'], [/kuulipilduja$/, 'mag', 'pkm'], [/püstol$|^pistol$/, 'pistol'],
  [/automaatgranaad|ags/, 'ags17'], [/allakinnit/, 'gl40'], [/^automaat$/, 'rahe', 'ak74'], [/täpsuspüss/, 'dmr', 'svd'], [/^svd/, 'svd'], [/carl|gustaf/, 'cg'], [/at-?4|m72/, 'at4'], [/javelin/, 'jav'], [/rpg-?7/, 'rpg7'], [/rpg-?26/, 'rpg26'],
  [/kornet/, 'kornet'], [/fagot/, 'fagot'], [/tankitõrjerake/, 'jav', 'fagot'], [/60.*miinipilduja|miinipilduja.*60/, 'mor60'], [/120.*miinipilduja|miinipilduja.*120/, 'mor120'], [/miinipilduja$|miinipilduja.*8[12]/, 'mor81', 'mor82r'],
  [/^igla|verba/, 'igla'], [/mistral/, 'mistral'], [/käsigranaat$|^granaat$/, 'gren'], [/luuredroon$|^isr/, 'isr'], [/droon$|fpv/, 'fpv'],
];
/** Muu masin saab oma nime ja maastikusõiduki omadused. */
const OTHER_CAR = /(auto|buss|furgoon|atv|traktor|mönkijä)$/, PERSON = /(juht|ülem|[lrdpt]ur|operaator|mees|meedik|tehnik|ist|nik|abi|vanem|veebel)$/;

const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const bare = (s: string) => s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
/** Arvu järel olev sõna algvormi: "2 laskurit" -> "laskur", "4 veoautot" -> "veoauto". */
export function singular(s: string): string {
  const rules: [RegExp, string][] = [[/meest$/, 'mees'], [/mehed$/, 'mees'], [/veeblit$/, 'veebel'], [/vanemat$/, 'vanem'], [/ülemat$/, 'ülem'], [/juhti$/, 'juht'], [/(r|n)it$/, '$1'], [/(meedik|tehnik|haanik|nik|soomuk|veok|sõiduk)ut$/, '$1'], [/(soomuk|veok|sõiduk)it$/, '$1'], [/isti$/, 'ist'], [/eeri$/, 'eer'], [/ari$/, 'ar'],
    [/drooni$/, 'droon'], [/püstolit$/, 'püstol'], [/masinat$/, 'masin'], [/maasturit$/, 'maastur'], [/bussi$/, 'buss'], [/tanki$/, 'tank'], [/automaati$/, 'automaat'], [/granaati$/, 'granaat'], [/raketti$/, 'rakett'], [/püssi$/, 'püss'], [/džiipi$/, 'džiip'], [/(auto|ja|abi|liige)t$/, '$1']];
  const r = rules.find(([re]) => re.test(s));
  return r ? s.replace(r[0], r[1]) : s;
}
/** "3 rühma", "kolm rühma", "3x rühm", "rühm x3" -> [3, "rühma"]. "3. rühm" ja "81 mm" ei ole arvud. */
function counted(s: string): [number, string] {
  const a = s.match(/^(\d{1,3})\s*(?:[x×*]|tk)?\s+(?!mm\b)(\D.*|\d+ mm.*)$/i) ?? s.match(/^(\d{1,3})[x×*]\s*(.+)$/i), b = s.match(/^(.+?)\s*[x×*]\s*(\d{1,3})$/i), w = s.match(/^(\S+)\s+(.+)$/), k = w ? WORDS.indexOf(w[1].toLowerCase()) : -1;
  const [n, rest] = a ? [+a[1], a[2]] : b ? [+b[2], b[1]] : k > 0 ? [k, w![2]] : [1, s];
  return [Math.max(1, Math.min(60, n)), rest.trim()];
}
/** Loend osadeks koma, semikooloni, plussi ja sõna "ja" järgi; sulgudes olev jääb kokku. */
function pieces(s: string): string[] {
  const out = ['']; let deep = 0;
  for (const part of s.split(/([(),;+])|(?<=[^-\s])\s+(ja|and)\s+/i)) {
    if (part === undefined) continue;
    if (part === '(') deep++; else if (part === ')') deep = Math.max(0, deep - 1);
    if (!deep && /^([,;+]|ja|and)$/i.test(part)) out.push(''); else out[out.length - 1] += deep && /^(ja|and)$/i.test(part) ? `, ` : part;
  }
  return out.map((x) => x.trim().replace(/[.]$/, '')).filter(Boolean);
}
const noKit = (): Kit => ({ veh: [], wpn: [], note: '' });
const put = (k: Kit, kind: KitKind, item: KitItem) => { const same = k[kind].find((x) => x.name === item.name); if (same) same.n += item.n; else k[kind].push(item); };
/** Masin või relv teksti järgi; null, kui see on inimene. */
function thing(text: string, n: number, side: Side): { kind: KitKind; item: KitItem } | null {
  const one = singular(text), s = one.toLowerCase();
  if (PERSON.test(bare(s))) return null;
  const hit = THINGS.find(([re]) => re.test(s)), d = kitDef(hit && ((side === 'r' && hit[2]) || hit[1]));
  if (d) return { kind: d.kind, item: kitFromDef(d, n) };
  return OTHER_CAR.test(s) ? { kind: 'veh', item: { ...kitFromDef(kitDef('car')!, n), name: up(one).slice(0, 60) } } : null;
}
/** Üksus nime järgi: mitu, algvormis nimi ja tase. */
function unitOf(text: string): UnitText | null {
  const [n, rest] = counted(text), plain = bare(rest), low = plain.toLowerCase(), hit = UNITS_ET.find(([re]) => re.test(low));
  if (!hit) return null;
  const base = plain.slice(0, low.search(hit[0])) + hit[1], tail = rest.match(/\(.*\)\s*$/)?.[0] ?? '';
  return { kind: hit[2], name: (base + (tail ? ` ${tail}` : '')).trim(), base: base.trim(), n, men: [], kids: [], kit: noKit() };
}

/** Loeb teksti. `into` on selle üksuse tase, kuhu tekst läheb. Tundmatut sõna loetakse ametikohaks, viga ei teki. */
export function parseOrgText(raw: string, side: Side, into: OrgKind = 'bn'): OrgText {
  const notes: TextNote[] = [], top: UnitText = { kind: into, name: '', base: '', n: 1, men: [], kids: [], kit: noKit() };
  const lines = raw.slice(0, 20000).split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    const t = l.replace(/\t/g, '    '), dot = t.match(/^(\s*)(?:[-*•–]\s+)?(.*)$/)!;
    return { at: dot[1].length, s: dot[2].trim() };
  });
  const stepped = new Set(lines.map((l) => l.at)).size > 1, stack: { at: number; u: UnitText }[] = [{ at: -1, u: top }];
  let whole = false;
  const may = (p: UnitText, kind: OrgKind) => CHILD_KINDS[p.kind].includes(kind);
  const put1 = (u: UnitText, text: string) => {
    const open = text.match(/^(.*?)\s*\((.*)\)$/), sub = unitOf(text);
    if (sub) { if (may(u, sub.kind)) u.kids.push(sub); else notes.push({ code: 'place', name: text }); return; }
    const [n, rest] = counted(text.replace(/^\d+[.)]\s+/, '')), it = thing(rest, n, side);
    if (it) return put(u.kit, it.kind, it.item);
    let name = open ? counted(text)[1].match(/^(.*?)\s*\(/)?.[1] ?? rest : rest, kit: Kit | undefined;
    if (open) for (const x of pieces(open[2])) { const [k, r] = counted(x), g = thing(r, k, side); if (g) put((kit ??= noKit()), g.kind, g.item); else name += ` (${x})`; }
    if (n > 1) name = singular(name);
    const lead = !u.men.some((m) => m.lead) && /(ülem|pealik|commander|leader)$/i.test(name) && !/asetäitja|abi/i.test(name);
    if (/^ülem$/i.test(name)) name = u.base.toLowerCase().endsWith('meeskond') ? 'Meeskonnaülem' : LEAD[u.kind];
    for (let i = 0; i < n; i++) u.men.push({ name: up(name).slice(0, 60), ...(lead && !i ? { lead: true } : {}), ...(kit ? { kit: structuredClone(kit) } : {}) });
  };
  for (const { at, s } of lines) {
    const cut = s.match(/^([^:(,]*(?:\([^)]*\))?[^:(,]*):\s*(.*)$/) ?? s.match(/^([^,(]*(?:\([^)]*\))?)\s+[-–]\s+(.*)$/), head = (cut ? cut[1] : s).trim(), rest = cut?.[2] ?? '';
    let u = cut || !/[,;]/.test(s) ? unitOf(head) : null;
    const staff = STAFF.test(head);
    while (stack.length > 1 && stepped && stack.at(-1)!.at >= at) stack.pop();
    if (staff || (!u && !cut)) {
      // juhtkonna mehed kuuluvad üksusele endale; loend ilma üksuseta samuti
      const to = stack.at(-1)!.u;
      for (const x of pieces(staff ? rest : s)) put1(to, x);
      if (staff && stepped) stack.push({ at, u: to });
      continue;
    }
    if (!u) { u = { kind: 'sqd', name: counted(head)[1], base: counted(head)[1], n: counted(head)[0], men: [], kids: [], kit: noKit() }; notes.push({ code: 'guess', name: head }); }
    if ((u.kind === 'bn' || u.kind === 'bde') && stack.length === 1 && !top.kids.length && !top.men.length && !whole) {
      whole = true; top.kind = u.kind; top.name = u.name; top.base = u.base; u = top; stack[0].at = at;
      if (stepped) stack[0].at = at - 1;
    } else {
      while (stack.length > 1 && !may(stack.at(-1)!.u, u.kind)) stack.pop();
      const to = stack.at(-1)!.u, kind = u.kind, base = u.base.toLowerCase(), open = u.n === 1 && !/^\d+\./.test(u.base) ? to.kids.find((k) => k.kind === kind && k.base.toLowerCase() === base && !k.men.length && !k.kids.length) : undefined;
      if (open) u = open; else if (may(to, u.kind)) to.kids.push(u); else { notes.push({ code: 'place', name: head }); continue; }
      stack.push({ at, u });
    }
    for (const x of pieces(rest)) put1(u, x);
  }
  const fill = (u: UnitText, deep = 0) => {
    const b = BLOCKS.find((x) => x.et.toLowerCase() === u.base.toLowerCase().replace(/^\d+\.\s*/, ''));
    if (u !== top && b && !u.men.length && !u.kids.length && !u.kit.veh.length && !u.kit.wpn.length) { const x = parseOrgText(b.text, side, 'bn').top.kids[0]; u.men = x.men; u.kids = x.kids; u.kit = x.kit; u.usual = true; }
    if (deep < 6) for (const k of u.kids) fill(k, deep + 1);
  };
  fill(top);
  return { top, whole, notes };
}

/**
 * Teeb tekstist sõlmed olemasoleva üksuse alla. Numbrid jätkavad seal juba olevaid ("3. rühm" järel "4. rühm") ja teist ülemat ei lisata.
 * `newId` peab andma iga kord uue id. Masinad ja relvad, mis lähevad üksusele endale, tagastatakse eraldi.
 */
export function growText(top: UnitText, nodes: OrgNode[], parent: string, side: Side, newId: () => string, most = 3000): OrgNode[] | null {
  const out: OrgNode[] = [];
  const grow = (u: UnitText, id: string, old: OrgNode[]) => {
    let sort = Math.max(0, ...old.map((n) => n.sort)), led = old.some((n) => n.lead);
    for (const m of u.men) {
      if (m.lead && led) { if (old.some((n) => n.lead && n.name.toLowerCase() === m.name.toLowerCase())) continue; }
      const lead = !!m.lead && !led;
      if (lead) led = true;
      out.push({ id: newId(), side, parent: id, kind: 'pos', name: m.name, lead, sort: lead ? 0 : ++sort, ...(m.kit ? { kit: structuredClone(m.kit) } : {}) });
    }
    const names = new Set(old.map((n) => n.name.toLowerCase()));
    for (const k of u.kids) for (let i = 0; i < k.n; i++) {
      if (out.length > most) return;
      const plain = UNITS_ET.some(([, w]) => w === k.base.toLowerCase());
      let name = k.name, no = 1;
      if (!/^\d+\./.test(name) && (plain || k.n > 1 || names.has(name.toLowerCase()))) { while (names.has(`${no}. ${name}`.toLowerCase())) no++; name = `${no}. ${plain ? name.charAt(0).toLowerCase() + name.slice(1) : name.toLowerCase()}`; } else name = up(name);
      names.add(name.toLowerCase());
      const kid = newId();
      out.push({ id: kid, side, parent: id, kind: k.kind, name: name.slice(0, 60), lead: false, sort: ++sort, ...(k.kit.veh.length || k.kit.wpn.length ? { kit: structuredClone(k.kit) } : {}) });
      grow(k, kid, []);
    }
  };
  grow(top, parent, nodes.filter((n) => n.parent === parent));
  return out.length > most ? null : out;
}

/**
 * KIHT: MÄNGUMOOTOR. Jao tuli võitlejate relvade järgi (UnitPlan.guns). Jagu, mille võitlejatele struktuuris relvi antud ei ole, guns-välja
 * ei saa ja tema tuli on nagu alati (units.ts). Kirje on koopia: hiljem muudetud struktuur või kataloog tehtud plaani ja mängu ei muuda.
 *
 * Võitleja tuleosa on suhteline arv, kus automaat on 1. Jao tuli võrreldakse sama koosseisu tavalise relvastusega: kui kõigil on see, mis
 * nende ametikohal tavaline, on kordaja 1. Laskekaugused tulevad varustuse reast, mida admin saab muuta; tuleosad on mängu tasakaalu arvud.
 */
import type { KitItem } from './equipment.js';
import { crewOf, type OrgNode } from './org.js';
import type { Gun, SquadGuns, TeamPart, UnitPlan } from './types.js';
import { UNITS } from './units.js';

/** Tuleosa otsetules. Tankitõrjerelvaga mehel on elavjõu vastu automaadi jagu tuld. */
const FIRE: Record<string, number> = { pistol: 0.2, rahe: 1, ak74: 1, dmr: 1.5, svd: 1.5, gl40: 2, mag: 4, pkm: 4, m2: 6, kord: 6, ags17: 6, cg: 1, at4: 1, rpg7: 1, rpg26: 1, jav: 1, fagot: 1, kornet: 1 };
/** Juhitavad raketid mõjuvad soomukile suurima kauguseni, teised optimaalseni. */
const GUIDED = ['jav', 'fagot', 'kornet'], ANTI = ['cg', 'at4', 'rpg7', 'rpg26', ...GUIDED];
/** Kaudtuli, õhutõrje, droonid ja käsigranaadid jao otsetuld ei muuda. */
const ASIDE = ['gren', 'fpv', 'isr', 'igla', 'mistral', 'mor60', 'mor81', 'mor120', 'mor82r'];
/** Lähikaitserelvad: mõjuvad ainult oma suurima kauguseni, mitte jao tavalise kauguseni. */
const SIDEARM = ['pistol'];
/** Tavalise jao tankitõrje kaugus (sama mis sim.ts CLOSE_AT). */
const CLOSE = 250, MAX_MEN = 60;

const fireOf = (i: KitItem) => FIRE[i.key ?? ''] ?? 1, antiOf = (i: KitItem) => (!ANTI.includes(i.key ?? '') ? 0 : Math.max(CLOSE, i.rng?.[GUIDED.includes(i.key!) ? 2 : 1] ?? 0));
/** Mis ametikohal nime järgi tavaliselt on: [tuleosa, kas tankitõrje]. */
function usual(name: string): [number, boolean] {
  const s = name.toLowerCase();
  if (/(?<!sta)abi/.test(s)) return [1, false];
  return s.includes('kuulipild') ? [4, false] : s.includes('täpsus') || s.includes('snaiper') ? [1.5, false] : [1, s.includes('granaadi') || s.includes('tankitõrj')];
}
/** Võitleja kirje: kui tal on mitu relva, laseb ta korraga ühest, elavjõu vastu kõige tugevamast. Relvata mees loetakse tavalise relvaga. */
function gunOf(n: OrgNode): Gun {
  const list = (n.kit?.wpn ?? []).filter((i) => !ASIDE.includes(i.key ?? '')), [norm, at] = usual(n.name);
  if (!list.length) return { fire: norm, norm, reach: 0, anti: at ? CLOSE : 0 };
  const top = list.reduce((a, b) => (fireOf(b) > fireOf(a) ? b : a));
  return { fire: fireOf(top), norm, reach: ANTI.includes(top.key ?? '') ? 0 : top.rng?.[1] ?? 0, anti: Math.max(...list.map(antiOf)), ...(SIDEARM.includes(top.key ?? '') ? { max: top.rng?.[2] ?? 50 } : {}) };
}
/** Jao relvad struktuurist; puudub, kui ühelgi võitlejal oma relva ei ole. Jao ühised tankitõrjerelvad jäävad kuni 250 m alles ka kaotuste järel. */
export function squadGuns(nodes: OrgNode[], squad: string | undefined): SquadGuns | undefined {
  const crew = crewOf(nodes, squad).slice(0, MAX_MEN);
  if (!crew.some((n) => n.kit?.wpn.some((i) => !ASIDE.includes(i.key ?? '')))) return undefined;
  const units = new Set([squad, ...crew.map((n) => n.parent)]);
  return { men: crew.map(gunOf), ...(nodes.some((n) => units.has(n.id) && n.kit?.wpn.some((i) => ANTI.includes(i.key ?? ''))) ? { shared: true as const } : {}) };
}

/** Kas see üksuse liik võitlejate relvi arvestab: jalgsi otsetule jagu. */
export const usesGuns = (type: UnitPlan['type']) => type === 'inf' || type === 'eng';
/** Kontrollib faili või brauseri kirje. Kui meeste arv ei klapi koosseisuga, jääb kirje ära ja kehtib tavaline tuli. */
export function parseGuns(raw: unknown, count: number): SquadGuns | undefined {
  const r = raw as SquadGuns | undefined, num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
  if (!r || !Array.isArray(r.men) || !r.men.length || r.men.length !== count || count > MAX_MEN) return undefined;
  return { men: r.men.map((m) => ({ fire: num(m?.fire, 0, 10), norm: num(m?.norm, 0.5, 10), reach: num(m?.reach, 0, 2000), anti: num(m?.anti, 0, 6000), ...(m?.max !== undefined ? { max: num(m.max, 0, 2000) } : {}) })), ...(r.shared === true ? { shared: true as const } : {}) };
}

// --- Mängu ajal ---

type Armed = Pick<UnitPlan, 'guns' | 'strength' | 'type'> & { hp: number; part?: TeamPart; drivers?: number[] };
/** Võitluses olevate meeste relvad. Kaotused võetakse koosseisu lõpust, samad mehed kaovad ka kaardilt (settings.ts splitUnit). */
function alive(u: Armed): Gun[] {
  const all = u.guns!.men, slots = u.part?.slots ?? all.map((_, i) => i).filter((i) => !u.drivers?.includes(i));
  return slots.slice(0, Math.max(0, Math.ceil((slots.length * u.hp) / 100))).flatMap((i) => all[i] ?? []);
}
const has = (u: Armed): boolean => !!u.guns && usesGuns(u.type);
/**
 * Tule kordaja tavalise jao suhtes. Võrreldakse elus meeste relvi sama arvu keskmiste meestega, seega langenud kuulipilduriga kaob
 * tema osa ja kuulipilduriga meeskond on automaaturite omast tugevam. `d` on kaugus: tavalisest kaugemale (`range`) ulatub osa relvi.
 */
export function gunFactor(u: Armed, d = 0, range = Infinity): number {
  if (!has(u)) return 1;
  const men = alive(u), all = u.guns!.men, norm = all.reduce((n, m) => n + m.norm, 0) / all.length;
  return men.length ? men.reduce((n, m) => n + (d <= (m.max ?? Math.max(range, m.reach)) ? m.fire : 0), 0) / (norm * men.length) : 0;
}
/** Kui kaugele jagu elavjõudu laseb: tavaline kaugus või mõne mehe relva optimaalne kaugus; ainult püstolitega jagu püstoli kauguseni. */
export function gunReach(u: Armed, range: number): number {
  const men = has(u) ? alive(u) : [];
  return men.length ? Math.max(...men.map((m) => m.max ?? Math.max(range, m.reach))) : range;
}
/** Tankitõrje kaugus ja tugevus (üks relv = 1, iga järgmine lisab poole, kuni 2). Puudub, kui üksus relvade järgi ei arvesta. */
export function antiTank(u: Armed, d = 0): { reach: number; power: number } | null {
  if (!has(u)) return null;
  const list = [...alive(u).map((m) => m.anti), ...(u.guns!.shared && u.hp > 0 ? [CLOSE] : [])].filter((r) => r > 0), n = list.filter((r) => d <= r).length;
  return { reach: Math.max(0, ...list), power: n ? Math.min(2, 0.5 + n / 2) : 0 };
}

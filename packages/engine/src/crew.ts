/**
 * KIHT: MÄNGUMOOTOR. Võitleja enda relv ja sõiduk (OrgNode.kit ametikohal): kes ta jaos on, mida ta kannab ja mis masinaga sõidab.
 * Jao ühine varustus on jao sõlmel; `dealKit` annab selle võitlejatele ja `takeKit` annab neile ühe asja. Asi liigub, seega summad ei muutu.
 * Võitleja masin on kaardil eraldi üksus. Relv määrab võitleja rolli ja muudab jao tuld (guns.ts).
 */
import { emptyKit, kitEmpty, kitFromDef, type Kit, type KitDef, type KitItem, type KitKind } from './equipment.js';
import { crewOf, type OrgNode } from './org.js';
import type { UnitType } from './types.js';

/** Võitleja roll koosseisus (Unit.roster). Nimetused ja leppemärgid on veebis (symbols.ts, ROLES). */
export type CrewRole = 'sl' | 'asl' | 'rifle' | 'mg' | 'amg' | 'at' | 'sniper' | 'medic' | 'driver' | 'gunner' | 'radio' | 'eng' | 'scout' | 'mortar';

/** Relvad, mis määravad rolli. Ühekordsed granaadiheitjad ja automaadid võivad olla igaühel ja rolli ei anna. */
const WEAPON_ROLE: Record<string, CrewRole> = {
  mag: 'mg', m2: 'mg', pkm: 'mg', kord: 'mg', cg: 'at', jav: 'at', rpg7: 'at', fagot: 'at', kornet: 'at', dmr: 'sniper', svd: 'sniper', mor60: 'mortar', mor81: 'mortar', mor120: 'mortar', mor82r: 'mortar',
};
const RIFLES = ['rahe', 'ak74'];
/** Masinad, mida võitleja saab kaardile tuua. Maastikuautot, KamAZ-i ja BTR-i mängus eraldi ei ole: need on lähim olemasolev masin. */
export const RIDE_UNIT: Record<string, UnitType> = {
  cv90: 'cv90', pasi: 'pasi', sisu: 'sisu', man: 'man', car: 'sisu', mtlb: 'mtlb', bmd2: 'bmd2', btr82: 'mtlb', brdm2: 'brdm', tankr: 'tank', cpr: 'mtlb', nona: 'nona', spgr: 'spg', mlrsr: 'mlrs', kamaz: 'sisu',
};

const byName = (name: string): CrewRole | null => {
  const s = name.toLowerCase(), has = (...w: string[]) => w.some((x) => s.includes(x));
  // „staabiülem“ ei ole abi
  if (/(?<!sta)abi/.test(s)) return has('kuulipild') ? 'amg' : has('ülem') ? 'asl' : 'rifle';
  if (has('parameedik', 'sanitar', 'meedik')) return 'medic';
  if (has('autojuht', 'masinajuht', 'mehaanik', 'sõidukijuht')) return 'driver';
  if (has('miinipild')) return 'mortar';
  if (has('kuulipild')) return 'mg';
  if (has('granaadi', 'tankitõrj')) return 'at';
  if (has('täpsus', 'snaiper')) return 'sniper';
  if (has('sihtur', 'operaator')) return 'gunner';
  if (has('sidemees', 'raadio')) return 'radio';
  if (has('pioneer', 'sapöör')) return 'eng';
  if (has('luuraja')) return 'scout';
  return null;
};
/** Roll: ülem jääb ülemaks ning juht ja meedik oma kohale, muidu otsustab relv, siis nimetus. Sõidukiga laskur on juht. */
export function roleOf(n: OrgNode): CrewRole {
  if (n.lead) return 'sl';
  const named = byName(n.name);
  if (named === 'driver' || named === 'medic') return named;
  const wpn = n.kit?.wpn.map((i) => WEAPON_ROLE[i.key ?? '']).find(Boolean);
  return wpn ?? named ?? (n.kit?.veh.length ? 'driver' : 'rifle');
}
/** Jao koosseis struktuuri järgi; null, kui ühelgi võitlejal oma varustust ei ole (siis kehtib üksuse liigi tavaline koosseis). */
export function crewRoster(nodes: OrgNode[], squad: string | undefined): CrewRole[] | null {
  const crew = crewOf(nodes, squad);
  return crew.some((n) => n.kit) ? crew.map(roleOf).slice(0, 60) : null;
}
/** Jao võitlejate masinad mänguüksustena, kõige rohkem neli. */
export const crewRides = (nodes: OrgNode[], squad: string | undefined): UnitType[] =>
  crewOf(nodes, squad).flatMap((n) => (n.kit?.veh ?? []).flatMap((i) => (RIDE_UNIT[i.key ?? ''] ? Array<UnitType>(Math.min(i.n, 4)).fill(RIDE_UNIT[i.key!]) : []))).slice(0, 4);

// --- Varustuse andmine: sisendit ei muudeta, tagastatakse uus puu ---

const withKit = (n: OrgNode, k: Kit): OrgNode => { const { kit: _, ...rest } = n; return kitEmpty(k) ? rest : { ...rest, kit: k }; };
const edit = (nodes: OrgNode[], id: string, fn: (k: Kit) => void) => nodes.map((n) => { if (n.id !== id) return n; const k = structuredClone(n.kit ?? emptyKit()); fn(k); return withKit(n, k); });
/** Üks tükk juurde: sama nimega rea arv kasvab. */
const put = (k: Kit, kind: KitKind, item: KitItem) => { const same = k[kind].find((x) => x.name === item.name); if (same) same.n++; else k[kind].push({ ...structuredClone(item), n: 1 }); };
export const giveKit = (nodes: OrgNode[], id: string, d: KitDef) => edit(nodes, id, (k) => put(k, d.kind, kitFromDef(d)));
/** Annab võitlejale ühe asja tema üksuse ühisest varustusest. */
export function takeKit(nodes: OrgNode[], id: string, from: string, kind: KitKind, i: number): OrgNode[] {
  const item = nodes.find((n) => n.id === from)?.kit?.[kind][i];
  if (!item || !nodes.some((n) => n.id === id)) return nodes;
  return edit(edit(nodes, id, (k) => put(k, kind, item)), from, (k) => { if (--k[kind][i].n < 1) k[kind].splice(i, 1); });
}
/** Üksused, mille ühisest varustusest võitleja saab võtta: tema pooljagu ja jagu või muu otsene üksus. */
export function sharedFrom(nodes: OrgNode[], id: string): OrgNode[] {
  const up = nodes.find((n) => n.id === nodes.find((x) => x.id === id)?.parent), top = up?.kind === 'half' ? nodes.find((n) => n.id === up.parent) : undefined;
  return [up, top].filter((n): n is OrgNode => !!n);
}
/**
 * Jagab jao ühise varustuse võitlejatele: kuulipilduja kuulipildurile, masin juhile, automaadid ülejäänutele järjest.
 * Kellel relv või masin juba on, teist ei saa. Granaadid, ühekordsed heitjad ja ülejääk jäävad jao ühiseks.
 */
export function dealKit(nodes: OrgNode[], squad: string): OrgNode[] {
  let out = nodes;
  const now = () => out.find((n) => n.id === squad)!.kit, crew = () => crewOf(out, squad);
  const deal = (kind: KitKind, fits: (key: string) => boolean, who: (key: string) => OrgNode | undefined) => {
    for (let i = 0; i < (now()?.[kind].length ?? 0);) {
      const item = now()![kind][i], to = fits(item.key ?? '') ? who(item.key!) : undefined;
      if (to) out = takeKit(out, to.id, squad, kind, i); else i++;
    }
  };
  // püstol on lisarelv: selle kõrvale saab mees jao relva ikka
  const bare = (kind: KitKind) => crew().filter((n) => !n.kit?.[kind].some((i) => i.key !== 'pistol'));
  deal('wpn', (k) => k in WEAPON_ROLE, (k) => bare('wpn').find((n) => !n.lead && roleOf(n) === WEAPON_ROLE[k]));
  deal('wpn', (k) => RIFLES.includes(k), () => bare('wpn')[0]);
  deal('veh', (k) => k in RIDE_UNIT, () => bare('veh').find((n) => roleOf(n) === 'driver'));
  // juhi kohta jaos ei ole: esimene masin läheb ülemale
  deal('veh', (k) => k in RIDE_UNIT, () => (crew().some((n) => n.kit?.veh.length) ? undefined : crew().find((n) => n.lead)));
  return out;
}

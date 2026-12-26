import { kitDef, kitFromDef, type Kit } from './equipment.js';
import type { Doctrine, Side, UnitType } from './types.js';
import type { OrgKind, OrgNode } from './org.js';

/**
 * Tüüpstruktuurid: kelle vastu (või kellena) mängitakse. Iga mall annab struktuuripuu, valmis üksuste komplekti kaardile
 * ja arvutivastase taktika. Allikad, lüngad ja mängu jaoks tehtud lihtsustused on failis docs/vastane.md.
 */
export type ForceSize = 'plt' | 'coy';
export type ForceKey = 'motor' | 'airborne' | 'own';

/** Üks üksus komplektis: `fwd` on kaugus ette (miinus = taga) ja `side` kõrvale, meetrites paigutuse keskpunktist. */
export interface PackUnit { type: UnitType; des: string; org: string; fwd: number; lat: number; men?: number }

interface Branch { kind: OrgKind; name: string; kids?: Branch[]; lead?: boolean; kit?: Kit }
export interface ForceTemplate {
  key: ForceKey;
  et: string; en: string;
  aboutEt: string; aboutEn: string;
  /** Pool, kellele mall on mõeldud. */
  side: Side;
  doctrine: Doctrine;
  tree: Branch;
}

// --- Struktuuri ehituskivid ---

const pos = (name: string, lead = false): Branch => ({ kind: 'pos', name, lead });
/** Varustus kataloogist: kit(['mtlb', 1], ['ak74', 5]). */
const kit = (...rows: [string, number][]): Kit => {
  const k: Kit = { veh: [], wpn: [], note: '' };
  for (const [key, n] of rows) { const d = kitDef(key); if (d) k[d.kind].push(kitFromDef(d, n)); }
  return k;
};
const squad = (n: number, tail: string, crew: string[], k?: Kit): Branch => ({ kind: 'sqd', name: `${n}. jagu${tail}`, kids: [pos('Jaoülem', true), ...crew.map((c) => pos(c))], ...(k ? { kit: k } : {}) });
const platoon = (name: string, kids: Branch[] = [], k?: Kit): Branch => ({ kind: 'plt', name, kids: [pos('Rühmaülem', true), ...kids], ...(k ? { kit: k } : {}) });
const company = (name: string, kids: Branch[]): Branch => ({ kind: 'coy', name, kids: [pos('Ülem', true), ...kids] });
const three = <T>(f: (n: number) => T): T[] => [1, 2, 3].map(f);
const line = (word: string, tail: string, crew: string[], k?: Kit) => (n: number) =>
  company(`${n}. ${word}${tail}`, three((p) => platoon(`${p}. rühm`, three((s) => squad(s, tail, crew, k)))));

const MR_SQUAD = ['Kuulipildur', 'Granaadiheitja', 'Granaadiheitja abi', 'Vanemlaskur', 'Laskur', 'Täpsuslaskur', 'Masinajuht', 'Sihtur'];
const VDV_SQUAD = ['Kuulipildur', 'Granaadiheitja', 'Granaadiheitja abi', 'Laskur', 'Masinajuht', 'Sihtur'];
const OWN_SQUAD = ['Jaoülema abi', 'Kuulipildur', 'Granaadiheitja', 'Laskur', 'Laskur', 'Täpsuslaskur', 'Parameedik'];

// --- Mallid ---

export const FORCES: ForceTemplate[] = [
  {
    key: 'motor', side: 'r', doctrine: 'motor',
    et: 'Motolaskurpataljon MT-LB-del (brigaadist)', en: 'Motor rifle battalion on MT-LB (from a brigade)',
    aboutEt: 'Kolm kompaniid/roodu, umbes 31 MT-LB-d, 120 mm miinipildujad ja tankitõrje. Brigaadist juurde: luure, haubitsad ja BM-21. Taktika: tuleettevalmistus, kaks ešeloni, jalavägi tuleb maha umbes 400 m enne eesmärki.',
    aboutEn: 'Three companies, about 31 MT-LBs, 120 mm mortars and anti-tank. From the brigade: reconnaissance, howitzers and BM-21. Tactics: preparatory fire, two echelons, infantry dismounts about 400 m short of the objective.',
    tree: { kind: 'bn', name: 'Motolaskurpataljon (MT-LB)', kids: [
      pos('Pataljoniülem', true), ...three(line('motolaskurkompanii/rood', '', MR_SQUAD, kit(['mtlb', 1], ['ak74', 5], ['pkm', 1], ['rpg7', 1], ['svd', 1], ['rpg26', 2], ['gren', 8]))),
      company('Miinipildujapatarei (120 mm)', [platoon('1. tulerühm', [], kit(['kamaz', 4], ['mor120', 4])), platoon('2. tulerühm', [], kit(['kamaz', 4], ['mor120', 4]))]),
      company('Tankitõrjepatarei', [platoon('1. rühm', [], kit(['mtlb', 3], ['kornet', 3])), platoon('2. rühm', [], kit(['mtlb', 3], ['kornet', 3]))]),
      company('Luure (brigaadist)', [platoon('1. luurerühm (BRDM-2)', [], kit(['brdm2', 3], ['isr', 2]))]),
      company('Suurtükivägi (brigaadist)', [platoon('Haubitsapatarei (152 mm)'), platoon('Reaktiivpatarei (BM-21)')]),
    ] },
  },
  {
    key: 'airborne', side: 'r', doctrine: 'airborne',
    et: 'Õhudessantpataljon BMD-2-del (polgust)', en: 'Airborne battalion on BMD-2 (from a regiment)',
    aboutEt: 'Kolm kompaniid/roodu, igas kolm rühma kolme BMD-ga. Juurde antud: 2S9 Nona, tankitõrje ja luure. Taktika: lühike tuli, osa jõududest tuleb tiivalt, võetud eesmärk kaevatakse kohe kaitseks.',
    aboutEn: 'Three companies, each with three platoons of three BMDs. Attached: 2S9 Nona, anti-tank and reconnaissance. Tactics: short fires, part of the force comes from the flank, a taken objective is dug in at once.',
    tree: { kind: 'bn', name: 'Õhudessantpataljon (BMD-2)', kids: [
      pos('Pataljoniülem', true), ...three(line('dessantkompanii/rood', '', VDV_SQUAD, kit(['bmd2', 1], ['ak74', 4], ['pkm', 1], ['rpg7', 1], ['rpg26', 2], ['gren', 6]))),
      company('Iseliikuv suurtükipatarei (2S9 Nona)', [platoon('1. tulerühm'), platoon('2. tulerühm')]),
      company('Tankitõrjepatarei (polgust)', [platoon('1. rühm', [], kit(['btr82', 3], ['kornet', 3]))]),
      company('Luure', [platoon('1. luurerühm (BRDM-2)', [], kit(['brdm2', 3], ['isr', 2]))]),
    ] },
  },
  {
    key: 'own', side: 'b', doctrine: 'general',
    et: 'Oma pataljon: CV90, Pasi ja Sisu', en: 'Own battalion: CV90, Pasi and Sisu',
    aboutEt: 'Mängu jaoks tehtud lihtne näidis, mitte päris koosseis: üks kompanii CV90-l, üks Pasil ja üks Sisu veokitel, juurde miinipildujad ja liikursuurtükid. Muuda see enda omaks.',
    aboutEn: 'A simple sample made for the game, not a real establishment: one company each on CV90, Pasi and Sisu trucks, plus mortars and self-propelled guns. Change it to your own.',
    tree: { kind: 'bn', name: 'Jalaväepataljon', kids: [
      pos('Pataljoniülem', true),
      ...['CV90', 'Pasi', 'Sisu'].map((v, i) => company(`${i + 1}. kompanii (${v})`, three((p) => platoon(`${p}. rühm`, three((s) => squad(s, '', OWN_SQUAD,
        kit([['cv90', 'pasi', 'sisu'][i], 1], ['rahe', 5], ['mag', 1], ['cg', 1], ['dmr', 1], ['at4', 2], ['gren', 8]))), kit(['jav', 1], ['mor60', 1]))))),
      company('Tuletoetus', [platoon('Miinipildujarühm', [], kit(['sisu', 4], ['mor120', 4])), platoon('Liikursuurtükid')]),
      company('Luure', [platoon('Luurerühm', [], kit(['car', 4], ['isr', 2], ['mag', 2]))]),
    ] },
  },
];
export const forceOf = (key: unknown) => FORCES.find((f) => f.key === key);

/** Malli struktuuripuu antud poolele. Id-d on kujul "r.1.2.3" nagu vaikimisi struktuuris, nii et plaanides antud alluvus jääb kehtima. */
export function forceOrg(f: ForceTemplate, side: Side): OrgNode[] {
  const out: OrgNode[] = [];
  const walk = (b: Branch, id: string, parent: string | null, sort: number) => {
    out.push({ id, side, parent, kind: b.kind, name: b.name, lead: !!b.lead, sort, ...(b.kit ? { kit: structuredClone(b.kit) } : {}) });
    let unit = 0, place = 0;
    for (const k of b.kids ?? []) {
      // jao kohad on numbriga (r.1.1.1.2), teiste tasemete ülem on "u"
      if (k.kind !== 'pos') walk(k, `${id}.${++unit}`, id, unit);
      else walk(k, b.kind === 'sqd' ? `${id}.${++place}` : `${id}.u`, id, b.kind === 'sqd' ? place : 0);
    }
  };
  walk(f.tree, side, null, 0);
  return out;
}

// --- Üksused kaardile: rühm või kompanii koos toetusega ---

/** Mis masin jagu veab ja mitu meest jaost maha tuleb. */
const RIDE: Record<ForceKey, (coy: number) => { type: UnitType; men: number }> = {
  motor: () => ({ type: 'mtlb', men: 7 }), airborne: () => ({ type: 'bmd2', men: 5 }),
  own: (c) => ({ type: (['cv90', 'pasi', 'sisu'] as const)[c - 1], men: 8 }),
};

/** `coy` on, mitmes kompanii kaardile pannakse (oma mallis määrab see masina). */
export function forcePack(f: ForceTemplate, side: Side, size: ForceSize, coy = 1): PackUnit[] {
  const out: PackUnit[] = [], own = f.key === 'own', ride = RIDE[f.key](coy);
  const add = (type: UnitType, des: string, org: string, fwd: number, lat: number, m?: number) => out.push({ type, des, org: `${side}.${org}`, fwd, lat, ...(m ? { men: m } : {}) });
  // kompanii rühmad kõrvuti (kokku kuni 1 km); motolaskuritel on kolmas rühm teises ešelonis
  const plts = size === 'plt' ? [1] : [1, 2, 3];
  for (const p of plts) {
    const back = f.key === 'motor' && p === 3, mid = plts.length === 1 || back ? 0 : f.key === 'motor' ? (p - 1.5) * 400 : (p - 2) * 320;
    for (const s of [1, 2, 3]) {
      const org = `${coy}.${p}.${s}`, lat = mid + (s - 2) * 100, fwd = back ? -1200 : 0;
      add(ride.type, `${p}${s}`, org, fwd, lat);
      add('inf', `${p}${s}`, org, fwd - 30, lat + 25, ride.men);
    }
  }
  if (size === 'coy' && ride.type !== 'sisu') add(ride.type, 'Ü', `${coy}`, -200, 60);
  const recon = own ? '5.1' : '6.1';
  add(own ? 'rec' : 'brdm', 'L1', recon, 400, -250);
  if (size === 'coy') add(own ? 'rec' : 'brdm', 'L2', recon, 400, 250);
  if (f.key === 'airborne') {
    add('nona', 'N1', '4.1', -900, -150);
    if (size === 'coy') add('nona', 'N2', '4.1', -900, 150);
  } else {
    add('mor', 'MP1', '4.1', -500, -80);
    if (size === 'coy') {
      add('mor', 'MP2', own ? '4.1' : '4.2', -500, 80);
      add('spg', 'S1', own ? '4.2' : '7.1', -2500, -100);
      if (!own) { add('spg', 'S2', '7.1', -2500, 100); add('mlrs', 'R1', '7.2', -2900, 0); }
    }
  }
  return out;
}

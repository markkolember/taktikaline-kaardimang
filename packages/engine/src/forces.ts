import { kitDef, kitFromDef, type Kit } from './equipment.js';
import type { Doctrine, Side, UnitType } from './types.js';
import { defaultEnemy, isEnemyKey, type EnemyKey, type EnemySheet, type EnemyStructure } from './enemy.js';
import { UNITS } from './units.js';
import type { OrgKind, OrgNode } from './org.js';

/**
 * Tüüpstruktuurid: kelle vastu (või kellena) mängitakse. Iga mall annab struktuuripuu, valmis üksuste komplekti kaardile
 * ja arvutivastase taktika. Allikad, lüngad ja mängu jaoks tehtud lihtsustused on failis docs/vastane.md.
 */
export type ForceSize = 'plt' | 'coy';
export type ForceKey = 'motor' | 'airborne' | 'own';

/** Üks üksus komplektis: `fwd` on kaugus ette (miinus = taga) ja `side` kõrvale, meetrites paigutuse keskpunktist. */
export interface PackUnit { type: UnitType; des: string; org: string; fwd: number; lat: number; men?: number }

interface Branch { kind: OrgKind; name: string; kids?: Branch[]; lead?: boolean; kit?: Kit; tag?: Tag }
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
const count = <T>(n: number, f: (n: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i + 1));
const three = <T>(f: (n: number) => T): T[] => count(3, f);

const MR_SQUAD = ['Kuulipildur', 'Granaadiheitja', 'Granaadiheitja abi', 'Vanemlaskur', 'Laskur', 'Täpsuslaskur', 'Masinajuht', 'Sihtur'];
const VDV_SQUAD = ['Kuulipildur', 'Granaadiheitja', 'Granaadiheitja abi', 'Laskur', 'Masinajuht', 'Sihtur'];
const OWN_SQUAD = ['Jaoülema abi', 'Kuulipildur', 'Granaadiheitja', 'Laskur', 'Laskur', 'Täpsuslaskur', 'Parameedik'];

// --- Vastase struktuur lehe järgi (enemy.ts) ---

/** Märgis, mille järgi forcePack leiab sõlme id: ainult toetusel ja tugevdusel, ridade kohad on alati kompanii.rühm.jagu. */
type Tag = 'tanks' | 'coyMor' | 'bnMor' | 'hq' | 'tankCoy' | 'recon' | 'spg' | 'mlrs' | 'nona';

function enemyTree(key: EnemyKey, x: EnemyStructure): Branch {
  const motor = key === 'motor', cal = (c: 81 | 120) => (c === 81 ? 'mor82r' : 'mor120'), mm = (c: 81 | 120) => (c === 81 ? '81 mm' : '120 mm'), crew = motor ? MR_SQUAD : VDV_SQUAD;
  const rifle = motor ? kit(['mtlb', 1], ['ak74', 5], ['pkm', 1], ['rpg7', 1], ['svd', 1], ['rpg26', 2], ['gren', 8]) : kit(['bmd2', 1], ['ak74', 4], ['pkm', 1], ['rpg7', 1], ['rpg26', 2], ['gren', 6]);
  const line = (c: number) => company(`${c}. ${motor ? 'motolaskurkompanii/rood' : 'dessantkompanii/rood'}`, [
    ...count(x.plts, (p) => platoon(`${p}. rühm`, count(x.sqds, (s) => squad(s, '', crew, rifle)), x.ags ? kit(['ags17', x.ags]) : undefined)),
    ...(x.tanks ? [{ ...platoon('Tankid', [], kit(['tankr', x.tanks])), tag: 'tanks' as Tag }] : []),
    ...(x.coyTubes ? [{ ...platoon(`Miinipildujajagu (${mm(x.coyCal)})`, [], kit([cal(x.coyCal), x.coyTubes])), tag: 'coyMor' as Tag }] : []),
  ]);
  const gun = (name: string, item: string, n: number, tag: Tag) => ({ ...platoon(name, [], kit([item, n])), tag });
  // tankikompanii rühmad on kolme tanki kaupa, jääk läheb viimasele
  const tp = Math.max(1, Math.floor(x.tankCoy / 3));
  return { kind: 'bn', name: motor ? 'Motolaskurpataljon (MT-LB)' : 'Õhudessantpataljon (BMD-2)', kids: [
    pos('Pataljoniülem', true), ...count(x.coys, line),
    ...(x.bnMor ? [company(`Miinipildujarühm (${mm(x.bnCal)})`, count(x.bnMor, (n) => ({ ...platoon(`${n}. jagu`, [], kit(['kamaz', x.bnTubes], [cal(x.bnCal), x.bnTubes])), tag: 'bnMor' as Tag })))] : []),
    ...(x.hq ? [company('Juhtimispunkt', [{ ...platoon('Staap', [], kit(['cpr', 1])), tag: 'hq' as Tag }])] : []),
    ...(x.tankCoy ? [company('Tankikompanii (tugevdus)', count(tp, (n) => ({ ...platoon(`${n}. rühm`, [], kit(['tankr', n < tp ? 3 : x.tankCoy - 3 * (tp - 1)])), tag: 'tankCoy' as Tag })))] : []),
    ...(x.at ? [company('Tankitõrjepatarei', count(x.at, (n) => platoon(`${n}. rühm`, [], kit([motor ? 'mtlb' : 'btr82', 3], ['kornet', 3]))))] : []),
    ...(x.recon ? [company('Luure', [{ ...platoon('1. luurerühm (BRDM-2)', [], kit(['brdm2', x.recon], ['isr', 2])), tag: 'recon' as Tag }])] : []),
    ...(x.guns ? [motor ? company('Suurtükivägi (brigaadist)', [gun('Haubitsapatarei (152 mm)', 'spgr', x.guns, 'spg'), gun('Reaktiivpatarei (BM-21)', 'mlrsr', 1, 'mlrs')])
      : company('Iseliikuv suurtükipatarei (2S9 Nona)', [gun('1. tulerühm', 'nona', x.guns, 'nona')])] : []),
  ] };
}

// --- Mallid ---

export const FORCES: ForceTemplate[] = [
  {
    key: 'motor', side: 'r', doctrine: 'motor',
    et: 'Motolaskurpataljon MT-LB-del (brigaadist)', en: 'Motor rifle battalion on MT-LB (from a brigade)',
    aboutEt: 'Igal jaol MT-LB 12,7 mm raskekuulipildujaga, igas rühmas üks AGS. Pataljonil oma miinipildujarühm (3 jagu, igas 3 toru) ja juhtimispunkt, tugevdusena tankikompanii. Brigaadist juurde: luure, haubitsad ja BM-21. Taktika: tuleettevalmistus ja kaks ešeloni.',
    aboutEn: 'Every squad has an MT-LB with a 12.7 mm heavy machine gun, every platoon one AGS. The battalion has its own mortar platoon (3 squads of 3 tubes) and a command post; a tank company as reinforcement. From the brigade: reconnaissance, howitzers and BM-21. Tactics: preparatory fire and two echelons.',
    tree: enemyTree('motor', defaultEnemy('motor').structure),
  },
  {
    key: 'airborne', side: 'r', doctrine: 'airborne',
    et: 'Õhudessantpataljon BMD-2-del (polgust)', en: 'Airborne battalion on BMD-2 (from a regiment)',
    aboutEt: 'Igal jaol BMD, igas kompaniis 3 tanki ja 81 mm miinipildujajagu (3 toru). Juurde antud tankitõrje ja luure. Taktika: lühike tuli, osa jõududest tuleb tiivalt, võetud eesmärk kaevatakse kohe kaitseks.',
    aboutEn: 'Every squad has a BMD, every company 3 tanks and an 81 mm mortar squad (3 tubes). Attached: anti-tank and reconnaissance. Tactics: short fires, part of the force comes from the flank, a taken objective is dug in at once.',
    tree: enemyTree('airborne', defaultEnemy('airborne').structure),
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
export function forceOrg(f: ForceTemplate, side: Side, sheet?: EnemySheet): OrgNode[] { return layOut(f, side, sheet).nodes; }
/** Malli puu: vastasel admini lehe (enemy.ts) järgi, kui see on antud. */
export const forceTree = (f: ForceTemplate, sheet?: EnemySheet): Branch => (sheet && isEnemyKey(f.key) ? enemyTree(f.key, sheet.structure) : f.tree);
function layOut(f: ForceTemplate, side: Side, sheet?: EnemySheet): { nodes: OrgNode[]; tags: { id: string; tag: Tag }[] } {
  const out: OrgNode[] = [], tags: { id: string; tag: Tag }[] = [];
  const walk = (b: Branch, id: string, parent: string | null, sort: number) => {
    out.push({ id, side, parent, kind: b.kind, name: b.name, lead: !!b.lead, sort, ...(b.kit ? { kit: structuredClone(b.kit) } : {}) });
    if (b.tag) tags.push({ id, tag: b.tag });
    let unit = 0, place = 0;
    for (const k of b.kids ?? []) {
      // jao kohad on numbriga (r.1.1.1.2), teiste tasemete ülem on "u"
      if (k.kind !== 'pos') walk(k, `${id}.${++unit}`, id, unit);
      else walk(k, b.kind === 'sqd' ? `${id}.${++place}` : `${id}.u`, id, b.kind === 'sqd' ? place : 0);
    }
  };
  walk(forceTree(f, sheet), side, null, 0);
  return { nodes: out, tags };
}

// --- Üksused kaardile: rühm või kompanii koos toetusega ---

/** Mitu märki kaardil: üks miinipildujajagu (kuni 3 toru) on üks märk. */
const teams = (tubes: number) => Math.ceil(tubes / 3);

/** `coy` on, mitmes kompanii kaardile pannakse (oma mallis määrab see masina). `sheet` on admini muudetud vastase leht. */
export function forcePack(f: ForceTemplate, side: Side, size: ForceSize, coy = 1, sheet?: EnemySheet): PackUnit[] {
  return isEnemyKey(f.key) ? enemyPack(f, f.key, side, size, coy, sheet ?? defaultEnemy(f.key)) : ownPack(side, size, coy);
}
type Add = (type: UnitType, des: string, org: string, fwd: number, lat: number, m?: number) => void;
const adder = (out: PackUnit[]): Add => (type, des, org, fwd, lat, m) => { out.push({ type, des, org, fwd, lat, ...(m ? { men: m } : {}) }); };

function enemyPack(f: ForceTemplate, key: EnemyKey, side: Side, size: ForceSize, want: number, sheet: EnemySheet): PackUnit[] {
  const x = sheet.structure, a = sheet.attack, coy = Math.min(want, x.coys), out: PackUnit[] = [], add = adder(out), whole = size === 'coy', car: UnitType = key === 'motor' ? 'mtlb' : 'bmd2';
  const { tags } = layOut(f, side, sheet), at = (tag: Tag) => tags.filter((n) => n.tag === tag).map((n) => n.id), mine = (tag: Tag) => at(tag).filter((id) => id.startsWith(`${side}.${coy}.`))[0];
  const men = Math.min(x.men, UNITS[car].seats), cal = (c: 81 | 120): UnitType => (c === 81 ? 'mor81' : 'mor');
  // rühmad kõrvuti; kahe ešeloni korral on viimane kolmandik taga
  const plts = whole ? x.plts : 1, second = a.echelons === 2 ? Math.floor(plts / 3) : 0, front = plts - second, gap = Math.min(100, a.gap), pltWide = x.sqds * gap + 20;
  for (let p = 1; p <= plts; p++) {
    const back = p > front, row = back ? second : front, mid = ((back ? p - front : p) - (row + 1) / 2) * Math.max(pltWide, whole && !back ? Math.min(400, a.width / Math.max(1, front)) : 0), fwd = back ? -Math.min(1200, a.depth) : 0;
    for (let s = 1; s <= x.sqds; s++) {
      const org = `${side}.${coy}.${p}.${s}`, lat = mid + (s - (x.sqds + 1) / 2) * gap;
      add(car, `${p}${s}`, org, fwd, lat);
      add('inf', `${p}${s}`, org, fwd - 30, lat + 25, men);
    }
    // AGS sõidab rühma esimese jao masinal
    for (let k = 0; k < x.ags; k++) add('ags', `AGS${p}${k ? `-${k + 1}` : ''}`, `${side}.${coy}.${p}`, fwd - 45, mid + ((k % x.sqds) + 1 - (x.sqds + 1) / 2) * gap - 20);
  }
  const row = (n: number, k: number, wide: number) => (k - (n - 1) / 2) * wide;
  if (whole) {
    add(car, 'Ü', `${side}.${coy}`, -200, 60);
    for (let k = 0; k < x.tanks; k++) add('tank', `T${k + 1}`, mine('tanks'), -90, row(x.tanks, k, 120));
    // tugevdusest antakse kompaniile üks tankirühm
    if (x.tankCoy) for (let k = 0; k < Math.min(3, x.tankCoy); k++) add('tank', `TT${k + 1}`, at('tankCoy')[0], -140, row(3, k, 120));
  }
  for (let k = 0; k < Math.min(x.recon, whole ? 2 : 1); k++) add('brdm', `L${k + 1}`, at('recon')[0], 400, k ? 250 : -250);
  for (let k = 0; k < (whole ? teams(x.coyTubes) : Math.min(1, x.coyTubes)); k++) add(cal(x.coyCal), `MP${k + 1}`, mine('coyMor'), -500, -80 + k * 80);
  // pataljoni miinipildujarühmast toetab kompaniid tema osa jagudest
  const share = x.bnMor ? Math.max(1, Math.round(x.bnMor / x.coys)) : 0;
  for (let k = 0; k < (whole ? share : Math.min(1, share)); k++) for (let j = 0; j < (whole ? teams(x.bnTubes) : 1); j++) add(cal(x.bnCal), `PM${coy}${k + j ? `-${k + j + 1}` : ''}`, at('bnMor')[Math.min(x.bnMor - 1, (coy - 1) * share + k)], -600, 80 + (k + j) * 80);
  if (key === 'airborne') for (let k = 0; k < (whole ? x.guns : Math.min(1, x.guns)); k++) add('nona', `N${k + 1}`, at('nona')[0], -900, row(x.guns, k, 150));
  else if (whole && x.guns) {
    for (let k = 0; k < x.guns; k++) add('spg', `S${k + 1}`, at('spg')[0], -2500, row(x.guns, k, 200));
    add('mlrs', 'R1', at('mlrs')[0], -2900, 0);
  }
  return out;
}

function ownPack(side: Side, size: ForceSize, coy: number): PackUnit[] {
  const out: PackUnit[] = [], add = adder(out), ride = (['cv90', 'pasi', 'sisu'] as const)[coy - 1];
  for (const p of size === 'plt' ? [1] : [1, 2, 3]) for (const s of [1, 2, 3]) {
    const org = `${side}.${coy}.${p}.${s}`, lat = (size === 'plt' ? 0 : (p - 2) * 320) + (s - 2) * 100;
    add(ride, `${p}${s}`, org, 0, lat);
    add('inf', `${p}${s}`, org, -30, lat + 25, 8);
  }
  if (size === 'coy' && ride !== 'sisu') add(ride, 'Ü', `${side}.${coy}`, -200, 60);
  add('rec', 'L1', `${side}.5.1`, 400, -250);
  if (size === 'coy') add('rec', 'L2', `${side}.5.1`, 400, 250);
  add('mor', 'MP1', `${side}.4.1`, -500, -80);
  if (size === 'coy') { add('mor', 'MP2', `${side}.4.1`, -500, 80); add('spg', 'S1', `${side}.4.2`, -2500, -100); }
  return out;
}

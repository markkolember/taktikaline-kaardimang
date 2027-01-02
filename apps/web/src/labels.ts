/**
 * KIHT: FRONTEND. Iga menüü, alammenüü ja välja tähis (täht või täht ja number). Sama tähis on selle infoväljal („Inf D0 Keskkond“),
 * et kasutaja saaks osutada täpselt ühele kohale. Vasak serv järgib käsku (A–D), parem serv algab K-st. Tähised on ainult siin:
 * uus asi saab vaba numbri, olemasolevaid ei muudeta.
 */

/** Menüüde osad. Plaanis ja mängus on samal asjal sama tähis. */
const SECTIONS: Record<string, string> = {
  // vasak serv: käsk ja selle etapid
  role: 'A', ord: 'B', ordEnv: 'B0', ordSit: 'B1', ordUp: 'B2', ordBat: 'B3', ordSup: 'B4', ordSig: 'B5', b1Area: 'B1.1', b1Own: 'B1.2', b1Foe: 'B1.3', b3Foe: 'B3.1', b3Own: 'B3.2',
  // kaardikihid minu käsu ridade tööriistade juures
  ordHard: 'D0.6', ordFoeU: 'D1.1b', ordFoe: 'D1.1c', ordMap: 'D2.6', ordAreas: 'D3.2b', ordCoord: 'D6.2',
  brief: 'B', sol: 'C', tom: 'C0', make: 'C1', tell: 'C2', own: 'D',
  env: 'D0', sit: 'D1', foe: 'D1.1', coa: 'D1.2', dng: 'D1.3', ours: 'D1.4', up: 'D2',
  bat: 'D3', troops: 'D3.1', pos: 'D3.2', man: 'D3.3', time: 'D3.4', fire: 'D3.5', fir: 'D3.5', drones: 'D3.8', orders: 'D3.6', units: 'D3.7', ammo: 'D3.9', sup: 'D4', sig: 'D5', coo: 'D6',
  // vasak serv ainult mängu ajal ja järelarutelus
  run: 'G', adm: 'H', log: 'I', rep: 'I1', dmg: 'I2', acts: 'I3', aar: 'J', aarcmd: 'J1', aarplan: 'J2', aarord: 'J3', aarcmp: 'J4', aardmg: 'J5',
  // parem serv
  players: 'K', games: 'L', replay: 'M', templates: 'N', org: 'P', kits: 'R', arms: 'R1', kitlist: 'R2', odds: 'R3', shown: 'S', showF: 'S1', showH: 'S2', foeStart: 'S4', layers: 'S3',
  tl: 'W', haldus: 'X',
  setup: 'T', area: 'T1', rules: 'T2', tomset: 'T3', config: 'T4', file: 'T5', props: 'V',
};

/** Käsu ja lahenduskäigu tekstiväljad. */
const TEXTS: Record<string, string> = {
  terrain: 'D0.1', choke: 'D0.2', weather: 'D0.3', restrict: 'D0.4', civil: 'D0.5',
  enemy: 'D1.1a', enemyCoa: 'D1.2a', enemyDng: 'D1.3a', own: 'D1.4a', attach: 'D1.4b',
  upAim: 'D2.1', upKey: 'D2.2', upEnd: 'D2.3', mission: 'D2.4', limits: 'D2.5',
  intent: 'D3a', info: 'D3b', reserve: 'D3.2a', posPlan: 'D3.2c', firePlan: 'D3.5a', dronePlan: 'D3.8a', concept: 'D3.3a', coord: 'D6.1', support: 'D4.1', medic: 'D4.2', signal: 'D5.1', command: 'D5.2',
  sEnemy: 'C1.1', sKeyFoe: 'C1.2', sKeyOwn: 'C1.3', sPos: 'C1.5', sHeavy: 'C1.6', sKill: 'C1.7', sEng: 'C1.8', sFire: 'C1.9', sNeeds: 'C1.10',
  sC1: 'C2.1', sC2: 'C2.2', sC3: 'C2.3', sC4: 'C2.4', sC5: 'C2.5', sHvt: 'C2.6', sHpt: 'C2.7', sIsr: 'C2.8', sFpv: 'C2.9',
};

/** Muud infoväljad: kaardikihtide aken, vaate seaded, struktuuri redaktor ja varustus. */
const OTHER: Record<string, string> = {
  kiled: 'Z7',
  basemap: 'Z1', analysis: 'Z2', overlays: 'Z3', mgrs: 'Z4', showTerrain: 'Z5', place: 'Z6',
  relief: 'T4.1', pass: 'Z8', exag: 'T4.2', buildings3d: 'T4.3', symbolSize: 'T4.5', levels: 'T4.6',
  'arm.range': 'R1.1', 'arm.minRange': 'R1.2', 'arm.lob': 'R1.3', 'arm.effect': 'R1.4', 'arm.harass': 'R1.5', 'arm.area': 'R1.6',
  'arm.trees': 'R1.7', 'arm.dug': 'R1.8', 'arm.air': 'R1.9', 'arm.norm': 'R1.10', 'arm.dos': 'R1.11', 'arm.refill': 'R1.12',
  haldus: 'X', forces: 'N1', tpl: 'N2', lead: 'P1', pair: 'P2', addBde: 'P3', oeCount: 'P4', oeUnder: 'P5', enemy: 'P6', enStr: 'P6.1', enArms: 'P6.2', enGo: 'P6.3', enMarch: 'P6.4', enAttack: 'P6.5', enDefend: 'P6.6', 'arm.far': 'R1.13',
  kit: 'R2.1', kitN: 'R2.2', kitRng: 'R2.3', kitEff: 'R2.4', kitCap: 'R2.5', kitNote: 'R2.6', kitSum: 'R2.7', kitMan: 'R2.8', picWpn: 'R2.9', picVeh: 'R2.10', gunFire: 'R2.11', bldAdd: 'P7', bldCopy: 'P8', bldSame: 'P9', bldText: 'P10',
};

export const sectionCode = (id: string) => SECTIONS[id] ?? '';
export const textCode = (k: string) => TEXTS[k] ?? '';
/** Infovälja tähis selle võtme järgi: `sec.x` on menüü osa, `bt.x` käsu tekstiväli. */
export const infoCode = (key: string) => (key.startsWith('sec.') ? sectionCode(key.slice(4)) : key.startsWith('bt.') ? textCode(key.slice(3)) : OTHER[key] ?? '');
export const codeHtml = (code: string) => (code ? `<i class="code">${code}</i>` : '');

import type { GameState, Order, Pt, Side, Unit, UnitType } from './types.js';
import { UNITS, canEnter } from './units.js';
import { terrainAt } from './terrain.js';
import { allUnits } from './transport.js';
import { armsOf } from './arms.js';

// --- Meeskonnad: jagu jaguneb väiksemateks osadeks, mida saab eraldi käsutada, ja ühineb uuesti ---

/** Nii lähedal peavad meeskonnad olema, et ühineda. */
export const MERGE_RADIUS = 100;
/** Kui kaugele senisest kohast uus meeskond asub. */
const SPLIT_STEP = 40;
/** Vähim võitlejate arv, mida saab veel kaheks jagada (tekib kaks lahingpaari). */
const SPLIT_MIN = 4;

/** Jagada saab ainult jalgsi liikuvat otsetule üksust. */
export const canSplit = (u: { type: UnitType; strength?: number }) =>
  UNITS[u.type].dismounted && !UNITS[u.type].indirect && (u.strength ?? UNITS[u.type].strength) >= SPLIT_MIN;

/** Kui suur osa tervest jaost see üksus on (terve jagu = 1). Sellest sõltuvad tulejõud, kaotused ja punktid. */
export const shareOf = (u: Pick<Unit, 'part'>) => (u.part ? u.part.slots.length / u.part.whole : 1);

/** Millised koosseisu võitlejad on üksusega jalgsi kaasas: jao masina juhid on masinas. */
export const slotsOf = (u: Pick<Unit, 'part' | 'drivers' | 'strength' | 'type'>): number[] =>
  u.part?.slots ?? Array.from({ length: (u.strength ?? UNITS[u.type].strength) + (u.drivers?.length ?? 0) }, (_, i) => i).filter((i) => !u.drivers?.includes(i));

/** Üksus, mille osa see on (terve üksuse puhul ta ise). */
export const rootOf = (u: { id: string; part?: { of: string } }) => u.part?.of ?? u.id;

const smokeCap = (n: number) => Math.min(2, n);

/** Vaba koht uuele meeskonnale: kõrval, maastikul, kuhu ta pääseb. Kui sellist pole, jääb samasse kohta. */
export function beside(g: GameState, u: Unit): Pt {
  const { width, height, terrain } = g.scenario;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, x = u.x + Math.cos(a) * SPLIT_STEP, y = u.y + Math.sin(a) * SPLIT_STEP;
    if (x >= 0 && y >= 0 && x <= width && y <= height && canEnter(u.type, terrainAt(terrain, x, y))) return [x, y];
  }
  return [u.x, u.y];
}

/** Jagab üksuse kaheks. Esimene pool jätkab senist käsku, teine jääb kohale ja ootab oma käsku. */
export function splitUnit(g: GameState, u: Unit): Unit | null {
  if (!canSplit(u)) return null;
  const slots = slotsOf(u);
  return detach(g, u, slots.slice(Math.ceil(slots.length / 2)));
}

/** Eraldab üksusest antud võitlejad omaette meeskonnaks. Ülejäänud jätkavad senist käsku. */
function detach(g: GameState, u: Unit, away: number[]): Unit | null {
  const n = u.strength!;
  const part = u.part ?? { of: u.id, name: u.name, letter: 'A', slots: slotsOf(u), whole: n };
  // ka masina peal olevad meeskonnad loevad, et tähed ja id-d ei korduks
  const kin = allUnits(g).filter((x) => x.side === u.side && rootOf(x) === part.of);
  const letter = [...'BCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) => !kin.some((x) => x.part?.letter === l));
  if (!letter) return null;
  let k = 2;
  while (allUnits(g).some((x) => x.id === `${part.of}~${k}`)) k++;
  const stay = part.slots.filter((i) => !away.includes(i)), [x, y] = beside(g, u);
  if (!away.length || !stay.length || stay.length + away.length !== n) return null;
  const other: Unit = {
    ...u, id: `${part.of}~${k}`, name: `${part.name} ${letter}`, x, y, strength: away.length, smoke: Math.floor(u.smoke / 2),
    part: { ...part, letter, slots: away },
    // droonid jäävad esimesele meeskonnale
    drones: undefined, mission: undefined, posts: undefined, looks: undefined, boardTo: undefined, ring: undefined, route: [], path: [], fire: null, firing: false, attackedBy: [...u.attackedBy], home: [u.home[0], u.home[1]], said: { ...u.said },
  };
  delete u.posts; delete u.looks;
  u.part = { ...part, slots: stay };
  u.name = `${part.name} ${u.part.letter}`;
  u.strength = stay.length;
  u.smoke -= other.smoke;
  // kohe oma jao kõrvale, et nimekirjas oleksid meeskonnad koos
  g.units.splice(g.units.indexOf(u) + 1, 0, other);
  if (g.auto.includes(u.id)) g.auto.push(other.id);
  return other;
}

/** Käsud, mida saab anda jao osale. Droonid, kaudtuli ja masinad kuuluvad tervele üksusele. */
export const PART_ORDERS: Order['kind'][] = ['mission', 'move', 'stop', 'mode', 'pace', 'roe', 'dig', 'smoke', 'mount'];

/**
 * Kui käsk on antud ainult osale jaost, leiab selle osa või eraldab ta omaette üksuseks ja tagastab käsu otse sellele.
 * Tagastab null, kui neid võitlejaid koos enam ei ole või jagu ei saa jagada.
 */
export function resolvePart(g: GameState, side: Side, order: Order): Order | null {
  const { slots, ...o } = order;
  if (!slots) return order;
  const u = g.units.find((x) => x.id === o.unitId && x.side === side);
  if (!u || !PART_ORDERS.includes(o.kind)) return null;
  const want = [...new Set(slots)].sort((a, b) => a - b), all = slotsOf;
  // jagu võis vahepeal juba jaguneda (näiteks mitu käsku järjest), seega otsitakse sama jao kõigi osade seast
  const kin = g.units.find((x) => x.side === side && rootOf(x) === rootOf(u) && want.every((i) => all(x).includes(i)));
  if (!kin || !want.length) return null;
  if (all(kin).length === want.length) return { ...o, unitId: kin.id };
  if (!UNITS[kin.type].dismounted || UNITS[kin.type].indirect) return null;
  const part = detach(g, kin, want);
  return part && { ...o, unitId: part.id };
}

/** Ühendab sama jao lähedal olevad meeskonnad. Kaotused, laskemoon ja mahasurumine jagunevad võitlejate arvu järgi. */
export function mergeTeams(g: GameState, u: Unit): Unit | null {
  if (!u.part || u.part.crew) return null;
  const { of, name, whole } = u.part;
  const kin = g.units.filter((x) => x.side === u.side && x.part?.of === of);
  const near = kin.filter((x) => Math.hypot(x.x - u.x, x.y - u.y) <= MERGE_RADIUS);
  if (near.length < 2) return null;
  // algne üksus jääb alles, et plaanis temale antud ülesanded kehtiksid edasi
  const keep = near.find((x) => x.id === of) ?? u;
  const total = near.reduce((n, x) => n + x.strength!, 0);
  const mean = (f: (x: Unit) => number) => near.reduce((n, x) => n + f(x) * x.strength!, 0) / total;
  const hp = mean((x) => x.hp), ammo = mean((x) => x.ammo), used = mean((x) => x.used ?? 0), dos = near.some((x) => x.dos !== undefined) ? mean((x) => x.dos ?? armsOf(g.scenario, x.type).dos) : undefined, supp = mean((x) => x.supp), dug = mean((x) => x.dug);
  const slots = near.flatMap((x) => x.part!.slots).sort((a, b) => a - b);
  const kit = near.reduce((k, x) => ({ fpv: k.fpv + (x.drones?.fpv ?? 0), isr: k.isr + (x.drones?.isr ?? 0) }), { fpv: 0, isr: 0 });
  if (kit.fpv || kit.isr) keep.drones = kit;
  for (const d of g.drones) if (near.some((x) => x.id === d.from)) d.from = keep.id;
  // ühinetakse käsu saanud meeskonna juures ja jätkatakse tema teekonda
  Object.assign(keep, {
    x: u.x, y: u.y, path: u.path, route: u.route, pace: u.pace, roe: u.roe, mode: u.mode, digTo: u.digTo, mission: u.mission, manualUntil: u.manualUntil,
    hp, ammo, used, ...(dos === undefined ? {} : { dos }), supp, dug, strength: total, hitAt: Math.max(...near.map((x) => x.hitAt)),
    smoke: smokeCap(near.reduce((n, x) => n + x.smoke, 0)), attackedBy: [...new Set(near.flatMap((x) => x.attackedBy))],
  });
  if (slots.length === whole) { delete keep.part; keep.name = name; } else {
    const letter = near.map((x) => x.part!.letter).sort()[0];
    keep.part = { of, name, letter, slots, whole };
    keep.name = `${name} ${letter}`;
  }
  delete keep.posts; delete keep.looks;
  const gone = new Set(near.filter((x) => x !== keep).map((x) => x.id));
  g.units = g.units.filter((x) => !gone.has(x.id));
  g.auto = g.auto.filter((id) => !gone.has(id));
  return keep;
}

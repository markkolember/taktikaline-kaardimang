import type { Side, Unit, UnitPlan } from './types.js';
import { parseKit, type Kit } from './equipment.js';

/**
 * Struktuuri tase: brigaad, pataljon, kompanii, rühm, jagu, pooljagu või ametikoht (jaoülem, laskur jne).
 * Lahingpaar ei ole tase: see on kahe sama jao või pooljao ametikoha seos (väli pair).
 */
export type OrgKind = 'bde' | 'bn' | 'coy' | 'plt' | 'sqd' | 'half' | 'pos';
export const ORG_KINDS: OrgKind[] = ['bde', 'bn', 'coy', 'plt', 'sqd', 'half', 'pos'];
/** Puu juur võib olla brigaad või pataljon. */
export const ROOT_KINDS: OrgKind[] = ['bde', 'bn'];

/** Üks sõlm struktuuripuus. Kumbki pool (sinine, punane) on eraldi puu. */
export interface OrgNode {
  id: string;
  side: Side;
  /** Ülemus sõlm. Pataljonil (puu juur) puudub. */
  parent: string | null;
  kind: OrgKind;
  name: string;
  /** Ametikoht on oma üksuse ülem (näiteks jaoülem juhib kogu jagu). */
  lead: boolean;
  sort: number;
  /** Üksuse masinad, relvad ja nende võimekuse kirjeldus; ametikohal võitleja enda relv ja sõiduk (crew.ts). */
  kit?: Kit;
  /** Lahingpaar: sama jao teise ametikoha id. Seos on mõlemal pool sama. */
  pair?: string;
}

/** Kelle rollis mängija mängu tuleb. Admin näeb ja juhib kõiki. */
export type Role = { kind: 'admin' } | { kind: 'side'; side: Side; node: string };

/** Milline tase võib millise all olla. Rühm ja meeskond võivad olla ka otse pataljoni või kompanii all (droonirühm, tagamismeeskond). */
export const CHILD_KINDS: Record<OrgKind, OrgKind[]> = {
  bde: ['bn', 'coy', 'plt', 'sqd', 'pos'], bn: ['coy', 'plt', 'sqd', 'pos'], coy: ['plt', 'sqd', 'pos'], plt: ['sqd', 'pos'], sqd: ['half', 'pos'], half: ['pos'], pos: [],
};

/**
 * Vaikimisi struktuur kummalegi poolele: pataljon, 2 kompaniid, igas 2 rühma, igas 3 jagu.
 * Admin saab seda hiljem muuta. Id-d on kujul "b.1.2.3" (pool.kompanii.rühm.jagu).
 */
export function defaultOrg(): OrgNode[] {
  const out: OrgNode[] = [];
  const add = (side: Side, id: string, parent: string | null, kind: OrgKind, name: string, sort: number, lead = false) =>
    out.push({ id, side, parent, kind, name, lead, sort });
  const squad = ['Jaoülem', 'Jaoülema abi', 'Kuulipildur', 'Granaadiheitja', 'Laskur', 'Laskur', 'Täpsuslaskur', 'Parameedik'];
  for (const side of ['b', 'r'] as Side[]) {
    add(side, side, null, 'bn', '1. pataljon', 0);
    add(side, `${side}.u`, side, 'pos', 'Pataljoniülem', 0, true);
    for (let c = 1; c <= 2; c++) {
      const cid = `${side}.${c}`;
      add(side, cid, side, 'coy', `${c}. kompanii`, c);
      add(side, `${cid}.u`, cid, 'pos', 'Kompaniiülem', 0, true);
      for (let p = 1; p <= 2; p++) {
        const pid = `${cid}.${p}`;
        add(side, pid, cid, 'plt', `${p}. rühm`, p);
        add(side, `${pid}.u`, pid, 'pos', 'Rühmaülem', 0, true);
        for (let s = 1; s <= 3; s++) {
          const sid = `${pid}.${s}`;
          add(side, sid, pid, 'sqd', `${s}. jagu`, s);
          squad.forEach((name, i) => add(side, `${sid}.${i + 1}`, sid, 'pos', name, i + 1, i === 0));
        }
      }
    }
  }
  return out;
}

/** Sõlm, mille all olevaid üksusi roll juhib. Tavaline ametikoht (laskur) ei juhi kedagi. */
export function commandNode(nodes: OrgNode[], role: Role): OrgNode | null {
  if (role.kind !== 'side') return null;
  const n = nodes.find((x) => x.id === role.node && x.side === role.side);
  if (!n) return null;
  if (n.kind !== 'pos') return n;
  return n.lead ? nodes.find((x) => x.id === n.parent) ?? null : null;
}

/** Sõlme ülemused alates sõlmest endast kuni juureni. */
export function chain(nodes: OrgNode[], id: string | null | undefined): string[] {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const out: string[] = [];
  let cur = id ? by.get(id) : undefined;
  while (cur && out.length < 20) { out.push(cur.id); cur = cur.parent ? by.get(cur.parent) : undefined; }
  return out;
}

/**
 * Üksused, mida roll võib käsutada. Üksus kuulub talle määratud struktuurisõlme alla;
 * kui sõlme pole määratud (või see kustutati), kuulub üksus oma poole pataljonile.
 */
export function commandable(nodes: OrgNode[], role: Role, units: (UnitPlan | Unit)[]): string[] {
  if (role.kind === 'admin') return units.map((u) => u.id);
  const cmd = commandNode(nodes, role);
  if (!cmd) return [];
  const root = nodes.find((n) => n.side === role.side && n.parent === null)?.id ?? role.side;
  return units
    .filter((u) => {
      if (u.side !== role.side) return false;
      // ajutiselt allutatud üksust käsutab uus ülem, tema tavaline ülem sel ajal mitte
      const to = u.att ? chain(nodes, u.att) : [], c = to.length ? to : chain(nodes, u.org);
      const path = c.length && nodes.find((n) => n.id === c[c.length - 1])?.side === u.side ? c : [root];
      return path.includes(cmd.id);
    })
    .map((u) => u.id);
}

// --- Jao liige (näiteks kuulipildur): juhib jagu ainult siis, kui jaoülemat ei mängi keegi ---

/** Jagu, mille liige roll on (ka pooljao kaudu ja pooljao ülemana). Jaoülemal, kõrgematel ülematel ja staabi kohtadel puudub. */
export function squadOf(nodes: OrgNode[], role: Role): OrgNode | null {
  if (role.kind !== 'side') return null;
  const n = nodes.find((x) => x.id === role.node && x.side === role.side), up = n && nodes.find((x) => x.id === n.parent);
  if (n?.kind !== 'pos' || !up) return null;
  if (up.kind === 'half') return nodes.find((x) => x.id === up.parent && x.kind === 'sqd') ?? null;
  return up.kind === 'sqd' && !n.lead ? up : null;
}

/** Ühe mängu kõigi mängijate käsuõigused korraga. Kui jaol ülemat ei ole, juhib seda esimesena liitunud jao liige. */
export function commandSets(nodes: OrgNode[], roles: Role[], units: (UnitPlan | Unit)[]): string[][] {
  const taken = new Set(roles.map((r) => commandNode(nodes, r)?.id));
  return roles.map((r) => {
    const sq = squadOf(nodes, r);
    if (!sq || r.kind !== 'side' || taken.has(sq.id)) return commandable(nodes, r, units);
    taken.add(sq.id);
    return commandable(nodes, { kind: 'side', side: r.side, node: sq.id }, units);
  });
}

// --- Jao osad struktuuri järgi: mitmes võitleja koosseisus kuulub millisesse pooljakku ja lahingpaari ---

/** Jao ametikohad koosseisu järjekorras: number loendis on võitleja number jao koosseisus (TeamPart.slots). */
export function crewOf(nodes: OrgNode[], squad: string | undefined): OrgNode[] {
  if (!squad) return [];
  return nodes.filter((n) => n.parent === squad).sort((a, b) => a.sort - b.sort).flatMap((n) => (n.kind === 'pos' ? [n] : n.kind === 'half' ? crewOf(nodes, n.id) : []));
}

/**
 * Jagab jao võitlejad osadeks. `size` 1 = üksikvõitleja, 2 = lahingpaar, 4 = pooljagu. Struktuuris seotud lahingpaarid
 * ja pooljaod jäävad kokku, ülejäänud võetakse järjest. `slots` on alles olevad võitlejad.
 */
export function partSlots(nodes: OrgNode[], squad: string | undefined, slots: number[], size: number): number[][] {
  const crew = crewOf(nodes, squad), left = new Set(slots);
  if (size === 4) {
    const halves = nodes.filter((n) => n.kind === 'half' && n.parent === squad).map((n) => n.id);
    if (halves.length) return [null, ...halves].map((h) => slots.filter((i) => (halves.includes(crew[i]?.parent ?? '') ? crew[i].parent : null) === h)).filter((x) => x.length);
  }
  // paarid koosseisu järjekorras: seotud võitleja oma paarilisega, sidumata järgmise sidumata võitlejaga
  const mate = (i: number) => { const k = crew[i]?.pair ? crew.findIndex((n) => n.id === crew[i].pair) : -1; return left.has(k) ? k : -1; };
  const pairs: number[][] = [];
  let open: number[] | null = null;
  for (const i of slots) {
    if (!left.has(i)) continue;
    const k = mate(i);
    if (k >= 0) { pairs.push([i, k]); left.delete(k); } else if (open) { open.push(i); open = null; } else pairs.push((open = [i]));
    left.delete(i);
  }
  const line = size === 1 ? slots : pairs.sort((a, b) => b.length - a.length || a[0] - b[0]).flat();
  return Array.from({ length: Math.ceil(line.length / size) }, (_, i) => line.slice(i * size, (i + 1) * size));
}

/** Loeb ja kontrollib rolli (näiteks brauseri saadetud sõnumist). */
export function parseRole(raw: unknown): Role | null {
  const r = raw as Role;
  if (r?.kind === 'admin') return { kind: 'admin' };
  if (r?.kind === 'side' && (r.side === 'b' || r.side === 'r') && typeof r.node === 'string' && r.node.length <= 64) {
    return { kind: 'side', side: r.side, node: r.node };
  }
  return null;
}

/** Sama struktuur teisele poolele: id algab poole tähega ("b.1.2" -> "r.1.2"). */
export function orgToSide(nodes: OrgNode[], side: Side): OrgNode[] {
  const move = (id: string) => (/^[br](\.|$)/.test(id) ? side + id.slice(1) : `${side}.${id}`);
  return nodes.map((n) => ({ ...n, side, id: n.parent ? move(n.id) : side, parent: n.parent && (nodes.find((p) => p.id === n.parent)?.parent ? move(n.parent) : side), ...(n.pair ? { pair: move(n.pair) } : {}) }));
}

/**
 * Kontrollib failist imporditud struktuuri. Kummalgi poolel peab olema täpselt üks juur (pataljon, id = pool),
 * iga sõlme ülem peab olemas olema ja lubatud tasemega. Tagastab puhastatud sõlmed või viskab vea koodiga.
 */
export function validateOrg(raw: unknown): OrgNode[] {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5000) throw new Error('badOrg');
  const nodes: OrgNode[] = raw.map((r: any, i: number) => {
    const id = String(r?.id ?? '');
    if (!/^[\w.-]{1,64}$/.test(id)) throw new Error('badOrg');
    const side = r.side === 'r' ? 'r' : r.side === 'b' ? 'b' : null;
    const kind = ORG_KINDS.includes(r.kind) ? (r.kind as OrgKind) : null;
    const name = String(r.name ?? '').trim().slice(0, 60);
    if (!side || !kind || !name) throw new Error('badOrg');
    const parent = r.parent == null || r.parent === '' ? null : String(r.parent);
    const kit = parseKit(r.kit);
    const pair = kind === 'pos' && typeof r.pair === 'string' && r.pair && r.pair !== id ? r.pair : undefined;
    return { id, side, parent, kind, name, lead: kind === 'pos' && !!r.lead, sort: Number.isFinite(+r.sort) ? Math.round(+r.sort) : i, ...(kit ? { kit } : {}), ...(pair ? { pair } : {}) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (byId.size !== nodes.length) throw new Error('badOrg');
  for (const side of ['b', 'r'] as Side[]) {
    const roots = nodes.filter((n) => n.side === side && !n.parent);
    if (roots.length !== 1 || roots[0].id !== side || !ROOT_KINDS.includes(roots[0].kind)) throw new Error('badOrg');
  }
  for (const n of nodes) {
    if (!n.parent) continue;
    const p = byId.get(n.parent);
    if (!p || p.side !== n.side || !CHILD_KINDS[p.kind].includes(n.kind)) throw new Error('badOrg');
  }
  // lahingpaar kehtib ainult siis, kui mõlemad on sama jao (või pooljao) ametikohad ja viitavad teineteisele; muidu jäetakse välja
  for (const n of nodes) {
    if (!n.pair) continue;
    const o = byId.get(n.pair), sq = n.parent ? byId.get(n.parent) : undefined;
    if (!o || o.pair !== n.id || o.parent !== n.parent || (sq?.kind !== 'sqd' && sq?.kind !== 'half')) delete n.pair;
  }
  return nodes;
}

/** Seob kaks sama jao ametikohta lahingpaariks (vanad paarid lahutatakse). b = null lahutab a paarist. */
export function setPair(nodes: OrgNode[], a: string, b: string | null): OrgNode[] {
  const drop = new Set([a, b ?? '', ...nodes.filter((n) => n.id === a || n.id === b).map((n) => n.pair ?? '')]);
  return nodes.map((n) => {
    if (n.id === a && b) return { ...n, pair: b };
    if (n.id === b) return { ...n, pair: a };
    if (drop.has(n.id) || (n.pair && drop.has(n.pair))) { const { pair: _, ...rest } = n; return rest; }
    return n;
  });
}

/**
 * Lisab poole pataljoni kohale brigaadi. Brigaad saab juure id (pool), senine pataljon uue id ja jääb brigaadi alla,
 * nii et kõik alluvad jäävad oma kohale. Kui juur on juba brigaad, tagastab puu muutmata.
 */
export function addBrigade(nodes: OrgNode[], side: Side, name: string, newId: string): OrgNode[] {
  const root = nodes.find((n) => n.side === side && n.parent === null);
  if (!root || root.kind !== 'bn') return nodes;
  return [
    { id: side, side, parent: null, kind: 'bde', name, lead: false, sort: 0 },
    ...nodes.map((n) => (n.id === root.id ? { ...n, id: newId, parent: side, sort: 1 } : n.parent === root.id ? { ...n, parent: newId } : n)),
  ];
}

/** Rollist 1 aste kõrgem üksus, kelle ülem annab talle käsu. Ülemal on see tema üksuse ülemus, tavalisel võitlejal tema enda üksus. */
export function superiorOf(nodes: OrgNode[], role: Role | null): OrgNode | null {
  if (role?.kind !== 'side') return null;
  const find = (id: string | null | undefined) => nodes.find((x) => x.id === id && x.side === role.side) ?? null, n = find(role.node);
  return n && (n.kind === 'pos' && n.lead ? find(find(n.parent)?.parent) : find(n.parent));
}

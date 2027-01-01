/**
 * KIHT: MÄNGUMOOTOR. Üksuse varustus (masinad ja relvad) ning valmis kataloog relvade võimekuse kirjeldusega.
 *
 * Kataloogi arvud on avalikest allikatest ligikaudsed väärtused (efektiivne laskekaugus, mille vastu relv mõjub).
 * Need on vaikekirjeldused: admin saab iga üksuse juures kirjelduse üle kirjutada. Võitlejale antud relva kaugus loeb jao tules (guns.ts),
 * muu on struktuuri ja planeerimise jaoks.
 */
import type { Side } from './types.js';

export type KitKind = 'veh' | 'wpn';
/** Laskekaugus meetrites: vähim, optimaalne, maksimaalne. */
export type Range3 = [number, number, number];
/**
 * Mõju raadius meetrites sihtmärgi kaitse järgi: varjeta, varjes, kaevunult, soomuse taga.
 * 0 = mõjub ainult otsetabamusel, null = ei mõju.
 */
export type Effect4 = [number | null, number | null, number | null, number | null];
export const COVER_KEYS = ['open', 'cover', 'dug', 'armor'] as const;
/** Kataloogi kirje. side puudub = mõlemal poolel. rng ja eff puuduvad, kui relvast pole juttu (veok, õhutõrje maa vastu). */
export interface KitDef { key: string; kind: KitKind; name: string; cap: string; side?: Side; rng?: Range3; eff?: Effect4 }
/** Üks rida üksuse varustuses. key = kataloogi kirje (puudub, kui admin kirjutas ise). */
export interface KitItem { key?: string; name: string; n: number; cap: string; rng?: Range3; eff?: Effect4 }
export interface Kit { veh: KitItem[]; wpn: KitItem[]; note: string }

export const KIT_LIMITS = { items: 30, name: 60, cap: 300, note: 1000, n: 999, m: 100000 } as const;

export const KIT_CATALOG: KitDef[] = [
  // --- omad masinad
  { key: 'cv90', kind: 'veh', side: 'b', name: 'CV90 (jalaväe lahingumasin)', cap: 'Roomik, 30 mm kahur kuni ~2000 m (kerge soomus, elavjõud), 7,62 mm kuulipilduja. Veab 6–8 jalaväelast.', rng: [0, 1500, 2500], eff: [3, 2, 0, 0] },
  { key: 'pasi', kind: 'veh', side: 'b', name: 'Pasi XA-180/188 (soomustransportöör)', cap: 'Ratastel, 12,7 mm raskekuulipilduja kuni ~1500 m. Kaitse kildude ja kergrelvade eest. Veab jao.', rng: [0, 800, 1500], eff: [0, 0, 0, 0] },
  { key: 'sisu', kind: 'veh', side: 'b', name: 'Sisu (maastikuveok)', cap: 'Soomustamata veok inimeste ja varustuse veoks. Ei sobi otse lahingusse.' },
  { key: 'man', kind: 'veh', side: 'b', name: 'MAN (veoauto)', cap: 'Soomustamata veok, peale mahub terve jagu. Teedel kiire, metsateel ainult kuival ajal, pehmel maastikul väga aeglane.' },
  { key: 'car', kind: 'veh', side: 'b', name: 'Maastikusõiduk', cap: 'Kerge soomustamata sõiduk luureks, sideks ja juhtimiseks.' },
  // --- vastase masinad
  { key: 'mtlb', kind: 'veh', side: 'r', name: 'MT-LB (soomustransportöör)', cap: 'Roomik, 12,7 mm raskekuulipilduja: efektiivne kuni ~1800 m, häiriv kuni ~2000 m. Õhuke soomus, ujuv. Veab jao.', rng: [0, 1800, 2000], eff: [0, 0, null, null] },
  { key: 'bmd2', kind: 'veh', side: 'r', name: 'BMD-2 (dessantlahingumasin)', cap: '30 mm kahur 2A42 kuni ~2000 m, tankitõrjerakett Konkurs kuni ~4000 m. Õhuke soomus, ujuv.', rng: [0, 1500, 4000], eff: [3, 2, 0, 0] },
  { key: 'btr82', kind: 'veh', side: 'r', name: 'BTR-82A (soomustransportöör)', cap: 'Ratastel, 30 mm kahur kuni ~2000 m, 7,62 mm kuulipilduja. Veab jao.', rng: [0, 1500, 2500], eff: [3, 2, 0, 0] },
  { key: 'brdm2', kind: 'veh', side: 'r', name: 'BRDM-2 (luuresoomuk)', cap: '14,5 mm KPVT kuulipilduja kuni ~2000 m (kerge soomus). Kiire luure, ujuv.', rng: [0, 1000, 2000], eff: [0, 0, 0, 0] },
  { key: 'tankr', kind: 'veh', side: 'r', name: 'Tank T-72B3', cap: '125 mm kahur kuni ~2500 m, kuulipildujad. Tugev esisoomus.', rng: [0, 1500, 2500], eff: [10, 5, 2, 0] },
  { key: 'cpr', kind: 'veh', side: 'r', name: 'Juhtimismasin (juhtimispunkt)', cap: 'Pataljoni juhtimispunkti soomuk: side ja juhtimine.' },
  { key: 'nona', kind: 'veh', side: 'r', name: '2S9 Nona (120 mm)', cap: 'Iseliikuv kaudtuli, ujuv, õhuke soomus.' },
  { key: 'spgr', kind: 'veh', side: 'r', name: '2S3 (152 mm haubits)', cap: 'Iseliikuv haubits, brigaadi suurtükivägi.' },
  { key: 'mlrsr', kind: 'veh', side: 'r', name: 'BM-21 (reaktiivsuurtükk)', cap: 'Kiire tuli suurele alale, brigaadi suurtükivägi.' },
  { key: 'kamaz', kind: 'veh', side: 'r', name: 'KamAZ/Ural (veok)', cap: 'Soomustamata veok inimeste ja varustuse veoks.' },
  // --- omad relvad
  { key: 'rahe', kind: 'wpn', side: 'b', name: 'Automaat R20 Rahe (5,56 mm)', cap: 'Elavjõud kuni ~400 m, sihikuga kuni ~500 m.', rng: [0, 300, 500], eff: [0, 0, null, null] },
  { key: 'mag', kind: 'wpn', side: 'b', name: 'Kuulipilduja 7,62 mm (KSP 58 / MAG)', cap: 'Elavjõud ja pehmed sõidukid: kahejalal kuni ~800 m, alusel kuni ~1200 m. Toetustuli.', rng: [0, 600, 1200], eff: [0, 0, null, null] },
  { key: 'm2', kind: 'wpn', side: 'b', name: 'Raskekuulipilduja 12,7 mm', cap: 'Elavjõud, kerge soomus ja madalad õhusihtmärgid kuni ~1500 m.', rng: [0, 800, 1800], eff: [0, 0, 0, 0] },
  { key: 'dmr', kind: 'wpn', side: 'b', name: 'Täpsuspüss 7,62 mm', cap: 'Üksikud sihtmärgid kuni ~800 m.', rng: [0, 500, 800], eff: [0, 0, null, null] },
  { key: 'cg', kind: 'wpn', side: 'b', name: 'Granaadiheitja Carl-Gustaf M4 (84 mm)', cap: 'Soomustehnika kuni ~500 m (liikuv) ja ~700 m (paigal); kindlustused ja elavjõud kuni ~1000 m. Valgustus- ja suitsulask.', rng: [15, 300, 1000], eff: [10, 5, 0, 0] },
  { key: 'at4', kind: 'wpn', side: 'b', name: 'Ühekordne tankitõrjegranaadiheitja (AT4 / M72)', cap: 'Kerge soomus ja kindlustused kuni ~200–300 m. Üks lask.', rng: [10, 200, 300], eff: [3, 2, 0, 0] },
  { key: 'jav', kind: 'wpn', side: 'b', name: 'Javelin (tankitõrje raketikompleks)', cap: 'Tankid ja soomustehnika kuni ~2500 m (uuemal ~4000 m). Ründab ülalt, “lase ja unusta”. Öösihik ka vaatluseks.', rng: [65, 1500, 2500], eff: [5, 5, 3, 0] },
  { key: 'gl40', kind: 'wpn', side: 'b', name: 'Allakinnitatav granaadiheitja 40 mm', cap: 'Elavjõud varjes ja akendes kuni ~150 m (punktsiht), ~350 m (ala).', rng: [15, 150, 350], eff: [5, 2, null, null] },
  { key: 'mor60', kind: 'wpn', side: 'b', name: 'Miinipilduja 60 mm', cap: 'Kaudtuli kuni ~3500 m. Elavjõud, suits, valgustus. Kiire jaoülema/rühmaülema relv.', rng: [100, 1500, 3500], eff: [15, 8, 3, null] },
  { key: 'mor81', kind: 'wpn', side: 'b', name: 'Miinipilduja 81 mm', cap: 'Kaudtuli kuni ~5500 m. Elavjõud, suits, valgustus.', rng: [100, 3000, 5500], eff: [25, 12, 5, null] },
  { key: 'mor120', kind: 'wpn', side: 'b', name: 'Miinipilduja 120 mm', cap: 'Kaudtuli kuni ~7000 m. Elavjõud, kerge soomus, kindlustused, suits.', rng: [200, 4000, 7000], eff: [40, 20, 8, 2] },
  { key: 'mistral', kind: 'wpn', side: 'b', name: 'Mistral (õhutõrje raketikompleks)', cap: 'Kopterid, droonid ja lennukid kuni ~6000 m.' },
  // --- vastase relvad
  { key: 'ak74', kind: 'wpn', side: 'r', name: 'Automaat AK-74M (5,45 mm)', cap: 'Elavjõud kuni ~400 m.', rng: [0, 300, 500], eff: [0, 0, null, null] },
  { key: 'pkm', kind: 'wpn', side: 'r', name: 'Kuulipilduja PKM (7,62 mm)', cap: 'Elavjõud ja pehmed sõidukid kuni ~1000 m.', rng: [0, 600, 1000], eff: [0, 0, null, null] },
  { key: 'svd', kind: 'wpn', side: 'r', name: 'Täpsuspüss SVD (7,62 mm)', cap: 'Üksikud sihtmärgid kuni ~800 m.', rng: [0, 500, 800], eff: [0, 0, null, null] },
  { key: 'rpg7', kind: 'wpn', side: 'r', name: 'Granaadiheitja RPG-7', cap: 'Soomustehnika kuni ~300 m, elavjõud ja kindlustused kuni ~500 m.', rng: [5, 200, 500], eff: [5, 3, 0, 0] },
  { key: 'rpg26', kind: 'wpn', side: 'r', name: 'Ühekordne granaadiheitja RPG-26', cap: 'Kerge soomus ja kindlustused kuni ~250 m. Üks lask.', rng: [5, 150, 250], eff: [3, 2, 0, 0] },
  { key: 'ags17', kind: 'wpn', side: 'r', name: 'Automaatgranaadiheitja AGS-17 (30 mm)', cap: 'Otse kuni ~700 m, kaartult ja ebatäpselt kuni ~1700 m.', rng: [50, 700, 1700], eff: [7, 3, 0, null] },
  { key: 'kord', kind: 'wpn', side: 'r', name: 'Raskekuulipilduja Kord/NSV (12,7 mm)', cap: 'Elavjõud ja kerge soomus kuni ~1500 m.', rng: [0, 800, 1500], eff: [0, 0, 0, 0] },
  { key: 'fagot', kind: 'wpn', side: 'r', name: 'Tankitõrjerakett 9K111 Fagot', cap: 'Soomustehnika kuni ~2500 m. Juhitav, laskur peab sihtmärki lõpuni jälgima.', rng: [70, 1500, 2500], eff: [3, 3, 0, 0] },
  { key: 'kornet', kind: 'wpn', side: 'r', name: 'Tankitõrjerakett 9M133 Kornet', cap: 'Tankid ja kindlustused kuni ~5500 m. Laserjuhtimine.', rng: [100, 3000, 5500], eff: [5, 5, 2, 0] },
  { key: 'mor82r', kind: 'wpn', side: 'r', name: 'Miinipilduja 82 mm', cap: 'Kaudtuli kuni ~4000 m. Elavjõud, suits.', rng: [85, 2000, 4000], eff: [20, 10, 4, null] },
  { key: 'igla', kind: 'wpn', side: 'r', name: 'Igla/Verba (õhutõrje raketikompleks)', cap: 'Kopterid, droonid ja lennukid kuni ~5000 m.' },
  // --- mõlemad
  { key: 'pistol', kind: 'wpn', name: 'Püstol 9 mm', cap: 'Lisarelv lähikaitseks: elavjõud täpselt kuni ~25 m, kõige rohkem ~50 m.', rng: [0, 25, 50], eff: [0, 0, null, null] },
  { key: 'gren', kind: 'wpn', name: 'Käsigranaat', cap: 'Elavjõud varjes ja ruumides, viskekaugus ~30 m.', rng: [0, 20, 35], eff: [10, 5, 2, null] },
  { key: 'fpv', kind: 'wpn', name: 'FPV-droon', cap: 'Ründedroon kuni ~10 km. Soomustehnika ja elavjõud, juhitakse kaamerapildi järgi.', rng: [0, 3000, 10000], eff: [5, 3, 1, 0] },
  { key: 'isr', kind: 'wpn', name: 'Luuredroon', cap: 'Vaatlus ja tule juhtimine kuni ~10 km. Mõnel saab heita granaadi.' },
];

export const kitDef = (key: string | undefined) => (key ? KIT_CATALOG.find((d) => d.key === key) : undefined);
export const emptyKit = (): Kit => ({ veh: [], wpn: [], note: '' });
export const kitEmpty = (k: Kit | undefined) => !k || (!k.veh.length && !k.wpn.length && !k.note.trim());

/** Loeb ja kontrollib varustuse (failist või brauserist). Vigased read jäetakse välja. Tühi = undefined. */
export function parseKit(raw: unknown): Kit | undefined {
  const r = raw as Partial<Kit> | null;
  if (!r || typeof r !== 'object') return undefined;
  const items = (x: unknown): KitItem[] => (Array.isArray(x) ? x : []).slice(0, KIT_LIMITS.items).flatMap((i: any) => {
    const name = String(i?.name ?? '').trim().slice(0, KIT_LIMITS.name);
    const n = Math.max(1, Math.min(KIT_LIMITS.n, Math.round(+i?.n) || 1));
    if (!name) return [];
    const key = typeof i.key === 'string' && kitDef(i.key) ? i.key : undefined;
    const m = (v: unknown) => Math.max(0, Math.min(KIT_LIMITS.m, Math.round(+(v as number)) || 0));
    const rng = Array.isArray(i.rng) && i.rng.length === 3 ? (i.rng.map(m) as Range3) : undefined;
    const eff = Array.isArray(i.eff) && i.eff.length === 4 ? (i.eff.map((v: unknown) => (v === null || v === '' || v === undefined ? null : m(v))) as Effect4) : undefined;
    return [{ ...(key ? { key } : {}), name, n, cap: String(i?.cap ?? '').trim().slice(0, KIT_LIMITS.cap), ...(rng ? { rng } : {}), ...(eff ? { eff } : {}) }];
  });
  const k: Kit = { veh: items(r.veh), wpn: items(r.wpn), note: String(r.note ?? '').trim().slice(0, KIT_LIMITS.note) };
  return kitEmpty(k) ? undefined : k;
}

/** Uus varustuse rida kataloogist (koopia, et admin saaks seda üksuse juures muuta). */
export function kitFromDef(d: KitDef, n = 1): KitItem {
  return { key: d.key, name: d.name, n, cap: d.cap, ...(d.rng ? { rng: [...d.rng] as Range3 } : {}), ...(d.eff ? { eff: [...d.eff] as Effect4 } : {}) };
}

/** Liidab mitme üksuse varustuse kokku (sama nimi = üks rida). Kõrgema üksuse kokkuvõtte jaoks. */
export function sumKits(kits: (Kit | undefined)[]): { veh: KitItem[]; wpn: KitItem[] } {
  const add = (to: Map<string, KitItem>, list: KitItem[]) => {
    for (const i of list) { const x = to.get(i.name); if (x) x.n += i.n; else to.set(i.name, { ...i }); }
  };
  const veh = new Map<string, KitItem>(), wpn = new Map<string, KitItem>();
  for (const k of kits) if (k) { add(veh, k.veh); add(wpn, k.wpn); }
  return { veh: [...veh.values()], wpn: [...wpn.values()] };
}

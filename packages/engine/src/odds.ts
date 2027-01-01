import type { GameState, Odds, Unit } from './types.js';
import { UNITS } from './units.js';
import { shareOf } from './teams.js';
import { gunFactor } from './guns.js';
import { shelterAt } from './works.js';

/**
 * Jõudude suhe rünnakul kaitstud positsioonile. Kaevunud kaitsja vastu on vaja mitmekordset ülekaalu (vaikimisi 3 korda:
 * jagu ründab rühm). Kui ründajaid on vähem, mõjub nende tuli nõrgemalt ja kaitsja tuli tugevamalt, suurema ülekaalu korral vastupidi.
 * Mõlemad arvud seab admin mängu seadetes (Scenario.odds) ja neid saab muuta ka pooleli mängus.
 */

export const ODDS_DEFAULTS: Odds = { need: 3, effect: 100 };
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
/** Kasutaja või vana salvestuse andmed; puuduv väärtus on vaikeväärtus. `effect` 0 lülitab reegli välja. */
export const parseOdds = (raw: any): Odds => ({
  need: Math.round(num(raw?.need, 1, 10, ODDS_DEFAULTS.need) * 10) / 10,
  effect: Math.round(num(raw?.effect, 0, 200, ODDS_DEFAULTS.effect)),
});

/** Kui lähedal kaitsjale olevad kaitsjad loetakse samasse positsiooni ja kui kaugelt loetakse ründajad. */
export const DEFENCE_RADIUS = 300;
export const ATTACK_RADIUS = 800;
/** Nii lähedal kaevunud jaole on soomuk osa samast positsioonist. */
const CARRIER_RADIUS = 100;

/** Üksuse lahinguväärtus jagudes: terve jalaväejagu on 1, soomuk relvastuse järgi kuni 2. Kaudtuli ja veokid ei loe. */
export function strengthOf(u: Unit): number {
  const s = UNITS[u.type];
  if (s.indirect || s.role === 'truck' || u.hp <= 0) return 0;
  return shareOf(u) * (u.hp / 100) * Math.min(2, (s.firepower / UNITS.inf.firepower) * gunFactor(u));
}

const near = (a: Unit, b: Unit) => Math.hypot(a.x - b.x, a.y - b.y);
const dugIn = (g: GameState, u: Unit) => !u.path.length && UNITS[u.type].dismounted && (u.dug >= 1 || shelterAt(g, u) < 1);
/** Kas üksus kaitseb ettevalmistatud positsioonil: paigal ja vähemalt kerges varjes, kaevikus või punkris. Soomuk kaitseb kaevunud jao juures. */
export const defending = (g: GameState, u: Unit): boolean => dugIn(g, u)
  || (!u.path.length && UNITS[u.type].armored && g.units.some((x) => x.side === u.side && x !== u && near(x, u) <= CARRIER_RADIUS && dugIn(g, x)));

/** Ründajate ja kaitsjate lahinguväärtuste suhe kaitsja `t` ümber. `reach` on kaugus, kust ründajaid loetakse. */
export function ratioAt(g: GameState, t: Unit, reach = ATTACK_RADIUS): number {
  let own = 0, foe = 0;
  for (const u of g.units) {
    const d = near(u, t);
    if (u.side === t.side) { if (d <= DEFENCE_RADIUS) own += strengthOf(u); }
    else if (d <= reach) foe += strengthOf(u);
  }
  return foe / Math.max(0.1, own);
}

/** Otsetule kahju kordaja, kui `u` tulistab üksust `t`. */
export function oddsFactor(g: GameState, u: Unit, t: Unit): number {
  const { need, effect } = g.scenario.odds ?? ODDS_DEFAULTS;
  if (!effect) return 1;
  const hold = defending(g, t), held = defending(g, u);
  // kaks kaevunud poolt üle maa: kumbki ei ründa
  if (hold === held) return 1;
  // kaugelt tulistavad soomukid loevad ka siis, kui nad on tavalisest ründealast väljas
  const reach = Math.max(ATTACK_RADIUS, near(u, t) + DEFENCE_RADIUS);
  const x = Math.max(0.05, ratioAt(g, hold ? t : u, reach) / need), k = clamp(x ** (POWER * effect / 100));
  return hold ? k : 1 / k;
}
/** Astendaja on valitud katselahingutega avamaal: kaevikus jagu peab vastu ülekaalule, mis on seatust väiksem, ja kaotab seatud ülekaalule. */
const POWER = 3;
const clamp = (k: number) => Math.max(1 / 4, Math.min(4, k));

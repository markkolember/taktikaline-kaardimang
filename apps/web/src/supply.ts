/**
 * KIHT: FRONTEND. Laskemoona kulu ja päevavarud (DOS) lahingu ajal: vasaku menüü osa D3.9 ning read valitud üksuse andmetes.
 * Kulu ja varu arvutab mängumootor (sim.ts useAmmo, applyDamage), päevanormi annab relvastuse tabel (arms.ts, R1); siin on ainult näitamine.
 */
import { UNITS, armsOf, loadOf, type Scenario, type UnitView } from '@tkm/engine';
import { lang, t } from './i18n';

type Esc = (s: unknown) => string;
/** Sellest vähem laskemoona (%): üksus on nimekirjas märgitud ja kaardil on märgi all hoiatus. */
export const AMMO_LOW = 30;

export interface Supply {
  /** Kaudtulel laskud, otsetulel minutid tuld. */
  rounds: boolean;
  have: number; load: number; used: number;
  /** Samad kogused päevanormides ja päevavarud, mis on veel laos. */
  haveDos: number; usedDos: number; stock: number;
  low: boolean;
}
export function supplyOf(sc: Pick<Scenario, 'arms'>, u: Pick<UnitView, 'type' | 'ammo' | 'used' | 'dos10'>): Supply {
  const load = loadOf(u.type), arms = armsOf(sc, u.type), have = ((u.ammo ?? 0) / 100) * load, used = ((u.used ?? 0) / 100) * load;
  return { rounds: UNITS[u.type].indirect, have, load, used, haveDos: have / arms.norm, usedDos: used / arms.norm, stock: (u.dos10 ?? arms.dos * 10) / 10, low: (u.ammo ?? 0) <= AMMO_LOW };
}

const num = (v: number, digits = 1) => v.toLocaleString(lang() === 'en' ? 'en' : 'et', { maximumFractionDigits: digits });
/** Laskude arv on täisarv, minutid kümnendiku täpsusega. */
const amount = (s: Supply, v: number) => num(v, s.rounds ? 0 : 1);
const unitOf = (s: Supply) => t(s.rounds ? 'supRounds' : 'supMin');

export const supplyLines = (s: Supply): string[] => [
  `${t('supHave')}: ${amount(s, s.have)}/${amount(s, s.load)} ${unitOf(s)} (${num(s.haveDos)} DOS)`,
  `${t('supUsed')}: ${amount(s, s.used)} ${unitOf(s)} (${num(s.usedDos)} DOS)`,
  `${t('supStock')}: ${s.stock > 0 ? `${num(s.stock)} DOS` : t('supNone')}`,
];
/** Hoiatus märgi all kaardil. */
export const ammoNote = (ammo: number | undefined) => (ammo !== undefined && ammo <= AMMO_LOW ? ` · ${t('supShort')} ${Math.round(ammo)}%` : '');

/** Lühike seis suletud menüü pealkirja all: kui palju on kulunud ja mitmel üksusel hakkab otsa saama. */
export function supplyNote(sc: Pick<Scenario, 'arms'>, units: UnitView[]): string {
  const all = units.map((u) => supplyOf(sc, u)), low = all.filter((s) => s.low).length;
  return all.length ? `${t('supUsed')} ${num(all.reduce((n, s) => n + s.usedDos, 0))} DOS${low ? ` · ${t('supLowN').replace('{n}', String(low))}` : ''}` : '';
}

/** Nimekiri: kõige vähema laskemoonaga üksus on ees. Klõps valib üksuse nagu nimekirjas „Minu üksused“. */
export function supplyHtml(sc: Pick<Scenario, 'arms'>, units: UnitView[], esc: Esc): string {
  if (!units.length) return `<p class="small">${esc(t('nothingCommand'))}</p>`;
  const list = [...units].sort((a, b) => (a.ammo ?? 0) - (b.ammo ?? 0));
  return `<p class="small">${esc(t('supHelp'))}</p><div class="units supply">${list.map((u) => {
    const s = supplyOf(sc, u);
    return `<button data-u="${esc(u.id)}" class="${s.low ? 'low' : ''}"><span class="u"><b>${esc(u.name)}</b>${supplyLines(s).map((x) => `<small>${esc(x)}</small>`).join('')}<span class="bars"><i class="am" style="width:${u.ammo ?? 0}%"></i></span></span></button>`;
  }).join('')}</div>`;
}

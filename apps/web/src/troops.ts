import { MISSION_KINDS, ORG_KINDS, chain, crewOf, partSlots, type MissionKind, type OrgKind, type OrgNode, type Side } from '@tkm/engine';
import { kindName } from './rood';
import { t, type Key } from './i18n';

/**
 * Vasaku menüü osa „Struktuur ja missioon“: paremal muudetud struktuuri kasutamine. Mängija valib taseme
 * (brigaadist lahingpaarini), sellelt tasemelt üksuse ja annab sellele missiooni, mille sihtkoht näidatakse kaardil.
 * Siin on ainult loendi koostamine ja vorm, valiku ja käsud ühendab main.ts.
 */
export type TroopLevel = Exclude<OrgKind, 'pos'> | 'pair';
export const TROOP_LEVELS: TroopLevel[] = [...ORG_KINDS.filter((k): k is Exclude<OrgKind, 'pos'> => k !== 'pos'), 'pair'];

/** Üksus kaardil. `slots` on võitlejad koosseisus; puudub, kui üksust ei saa osadeks jagada (masin, miinipilduja). */
export interface TroopUnit { id: string; root: string; name: string; org?: string; slots?: number[] }
/** Üks valik loendis: mitu kaardil olevat üksust või ühe jao osa (`slots`). */
export interface Troop { key: string; name: string; sub: string; units: string[]; slots?: number[] }

// --- Loend: millised üksused antud tasemel on ---

export function troopsAt(org: OrgNode[], level: TroopLevel, units: TroopUnit[]): Troop[] {
  const by = new Map(org.map((n) => [n.id, n]));
  if (level === 'half' || level === 'pair') {
    return units.flatMap((u) => {
      if (!u.slots) return [];
      const crew = crewOf(org, u.org), size = level === 'half' ? 4 : 2, parts = partSlots(org, u.org, u.slots, size);
      return parts.map((s, i): Troop => {
        const half = size === 4 ? by.get(crew[s[0]]?.parent ?? '') : undefined;
        return {
          key: `${u.root}:${s.join('.')}`, units: [u.id], ...(s.length < u.slots!.length ? { slots: s } : {}),
          name: parts.length === 1 && u.id !== u.root ? u.name : `${u.name} · ${half?.kind === 'half' ? half.name : `${t(level === 'half' ? 'tl_half' : 'tl_pair')} ${i + 1}`}`,
          sub: s.map((k) => crew[k]?.name ?? `${k + 1}`).join(', '),
        };
      });
    });
  }
  const out = new Map<string, Troop>();
  for (const u of units) {
    // jao tasemel on iga kaardil olev üksus omaette, selle eraldunud osad koos
    const up = chain(org, u.org).map((id) => by.get(id)!), node = up.find((n) => n.kind === level);
    if (level !== 'sqd' && !node) continue;
    const key = level === 'sqd' ? u.root : node!.id;
    const x = out.get(key) ?? { key, name: level === 'sqd' ? u.name : node!.name, sub: up.filter((n) => n !== node && ORG_KINDS.indexOf(n.kind) < ORG_KINDS.indexOf(level as OrgKind)).map((n) => n.name).join(' · '), units: [] };
    x.units.push(u.id);
    out.set(key, x);
  }
  return [...out.values()];
}

// --- Vorm: tase, üksused ja missioonid ---

export interface TroopsView {
  level: TroopLevel;
  units: TroopUnit[];
  /** Valitud üksused ja jao osa. */
  sel: Set<string>;
  slots?: number[];
  /** Missioon, millele oodatakse kaardil sihtkohta, ja valitud üksuste praegune missioon. */
  aim: MissionKind | null;
  now?: MissionKind;
  /** Plaanis ei saa jagu osadeks jagada. */
  plan: boolean;
  can: boolean;
  /** Kelle üksusi juhitakse: vastase tasemete nimed on teised. */
  side: Side;
}

const same = (a?: number[], b?: number[]) => (a ?? []).join() === (b ?? []).join();

export function troopsHtml(org: OrgNode[], v: TroopsView, esc: (s: unknown) => string): string {
  const list = v.plan && (v.level === 'half' || v.level === 'pair') ? [] : troopsAt(org, v.level, v.units);
  const on = (x: Troop) => x.units.length > 0 && x.units.length === v.sel.size && x.units.every((id) => v.sel.has(id)) && same(x.slots, v.slots);
  const levels = TROOP_LEVELS.map((l) => {
    const small = l === 'half' || l === 'pair', none = small ? v.plan || !v.units.some((u) => u.slots) : !troopsAt(org, l, v.units).length;
    return `<button data-trl="${l}" class="${v.level === l ? 'on' : ''}" ${none && v.level !== l ? 'disabled' : ''}>${esc(l === 'pair' ? t('tl_pair') : kindName(l, v.side))}</button>`;
  }).join('');
  const help = !v.sel.size ? t('trPickUnit') : v.aim ? t('trAim').replace('{m}', t(`ms_${v.aim}`).toLowerCase()) : v.now ? t(`msH_${v.now}`) : t('trPickMission');
  return `<h4>${esc(t('trLevel'))}</h4><div class="chips">${levels}</div>
    ${v.plan ? `<p class="small">${esc(t('trPlan'))}</p>` : v.level === 'pair' ? `<p class="small">${esc(t('trPairs'))}</p>` : ''}
    <div class="units troops">${list.map((x) => `<button data-tr="${esc(x.key)}" class="${on(x) ? 'on' : ''}"><span class="u"><b>${esc(x.name)}</b><small>${esc([x.sub, x.units.length > 1 ? `×${x.units.length}` : ''].filter(Boolean).join(' · '))}</small></span></button>`).join('')
      || `<p class="small">${esc(t('trNone'))}</p>`}</div>
    <h4>${esc(t('mission'))}</h4><div class="chips">${MISSION_KINDS.map((m) => `<button data-ms="${m}" title="${esc(t(`msH_${m}`))}" class="${(v.aim ?? v.now) === m ? 'on' : ''}" ${v.sel.size && v.can ? '' : 'disabled'}>${esc(t(`ms_${m}`))}</button>`).join('')}</div>
    <p class="small">${esc(help)}</p>${v.plan && v.now ? `<button data-ms="">${esc(t('trClear'))}</button>` : ''}`;
}

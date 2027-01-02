import type { GameEvent, Side, SideView } from '@tkm/engine';
import { reportText } from './reports';
import { t, type Key } from './i18n';

/**
 * KIHT: FRONTEND. ENDEX: mängu lõpu lühikokkuvõte. Kõik tuleb sellest, mida server vaatajale saatis (tema vaade ja tema ettekanded),
 * nii et kokkuvõte ei näita rohkem, kui mängija pärast mängu näha tohib.
 */
type Esc = (s: unknown) => string;
/** Nii mitu ettekannet hoitakse korraga mälus. */
const KEEP = 400;
const TURNING: GameEvent['code'][] = ['captured', 'lost', 'killed'];

/** Pöördepunktid: esimene kontakt, võetud eesmärgid ja hävinud üksused. Kes näeb mõlemat poolt, saab iga hävimise ühe korra. */
export function turningPoints(list: GameEvent[], all: boolean): GameEvent[] {
  const first = list.find((e) => e.code === 'contact');
  return list.filter((e) => e === first || (TURNING.includes(e.code) && !(all && e.code === 'killed')))
    // eesmärgi võtmisest saavad teate mõlemad pooled
    .filter((e, i, l) => e.code !== 'captured' || l.findIndex((x) => x.code === 'captured' && x.t === e.t && x.p.name === e.p.name) === i);
}
/** Vanemad ettekanded lähevad mälust välja, aga pöördepunktid jäävad kokkuvõtte jaoks alles. */
export function trimReports(list: GameEvent[]): GameEvent[] {
  if (list.length <= KEEP) return list;
  const cut = list.length - KEEP, key = new Set(turningPoints(list, false));
  return list.filter((e, i) => i >= cut || key.has(e));
}

/** Lõpuakna sisu: tulemus, kestus, punktid ja kaotused, pöördepunktid. */
export function overHtml(v: SideView, admin: boolean, reports: GameEvent[], clock: (sec: number) => string, esc: Esc): string {
  const o = v.over!, m = v.summary, name = (s: Side) => t(s === 'b' ? 'sideB' : 'sideR');
  // ainult admini rollil pole oma poolt, kelle võitu näidata
  const title = admin ? (o.winner ? name(o.winner) : t('draw')) : o.winner === v.side ? t('win') : o.winner ? t('lose') : t('draw');
  const row = (k: Key, f: (x: NonNullable<typeof m>['b']) => string) => (m ? `<tr><th>${esc(t(k))}</th><td>${f(m.b)}</td><td>${f(m.r)}</td></tr>` : '');
  const long = Math.floor(v.t / 60), keys = turningPoints(reports, !!v.all);
  return `<h2>${esc(title)}</h2><p>${esc(t(`over_${o.reason}`))}</p>
    <p class="long">${esc(t('hudElapsed'))} <b>${long >= 60 ? `${Math.floor(long / 60)} h ` : ''}${long % 60} min</b> (${clock(0)}–${clock(v.t)})</p>
    ${m ? `<table class="sum"><tr><td></td><td class="b">${esc(name('b'))}</td><td class="r">${esc(name('r'))}</td></tr>
      ${row('score', (x) => String(x.score))}${row('unitsLost', (x) => `${x.unitsLost}/${x.units}`)}${row('menLost', (x) => `${x.menLost}/${x.men}`)}</table>` : ''}
    <h3>${esc(t('endexKeys'))}</h3>${keys.length ? `<ul class="keys">${keys.map((e) => `<li><time>${clock(e.t)}</time> ${v.all && e.to ? `<b class="s-${e.to}">${esc(name(e.to))}:</b> ` : ''}${esc(reportText(e))}</li>`).join('')}</ul>` : `<p class="small">${esc(t('endexNone'))}</p>`}`;
}

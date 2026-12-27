/**
 * KIHT: FRONTEND. Koha ja aadressi otsing kaardi paremas ülanurgas, kihtide nupust vasakul.
 * Küsib Maa- ja Ruumiameti avalikust aadressiotsingust (In-ADS), mis leiab aadressid, asulad ja talud ning
 * parameetriga knr=1 ka kohanimeregistri kohad (mäed, järved, metsad).
 * Teenusele läheb ainult otsingutekst ja alles siis, kui kasutaja vajutab „Otsi“.
 */
import maplibregl, { type IControl, type Map as MLMap } from 'maplibre-gl';
import { t } from './i18n';
import { info } from './help';

const URL_BASE = 'https://inaadress.maaamet.ee/inaadress/gazetteer';
/** Vasteid kummastki plokist (aadressid ja kohanimed): sama nimega mägesid võib olla üle kümne. */
const MAX_RESULTS = 30, TIMEOUT_MS = 10_000;
/** Leitud koha ümber näidatava ala külg meetrites (Markko soov: 10 × 10 km). */
const VIEW_M = 10_000;
const M_PER_DEG = 111_320;

export interface Place { name: string; lng: number; lat: number }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 11.5L21 21" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

/** Teenuse kirje: aadressil (addresses) on koordinaadid tekstina, kohanimel (knrs) arvuna. */
type Row = Record<string, unknown>;
const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.filter((r) => r && typeof r === 'object') : []);

/** Kohanimi samas järjestuses nagu aadress: „Munamägi (mägi), Kiviloo küla, Raasiku vald, Harju maakond“. */
function knrName(r: Row): string {
  const near = [...new Set(String(r.esindusaadress ?? '').split(', ').filter(Boolean).reverse())];
  return r.avalik_nimi ? [`${r.avalik_nimi}${r.tyyp_nimi ? ` (${r.tyyp_nimi})` : ''}`, ...near].join(', ') : '';
}

/**
 * Teenuse vastusest kohad. Täpselt otsitud nimega loodusobjektid (mägi, järv) on ees, siis aadressid, siis muud kohanimed.
 * Kirje, millel nime või koordinaati ei ole, ja korduv kirje jäävad välja. Vasteta plokk puudub vastusest täielikult.
 */
export function parsePlaces(data: unknown, text: string): Place[] {
  const d = (data ?? {}) as { addresses?: unknown; knrs?: unknown }, want = text.trim().toLocaleLowerCase('et');
  const place = (r: Row, name: unknown): Place => ({ name: String(name || '').trim(), lng: parseFloat(String(r.viitepunkt_l)), lat: parseFloat(String(r.viitepunkt_b)) });
  const first: Place[] = [], rest: Place[] = [];
  for (const r of rows(d.knrs)) (r.tyyp_grupp === 'loodus' && String(r.avalik_nimi).toLocaleLowerCase('et') === want ? first : rest).push(place(r, knrName(r)));
  const seen = new Set<string>();
  return [...first, ...rows(d.addresses).map((r) => place(r, r.ipikkaadress || r.pikkaadress)), ...rest].filter((p) => {
    const key = `${p.name}|${p.lng}|${p.lat}`;
    if (!p.name || !(Math.abs(p.lng) <= 180) || !(Math.abs(p.lat) <= 85) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function findPlaces(text: string, signal: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ address: text, results: String(MAX_RESULTS), knr: '1' });
  const r = await fetch(`${URL_BASE}?${q}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parsePlaces(await r.json(), text);
}

export class PlaceSearch implements IControl {
  private map!: MLMap;
  private box = document.createElement('div');
  private btn = document.createElement('button');
  private pop = document.createElement('div');
  private open = false;
  private text = '';
  private found: Place[] = [];
  /** Teade loendi kohal: otsin, ei leitud või viga. */
  private note = '';
  private shown: Place | null = null;
  private marker: maplibregl.Marker | null = null;
  private busy: AbortController | null = null;

  onAdd(map: MLMap) {
    this.map = map;
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group layerpick placefind';
    this.btn.type = 'button';
    this.btn.innerHTML = ICON;
    this.btn.title = t('placeBtn');
    this.btn.setAttribute('aria-label', t('placeBtn'));
    this.btn.onclick = () => this.toggle(!this.open);
    this.pop.className = 'layerpop';
    this.box.append(this.btn, this.pop);
    // klahvid otsingu sees ei tohi käivitada kaardi ega mängu kiirkäske
    this.box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.toggle(false); this.btn.focus(); } });
    // klõps mujal sulgeb akna, tähis jääb kaardile
    document.addEventListener('pointerdown', (e) => { if (this.open && !this.box.contains(e.target as Node)) this.toggle(false); });
    this.render();
    return this.box;
  }
  onRemove() { this.busy?.abort(); this.clear(); this.box.remove(); }

  private toggle(on: boolean) {
    this.open = on;
    this.render();
    if (on) this.pop.querySelector<HTMLInputElement>('#placeQ')!.select();
  }

  private render() {
    this.pop.hidden = !this.open;
    this.btn.classList.toggle('on', this.open);
    if (!this.open) return;
    this.pop.innerHTML = `<b>${esc(t('placeBtn'))}${info('place')}</b>
      <form><input id="placeQ" type="search" enterkeyhint="search" autocomplete="off" maxlength="200" placeholder="${esc(t('placePh'))}" aria-label="${esc(t('placePh'))}" value="${esc(this.text)}"><button>${esc(t('placeGo'))}</button></form>
      <small role="status">${esc(this.note)}</small>
      ${this.found.map((p, i) => `<button type="button" class="hit${p === this.shown ? ' on' : ''}" data-hit="${i}">${esc(p.name)}</button>`).join('')}
      ${this.marker ? `<button type="button" data-unmark>${esc(t('placeClear'))}</button>` : ''}`;
    const inp = this.pop.querySelector<HTMLInputElement>('#placeQ')!;
    inp.oninput = () => { this.text = inp.value; };
    this.pop.querySelector('form')!.onsubmit = (e) => { e.preventDefault(); void this.search(); };
    this.pop.querySelectorAll<HTMLElement>('[data-hit]').forEach((b) => (b.onclick = () => this.show(this.found[+b.dataset.hit!])));
    const un = this.pop.querySelector<HTMLElement>('[data-unmark]');
    if (un) un.onclick = () => { this.clear(); this.render(); };
  }

  private async search() {
    const text = this.text.trim();
    if (!text) return;
    // uus otsing katkestab eelmise, et hilinenud vastus ei kirjutaks uut üle
    this.busy?.abort();
    const ctl = this.busy = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    this.found = []; this.note = t('placeWait'); this.render();
    try {
      const found = await findPlaces(text, ctl.signal);
      if (ctl !== this.busy) return;
      this.found = found; this.note = found.length ? '' : t('placeNone');
    } catch {
      if (ctl !== this.busy) return;
      this.note = t('placeFail');
    } finally { clearTimeout(timer); }
    // ainus vaste avatakse kohe, mitme korral valib kasutaja
    if (this.found.length === 1) this.show(this.found[0]); else this.render();
  }

  /** Tähistab koha, toob selle ekraani keskele ja suumib nii, et näha on vähemalt 10 × 10 km. */
  private show(p: Place) {
    this.clear();
    const el = document.createElement('div'), name = document.createElement('span');
    el.className = 'placemark';
    name.textContent = p.name.split(',')[0];
    el.append(name);
    this.marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(this.map);
    this.shown = p;
    const dLat = VIEW_M / 2 / M_PER_DEG, dLng = dLat / Math.cos((p.lat * Math.PI) / 180);
    // alumised ribad võivad olla kaardi kõrgust muutnud: ilma uue mõõtmiseta jääks koht keskelt kõrvale
    this.map.resize();
    this.map.fitBounds([[p.lng - dLng, p.lat - dLat], [p.lng + dLng, p.lat + dLat]], { padding: 0, bearing: this.map.getBearing(), duration: 800 });
    // aken sulgub, et koht jääks näha; vasted on nupu taga alles
    this.toggle(false);
  }

  private clear() { this.marker?.remove(); this.marker = null; this.shown = null; }
}

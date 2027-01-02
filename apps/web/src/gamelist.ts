import { t } from './i18n';
import type { MiniData } from './mapview';

/**
 * Mängude nimekiri: vasakul lühikesed read (järjestus, märkimine ja mitme kustutamine korraga), kõrval valitud mängu eelvaade koos
 * nuppudega. Mängu ennast eelvaade ei ava. Kitsal ekraanil avaneb eelvaade valitud rea all. Sisu ja tegevused annab main.ts.
 */
type Esc = (s: unknown) => string;
export type GameSort = 'new' | 'old' | 'name';
export interface GameRow { key: string; name: string; at: number; /** Lühike lisateave nime all (HTML). */ note: string; /** Kas kasutaja tohib selle kustutada. */ del: boolean }
export interface GameListOpts<T extends GameRow> {
  rows: T[]; esc: Esc;
  /** Eelvaate tekst ja nupud (HTML) ning nende sidumine. */
  detail: (row: T) => string; bind: (pane: HTMLElement, row: T) => void;
  preview: (row: T) => Promise<MiniData & { note?: string }>;
  /** Küsib üle ja kustutab; nimekirja uuesti avamine on kutsuja teha. */
  remove: (rows: T[]) => void;
  map: (box: HTMLElement) => { show(d: MiniData): void; remove(): void };
  /** Viimati valitud rida, et pärast muudatust jääks sama mäng valituks. */
  picked?: string; onPick: (key: string) => void;
}

const SORT = 'tkm-gsort';
const SORTS: GameSort[] = ['new', 'old', 'name'];
function loadSort(): GameSort { try { const s = localStorage.getItem(SORT) as GameSort; return SORTS.includes(s) ? s : 'new'; } catch { return 'new'; } }
export function sortGames<T extends { name: string; at: number }>(rows: T[], by: GameSort): T[] {
  return [...rows].sort((a, b) => (by === 'name' ? a.name.localeCompare(b.name, 'et', { numeric: true }) || b.at - a.at : by === 'old' ? a.at - b.at : b.at - a.at));
}

/** Joonistab nimekirja kasti `box` sisse. Dialoogi sulgemisel tuleb kutsuda tagastatud funktsioon. */
export function gameList<T extends GameRow>(box: HTMLElement, o: GameListOpts<T>): () => void {
  const { esc } = o, marked = new Set<string>(), narrow = matchMedia('(max-width: 760px)'), pane = document.createElement('div');
  let sort = loadSort(), now = o.rows.some((r) => r.key === o.picked) ? o.picked! : '', turn = 0, mini: ReturnType<typeof o.map> | null = null;
  pane.className = 'gl-pane';
  pane.innerHTML = '<div class="gl-map"><div class="gl-mini"></div><p class="small"></p></div><div class="gl-info"></div>';
  const mapBox = pane.querySelector<HTMLElement>('.gl-mini')!, note = pane.querySelector<HTMLElement>('.gl-map p')!, canDel = o.rows.filter((r) => r.del);

  const place = () => {
    const list = box.querySelector('.gl-list')!, row = [...list.children].find((x) => (x as HTMLElement).dataset.k === now);
    if (narrow.matches && row) row.after(pane); else box.querySelector('.gl')!.append(pane);
    pane.hidden = !now;
  };
  const count = () => {
    const b = box.querySelector<HTMLButtonElement>('[data-gldel]'), all = box.querySelector<HTMLInputElement>('[data-glall]');
    if (b) { b.disabled = !marked.size; b.textContent = t('glDel').replace('{n}', String(marked.size)); }
    if (all) { all.checked = marked.size > 0 && marked.size === canDel.length; all.indeterminate = marked.size > 0 && !all.checked; }
  };
  const pick = async (key: string) => {
    now = key; o.onPick(key);
    for (const x of box.querySelectorAll<HTMLElement>('.gl-row')) { x.classList.toggle('on', x.dataset.k === key); x.querySelector('.gl-pick')!.setAttribute('aria-pressed', String(x.dataset.k === key)); }
    const row = o.rows.find((r) => r.key === key)!, mine = ++turn, info = pane.querySelector<HTMLElement>('.gl-info')!;
    place();
    info.innerHTML = o.detail(row); o.bind(info, row);
    mapBox.hidden = true; note.textContent = t('glLoad');
    try {
      const d = await o.preview(row);
      if (mine !== turn || !box.isConnected) return;
      mapBox.hidden = false; note.textContent = d.note ?? '';
      try { (mini ??= o.map(mapBox)).show(d); } catch { mapBox.hidden = true; }
    } catch (e) { if (mine === turn) note.textContent = (e as Error).message; }
  };
  const rows = () => {
    const list = box.querySelector<HTMLElement>('.gl-list')!;
    pane.remove();
    list.innerHTML = sortGames(o.rows, sort).map((r) => `<div class="gl-row${r.key === now ? ' on' : ''}" data-k="${esc(r.key)}">${canDel.length ? `<input type="checkbox" data-glk aria-label="${esc(t('glMark').replace('{n}', r.name))}" ${r.del ? '' : `disabled title="${esc(t('glNoDel'))}"`} ${marked.has(r.key) ? 'checked' : ''}>` : ''}<button class="gl-pick" aria-pressed="${r.key === now}"><b>${esc(r.name)}</b><span class="small">${r.note}</span></button></div>`).join('');
    for (const x of list.querySelectorAll<HTMLElement>('.gl-row')) {
      const k = x.dataset.k!;
      x.querySelector<HTMLElement>('.gl-pick')!.onclick = () => void pick(k);
      const c = x.querySelector<HTMLInputElement>('[data-glk]');
      if (c) c.onchange = () => { if (c.checked) marked.add(k); else marked.delete(k); count(); };
    }
    place();
  };
  box.innerHTML = `<div class="gl-tools"><label>${esc(t('ngSort'))} <select data-glsort>${SORTS.map((s) => `<option value="${s}" ${s === sort ? 'selected' : ''}>${esc(t(`gl_${s}`))}</option>`).join('')}</select></label>
    ${canDel.length ? `<label class="chk"><input type="checkbox" data-glall>${esc(t('glAll'))}</label><button data-gldel></button>` : ''}</div><div class="gl"><div class="gl-list"></div></div>`;
  box.querySelector<HTMLSelectElement>('[data-glsort]')!.onchange = (e) => { sort = (e.target as HTMLSelectElement).value as GameSort; try { localStorage.setItem(SORT, sort); } catch { /* */ } rows(); };
  const all = box.querySelector<HTMLInputElement>('[data-glall]');
  if (all) all.onchange = () => { marked.clear(); if (all.checked) for (const r of canDel) marked.add(r.key); rows(); count(); };
  box.querySelector<HTMLElement>('[data-gldel]')?.addEventListener('click', () => o.remove(o.rows.filter((r) => marked.has(r.key))));
  rows(); count();
  narrow.addEventListener('change', place);
  // arvutis on esimene mäng kohe eelvaates, telefonis lükkaks see nimekirja alla
  const first = now || (narrow.matches ? '' : sortGames(o.rows, sort)[0]?.key);
  if (first) void pick(first);
  return () => { turn++; narrow.removeEventListener('change', place); mini?.remove(); };
}

// KIHT: VEEBIÄPP. Admini vaade „VA õpitu“: mida arvuti on varasematest mängudest õppinud, fail arhiivi jaoks ja kustutamine.
import { COURSE_TEXT, type courseValues } from '@tkm/engine';
import { api, errText } from './account';
import { esc } from './orderbook';
import { t } from './i18n';

type Values = ReturnType<typeof courseValues>;
export interface LearnedInfo { on: boolean; games: number; take: Values; hold: Values }

const table = (title: string, v: Values) => (!v.games && !v.players.length ? '' : `<h4>${esc(title)}</h4>
  <table class="users lrn"><tr><th>${esc(t('lrnCourse'))}</th><th>${esc(t('lrnCount'))}</th><th>${esc(t('lrnVal'))}</th></tr>
  ${v.values.map((x) => `<tr><td>${esc(COURSE_TEXT[x.course].name)}</td><td>${x.games}</td><td>${x.games ? String(Math.round(x.value * 100)).replace('-', '−') : '–'}</td></tr>`).join('')}</table>
  ${v.players.length ? `<p class="small">${esc(t('lrnFoe'))}: ${v.players.map((p) => `${esc(COURSE_TEXT[p.course].name)} ${Math.round(p.share * 100)}%`).join(', ')}.</p>` : ''}`);

export function learnedHtml(x?: LearnedInfo): string {
  if (!x) return '';
  return `<label><input type="checkbox" id="lrnOn" ${x.on ? 'checked' : ''}> ${esc(t('lrnOn'))}</label>
    <p class="small">${esc(x.games ? t('lrnGames').replace('{n}', String(x.games)) : t('lrnNone'))}</p>
    ${table(t('lrnTake'), x.take)}${table(t('lrnHold'), x.hold)}
    <p class="small">${esc(t('lrnHelp'))}</p>
    <div class="row"><button type="button" id="lrnSave" ${x.games ? '' : 'disabled'}>${esc(t('lrnSave'))}</button><button type="button" id="lrnLoad">${esc(t('lrnLoad'))}</button></div>
    <input type="file" id="lrnFile" accept=".json,application/json" hidden>
    <p class="small">${esc(t('lrnFileHelp'))}</p>
    ${x.games ? `<button type="button" id="lrnForget" class="danger">${esc(t('lrnForget'))}</button>` : ''}`;
}

/** `done` saab uue ülevaate (kui see muutus) ja teate. */
export function bindLearned(done: (x: LearnedInfo | null, msg: string) => void) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const on = $<HTMLInputElement>('lrnOn'), file = $<HTMLInputElement>('lrnFile'), forget = $('lrnForget');
  if (!on || !file) return;
  const run = async (f: () => Promise<[LearnedInfo | null, string]>) => { try { done(...(await f())); } catch (e) { done(null, e instanceof SyntaxError ? t('err_badLearned') : errText(e)); } };
  on.onchange = () => run(async () => [await api<LearnedInfo>('/api/admin/learned', { on: on.checked }), '']);
  $('lrnSave')!.onclick = () => run(async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(await api('/api/admin/learned/file'))], { type: 'application/json' }));
    a.download = 'va-opitu.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return [null, ''];
  });
  $('lrnLoad')!.onclick = () => file.click();
  file.onchange = () => run(async () => {
    const f = file.files?.[0];
    if (!f) return [null, ''];
    const x = await api<LearnedInfo & { added: number }>('/api/admin/learned/file', JSON.parse(await f.text()));
    return [x, t('lrnAdded').replace('{n}', String(x.added))];
  });
  // kaheastmeline kinnitus
  if (forget) forget.onclick = () => {
    if (!forget.dataset.sure) { forget.dataset.sure = '1'; forget.textContent = t('deleteSure'); return; }
    void run(async () => [await api<LearnedInfo>('/api/admin/learned/forget', {}), t('lrnGone')]);
  };
}

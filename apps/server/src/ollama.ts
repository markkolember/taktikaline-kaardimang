import { COURSES, COURSE_TEXT, UNITS, situation, type CourseId, type Scenario, type Side } from '@tkm/engine';

/**
 * Valikuline vastase ülem: serveris endas töötav Ollama valib lahinguks ühe valmis tegevusvariandi ja põhjendab seda.
 * Andmeid ei saadeta kuhugi mujale. Kui mudel ei vasta või vastab valesti, jääb kehtima reeglite valik.
 */

// --- Mudelile antav olukord: ainult see, mida see pool ise teab ---

/** Vastaspoole üksusi, plaani ja käsku siia ei panda. */
export function redPrompt(sc: Scenario, side: Side): string {
  const s = situation(sc, side), own = sc.units.filter((u) => u.side === side);
  const count = new Map<string, number>();
  for (const u of own) count.set(UNITS[u.type].role, (count.get(UNITS[u.type].role) ?? 0) + 1);
  const ROLE: Record<string, string> = { inf: 'jalaväeüksust', afv: 'soomukit', truck: 'veokit', rec: 'luureüksust', mor: 'kaudtuleüksust', spg: 'iseliikuvat kaudtulerelva', boat: 'kaatrit' };
  const briefs = [sc.briefs?.[side === 'r' ? 'ar' : 'ab'], sc.briefs?.[side]];
  const text = (k: 'mission' | 'enemy' | 'intent') => briefs.map((b) => b?.text?.[k]).filter(Boolean).join(' ').slice(0, 400);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const level = { easy: 'kerge', normal: 'keskmine', hard: 'raske' }[sc.aiLevel ?? 'normal'];
  return [
    'Oled õppemängu vastase ülem. Vali lahinguks üks tegevusvariant ja põhjenda seda ühe või kahe lühikese eestikeelse lausega.',
    `Sinu jõud: ${[...count].map(([r, n]) => `${n} ${ROLE[r] ?? r}`).join(', ')}.`,
    s.goal ? `Lähim eesmärk on ${Math.round(s.dist)} m kaugusel${s.holding ? ' ja sa hoiad seda juba' : ''}.` : 'Eesmärke ei ole.',
    s.goal && !s.holding ? `Varje lähenemisteel: otse ${pct(s.cover.attack)}, vasakult ${pct(s.cover.flank_left)}, paremalt ${pct(s.cover.flank_right)}.` : '',
    text('mission') && `Sinu ülesanne: ${text('mission')}`,
    text('intent') && `Ülema kavatsus: ${text('intent')}`,
    text('enemy') && `Mida vastasest tead: ${text('enemy')}`,
    `Mängu raskusaste: ${level}.`,
    'Variandid:',
    ...COURSES.map((c) => `- ${c}: ${COURSE_TEXT[c].name}. ${COURSE_TEXT[c].text}`),
    'Vasta ainult JSON-ina: {"coa": "<variandi tunnus>", "why": "<põhjendus>"}',
  ].filter(Boolean).join('\n');
}

// --- Ühendus Ollamaga ---

export interface OllamaOptions { url?: string; timeoutMs?: number }
export interface Choice { coa: CourseId; why: string }

export function parseChoice(raw: string): Choice | null {
  try {
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    return COURSES.includes(j.coa) ? { coa: j.coa, why: String(j.why ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) } : null;
  } catch { return null; }
}

export class Ollama {
  private url: string;
  private timeoutMs: number;
  /** Päringud käivad ükshaaval, et mudel ei võtaks mänguserverilt liiga palju jõudlust. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(o: OllamaOptions = {}) {
    this.url = (o.url ?? process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
    this.timeoutMs = o.timeoutMs ?? 6 * 60_000;
  }

  /** Paigaldatud mudelid; null, kui Ollama ei vasta. */
  async models(): Promise<string[] | null> {
    try {
      const r = await fetch(`${this.url}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json() as { models?: { name?: unknown }[] };
      return r.ok ? (j.models ?? []).map((m) => String(m.name)).filter(Boolean).sort() : null;
    } catch { return null; }
  }

  choose(model: string, prompt: string): Promise<Choice | null> {
    const run = this.queue.then(() => this.ask(model, prompt));
    this.queue = run;
    return run;
  }

  private async ask(model: string, prompt: string): Promise<Choice | null> {
    try {
      const r = await fetch(`${this.url}/api/chat`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({
          model, stream: false, keep_alive: '2m', messages: [{ role: 'user', content: prompt }],
          format: { type: 'object', properties: { coa: { type: 'string', enum: COURSES }, why: { type: 'string' } }, required: ['coa', 'why'] },
          // 4 lõime: mänguserver töötab samas masinas
          options: { num_thread: 4, num_predict: 250, temperature: 0.8 },
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const out = parseChoice(String(((await r.json()) as any).message?.content ?? ''));
      if (!out) console.error('Ollama vastus ei olnud kasutatav, vastase plaani valivad reeglid.');
      return out;
    } catch (e) {
      console.error('Ollama ei vastanud, vastase plaani valivad reeglid:', (e as Error).message);
      return null;
    }
  }
}

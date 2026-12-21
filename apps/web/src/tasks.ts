/**
 * Tegevuste tingmärgid (taktikalised ülesanded: screen, block, seize jne). Iga märk joonistatakse kahe klõpsuga:
 * A (algus või keskkoht) ja B (suund, ots või raadius). Kujud on antud koordinaatides, kus A = (0,0), B = (1,0)
 * ja y on A-B suunast vasakul, nii et need venivad ja pöörduvad koos kahe punktiga.
 * Uue tegevuse lisamiseks lisa kirje massiivi TASKS.
 */
export type P2 = [number, number];
export interface TaskShape {
  lines: P2[][];
  /** Katkendjoon. */
  dash?: boolean;
  /** Tähe või lühendi asukoht. */
  letterAt: P2;
}
export interface TaskDef { key: string; et: string; en: string; letter: string; shape: TaskShape }

const arrow = (from: P2, to: P2, size = 0.1): P2[] => {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const ux = (to[0] - from[0]) / d, uy = (to[1] - from[1]) / d;
  const back = (s: number): P2 => [to[0] - ux * size - uy * size * 0.6 * s, to[1] - uy * size + ux * size * 0.6 * s];
  return [back(1), to, back(-1)];
};
const arrowLine = (from: P2, to: P2, size?: number): P2[][] => [[from, to], arrow(from, to, size)];
/** Kaar keskpunktiga (cx, cy), nurgad kraadides. */
const arc = (cx: number, cy: number, r: number, a0: number, a1: number): P2[] => {
  const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 8));
  return Array.from({ length: n + 1 }, (_, i): P2 => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
};
/** Lühikesed kiired kaarel (r1 -> r2). */
const ticks = (r1: number, r2: number, a0: number, a1: number, n: number): P2[][] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / (n - 1)) * Math.PI) / 180;
    return [[Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(a) * r2, Math.sin(a) * r2]] as P2[];
  });
const circleArrow = (): P2[][] => { const a = arc(0, 0, 1, 20, 345); return [a, arrow(a[a.length - 3], a[a.length - 1], 0.22)]; };

/** Varjestus, julgestus ja katmine: täht keskel, mõlemale poole välgukujuline nool. */
const securityLine: TaskShape = {
  lines: [
    [[0.42, 0], [0.24, 0], [0.28, 0.06], [0, 0]], arrow([0.28, 0.06], [0, 0], 0.07),
    [[0.58, 0], [0.76, 0], [0.72, -0.06], [1, 0]], arrow([0.72, -0.06], [1, 0], 0.07),
  ],
  letterAt: [0.5, 0],
};
/** Kepikujuline nool (viivitamine, taandumine): tagasipööre algul, nool lõpus. */
const cane: TaskShape = { lines: [...arrowLine([0, 0], [1, 0]), arc(0, 0.12, 0.12, 270, 90)], letterAt: [0.45, 0] };
const cross = (dash = false): TaskShape => ({ lines: [[[0, 0.4], [1, -0.4]], [[0, -0.4], [1, 0.4]]], letterAt: [0.5, 0], dash });
const arms = (ends: P2[][]): TaskShape => ({ lines: [[[1, 0.35], [0, 0.35], [0, -0.35], [1, -0.35]], ...ends], letterAt: [0, 0] });

export const TASKS: TaskDef[] = [
  { key: 't_screen', et: 'Varjestamine (screen)', en: 'Screen', letter: 'S', shape: securityLine },
  { key: 't_guard', et: 'Julgestamine (guard)', en: 'Guard', letter: 'G', shape: securityLine },
  { key: 't_cover', et: 'Katmine (cover)', en: 'Cover', letter: 'C', shape: securityLine },
  { key: 't_block', et: 'Tõkestamine (block)', en: 'Block', letter: 'B', shape: { lines: [[[0, 0], [1, 0]], [[1, 0.5], [1, -0.5]]], letterAt: [0.5, 0] } },
  { key: 't_seize', et: 'Vallutamine (seize)', en: 'Seize', letter: 'S', shape: { lines: [arc(0, 0, 0.2, 0, 360), arc(0.6, -0.25, 0.47, 148, 32), arrow([0.93, 0.08], [1, 0], 0.1)], letterAt: [0.6, 0.22] } },
  { key: 't_secure', et: 'Kindlustamine (secure)', en: 'Secure', letter: 'S', shape: { lines: circleArrow(), letterAt: [-1, 0] } },
  { key: 't_occupy', et: 'Hõivamine (occupy)', en: 'Occupy', letter: 'O', shape: { lines: [arc(0, 0, 1, 20, 345), [[0.85, -0.4], [1.12, -0.12]], [[0.85, -0.12], [1.12, -0.4]]], letterAt: [-1, 0] } },
  { key: 't_retain', et: 'Hoidmine (retain)', en: 'Retain', letter: 'R', shape: { lines: [...circleArrow(), ...ticks(1, 1.18, 40, 320, 15)], letterAt: [-1, 0] } },
  { key: 't_isolate', et: 'Isoleerimine (isolate)', en: 'Isolate', letter: 'I', shape: { lines: [...circleArrow(), ...ticks(1, 0.82, 40, 320, 15)], letterAt: [-1, 0] } },
  { key: 't_contain', et: 'Ohjeldamine (contain)', en: 'Contain', letter: 'C', shape: { lines: [arc(0, 0, 1, -90, 90), ...ticks(1, 0.82, -80, 80, 11), ...arrowLine([2, 0], [1.05, 0], 0.18)], letterAt: [1.5, 0] } },
  { key: 't_fix', et: 'Sidumine (fix)', en: 'Fix', letter: 'F', shape: { lines: [[[0, 0], [0.4, 0], [0.45, 0.09], [0.52, -0.09], [0.59, 0.09], [0.66, -0.09], [0.71, 0], [1, 0]], arrow([0.7, 0], [1, 0])], letterAt: [0.2, 0] } },
  { key: 't_disrupt', et: 'Häirimine (disrupt)', en: 'Disrupt', letter: 'D', shape: { lines: [[[0.2, 0.35], [0.2, -0.35]], ...arrowLine([0.2, 0.35], [1, 0.35]), ...arrowLine([0, 0], [0.8, 0]), ...arrowLine([0.2, -0.35], [0.6, -0.35])], letterAt: [0.5, 0] } },
  { key: 't_canalize', et: 'Kanaliseerimine (canalize)', en: 'Canalize', letter: 'C', shape: arms([[[0.93, 0.45], [1.07, 0.25]], [[0.93, -0.45], [1.07, -0.25]]]) },
  { key: 't_breach', et: 'Tõkke läbimine (breach)', en: 'Breach', letter: 'B', shape: arms([[[1.07, 0.45], [0.93, 0.25]], [[1.07, -0.45], [0.93, -0.25]]]) },
  { key: 't_bypass', et: 'Möödumine (bypass)', en: 'Bypass', letter: 'B', shape: arms([arrow([0, 0.35], [1, 0.35]), arrow([0, -0.35], [1, -0.35])]) },
  { key: 't_clear', et: 'Puhastamine (clear)', en: 'Clear', letter: 'C', shape: { lines: [[[1, 0.45], [1, -0.45]], ...arrowLine([0, 0.35], [1, 0.35]), ...arrowLine([0, 0], [1, 0]), ...arrowLine([0, -0.35], [1, -0.35])], letterAt: [0.45, 0] } },
  { key: 't_penetrate', et: 'Läbimurre (penetrate)', en: 'Penetrate', letter: 'P', shape: { lines: [[[0.7, 0.4], [0.7, -0.4]], ...arrowLine([0, 0], [1, 0])], letterAt: [0.35, 0] } },
  { key: 't_turn', et: 'Kõrvalesuunamine (turn)', en: 'Turn', letter: 'T', shape: { lines: [arc(0, 1, 1, -90, 0), arrow([0.97, 0.75], [1, 1], 0.14)], letterAt: [0.71, 0.29] } },
  { key: 't_delay', et: 'Viivitamine (delay)', en: 'Delay', letter: 'D', shape: cane },
  { key: 't_withdraw', et: 'Taandumine (withdraw)', en: 'Withdraw', letter: 'W', shape: cane },
  { key: 't_retire', et: 'Tagasitõmbumine (retire)', en: 'Retire', letter: 'R', shape: cane },
  { key: 't_destroy', et: 'Hävitamine (destroy)', en: 'Destroy', letter: 'D', shape: cross() },
  { key: 't_neutralize', et: 'Neutraliseerimine (neutralize)', en: 'Neutralize', letter: 'N', shape: cross(true) },
  { key: 't_interdict', et: 'Tegevuse takistamine (interdict)', en: 'Interdict', letter: 'I', shape: { lines: [...arrowLine([0, 0.4], [1, -0.4]), ...arrowLine([0, -0.4], [1, 0.4])], letterAt: [0.5, 0] } },
  { key: 't_sbf', et: 'Tuletoetus (support by fire)', en: 'Support by fire', letter: 'SBF', shape: { lines: [[[0, 0.5], [0, -0.5]], [[0, 0.5], [-0.15, 0.65]], [[0, -0.5], [-0.15, -0.65]], ...arrowLine([0, 0.5], [1, 0.6]), ...arrowLine([0, -0.5], [1, -0.6])], letterAt: [-0.12, 0] } },
  { key: 't_abf', et: 'Tulerünnak (attack by fire)', en: 'Attack by fire', letter: 'ABF', shape: { lines: [[[0, 0.4], [0, -0.4]], [[0, 0.4], [-0.15, 0.55]], [[0, -0.4], [-0.15, -0.55]], ...arrowLine([0, 0], [1, 0])], letterAt: [-0.12, 0] } },
  { key: 't_catk', et: 'Vasturünnak (counterattack)', en: 'Counterattack', letter: 'CATK', shape: { lines: [[[0, 0.12], [0.75, 0.12], [0.75, 0.25], [1, 0], [0.75, -0.25], [0.75, -0.12], [0, -0.12]]], letterAt: [0.4, 0], dash: true } },
  { key: 't_ambush', et: 'Varitsus (ambush)', en: 'Ambush', letter: 'A', shape: { lines: [arc(-0.5, 0, 0.6, -60, 60), ...[-40, -20, 20, 40].map((a): P2[] => { const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [[-0.5 + 0.6 * c, 0.6 * s], [-0.65 + 0.6 * c, 0.6 * s]]; }), ...arrowLine([0.1, 0], [1, 0])], letterAt: [0.45, 0] } },
];
export const isTask = (g: string) => g.startsWith('t_');
export const task = (g: string) => TASKS.find((x) => x.key === g);

/** Eelvaade galerii jaoks. */
export function taskSvg(d: TaskDef, w = 74, h = 44): string {
  const pts = d.shape.lines.flat();
  const xs = [...pts.map((p) => p[0]), d.shape.letterAt[0]], ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((w - 14) / (x1 - x0 || 1), (h - 10) / (y1 - y0 || 0.01));
  const X = (x: number) => (w / 2 + (x - (x0 + x1) / 2) * k).toFixed(1), Y = (y: number) => (h / 2 - (y - (y0 + y1) / 2) * k).toFixed(1);
  const [lx, ly] = d.shape.letterAt;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${d.shape.lines.map((l) =>
    `<polyline points="${l.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8" ${d.shape.dash ? 'stroke-dasharray="4 3"' : ''}/>`).join('')}
    <text x="${X(lx)}" y="${Y(ly)}" dy="4" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" stroke="var(--panel2)" stroke-width="4" paint-order="stroke">${d.letter}</text></svg>`;
}

/**
 * KIHT: FRONTEND (puhas arvutus). Lahingus kattuvad üksuste märgid lükatakse ekraanil lahku, nii et iga üksus on näha ja klõpsatav.
 * Üksuse tegelik koht ei muutu: sellest märgini läheb peenike joon. Lähedale suumides on ruumi küll ja märgid on oma kohal.
 */
export interface Box { x: number; y: number; /** Märgi suurus (px). */ size: number }

/** Märgi raam on laiem kui kõrge; vahe jääb ka suuruse märgi (täpid, kriipsud) jaoks raami kohal. */
const WIDE = 1.65, TALL = 1.3;
/** Kõige rohkem nii mitme märgi suuruse kaugusele tegelikust kohast. */
const REACH = 4;
const ROUNDS = 80;

/** Iga märgi nihe pikslites. Sama paigutus annab alati sama tulemuse; üksi seisev märk ei nihku. */
export function pushApart(list: Box[]): [number, number][] {
  const p = list.map((b) => ({ x: b.x, y: b.y }));
  for (let k = 0; k < ROUNDS; k++) {
    let hit = false;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const s = (list[i].size + list[j].size) / 2, dx = p[j].x - p[i].x, dy = p[j].y - p[i].y;
      const ox = s * WIDE - Math.abs(dx), oy = s * TALL - Math.abs(dy);
      if (ox <= 0.5 || oy <= 0.5) continue;
      hit = true;
      // lükatakse sinna suunda, kus kattumine on väiksem; täpselt samas kohas märgid lähevad eri suundadesse
      if (ox / WIDE < oy / TALL || (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && (i + j) % 2)) { const m = ((dx < 0 ? -1 : 1) * (ox + 0.5)) / 2; p[i].x -= m; p[j].x += m; }
      else { const m = ((dy < 0 ? -1 : 1) * (oy + 0.5)) / 2; p[i].y -= m; p[j].y += m; }
    }
    for (let i = 0; i < p.length; i++) {
      const dx = p[i].x - list[i].x, dy = p[i].y - list[i].y, d = Math.hypot(dx, dy), max = list[i].size * REACH;
      if (d > max) { p[i].x = list[i].x + (dx / d) * max; p[i].y = list[i].y + (dy / d) * max; }
    }
    if (!hit) break;
  }
  return p.map((q, i) => [q.x - list[i].x, q.y - list[i].y]);
}

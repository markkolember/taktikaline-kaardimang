import type { GameState, Side, Unit } from './types.js';
import { UNITS } from './units.js';
import { applyOrder, dist, random } from './sim.js';
import { CONCEAL, terrainAt } from './terrain.js';

/**
 * Mängusisene arvutivastane. Puhtalt reeglitel põhinev ja deterministlik, ei kasuta ühtegi välist teenust.
 *
 * Iga üksus kaalub iga viie sekundi järel:
 *  1. Kui tugevus on alla 30%, taandub algkohta.
 *  2. Kui planeeritud marsruut on pooleli, jätkab seda.
 *  3. Kui vastane on näha ja üksus on lahinguüksus, läheb tuleulatusse, eelistades katet.
 *  4. Muidu liigub lähima eesmärgi poole, mis pole veel tema poole käes, või kaitseb olemasolevat.
 */
export function runAI(g: GameState, side: Side, visible: Set<string>) {
  const mine = g.units.filter((u) => u.side === side);
  const enemies = g.units.filter((e) => e.side !== side && visible.has(e.id));
  const objs = g.scenario.objectives;
  const wanted = objs.filter((o) => g.control[o.id] !== side);

  for (const u of mine) {
    const spec = UNITS[u.type];
    const busy = u.path.length > 0 || u.route.length > 0;

    if (u.hp < 30) {
      if (dist(u, { x: u.home[0], y: u.home[1] }) > 100 && !u.path.length) {
        applyOrder(g, side, { kind: 'move', unitId: u.id, to: u.home });
      }
      continue;
    }
    if (busy && !(u.type !== 'rec' && enemies.some((e) => dist(u, e) < spec.range))) continue;

    // lähim nähtav vastane
    let best: Unit | null = null, bd = Infinity;
    for (const e of enemies) {
      const d = dist(u, e);
      if (d < bd) { bd = d; best = e; }
    }

    if (best && u.type !== 'rec' && bd < spec.vision * 1.5) {
      if (bd <= spec.range * 0.9 && bd >= spec.minRange) {
        // juba ulatuses: jää paigale ja tulista
        if (u.path.length) applyOrder(g, side, { kind: 'stop', unitId: u.id });
        continue;
      }
      // mine tuleulatusse, vali kõige parema kattega punkt
      const want = spec.minRange > 0 ? (spec.range + spec.minRange) / 2 : spec.range * 0.75;
      const k = (bd - want) / bd;
      const cx = u.x + (best.x - u.x) * k, cy = u.y + (best.y - u.y) * k;
      applyOrder(g, side, { kind: 'move', unitId: u.id, to: coverNear(g, cx, cy, 150) });
      continue;
    }
    if (busy) continue;

    if (u.type === 'boat') {
      const o = nearest(u, objs);
      if (o) applyOrder(g, side, { kind: 'move', unitId: u.id, to: [o.x + (random(g) - 0.5) * 800, o.y + (random(g) - 0.5) * 800] });
      continue;
    }

    const pool = wanted.length ? wanted : objs;
    if (!pool.length) continue;
    // luure läheb kaugemale ette, miinipilduja jääb eesmärgist tahapoole
    const sorted = pool.slice().sort((a, b) => dist(u, a) - dist(u, b));
    const o = u.type === 'rec' && sorted.length > 1 ? sorted[1] : sorted[0];
    if (dist(u, o) < 60) continue;
    if (u.type === 'mor') {
      const d = dist(u, o), back = Math.min(d, spec.range * 0.5);
      const k = (d - back) / d;
      applyOrder(g, side, { kind: 'move', unitId: u.id, to: coverNear(g, u.x + (o.x - u.x) * k, u.y + (o.y - u.y) * k, 200) });
    } else {
      applyOrder(g, side, { kind: 'move', unitId: u.id, to: [o.x + (random(g) - 0.5) * 120, o.y + (random(g) - 0.5) * 120] });
    }
  }
}

function nearest<T extends { x: number; y: number }>(u: Unit, list: T[]): T | undefined {
  let b: T | undefined, bd = Infinity;
  for (const o of list) { const d = dist(u, o); if (d < bd) { bd = d; b = o; } }
  return b;
}

/** Otsib antud punkti lähedalt kõige parema kattega maastiku (mets või asula). */
function coverNear(g: GameState, x: number, y: number, r: number): [number, number] {
  const ter = g.scenario.terrain;
  let best: [number, number] = [x, y], bc = CONCEAL[terrainAt(ter, x, y)] ?? 1;
  for (let i = 0; i < 12; i++) {
    const a = random(g) * Math.PI * 2, d = random(g) * r;
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    const c = CONCEAL[terrainAt(ter, px, py)] ?? 1;
    if (c < bc && terrainAt(ter, px, py) !== 3) { bc = c; best = [px, py]; }
  }
  return best;
}

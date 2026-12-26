import { describe, expect, it } from 'vitest';
import { FORCES, SCHEMES, applyScheme, forcePack } from '../src/index.js';

describe('tüüpskeemid', () => {
  it('ükski üksus ei kao ega teki juurde ja kõik jäävad mõistlikku kaugusesse', () => {
    for (const f of FORCES) for (const size of ['plt', 'coy'] as const) for (const s of SCHEMES) {
      const pack = forcePack(f, 'r', size), r = applyScheme(s, pack, 1500), id = (u: { type: string; des: string; org: string }) => `${u.type}|${u.des}|${u.org}`;
      expect(r.units.map(id).sort(), `${f.key} ${size} ${s.key}`).toEqual(pack.map(id).sort());
      for (const p of [...r.units.map((u) => [u.fwd, u.lat]), ...r.graphics.flatMap((g) => g.pts), ...r.units.flatMap((u) => u.route ?? [])])
        expect(p.every((v) => Number.isFinite(v) && Math.abs(v) < 4000)).toBe(true);
      // samas punktis ei ole kahte üksust
      expect(new Set(r.units.map((u) => `${Math.round(u.fwd)}/${Math.round(u.lat)}`)).size).toBe(r.units.length);
    }
  });
  it('mõlemat liiki on olemas', () => expect(new Set(SCHEMES.map((s) => s.kind))).toEqual(new Set(['tactical', 'admin'])));
});

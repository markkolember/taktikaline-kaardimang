// Oma ja vastase löögid üksuse menüüs ja osas B ning riba „Lahingutoimingud“ olekud.
import { describe, expect, it } from 'vitest';
import { nextQuick, quickPlayHtml, strikeName } from '../src/quickbar';
import { DEFAULT_SETTINGS, parseSettings } from '../src/settings';
import { planUnitMenu } from '../src/unitmenu';

const esc = String;

describe('löökide nimed ja värvid', () => {
  it('üksuse menüüs on mõlemad rühmad, oma omas ja vastase oma vastase värvis', () => {
    for (const [side, own, foe] of [['b', 'c-b', 'c-r'], ['r', 'c-r', 'c-b']] as const) {
      const html = planUnitMenu('tactic', { can: true, side, name: '', mission: false, route: false }, esc);
      expect(html).toMatch(new RegExp(`data-qg="axis"[^>]*><svg class="arw ${own}".*?<span>Minu pealöök`));
      expect(html).toMatch(new RegExp(`data-qf="axis"[^>]*><svg class="arw ${foe} foe".*?<span>VA pealöök`));
    }
  });
  it('joonise nimi ütleb, kelle löök see on', () => {
    expect((['own', 'foe', 'any'] as const).map((w) => strikeName('supatk', w))).toEqual(['Minu kõrvallöök', 'VA kõrvallöök', 'Kõrvallöök']);
    expect(strikeName('phase', 'own')).toBeNull();
  });
});

describe('riba „Lahingutoimingud“', () => {
  it('olekud käivad ringi ja ühe reaga ribal kahe rea olekut ei ole', () => {
    expect([0, 1, 2].map((s) => nextQuick(s as 0, ['a', 'b']))).toEqual([1, 2, 0]);
    expect(nextQuick(1, ['a', ''])).toBe(0);
  });
  it('vana seade (lahti või kinni) jääb kehtima', () => {
    const quick = (v: unknown) => parseSettings({ ...structuredClone(DEFAULT_SETTINGS), ui: { ...DEFAULT_SETTINGS.ui, quick: v } }).ui.quick;
    expect([true, false, undefined, 0, 1, 2].map(quick)).toEqual([1, 0, 1, 0, 1, 2]);
  });
  it('lahingus on üleval valimine ja liikumine, all tuli ja muud käsud', () => {
    const [top, low] = quickPlayHtml({ units: [], aim: 'move', setAim: () => {}, send: () => {} }, { paused: true, canPause: true }, esc);
    expect(top).toContain('data-q="all"'); expect(top).toContain('aria-label="Liikumine"');
    expect(low).toContain('aria-label="Tulereeglid"'); expect(low).not.toContain('aria-label="Liikumine"');
  });
});

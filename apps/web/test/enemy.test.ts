import { describe, expect, it } from 'vitest';
import { applyEnemy, defaultEnemy, forceOf, forceOrg, parseEnemy, sheetOf, type EnemyKey } from '@tkm/engine';
import { placeStructure } from '../src/group';
import { emptyPlan, validatePlan, type SymbolFeature } from '../src/plan';
import { presetPlan } from '../src/presets';
import { gameTypeOf } from '../src/session';
import { blankTerrain } from './blank';

const may = { add: true, move: () => true };
const count = (list: SymbolFeature[]) => { const n: Record<string, number> = {}; for (const f of list) { const k = gameTypeOf(f)!; n[k] = (n[k] ?? 0) + 1; } return n; };
/** Pataljon struktuuripuust kaardile (väljal K). */
const lay = (key: EnemyKey, sheet = defaultEnemy(key)) => {
  const p = applyEnemy({ ...emptyPlan(), area: blankTerrain() }, 'r', key, sheet), org = forceOrg(forceOf(key)!, 'r', sheet), r = placeStructure(p, org, 'r', 'r', may);
  if (typeof r === 'string') throw new Error(r);
  return { p, r, n: count(p.features.filter((f): f is SymbolFeature => f.kind === 'symbol')) };
};

describe('vastase leht veebis', () => {
  it('motolaskurpataljon: jaol MT-LB, rühmal AGS, miinipildujarühm kolme jaoga', () => {
    const { n } = lay('motor');
    expect(n).toMatchObject({ ags: 9, mor: 3 });
    expect(n.mtlb).toBe(28); // 27 jagu ja juhtimispunkt
    expect(n.tank).toBeUndefined();
  });
  it('õhudessantpataljon: jaol BMD, kompaniil kolm tanki ja 81 mm jagu', () => {
    const { n } = lay('airborne');
    expect(n).toMatchObject({ bmd2: 27, tank: 9, mor81: 3 });
  });
  it('admini muudetud koosseis jõuab kaardile', () => {
    const d = defaultEnemy('motor'), { n } = lay('motor', parseEnemy('motor', { ...d, structure: { ...d.structure, coys: 2, tankCoy: 10 } }));
    expect(n).toMatchObject({ ags: 6, tank: 10, mtlb: 19 });
  });
  it('plaan hoiab lehe koopiat ja vana plaan jääb leheta', () => {
    const d = defaultEnemy('motor'), sheet = parseEnemy('motor', { ...d, attack: { ...d.attack, width: 700 }, go: { mtlb: { swamp: 0 } } });
    const p = validatePlan(JSON.parse(JSON.stringify(lay('motor', sheet).p)));
    expect(sheetOf(p, 'r')).toEqual(sheet);
    expect(p.go?.mtlb?.swamp).toBe(0);
    const old = validatePlan({ ...emptyPlan(), doctrine: { r: 'motor' } });
    expect(old.enemy).toBeUndefined(); expect(sheetOf(old, 'r')).toBeUndefined();
  });
  it('valmis olukord kasutab salvestatud lehte', () => {
    const d = defaultEnemy('motor'), wide = parseEnemy('motor', { ...d, attack: { ...d.attack, width: 900 } });
    const p = presetPlan('defend', blankTerrain(), (k) => (k === 'motor' ? wide : defaultEnemy(k)));
    expect(sheetOf(p, 'r')?.attack.width).toBe(p.doctrine?.r === 'motor' ? 900 : defaultEnemy('airborne').attack.width);
  });
  it('omade taktika läheb plaani ainult siis, kui see on salvestatud', () => {
    const d = defaultEnemy('own'), own = parseEnemy('own', { ...d, attack: { ...d.attack, echelons: 2 } });
    expect(presetPlan('attack', blankTerrain()).doctrine?.b).toBeUndefined();
    const p = validatePlan(JSON.parse(JSON.stringify(presetPlan('attack', blankTerrain(), undefined, own))));
    expect(sheetOf(p, 'b')).toEqual(own); expect(p.enemy?.r?.key).toBe('motor');
  });
});

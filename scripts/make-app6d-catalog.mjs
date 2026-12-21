// Teeb APP-6D (NATO) tingmärkide kataloogi failiks apps/web/src/app6d-catalog.json.
// Allikas: npm pakett stanag-app6 (MIT, Spatial Illusions). Jäetakse alles ainult märgid,
// mida milsymbol oskab joonistada; juhtimismeetmetest (25) ainult punktmärgid.
// Käivita: node scripts/make-app6d-catalog.mjs
import { writeFileSync } from 'node:fs';
import { app6d } from 'stanag-app6';
import { ms, app6d as icons } from '../node_modules/milsymbol/index.mjs';

ms.addIcons(icons);
const label = (e) => [e.Entity, e['Entity Type'], e['Entity Subtype']].map((s) => (s || '').trim()).filter(Boolean).join(' – ');
const mod = (list, key) => (list || []).filter((m) => m.Code !== '00').map((m) => [m.Code, String(m[key] || '').trim()]);
const sets = [];
let total = 0;
for (const [code, s] of Object.entries(app6d)) {
  const items = [];
  for (const e of s.mainIcon) {
    if (code === '25' && String(e['Geometric Rendering'] || '').trim() !== 'Point') continue;
    if (!/^\d{6}$/.test(e.Code) || /reserved/i.test(label(e))) continue;
    const sidc = `1003${code}0000${e.Code}0000`;
    const sym = new ms.Symbol(sidc, { size: 20 });
    if (!sym.isValid()) continue;
    items.push([e.Code, label(e)]);
  }
  if (!items.length) continue;
  total += items.length;
  sets.push({ code, name: s.name, items, mod1: mod(s.modifier1, 'First Modifier'), mod2: mod(s.modifier2, 'Second Modifier') });
}
writeFileSync(new URL('../apps/web/src/app6d-catalog.json', import.meta.url), JSON.stringify({ source: 'APP-6D, npm stanag-app6 (MIT)', sets }));
console.log(`${sets.length} tingmärgikomplekti, ${total} märki`);

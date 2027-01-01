// Igal väljal on i-selgitus (Markko 2027-01-01). Uue välja lisamisel kukub see test läbi, kuni failis src/fieldtext.ts on selle rida.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRIEF_TEXTS } from '@tkm/engine';
import { fieldKey, signs } from '../src/fieldhelp';
import { FIELDS, fieldText } from '../src/fieldtext';
import { helpText } from '../src/help';

const src = join(import.meta.dirname, '../src');

/** Kõik väljad lähtekoodis: HTML-märgend koos `${…}` osadega. */
function tags(code: string): string[] {
  return [...code.matchAll(/<(input|select|textarea)\b/g)].map((m) => {
    let i = m.index, deep = 0;
    for (; i < code.length; i++) {
      if (code.startsWith('${', i)) { deep++; i++; } else if (deep && code[i] === '{') deep++; else if (deep && code[i] === '}') deep--; else if (!deep && code[i] === '>') break;
    }
    return code.slice(m.index, i + 1);
  }).filter((x) => !/type="(file|hidden)"/.test(x));
}
/** Tunnuse alguse järgi: väärtus, mis selgub alles lehel, on siin „${…}“. */
function known(tag: string): boolean {
  const id = tag.match(/\sid="([^"$]*)/)?.[1] ?? '', data = [...tag.matchAll(/\s(data-[a-z0-9]+)(?:="([^"]*)")?/g)].map((m): [string, string] => [m[1], m[2] ?? '']);
  if (fieldKey(id, data)) return true;
  const first = data[0]?.[0], open = data[0]?.[1].includes('${') || data.some(([n, v]) => /^data-[kf]$/.test(n) && v.includes('${'));
  return !!first && open && Object.keys(FIELDS).some((k) => k.startsWith(`${first}=`) || k.startsWith(`${first}.`));
}
/** Märgendid, mille tunnus tuleb muutujast: neid kontrollib brauseris layout.test.ts. Uuele väljale kirjuta id või data-tunnus otse sisse. */
const INDIRECT: Record<string, number> = { 'admin.ts': 2, 'layerpicker.ts': 1, 'main.ts': 2, 'showmenu.ts': 1, 'tacticedit.ts': 1, 'zoomlevel.ts': 2 };

describe('i-selgitus igal väljal', () => {
  it.each(readdirSync(src).filter((f) => f.endsWith('.ts')))('%s', (file) => {
    const all = tags(readFileSync(join(src, file), 'utf8')), loose = all.filter((x) => /\sid="\$\{/.test(x) || !/\s(id|data-[a-z0-9]+)\b/.test(x.replace(/\$\{[^}]*\}/g, '')));
    expect(all.filter((x) => !loose.includes(x) && !known(x)), 'lisa väljale selgitus faili src/fieldtext.ts').toEqual([]);
    expect(loose.length, `kirjuta väljale kindel id või data-tunnus: ${loose.join(' ')}`).toBe(INDIRECT[file] ?? 0);
  });
  it('igal tunnusel on tekst mõlemas keeles ja viited on olemas', () => {
    for (const [k, x] of Object.entries(FIELDS)) {
      if (Array.isArray(x)) { expect(x.every((s) => s.length > 8), k).toBe(true); expect(fieldText(`f.${k}`), k).toBeTruthy(); } else if (!x.includes('*')) expect(helpText(x), `${k} → ${x}`).not.toBe('');
    }
    for (const k of BRIEF_TEXTS) expect(helpText(fieldKey('', [['data-bt', k], ['data-tier', 'b']])!.key), k).not.toBe('');
  });
  it('täpsem tunnus on üldisemast ees', () => {
    expect(signs('', [['data-ft', 'x'], ['data-k', 'why']]).map((x) => x.sign)).toEqual(['data-ft.why', 'data-ft=x', 'data-ft']);
    expect(fieldKey('', [['data-k', 'arms.tank.range']])).toEqual({ key: 'arm.range', one: false });
    expect(fieldKey('str-b', [['data-str', 'b']])?.key).toBe('f.#str-');
    expect(fieldKey('uus', [['data-uus', '']])).toBeNull();
  });
});

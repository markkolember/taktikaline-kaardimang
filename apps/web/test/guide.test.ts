import { describe, expect, it } from 'vitest';
import { guideHtml, type GuideCtx } from '../src/guide';
import { setLang } from '../src/i18n';

const esc = (s: unknown) => String(s ?? '');
const all: GuideCtx[] = (['plan', 'wait', 'tom', 'play', 'replay'] as const).flatMap((at) => [false, true].map((guest) => ({ at, guest, areaLock: false })));

describe('mängujuhend', () => {
  // t() annab puuduva võtme korral võtme enda: siis oleks juhendis nupu nime asemel näiteks „srvSave“
  it.each(['et', 'en'])('kõik nuppude ja osade nimed on sõnastikus (%s)', (l) => {
    setLang(l);
    for (const c of all) {
      const html = guideHtml(c, esc);
      expect(html).not.toMatch(/[{}]|sec_\w|<i class="code"><\/i>|<span class="gsec"><b>/);
      expect(html).not.toMatch(/„[a-z]+[A-Z]\w*“/);
    }
    setLang('et');
  });
  it('mänguala samm ei vii nupuni, mida kasutada ei saa', () => {
    expect(guideHtml({ at: 'plan', guest: false, areaLock: false }, esc)).toContain('data-show="area"');
    expect(guideHtml({ at: 'plan', guest: false, areaLock: true }, esc)).not.toContain('data-show="area"');
  });
});

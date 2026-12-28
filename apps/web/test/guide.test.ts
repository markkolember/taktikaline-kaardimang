import { describe, expect, it } from 'vitest';
import { guideHtml, type GuideCtx } from '../src/guide';
import { setLang } from '../src/i18n';

const esc = (s: unknown) => String(s ?? '');
const all: GuideCtx[] = (['plan', 'wait', 'tom', 'play', 'replay'] as const).flatMap((at) => [false, true].map((guest) => ({ at, guest, admin: !guest, areaLock: false })));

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
  it('rolli saab käivas mängus vahetada ainult admin', () => {
    const at = 'play', guest = false, areaLock = false;
    expect(guideHtml({ at, guest, areaLock, admin: true }, esc)).toContain('data-show="side"');
    expect(guideHtml({ at, guest, areaLock, admin: false }, esc)).not.toContain('data-show="side"');
  });
  it('mänguala samm ei vii nupuni, mida kasutada ei saa', () => {
    expect(guideHtml({ at: 'plan', guest: false, admin: false, areaLock: false }, esc)).toContain('data-show="area"');
    expect(guideHtml({ at: 'plan', guest: false, admin: false, areaLock: true }, esc)).not.toContain('data-show="area"');
  });
});

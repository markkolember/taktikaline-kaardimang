import { describe, expect, it } from 'vitest';
import { BLOCKS, alike, crewOf, defaultOrg, dropNode, dropPlace, giveKit, growText, kitDef, parseOrgText, singular, spread, validateOrg, type OrgNode, type Side } from '../src/index.js';

let no = 0;
const id = () => `b.n${++no}`, root = (): OrgNode[] => [{ id: 'b', side: 'b', parent: null, kind: 'bn', name: '1. pataljon', lead: false, sort: 0 }];
const grow = (text: string, side: Side = 'b', nodes = root()) => { const x = parseOrgText(text, side); return [...nodes, ...growText(x.top, nodes, 'b', 'b', id)!]; };
/** Puu ridadena: "kompanii > rühm: mehed | varustus". */
const show = (nodes: OrgNode[], p = 'b', deep = 0): string[] => nodes.filter((n) => n.parent === p && n.kind !== 'pos').sort((a, b) => a.sort - b.sort).flatMap((n) => [`${' '.repeat(deep)}${n.name}: ${crewLine(nodes, n.id)}`, ...show(nodes, n.id, deep + 1)]);
const crewLine = (nodes: OrgNode[], u: string) => [...nodes.filter((n) => n.parent === u && n.kind === 'pos').sort((a, b) => a.sort - b.sort).map((n) => n.name + (n.lead ? '*' : '') + (n.kit ? `[${[...n.kit.veh, ...n.kit.wpn].map((i) => i.key)}]` : '')), ...[...(nodes.find((n) => n.id === u)!.kit?.veh ?? []), ...(nodes.find((n) => n.id === u)!.kit?.wpn ?? [])].map((i) => `${i.n}x${i.key}`)].join(' ');
const other = (nodes: OrgNode[]) => [...nodes, ...defaultOrg().filter((n) => n.side === 'r')];

describe('struktuur tekstist', () => {
  it('kompanii mehed ja autod ühelt realt, arvud ja käänded', () => {
    expect(show(grow('kompanii: ülem, veebel, 2 sidemeest, 4 veoautot'))).toEqual(['1. kompanii: Kompaniiülem* Veebel Sidemees Sidemees 4xsisu']);
    expect(show(grow('kompanii: ülem, kaks autojuhti ja 3x auto', 'r'))).toEqual(['1. kompanii: Kompaniiülem* Autojuht Autojuht 3xcar']);
    expect(['laskurit', 'kuulipildurit', 'granaadiheitjat', 'parameedikut', 'droonioperaatorit', 'sanitari', 'pioneeri', 'jaoülemat', 'laskur'].map(singular)).toEqual(['laskur', 'kuulipildur', 'granaadiheitja', 'parameedik', 'droonioperaator', 'sanitar', 'pioneer', 'jaoülem', 'laskur']);
  });
  it('taandega tekst: pataljon, juhtkond, kompaniid rühmade ja jagudega, droonirühm ja tagamismeeskond', () => {
    const text = `Pataljon
  Juhtkond: ülem, staabiülem, 2 sidemeest, auto
  2 kompaniid: ülem, veebel, 2 veoautot
    2 rühma: ülem, sidemees
      2 jagu: ülem, kuulipildur (kuulipilduja, püstol), 2 laskurit, soomuk
  Droonirühm: ülem
    droonimeeskond: ülem, 2 droonioperaatorit, autojuht (auto), 2 fpv-drooni
  Tagamismeeskond: ülem, autojuht, kütuseauto`, x = parseOrgText(text, 'b'), got = [...root(), ...growText(x.top, root(), 'b', 'b', id)!];
    expect([x.whole, x.notes]).toEqual([true, []]);
    expect(crewLine(got, 'b')).toBe('Pataljoniülem* Staabiülem Sidemees Sidemees');
    expect(x.top.kit.veh.map((i) => i.key)).toEqual(['car']);
    const sq = (n: number) => `  ${n}. jagu: Jaoülem* Kuulipildur[mag,pistol] Laskur Laskur 1xpasi`, plt = (n: number) => [` ${n}. rühm: Rühmaülem* Sidemees`, sq(1), sq(2)], coy = (n: number) => [`${n}. kompanii: Kompaniiülem* Veebel 2xsisu`, ...plt(1), ...plt(2)];
    expect(show(got)).toEqual([...coy(1), ...coy(2), 'Droonirühm: Rühmaülem*', ' Droonimeeskond: Meeskonnaülem* Droonioperaator Droonioperaator Autojuht[car] 2xfpv', 'Tagamismeeskond: Meeskonnaülem* Autojuht 1xcar']);
    expect(got.find((n) => n.name === 'Tagamismeeskond')!.kit!.veh[0].name).toBe('Kütuseauto');
    expect(validateOrg(other(got)).length).toBe(got.length + defaultOrg().length / 2);
  });
  it('taandeta tekst: alluv läheb viimase kõrgema üksuse alla ja „3 jagu“ kirjeldus tuleb järgmiselt realt', () => {
    expect(show(grow('1. kompanii: ülem\nrühm: ülem, 3 jagu\njagu: jaoülem, 2 laskurit\n2. kompanii: ülem'))).toEqual(['1. kompanii: Kompaniiülem*', ' 1. rühm: Rühmaülem*', ...[1, 2, 3].map((n) => `  ${n}. jagu: Jaoülem* Laskur Laskur`), '2. kompanii: Kompaniiülem*']);
    // mehed omaette ridadel
    expect(show(grow('Rühm\n- ülem\n- 2 sidemeest'))).toEqual(['1. rühm: Rühmaülem* Sidemees Sidemees']);
  });
  it('kirjeldamata jagu saab tavalise koosseisu, numbrid jätkavad olemasolevaid ja teist sama ülemat ei teki', () => {
    const one = grow('rühm: ülem\njagu'), two = grow('juhtkond: ülem, sidemees\nrühm: ülem', 'b', [...one, { id: 'b.u', side: 'b', parent: 'b', kind: 'pos', name: 'Pataljoniülem', lead: true, sort: 0 }]);
    expect(crewOf(one, one.find((n) => n.kind === 'sqd')!.id)).toHaveLength(8);
    expect([crewLine(two, 'b'), two.filter((n) => n.kind === 'plt').map((n) => n.name)]).toEqual(['Pataljoniülem* Sidemees', ['1. rühm', '2. rühm']]);
  });
  it('mis siia ei sobi või mille tase ei ole teada, sellest antakse teada', () => {
    expect(parseOrgText('jagu: ülem, 2 rühma', 'b').notes).toEqual([{ code: 'place', name: '2 rühma' }]);
    expect(parseOrgText('varustajad: ülem, 2 laskurit', 'b')).toMatchObject({ notes: [{ code: 'guess', name: 'varustajad' }], top: { kids: [{ kind: 'sqd', name: 'varustajad' }] } });
    expect(growText(parseOrgText('60 kompaniid', 'b').top, [], 'b', 'b', id)).toBeNull();
    expect(parseOrgText('', 'b').top).toMatchObject({ men: [], kids: [] });
  });
  it('valmis plokid on terved', () => {
    for (const b of BLOCKS) { const x = parseOrgText(b.text, 'b', b.kind === 'half' ? 'sqd' : 'bn'); expect([b.key, x.notes, x.top.kids[0]?.kind, x.top.kids[0]?.men[0].lead]).toEqual([b.key, [], b.kind, true]); }
  });
});

describe('samasugused üksused ja lohistamine', () => {
  const org = defaultOrg();
  it('muudatus läheb korraga kõigisse samasugustesse jagudesse, nimed ja id-d jäävad', () => {
    expect(alike(org, 'b.1.1.1')).toHaveLength(11);
    const now = giveKit(org, 'b.1.1.1.3', kitDef('mag')!).filter((n) => n.id !== 'b.1.1.1.8').concat({ id: 'b.uus', side: 'b', parent: 'b.1.1.1', kind: 'pos', name: 'Sidemees', lead: false, sort: 9 }), got = spread(org, now, id);
    expect(got.n).toBe(11);
    expect(got.nodes.find((n) => n.id === 'b.2.2.3.3')!.kit!.wpn[0].key).toBe('mag');
    expect(crewOf(got.nodes, 'b.2.2.3').map((n) => n.name)).toEqual(crewOf(now, 'b.1.1.1').map((n) => n.name));
    expect([got.nodes.find((n) => n.id === 'b.2.2.3')!.name, got.nodes.filter((n) => n.side === 'r')]).toEqual(['3. jagu', org.filter((n) => n.side === 'r')]);
    expect(validateOrg(got.nodes)).toHaveLength(org.length);
    // erinevaks tehtud jagu jääb puutumata
    const own = giveKit(org, 'b.1.2.1.1', kitDef('pistol')!), next = giveKit(own, 'b.1.1.1.1', kitDef('rahe')!), part = spread(own, next, id);
    expect([part.n, part.nodes.find((n) => n.id === 'b.1.2.1.1')!.kit!.wpn.map((i) => i.key)]).toEqual([10, ['pistol']]);
  });
  it('jao eemaldamine rühmast eemaldab selle ka samasugustest rühmadest', () => {
    const got = spread(org, org.filter((n) => n.id !== 'b.1.1.3' && n.parent !== 'b.1.1.3'), id);
    expect([got.n, got.nodes.filter((n) => n.side === 'b' && n.kind === 'sqd').length]).toEqual([3, 8]);
  });
  it('sõlme saab tõsta teise üksuse alla või samasuguse ette', () => {
    expect([dropPlace(org, 'b.1.1.1', 'b.1.2'), dropPlace(org, 'b.1', 'b.1.1'), dropPlace(org, 'b.1.1.1', 'b.1.1'), dropPlace(org, 'b.1.1.1.5', 'r.1.1.1')]).toEqual([{ parent: 'b.1.2' }, null, null, null]);
    const a = dropNode(org, 'b.1.1.1', 'b.1.2');
    expect(a.filter((n) => n.parent === 'b.1.2' && n.kind === 'sqd').sort((x, y) => x.sort - y.sort).map((n) => n.id)).toEqual(['b.1.2.1', 'b.1.2.2', 'b.1.2.3', 'b.1.1.1']);
    expect(crewOf(dropNode(org, 'b.1.1.1.8', 'b.1.1.1.2'), 'b.1.1.1').map((n) => n.name).slice(0, 3)).toEqual(['Jaoülem', 'Parameedik', 'Jaoülema abi']);
    const lead = dropNode(org, 'b.1.1.1.1', 'b.1.1.2');
    expect(crewOf(lead, 'b.1.1.2').filter((n) => n.lead)).toHaveLength(1);
    expect(validateOrg(a)).toHaveLength(org.length);
  });
});

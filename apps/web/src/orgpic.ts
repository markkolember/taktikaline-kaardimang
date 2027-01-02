/**
 * KIHT: FRONTEND. Struktuur pildina halduse lehel: kes kus on ja millega. Üksused on leppemärkidega kaartidel, iga võitleja real on
 * tema roll, relv ja sõiduk. Pilt näitab valitud üksust koos otseste alluvatega; klõps alluval läheb tema sisse, klõps võitlejal
 * avab samas reas nime, relva ja sõiduki valiku. Iga üksuse all on „+ lisa“ (mees, masin, relv, valmis plokk) ja valitud üksuse päises
 * nimi, kopeerimine ja kustutamine. Siin on ainult pilt, muudatused teeb struktuuri redaktor (orgedit.ts).
 */
import { BLOCKS, CHILD_KINDS, KIT_CATALOG, RIDE_UNIT, antiTank, crewOf, dealKit, gunFactor, squadGuns, roleOf, sharedFrom, sumKits, type KitItem, type KitKind, type OrgKind, type OrgNode, type Side, type UnitType } from '@tkm/engine';
import { info } from './help';
import { lang, t, type Key } from './i18n';
import { kindName } from './rood';
import { GAME_KEY } from './session';
import { ROLES, nameOf, sidcFor, symbolSvg } from './symbols';

type Esc = (s: unknown) => string;
const ECHELON: Record<OrgKind, string> = { bde: 'H', bn: 'F', coy: 'E', plt: 'D', sqd: 'B', half: 'A', pos: '-' };
/** Tugirelvad, mille järgi jagudeta rühm saab oma märgi. */
const GUN_UNIT: Record<string, UnitType> = { mor81: 'mor81', mor82r: 'mor81', mor120: 'mor', ags17: 'ags' };
/** Lühike nimi: sulgudes täpsustus jääb ära ("MT-LB (soomustransportöör)" -> "MT-LB"). */
export const shortName = (i: { name: string }) => i.name.replace(/\s*\(.*$/, '') || i.name;
/** Relva mark ilma liigi nimetuseta, et võitleja rida jääks lühikeseks ("Automaat AK-74M" -> "AK-74M"). Oma kirjutatud nimi jääb terveks. */
export function modelName(i: KitItem): string {
  const s = shortName(i), model = s.match(/^(?:Ühekordne )?\p{Lu}?\p{Ll}+ ((?:\d+)?\p{Lu}.*)$/u)?.[1], inside = i.name.match(/\((.*)\)$/)?.[1] ?? '';
  return !i.key ? s : model ?? (s.includes(' ') && /^\p{Lu}{2}/u.test(inside) ? inside : s);
}

const pics = new Map<string, string>();
/** Leppemärk pildina; sama märk joonistatakse üks kord. */
function pic(key: string, side: Side, echelon: string, size: number): string {
  const sidc = sidcFor(key, side === 'b' ? 'F' : 'H', echelon), id = `${sidc}|${size}`;
  if (!pics.has(id)) pics.set(id, `<img class="sy" alt="" src="data:image/svg+xml,${encodeURIComponent(symbolSvg(sidc, size, true))}">`);
  return pics.get(id)!;
}

/** Üksuse leppemärk nime, varustuse ja alluvate järgi. */
export function unitKey(nodes: OrgNode[], n: OrgNode): string {
  const s = n.name.toLowerCase();
  for (const [word, key] of [['staap', 'hq'], ['juhtimis', 'hq'], ['pioneer', 'engineer'], ['luure', 'recon'], ['tankitõrje', 'at']]) if (s.includes(word)) return key;
  const kids = nodes.filter((k) => k.parent === n.id && k.kind !== 'pos' && k.kind !== 'half');
  if (kids.length) {
    const count = new Map<string, number>();
    for (const k of kids) { const x = unitKey(nodes, k); count.set(x, (count.get(x) ?? 0) + 1); }
    return [...count].sort((a, b) => b[1] - a[1])[0][0];
  }
  const all = sumKits([n.kit, ...crewOf(nodes, n.id).map((x) => x.kit)]), ride = all.veh.map((i) => RIDE_UNIT[i.key ?? '']).find(Boolean), gun = all.wpn.map((i) => GUN_UNIT[i.key ?? '']).find(Boolean);
  if (n.kind === 'sqd' || n.kind === 'half') return !ride ? 'inf' : ride === 'sisu' || ride === 'man' ? 'motinf' : 'mechinf';
  return gun ? GAME_KEY[gun] : ride ? GAME_KEY[ride] : 'inf';
}

/** Mida pilt näitab: jao, pooljao ja võitleja puhul nende rühm, et kogu rühm jääks korraga nähtavale. */
export function shownUnit(nodes: OrgNode[], pick: string): OrgNode | undefined {
  let n = nodes.find((x) => x.id === pick);
  while (n?.parent && ['sqd', 'half', 'pos'].includes(n.kind)) { const up = n.parent; n = nodes.find((x) => x.id === up); }
  return n;
}
/** Jaod selle üksuse all, mille ühisest varustusest on veel midagi võitlejatele anda. */
export const dealable = (nodes: OrgNode[], id: string): string[] => {
  const under = (n: OrgNode): OrgNode[] => (n.kind === 'sqd' ? [n] : nodes.filter((k) => k.parent === n.id && k.kind !== 'pos').flatMap(under)), top = nodes.find((n) => n.id === id);
  return top ? under(top).filter((n) => n.kit && dealKit(nodes, n.id) !== nodes).map((n) => n.id) : [];
};

/** Ehitamise seis: kelle „+ lisa“ on lahti, kas kustutamist küsitakse üle, kas muudetakse korraga samasuguseid (`peers` on nende arv) ja tekstist tegemise osa. */
export interface Building { plus: string; sure: boolean; same: boolean; peers: number; times: number; text: string }
/** Ametikohad ühe klõpsuga, üksuse taseme järgi. */
const CREW = ['Jaoülema abi', 'Laskur', 'Kuulipildur', 'Granaadiheitja', 'Täpsuslaskur', 'Parameedik', 'Autojuht', 'Sidemees', 'Droonioperaator'], STAFF: Partial<Record<OrgKind, string[]>> = { bde: ['Staabiülem', 'Staabiohvitser'], bn: ['Staabiülem', 'Staabiohvitser'], coy: ['Kompaniiülema abi', 'Veebel'], plt: ['Rühmavanem'] };
export const postsFor = (kind: OrgKind): string[] => (STAFF[kind] ? [...STAFF[kind]!, 'Sidemees', 'Autojuht', 'Parameedik', 'Laskur', 'Droonioperaator'] : CREW);

/** `can`: kas seda struktuuri siin muuta saab. */
export function pictureHtml(nodes: OrgNode[], pick: string, side: Side, can: boolean, esc: Esc, nameSide: Side = side, b?: Building): string {
  const top = shownUnit(nodes, pick);
  if (!top) return '';
  const kids = (id: string) => nodes.filter((n) => n.parent === id).sort((a, b) => a.sort - b.sort), posts = (id: string) => kids(id).filter((n) => n.kind === 'pos'), units = (id: string) => kids(id).filter((n) => n.kind !== 'pos');
  const below = (id: string): OrgNode[] => kids(id).flatMap((n) => [n, ...below(n.id)]), men = (id: string) => below(id).filter((n) => n.kind === 'pos').length;
  const chip = (i: KitItem, kind: KitKind, n = i.n) => `<span class="chip ${kind}" title="${esc(i.name)}">${kind === 'veh' && RIDE_UNIT[i.key ?? ''] ? pic(GAME_KEY[RIDE_UNIT[i.key!]], side, '-', 11) : ''}${n > 1 ? `${n}× ` : ''}${esc(kind === 'wpn' ? modelName(i) : shortName(i))}</span>`;
  const chips = (k?: { veh: KitItem[]; wpn: KitItem[] }) => (k ? [...k.veh.map((i) => chip(i, 'veh')), ...k.wpn.map((i) => chip(i, 'wpn'))].join('') : '');
  const edit = can && !!b, grip = (n: OrgNode) => (edit && n.parent ? `<span class="grip" draggable="true" data-drag="${esc(n.id)}" title="${esc(t('bldDrag'))}" aria-hidden="true">⠿</span>` : '');
  /** Nimi, kopeerimine ja kustutamine valitud üksuse enda kaardil. */
  const quick = (n: OrgNode) => (edit && n.id === pick && n.kind !== 'pos' ? `<div class="quick"><input data-nm="${esc(n.id)}" maxlength="60" value="${esc(n.name)}" aria-label="${esc(t('oeName'))}">${n.parent ? `<span class="cp"><button data-do="clone">${esc(t('bldCopy'))}</button><input type="number" min="1" max="12" data-times value="${b!.times}" aria-label="${esc(t('oeCount'))}">${info('bldCopy')}</span><button data-do="del" class="danger">${esc(t(b!.sure ? 'deleteSure' : 'del'))}</button>` : ''}</div>` : '');
  /** „+ lisa“: ühe klõpsuga mees, masin või valmis plokk sellesse üksusesse. */
  const plus = (n: OrgNode) => {
    if (!edit) return '';
    if (b!.plus !== n.id) return `<button class="plus" data-plus="${esc(n.id)}">${esc(t('bldAdd'))}</button>`;
    const has = nodes.some((x) => x.parent === n.id && x.lead), blocks = BLOCKS.filter((x) => CHILD_KINDS[n.kind].includes(x.kind)), opt = (kind: KitKind, own: boolean) => KIT_CATALOG.filter((d) => d.kind === kind && (!d.side || d.side === side) === own).map((d) => `<option value="${d.key}">${esc(shortName(d))}</option>`).join('');
    const pickKit = (kind: KitKind, label: Key) => `<select data-putkit="${kind}" aria-label="${esc(t(label))}"><option value="">${esc(t(label))}</option><optgroup label="${esc(t('picCat'))}">${opt(kind, true)}</optgroup><optgroup label="${esc(t('picFoe'))}">${opt(kind, false)}</optgroup></select>`;
    return `<div class="adder"><div class="ah"><b>${esc(t('bldAddTo').replace('{n}', n.name))}</b>${info('bldAdd')}<button data-plus="" aria-label="${esc(t('close'))}">✕</button></div>
      ${blocks.length ? `<small>${esc(t('bldUnits'))}</small><div class="ac">${blocks.map((x) => `<button data-block="${x.key}">${esc(lang() === 'en' ? x.en : x.et)}</button>`).join('')}</div>` : ''}
      <small>${esc(t('bldMen'))}</small><div class="ac">${[...(has ? [] : [t(`lead_${n.kind}` as Key)]), ...postsFor(n.kind)].map((x) => `<button data-post="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <small>${esc(t('bldKit'))}</small><div class="ac">${KIT_CATALOG.filter((d) => (side === 'b' ? ['car', 'sisu', 'man', 'pasi'] : ['car', 'kamaz', 'mtlb']).includes(d.key)).map((d) => `<button data-putveh="${d.key}">${esc(shortName(d))}</button>`).join('')}${pickKit('veh', 'picAddVeh')}${pickKit('wpn', 'picAddWpn')}</div>
      ${n.kit ? `<div class="ac less">${(['veh', 'wpn'] as const).flatMap((kind) => n.kit![kind].map((i, k) => `<button data-less="${kind}" data-i="${k}" title="${esc(t('bldLess'))}">− ${i.n}× ${esc(shortName(i))}</button>`)).join('')}</div>` : ''}</div>`;
  };
  const head = (n: OrgNode, size: number) => `<div class="hd" data-drop="${esc(n.id)}">${grip(n)}<button class="uh${n.id === pick ? ' on' : ''}" data-n="${esc(n.id)}">${pic(unitKey(nodes, n), side, ECHELON[n.kind], size)}<span><b>${esc(n.name)}</b><small>${esc(kindName(n.kind, nameSide))} · ${men(n.id)} ${esc(t('men'))}</small></span></button></div>${quick(n)}`;
  const shared = (n: OrgNode) => (n.kit && (n.kit.veh.length || n.kit.wpn.length) ? `<div class="common"><small>${esc(t('picShared'))}</small>${chips(n.kit)}${can && n.kind === 'sqd' && dealable(nodes, n.id).length ? `<button data-deal="${esc(n.id)}">${esc(t('picDeal'))}</button>` : ''}</div>` : '');

  /** Relva ja sõiduki valik võitleja enda reas. Esimesena pakutakse seda, mis on ta üksuse ühises varustuses. */
  const editor = (n: OrgNode) => {
    const list = (kind: KitKind) => {
      const from = sharedFrom(nodes, n.id).flatMap((u) => (u.kit?.[kind] ?? []).map((i, k) => `<option value="s:${esc(u.id)}:${k}">${esc(shortName(i))} (${i.n})</option>`)), cat = (own: boolean) => KIT_CATALOG.filter((d) => d.kind === kind && (!d.side || d.side === side) === own && (kind === 'wpn' || RIDE_UNIT[d.key])).map((d) => `<option value="c:${d.key}">${esc(shortName(d))}</option>`).join('');
      return `<label>${esc(t(kind === 'wpn' ? 'picWpn' : 'picVeh'))}${info(kind === 'wpn' ? 'picWpn' : 'picVeh')}</label>${(n.kit?.[kind] ?? []).map((i, k) => `<div class="own">${chip(i, kind)}<button data-kitdel="${kind}" data-i="${k}" aria-label="${esc(t('del'))}: ${esc(shortName(i))}">✕</button></div>`).join('')}
        <select data-man="${kind}" aria-label="${esc(t(kind === 'wpn' ? 'picAddWpn' : 'picAddVeh'))}"><option value="">${esc(t(kind === 'wpn' ? 'picAddWpn' : 'picAddVeh'))}</option>${from.length ? `<optgroup label="${esc(t('picFrom'))}">${from.join('')}</optgroup>` : ''}<optgroup label="${esc(t('picCat'))}">${cat(true)}</optgroup><optgroup label="${esc(t('picFoe'))}">${cat(false)}</optgroup></select>`;
    };
    return `<div class="manedit">${edit ? `<div class="quick"><input data-nm="${esc(n.id)}" maxlength="60" list="oePosts" value="${esc(n.name)}" aria-label="${esc(t('oeName'))}"><button data-do="again">${esc(t('bldAgain'))}</button><button data-do="off" class="danger">${esc(t('del'))}</button></div>` : ''}${list('wpn')}${list('veh')}</div>`;
  };
  const man = (n: OrgNode) => {
    // rühma-, kompanii- ja pataljoniülem ei ole jaoülem
    const high = n.lead && nodes.find((x) => x.id === n.parent)?.kind !== 'sqd', r = ROLES[roleOf(n)];
    return `<div class="man${n.id === pick ? ' on' : ''}"><div class="hd" data-drop="${esc(n.id)}">${grip(n)}<button data-n="${esc(n.id)}"><span class="ri ${side}${n.lead ? ' lead' : ''}" title="${esc(high ? n.name : nameOf(r))}"><i>${high ? 'Ü' : r.abbr}</i></span><span class="who">${esc(n.name)}${n.lead ? ' ★' : ''}</span><span class="with">${chips(n.kit)}</span></button></div>${n.id === pick && can ? editor(n) : ''}</div>`;
  };
  /** Jao tuli tavalise relvastusega jao suhtes, nagu see kaardile läheb. */
  const fire = (n: OrgNode) => {
    const guns = squadGuns(nodes, n.id), u = guns && { guns, type: 'inf' as const, hp: 100 };
    return u ? `<div class="common fire"><small>${esc(t('gunFire').replace('{n}', String(Math.round(gunFactor(u) * 100))).replace('{a}', antiTank(u)!.reach ? `${antiTank(u)!.reach} m` : t('gunNoAt')))}</small>${info('gunFire')}</div>` : '';
  };
  /** Jagu: kõik võitlejad; pooljagu on oma pealkirja all. */
  const squad = (n: OrgNode): string => `<div class="ucard${n.id === pick ? ' on' : ''}">${head(n, 22)}${fire(n)}${shared(n)}${posts(n.id).map(man).join('')}${units(n.id).map((h) => `<div class="halfu">${head(h, 15)}${shared(h)}${posts(h.id).map(man).join('')}${plus(h)}</div>`).join('')}${plus(n)}</div>`;
  /** Rühm ja kõrgem: ülemad ning alluvad üksused ühe reana, sisse saab klõpsuga. */
  const unit = (n: OrgNode): string => `<div class="ucard">${head(n, 24)}${shared(n)}${posts(n.id).map(man).join('')}${units(n.id).map((k) => `<div class="hd" data-drop="${esc(k.id)}">${grip(k)}<button class="sub" data-n="${esc(k.id)}">${pic(unitKey(nodes, k), side, ECHELON[k.kind], 15)}<span class="who">${esc(k.name)}</span><span class="with">${chips({ veh: sumKits([k.kit, ...below(k.id).map((x) => x.kit)]).veh, wpn: k.kind === 'sqd' ? [] : k.kit?.wpn ?? [] })}</span></button></div>`).join('')}${plus(n)}</div>`;
  const path: OrgNode[] = [];
  for (let n = nodes.find((x) => x.id === top.parent); n; n = nodes.find((x) => x.id === n!.parent)) path.unshift(n);
  const total = sumKits([top, ...below(top.id)].map((n) => n.kit)), deal = can ? dealable(nodes, top.id).length : 0;
  return `<div class="pic" id="orgPic">${path.length ? `<nav class="path">${path.map((n) => `<button data-n="${esc(n.id)}">${esc(n.name)}</button><span>›</span>`).join('')}<b>${esc(top.name)}</b></nav>` : ''}
    ${edit ? `<div class="build"><button data-do="text" class="${b!.text ? 'on' : ''}" aria-expanded="${!!b!.text}">${esc(t('bldText'))}</button>${info('bldText')}<label class="chk"><input type="checkbox" data-same ${b!.same ? 'checked' : ''}> ${esc(t('bldSame').replace('{n}', String(b!.peers)))}</label>${info('bldSame')}</div>${b!.text}` : ''}
    <div class="ucard top">${head(top, 30)}${shared(top)}${total.veh.length + total.wpn.length ? `<div class="common"><small>${esc(t('picTotal'))}</small>${chips(total)}</div>` : ''}${deal > 1 ? `<button data-deal="${esc(top.id)}">${esc(t('picDealAll' as Key).replace('{n}', String(deal)))}</button>` : ''}${posts(top.id).map(man).join('')}${plus(top)}</div>
    <div class="ugrid">${units(top.id).map((n) => (n.kind === 'sqd' ? squad(n) : unit(n))).join('')}</div></div>`;
}

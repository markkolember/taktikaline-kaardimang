/**
 * KIHT: FRONTEND. Selgitused i-tähe taga: väike nupp kirje kõrval, klõps või hiir peale näitab, mida sellega mõeldakse.
 * Tekstid on siin ühes kohas (eesti ja inglise keeles), nii et neid on lihtne täiendada ja parandada.
 * info('võti') lisab nupu; kui võtit pole, ei lisata midagi.
 */
import { lang } from './i18n';

type Txt = { et: string; en: string };
const H: Record<string, Txt> = {
  // --- vasak: käsk ja selle punktid
  'sec.ord': { et: 'Kõrgema ülema käsk, mille alusel sa planeerid. Ühises mängus kirjutab selle admin kummalegi poolele eraldi.', en: 'The higher commander’s order you plan from.' },
  'sec.own': { et: 'Minu käsk: sinu enda käsk alluvatele. Tee enne lahenduskäik.', en: 'Your own order to your subordinates.' },
  'sec.adm': { et: 'Admin: mida mängijad ja sina näed, korrektuurid pausi ajal ja hetke olukorra salvestamine.', en: 'Admin: visibility, corrections while paused and saving the situation.' },
  'sec.env': { et: '0. Keskkond: ilm, valgus, maastik ja muu, mis mõjutab kõiki pooli (nähtavus, liikumine, side).', en: '0. Environment: weather, light, terrain and anything else that affects all sides.' },
  'sec.sit': { et: '1. Olukord: vastase jõud, asukoht ja tõenäoline tegevus ning omade naaberüksused ja toetus.', en: '1. Situation: enemy forces, location and likely action, plus own neighbours and support.' },
  'sec.up': { et: '2. Kõrgema ülema tahe: mida ülem tahab saavutada ja miks. Selle järgi otsustad ka siis, kui olukord muutub.', en: '2. Higher commander’s intent: what is to be achieved and why.' },
  'sec.bat': { et: '3. Lahinguplaan: kuidas ülesanne täidetakse ja mis on iga allüksuse ülesanne. Nooled ja alad joonistad kaardile siit.', en: '3. Battle plan: how the mission is done and the task of each sub-unit.' },
  'sec.time': { et: '3.1 Ajagraafik ja etapijooned: millal mis toimub ja millise joone ületamine alustab järgmist etappi.', en: '3.1 Timeline and phase lines: when things happen and which line starts the next phase.' },
  'sec.fire': { et: '3.2 Tuletoetus: kaudtule ülesanded, sihtmärgid ja millal tuli avatakse (kellaaeg, vastane lähedal või käsu peale).', en: '3.2 Fire support: indirect fire tasks, targets and triggers.' },
  'sec.sup': { et: '4. Tagamine: laskemoon, toit, vesi, kütus, haavatute evakuatsioon ja remont.', en: '4. Sustainment: ammunition, food, water, fuel, casualty evacuation and repair.' },
  'sec.sig': { et: '5. Side ja juhtimine: ülema asukoht, asendaja, sidevahendid, kutsungid ja kokkulepitud märguanded.', en: '5. Signal and command: commander’s location, deputy, means, call signs and signals.' },
  'sec.sol': { et: 'Lahenduskäik: sinu enda mõttekäik käsu põhjal – järeldused, vastase tõenäoline manööver, võtmemaastik ja ülesanded jagudele.', en: 'Your solution: your own reasoning from the order.' },
  'sec.tom': { et: 'Taktikaline otsustusmäng: kõigepealt aeg ülesande lahtimõtlemiseks, siis plaani tegemiseks, siis lahing.', en: 'Tactical decision game: first time to think, then to plan, then the battle.' },
  // --- mängu ajal
  'sec.run': { et: 'Mängu kell, paus, kiirus ja ajahüpe. Kiirust ja hüpet muudab ainult mängu looja või admin.', en: 'Game clock, pause, speed and time jump.' },
  'sec.orders': { et: 'Käsud valitud üksusele. Vali üksus kaardil või nimekirjast ja siis käsk; marsruudi puhul klõpsa kaardil punktid.', en: 'Orders for the selected unit.' },
  'sec.units': { et: 'Sinu juhitavad üksused. Ribad näitavad: roheline – elujõud, kollane – laskemoon, punane – maha surutud.', en: 'Units you command. Bars: health, ammunition, suppression.' },
  'sec.fir': { et: 'Planeeritud tuleülesanded. „Ava tuli“ annab käsu kohe, kui üksus on alles ja sinu juhtida.', en: 'Planned fire tasks.' },
  'sec.dmg': { et: 'Kahjude hindamine: oma kahjud täpselt, vastase kahjud ainult selle järgi, mida oma üksused või droonid nägid.', en: 'Damage assessment.' },
  'sec.rep': { et: 'Ettekanded: mida üksused nägid ja mis juhtus. Klõps ettekandel viib kaardil selle kohta.', en: 'Reports. Click one to go there on the map.' },
  'sec.brief': { et: 'Mängu alguses kehtinud käsk ja lahenduskäik lugemiseks.', en: 'The order and solution in force at the start.' },
  'sec.props': { et: 'Valitud tingmärgi või üksuse andmed: tüüp, nimi, struktuuri koht ja mängu seaded.', en: 'Details of the selected symbol or unit.' },
  // --- parem: struktuur, kihid, fail, seaded, mäng
  'sec.org': { et: 'Struktuur: üksuste puu brigaadist lahingpaarini, nende masinad ja relvad. Admin muudab seda „Muuda struktuuri“ alt.', en: 'Structure: the unit tree from brigade to combat pair, with vehicles and weapons.' },
  'sec.layers': { et: 'Plaani kihid: joonistuste ja tingmärkide rühmad. Aktiivsele kihile (●) läheb kõik uus; linnuke peidab või näitab kihti.', en: 'Plan layers: groups of drawings and symbols.' },
  'sec.file': { et: 'Plaani salvestamine, avamine, eksport ja import failina.', en: 'Save, open, export and import plans.' },
  'sec.config': { et: 'Vaate seaded: 3D, tingmärkide suurus ja mis suumil mida koondatakse.', en: 'Map and view settings.' },
  'sec.game': { et: 'Mängu seaded ja mängud: mänguala, ilm, raskusaste, nähtavus ning mängu loomine ja jagamine.', en: 'Game settings and games.' },
  'sec.tools': { et: 'Tööriistad: vali ja nihuta, lisa tingmärk, marsruut, kustuta, võta tagasi. Valitud tööriist on kollane.', en: 'Tools. The active tool is yellow.' },
  // --- kaart ja kihid
  basemap: { et: 'Aluskaart on alumine pilt: ortofoto, Eesti kaart, topograafiline, põhikaart jne. Korraga võib olla mitu; ülemise läbipaistvust muutes paistab alumine läbi.', en: 'The base map. You can stack several and change their transparency.' },
  analysis: { et: 'Analüüsi arvutab mäng ise reeglite järgi, välist tehisaru ei kasutata. Tõenäoline manööver on vastase kiireim tee eesmärgile; ohtlikem on tee, mida meie üksused ei näe ega oota. Arvesse läheb ainult see vastane, kellest sinu pool teab.', en: 'The game computes this itself by rules; no external AI is used. The likely manoeuvre is the enemy\'s fastest way to the objective; the most dangerous one avoids what our units see and expect. Only enemies your side knows about are used.' },
  overlays: { et: 'Pealiskihid on aluskaardi peal ja neid võib olla mitu korraga, näiteks teed, kõrgusjooned või mullakaart. Liuguriga saab muuta läbipaistvust.', en: 'Overlays on top of the base map; several at once.' },
  mgrs: { et: 'MGRS on NATO koordinaatide kirjapilt (nt 35V LF 72106 90881). Võrgu joonte vahe sõltub suumist: 100 km, 10 km, 1 km või 100 m. Joone number on ida- või põhjakoordinaat 100 km ruudu sees; ruudu tähis (35V LF) on ruudu keskel.', en: 'MGRS is the NATO grid reference. Line spacing follows zoom.' },
  relief: { et: '3D-kaart: maapind tõuseb kõrguste järgi ja kaart kallutatakse. Paremat hiireklahvi hoides saab pöörata ja kallutada.', en: '3D map: terrain is raised by height and the map tilts.' },
  exag: { et: 'Kõrguste võimendus: mitu korda kõrgusi suurendatakse, et Eesti madal reljeef paremini paistaks. 1× on tegelik.', en: 'Height exaggeration. 1× is real.' },
  buildings3d: { et: 'Hooned kõrgusega 3D-s. Kasutab serveris olevat Maa-ameti 3D hoonete faili, selle puudumisel OpenStreetMapi.', en: 'Buildings in 3D.' },
  showTerrain: { et: 'Näitab värvidega, kuidas mäng maastikku loeb: mets, asula, vesi, soo, teed.', en: 'Shows how the game reads the terrain.' },
  assist: { et: 'Abiline: mängu ajal väikesed vihjed, mida võiks teha (näiteks kaevu sisse või varjestu).', en: 'Hints during the game.' },
  symbolSize: { et: 'Tingmärkide suurus pikslites kõigil suumidel.', en: 'Symbol size in pixels.' },
  levels: { et: 'Koondamine suumi järgi: kaugemalt vaates liidetakse väiksemad üksused suuremaks märgiks. Arv on mehi tasemel ja „alates suumist“ millal tase eraldi paistab.', en: 'Aggregation by zoom.' },
  // --- struktuuri redaktor ja varustus
  lead: { et: 'Ülem: see ametikoht juhib kogu oma üksust. Mängija, kes valib selle rolli, käsutab kõiki selle üksuse alluvaid.', en: 'Leader: this position commands the whole unit.' },
  pair: { et: 'Lahingpaar: kaks sama jao või pooljao võitlejat, kes liiguvad ja katavad teineteist. Lähimal suumil näidatakse paari koos.', en: 'Combat pair: two soldiers who move and cover each other.' },
  addBde: { et: 'Lisab praeguse pataljoni kohale brigaadi. Kõik alluvad jäävad oma kohale; brigaadi alla saab lisada teisi pataljone ja kompaniisid.', en: 'Adds a brigade above the battalion.' },
  oeCount: { et: 'Mitu üksust korraga lisatakse või kopeeritakse, näiteks 3 jagu korraga.', en: 'How many to add or copy at once.' },
  oeUnder: { et: 'Kellele see üksus allub. Muutmine tõstab üksuse koos alluvatega teise ülema alla.', en: 'Who this unit is subordinate to.' },
  kit: { et: 'Varustus: üksuse masinad ja relvad. Vali kataloogist või kirjuta oma rida. Kataloogi arvud on avalike andmete ligikaudsed väärtused – muuda need vastavaks.', en: 'Equipment: the unit’s vehicles and weapons.' },
  kitN: { et: 'Mitu tükki seda masinat või relva üksusel on.', en: 'How many the unit has.' },
  kitRng: { et: 'Laskekaugus meetrites. Vähim: lähemale ei saa (nt granaat ei jõua lennul laeta). Optimaalne: kaugus, kus tabamus on kindel. Maksimaalne: kõige kaugem, kuhu üldse mõjub.', en: 'Range in metres: minimum, optimal, maximum.' },
  kitEff: { et: 'Mõju raadius meetrites sihtmärgi kaitse järgi: varjeta (lagedal), varjes (seina või puu taga), kaevunult (kaevikus) ja soomuse taga. Tühi = ei mõju, 0 = mõjub ainult otsetabamusel.', en: 'Effect radius by target protection. Empty = no effect, 0 = direct hit only.' },
  kitCap: { et: 'Võimekuse kirjeldus vabas vormis: mille vastu relv sobib, piirangud, laskemoona liigid jms.', en: 'Free-text capability description.' },
  kitNote: { et: 'Märkus kogu üksuse varustuse kohta (nt mis on puudu või mis on antud juurde).', en: 'Note about the unit’s equipment.' },
  kitSum: { et: 'Kõigi selle üksuse alluvate masinad ja relvad kokku liidetud.', en: 'Total of all sub-units.' },
  tpl: { et: 'Tüüpstruktuur on valmis puu (nt motolaskurpataljon), mille saab ühe klõpsuga kasutusele võtta. „Muuda“ avab selle redaktoris; valmis tüüp avaneb koopiana ja originaal jääb alles.', en: 'Template structure. Ready-made types open as a copy.' },
  forces: { et: 'Tüüpüksused: vali tüüp, pool ja suurus ning klõpsa kaardil – rühm või kompanii koos toetusega tuleb kaardile rivisse.', en: 'Place a ready-made unit on the map.' },
};

/** Selgituse number (1, 2, …) faili järjekorras: Markko saab parandusi anda numbri järgi („i 12: …“). Uued lisa lõppu, et numbrid ei muutuks. */
const NUM = new Map(Object.keys(H).map((k, i) => [k, i + 1]));
export const helpNumber = (key: string) => NUM.get(key) ?? 0;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const helpText = (key: string) => { const h = H[key]; return h ? (lang() === 'en' ? h.en : h.et) : ''; };
const numbered = (key: string) => `i ${helpNumber(key)}. ${helpText(key)}`;
/** i-nupp kirje taha. Span (mitte nupp), et see ei segaks nuppude klõpsukäsitlejaid. */
export const info = (key: string) => {
  const s = helpText(key) && numbered(key);
  return s ? `<span class="info" role="button" tabindex="0" data-info="${esc(key)}" title="${esc(s)}" aria-label="${esc(s)}">i</span>` : '';
};

let pop: HTMLDivElement | null = null;
const close = () => { pop?.remove(); pop = null; };
function show(el: HTMLElement) {
  const key = el.dataset.info!, was = pop?.dataset.key;
  close();
  if (was === key) return;
  pop = document.createElement('div');
  pop.className = 'infopop'; pop.dataset.key = key; pop.setAttribute('role', 'tooltip');
  const no = document.createElement('b');
  no.className = 'infono'; no.textContent = `i ${helpNumber(key)}`;
  pop.append(no, document.createTextNode(helpText(key)));
  document.body.appendChild(pop);
  const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px`;
  pop.style.top = `${r.bottom + 6 + h > innerHeight ? r.top - h - 6 : r.bottom + 6}px`;
}

/** Üks kord rakenduse alguses: klõps i-l näitab selgitust ega vajuta seda, mille sees i on. */
export function initHelp() {
  const hit = (e: Event) => (e.target as HTMLElement).closest?.<HTMLElement>('[data-info]');
  document.addEventListener('click', (e) => {
    const el = hit(e);
    if (el) { e.preventDefault(); e.stopPropagation(); show(el); } else if (pop && !(e.target as HTMLElement).closest('.infopop')) close();
  }, true);
  // vajutus ka juba enne klõpsu, et sektsiooni pealkiri või linnuke ei reageeriks
  document.addEventListener('pointerdown', (e) => { if (hit(e)) e.stopPropagation(); }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    const el = hit(e);
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); show(el); }
  }, true);
  addEventListener('resize', close);
}

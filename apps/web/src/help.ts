/**
 * KIHT: FRONTEND. Selgitused i-tähe taga: väike nupp kirje kõrval, klõps või hiir peale näitab, mida sellega mõeldakse.
 * Tekstid on siin ühes kohas (eesti ja inglise keeles), nii et neid on lihtne täiendada ja parandada.
 * info('võti') lisab nupu; kui võtit pole, ei lisata midagi.
 * Sisestusväljad saavad i ise (fieldhelp.ts), nende tekstid on failis fieldtext.ts.
 */
import { initFieldHelp } from './fieldhelp';
import { fieldText } from './fieldtext';
import { lang } from './i18n';
import { codeHtml, infoCode } from './labels';

type Txt = { et: string; en: string };
const H: Record<string, Txt> = {
  // --- vasak: käsk ja selle punktid
  'sec.ord': { et: 'Kõrgema ülema viie punkti käsk või eelkäsk (WARNO), mille alusel sa planeerid. Ühises mängus tuleb siia ise sinu otsese ülema käsk (tema osa D), kui ta on selle kirjutanud; muidu on siin mängu juhi käsk. Sinu enda varem kirjutatu ja mängu juhi käsk jäävad selle alla lugemiseks. Üleval on väli terve käsu või WARNO jaoks, all punktid B0–B5. Kui ülem käsku andnud ei ole, võid selle ise kirjutada: juurde tuleb märge, kelle käsk see on (1 aste kõrgem ülem, nt 1k kü). Võid selle osa ka tühjaks jätta.', en: 'The higher commander’s five-point order or warning order you plan from. The box on top takes a whole order or WARNO, points B0–B5 are below. If no order was given, you can write it yourself; it is marked with the commander one level up. You can also leave this part empty.' },
  'sec.drones': { et: 'FPV ja ISR droonide plaan: positsioonid, kanalid, ajad, tule alustamise joon, teavitamine, sagedused ja kõrgused. Väljad on vaba tekst.', en: 'FPV and ISR drone plan. All fields are free text.' },
  'sec.ordMap': { et: 'Ülevalt määratud vastutusalad, objektid ja jooned. Joonistab see, kes kirjutab kõrgema ülema käsku; vastane neid ei näe.', en: 'Areas of responsibility, objectives and lines set from above. Drawn by whoever writes the higher order; the enemy never sees them.' },
  'sec.ordEnv': { et: 'Kõrgema ülema käsu punkt 0: maastik, ilm, valge aeg ja elanikud.', en: 'Point 0 of the higher order: terrain, weather, light and population.' },
  'sec.ordSit': { et: 'Kõrgema ülema käsu punkt 1: vastane ja omad.', en: 'Point 1 of the higher order: enemy and own forces.' },
  'sec.ordUp': { et: 'Kõrgema ülema käsu punkt 2: mida ülem tahab saavutada ja mis on sinu ülesanne.', en: 'Point 2 of the higher order: what the commander wants to achieve and your mission.' },
  'sec.ordBat': { et: 'Kõrgema ülema käsu punkt 3: kuidas lahingut peetakse, kes mida teeb ja millal.', en: 'Point 3 of the higher order: how the battle is fought, who does what and when.' },
  'sec.ordSup': { et: 'Kõrgema ülema käsu punkt 4: laskemoon, varustus ja haavatud.', en: 'Point 4 of the higher order: ammunition, supplies and casualties.' },
  'sec.ordSig': { et: 'Kõrgema ülema käsu punkt 5: side ja juhtimine.', en: 'Point 5 of the higher order: signal and command.' },
  'sec.ordFoe': { et: 'Muu vastase analüüs: alad ja märkused. Siia kuuluvad ka D1.2 ja D1.3 all joonistatu. Teine pool seda ei näe.', en: 'Other enemy estimate: areas and notes. The other side never sees it.' },
  'sec.own': { et: 'Minu käsk alluvatele punktide 0–6 järgi. Ühises mängus näevad sinu otsesed alluvad seda ise oma osas B (pärast „Salvesta mäng“, TOM-is kohe). Iga punkti taga on selle etapi tööriistad. Tee enne lahenduskäik (C) ja vajuta siis „Emuleeri“: ülema käsu read B0–B5 ja lahenduskäik lähevad siia õigetele väljadele. Seejärel muuda käsk oma üksusele sobivaks. Olemasolev tekst jääb alles, teine vajutus sama teksti ei lisa ja kõik saab ühe klõpsuga tagasi võtta. Kaardijooniseid ei kopeerita.', en: 'Your order to subordinates, points 0–6. In a shared game your direct subordinates see it in their part B by itself (after saving the game, in TOM at once). Each point holds the tools for that step. “Emulate” copies the higher order (B0–B5) and the solution (C) into the right fields here; existing text stays and one undo takes it back.' },
  'sec.adm': { et: 'Admin: mida mängijad ja sina näed, korrektuurid pausi ajal ja hetke olukorra salvestamine.', en: 'Admin: visibility, corrections while paused and saving the situation.' },
  'sec.env': { et: 'Keskkond: ilm, valgus, maastik ja muu, mis mõjutab kõiki pooli (nähtavus, liikumine, side).', en: 'Environment: weather, light, terrain and anything else that affects all sides.' },
  'sec.sit': { et: 'Olukord: vastase jõud, asukoht ja tõenäoline tegevus ning omade naaberüksused ja toetus.', en: 'Situation: enemy forces, location and likely action, plus own neighbours and support.' },
  'sec.up': { et: 'Kõrgema ülema tahe: mida ülem tahab saavutada ja miks. Tekst tuleb siia ise osast B2, sina lisad ainult oma ülesande. Selle järgi otsustad ka siis, kui olukord muutub.', en: 'Higher commander’s intent: what is to be achieved and why.' },
  'sec.bat': { et: 'Lahinguplaan: ülema kavatsus, ülesanded üksuste kaupa, positsioonid, manööver, Timeline ja tuletoetus.', en: 'Battle plan: intent, tasks per unit, positions, manoeuvre, timeline and fires.' },
  'sec.tl': { et: 'Timeline. Sündmused leitakse käskudest ise: kellaajad (10:30, kell 10.30, 10:30–11:00), H-tunni ajad (H+30, H-15) ja „45 minutit pärast lahingu algust“, lisaks punkti D3.4 tegevused ja kellaajaga tuleülesanded. Klõps sündmusel näitab tervet teksti.', en: 'Timeline. Events are found in the orders by themselves: clock times (10:30, at 1030, 10:30–11:00), H-hour times (H+30, H-15) and “45 minutes after the battle starts”, plus the activities in D3.4 and timed fire tasks. Click an event to see its full text.' },
  'sec.time': { et: 'Timeline ja etapijooned: millal mis toimub ja millise joone ületamine alustab järgmist etappi.', en: 'Timeline and phase lines: when things happen and which line starts the next phase.' },
  'sec.fire': { et: 'Tuletoetus: kaudtule ülesanded, sihtmärgid ja millal tuli avatakse (kellaaeg, vastane lähedal või käsu peale).', en: 'Fire support: indirect fire tasks, targets and triggers.' },
  'sec.sup': { et: 'Tagamine: laskemoon, toit, vesi, kütus, haavatute evakuatsioon ja remont.', en: 'Sustainment: ammunition, food, water, fuel, casualty evacuation and repair.' },
  'sec.sig': { et: 'Side ja juhtimine: ülema asukoht, asendaja, sidevahendid, kutsungid ja kokkulepitud märguanded.', en: 'Signal and command: commander’s location, deputy, means, call signs and signals.' },
  'sec.sol': { et: 'Otsustusprotsess ja lahenduskäik: 15 minutit esmaseks lahtimõtestamiseks ja 30 minutit paiknemisskeemiks (ajad on fikseeritud). Kell on ülaribal: selle kõrval on nupp „Alusta“ ja hiljem „2. etapp“. Kell loeb aega tagurpidi; kui aeg on läbi, läheb see punaseks ja näitab üle läinud aega. KOOSTA: VA tõenäoline manööver, võtmemaastik, ülesanded jagudele, positsioonid, koondtulealad, pioneeri- ja kaudtulekavand, probleemid. KIRJELDA: 5 olulisimat järeldust, HVT, HPT, ISR ja FPV.', en: 'Decision process and solution: 15 minutes to think and 30 minutes to plan (fixed). The clock is in the top bar: start it with “Start” next to it, then move on to stage 2. It counts down; when time is up it turns red and shows the overrun.' },
  'sec.tom': { et: 'Taktikaline otsustusmäng: kõigepealt esmane lahtimõtestamine, siis paiknemisskeem, siis lahing. Kell on ülal. Kui aeg on läbi, loeb see punaselt edasi; järgmine etapp algab, kui pooled on valmis või mängu juht seda alustab.', en: 'Tactical decision game: first time to think, then to plan, then the battle.' },
  // --- mängu ajal
  'sec.run': { et: 'Mängu kell, paus, kiirus ja ajahüpe. Kiirust ja hüpet muudab ainult mängu looja või admin.', en: 'Game clock, pause, speed and time jump.' },
  'sec.orders': { et: 'Käsud valitud üksusele. Vali üksus kaardil või nimekirjast ja siis käsk; marsruudi puhul klõpsa kaardil punktid.', en: 'Orders for the selected unit.' },
  'sec.units': { et: 'Sinu juhitavad üksused. Ribad näitavad: roheline – elujõud, sinine – laskemoon, oranž – maha surutud.', en: 'Units you command. Bars: health, ammunition, suppression.' },
  'sec.fir': { et: 'Planeeritud tuleülesanded. „Ava tuli“ annab käsu kohe, kui üksus on alles ja sinu juhtida.', en: 'Planned fire tasks.' },
  'sec.dmg': { et: 'Kahjude hindamine: oma kahjud täpselt, vastase kahjud ainult selle järgi, mida oma üksused või droonid nägid.', en: 'Damage assessment.' },
  'sec.rep': { et: 'Ettekanded: mida üksused nägid ja mis juhtus. Klõps ettekandel viib kaardil selle kohta.', en: 'Reports. Click one to go there on the map.' },
  'sec.brief': { et: 'Mängu alguses kehtinud käsk ja lahenduskäik lugemiseks.', en: 'The order and solution in force at the start.' },
  'sec.props': { et: 'Valitud tingmärgi või üksuse andmed: tüüp, nimi, struktuuri koht ja mängu seaded.', en: 'Details of the selected symbol or unit.' },
  // --- parem: struktuur, kihid, fail, seaded, mäng
  'sec.org': { et: 'Struktuur: üksuste puu brigaadist lahingpaarini, nende masinad ja relvad. Admin muudab seda halduse lehel (X).', en: 'Structure: the unit tree from brigade to combat pair, with vehicles and weapons.' },
  'sec.layers': { et: 'Plaani kihid: joonistuste ja tingmärkide rühmad. Aktiivsele kihile (●) läheb kõik uus; linnuke peidab või näitab kihti.', en: 'Plan layers: groups of drawings and symbols.' },
  'sec.file': { et: 'Plaani salvestamine, avamine, eksport ja import failina.', en: 'Save, open, export and import plans.' },
  'sec.config': { et: 'Vaate seaded: 3D, tingmärkide suurus ja mis suumil mida koondatakse.', en: 'Map and view settings.' },
  // --- kaart ja kihid
  basemap: { et: 'Aluskaart on alumine pilt: ortofoto, Eesti kaart, topograafiline, põhikaart jne. Korraga võib olla mitu; ülemise läbipaistvust muutes paistab alumine läbi.', en: 'The base map. You can stack several and change their transparency.' },
  analysis: { et: 'Analüüsi arvutab mäng ise reeglite järgi, välist tehisaru ei kasutata. Tõenäoline manööver on vastase kiireim tee eesmärgile; ohtlikem on tee, mida meie üksused ei näe ega oota. Arvesse läheb ainult see vastane, kellest sinu pool teab.', en: 'The game computes this itself by rules; no external AI is used. The likely manoeuvre is the enemy\'s fastest way to the objective; the most dangerous one avoids what our units see and expect. Only enemies your side knows about are used.' },
  kiled: { et: 'AK-märkega (asutusesiseseks kasutamiseks) dokumente siia sisestada ei tohi. Lisa oma arvutist JPG, PNG või PDF ja pane see kaardile kahe punkti järgi: klõps kilel, klõps samal kohal kaardil, siis teine punkt samamoodi. Vali kaks koordinaatvõrgu ristumiskohta, mis on teineteisest võimalikult kaugel. Kile on ainult selles brauseris: faili, selle nime ega asukohta ei saadeta serverisse, plaani ega teistele mängijatele ning kaardipildi (PNG) allalaadimisel jääb kile välja. Lehe sulgemisel kile kaob. „Jäta alles“ hoiab seda selle arvuti brauseris, kuni sa selle siit kustutad või brauseri andmed tühjendad. Kui mängu veebiaadress muutub, ei ole vana aadressi all hoitud kile enam siit näha ega kustutatav: kustuta see enne.', en: 'Documents marked AK (for internal use only) must not be inserted here. Add a JPG, PNG or PDF from your computer and place it by two points: click the overlay, click the same spot on the map, then the second point the same way. Choose two grid crossings as far apart as possible. The overlay stays in this browser only: the file, its name and its position are not sent to the server, the plan or other players, and it is left out of the downloaded map image (PNG). It disappears when the page is closed. “Keep” stores it in this computer’s browser until you delete it here or clear the browser data. If the web address of the game changes, an overlay kept under the old address can no longer be seen or deleted here: delete it first.' },
  overlays: { et: 'Pealiskihid on aluskaardi peal ja neid võib olla mitu korraga, näiteks teed, kõrgusjooned või mullakaart. Liuguriga saab muuta läbipaistvust.', en: 'Overlays on top of the base map; several at once.' },
  mgrs: { et: 'MGRS on NATO koordinaatide kirjapilt (nt 35V LF 72106 90881). Võrgu joonte vahe sõltub suumist: 100 km, 10 km, 1 km või 100 m. Joone number on ida- või põhjakoordinaat 100 km ruudu sees; ruudu tähis (35V LF) on ruudu keskel.', en: 'MGRS is the NATO grid reference. Line spacing follows zoom.' },
  relief: { et: '3D-kaart: maapind tõuseb kõrguste järgi ja kaart kallutatakse. Paremat hiireklahvi hoides saab pöörata ja kallutada.', en: '3D map: terrain is raised by height and the map tilts.' },
  exag: { et: 'Kõrguste võimendus: mitu korda kõrgusi suurendatakse, et Eesti madal reljeef paremini paistaks. 1× on tegelik.', en: 'Height exaggeration. 1× is real.' },
  buildings3d: { et: 'Hooned kõrgusega 3D-s. Kasutab serveris olevat Maa-ameti 3D hoonete faili, selle puudumisel OpenStreetMapi.', en: 'Buildings in 3D.' },
  pass: { et: 'Värv näitab, kas valitud liikuja saab läbi: roheline läbitav, kollane aeglane (alla 60% tema põhikiirusest), punane läbimatu. Muster näitab, mis maastik see on. Kiirused on samad, millega üksused mängus liiguvad kuival tasasel maal; vihm, lumi, tõus ja tempo muudavad neid. Halduses muudetud läbivus kehtib ka siin. Ratassoomuk on Pasi, roomiksoomuk CV90, veok Sisu; teised masinad on rippmenüüs.', en: 'Colour shows whether the chosen mover gets through: green passable, yellow slow (below 60% of its base speed), red impassable. The pattern shows the kind of ground. Speeds are the ones units use in the game on dry level ground.' },
  showTerrain: { et: 'Näitab värvidega, kuidas mäng maastikku loeb: mets, asula, vesi, soo, teed.', en: 'Shows how the game reads the terrain.' },
  symbolSize: { et: 'Tingmärkide suurus pikslites kõigil suumidel.', en: 'Symbol size in pixels.' },
  levels: { et: 'Koondamine suumi järgi: kaugemalt vaates liidetakse väiksemad üksused suuremaks märgiks. 1x on suum, kus iga jagu on eraldi märk. „Alates“ näitab, millisest suumist tase eraldi paistab; sama akna leiad kaardil suuminuppude kõrvalt.', en: 'Aggregation by zoom.' },
  // --- struktuuri redaktor ja varustus
  lead: { et: 'Ülem: see ametikoht juhib kogu oma üksust. Mängija, kes valib selle rolli, käsutab kõiki selle üksuse alluvaid.', en: 'Leader: this position commands the whole unit.' },
  pair: { et: 'Lahingpaar: kaks sama jao või pooljao võitlejat, kes liiguvad ja katavad teineteist. Lähimal suumil näidatakse paari koos.', en: 'Combat pair: two soldiers who move and cover each other.' },
  addBde: { et: 'Lisab praeguse pataljoni kohale brigaadi. Kõik alluvad jäävad oma kohale; brigaadi alla saab lisada teisi pataljone ja kompaniisid.', en: 'Adds a brigade above the battalion.' },
  oeCount: { et: 'Mitu üksust korraga lisatakse või kopeeritakse, näiteks 3 jagu korraga.', en: 'How many to add or copy at once.' },
  oeUnder: { et: 'Kellele see üksus allub. Muutmine tõstab üksuse koos alluvatega teise ülema alla.', en: 'Who this unit is subordinate to.' },
  kit: { et: 'Varustus: üksuse masinad ja relvad. Vali kataloogist või kirjuta oma rida. Kataloogi arvud on avalike andmete ligikaudsed väärtused – muuda need vastavaks.', en: 'Equipment: the unit’s vehicles and weapons.' },
  kitMan: { et: 'Selle võitleja enda relvad ja sõiduk. Siin saab muuta ka laskekaugust ja kirjeldust; kiiremini annad relva ja sõiduki pildil võitleja real.', en: 'This soldier’s own weapons and vehicle.' },
  picWpn: { et: 'Relv määrab võitleja rolli kaardil: kuulipildur, tankitõrjuja, täpsuslaskur või miinipildur. Ühisest varustusest võetud asi läheb jao ühiste asjade hulgast ära. Relv muudab ka jao tulejõudu (R2.11).', en: 'The weapon sets the soldier’s role on the map and changes the squad’s fire.' },
  bldAdd: { et: 'Iga klõps lisab ühe: mehe, masina või valmis üksuse koos tavalise koosseisuga. Aken jääb lahti, kuni sulged. Üksuse masina või relva saab siinsamas ükshaaval ära võtta.', en: 'Each click adds one soldier, vehicle or ready-made unit. The panel stays open until you close it.' },
  bldCopy: { et: 'Teeb valitud üksusest nii mitu koopiat koos kõigi meeste, masinate ja alluvatega. Number nimes läheb ise edasi.', en: 'Makes that many copies with all soldiers, vehicles and sub-units.' },
  bldSame: { et: 'Kui see on sees, läheb iga muudatus ka kõigisse üksustesse, mis olid enne muudatust täpselt samasugused. Sulgudes on nende arv. Juba erinevaks tehtud üksusi see ei puutu ja nupp „Võta tagasi“ tühistab kõik korraga.', en: 'When on, each change also goes to every unit that was exactly the same before. Undo reverts all at once.' },
  bldText: { et: 'Kirjuta koosseis loendina ja vaata kohe eelvaadet. „3 rühma“ teeb kolm ühesugust, „3. rühm“ on ühe rühma nimi. Mehe relva või auto võib kirjutada sulgudes: autojuht (auto, püstol). „Juhtkond“ läheb üksusele endale. Jagu, rühm ja kompanii, mille koosseisu ei kirjuta, saavad tavalise koosseisu. Kui esimene rida on pataljon, asendab tekst kogu struktuuri. Tekst jääb siia lehele, kuhugi seda ei saadeta.', en: 'Write the structure as a list (in Estonian) and check the preview. The text is read by rules on this page and is not sent anywhere.' },
  gunFire: { et: 'Jao tuli võrreldes tavalise relvastusega jaoga (100%). Loevad elus võitlejate relvad: kuulipilduja annab tuld nelja automaadi jagu ja kui kuulipildur langeb, kaob tema osa. Kaugema laskekaugusega relv laseb ka siis, kui teised veel ei ulatu. Tankitõrje kaugus näitab, kui kaugelt jagu soomukit tõsiselt kahjustab. Mees, kellele relva ei ole antud, loetakse tavalise relvaga. Püstol teise relva kõrval tuld ei muuda; ainsa relvana on see viiendik automaadi tulest ja loeb kuni oma suurima kauguseni (tavaliselt 50 m). Kaudtuli, droonid ja käsigranaadid seda arvu ei muuda. Kehtib jagudele, mis pannakse struktuurist kaardile pärast relvade andmist.', en: 'Squad fire compared with a normally armed squad (100%), from the weapons of living soldiers. Applies to squads placed from the structure after the weapons were given.' },
  board: { et: 'Masina juht on masina meeskonnas ja kohti ei võta; talle eraldi käske anda ei saa. Vajuta üksusel, kes peale läheb: lähedal olija läheb kohe peale, kaugemal olija tuleb enne jalgsi masina juurde. Kui kõik ei mahu, läheb peale nii suur osa jaost, kui on vabu kohti. Peale saab panna ka teise rühma mehi; mitme sõidu puhul saada auto tühjalt tagasi. Masina annab teise rühma alla selle ülem osas D1.4. „Sõida siia ja jalastu“ paneb mehed sihtkohas maha, „Sõida siia ja jää peale“ jätab nad masinasse. Kontakti sattudes tegutseb masin ise: sõidab varju, mehed tulevad maha, võtavad ringkaitse ja lasevad vastu. Sinu uus käsk peatab selle 3 minutiks.', en: 'The driver belongs to the vehicle crew, takes no seat and gets no other tasks. Press a unit to board it: a near one boards at once, a farther one walks to the vehicle first. If not everybody fits, as many men as there are free seats go. Men of any platoon can board; for several trips send the vehicle back empty. Its commander attaches the vehicle to another platoon in section D1.4. On contact the vehicle acts by itself: it drives to cover and the men dismount, form an all-round defence and return fire. Your new order stops this for 3 minutes.' },
  bags: { et: 'Liivakotid veoauto kastis. Kui kolm vastast laseb varitsusest autot, kus jagu peal istub, kaotab jagu ilma liivakottideta keskmiselt umbes 75% meestest, liivakottidega umbes 25%. Suurem varitsus teeb rohkem kahju. Jalgsi jaole need ei mõju. Valik tehakse enne mängu algust.', en: 'Sandbags on the truck bed. When three enemies ambush a truck carrying a squad, the squad loses on average about 75% of its men without sandbags and about 25% with them. A bigger ambush does more damage. Chosen before the game.' },
  picVeh: { et: 'Sõiduk tuleb jao juurde kaardile eraldi üksusena, kui jagu struktuurist kaardile paned. Maastikusõiduk ja KamAZ on mängus Sisu veoki ning BTR-82A MT-LB omadustega, sest neid mängus eraldi ei ole. MAN on eraldi veok, kuhu mahub terve jagu. Kaardil juba olevaid jagusid muudatus ei puuduta.', en: 'The vehicle appears on the map as a separate unit when the squad is placed from the structure.' },
  kitN: { et: 'Mitu tükki seda masinat või relva üksusel on.', en: 'How many the unit has.' },
  kitRng: { et: 'Laskekaugus meetrites. Vähim: lähemale ei saa (nt granaat ei jõua lennul laeta). Optimaalne: kaugus, kus tabamus on kindel. Maksimaalne: kõige kaugem, kuhu üldse mõjub.', en: 'Range in metres: minimum, optimal, maximum.' },
  kitEff: { et: 'Mõju raadius meetrites sihtmärgi kaitse järgi: varjeta (lagedal), varjes (seina või puu taga), kaevunult (kaevikus) ja soomuse taga. Tühi = ei mõju, 0 = mõjub ainult otsetabamusel.', en: 'Effect radius by target protection. Empty = no effect, 0 = direct hit only.' },
  kitCap: { et: 'Võimekuse kirjeldus vabas vormis: mille vastu relv sobib, piirangud, laskemoona liigid jms.', en: 'Free-text capability description.' },
  kitNote: { et: 'Märkus kogu üksuse varustuse kohta (nt mis on puudu või mis on antud juurde).', en: 'Note about the unit’s equipment.' },
  kitSum: { et: 'Kõigi selle üksuse alluvate masinad ja relvad kokku liidetud.', en: 'Total of all sub-units.' },
  tpl: { et: 'Tüüpstruktuur on valmis puu (nt motolaskurpataljon), mille saab ühe klõpsuga kasutusele võtta. „Muuda“ avab selle redaktoris; valmis tüüp avaneb koopiana ja originaal jääb alles.', en: 'Template structure. Ready-made types open as a copy.' },
  forces: { et: 'Tüüpüksused: vali tüüp, pool ja suurus ning klõpsa kaardil – rühm või kompanii koos toetusega tuleb kaardile rivisse.', en: 'Place a ready-made unit on the map.' },
  // --- mängu alustamine, liitumine ja salvestamine
  guest: { et: 'Mängu looja näeb kuuekohalist koodi pärast alustamist paremal osas K ja saadab selle sulle. Kirjuta kood ja mängijanimi, vali pool ja struktuuriüksus. Külaline näeb ainult seda ühte mängu ja oma poolt: plaane, salvestusi ega teisi mänge ta ei näe. Kood kehtib, kuni mäng lõpeb või aegub.', en: 'The creator sees the six-character code in K after starting and sends it to you. Type the code and a player name, then pick a side and a unit. A guest sees only this one game and their own side. The code works until the game ends or expires.' },
  newgame: { et: '1. Anna mängule nimi ja tähtaeg ning vali, kas mäng on privaatne või avalik. 2. Vali plaan või tee uus. 3. Vali struktuuriüksused. 4. Vali, kes mängivad, ja vajuta „Alusta mängu“. Mäng kasutab plaanist koopiat: plaan ja struktuuriüksused jäävad alles ka siis, kui mäng aegub või kustutatakse.', en: 'Name and expiry, plan, units, players, then start. The game uses a copy: plans and units stay even if the game is deleted.' },
  joincode: { et: 'Mängu looja näeb kuuekohalist koodi kohe pärast alustamist ja hiljem paremal osas K. Ta saadab koodi või lingi teisele mängijale. Teine mängija kirjutab koodi lahtrisse „Liitu koodiga“ ja vajutab „Liitu“. Kontota mängija valib sisselogimise lehel „Liitu koodiga“, kirjutab koodi ja mängijanime ning valib poole ja üksuse. Kood kehtib, kuni mäng lõpeb või aegub.', en: 'The creator sees the six-character code after starting and later in K, and sends the code or the link to the other player, who types it under “Join with a code”. Without an account the same choice is on the login page. The code works until the game ends or expires.' },
  watch: { et: 'Vaatleja näeb mõlema poole käske, üksusi, tööriistu ja muudatusi reaalajas, aga muuta ei saa ta midagi: ei anda käske, kirjutada plaani ega juhtida aega. Ta siseneb eraldi koodiga, mille teeb ja annab admin. Mängija tavaline kood vaatlejaks ei vii, ja kes on mängu vaatlejana näinud, see samas mängus enam mängijaks ei saa. Koodi tühistamisel lähevad vaatlejad mängust välja.', en: 'An observer sees both sides live but can change nothing. They enter with a separate code made by the admin. The ordinary game code never opens this view, and an observer cannot later join the same game as a player. Cancelling the code sends observers out.' },
  saving: { et: '1. Mustand: salvestub ise serverisse mõni sekund pärast iga muudatust ja kirjutab eelmise üle. 2. Varasemad seisud: alles on viimased 10, umbes iga 10 minuti järel. 3. Nimega plaan: tekib ainult siis, kui sa ise salvestad, ja seda ei kirjutata kunagi ise üle. 4. Mäng: alguse plaan ja kogu kulg salvestuvad ise, iga 10 sekundi järel sama koopia peale.', en: '1. The draft saves itself to the server a few seconds after every change. 2. The last 10 earlier states, about every 10 minutes. 3. A named plan is made only when you save it and is never overwritten by itself. 4. A game saves its starting plan and whole course by itself every 10 seconds.' },
  // --- menüüde osad ja käsu väljad
  'sec.role': { et: 'Kes sa selles mängus oled: pool, ametikoht ja üksus struktuuris. Mängu ajal rolli ei vahetata.', en: 'Who you are: side, post and unit. The role is locked during a game.' },
  'sec.make': { et: 'KOOSTA: mida sa valmis teed – VA tõenäoline manööver, võtmemaastik, ülesanded jagudele, positsioonid, koondtulealad, pioneerikavand, kaudtulekavand ning probleemid ja toetusvajadus.', en: 'PREPARE: what you produce from the order.' },
  'sec.tell': { et: 'KIRJELDA: 5 olulisimat järeldust olukorrahinnangust ning HVT, HPT, ISR ja FPV.', en: 'DESCRIBE: five key conclusions, HVT, HPT, ISR and FPV.' },
  'sec.foe': { et: 'VA üksused, keda sa tead: kus nad on ja kes on reservis. „Lisa VA märk“ paneb kaardile uue.', en: 'Known enemy units and adding new ones.' },
  'sec.coa': { et: 'VA tõenäoline manööver: kirjelda ja joonista kaardile nooltega. Nool tuleb VA värvi ja nimega „Tõenäoline“. Analüüsi kiht näitab mängu enda arvutatud varianti.', en: 'Likely enemy manoeuvre: describe it and draw it on the map.' },
  'sec.dng': { et: 'VA ohtlikeim manööver: mis teeks meile kõige rohkem kahju. Nool tuleb VA värvi ja nimega „Ohtlikeim“. Analüüsi kiht näitab mängu enda arvutatud varianti.', en: 'Most dangerous enemy manoeuvre: describe it and draw it on the map.' },
  'sec.ours': { et: 'Omad üksused ja naabrid: kes on kaardil, reservis või veel paigutamata ning kes on ajutiselt juurde antud.', en: 'Own units and neighbours.' },
  'sec.troops': { et: 'Iga üksuse ülesanne käsu tekstina: mida, kellega, miks ja mis lõppseisuni. Missiooni annad üksusele klõpsuga selle märgil kaardil.', en: 'Each unit\'s task as order text. Give a mission by clicking the unit on the map.' },
  'sec.pos': { et: 'Omade positsioonid: vastutusalad ja piirid, maastiku läbitavus, oma üksuste märgid ning kaevikud ja tõkked.', en: 'Own positions: areas of responsibility, trafficability, units, trenches and obstacles.' },
  'sec.man': { et: 'Omade manööver: löögisuunad, marsruudid ja taktikalised tegevused.', en: 'Own manoeuvre: axes, routes and tactical tasks.' },
  'sec.log': { et: 'Mis mängus juhtus: ettekanded ja kahjud.', en: 'What happened: reports and damage.' },
  'sec.aar': { et: 'Kelle silmadega ja kui kiiresti salvestust vaadata.', en: 'Whose view and how fast to watch the recording.' },
  'sec.aarcmd': { et: 'Mida arvuti ülem otsustas ja miks.', en: 'What the computer commander decided.' },
  'sec.aarplan': { et: 'Kuidas plaan samm-sammult tekkis.', en: 'How the plan came about step by step.' },
  'sec.aarord': { et: 'Kõik antud käsud kellaajaga.', en: 'All orders with time.' },
  'sec.aarcmp': { et: 'Plaani ja tegelikkuse võrdlus.', en: 'Plan compared with reality.' },
  'sec.acts': { et: 'Vaatlejale: milliseid käske mõlema poole mängijad annavad, uuem ees. Nimekiri algab hetkest, mil vaatleja tuli.', en: 'For the observer: the orders players of both sides give, newest first.' },
  'sec.aardmg': { et: 'Kõik kahjud põhjuse ja ajaga.', en: 'All damage with cause and time.' },
  'sec.players': { et: 'Kes kelle vastu mängib: arvuti arvuti vastu (vaatab admin, algab kiirusega 5×, mida saab osas G muuta), inimene arvuti vastu, inimene inimese vastu või inimesed nii, et arvuti juhib mängijata üksusi.', en: 'Who plays whom: computer v computer (the admin watches), human v computer, human v human, or humans with computer help.' },
  'sec.games': { et: 'Salvestatud mängud ja plaanid: ava, jätka, salvesta või jaga osalejatele.', en: 'Saved games and plans.' },
  'sec.replay': { et: 'Mängitud mängude vaatamine ja taasesitamine ning uus mäng varem salvestatud olukorrast. Järelarutelus saab siit uuesti mängida alates hetkest, kuhu salvestis on keritud.', en: 'Watch played games, or start again from a saved situation or from any moment of a replay.' },
  'sec.templates': { et: 'Tüüpüksused: vali liik, suurus ja skeem ning pane kaardile. Struktuure muudab ja võtab kasutusele admin halduse lehel (X).', en: 'Typical units to place on the map. Structures are edited on the administration page.' },
  'sec.kits': { et: 'Relvade ja masinate võimekus ja mõju: mängus kehtivad arvud ning struktuuri varustus.', en: 'Weapon and vehicle capability and effect.' },
  'sec.odds': { et: 'Mitu korda peab ründaja olema kaevunud kaitsjast tugevam. Jalaväejagu loetakse üheks, soomuk relvastuse järgi kuni kaheks; kaudtuli ei loe.', en: 'How many times stronger than a dug-in defender the attacker must be.' },
  'sec.arms': { et: 'Arvud, millega mäng arvestab, üksuse liigi kaupa. Admin saab iga arvu muuta; tühi lahter taastab vaikeväärtuse.', en: 'The numbers the game uses, by unit type. The admin can change them; an empty cell restores the default.' },
  'arm.range': { et: 'Efektiivne laskekaugus: siiani tekitab tuli kaotusi. Otsetulel väheneb täpsus kauguse kasvades.', en: 'Effective range: fire causes losses up to here.' },
  'arm.far': { et: 'Häiriv laskekaugus: efektiivsest kaugemal surub tuli maha, aga kaotusi peaaegu ei tekita. Kui see on efektiivsega võrdne, siis kaugemale ei lasta.', en: 'Harassing range: beyond the effective range fire pins but causes almost no losses.' },
  haldus: { et: 'Mõlema poole struktuurid, relvastus ja taktika eraldi vahekaardil. Valmis tüübi puu muutmiseks tee koopia. Muudatused kehtivad uutele plaanidele; varem tehtud plaanid ja mängud ei muutu, kuni vajutad „Kasuta avatud plaanis“.', en: 'Structures, weapons and tactics of both sides in a separate tab. Copy a ready-made type to change its tree. Changes apply to new plans; earlier plans and games stay as they are until you press “Use in the open plan”.' },
  enStr: { et: 'Mitu üksust ja relva vastasel on. Sellest tehakse struktuuripuu ja kaardile pandavad üksused.', en: 'How many units and weapons the enemy has.' },
  enArms: { et: 'Efektiivsel kaugusel tekitab tuli kaotusi, häirival surub ainult maha. Need arvud lähevad plaani relvastuse tabelisse (R1) ja kehtivad seal selle relva liigi kohta mõlemal poolel.', en: 'Losses at effective range, only pinning at harassing range. The values go to the plan’s weapon table (R1).' },
  enGo: { et: 'Kui kiiresti masin või jalavägi sellisel maastikul liigub, protsentides põhikiirusest. 0 tähendab, et läbi ei pääse; teed mööda pääseb ikka.', en: 'Speed on this terrain in percent of the base speed. 0 = cannot pass, except on a road.' },
  enMarch: { et: 'Rännak kehtib seni, kuni eesmärk või teadaolev vastane on hargnemise kaugusest kaugemal.', en: 'The march lasts until the objective or a known opponent is within deployment distance.' },
  enAttack: { et: 'Hargnemise kauguselt minnakse kolonnist lahingrivvi. Laius on kompanii kohta: rühmal pool sellest, pataljonil kolm korda rohkem. Sügavus on teise ešeloni kaugus esimesest.', en: 'At deployment distance the column forms a battle line. Width is per company; depth is the distance of the second echelon.' },
  enDefend: { et: 'Kaitseala laius kompanii kohta ja teise rivi kaugus. Kehtib, kui vastasel pole positsioone juba plaanis valmis kaevatud.', en: 'Defence width per company and distance of the second line. Used when no positions are dug in the plan.' },
  'arm.minRange': { et: 'Sellest lähemale relv lasta ei saa.', en: 'The weapon cannot fire closer than this.' },
  'arm.lob': { et: 'Kaugus, kuhu see relv laseb kaartult ehk ebatäpselt. Tuli antakse mängus käsuga „Kaudtuli punkti“.', en: 'Range of inaccurate lobbed fire, given with a fire mission.' },
  'arm.effect': { et: 'Efektiivne mõju: kui palju kaotusi tuli tekitab. 100 on tavaline, 200 kahekordne.', en: 'Effective fire: how many losses it causes. 100 is the usual value.' },
  'arm.harass': { et: 'Häiriv mõju: kui tugevalt tuli vastase maha surub, ka siis, kui kaotusi ei ole. 100 on tavaline.', en: 'Harassing fire: how strongly it pins the target. 100 is the usual value.' },
  'arm.area': { et: 'Kui kaugele plahvatusest mõju ulatub. Kaotused vähenevad serva poole; häiriv mõju ulatub poolteist korda kaugemale.', en: 'How far the effect of a burst reaches.' },
  'arm.trees': { et: 'Kui suur osa mõjust jõuab metsas oleva sihtmärgini.', en: 'Share of the effect that reaches a target in forest.' },
  'arm.dug': { et: 'Kui suur osa mõjust jõuab kaevikus oleva sihtmärgini. Kaudtulel kehtib see maapinnal lõhkeva moona kohta.', en: 'Share of the effect that reaches a target in a trench.' },
  'arm.air': { et: 'Sama, kui moon lõhkeb õhus: killud jõuavad kaevikusse paremini kui maapinnal lõhkedes, aga vähem kui kaevumata sihtmärgini. Kaetud varjend kaitseb ka selle eest.', en: 'The same for an air burst; a covered shelter still protects.' },
  'arm.norm': { et: 'Kui palju laskemoona on üks DOS ehk päevanorm. Väiksem norm tähendab, et varu saab kiiremini otsa.', en: 'How much ammunition one day of supply holds.' },
  'arm.dos': { et: 'Mitu päevanormi on üksusel varus lisaks kaasas olevale laskemoonale. Täiendada saab algkohas, kui on rahulik.', en: 'Days of supply in stock besides the ammunition carried.' },
  'arm.refill': { et: 'Mitu minutit kestab tühja laskemoonavaru täitmine.', en: 'Minutes to refill from empty.' },
  'sec.kitlist': { et: 'Poole kõik relvad ja masinad struktuuri järgi: kogus, laskekaugused ja mõju kaitse järgi. Admin muudab neid halduse lehel (X).', en: 'All weapons and vehicles of the side from the structure; the admin edits them on the administration page.' },
  'sec.shown': { et: 'Milliseid kaardikihte näidatakse. Omade ja VA märkide valik (S1 ja S2) on kaardil kompassist paremal.', en: 'Which map layers are shown. Own and enemy symbols (S1 and S2) are on the map, right of the compass.' },
  'sec.showF': { et: 'Omad kaardil: ainult minu üksus, minu üksus ja alluvad või kõik omad ning mis tasemed.', en: 'Own units on the map.' },
  'sec.showH': { et: 'VA kaardil. Siin saab ainult peita: näha on niikuinii vaid see, mida sinu pool teab.', en: 'Enemy on the map; you can only hide here.' },
  'sec.setup': { et: 'Kõik seadistused: mänguala, reeglid, TOM, vaade ja failid.', en: 'All settings.' },
  'sec.area': { et: 'Mänguala, algusaeg, kuupäev ja planeeritud kestus. Ajapiirangut ei ole: mäng kestab, kuni üks pool on hävitatud või mängu juht selle lõpetab.', en: 'Game area, start time, date and planned length. There is no time limit: the game lasts until one side is destroyed or the game leader ends it.' },
  'sec.rules': { et: 'Mängu reeglid: kaevumise aeg, poolte taktika, vaikimisi käitumine ja mida mängijad VA-st näevad.', en: 'Game rules.' },
  'sec.tomset': { et: 'Taktikaline otsustusmäng: lahtimõtlemise ja plaani tegemise aeg.', en: 'Tactical decision game settings.' },
  'bt.terrain': { et: 'Kuidas maastik liikumist, varjet ja vaatlust mõjutab.', en: '' },
  'bt.choke': { et: 'Kohad, kust peab läbi minema ja mida on lihtne sulgeda.', en: '' },
  'bt.weather': { et: 'Kuidas ilm ja pimedus nähtavust, liikumist ja sidet mõjutavad.', en: '' },
  'bt.restrict': { et: 'Kus ei tohi liikuda või tuld anda.', en: '' },
  'bt.civil': { et: 'Kes alal elavad ja kuidas nad meisse suhtuvad.', en: '' },
  'bt.enemy': { et: 'VA koosseis, asukoht, tugevus ja seisund.', en: '' },
  'bt.enemyCoa': { et: 'Mida VA kõige tõenäolisemalt teeb, kust ja millal.', en: '' },
  'bt.enemyDng': { et: 'Mis VA tegevus oleks meile kõige ohtlikum.', en: '' },
  'bt.own': { et: 'Omad ja naaberüksused ning nende ülesanded.', en: '' },
  'bt.attach': { et: 'Kes on juurde antud või ära võetud ja mis ajani.', en: '' },
  'bt.upAim': { et: 'Mida kõrgem ülem tahab saavutada ja miks.', en: '' },
  'bt.upKey': { et: 'Tegevused, milleta eesmärki ei saavutata.', en: '' },
  'bt.upEnd': { et: 'Milline peab olukord lõpus olema.', en: '' },
  'bt.mission': { et: 'Kes, mida, kus, millal ja miks.', en: '' },
  'bt.limits': { et: 'Mida peab ja mida ei tohi teha.', en: '' },
  'bt.intent': { et: 'Mida ma tahan saavutada ja kuidas, ühe või kahe lausega.', en: '' },
  'bt.info': { et: 'Mida ülem peab kohe teada saama.', en: '' },
  'bt.reserve': { et: 'Kes on reserv, kus ta asub ja millal teda kasutatakse.', en: '' },
  'bt.concept': { et: 'Kuidas lahing etappide kaupa kulgeb.', en: '' },
  'bt.coord': { et: 'Ajad, piirid ja kokkulepped, mis kehtivad kõigile.', en: '' },
  'bt.support': { et: 'Laskemoon, toit, vesi, kütus ja täiendamine.', en: '' },
  'bt.medic': { et: 'Kuhu ja kuidas haavatud viiakse.', en: '' },
  'bt.signal': { et: 'Sidevahendid, kutsungid ja märguanded.', en: '' },
  'bt.command': { et: 'Kus ülem on ja kes teda asendab.', en: '' },
  'bt.sEnemy': { et: 'VA tõenäoline manööver sinu rühma vastutusalas.', en: '' },
  'bt.sKeyFoe': { et: 'Maastik, mis annab eelise VA-le.', en: '' },
  'bt.sKeyOwn': { et: 'Maastik, mis annab eelise meile.', en: '' },
  'bt.sPos': { et: 'Kus iga jagu asub.', en: '' },
  'bt.sHeavy': { et: 'Kus on raskerelvad.', en: '' },
  'bt.sKill': { et: 'Kuhu tuli koondatakse.', en: '' },
  'bt.sEng': { et: 'Tõkked ja kindlustamine.', en: '' },
  'bt.sFire': { et: 'Kaudtule sihtmärgid ja päästikud.', en: '' },
  'bt.sNeeds': { et: 'Mis on puudu ja millist tuge vajad.', en: '' },
  'bt.sHvt': { et: 'Mis on VA-le kõige väärtuslikum.', en: '' },
  'bt.sHpt': { et: 'Mida meie ründame esimesena.', en: '' },
  'bt.sIsr': { et: 'Mida, kust ja millega jälgime.', en: '' },
  'bt.sFpv': { et: 'Millal ja mille vastu FPV-sid kasutame.', en: '' },
  'bt.sC1': { et: 'Olukorrahinnangu järeldus: fakt, mis sellest järeldub ja mida see minu plaanis muudab.', en: '' },
  'bt.sC2': { et: 'Olukorrahinnangu järeldus: fakt, mis sellest järeldub ja mida see minu plaanis muudab.', en: '' },
  'bt.sC3': { et: 'Olukorrahinnangu järeldus: fakt, mis sellest järeldub ja mida see minu plaanis muudab.', en: '' },
  'bt.sC4': { et: 'Olukorrahinnangu järeldus: fakt, mis sellest järeldub ja mida see minu plaanis muudab.', en: '' },
  'bt.sC5': { et: 'Olukorrahinnangu järeldus: fakt, mis sellest järeldub ja mida see minu plaanis muudab.', en: '' },
  // --- kaardi otsing
  place: { et: 'Otsib Eesti aadresse, külasid, talusid ja looduskohti (mäed, järved, metsad) Maa- ja Ruumiameti avalikust aadressiotsingust. Valitud koht tähistatakse, tuuakse ekraani keskele ja näha on umbes 10 × 10 km. Tähist näed ainult sina. Teenusele saadetakse ainult otsingutekst.', en: 'Searches Estonian addresses, villages, farms and natural features (hills, lakes, forests) in the Land and Spatial Development Board address service. The chosen place is marked, centred and shown with about 10 × 10 km around it. Only you see the mark. Only the search text is sent to the service.' },
  'est.unit': { et: 'See on oletus, mitte päris üksus. Märk on katkendliku raami ja küsimärgiga, mängus see ei osale ja teine pool seda ei näe. Vastase tegelik paiknemine võib olla teistsugune.', en: 'This is an assumption, not a real unit. It has a dashed frame and a question mark, takes no part in the game and the other side never sees it.' },
  'est.foe': { et: 'Mäng algab nende üksustega. Sinu poole rollis on need ainult vaatamiseks: muuta saab teine pool või mängu juht. Oma oletuse vastase kohta paned kaardile reas D1.1 kolmnurga alt.', en: 'The game starts with these units. In your role they are read-only: the other side or the game master changes them. Put your own estimate on the map under the triangle of D1.1.' },
  'est.real': { et: 'Mäng algab nende üksustega. Poole oletused vastase kohta on katkendliku raami ja küsimärgiga.', en: 'The game starts with these units. A side’s estimates have a dashed frame and a question mark.' },
  'sec.ordFoeU': { et: 'Sinu oletus, kus vastase üksused võiksid olla ja mida teha: katkendliku raami ja küsimärgiga tingmärgid ning heledad manöövrinooled. Need ei osale mängus, ei dikteeri vastasele midagi ja teine pool neid ei näe.', en: 'Your guess of where enemy units may be and what they may do. They take no part in the game and the other side never sees them.' },
  'sec.b1Area': { et: 'Vastutusala ja piirjoon, mille ülem annab. Vali tööriist, klõpsa kaardil nurgad ja vajuta Enter. Kaardil on nime järel ülema märge, nt 1k kü.', en: 'Area of responsibility and boundary given by the higher commander. Pick a tool, click the corners and press Enter. The commander’s mark is shown after the name.' },
  'sec.b1Own': { et: 'Kus omad ülema käsu järgi paiknevad. Vali märk või struktuuriüksus ja klõpsa kaardil. Need on ainult märgid ülema märkega: mängu üksused paned kaardile osas D.', en: 'Where own units are according to the higher order. Pick a symbol or a unit and click the map. These are marks only; game units are placed in D.' },
  'sec.b3Foe': { et: 'Mida vastane ülema käsu järgi arvatavasti teeb: tõenäoline ja ohtlikeim tegevus. Vali nool ja klõpsa kaardil algus ja suund, lõpetab Enter. Noolel on ülema märge ja teine pool seda ei näe.', en: 'What the enemy will probably do according to the higher order: likely and most dangerous. Pick an arrow, click start and direction, finish with Enter. The arrow carries the commander’s mark; the other side never sees it.' },
  'sec.b3Own': { et: 'Ülema lahinguplaani manöövriskeem: löökide suunad, tegevused ja ajajooned. Kõigel on ülema märge. Oma üksuse manöövri joonistad reas D3.3.', en: 'Manoeuvre of the higher commander’s plan: strikes, tasks and time lines, all with the commander’s mark. Draw your own unit’s manoeuvre in D3.3.' },
  'sec.b1Foe': { et: 'Kus vastane ülema käsu järgi võiks olla. Märgid on oletatavad, kannavad ülema märget ega osale mängus. Teine pool neid ei näe.', en: 'Where the enemy may be according to the higher order. The marks are assumed, carry the commander’s mark and take no part in the game. The other side never sees them.' },
  'sec.coo': { et: 'Käsu viimane punkt: ajad, piirid ja kokkulepped, mis kehtivad kõigile üksustele.', en: 'The last point of the order: times, limits and agreements for all units.' },
  'sec.ordCoord': { et: 'Alad, kus kaks või enam üksust peavad oma tegevuse kokku leppima. Vali tööriist, klõpsa kaardil nurgad ja vajuta Enter.', en: 'Areas where units must coordinate their actions. Pick the tool, click the corners on the map and press Enter.' },
  'sec.ordAreas': { et: 'Kõrgema ülema antud alad: TAI (sihtmärgi huviala), NAI (nimetatud huviala, mida jälgida) ja hävitusala (killzone). Vali tööriist, klõpsa kaardil nurgad ja vajuta Enter. Nime saab muuta paremal.', en: 'Areas given by the higher commander: TAI, NAI and kill zones. Pick a tool, click the corners and press Enter. Rename on the right.' },
  clockrun: { et: 'Lahingu ajal: ▶ paneb mängu käima, ❚❚ peatab. ◀◀ teeb mängu aeglasemaks ja ▶▶ kiiremaks, nende vahel on praegune kiirus. ENDEX lõpetab mängu kõigile ja näitab lühikokkuvõtet; nupp küsib enne üle, sest lõpetatud mängu jätkata ei saa. Neid nuppe saab vajutada mängu looja või admin. Kui mäng on läbi: ◀◀ kerib mängu 1 minuti tagasi, ▶▶ 1 minuti edasi ja ▶ esitab mängu. „Planeeri uuesti“ viib tagasi algplaani juurde, et seda muuta. „Alusta mängu uuesti“ teeb uue mängu sama algseisu ja plaaniga. Mängitud mäng jääb mõlemal juhul alles. Külaline mängu kerida ega uuesti alustada ei saa.', en: 'During the battle: ▶ runs the game, ❚❚ pauses it. ◀◀ makes the game slower and ▶▶ faster; the current speed is between them. ENDEX ends the game for everyone and shows a short summary; it asks once more, because an ended game cannot be continued. Only the creator of the game or an admin can press these. When the game is over: ◀◀ scrolls the game back 1 minute, ▶▶ forward 1 minute and ▶ plays it. “Start planning again” takes you back to the starting plan to change it. “Start game again” makes a new game with the same start and plan. The played game is kept either way. Guests cannot scroll or restart the game.' },
  'sec.ammo': { et: 'Iga üksuse laskemoon: kui palju on kaasas, kui palju on mängu algusest kulunud ja mitu päevavaru (DOS) on veel laos. Kaudtulel loetakse laske, otsetulel minuteid tuld. Üksus täiendab end oma algkohas (kuni 150 m), kui ta seisab ja minut aega on olnud rahulik. Päevanormi ja varu suurust saab enne mängu muuta: parem menüü, R1.', en: 'Ammunition of each unit: carried, used since the start and days of supply (DOS) in stock. A unit refills at its start position (within 150 m) when it stands still and it has been quiet for a minute. Set the norm and the stock before the game in the right menu, R1.' },
  'sec.ordHard': { et: 'Veetõkked, soo ja raba. Linnuke näitab samu alasid, mille järgi mäng liikumist arvutab. Puuduva ala saad juurde joonistada: vali tööriist, klõpsa nurgad ja vajuta Enter. Käsitsi joonistatud ala on märge kaardil, mängu liikumist see ei muuda.', en: 'Water, swamp and bog. The checkbox shows the same ground the game uses for movement. Hand-drawn areas are map marks only and do not change movement.' },
  'sec.foeStart': { et: 'Klõps näitab vastase alguspunkte, teine klõps peidab need. Lahingus kaob punkt siis, kui üksus on sealt ära liikunud; uuesti näed teda alles nägemis- või kuulmiskontaktiga. Mängija näeb ainult punkte, mitte vastase plaani; rünnakusuund on see, mille sinu pool on ise oletanud. Mängu juht näeb tegelikku suunda.', en: 'A click shows the enemy start points, another click hides them. In the battle a point disappears when the unit has left it; you see the unit again only when it is seen or heard. A player sees only the points, not the enemy plan; the attack direction is the one your own side has assumed. The game master sees the actual direction.' },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const helpText = (key: string) => { const h = H[key] ?? fieldText(key); return h ? ((lang() === 'en' && h.en) || h.et) : ''; };
/** „Inf D0 Keskkond“: sama tähis, mis on välja enda ees. */
const head = (key: string, title: string) => ['Inf', infoCode(key), title].filter(Boolean).join(' ');
/** i-nupp kirje taha. Span (mitte nupp), et see ei segaks nuppude klõpsukäsitlejaid. */
export const info = (key: string, title = '') => {
  const h = head(key, title), s = helpText(key) && `${h}: ${helpText(key)}`;
  return s ? `${/^(sec|bt|arm)\./.test(key) ? '' : codeHtml(infoCode(key))}<span class="info" role="button" tabindex="0" data-info="${esc(key)}" data-head="${esc(h)}" title="${esc(s)}" aria-label="${esc(s)}">i</span>` : '';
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
  no.className = 'infono'; no.textContent = el.dataset.head ?? '';
  pop.append(no, document.createTextNode(helpText(key)));
  // avatud akna sees peab selgitus olema aknas, muidu jääks see akna taha
  (el.closest('dialog') ?? document.body).appendChild(pop);
  const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px`;
  pop.style.top = `${r.bottom + 6 + h > innerHeight ? r.top - h - 6 : r.bottom + 6}px`;
}

/** Üks kord rakenduse alguses: klõps i-l näitab selgitust ega vajuta seda, mille sees i on. */
export function initHelp() {
  initFieldHelp(helpText);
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

# Soomustehnika ja vastase struktuur: allikad ja mängu valikud

See leht ütleb, mis tuleb avalikest allikatest ja mis on mängu jaoks valitud arv. Mängu arvud **ei ole** tehnilised andmed ega õppematerjal.

## 1. Mida allikad ütlevad

### Motolaskurpataljon MT-LB-del (brigaadist)

- Pataljonis on umbes 500 meest: kolm umbes 100-mehelist kompaniid ja umbes 31 MT-LB-d. Juures on kuus 120 mm 2B16 Nona-K-d, tankitõrjepatarei (Metis) ja õhutõrjepatarei (Igla). Näide on 138. brigaadist. [1]
- Brigaadil (umbes 4000 meest) on 18 haubitsat 2S3, 18 BM-21, 41 tanki T-72B3 ja tankitõrje (MT-12, Šturm-S). [1]
- Rünnak: kompanii rinne kuni 1 km, pataljonil kuni 2 km. Teine ešelon on 1,5–2 km taga. Jalavägi tuleb maha kuni 1 km, tavaliselt umbes 400 m enne vastast. Miinipildujad on umbes 500 m, suurtükid 2–4 km rünnakurivi taga. Tuleettevalmistus kestab kuni 40–50 minutit. [2]
- Omade ohutu kaugus oma suurtükitulest on 200–400 m, sõltuvalt kaitstusest. [3]
- Eelistatud on haaramine ja tiivalt ründamine, kaudtuli on peamine mõjuvahend. [4] Suurtükid vahetavad pärast laskmist positsiooni. [5]

### Õhudessantvägi (VDV)

- Pataljonis on kolm kompaniid, kompaniis kolm rühma, rühmas kolm BMD-d. Polgus on kolm pataljoni ning miinipilduja-, tankitõrje- ja õhutõrjepatarei. [6]
- Põhiline tuletoetus on iseliikuv 120 mm 2S9 Nona, vedajana kasutatakse ka BTR-D-d. Kasutamine: vastase tagala ja tähtsate kohtade hõivamine ning hoidmine. [7]
- BMD-2: 30 mm kahur, ujub umbes 10 km/h, õhuke soomus. [8]

### Oma pool

- Avalikus loendis on 44 CV9035, Pasi XA-180 ja XA-188, K9 liikursuurtükid, 120 mm miinipildujad ja Sisu veokid. [9]

## 2. Mis on mängu valik

| Teema | Mängus | Põhjus |
| --- | --- | --- |
| Kiirus, nähtavus, tuleulatus, tulejõud, soomus | `packages/engine/src/units.ts` | Tasakaal, mitte tehnilised andmed |
| Soomuse suund | ees 0,7, külg 1,15, taga 1,4 kordne kahju | Külje kaitsmine peab olema oluline |
| Jalaväe tankitõrje | kuni 250 m, metsas ja asulas tugevam, kui soomukil pole jalaväge kaasas | Saatjata soomuk on lähivõitluses nõrk |
| Tuleettevalmistus | motolaskurid 5 min, õhudessant 1,5 min | Päris 40–50 min oleks mängus ootamine |
| Teine ešelon | 1,5 km taga; läheb lahingusse, kui eesmärk on võetud, kaotused on 30% või 60% ajast on läbi | Kaugus allikast [2], tingimused valitud |
| Mahaminek | soomukist 400 m, veokist 900 m enne eesmärki või vastast | Soomuki arv allikast [2], veoki arv valitud |
| Õhudessandi tiivamanööver | iga teine rühm läheb eesmärgist 800 m kõrvalt | Tuletatud ründamise üldpõhimõttest [4], väikse üksuse täpset allikat ei leidnud |
| BRDM-2 luures | kolm masinat pataljonis | Oletus |
| Haubitsad ja BM-21 | üks märk on patarei osa, laskude arv on väike | Lihtsustus |
| Kaudtule kaugused | päris kaugustest lühemad või ümardatud | Mänguala on kuni 12 x 12 km |
| Oma pataljon | näidis: üks kompanii CV90-l, üks Pasil, üks Sisu veokitel | **Ei ole** päris koosseis |

Pioneerid on mängus üksustena olemas, aga tüüpstruktuurid neid ei kasuta. Välja on jäetud õhutõrje, eraldi tankitõrjeüksused kaardil ja õhudessandi langevarjuga maandumine.

Tabeli arvud kehtivad plaanis, millel vastase lehte ei ole. Lehega plaanis tulevad laius, sügavus, ešelonid, mahaminek ja tuleettevalmistus lehelt.

### Halduse leht (admin)

Parema serva nupp **Haldus** avab eraldi vahekaardi (`/haldus.html`). Vasakul valitakse pool, tüüp ja üksus, paremal on lehed **Struktuur**, **Relvastus** ja **Taktika**. Väljad on mõlemal poolel samad.

| Mis on valitud | Mida saab muuta | Kus see on |
| --- | --- | --- |
| Mängu struktuur | praegu kehtiv puu | tabel `org` |
| Valmis tüüp | relvastus ja taktika, vastasel ka koosseisu arvud | tabel `enemy_forces` |
| Koopia | puu, varustus, nimi, relvastus ja taktika | tabelid `org_templates` ja `force_sheets` |

- Siniste taktika lehel on ainult mängu üldised arvud, **mitte** tüüptaktika. Kuni admin lehte ei salvesta, juhib arvuti siniseid üldiste reeglitega.
- Avatud plaan ja mängud muutuvad ainult nupust „Kasuta avatud plaanis“, mängu struktuur nupust „Võta struktuur kasutusele“.

**Struktuur pildina ja võitleja varustus.** Pilt näitab valitud üksust koos alluvatega; jao valimisel on näha kogu rühm. Klõps võitlejal avab samas reas relva ja sõiduki valiku, esimesena jao ühisest varustusest. „Jaga võitlejatele“ annab jao ühised asjad õigetele inimestele (`dealKit` failis `packages/engine/src/crew.ts`); summad ei muutu.

| Mida võitlejale anda | Mida see mängus teeb |
| --- | --- |
| Sõiduk | jagu struktuurist kaardile pannes tuleb masin eraldi üksusena kaasa ja veab jagu, kuni neli masinat jao kohta |
| Relv | määrab võitleja rolli ja märgi kaardil ning muudab jao tuld (`packages/engine/src/guns.ts`) |

Maastikusõiduk ja KamAZ on mängus Sisu veoki, BTR-82A ja juhtimismasin MT-LB omadustega, sest neid mängus eraldi ei ole. Kaardil juba olevaid jagusid struktuuri muudatus ei puuduta.

**Autoga liikumine: mis on Markko antud ja mis on mängu valik.**

| Asi | Arv | Allikas |
|---|---|---|
| Kolmemeheline varitsus, jagu autos ilma liivakottideta | keskmiselt 75% kaotusi | Markko |
| Sama liivakottidega | keskmiselt 25% | Markko |
| MAN: kruusatee hea, metsatee ainult kuivaga, pehme maa halb | metsatee 60% kiirusest, vihmaga sellest veel 15%; lage maa 15% | põhimõte Markkolt, arvud mängu valik |
| MAN-i kohti | 12 (lisaks juht) | mängu valik: terve jagu mahub |
| Varitsus avab tule | kuni 250 m pealt, mõju kaob 450 m juures | mängu valik |
| Suurem varitsus | iga kolm meest lisavad sama osa allesjäänutest | mängu valik |
| Liivakotid | ainult veoautodel (Sisu, MAN) | mängu valik |
| Juht pääseb hävinud masinast | 50% | mängu valik |
| Mängija käsk peatab kontakti ajal ise tegutsemise | 3 minutit | mängu valik |

Kompanii (ka pataljoni või rühma) enda autod tulevad terve struktuuri kaardile pannes eraldi märkidena selle üksuse alla. Nende jaotuse otsustab kompanii veebel; kui teda keegi ei mängi, siis ülem.

**Struktuuri ehitamine.** „+ Uus tühi struktuur“ alustab pataljonist, kus on ainult ülem. Edasi saab ehitada kahel viisil, ka segamini:

| Viis | Kuidas |
| --- | --- |
| Tee tekstist | loend, näiteks `3 rühma: ülem, sidemees` ja selle all taandega `3 jagu: jaoülem, kuulipildur, 4 laskurit`. Eelvaade on kohe näha. Reeglid on failis `packages/engine/src/orgtext.ts`, teksti kuhugi ei saadeta |
| Pildil | iga üksuse all „+ lisa“ (mees, masin, relv, valmis üksus); valitud üksuse nimi, kopeerimine ja kustutamine tema kaardil; lohistamine teise üksuse alla |
| Samasugused korraga | muudatus läheb ka üksustesse, mis olid enne täpselt samasugused (`orgalike.ts`); nende nimed ja id-d jäävad |

Rühm ja jagu (meeskond) võivad olla ka otse pataljoni või kompanii all.

**Jao tuli võitlejate relvade järgi.** Tavaliselt relvastatud jagu on 100% ehk sama mis varem. Arvud on mängu tasakaalu jaoks valitud, mitte tehnilised andmed.

| Osa | Kuidas arvestatakse |
| --- | --- |
| Tuleosa | püstol 0,2 (loeb ainult kuni suurima kauguseni, 50 m), automaat 1, täpsuspüss 1,5, allakinnitatav granaadiheitja 2, kuulipilduja 4, raskekuulipilduja 6; mitme relvaga mees laseb korraga ühest |
| Kaugus | tavalisest jao kaugusest kaugemale laseb ainult relv, mille optimaalne kaugus sinna ulatub |
| Tankitõrje | juhitav rakett suurima, granaadiheitja optimaalse kauguseni (vähemalt 250 m); iga järgmine relv lisab poole, kuni 2 korda. Ilma tankitõrjeta on mõju soomukile väga väike |
| Kaotused | mehed langevad koosseisu lõpust nagu kaardil ja nende relvad kaovad |
| Vanad plaanid | märgil on relvade koopia (`guns`); ilma selleta jagu laseb nagu varem |

### Tüübi leht (admin)

**Haldus → tüüp** avab kolm lehte. Relvastus ja taktika on mõlemal poolel, koosseisu arvud ainult vastasel. Iga väli on eeltäidetud ja vaikeväärtusest erinev on kollane.

| Osa | Mida saab muuta |
| --- | --- |
| Struktuur | kompaniid, rühmad, jaod, tankid, AGS-id, kompanii ja pataljoni miinipildujad, juhtimispunkt, tankikompanii, brigaadi või polgu suurtükid, tankitõrje, luure |
| Relvastus | efektiivne, häiriv ja kaartule kaugus, mõju ning iga masina kiirus maastikul (0 = ei pääse läbi) |
| Taktika | rännak, rünnak ja kaitse eraldi: laius, sügavus, vahed, ešelonid, eelistatud teed ja maastik |

- Leht on andmebaasis (tabel `enemy_forces`), vaikeväärtused ja piirid failis `packages/engine/src/enemy.ts`.
- Plaan saab lehest **koopia**: üksusi kaardile pannes, taktikat valides (T2), valmis mängu avades või nupuga „Kasuta avatud plaanis“. Hilisem muudatus lehel varasemaid plaane ja mänge ei muuda. Leheta vana plaan mängib endiste arvudega.
- Efektiivse ja häiriva kauguse vahel surub tuli maha, kaotusi on 10% tavalisest.

Tellija antud arvud (28.12.2026):

| Pataljon | Arvud |
| --- | --- |
| Motolaskur | igal jaol MT-LB 12,7 mm raskekuulipildujaga (efektiivne 1800 m, häiriv 2000 m); rühmas üks AGS MT-LB peal (otsetuli 700 m, kaartuli 1700 m); miinipildujarühm 3 jagu x 3 toru; juhtimispunkt; tugevduseks tankikompanii |
| Õhudessant | igal jaol BMD; kompanii kohta 3 tanki; 81 mm miinipildujajagu 3 toruga |

Mängu oletused, mida saab lehel muuta:

- 81 mm jagu on igal õhudessantkompaniil; motolaskurpataljoni miinipildujad on 120 mm.
- Tankikompanii on vaikimisi väljas (0 tanki): tugevduse puhul kirjutab admin tankide arvu. Ka 2S9 Nona on väljas.
- Üks motolaskurkompanii saab kaardile pannes kolmest miinipildujajaost ühe.
- Kõik laiused, sügavused, vahed, teede ja maastiku eelistused ning kiirused maastikul.

### Taktikalehed (admin)

Liikumiskorraldust ja lahingurivi saab muuta mängus: **Haldus → Taktika → Taktikalehed**. Leht on andmebaasis (tabel `tactics`), mitte koodis, ja mäng saab lehest koopia.

| Osa | Mida saab muuta | Kus see koodis on |
| --- | --- | --- |
| Liikumine | elemendid eest taha, koosseis, vahe eelmisega, masinate vahe, teede eelistus (suur tee, väike tee, kruusatee, metsarada), varjatus, ülesanne lahingu alguses | `tactics.ts`, `column.ts` |
| Lahingurivi | hargnemise kaugus, vajalik laius, rivide järjekord ja vahed, metsaserva eelistus, hüppe pikkus, reservi kasutamise piir | `column.ts` |
| Raamatu järgi | arvuti järgib lehte täpselt | |
| Arvuti otsustab | reeglid valivad tee, vahed ohu järgi, ründesuuna kuni 60 kraadi kõrvalt ja reservi aja | |

Teeliigid tulevad OpenStreetMapist. Pinnas on seal märgitud ainult osal teedest: märkimata väike tee loetakse asfalteerituks.

## 3. Kus oleks täpsemast viitest abi

1. Õhudessantpataljoni ja -kompanii täpne koosseis: BTR-D, 2S9 ja luuremasinate arv.
2. Kellele BRDM-2 brigaadis ja õhudessandis alluvad ning mitmekesi neid kasutatakse.
3. MT-LB jao meeste arv ja kohad.
4. Õhudessandi kompanii ja rühma rünnak ning kaitse.
5. Oma poole struktuur. Seda pole vaja kuhugi kirjutada: selle saab teha mängus struktuuripuus ja salvestada enda mallina või laadida failist. Nii jääb see ainult sinu serverisse.

## Allikad

1. [Russian Defense Policy: MT-LB, 138. brigaad](https://russiandefpolicy.com/tag/mt-lb/)
2. [Grau ja Bartles, The Russian Way of War: The Offense](https://fieldgradeleader.themilitaryleader.com/wp-content/uploads/2017/10/The-Russian-Way-of-War-Grau-and-Bartles-The-Offense.pdf)
3. Ukraina kaitseministeeriumi käsiraamat Vene relvajõudude kohta (ivms.mil.gov.ua, dovidnyk_rf.pdf)
4. [RUSI: Getting to Know the Russian Battalion Tactical Group](https://rusi.org/explore-our-research/publications/commentary/getting-know-russian-battalion-tactical-group)
5. RUSI: Meatgrinder, Russian Tactics in the Second Year of Its Invasion of Ukraine
6. GlobalSecurity: VDV organisatsioon (globalsecurity.org, vdv-org.htm)
7. Jamestown Foundation: Jørgen Elfving, uurimus Vene õhudessantvägedest
8. Wikipedia: BMD-2
9. Wikiwand: Eesti kaitseväe varustuse loend

## Kuidas malli muuta

Vastast muuda mängus vahekaardil **Haldus** (vt punkt 2). Koodis on lehe vaikeväärtused failis `packages/engine/src/enemy.ts`, mallid failis `packages/engine/src/forces.ts` (struktuuripuu ja kaardile pandav komplekt), taktika failis `packages/engine/src/doctrine.ts` ja masinate arvud failis `packages/engine/src/units.ts`.

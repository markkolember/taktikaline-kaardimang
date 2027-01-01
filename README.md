# Taktikaline kaardimäng

Planeeri lahing päris Eesti kaardil ja mängi see läbi kas mängusisese arvutivastase vastu või teisest arvutist teise mängija vastu.

- **Planeerimine:** NATO tingmärgid (MIL-STD-2525C) relvaliikide kaupa, üksuse koosseis ametikohtadega, taktikalised joonised (piirjoon, etapijoon, rünnakunool, minu löögid (pealöök, kõrvallöök, varulöök) ja VA oletatavad löögid, ala, eesmärk, miiniväli, tekst), kihid, tagasivõtmine, MGRS-koordinaadid, salvestamine faili, PNG eksport ja printimine.
- **Kaart:** Maa- ja Ruumiameti aerofoto, põhikaart ja hübriidkiht, varuks OpenStreetMap.
- **Mäng:** reaalajas, maastik mõjutab liikumist, varjet ja nähtavust, udu (näed ainult seda, mida su üksused näevad), öö ja päev, tulereeglid, liikumisviisid, käitumine (enesekaitse, rünnak, luure), mahasurumine, laskemoon, kaudtuli, suits, ettekanded ja eesmärgid.
- **Tegevuste tingmärgid ja kaitserajatised:** screen, guard, block, seize jt ning kaevik, punker, tugipunkt, traattõke, tankitõrjekraav ja miiniväli. Kaitserajatised mõjutavad ka mängu.
- **Arvutivastane** (va) on tavaline reeglitel põhinev kood mängumootoris. See ei kasuta ühtegi välist tehisintellekti teenust ja töötab ka ilma internetita.
- **Raskusaste** (kerge, keskmine, raske) valitakse mängu alustamisel. See muudab ainult va otsuseid: kui kiiresti ta reageerib, kas hoiab jõu koos, kuidas valib tee ja kasutab suitsu, droone ja kaudtuld. Relvad ja nähtavus on mõlemal poolel samad.
- **Va ülem** (valikuline): admin saab lülitada sisse serveris endas töötava [Ollama](https://ollama.com) mudeli (**rolli valik → Admin → VA ülem**). Mudel valib enne lahingut ühe valmis tegevusvariandi (otserünnak, haarang vasakult või paremalt, viivitus, kaitse) ja põhjendab seda; üksusi juhivad reeglid. Mudel saab ainult seda, mida va ise teab. Kui ta ei vasta, valivad reeglid. Valik ja põhjendus on näha järelarutelus. Ollama aadress on vaikimisi `http://127.0.0.1:11434` (muutja `OLLAMA_URL`).
- **Mille järgi va tegutseb** (mängu reeglid **T2** ja mängu alustamise aken): **Tüüptaktika ja AI koos** (vaikimisi: AI valib variandi, üksused täidavad seda tüüptaktika järgi), **Ainult tüüptaktika ja tüüpskeem** (AI, õpitu ega Ollama ei vali midagi; kaitse, varitsuse ja varjestuse skeemiga üksused jäävad kohale) või **Ainult AI** (tüüptaktikat ei järgita). Viivituse skeemi üksused hoiavad oma joont ja lähevad järgmisele siis, kui vastane on lähedal või kaotused kasvavad.
- **Va õpitu:** va õpib lõpetatud (ka aegunud) mängudest, kus mängis inimene, mis kestis vähemalt 5 minutit ja kus pooled lahingusse jõudsid. Iga mängu kohta jääb alles, kas pool ründas või hoidis eesmärki, mis variandi ta valis (mängija oma tuleb tema üksuste liikumisest), jõudude suhe ja tulemus; nimesid, kohti ega plaane ei ole. Alates kolmest sarnasest mängust võib õpitu keskmisel ja raskel tasemel punase tegevusvariandi valikut muuta; põhjendus on järelarutelus. Tüüptaktikaid ega muid admini seadeid õpitu ei muuda, käimasolevast mängust ta midagi ei kasuta ja netti (ka Ollamale) seda ei saadeta. Kui Ollama on sees, jääb kehtima tema valik. Ülevaade, lüliti, fail ja kustutamine: **rolli valik → Admin → VA õpitu** (`packages/engine/src/learn.ts`, `apps/server/src/lessons.ts`).
- **Õpitu arhiivis ja uues paigalduses:** õpitu on andmebaasi tabelis `lessons`, seega on see igas `DATA_DIR` varukoopias. Ilma kogu andmebaasita saab selle kaasa võtta failina (**Salvesta faili**, uues paigalduses **Loe failist**); sama mäng kaks korda ei loe. Mängu kustutamisel jääb õpitu alles.

## Käivitamine

Vaja on [Node.js](https://nodejs.org) versiooni 22 või uuemat.

```bash
npm install
npm run dev
```

Ava brauseris http://localhost:5173.

**Teisest arvutist samas võrgus:** käivita mäng ühes arvutis (`npm run dev`), siis ava teises arvutis `http://<esimese arvuti IP>:5173`. Server kirjutab käivitudes IP-aadressi välja. Esimene mängija vajutab paremal menüüs **K Mängijate valik → Inimene inimese vastu → Alusta mängu**, teine sisestab saadud koodi ja vajutab **Liitu**.

**Valmis versioon (ilma arendusserverita):**

```bash
npm run build
npm start          # http://localhost:8787
```

**Taaskäivituse järel jätkamine:** server salvestab pooleli mängud umbes iga 10 sekundi järel faili `data/rooms.json` (kausta saab muuta keskkonnamuutujaga `DATA_DIR`). Faili kirjutatakse ainult siis, kui seis on muutunud. Pärast serveri restarti on mängud alles ja peatatud; brauser ühendub ise uuesti ja mängija saab oma poole tagasi. Tühjad mängud kustutatakse 2 tunni pärast.

## Kontod, rollid ja admin

Mängu ja andmeid (`/api` ja mänguühendus `/ws`) saab kasutada ainult sisseloginud kasutaja.

- **Konto loomine:** kasutajanimi ja parool, e-posti aadress on valikuline (selle saab hiljem lisada: rolli valiku all **Minu konto**). Kasutajanimi võib olla ka e-posti aadressi kujul.
- **Rolli valik:** pärast sisselogimist vali pool (sinine või punane) ja struktuuripuust, kes sa oled: pataljon, kompanii, rühm, jagu või ametikoht (jaoülem, laskur jne). Ülem (★) juhib mängus kõiki oma üksuse all olevaid üksusi, teised ametikohad (näiteks kuulipildur) juhivad oma jagu siis, kui jaoülemat ei mängi keegi, muidu näevad oma poole olukorda, aga ei käsuta. Poolt (sinine/omad või punane/vastane), ametikohta ja üksust saab enne mängu algust vahetada ka vasaku menüü alguses (**A. Mängija valik**). Admin näeb mängus mõlemat poolt, käsutab kõiki üksusi ning juhib pausi ja kiirust.
- **Kes mida käsutab:** planeerimisel saab iga mänguüksuse (paremal **V → Allub**) panna struktuuri sõlme alla, näiteks 1. jagu. Kui seda pole määratud, käsutab üksust pataljoniülem.
- **Esimene admin** luuakse serveris käsuga (veebis registreerudes ei saa keegi adminiks, sest aadress on avalik):

  ```bash
  DATA_DIR=/kaust/andmetega npm run admin -- admin <kasutajanimi> --url https://mängu-aadress
  ```

  Käsk annab ühekordse lingi (kehtib 24 tundi), mille kaudu konto omanik paneb parooli ise. Parooli ei anta käsureal, et see ei jääks logidesse. `--out fail` kirjutab lingi faili ekraanile näitamise asemel. `npm run admin -- reset <kasutajanimi>` annab unustatud parooli jaoks uue lingi, `npm run admin -- list` näitab kontosid.
- **Kasutajanimi ja e-post:** kasutajanime näevad mängus teised, e-posti aadressi ei saadeta kellelegi teisele (admin näeb kontode loendis ainult seda, kas aadress on olemas). Mõlemat saab muuta rolli valiku all **Minu konto**, vaja on praegust parooli. Plaanid, mängud, õigused, parool ja sisselogimised käivad konto id järgi ja jäävad nime vahetamisel alles; vana nimi asendatakse ka salvestatud mängudes, järelaruteludes, häiretes, mustandites ja nende varasemates seisudes (`apps/server/src/rename.ts`). Teises aknas lahti jäänud plaani vana pealkirja parandab server igal salvestamisel; selleks hoitakse endisest nimest ainult räsi (tabel `old_names`). Kui e-kirjade saatmine on seadistatud, hakkab uus aadress kehtima alles pärast sinna saadetud lingi avamist (vajab sisselogimist) ja vanale aadressile läheb teade.
- **Unustatud parool:** sisselogimise ekraanil **Unustasid parooli?** saadab konto juurde registreeritud e-posti aadressile ühekordse lingi (kehtib 2 tundi). Ilma aadressita kontole annab lingi admin (`reset`). Saatmiseks pane serveris `MAIL_CMD` (sendmaili moodi käsk, näiteks `/usr/bin/msmtp`) ja `PUBLIC_URL` või `PUBLIC_URL_FILE` (fail mängu praeguse aadressiga). Kui need puuduvad, on nupp peidus.
- **Vaikeparool (variant 2):** admin lisab kasutaja rolli valiku ekraanil (**Admin → Lisa kasutaja**) või serveris käsuga `npm run admin -- admin <kasutajanimi> --default-password`. Parool on siis sama mis kasutajanimi ja esimesel sisselogimisel pakutakse selle vahetamist (võib ka samaks jätta). Admin saab parooli ka hiljem tagasi kasutajanimeks panna (**Parool = nimi**). NB: avalikul aadressil saab sellise kontoga sisse igaüks, kes kasutajanime teab, kuni parool on vahetatud.
- **Kinnitamine e-postiga (variant 1):** admin lülitab sisse **Uued kontod tuleb kinnitada e-postiga**. Siis on e-post registreerumisel kohustuslik ja konto hakkab tööle alles pärast e-kirjas oleva lingi avamist. Kui e-post on seadistatud, töötab ka **Unustasid parooli?** (link uue parooli panemiseks). E-kirjade saatmine käib sama seadistusega mis unustatud parooli puhul (`MAIL_CMD` ja `PUBLIC_URL` / `PUBLIC_URL_FILE`).
- **Häireparool:** kui kasutaja sisestab oma parooli tagurpidi, õnnestub sisselogimine tavapäraselt, aga kõik teised kasutajad saavad kohe ekraanile (ja e-postiga, kui aadress on olemas) häire **ANDMEKANAL KOMPROMITEERITUD** koos kasutajanime ja ajaga. Häire andja ise seda ei näe. Sama kasutaja kohta saadetakse häire kõige rohkem kord 10 minuti jooksul.
- **Admin** saab rolli valiku ekraanil muuta struktuuripuud (nimed, ülemad, uued ja kustutatud üksused), anda teistele adminiõiguse ja sulgeda uute kontode loomise (või keskkonnamuutuja `REGISTRATION=closed`).

**Andmed:** kontod, struktuur ja seaded on SQLite andmebaasis `DATA_DIR/kaardimang.db` (Node.js 22.13 või uuem, eraldi paigaldust pole vaja). Paroolid on ainult räsina (scrypt). Sisselogimine on allkirjastatud küpsis (võti `DATA_DIR/session.key`), nii et see jääb kehtima ka pärast serveri taaskäivitust ja sisselogimine ei kirjuta kettale. Kettale kirjutatakse ainult kontot või struktuuri muutes.

**Turvalisus avalikus võrgus:** küpsis on `HttpOnly` ja `SameSite=Strict` ning https-i taga (Cloudflare'i tunnel) ka `Secure`. Teiselt saidilt tehtud päringud ja ühendused keelatakse. Liiga palju valesid paroole järjest viib 15-minutilise ootamiseni.

## Kuidas kasutada

Mängu sees on lühike juhend: küsimärk ülemise riba paremas servas (planeerimisel, mängu ajal ja koodiga liitunud külalisel). Nupp „Näita“ avab menüüs selle sammu koha. Tekstid on failis `apps/web/src/guide.ts`.

1. **Vasakul** on käsk oma järjekorras ja iga punkti all just selle etapi tööriistad: **A** minu roll (suletuna on valik näha ühe reana), **B** kõrgema ülema käsk (üleval terve käsk või WARNO ühe tekstina, siis tekstiväljaga read **B0** keskkond, **B1** olukord, **B2** kõrgema ülema tahe, **B3** lahinguplaan, **B4** tagamine, **B5** side; kõik võib jääda tühjaks. **B1** ja **B3** kolmnurk avab kaarditööriistad: B1.1 vastutusala, B1.2 omade ja B1.3 vastase oletatav paiknemine, B3.1 vastase arvatav tegevuskava ja B3.2 omade manööver. Kõik siin tehtu kannab 1 aste kõrgema ülema märget kujul „1k kü“ ja mängus ei osale; kui mängu juht käsku andnud ei ole, kirjutab mängija selle ise, `apps/web/src/higher.ts`), **C** lahenduskäik (KOOSTA ja KIRJELDA, ainult tekst), **D** minu käsk: D0 keskkond, D1 olukord (vastane, VA tõenäoline ja ohtlikeim manööver, omad), D2 kõrgema ülema tahe, D3 lahinguplaan (ülesanded, positsioonid, manööver, Timeline, tuletoetus), D4 tagamine, D5 side, D6 koordineerimised. D ülaosas viib nupp **Emuleeri** B ja C teksti D õigetele väljadele (tabel `SOLVE_TO` failis `packages/engine/src/emulate.ts`): B0–B5 sama numbriga reale, lisatud tekst algab märkega „B-st“ või „C-st“, olemasolev jääb alles ja teist korda sama ei lisata. **Käsk ühel lehel** näitab kogu käsku lugemiseks, kopeerimiseks ja printimiseks (`apps/web/src/orderpage.ts`). D2 näitab ülema tahet osast B2 ja mängija lisab sinna ainult oma ülesande. Täidetud ridadel on ✓ ja D pealkirjas täidetud ridade arv. Iga rea tööriistad avanevad ja sulguvad päise kolmnurgast; seal on ka kaardikihid: D0 all raskesti läbitav maastik, D1.1 all oma vastase analüüs heledas värvis (teine pool seda ei näe; oletatav üksus on katkendliku raami ja küsimärgiga ega osale mängus), D2 all ülevalt määratud vastutusalad koos vastutajaga, objektid ja jooned, D3.2 all TAI, NAI ja hävitusala, D6 all koordineerimisala; **D3.5** juures on tulepositsioonid, sihtmärgid ja tuletoetuse maatriks, **D3.8** juures FPV ja ISR plaan (`apps/web/src/sheets.ts`). Iga punkti või kogu käsu saab ühe klikiga kopeerida oma plaani või kleepida teise plaani; olemasolev tekst jääb alles. Mängu juhi sinise ja punase menüü read on ühesugused ning osa avaneb ja sulgub mõlemas korraga; sisu on kummagi poole oma. Mängus lisanduvad **G** mängu käik, **H** admin ja **I** ettekanded ning järelarutelus **J**.
   Ühises mängus on igal ülemal **oma käsk (D)** ja see tuleb ise tema otseste alluvate ossa **B**, ainult oma poolel: valmis mängus pärast „Salvesta mäng“, TOM-is kohe. Lahenduskäik (C) alla ei lähe. Mängija kirjutab B ise ainult siis, kui ülema käsku ei ole; varem enda kirjutatu jääb ülema käsu alla lugemiseks. Kaart on poolel ühine. Mängus ja mängu juhil on näha kõigi ülemate käsud koos, üksuse nimi ees (`packages/engine/src/orderflow.ts`).
2. **Paremal** on mängu sisu: **K** mängu alustamine ja liitumine, **L** salvestatud mängud, **M** taasesitus ja uuesti mängimine, **N** salvestatud struktuurid, **P** isikkoosseis ja masinad, **R** relvade võimekus ja mõju, **S** kaardikihid ning kõige all **T** seadistused (ala ja aeg, reeglid, TOM, vaade, fail). Valitud märgi andmed (**V**) avanevad kõige üleval. Iga osa ja alamosa avaneb ja sulgub eraldi, nööpnõelaga kinnitatud osa jääb nähtavale ka suletud menüüga. Igal väljal on tähis ja selle infoväljal sama tähis (näiteks „Inf D0 Keskkond“); tähised on failis `apps/web/src/labels.ts`. Omade ja VA märkide näitamine (**S1** ja **S2**) on kaardil kompassist paremal kahe läbikumava menüüna, mis avanevad klõpsuga (`apps/web/src/showmenu.ts`). Mängu juhil (admini rollis) on kaks ühesugust menüüd kõrvuti, sinise käsk vasakul ja punase käsk paremal; kummagi saab päisest eraldi sulgeda ja kirjutatakse sellesse käsku, mille menüüd viimati puudutati. Menüüde ja kaardi seaded on kasutaja kontol. Kaardi paremas ülanurgas on kihtide nupu kõrval **koha ja aadressi otsing** (`apps/web/src/placesearch.ts`): leitud koht tähistatakse, tuuakse keskele ja näha on umbes 10 × 10 km. Otsing kasutab Maa- ja Ruumiameti teenust In-ADS otse brauserist (tasuta, võtit ei ole vaja, piirang 3000 päringut 10 minuti jooksul ühelt IP-aadressilt); teenusele läheb ainult otsingutekst.
3. Lisa tingmärgid: vastase märk punktist **D1.1**, oma märk punktist **D3.2** (sama nupp on all kiirmenüüs). Tingmärkide valiku ülaosas on joone kohal kuus enamkasutatavat märki selle järgi, mida oled ise kaardile pannud (`apps/web/src/freqsym.ts`); all on kõik märgid oma kohal alles. Iga mängus osaleva üksuse koosseisu saad paremal osas V muuta: lisa ja eemalda mehi ning muuda nende ametikohta.
   **Struktuur:** admin muudab seda eraldi vahekaardil **Haldus** (paremal ülal, X): pilt näitab leppemärkidega, kes kus on ja millega, ning igale võitlejale saab anda relva ja sõiduki; lisa, kopeeri koos alluvatega, nimeta, järjesta ja tõsta teise ülema alla; kõik salvestub korraga ja enne saab tagasi võtta. **Tüüpskeemid** on osas **N**: vali vastane, suurus ja skeem (rünnak, kaitse, varitsus, viivitus, varjestus või rännak, koondumisala, puhkelaager) ning klõpsa kaardil (`packages/engine/src/schemes.ts`).
   **Mängud:** paremal **L → Mängud** loob praegusest plaanist nimega mängu koos selgituse, struktuuri, asukohtade ja paigutusega (tabel `ops`). Osalejad näevad seda alles pärast nuppu **Anna osalejatele kätte**. Käiv mäng on koopia, mis salvestub iga 10 sekundi järel faili `rooms.json` ega muuda algseadistust.
4. Joonista eesmärgid (**Eesmärk**). Mängus annavad need punkte sellele poolele, kes neid hoiab.
5. Määra **mänguala** (T1): praegusest kaardivaatest või kahe klõpsuga, üks nurk ja vastasnurk. Hiljem saab ala nurki ja servi kaardil lohistada. Serva keskel olevast täpist lohistades tekib sinna uus nurk, seega ei pea ala olema ristkülik (uus nurk kaob, kui see tagasi sirgele lohistada). Väljapoole ala kuju ükski üksus ei pääse. Rakendus loeb OpenStreetMapist metsad, veekogud, asulad ja teed (kuni 12 x 12 km).
6. **Mäng → Mängi arvutivastase vastu** (käib serveris, nii et mäng jätkub ka pärast restarti ja teised saavad koodiga sinu poolele liituda) või **Loo mäng teisele arvutile**.

Klaviatuur: `Ctrl+Z` võta tagasi, `Ctrl+Y` tee uuesti, `Delete` kustuta valitud, `Enter` või topeltklõps lõpetab joonise, `Esc` katkestab, mängus `tühik` paneb pausile (hoides ja vasaku nupuga vedades nihutab kaarti).

### Admin, valmis mängud ja salvestamine

- **Kes ma olen:** kaardi kohal on kogu mängu aja märk ADMIN või MÄNGIJA. Admini jaoks on vasakul kaks eraldi valikut: kuidas mängijad näevad ja kuidas admin ise näeb (näen, näen ja kuulen, ka viimati nähtud, kõike). Vaate filtreerib server.
- **Korrektuurid:** admin peatab mängu, liigutab üksust, muudab selle jõudu või võtab selle välja ja jätkab. TOM-is alustab nupp järgmise etapi enne aja lõppu.
- **Valmis mängud:** aknas **Mängud…** saab admin lisada vaikimisi mänge (kaitse, rünnak, paiknemine, rännak, viivitus; `apps/web/src/presets.ts`) või enda plaani. Osaleja valib „Mängi arvuti vastu“ (teist poolt juhib arvuti admini plaaniga) või „Mängi teise poolega“. Kui teine pool juba ootab, liitutakse sama mänguga ilma koodita.
- **Algseis ja mustand:** iga muudatus läheb kohe mustandina brauserisse ja mõne sekundi pärast serverisse (vt järgmine punkt), serveris olevat mängu või plaani see ei muuda. Algseisu kirjutab üle ainult kinnitatud **Kirjuta algseis üle**; mängu alustamine ja poole vahetamine küsivad, mida salvestamata muudatustega teha. Ülaribal ja osas **L** on näha, mida muudetakse ja millal viimati salvestati (`apps/web/src/saved.ts`). Server keeldub üle kirjutamast seisu, mis on vahepeal mujal uuesti salvestatud (`baseChanged`).
- **Alusta mängu:** osas **K** avaneb üks aken nelja sammuga (`apps/web/src/newgame.ts`): 1) mängu nimi, tähtaeg, privaatne või avalik; 2) plaan (praegune, olemasolev või uus); 3) struktuuriüksused; 4) mängijad. Plaanide ja struktuuriüksuste loendit saab järjestada looja järgi ja valida, kelle omi näidatakse. Mäng kasutab plaanist koopiat: plaan ja struktuuriüksused jäävad alles ka siis, kui mäng aegub või kustutatakse.
- **Liitumine:** pärast alustamist näeb looja kuuekohalist koodi ja linki (`#join=KOOD`), hiljem on kood osas **K**. Teine mängija kirjutab koodi lahtrisse **Liitu koodiga** või avab lingi. Avalikud mängud on osas **K** kõigile loendis (`GET /api/games`), privaatsed ainult osalejatele. Avalik tähendab liitumist, teise poole plaani ei näe keegi. Vanade mängude neljakohalised koodid kehtivad edasi.
- **Liitumine ilma kontota:** sisselogimise lehel on **Liitu koodiga**: kood ja mängijanimi, siis pool ja struktuuriüksus. Külaline näeb ainult seda mängu ja oma poolt, admini õigusi, plaane ega salvestusi tal ei ole (`POST /api/guest`, allkirjastatud küpsis `tkm_g`, andmebaasi kontot ei teki; muud API osad nõuavad kontot). Kood ei võta uusi mängijaid vastu pärast mängu lõppu ega tähtaega. Ühelt aadressilt saab 15 minuti jooksul valesti proovida 10 korda. NB! Kellel on kood, saab küpsist kustutades uue nimega uuesti tulla, seega anna kood ainult oma mängijatele.
- **Vaatleja:** väiksem nupp **Vaatleja** Sinise, Punase ja mängu juhi kõrval (rolli valik, osa **A**, ülariba silt „Oled: …“). Vaatleja näeb mõlema poole käske, üksusi, tööriistu ja muudatusi reaalajas, muuta ei saa ta midagi: server lubab tal ainult vaadet vahetada ja andmeid küsida, ka siis, kui tal on admini konto (`Room.watchers`, `apps/server/src/rooms.ts`; `apps/web/src/watch.ts`). Ta siseneb eraldi 8-kohalise koodi või lingiga, mille teeb ja tühistab admin aknas **Mängud** või mängu ajal osas **K** (`POST /api/games/watch`); ka kontota külaline saab nii vaadata. Mängija pooleli mängus vaatlejaks ei pääse ja vaatleja sama mängu mängijaks ei saa. NB! Kontota külalist ära ei tunta: kes küpsise kustutab ja teab mõlemat koodi, saab uue nimega tulla.
- **Enda struktuuriüksused:** iga kasutaja saab teha oma struktuuriüksuse ja märkida selle avalikuks. Teised saavad avalikku kasutada, aga mitte muuta. Üksused, mida üldises struktuuris ei ole, käsutab mängus pataljoniülem. Üldist struktuuri muudab endiselt ainult admin. Tabelile `org_templates` lisanduvad käivitamisel veerud `owner` ja `shared`, versiooninumber ei muutu.
- **Mustand serveris ja varasemad seisud:** igal kasutajal on serveris üks privaatne mustand, mis kirjutatakse iga kord üle ja avaneb ka teises arvutis (`apps/web/src/draft.ts`, tabel `drafts`). Kui server ei vasta, jääb töö brauserisse ja saadetakse hiljem. Kahes arvutis muudetud mustandi puhul küsitakse, kumb jääb. Osas **L** nupp **Varasemad seisud** näitab viimast 10 seisu (tabel `draft_states`): kõige rohkem üks iga 10 minuti kohta, lisaks seis enne teise plaani avamist ja enne suure osa kustutamist. Vanemad kustuvad ise. Seisu avamisel jääb praegune töö samuti loendisse. Nimega plaane mustand ei muuda. Tabelid luuakse käivitamisel ise ja andmebaasi versiooninumber ei muutu.
- **Käskude arhiiv:** iga muudetud käsu osa (B, C, D, ka käsu kaardijoonised) jääb kellaajaga alles; nupp **Varasemad versioonid** on osades B, C ja D ning mängu ajal käsu all. Salvestub ainult muutunud osa, sama inimese muudatused samas osas alla 1 minuti vahega on üks versioon. Oma plaanis tekib versioon mustandi salvestumisel, valmis mängus nupuga **Salvesta mäng**, TOM-is mängutoas. Pool näeb ainult oma käske, mängu juht mõlemat, piirang on serveris (`apps/server/src/orderlog.ts`, tabel `order_versions`, luuakse käivitamisel ise, versiooninumber ei muutu). Arhiiv kustub koos plaani või mänguga; mängu aegumine seda veel ei kustuta. Ilm ja päris üksuste asukohad arhiivi ei lähe.
- **Avalik ja privaatne plaan:** plaan on vaikimisi privaatne. Linnukesega **Avalik** näevad seda ka teised (**Minu plaanid → Teiste avalikud plaanid**). Avaja saab automaatselt oma privaatse koopia nimega „algne nimi, kasutajanimi, AAAAKKPP TTMM“, algne plaan ei muutu. Sama salvestuse uuesti avamisel tuleb lahti varasem koopia. Mängust avatud plaani avalikuks teha ei saa. Andmebaasi versioon 12 (`plans.shared`, `src`, `src_rev`).
- **Mängu salvestus:** lahingu alguses tekib ise üks kirje nimega „plaani nimi, osalejad, AAAAKKPP TTMM“, kus on mängu alguse plaan ja kogu kulg. Seda täiendatakse mängu ajal, uusi kirjeid juurde ei teki. Kulg jääb alles ka siis, kui server taaskäivitub või mäng jääb lõpetamata. Pooleli mängu kulgu näeb ainult admin, osalejad pärast lõppu või tähtaega. Inimese mängimata poole salvestatud plaan jääb mängijale peitu.
- **Salvestamine:** alguspunkt on valmis mäng (`ops`), hetke olukord on nimega salvestis (`snaps`, andmebaasi versioon 10), mille saab uue mänguna avada nii mitu korda, kui vaja. Pooleli ja lõppenud mäng salvestuvad ise; lõppenud mängu taasesitus on järelarutelus.
- **Arvuti arvuti vastu:** osas **K** saab admin valida mängu, kus mõlemat poolt juhib arvuti. Mäng algab kohe 5× kiirusega, kiirust saab muuta ja mängu peatada.
- **Olukord:** vasakul punktides D1.1 ja D1.4 avanevad vastase ja omade positsioonid. Sealt pannakse struktuuri kasutamata üksusi kaardile või võetakse üksus reservi. Reserv mängus ei osale. Üksuse, pooljao või lahingpaari saab ajutiselt teisele allutada (`packages/engine/src/attach.ts`).

### Mida siit näeb

Silma nupp kaardi vasakus servas (sama nupp on tööriistade, käskude ja üksuse menüüs) näitab, mida valitud üksuse kohalt või kaardil valitud punktist näha on. See töötab nii planeerimisel kui ka mängus.

- **Kaardil:** roheline on ala, kus märgatakse ka paigal seisvat vastast, kollane on nähtav maastik, kus vastane võib märkamata jääda, tume on varjatud.
- **Silmapiirivaade:** lihtne pilt valitud suunas (90 kraadi), nooltega saab pöörata. Kõrgused on venitatud. Mängus on pildil ainult need vastased, keda oma pool juba teab.
- **Üks reegel:** vaade, udu, vastase märkamine ja otsetuli kasutavad sama arvutust (`packages/engine/src/sight.ts`). Vaate sulgeb maapind või üle 100 m metsa või hooneid, mille ladvast vaatejoon üle ei käi. Andmed on ligikaudsed: maapind 50 m sammuga, puud 15 m ja hooned 8 m.
- **Kõrgused** loetakse mänguala määramisel ja salvestatakse koos maastikuga. Vanemale plaanile lisatakse need vaate esimesel avamisel; ilma kõrgusteta on maapind mängus tasane.

### Ühine operatsioon: kaks plaanikihti

Admin teeb algplaani ja avaldab selle (**Fail → Avalda ühise operatsioonina**). Sinine ja punane avavad selle, kirjutavad oma käsu, joonistavad oma kihtidele ja paigutavad oma üksused. Server saadab poolele ainult tema osa; vastase märke näeb siis, kui admin on nende kihi märkinud mõlemale nähtavaks. Mängu stsenaariumi paneb kokku server.

- **Ilm** määratakse käsitsi, valitakse juhuslikult kuu järgi või loetakse Keskkonnaagentuuri vaatlustest ([ilmateenistus.ee](https://www.ilmateenistus.ee), aadressi saab muuta muutujaga `WEATHER_URL`). Udu piirab nähtavust, vihm ja lumi aeglustavad liikumist, tuul viib suitsu ja hajutab kaudtuld.
- **Päike ja kuu** liiguvad kaardi serva mööda oma tegelikus ilmakaares mängu kella, kuupäeva ja koha järgi (`packages/engine/src/sky.ts`); kaarti pöörates või kallutades liiguvad need kaasa. Öösel on näha kuu õiges faasis; tuhm kuu tähendab, et see on silmapiiri all. Pilvi on ümber seda rohkem, mida suurem on pilvisus. Peita saab vasakul **Omad: näita kaardil**. Pilvisus ja kuuvalgus mängu nähtavust ei muuda.
- **Tuletoetus:** ülesande päästik on kellaaeg, vastane sihtkohas või käsk. Kellaaja ja vastase peale avab miinipilduja tule ise.
- **Struktuuriüksus kaardile:** mängijate valikus (K) vali sinistele ja punastele üksus struktuurist. Sinised lähevad mänguala vasakusse ja punased paremasse serva lahingrivistusse. Aktiivseid üksusi saab koos lohistada, reservi panna, neile vaatlus- ja kaitsesuuna anda ning panna nad lahingrivistusse või taktikalisele rännakule (nupud kaardi all). Laius ja pikkus sõltuvad taktikast, üksuse suurusest ja maastikust (`packages/engine/src/arrange.ts`).
- **Mitu üksust korraga** (planeerimisel ja mängus): klõps ikoonil valib selle üksuse, `Ctrl` (Macil `Cmd`) all hoides lisab valikule või võtab ära. Kaks klõpsu tühjal kohal annavad ristküliku ja vasaku nupuga tühjalt kohalt vedades tekib vaba kontuur; mängus, kui midagi on juba valitud, saadab klõps tühjal kohal üksused sinna ja ristkülikuks vajuta „Vali ala“. Kaarti nihutab keskmine nupp või tühik koos vasaku nupuga. Aktiivsete üksuste ringi nupust „Liikumine“ või „Vaatlus“ tõmmatakse nool. Paremklõps avab mängu etapile vastava kiirmenüü. Puuteekraanil nihutab kaarti sõrm, kontuur algab hetke paigal hoitud sõrmega, menüü avab pikk vajutus ja valikule lisab „Vali mitu“. Paigutus jääb liikudes samaks (`apps/web/src/picker.ts`, `dirring.ts`, `group.ts`).
- **Kaotused märgil:** kaotustega üksuse raam on sinine või punane ja sisemus nii palju läbipaistvam, kui palju on kaotatud.
- **Timeline (W)** kaardi all näitab suletult ainult kellaaegu ja rõhutatult hetke kellaaega. Kolmnurk avab sündmused. Need leitakse käskudest ise: kellaajad (10:30, kell 10.30), H-tunni ajad (H+30) ja „45 minutit pärast lahingu algust“, lisaks Timeline’i tegevused ja kellaajaga tuleülesanded.
- **Kell** ülemisel ribal loeb planeerimisel aega tagurpidi: **1. Esmane lahtimõtestamine** (15 min) ja **2. Paiknemisskeem** (30 min). Kell käivitub nupust **Alusta**, teine etapp nupust **2. etapp**. Üle läinud aeg on punane ja plussiga. Ajad on fikseeritud ja kella nupud on ainult ülaribal; teises etapis viib nupp ↺ kella algusesse. Ainult TOM-i olukorral saab etappide pikkust muuta osas T3. Lahingus on kulunud mänguaeg ja selle kõrval mängu kellaaeg. Klõps kellal näitab kohalikku aega. Kell on plaani juures (`apps/web/src/planclock.ts`): värskendamisel see jätkub, kinni pandud plaani aeg seisab.
- **Aeg mängus:** kiirus 1× kuni 30× ja ajahüpe 15 minutist 3 tunnini. Hüpe peatub olulise sündmuse peale. Sama liiki uudis (tuli, kaotused, sama tüüpi vastane) ei peata hüpet 5 mänguminuti jooksul uuesti, ka siis, kui see on teise üksuse kohta; üksuse häving ja eesmärgi vahetus peatavad alati. Aega juhivad mängu looja ja admin.
- **Aegumine:** mängu loomisel valitakse, millal see aegub. Aegunud mängu avada ei saa, aga andmed jäävad alles. 7 päeva pärast aegumist küsitakse adminilt, kas mäng kustutada või pikendada. Server ise midagi ei kustuta.

### Nähtavus

Admin valib enne mängu või mängu ajal, mida mängijad vastasest näevad: **kõik**, **ainult praegu nähtav või kuuldav** (silmist kadunud vastane kaob ka kaardilt, aga tegutseb edasi) või **nähtav ja viimati nähtud koht** (jääb 15 minutiks). Sõitva masina mootorit kuuleb kuni 800 m ja tulistamist kuni 2 km kauguselt; tuul ja sadu vähendavad seda ning koht on ainult ligikaudne (200 m ruut). Reegel on mootoris `heardBy` (sim.ts).

**Käsud vabas vormis:** vasakul on **Kõrgema üksuse käsk** ja **Minu üksuse käsk**. TOM-is kirjutab esimese admin, teise poole ülem. **Timeline’i** ööpäevariba näitab koidikut, päikesetõusu, loojangut ja pimenemist mänguala asukohas valitud kuul.

### Taktikaline otsustusmäng (TOM)

1. **Admin** teeb olukorra nagu tavalise operatsiooni (üksused, eesmärgid, käsk mõlemale poolele) ja paneb paremal **T3 → See plaan on TOM-i olukord**. Seal saab muuta etappide pikkust (vaikimisi 15 ja 30 minutit) ja seda, kui kaugele tohib üksust algkohast nihutada (vaikimisi 300 m). **Ilm** võib olla plaani järgi või juhuslik ja **Kellaaeg** plaani järgi, juhuslik või päris kohalik (Eesti) aeg: need selguvad kella käivitamisel, on planeerimisel näha ja igas mängus uued. **Ava näidisolukord (rühm)** annab valmis rühma rünnaku.
2. **Ootamine:** olukord on kõigi eest peidus, kuni mängu looja käivitab kella.
3. **Esmane lahtimõtestamine (15 min):** mängija loeb olukorda ja kirjutab, kaart on lukus.
4. **Paiknemisskeem (30 min):** mängija analüüsib vastast, paigutab üksused, paneb marsruudid, joonistab ja kirjutab käsu. Lõpus läheb plaan lukku ja algab lahing.

Etapp lõpeb, kui mõlemad pooled on valmis (arvutivastane on alati valmis) või kui admin alustab järgmist. Aja täitumine etappi ei lõpeta: kell läheb punaseks ja loeb üle läinud aega ning siis saab järgmise etapi alustada ka mängu looja.

Plaani kirjutab poole kõrgeim kohalolev ülem, teised näevad tema tööd. Admin, kes loob mängu teisele arvutile, on mängu juht: ta näeb mõlemat mustandit, aga ei kirjuta. Kell seisab, kui admin paneb pausi, ruum on tühi või server taaskäivitus. Kihi juures saab admin valida, kas seda näevad mõlemad pooled või ainult üks (näiteks teadaolev vastane).

### Järelarutelu

Esitus hõlmab kogu mängu: TOM-i **planeerimise käiku** sammhaaval (kes, millal ja mida muutis) ning lahingut koos iga mängija antud **käskudega**. Ajapiirangut lahingul ei ole: see kestab, kuni üks pool on hävitatud või mängu juht selle lõpetab (**K → Lõpeta lahing ja ava järelarutelu**). Lõpetada saab mängu looja või admin.

Pärast lahingu lõppu avaneb **Järelarutelu** lõpuaknast või tulemuste loendist (paremal **M → Mängitud mängud ja taasesitus**). Lahingut saab ajajoonel edasi ja tagasi kerida ning vaadata kolme moodi: mõlemad pooled, nagu tegelikult oli, või ainult see, mida üks pool sel hetkel nägi. Plaanitud marsruut on katkendjoon, tegelik teekond pidev. Vasakul on iga üksuse kohta plaan ja tegelikkus: millal jõudis kohale, suurim kõrvalekalle, millal hävis. **Kahjud** loetleb mõlema poole tabamused: aeg, põhjus, kaotus, ründaja (kui see on teada) ja kaevumise tase.

**Uuesti mängimine:** keri salvestis sobivale hetkele ja vajuta osas **M** nuppu **Mängi uuesti alates …**. Tekib uus mäng uue koodiga, mis algab pausil: üksuste kohad, kaotused, laskemoon, kaevumine ja punktid on nagu tol hetkel (`gameAt` failis `packages/engine/src/replay.ts`). Õhus olnud mürsud, droonid ja vastase varem nähtud kohad algavad tühjalt. Alustada saab see, kes tohib salvestist vaadata.

Salvestatakse kõik serveris peetud mängud (esimesel tunnil kaader iga 10 mänguaja sekundi järel, edasi harvem). Vaadata saavad ainult selles mängus osalenud ja admin ning alles pärast mängu lõppu.

### Soomustehnika, tüüpüksused ja vastase struktuur

- **Üksused:** omad CV90, Pasi ning Sisu ja MAN veok, vastasel MT-LB, BMD-2 ja BRDM-2. Kaudtuli: miinipildujad, 2S9 Nona, iseliikuv haubits ja reaktiivsuurtükk.
- **Tüüpüksused** (paremal **N**): vali motolaskurpataljon, õhudessantpataljon või oma pataljoni näidis, vali rühm või kompanii ja klõpsa kaardil. Üksused on kohe õiges alluvuses ja arvuti kasutab selle vastase taktikat (seda saab muuta: **T2 → Arvuti taktika**).
- **Enda mallid:** admin saab tüüpstruktuuri võtta ühe poole struktuuripuuks või salvestada enda struktuuri mallina. Teine pool jääb samaks.
- **Peale ja maha:** jalavägi läheb seisva masina peale (G, masin kuni 75 m kaugusel) ja tuleb maha (N). Masina andmetes ja paremklõpsu menüüs on vabad kohad ning nimekiri, kes peale läheb: kaugemal olija tuleb enne jalgsi masina juurde, ja kui kõik ei mahu, läheb osa jaost. „Sõida siia ja jalastu“ (A) paneb mehed sihtkohas maha, „Sõida siia ja jää peale“ (C) jätab nad masinasse. Kes masina peal ei ole, liigub jala kiirusega.
- **Kompanii autod:** auto ei pea kuuluma ühele jaole. Kompanii all olevasse autosse saab panna iga rühma mehi, ja auto saab anda teise rühma alla osas D1.4 nii plaanis kui ka mängus.
- **Juht on masinas:** kui jao ametikohtade seas on juht ja jaol on kaardil oma masin, kuulub ta masina meeskonda. Jao meeste hulgas teda ei loeta ja eraldi käske ta ei saa. Hävinud masinast pääseb ta pooltel juhtudel ja jätkab jalgsi.
- **Kontakt sõidu ajal** (`packages/engine/src/drill.ts`): kui peal olijatega masin satub tule alla või näeb vastast tema laskekauguses, sõidab see ise lähimasse varju, mehed tulevad maha, võtavad ringkaitse, otsivad varju ja lasevad vastu. Nii on mõlemal poolel. Mängija uus käsk jääb peale ja peatab ise tegutsemise 3 minutiks.
- **Varitsus ja liivakotid:** peidus ja märkamata jalavägi laseb meestega auto kuni 250 m kaugusele ja avab siis tule. Kolmemeheline meeskond tekitab autos istuvale jaole keskmiselt umbes 75% kaotusi, liivakottidega autos umbes 25%. Liivakotid valitakse veoki andmetes enne mängu („Kindlustus: liivakotid“).
- **Soomus** on eest tugevam kui küljelt ja tagant. Jalavägi ohustab soomukit kuni 250 m pealt, kõige rohkem metsas ja asulas. Paigal masin leiab 2 minutiga varjatud tulepositsiooni.
- Allikad, mängu jaoks valitud arvud ja lüngad on failis [docs/vastane.md](docs/vastane.md).

### Mängu reeglid lühidalt

- **Valgus** sõltub algusajast, kuust ja mänguala asukohast. Pimedas näeb umbes kolmandiku päevasest kaugusest ja tuli on ebatäpsem, aga tulistaja paistab kaugemale.
- **Nähtavus:** üle 100 m metsa või asulat vaatejoonel sulgeb nähtavuse. Vastast, kes on lähemal kui 75 m, märgatakse alati, ka pimedas ja varjes. Silmist kadunud vastane jääb kaardile poolläbipaistvalt viimati nähtud kohta (kuni 15 minutit).
- **Liikumine:** jalavägi liigub metsas ja soos aeglasemalt, sõidukid sinna ei pääse (ainult teed mööda läbi). Kiire liikumine on nähtavam, varjatud liikumine poole aeglasem.
- **Vahed ja teevalik:** kaks oma üksust ei jää samasse punkti: hõivatud sihtkoha korral minnakse kõrvale (40 m), kolonnis hoitakse vahet ja peatudes hargnetakse (`packages/engine/src/spacing.ts`). Jalavägi eelistab metsa ja asulat lagedale, kui ring on kuni umbes kaks korda pikem; kiirel liikumisel minnakse otsemalt (`path.ts`, `footCost`). Vastase lehe teede valik kehtib koos sellega.
- **Laskemoon ja DOS:** vasak menüü D3.9 näitab iga üksuse kaasas olevat moona, kulu ja päevavarusid; päevanorme muudab parem menüü R1. Kui kaardil märgid kattuksid, lükatakse need lahku ja joon näitab tegelikku kohta.
- **Tuli** surub üksuse maha: see tulistab ja liigub kehvemini ning 80% juures ei liigu üldse. Laskemoon kulub ja täieneb rahulikult algkohas seistes. Paigal olles üksus kaevub.
- **Kaevumine:** plaanis valitakse üksusele tase (kerge vari, kaevik, katvarjega kaevik) ja kas see on alguses valmis. Kaevik valmib vaikimisi 3 tunniga (tunniga ainult kerge vari); aega saab muuta mängu seadetes. Kaitse arvud on failis `packages/engine/src/damage.ts`.
- **Jõudude suhe:** kaevunud kaitsja vastu vajab ründaja vaikimisi 3-kordset ülekaalu (jagu ründab rühm). Väiksema jõuga ründaja tuli mõjub nõrgemalt ja kaitsja oma tugevamalt. Vajaliku ülekaalu ja mõju tugevuse seab admin paremal osas R3, ka pooleli mängus (`packages/engine/src/odds.ts`).
- **Eesmärgi võtmine:** eesmärk on selle poole käes, kelle üksused on seal (150 m raadiuses) üksi. Kui kohal on mõlemad, läheb eesmärk üle siis, kui ühe poole ülekaal on kestnud 3 minutit. Vaja on sama ülekaalu, mis on seatud R3 all, aga vähemalt kahekordset. Rünnaku käitumisega ja vallutamise missiooniga üksused otsivad eesmärgi ümbruse läbi, kuni see on oma käes.
- **Droonid:** üksusele saab anda FPV-sid ja luuredroone. Luuredroon vaatleb ja võib teha kaks heidet, FPV ründab ühe korra. Tabamine sõltub tuulest, valgusest, maastikust ja liikumisest (`drones.ts`).
- **Kahjude hindamine:** oma pool saab täpse ettekande, ründaja ainult hinnangu selle kohta, mida tema üksused või droonid nägid. Kogu loend (`GameState.damage`) avaneb mõlemale pärast mängu lõppu.
- **Meeskonnad:** jalgsi jao saab jagada kaheks (J) ja osad veel kord kaheks, igale eraldi käske anda ning 100 m raadiuses jälle ühendada (U). Tulejõud, kaotused ja punktid jagunevad meeskonna suuruse järgi, nii et jagamine ei anna eelist juurde (`packages/engine/src/teams.ts`).
- **Relvastus ja laskemoon** (`packages/engine/src/arms.ts`): paremal osas **R1** saab iga üksuse liigi kohta muuta laskekaugusi, efektiivset mõju (kaotused) ja häirivat mõju (mahasurumine), mõjuala raadiust, mõju metsas ja kaevunud sihtmärgile (maapinnal ja õhus lõhkedes eraldi), päevanormi (1 DOS), varu ja täitmise aega. Plaani salvestuvad ainult muudetud väärtused; mängijale on tabel lugemiseks. Kaudtuli saab lasta ka õhus lõhkeva moonaga: see jõuab kaevikusse paremini, kaetud varjendisse mitte. **AGM** (vastase automaatgranaadiheitja) laseb otse 700 m ja käsu peale kaartult ebatäpselt 1700 m; arvuti ise kaartult ei lase. Vaikeväärtused on mängu tasakaalu jaoks, mitte tehnilised andmed.
- **Kaudtuli:** miinipilduja laseb valitud punkti kildmürsu või suitsu. Mürsk lendab 20 s, on täpsem, kui keegi omadest sihtkohta näeb, ja teeb kahju ka omadele. Tuli algab ainult tuleplaani päästiku või käsu peale, tulereegel „Vaba tuli“ seda ei käivita. Arvuti juhitav pool tellib tule nähtava sihtmärgi pihta, mis ohustab tema üksusi või eesmärki, aga alles siis, kui sihtmärki on jälgitud kergel tasemel 4, keskmisel 2 ja raskel 1 minut.
- **Käitumine** määratakse üksuse kaupa või kõigile korraga (**Vali kõik**): ainult käsud, enesekaitse (hoiab kohta, taandub suurte kaotustega), rünnak või luure. Rünnaku käitumisega jalavägi sõidab pikema maa kõrval seisva sama käitumisega masina peal ja tuleb enne eesmärki maha. Mängija käsk täidetakse enne.
- **Käsud otse üksusel:** paremklõps või pikk vajutus tingmärgil avab sama käsumenüü. Kui üksus on valitud ja paremklõps on vastase märgil või tühjal kohal, läheb menüüst valitud missioon kohe sinna.
- **Lahingu riba kaardi all:** „Ettekanded“ ja „Abiline“ on kõrvuti kaardi all, mitte kaardi peal, et need üksusi ei kataks. Riba kõrgus ei sõltu ettekannete arvust.
- **Taandumine omal algatusel:** alla 30% elujõu või peaaegu otsas laskemoonaga üksus, mis tegutseb ise (missioon täidetud, käitumine määratud või juhib arvuti), läheb algkohta ja kannab ette põhjuse.
- **Arvuti** juhib vastast ja soovi korral ka oma poole üksusi, mida ükski mängija ei juhi. Lahkunud mängija üksused võtab arvuti üle minuti pärast.
- **Udu** saab mängu ajal välja lülitada admin-konto (**Mäng** vaheleht). Pärast mängu lõppu näevad kõik kogu kaarti ja kokkuvõtet.

### Kihid ja väike ekraan

**Seadistus** vahelehel saab valida, kas näidata jagusid, rühmasid, kompaniisid, kaitserajatisi, tegevusi, jooniseid ja eesmärke. Peidetud jaod koondatakse struktuuri järgi rühma märgiks ja peidetud rühmad kompanii märgiks; koondmärgil klõps valib kõik selle üksused. Nupud **A−** ja **A+** kaardil muudavad kõigi märkide suurust, suhtelist suurust (jao osad, jagu, rühm, kompanii) saab muuta eraldi. 

**Liugmenüüd:** vasaku ja parema menüü serval on sang (**Käsk** ja **Mängud**): klõps avab, klõps sulgeb. Kitsal ekraanil on lahti korraga üks. **Kiirmenüü** kaardi all käib samamoodi oma sangast: mängus on seal valitud üksuse käsud (liikumine, käitumine, tuli, toetus), planeerimisel ja TOM-is marsruut, manöövrinooled, taktikalised tegevused, jooned ja kaitserajatised. Pikka rida saab kerida hiireratta või sõrmega. Menüüde olek on frontendis `settings.ui`, server salvestab selle kasutaja kontole (tabel `prefs`).

### Tingmärkide suurus ja üksuse tasemed

**Missioon üksusele:** klõpsa üksusel kaardil, vali avanevast menüüst missioon ja klõpsa kaardil sihtkohta. Vasakul punktis D3.1 on iga üksuse ülesanne käsu tekstina. Missioon (võta koht, kaitse kohta, luura, toeta tulega, liigu, hiili, taandu) määrab tempo, tulereeglid ja selle, kuidas üksus teel ja kohal ise tegutseb. Struktuuri ennast muudetakse paremal. Jao sisse suumides juhitakse iga jagu eraldi, lähemal pooljagu ja kõige lähemal lahingpaari; siis on näha ka üksikvõitlejad ja struktuuris seotud lahingpaaride vahel joon. Valitud jao osa märgil klõpsates valitakse see osa ja esimene käsk eraldab ta jaost. Tõstuklahviga jääb joonistatud marsruut alles.

**Seadistus** vahelehel saad muuta tingmärkide suurust ja määrata, millisest suumist alates on üksus jagatud väiksemateks osadeks: üksikvõitleja, lahingpaar, meeskond, pooljagu ja grupp. Sama on kaardil suuminuppude kõrval: näit (0,25x, 0,5x, 1x, 2x, 3x …, kus 1x on suum, millest alates on iga jagu eraldi) ütleb praeguse suumi ja taseme ning avab akna, kus iga taseme jaoks (ka jagu, rühm ja kompanii) valid, kas seda näidatakse, millisest suumist alates ja kui suur on ikoon. Igal tasemel saad muuta meeste arvu märgi kohta ja suumi, millest alates see tase on näha, või taseme välja lülitada. Üksikvõitleja tasemel on igal mehel oma relvaliigi märk ja ametikoha lühend (näiteks AJ on autojuht ja SAN sanitar).

## Ülesehitus

```
packages/engine   mängumootor: maastik, teeotsing (A*), nähtavus, lahing, arvutivastane, stsenaariumi fail
apps/server       Node.js server: kontod ja struktuur (SQLite), API ja WebSocketi mänguserver (ainult server arvutab mängu)
apps/web          veebiäpp: Vite, MapLibre GL, milsymbol
```

- **Mängumootor on deterministlik:** sama algseis ja samad käsud annavad alati sama tulemuse. Sama kood jookseb brauseris (arvutivastase vastu) ja serveris (võrgumäng).
- **Udu ei saa petta:** server saadab igale mängijale ainult tema oma üksused ja vastase üksused, mida need näevad (`viewFor`).
- **Andmemaht on väike:** mängija saadab ainult käske, server saadab nähtava seisu ümardatud numbritena ja pakitult umbes 3 korda sekundis. Iga ettekanne saadetakse üks kord ja pausi ajal muutumatut seisu ei korrata.

### Laiendamine

- **Uus tingmärk:** lisa rida `apps/web/src/symbols.ts` massiivi `CATALOG`. Väli `game` seob selle mängu üksusetüübiga.
- **Uus ametikoht:** lisa see `ROLES` objekti samas failis.
- **Uus üksusetüüp mängus:** lisa see `packages/engine/src/units.ts` faili (kiirus maastiku kaupa, vaatlus- ja tuleulatus jne).
- **Uus tüüpstruktuur või taktika:** struktuur `packages/engine/src/forces.ts`, taktika `doctrine.ts`. Enda mallid on andmebaasi tabelis `org_templates`.
- **Uus missioon:** lisa see `MISSIONS` objekti failis `packages/engine/src/mission.ts`, tüüpi `MissionKind` ja sõnastikku võtmetega `ms_<võti>` ja `msH_<võti>`.
- **Uus käsk:** lisa `Order` tüüp failis `packages/engine/src/types.ts`, selle täitmine `applyOrder` funktsiooni failis `sim.ts`, kontroll serveris (`sanitizeOrder` failis `apps/server/src/rooms.ts`) ja kirje massiivi `ORDERS` failis `apps/web/src/orders.ts` (nupp, kiirklahv, kiirmenüü ja üksuse menüü tekivad sellest ise).
- **Uus menüü osa:** lisa kirje funktsiooni `planSections` või `playSections` (vasak) või `rightSections` (parem) failis `apps/web/src/main.ts`, anna talle tähis failis `labels.ts` ja selgitus `sec.<id>` failis `help.ts`. Käsu vorm on failis `orderbook.ts`. Punktid, väljad ja nende kontroll on failis `packages/engine/src/brief.ts` (uue välja lisamiseks piisab võtmest seal ja tekstist `bt_<võti>` sõnastikus), kopeerimine failis `ordercopy.ts`.
- **Uus tegevuse tingmärk:** lisa kirje massiivi `TASKS` failis `apps/web/src/tasks.ts` (kuju kahe punkti järgi, nimi ja täht).
- **Uus kaitserajatis:** mõju mängus failis `packages/engine/src/works.ts`, joonis failis `apps/web/src/geometry.ts`.
- **Uus ettekanne:** lisa kood tüüpi `EventCode` ja tekst sõnastikku võtmega `ev_<kood>`.
- **Uus keel:** lisa sõnastik faili `apps/web/src/i18n.ts` ja kirje massiivi `LANGS`. Keelemenüü on üleval paremal.

## Testid

```bash
npm test         # mängumootor, server ja menüüde kujundus (viimane vajab Playwrighti, muidu jääb vahele)
npm run typecheck
```

## Andmed ja litsentsid

- Aerofoto, põhikaart ja hübriidkiht: © Maa- ja Ruumiamet.
- Maastiku klassid ja OpenStreetMapi kaart: © OpenStreetMapi kaastöötajad (ODbL), vektorkaardid [OpenFreeMap](https://openfreemap.org).
- Maapinna kõrgused: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), Eestis EU-DEM. Produced using Copernicus data and information funded by the European Union - EU-DEM layers.
- Ilmavaatlused: Keskkonnaagentuur, [ilmateenistus.ee](https://www.ilmateenistus.ee).
- Tingmärgid: [milsymbol](https://github.com/spatialillusions/milsymbol) (MIT).

## Taktikalehed, abiline, 3D ja enda kaardid

- **Taktikalehed** (admin, **Haldus → Taktika**): kolonni ja lahingurivi redaktor, vt `docs/vastane.md`.
- **Abiline**: avaneb ja sulgub ülariba nupust ning ütleb, millega järgmisena tegeleda. Planeerimisel loeb ta üles, mis on mängu alustamiseks tegemata (samad tingimused, mis mängu käivitavad: `startNeeds` failis `apps/web/src/session.ts`), ja siis soovitused; sammud on failis `apps/web/src/nextstep.ts`. Lahingu vihjed arvutab server (`packages/engine/src/advisor.ts`). Reeglid, välist teenust ei ole. Abiline kasutab ainult seda, mida mängija pool teab.
- **3D-kaart**: nupp 3D kaardi ääres. Ülesmäge liigutakse mängus aeglasemalt.
- **Oma kiled** (kaardikihtide nupp): kasutaja JPG, PNG või PDF pannakse kaardile kahe punktipaari järgi. Kile on ainult tema brauseris ja seda ei tohi panna plaani, seadetesse ega ühtegi päringusse; seda valvab test „oma kaardikile“. Lehe sulgemisel kile kaob, „Jäta alles“ hoiab seda brauseri andmebaasis (IndexedDB). PDF-i avab kaasas olev [pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0). Kood: `kiled.ts`, `kileplace.ts`, `kilefile.ts`, `kilegeo.ts`.
- **Enda kaardid**: MBTiles failid kaustas `MAPS_DIR` (vaikimisi andmekausta kõrval `kaardimang-kaardid`), väljaspool koodi ja andmete varukoopiat. Ruute saab sisselogitud kasutaja või koodiga liitunud külaline. GeoTIFF-ist teeb faili `tools/kaart-import.sh korgus|kaart <fail.tif>` (võrguta konteineris). Kõrgusmudel, mille nimi algab `korgus`, asendab avalikke kõrgusi.

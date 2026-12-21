# Taktikaline kaardimäng

Planeeri lahing päris Eesti kaardil ja mängi see läbi kas mängusisese arvutivastase vastu või teisest arvutist teise mängija vastu.

- **Planeerimine:** NATO tingmärgid (MIL-STD-2525C) relvaliikide kaupa, üksuse koosseis ametikohtadega, taktikalised joonised (piirjoon, faasijoon, rünnakunool, peamine suund, ala, eesmärk, miiniväli, tekst), kihid, tagasivõtmine, MGRS-koordinaadid, salvestamine faili, PNG eksport ja printimine.
- **Kaart:** Maa- ja Ruumiameti aerofoto, põhikaart ja hübriidkiht, varuks OpenStreetMap.
- **Mäng:** reaalajas, maastik mõjutab liikumist, varjet ja nähtavust, udu (näed ainult seda, mida su üksused näevad), tulereeglid (vaba tuli, enesekaitse, tuli keelatud), suits, kontaktiettekanded ja eesmärgid.
- **Arvutivastane** on tavaline reeglitel põhinev kood mängumootoris. See ei kasuta ühtegi välist tehisintellekti teenust ja töötab ka ilma internetita.

## Käivitamine

Vaja on [Node.js](https://nodejs.org) versiooni 22 või uuemat.

```bash
npm install
npm run dev
```

Ava brauseris http://localhost:5173.

**Teisest arvutist samas võrgus:** käivita mäng ühes arvutis (`npm run dev`), siis ava teises arvutis `http://<esimese arvuti IP>:5173`. Server kirjutab käivitudes IP-aadressi välja. Esimene mängija vajutab paremal menüüs **Mäng → Loo mäng teisele arvutile**, teine sisestab saadud koodi ja vajutab **Liitu**.

**Valmis versioon (ilma arendusserverita):**

```bash
npm run build
npm start          # http://localhost:8787
```

**Taaskäivituse järel jätkamine:** server salvestab pooleli mängud umbes iga 10 sekundi järel faili `data/rooms.json` (kausta saab muuta keskkonnamuutujaga `DATA_DIR`). Faili kirjutatakse ainult siis, kui seis on muutunud. Pärast serveri restarti on mängud alles ja peatatud; brauser ühendub ise uuesti ja mängija saab oma poole tagasi. Tühjad mängud kustutatakse 2 tunni pärast.

## Kontod, rollid ja admin

Mängu ja andmeid (`/api` ja mänguühendus `/ws`) saab kasutada ainult sisseloginud kasutaja.

- **Konto loomine:** kasutajanimi ja parool, e-posti aadress on valikuline (selle saab hiljem lisada: rolli valiku all **Minu konto**). Kasutajanimi võib olla ka e-posti aadressi kujul.
- **Rolli valik:** pärast sisselogimist vali pool (sinine või punane) ja struktuuripuust, kes sa oled: pataljon, kompanii, rühm, jagu või ametikoht (jaoülem, laskur jne). Ülem (★) juhib mängus kõiki oma üksuse all olevaid üksusi, teised ametikohad näevad oma poole olukorda, aga ei käsuta. Admin näeb mängus mõlemat poolt, käsutab kõiki üksusi ning juhib pausi ja kiirust.
- **Kes mida käsutab:** planeerimisel saab iga mänguüksuse (paremal **Omadused → Allub**) panna struktuuri sõlme alla, näiteks 1. jagu. Kui seda pole määratud, käsutab üksust pataljoniülem.
- **Esimene admin** luuakse serveris käsuga (veebis registreerudes ei saa keegi adminiks, sest aadress on avalik):

  ```bash
  DATA_DIR=/kaust/andmetega npm run admin -- admin <kasutajanimi> --url https://mängu-aadress
  ```

  Käsk annab ühekordse lingi (kehtib 24 tundi), mille kaudu konto omanik paneb parooli ise. Parooli ei anta käsureal, et see ei jääks logidesse. `--out fail` kirjutab lingi faili ekraanile näitamise asemel. `npm run admin -- reset <kasutajanimi>` annab unustatud parooli jaoks uue lingi, `npm run admin -- list` näitab kontosid.
- **Unustatud parool:** sisselogimise ekraanil **Unustasid parooli?** saadab konto juurde registreeritud e-posti aadressile ühekordse lingi (kehtib 2 tundi). Ilma aadressita kontole annab lingi admin (`reset`). Saatmiseks pane serveris `MAIL_CMD` (sendmaili moodi käsk, näiteks `/usr/bin/msmtp`) ja `PUBLIC_URL` või `PUBLIC_URL_FILE` (fail mängu praeguse aadressiga). Kui need puuduvad, on nupp peidus.
- **Vaikeparool (variant 2):** admin lisab kasutaja rolli valiku ekraanil (**Admin → Lisa kasutaja**) või serveris käsuga `npm run admin -- admin <kasutajanimi> --default-password`. Parool on siis sama mis kasutajanimi ja esimesel sisselogimisel pakutakse selle vahetamist (võib ka samaks jätta). Admin saab parooli ka hiljem tagasi kasutajanimeks panna (**Parool = nimi**). NB: avalikul aadressil saab sellise kontoga sisse igaüks, kes kasutajanime teab, kuni parool on vahetatud.
- **Kinnitamine e-postiga (variant 1):** admin lülitab sisse **Uued kontod tuleb kinnitada e-postiga**. Siis on e-post registreerumisel kohustuslik ja konto hakkab tööle alles pärast e-kirjas oleva lingi avamist. Kui e-post on seadistatud, töötab ka **Unustasid parooli?** (link uue parooli panemiseks). E-kirjade saatmine käib sama seadistusega mis unustatud parooli puhul (`MAIL_CMD` ja `PUBLIC_URL` / `PUBLIC_URL_FILE`).
- **Häireparool:** kui kasutaja sisestab oma parooli tagurpidi, õnnestub sisselogimine tavapäraselt, aga kõik teised kasutajad saavad kohe ekraanile (ja e-postiga, kui aadress on olemas) häire **ANDMEKANAL KOMPROMITEERITUD** koos kasutajanime ja ajaga. Häire andja ise seda ei näe. Sama kasutaja kohta saadetakse häire kõige rohkem kord 10 minuti jooksul.
- **Admin** saab rolli valiku ekraanil muuta struktuuripuud (nimed, ülemad, uued ja kustutatud üksused), anda teistele adminiõiguse ja sulgeda uute kontode loomise (või keskkonnamuutuja `REGISTRATION=closed`).

**Andmed:** kontod, struktuur ja seaded on SQLite andmebaasis `DATA_DIR/kaardimang.db` (Node.js 22.13 või uuem, eraldi paigaldust pole vaja). Paroolid on ainult räsina (scrypt). Sisselogimine on allkirjastatud küpsis (võti `DATA_DIR/session.key`), nii et see jääb kehtima ka pärast serveri taaskäivitust ja sisselogimine ei kirjuta kettale. Kettale kirjutatakse ainult kontot või struktuuri muutes.

**Turvalisus avalikus võrgus:** küpsis on `HttpOnly` ja `SameSite=Strict` ning https-i taga (Cloudflare'i tunnel) ka `Secure`. Teiselt saidilt tehtud päringud ja ühendused keelatakse. Liiga palju valesid paroole järjest viib 15-minutilise ootamiseni.

## Kuidas kasutada

1. **Vasakul** on tegevusmenüü: vali, lisa tingmärk, marsruut, kustuta, joonised, mänguala, tagasivõtmine ja failid.
2. **Paremal** on omadused (valitud tingmärgi või joonise muutmine), kihid, seadistus ja mäng.
3. Lisa tingmärgid. Iga mängus osaleva üksuse koosseisu saad paremal muuta: lisa ja eemalda mehi ning muuda nende ametikohta.
4. Joonista eesmärgid (**Eesmärk**). Mängus annavad need punkte sellele poolele, kes neid hoiab.
5. Vali kaardil ala ja vajuta **Mänguala**. Rakendus loeb OpenStreetMapist metsad, veekogud, asulad ja teed (kuni 12 x 12 km).
6. **Mäng → Mängi arvutivastase vastu** või **Loo mäng teisele arvutile**.

Klaviatuur: `Ctrl+Z` võta tagasi, `Ctrl+Y` tee uuesti, `Delete` kustuta valitud, `Enter` või topeltklõps lõpetab joonise, `Esc` katkestab, mängus `tühik` paneb pausile.

### Tingmärkide suurus ja üksuse tasemed

**Seadistus** vahelehel saad muuta tingmärkide suurust ja määrata, millisest suumist alates on üksus jagatud väiksemateks osadeks: üksikvõitleja, lahingpaar, meeskond, pooljagu ja grupp. Igal tasemel saad muuta meeste arvu märgi kohta ja suumi, millest alates see tase on näha, või taseme välja lülitada. Üksikvõitleja tasemel on igal mehel oma relvaliigi märk ja ametikoha lühend (näiteks AJ on autojuht ja SAN sanitar).

## Ülesehitus

```
packages/engine   mängumootor: maastik, teeotsing (A*), nähtavus, lahing, arvutivastane, stsenaariumi fail
apps/server       Node.js server: kontod ja struktuur (SQLite), API ja WebSocketi mänguserver (ainult server arvutab mängu)
apps/web          veebiäpp: Vite, MapLibre GL, milsymbol
```

- **Mängumootor on deterministlik:** sama algseis ja samad käsud annavad alati sama tulemuse. Sama kood jookseb brauseris (arvutivastase vastu) ja serveris (võrgumäng).
- **Udu ei saa petta:** server saadab igale mängijale ainult tema oma üksused ja vastase üksused, mida need näevad (`viewFor`).
- **Andmemaht on väike:** mängija saadab ainult käske, server saadab nähtava seisu ümardatud numbritena umbes 3 korda sekundis.

### Laiendamine

- **Uus tingmärk:** lisa rida `apps/web/src/symbols.ts` massiivi `CATALOG`. Väli `game` seob selle mängu üksusetüübiga.
- **Uus ametikoht:** lisa see `ROLES` objekti samas failis.
- **Uus üksusetüüp mängus:** lisa see `packages/engine/src/units.ts` faili (kiirus maastiku kaupa, vaatlus- ja tuleulatus jne).
- **Uus käsk:** lisa `Order` tüüp failis `packages/engine/src/types.ts`, selle täitmine `applyOrder` funktsiooni failis `sim.ts`, kontroll serveris (`sanitizeOrder` failis `apps/server/src/rooms.ts`) ja nupp vasakusse menüüsse (`renderLeft` failis `apps/web/src/main.ts`).
- **Uus keel:** lisa sõnastik faili `apps/web/src/i18n.ts` ja kirje massiivi `LANGS`. Keelemenüü on üleval paremal.

## Testid

```bash
npm test         # mängumootor ja server
npm run typecheck
```

## Andmed ja litsentsid

- Aerofoto, põhikaart ja hübriidkiht: © Maa- ja Ruumiamet.
- Maastiku klassid ja OpenStreetMapi kaart: © OpenStreetMapi kaastöötajad (ODbL), vektorkaardid [OpenFreeMap](https://openfreemap.org).
- Tingmärgid: [milsymbol](https://github.com/spatialillusions/milsymbol) (MIT).

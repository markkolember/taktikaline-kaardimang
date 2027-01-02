/**
 * KIHT: FRONTEND. Selgitus igale väljale, millel i-tähte lehe enda HTML-is ei ole; i lisab fieldhelp.ts ise.
 * UUS VÄLI: lisa siia rida, muidu annab test fields.test.ts märku. Võti on välja tunnus (signs() failis fieldhelp.ts):
 *   '#ngName'      välja id (id „str-b“ on '#str-')
 *   'data-ft.why'   esimene data-tunnus ja data-k (või data-f) väärtus
 *   'data-rp=post' esimene data-tunnus ja selle väärtus
 *   'data-maker'   esimene data-tunnus, väärtus ükskõik
 * Väärtus on tekst [eesti, inglise] või help.ts-i võti (* = välja väärtus), kui selgitus on seal juba olemas.
 * Võtme lõpus + tähendab: sama välja on loendis mitu, i on neil ühine (pealkirja, tabeli päise või esimese välja juures).
 */
export type FieldHelp = [et: string, en: string] | string;

const PASS: FieldHelp = ['Vähemalt 8 märki. Silmanupp näitab, mida kirjutasid.', 'At least 8 characters. The eye button shows what you typed.'];
const PASS2: FieldHelp = ['Kirjuta sama parool teist korda, et trükiviga välja tuleks.', 'Type the same password again to catch typing mistakes.'];
const MAIL: FieldHelp = ['Sellele aadressile saadetakse parooli taastamise kiri. Teised mängijad aadressi ei näe.', 'Password reset mail goes here. Other players do not see the address.'];
const SHARE: FieldHelp = ['Linnukesega näevad seda ka teised kasutajad ja saavad võtta endale koopia. Linnukeseta näed ainult sina.', 'When ticked, other users see it and can take a copy. Otherwise only you see it.'];
const PLAN_SHARE: FieldHelp = ['Linnukesega näevad teised kasutajad kogu plaani, ka vastast. Avaja saab oma koopia, sinu plaan ei muutu. Linnukeseta on plaan privaatne.', 'When ticked, other users see the whole plan, the enemy included. They get a copy; your plan does not change.'];
const GAME_NAME: FieldHelp = ['Nimi, mille järgi sina ja teised mängijad mängu nimekirjast leiavad.', 'The name by which you and other players find the game in the list.'];
const GAME_ABOUT: FieldHelp = ['Lühike tutvustus osalejatele: mis olukord see on ja mida harjutatakse. Seda näevad mõlemad pooled, seega ära kirjuta siia kummagi poole plaani.', 'A short introduction for players. Both sides see it, so do not write either side’s plan here.'];
const SIDE: FieldHelp = ['Kummal poolel sina mängid. Teist poolt juhib arvuti või teine mängija.', 'The side you play. The other side is led by the computer or another player.'];
const LEADER: FieldHelp = 'lead';
const AFF: FieldHelp = ['Kelle üksus see on: omad, vastane, neutraalne või teadmata. Sellest sõltuvad märgi kuju ja värv.', 'Whose unit it is: friendly, hostile, neutral or unknown. It sets the shape and colour of the symbol.'];
const ECH: FieldHelp = ['Üksuse suurus, näiteks jagu, rühm või kompanii. Suuruse tähis on märgi kohal.', 'Size of the unit, for example squad, platoon or company. Shown above the symbol.'];
const SEARCH: FieldHelp = ['Kirjuta märgi nimi või osa sellest. NATO kogu nimed on inglise keeles.', 'Type a symbol name or part of it. Names in the NATO set are in English.'];
const MOD: FieldHelp = ['Lisatähis märgi sees, mis täpsustab üksuse liiki. Kriips tähendab, et lisatähist ei ole.', 'An extra sign inside the symbol that narrows the unit type. A dash means none.'];
const AI_MODE: FieldHelp = ['Mille järgi arvuti juhitav pool tegutseb: tüüptaktika järgi, AI valitud tegevusvariandi järgi või mõlema järgi. Valiku täpsem selgitus on selle all.', 'What the computer side follows: standard tactics, a course chosen by the AI, or both. The choice is explained below it.'];
const VISION: FieldHelp = ['Mida mängijad vastasest kaardil näevad. Valiku täpsem selgitus on selle all.', 'What players see of the enemy on the map. The choice is explained below it.'];
const DRAW_WHEN: FieldHelp = ['Millal see joon kehtib, näiteks D+3 või kellaaeg. Aeg kirjutatakse kaardil joone juurde.', 'When the line applies, for example D+3 or a time. It is written beside the line on the map.'];
const UP_RESP: FieldHelp = ['Milline üksus selle ala või joone sellel poolel vastutab. Vali nimekirjast või kirjuta ise.', 'The unit responsible on this side of the area or line. Pick from the list or type it.'];
const LEVEL_FROM: FieldHelp = ['Millisest suumist alates see tase eraldi paistab. Väiksem arv tähendab, et tase on näha juba kaugemalt.', 'The zoom from which this level is shown. A smaller number shows it from farther away.'];
const ROADS: FieldHelp = ['Kas üksus väldib seda teed või maad, kasutab seda vajadusel või eelistab seda teistele.', 'Whether the unit avoids this road or ground, uses it when needed or prefers it.'];
const OLD_NAME: FieldHelp = ['Üksuse või ametikoha nimi. Sama nimi on puus, rolli valikus ja kaardil.', 'Name of the unit or post. The same name is used in the tree, the role choice and on the map.'];
const HIDE: FieldHelp = ['0 tähendab kiireimat teed, 100 teed metsa varjus ka siis, kui see on pikem.', '0 takes the fastest way, 100 keeps to forest cover even if it is longer.'];

const WATCH: FieldHelp = ['Vaatleja kood, mille annab admin. See on eraldi mängu liitumiskoodist. Vaatleja näeb mõlemat poolt, aga muuta ei saa midagi.', 'The observer code given by the admin, separate from the join code. An observer sees both sides but cannot change anything.'];

export const FIELDS: Record<string, FieldHelp> = {
  // --- ülariba
  '#planName': ['Plaani nimi. Selle nimega salvestub plaan sinu plaanide hulka. Mängu ajal nime muuta ei saa.', 'Plan name. The plan is saved under this name. It cannot be changed during a game.'],
  '#langSel': ['Nuppude ja selgituste keel. Sinu kirjutatud tekste ei tõlgita.', 'Language of buttons and help. Your own texts are not translated.'],
  // --- sisselogimine ja konto
  '#cCode': 'guest',
  '#cName': ['Nimi, mida teised mängijad selles mängus näevad. Kontot selleks vaja ei ole.', 'The name other players see in this game. No account is needed.'],
  '#aUser': ['Sinu kasutajanimi. Parooli taastamisel sobib ka e-posti aadress.', 'Your username. When resetting the password the email address works too.'],
  '#aPass': ['Sinu parool. Silmanupp näitab, mida kirjutasid. Uuel kontol peab paroolis olema vähemalt 8 märki.', 'Your password. The eye button shows what you typed. A new account needs at least 8 characters.'],
  '#aPass2': PASS2, '#aMail': MAIL, '#dPass': PASS, '#dPass2': PASS2, '#sPass': PASS, '#sPass2': PASS2,
  '#mName': ['Nimi, millega sisse logid ja mida teised mängijad näevad.', 'The name you log in with and other players see.'],
  '#mMail': MAIL,
  '#mOld': ['Praegune parool. Seda küsitakse, et keegi teine sinu kontot muuta ei saaks.', 'Your current password, asked so that nobody else can change your account.'],
  '#mNew': ['Täida ainult siis, kui tahad parooli vahetada. Vähemalt 8 märki.', 'Fill in only to change the password. At least 8 characters.'],
  // --- admini aken
  '#eName': OLD_NAME, '#eLead': LEADER,
  '#eKind': ['Mis liiki alluv lisatakse: üksus või ametikoht.', 'What kind of subordinate to add: a unit or a post.'],
  '#eNew': ['Uue alluva nimi. Lisamiseks vajuta +.', 'Name of the new subordinate. Press + to add it.'],
  '#aCmdOn': ['Serveris töötav keelemudel Ollama valib vastase plaani enne lahingut. Kui see on väljas või ei vasta, valivad plaani mängu enda reeglid.', 'A local language model (Ollama) picks the enemy plan before the battle. If it is off or silent, the game’s own rules do.'],
  '#aCmdModel': ['Milline serveris olev mudel plaani valib.', 'Which model on the server picks the plan.'],
  '#lrnOn': ['Linnukesega arvestab arvuti plaani valides, mis varasemates mängudes õnnestus. Õpitu jääb sellesse serverisse.', 'When ticked, the computer uses what worked in earlier games. What it learned stays on this server.'],
  '#aRegOpen': ['Linnukesega saab igaüks sisselogimise lehel ise konto teha. Linnukeseta lisab kasutajaid ainult admin.', 'When ticked, anyone can make an account on the login page. Otherwise only an admin adds users.'],
  '#aVerify': ['Uus kasutaja pääseb sisse alles pärast e-kirjas oleva lingi avamist. Selleks peab server saama e-kirju saata.', 'A new user gets in only after opening the link in the mail. The server must be able to send mail.'],
  '#nUser': ['Uue kasutaja nimi. Tema esimene parool on sama mis nimi.', 'Name of the new user. The first password is the same as the name.'],
  '#nMail': ['Uue kasutaja e-posti aadress parooli taastamiseks. Võib jääda tühjaks.', 'Email of the new user for password reset. May stay empty.'],
  'data-adm+': ['Admin näeb mõlemat poolt ning muudab struktuure, kasutajaid ja seadeid. Enda admini õigust ära võtta ei saa.', 'An admin sees both sides and changes structures, users and settings. You cannot remove your own right.'],
  // --- A. Roll
  'data-rp=post': ['Sinu ametikoht struktuuris. Ülem käsutab kõiki oma üksuse alluvaid.', 'Your post in the structure. A leader commands all subordinates of the unit.'],
  'data-rp=unit': ['Milline sama ametikohaga üksus on sinu oma.', 'Which of the units with this post is yours.'],
  // --- käsk (B, C, D)
  'data-bt=order': ['Terve käsk ühe tekstina, näiteks mujalt kopeeritud. Punktide kaupa kirjutamiseks kasuta allpool olevaid ridu.', 'The whole order as one text, for example pasted from elsewhere. Use the rows below to write it point by point.'],
  'data-bt=pEnv': 'sec.ordEnv', 'data-bt=pSit': 'sec.ordSit', 'data-bt=pUp': 'sec.ordUp', 'data-bt=pBat': 'sec.ordBat', 'data-bt=pSup': 'sec.ordSup', 'data-bt=pSig': 'sec.ordSig',
  'data-bt=posPlan': ['Kus omad üksused asuvad ja kuhu tuli koondatakse, tekstina. Kaardile joonistad samad kohad siinsete tööriistadega.', 'Where own units are and where fire is concentrated, in words. Draw the same places with the tools here.'],
  'data-bt=firePlan': ['Tuletoetuse üldine kava tekstina. Üksikud ülesanded on eraldi vormidel.', 'The general fire support plan in words. Single tasks have their own forms.'],
  'data-bt=dronePlan': ['Droonide kasutuse üldine kava tekstina. Üksikud ülesanded on droonide tabelis.', 'The general plan for drones in words. Single tasks are in the drone table.'],
  'data-bt': 'bt.*',
  'data-w=mode': ['Kust ilm tuleb. Lisaks käsitsi määramisele võib selle valida juhuslikult kuu järgi või võtta praeguse ilma ilmateenistusest.', 'Where the weather comes from: set by hand, random for the month or the current weather.'],
  'data-w=precip': ['Vihm ja lumi vähendavad nähtavust ja aeglustavad liikumist.', 'Rain and snow reduce visibility and slow movement.'],
  'data-w=intensity': ['Kui tugev sadu on. Kuiva ilma korral seda valida ei saa.', 'How heavy the rain or snow is. Not used in dry weather.'],
  'data-w=visibility': ['Kui kaugele ilm näha laseb, meetrites. Sellest kaugemal üksused üksteist ei näe.', 'How far the weather lets you see, in metres. Units do not see beyond it.'],
  'data-w=temp': ['Õhutemperatuur kraadides.', 'Air temperature in degrees.'],
  'data-w=wind': ['Tuule kiirus meetrites sekundis. Üle 12 m/s tuulega droonid ei lenda.', 'Wind speed in metres per second. Drones do not fly above 12 m/s.'],
  'data-w=windDir': ['Kust tuul puhub, kraadides: 0 on põhi, 90 ida, 180 lõuna ja 270 lääs.', 'Where the wind blows from, in degrees: 0 north, 90 east, 180 south, 270 west.'],
  'data-w=snow': ['Lumekatte paksus sentimeetrites. Paks lumi aeglustab liikumist.', 'Snow depth in centimetres. Deep snow slows movement.'],
  'data-w=cloud': ['Kui suur osa taevast on pilves. Öösel on pilves taevaga pimedam.', 'How much of the sky is covered. Cloudy nights are darker.'],
  'data-ter': 'showTerrain', 'data-an': 'analysis',
  'data-ut.what': ['Mida see üksus teeb, lühikese lausega.', 'What this unit does, in a short sentence.'],
  'data-ut.with': ['Milliste vahendite või lisajõududega üksus ülesannet täidab.', 'With which means or attached forces.'],
  'data-ut.why': ['Milleks seda vaja on. Selle järgi otsustab alluv ka siis, kui olukord muutub.', 'The purpose, so that the unit can decide when the situation changes.'],
  'data-ut.end': ['Milline on olukord siis, kui ülesanne on täidetud.', 'What the situation is when the task is done.'],
  'data-tl.start+': ['Millal tegevus algab ja lõpeb. Mängu algusajast varasem kellaaeg tähendab järgmist päeva.', 'When the activity starts and ends. A time before the game start means the next day.'],
  'data-tl.end+': 'f.data-tl.start+',
  'data-tl.text': ['Mis sellel ajal toimub. Tekst on näha ka alumisel ajajoonel.', 'What happens then. Also shown on the timeline at the bottom.'],
  'data-tl.who': ['Milline üksus seda teeb.', 'Which unit does it.'],
  'data-tl.indirect': ['Märgi siis, kui tegija ei ole sinu üksus: naaber, vastane või ülem.', 'Tick when somebody else does it: a neighbour, the enemy or the higher commander.'],
  'data-ft.name': ['Ülesande lühike nimi või number. Sama nimi on kaardil.', 'Short name or number of the task. The same name is on the map.'],
  'data-ft.what': ['Mida selle ülesandega tehakse.', 'What this task does.'],
  'data-ft.on': ['Mille peale see ülesanne käib.', 'What the task is aimed at.'],
  'data-ft.why': ['Milleks seda vaja on.', 'Why it is needed.'],
  'data-ft.end': ['Milline tulemus on piisav.', 'What result is enough.'],
  'data-ft.kind': ['Mis ülesande mängus käivitab: kellaaeg, vastase jõudmine kohale või sinu enda käsk.', 'What starts the task in the game: a time, the enemy arriving or your own command.'],
  'data-ft.at': ['Kellaaeg, millal ülesanne mängus ise algab.', 'The time when the task starts by itself.'],
  'data-ft.r': ['Kui lähedale kohale peab vastane jõudma, et ülesanne ise algaks.', 'How close the enemy must come for the task to start by itself.'],
  'data-ft.unit': ['Milline sinu üksus ülesannet täidab. Valida saab üksusi, kes on kaardil.', 'Which of your units does it. Only units on the map can be chosen.'],
  'data-ft.shell': ['Milline moon mängus arvesse läheb. Sellest sõltub mõju.', 'Which ammunition the game uses. It sets the effect.'],
  'data-ft.rounds': ['Mitu lasku üksuse varust kulub.', 'How many rounds are taken from the unit’s stock.'],
  'data-dr.task+': ['Mida droon teeb.', 'What the drone does.'],
  'data-dr.pos+': ['Kus on drooni meeskond.', 'Where the drone team is.'],
  'data-dr.channel+': ['Mis kanalit kasutatakse, et meeskonnad üksteist ei segaks.', 'Which channel is used, so that teams do not disturb each other.'],
  'data-dr.time+': ['Mis ajal droon õhus on.', 'When the drone is in the air.'],
  'data-dr.line+': ['Milliselt joonelt tegevus algab.', 'The line from which the activity starts.'],
  'data-dr.notify+': ['Kellele nähtust teatatakse.', 'Who is told what was seen.'],
  'data-dr.about+': ['Mis sündmusest teatatakse.', 'Which events are reported.'],
  'data-dr.freq+': ['Juhtimise sagedus. Vaba tekst, mängu see ei mõjuta.', 'Control frequency. Free text, no effect on the game.'],
  'data-dr.stream+': ['Pildi edastamise sagedus. Vaba tekst, mängu see ei mõjuta.', 'Video frequency. Free text, no effect on the game.'],
  'data-dr.alt+': ['Mis kõrgusel lennatakse. Vaba tekst, mängu see ei mõjuta.', 'Flying altitude. Free text, no effect on the game.'],
  // --- ülevalt määratud alad ja jooned
  'data-whenin': DRAW_WHEN, 'data-gwhen': DRAW_WHEN,
  'data-upwho': UP_RESP,
  'data-sched=stage': ['Mis etapis see üksus ala eest vastutab.', 'The phase in which this unit is responsible for the area.'],
  'data-sched=from': ['Mis ajast vastutus algab. Sobib nii D+1 kui ka täpne aeg.', 'When responsibility starts. D+1 or an exact time both work.'],
  'data-sched=until': ['Mis ajani vastutus kestab.', 'When responsibility ends.'],
  'data-sched=line': ['Etapijoon, mille ületamisel antakse ala üle. Joone pead enne kaardile joonistama.', 'The phase line at which the area is handed over. Draw the line first.'],
  'data-sched=next': ['Üksus, kes ala pärast üleandmist üle võtab.', 'The unit that takes over the area.'],
  'data-gname': ['Etapijoone nimi, näiteks JACK. See on näha kaardil.', 'Name of the phase line, for example JACK. Shown on the map.'],
  'data-hard': 'sec.ordHard',
  'data-upunit': ['Vali üksus struktuurist ja klõpsa kaardil. Kaardile tuleb märge, mitte mängus osalev üksus.', 'Pick a unit and click the map. This adds a mark, not a unit that takes part in the game.'],
  'data-upfoe': ['Näitab kaardil sinu oletusi vastase kohta. Peitmine neid ei kustuta.', 'Shows your own estimate of the enemy on the map. Hiding does not delete it.'],
  'data-est=echelon': ['Kui suur vastase üksus siin arvatavasti on.', 'How big the enemy unit here probably is.'],
  'data-est=higher': ['Millisesse suuremasse üksusesse ta arvatavasti kuulub. Kui ei tea, jäta tühjaks.', 'The larger unit it probably belongs to. Leave empty if unknown.'],
  'data-est=info': ['Mille põhjal sa nii arvad, näiteks jäljed, ettekanne või maastik.', 'Why you think so, for example tracks, a report or the terrain.'],
  // --- valitud märk, joonis ja kihid
  '#umName': ['Nimi, mis on üksuse märgi juures kaardil.', 'The name shown beside the unit on the map.'],
  '#attTo': ['Kelle alla valitud üksus ajutiselt läheb. Uus ülem käsutab teda, kuni tagasi annad.', 'Who the unit is attached to. The new leader commands it until you take it back.'],
  '#galQ': SEARCH, '#galAff': AFF, '#galEch': ECH,
  '#galSet': ['NATO märkide rühm, näiteks maaväe üksused või varustus. Otsing käib kõigis rühmades.', 'A group of NATO symbols, for example land units or equipment. Search covers all groups.'],
  '#galM1': MOD, '#galM2': MOD,
  '#pKey': ['Mis liiki üksus või ese see märk on.', 'What kind of unit or object the symbol stands for.'],
  '#pAff': AFF, '#pEch': ECH,
  '#pHq': ['Lisab märgile staabi tähise.', 'Adds the headquarters sign to the symbol.'],
  '#pDes': ['Üksuse enda number või nimi, mis on märgi juures.', 'The unit’s own number or name beside the symbol.'],
  '#pHigh': ['Üksus, kuhu see kuulub. Tekst on märgi paremal küljel.', 'The unit it belongs to, written on the right of the symbol.'],
  '#pInfo': ['Lühike lisamärkus märgi juurde.', 'A short note beside the symbol.'],
  '#pPos': ['Märgi koht MGRS koordinaatides. Uue koha kirjutamisel liigub märk sinna.', 'Position in MGRS. Typing a new one moves the symbol.'],
  '#pGame': ['Milliste omadustega üksusena märk mängus osaleb. „Ainult kaardil“ jätab ta mängust välja.', 'What type of unit it is in the game. “Map only” keeps it out of the game.'],
  '#pOrg': ['Milline struktuuriüksus teda mängus käsutab.', 'Which unit of the structure commands it in the game.'],
  '#pRoe': ['Kas üksus avab mängus tule ise, ainult vastuseks või üldse mitte.', 'Whether the unit opens fire by itself, only in reply or not at all.'],
  '#pDig': ['Mida üksus kaevab, kui saab käsu kaevuda. Tugevam varje võtab kauem aega.', 'What the unit digs when ordered to. Better cover takes longer.'],
  '#pDug': ['Linnukesega on varje mängu alguses juba valmis.', 'When ticked, the cover is ready at the start.'],
  '#pBags': 'bags',
  '#pFpv': ['Mitu FPV-drooni üksusel mängu alguses on.', 'How many FPV drones the unit has at the start.'],
  '#pIsr': ['Mitu luuredrooni üksusel mängu alguses on.', 'How many reconnaissance drones the unit has at the start.'],
  'data-ri+': ['Iga rida on üks mees ja tema roll. Ridade arv on üksuse isikkoosseis.', 'Each row is one soldier and the role. The number of rows is the strength.'],
  '#gType': ['Mis liiki joonis see on. Vahetada saab sama kujuga jooniste vahel.', 'The kind of drawing. It can be changed to others of the same shape.'],
  '#gLabel': ['Tekst, mis on joonise juures kaardil.', 'The text beside the drawing on the map.'],
  '#gColor': ['Kelle joonis see on. Oma poole joonist teine pool ei näe.', 'Whose drawing it is. The other side does not see yours.'],
  'data-vi+': ['Joonise nurgad järjest, MGRS koordinaatides. Muutmisel liigub nurk kaardil uude kohta.', 'Corners of the drawing in order, in MGRS. Changing one moves it on the map.'],
  'data-lv+': 'sec.layers', 'data-ln+': 'sec.layers',
  'data-lsh': ['Kes selle kihi märke mängus näeb: kumbki pool oma, mõlemad kõike või ainult üks pool.', 'Who sees the marks of this layer: each side its own, both everything or one side only.'],
  // --- kaardi ja vaate seaded
  '#placeQ': 'place', 'data-lpb+': 'basemap', 'data-lp+': 'overlays', 'data-lpa+': 'analysis', '#lpMgrs': 'mgrs', '#lpTer': 'showTerrain',
  'data-lpo+': ['Kihi läbipaistvus: 0% katab kõik enda all, suurema arvuga paistab alumine kiht läbi.', 'Transparency: 0% covers everything below, a larger number lets it show through.'],
  '#c3d': 'relief', '#cEx': 'exag', '#cBld': 'buildings3d', '#cSize': 'symbolSize',
  'data-rel+': ['Kui suur on iga taseme märk võrreldes teistega. 100% on tavaline suurus.', 'How big the symbol of each level is compared with the others. 100% is the usual size.'],
  'data-le+': 'levels', 'data-lz+': 'levels',
  'data-ls+': 'levels',
  'data-zf+': ['Linnuke näitab omasid sellel tasemel, ilma selleta koondatakse nad suuremaks märgiks.', 'The tick shows own units of this level; otherwise they merge into a larger symbol.'],
  'data-ze+': ['Sama vastase kohta. Nähtavale ei tule keegi, keda sinu pool avastanud ei ole.', 'The same for the enemy. Nobody your side has not found is shown.'],
  'data-zl+': 'levels', 'data-zfrom+': LEVEL_FROM,
  'data-zall': 'symbolSize',
  'data-showf+': 'sec.showF', 'data-showh+': 'sec.showH',
  // --- mängu seaded
  '#gStart': ['Mängu kellaaeg alguses. Sellest sõltub, kas on valge või pime.', 'Clock time at the start. It decides whether it is light or dark.'],
  '#gDate': ['Mängu kuupäev. Sellest sõltuvad päikese ja kuu kõrgus ning valge aja pikkus.', 'Date of the game. It sets the sun, the moon and the length of the day.'],
  '#gDur': ['Kui pikaks mängu plaanid. Mängu see ei lõpeta, selle järgi joonistatakse ajajoon.', 'How long you plan the game to be. It does not end the game; the timeline is drawn by it.'],
  '#gDig': ['Mitu tundi võtab kaeviku valmimine. Kerge vari saab valmis kiiremini ja katvarjega kaevik aeglasemalt.', 'Hours needed to dig a trench. Light cover is faster, a covered trench slower.'],
  'data-doc+': ['Tüüptaktika, mille järgi arvuti selle poole üksusi liigutab.', 'The standard tactics by which the computer moves units of this side.'],
  'data-sty+': ['Kas arvuti järgib taktikalehte täpselt või kasutab seda lähtekohana.', 'Whether the computer follows the tactics sheet exactly or only as a starting point.'],
  '#gAiMode': AI_MODE, '#gAiMode2': AI_MODE,
  '#gMode': ['Mida sinu üksused mängu alguses ise teevad, kuni saavad käsu.', 'What your units do at the start until they get an order.'],
  '#gFriendly': ['Linnukesega tegutsevad ka need sinu poole üksused, millel mängijat ei ole. Ilma selleta ootavad nad käsku.', 'When ticked, units of your side without a player act too. Otherwise they wait for orders.'],
  '#gVision': VISION,
  '#gEye': ['Ainult sinu enda vaade. Mängijate vaadet see ei muuda.', 'Only your own view. It does not change what players see.'],
  '#fixHp': ['Kui palju üksusest alles on, protsentides. 100 tähendab, et kaotusi ei ole.', 'How much of the unit is left, in percent. 100 means no losses.'],
  '#fixAmmo': ['Kui palju laskemoona on kaasas, protsentides täisvarust.', 'Ammunition carried, in percent of the full load.'],
  '#snapName': ['Nimi, mille järgi salvestatud olukorra hiljem üles leiad. Sellest saab alustada uue mängu.', 'The name by which you find the saved situation. A new game can start from it.'],
  '#tomOn': ['Linnukesega on see plaan taktikaline otsustusmäng: mängijad näevad olukorda alles siis, kui kell käivitub.', 'When ticked, this plan is a tactical decision game: players see it only when the clock starts.'],
  'data-tom=thinkMin': ['Mitu minutit on ülesande lahtimõtlemiseks.', 'Minutes to think the task through.'],
  'data-tom=planMin': ['Mitu minutit on plaani tegemiseks. Pärast seda algab lahing.', 'Minutes to make the plan. Then the battle starts.'],
  'data-tom=moveM': ['Kui kaugele võib mängija üksusi algkohast nihutada. 0 tähendab, et nihutada ei saa.', 'How far players may move units from their start. 0 means not at all.'],
  'data-tomsel=weather': ['Kas ilm on plaanis määratud või loositakse see kella käivitamisel.', 'Whether the weather is set in the plan or drawn when the clock starts.'],
  'data-tomsel=clock': ['Kas kellaaeg on plaanis määratud, loositakse või on sama mis päriselt.', 'Whether the time is set in the plan, drawn at random or the real time.'],
  'data-odds=need': ['Mitu korda peab ründaja olema kaevunud kaitsjast tugevam, et rünnak õnnestuks.', 'How many times stronger than a dug-in defender the attacker must be.'],
  'data-odds=effect': ['Kui tugevalt puuduv ülekaal ründajat karistab. 0% lülitab reegli välja.', 'How hard a missing superiority punishes the attacker. 0% turns the rule off.'],
  'data-arm': 'arm.*',
  // --- mängu alustamine, mängude ja plaanide nimekirjad
  '#gCode': 'joincode', '#gSide': SIDE, '#amSide': SIDE,
  '#gLevel': ['Kui osavalt arvuti mängib. Valiku täpsem selgitus on selle all.', 'How well the computer plays. The choice is explained below it.'],
  'data-pm+': 'sec.players', 'data-am+': 'sec.players',
  '#str-': ['Üksus struktuurist, mis selle poole kaardile tuleb. Kaardil peab enne olema mänguala.', 'The unit of the structure that this side puts on the map. The game area must be set first.'],
  '#ngStr-': ['Üksus struktuurist, mis selle poole kaardile tuleb. Kaardil peab enne olema mänguala.', 'The unit of the structure that this side puts on the map. The game area must be set first.'],
  '#ngName': GAME_NAME, '#gmN': GAME_NAME, 'data-gn': GAME_NAME, '#gmA': GAME_ABOUT, 'data-gb': GAME_ABOUT,
  '#ngKeep': ['Kui kaua saab mängu avada ja koodiga liituda. Pärast seda mäng aegub, plaan ja struktuurid jäävad alles.', 'How long the game can be opened and joined. After that it expires; the plan and structures stay.'],
  'data-ngpub+': ['Avalik mäng on teistele kasutajatele nimekirjas näha. Privaatse mänguga saab liituda ainult koodiga.', 'Other users see a public game in the list. A private game can be joined only with the code.'],
  '#ngSave': ['Linnukesega jääb plaan ka sinu plaanide hulka. Mäng ise kasutab plaanist koopiat.', 'When ticked, the plan is also kept among your plans. The game uses a copy.'],
  'data-ngsort': ['Mis järjekorras nimekiri on: tegija, nime või aja järgi.', 'The order of the list: by maker, name or time.'],
  'data-maker+': ['Linnuke näitab selle kasutaja tehtuid. Linnukese eemaldamine ainult peidab, midagi ei kustutata.', 'The tick shows what this user made. Removing it only hides them.'],
  'data-ngshare': SHARE,
  '#fShared': PLAN_SHARE, '#pNewSh': PLAN_SHARE, 'data-psh+': PLAN_SHARE,
  '#askName': ['Uus nimi. Ülejäänu jääb samaks.', 'The new name. Everything else stays the same.'],
  'data-glsort': ['Mis järjekorras mängud on. Klõps mängu nimel näitab kõrval kaarti ja andmeid, ilma et mängu avataks.', 'The order of the games. Click a name to see its map and details without opening it.'],
  'data-glall': ['Märgib korraga kõik mängud, mida sul on õigus kustutada. Midagi ei kustutata enne, kui vajutad „Kustuta“.', 'Marks all games you may delete. Nothing is deleted until you press Delete.'],
  'data-glk+': 'f.data-glall',
  // --- vaatleja ja oma kaardikiled (watch.ts, kiled.ts)
  '#lWatch': WATCH, '#wtIn': WATCH,
  'data-kshow+': ['Linnuke näitab kilet kaardil. Peitmine kilet ei kustuta.', 'The tick shows the overlay on the map. Hiding does not delete it.'],
  'data-kop+': ['Kile läbipaistvus: 0% katab kaardi, suurema arvuga paistab kaart läbi.', 'Transparency: 0% covers the map, a larger number lets it show through.'],
  'data-kkeep+': ['Linnukesega jääb kile alles ainult sinu enda arvutisse. Serverisse ega teistele mängijatele seda ei saadeta.', 'When ticked, the overlay is kept on your own computer only. It is not sent to the server or other players.'],
  'data-kpage': ['Milline PDF-i lehekülg kaardile pannakse.', 'Which page of the PDF is put on the map.'],
  // --- maastiku läbitavus (passability.ts)
  '#lpPass': 'pass', 'data-pass': 'pass', 'data-pakind+': 'pass',
  'data-paother': ['Vali mõni muu masin või üksus. Kaart värvitakse siis selle järgi, kust tema läbi pääseb.', 'Pick another vehicle or unit. The map is then coloured by where it can get through.'],
  // --- järelarutelu
  'data-aar=plan': ['Katkendjoon näitab, kust üksused plaani järgi liikuma pidid.', 'Dashed lines show where the units were meant to go.'],
  'data-aar=trail': ['Näitab, kust üksused mängus tegelikult liikusid.', 'Shows where the units really went.'],
  '#aarSeek': ['Lohista, et minna mängu mõnda teise hetke.', 'Drag to go to another moment of the game.'],
  // --- tüüpüksused ja struktuuri redaktor
  '#fcKey': 'forces',
  '#fcSide': ['Kummale poolele üksus kaardile pannakse.', 'The side the unit is placed for.'],
  '#fcSize': ['Kas kaardile läheb rühm või terve kompanii koos toetusega.', 'Whether a platoon or a whole company with support is placed.'],
  '#fcCoy': ['Mitmes kompanii see on. Number tuleb üksuste nimedesse.', 'Which company it is. The number goes into the unit names.'],
  '#fcScheme': ['Kuidas üksused kaardil paiknevad, näiteks kaitses või rännakul. Ilma skeemita tulevad nad rivisse.', 'How the units are arranged, for example in defence or on the march. Without one they form a line.'],
  'data-nm': OLD_NAME, 'data-times': 'bldCopy', 'data-same': 'bldSame', 'data-orgtext': 'bldText',
  'data-putkit': ['Vali kataloogist masin või relv: see lisatakse kohe üksuse ühisesse varustusse, üks korraga.', 'Pick a vehicle or weapon from the catalogue: one is added to the unit’s shared equipment at once.'],
  '#oeName': OLD_NAME, '#oeLead': 'lead', '#oePair': 'pair', '#oeCount': 'oeCount', '#oeParent': 'oeUnder', '#oeTpl': 'tpl', '#halName': 'tpl',
  '#halFor': ['Kumma poole heaks seda struktuuri või taktikat kasutatakse, kui vajutad kõrval olevat nuppu.', 'The side that gets this structure or tactics when you press the button beside it.'],
  'data-kit.name': ['Masina või relva nimi, nagu see nimekirjas ja kaardil on.', 'Name of the vehicle or weapon as shown in lists.'],
  'data-kit.n': 'kitN', 'data-kit.rng0+': 'kitRng', 'data-kit.rng1+': 'kitRng', 'data-kit.rng2+': 'kitRng',
  'data-kit.eff0+': 'kitEff', 'data-kit.eff1+': 'kitEff', 'data-kit.eff2+': 'kitEff', 'data-kit.eff3+': 'kitEff', 'data-kit.cap': 'kitCap', 'data-kit.note': 'kitNote',
  'data-kitpick': ['Vali valmis masin või relv. „Oma rida“ lisab tühja rea, mille täidad ise.', 'Pick a ready-made vehicle or weapon. “Own row” adds an empty row to fill in yourself.'],
  'data-man=wpn': 'picWpn', 'data-man=veh': 'picVeh',
  // --- taktikaleht (tacticedit.ts)
  'data-k=open': ['Salvestatud taktikaleht, mida vaatad või muudad. Sulgudes on üksuste arv.', 'The saved tactics sheet you view or edit. The number of units is in brackets.'],
  'data-k=t.name': ['Taktikalehe nimi, mille järgi selle mängu reeglites valid.', 'Name of the sheet, used to pick it in the game rules.'],
  'data-k=t.about': ['Lühike kirjeldus: millal seda lehte kasutada.', 'A short description: when to use this sheet.'],
  'data-style+': ['Kas arvuti järgib lehte täpselt või kasutab seda lähtekohana.', 'Whether the computer follows the sheet exactly or only as a starting point.'],
  'data-k=name': ['Kolonni elemendi nimi, näiteks eelsalk või põhijõud.', 'Name of the column element, for example advance guard or main body.'],
  'data-ut+': ['Üksused selles elemendis: liik, mitu tükki ja mitu meest ühes. Arv 0 jätab rea alles, aga üksust kaardile ei pane.', 'Units in this element: type, number and soldiers in each. 0 keeps the row but places no unit.'],
  'data-un+': 'f.data-ut+', 'data-um+': 'f.data-ut+',
  'data-k=gap0+': ['Vähim ja suurim vahe eelmise elemendiga meetrites.', 'Smallest and largest distance to the element ahead, in metres.'],
  'data-k=gap1+': 'f.data-k=gap0+',
  'data-k=spacing': ['Vahe kõrvuti või järjestikuste masinate vahel meetrites.', 'Distance between neighbouring vehicles in metres.'],
  'data-k=task': ['Mida see element teeb siis, kui ees algab lahing.', 'What this element does when fighting starts ahead.'],
  'data-road+': ROADS, 'data-use+': ROADS,
  'data-k=hide': HIDE,
  'data-k=org': ['Millise struktuuriüksuse alla elemendi üksused lähevad.', 'The unit of the structure that the element belongs to.'],
  'data-k=b.deployAt': ['Kui kaugel eesmärgist või vastasest läheb kolonn lahingrivvi.', 'How far from the objective or the enemy the column forms a battle line.'],
  'data-k=b.width': ['Kui laialt peab läbitavat maad olema, et rivvi minna.', 'How wide the passable ground must be to form a line.'],
  'data-k=b.gap': ['Vahe rivide vahel meetrites.', 'Distance between the lines in metres.'],
  'data-k=b.spacing': ['Vahe üksuste vahel ühes rivis meetrites.', 'Distance between units in one line, in metres.'],
  'data-k=b.edge': ['Linnukesega liigub üksus metsaserva ja varjete kaudu, ka siis, kui see on pikem tee.', 'When ticked, units move along the forest edge and from cover to cover.'],
  'data-k=b.bound': ['Kui pikalt korraga edasi liigutakse, enne kui peatutakse.', 'How far units move at a time before they stop.'],
  'data-k=b.commitLoss': ['Mitu protsenti kaotusi peab ees olema, et tagumine element appi läheks.', 'The losses ahead, in percent, at which the rear element comes to help.'],
  'data-k=side': ['Kummale poolele leht kaardile pannakse.', 'The side the sheet is placed for.'],
  // --- poole struktuur, taktika ja relvastus halduse lehel (enemyedit.ts)
  'data-k=structure.coys': ['Mitu kompaniid pataljonis on.', 'Companies in the battalion.'],
  'data-k=structure.plts': ['Mitu rühma igas kompaniis on.', 'Platoons in each company.'],
  'data-k=structure.sqds': ['Mitu jagu igas rühmas on. Igal jaol on oma masin.', 'Squads in each platoon. Each has its own vehicle.'],
  'data-k=structure.men': ['Mitu meest jao masinast maha tuleb. Meeskond jääb masinasse.', 'Soldiers who dismount from the squad vehicle. The crew stays inside.'],
  'data-k=structure.tanks': ['Mitu tanki igal kompaniil kaasas on.', 'Tanks with each company.'],
  'data-k=structure.ags': ['Mitu automaatgranaadiheitjat igas rühmas on.', 'Automatic grenade launchers in each platoon.'],
  'data-k=structure.coyTubes': ['Mitu miinipildujat kompanii enda jaos on.', 'Mortars in the company’s own section.'],
  'data-k=structure.coyCal': ['Kompanii miinipilduja liik. Sellest sõltuvad laskekaugus ja mõju.', 'Type of the company mortar. It sets range and effect.'],
  'data-k=structure.bnMor': ['Mitu miinipildujajagu pataljonil on.', 'Mortar sections in the battalion.'],
  'data-k=structure.bnTubes': ['Mitu miinipildujat pataljoni ühes jaos on.', 'Mortars in one section of the battalion.'],
  'data-k=structure.bnCal': ['Pataljoni miinipilduja liik. Sellest sõltuvad laskekaugus ja mõju.', 'Type of the battalion mortar. It sets range and effect.'],
  'data-k=structure.guns': ['Mitu suurtükki brigaad pataljonile annab. 0 tähendab, et ei anna.', 'Guns given by the brigade. 0 means none.'],
  'data-k=structure.hq': ['Kas pataljonil on kaardil juhtimispunkt.', 'Whether the battalion has a command post on the map.'],
  'data-k=structure.tankCoy': ['Mitu tanki on lisaks antud tankikompaniis. 0 tähendab, et seda ei ole.', 'Tanks in the attached tank company. 0 means none.'],
  'data-k=structure.at': ['Mitu tankitõrjerühma pataljonil on.', 'Anti-tank teams in the battalion.'],
  'data-k=structure.recon': ['Mitu luuremasinat pataljonil on.', 'Reconnaissance vehicles in the battalion.'],
  'data-k=march.files': ['Mitu kolonni liigub kõrvuti.', 'How many columns move side by side.'],
  'data-k=march.spacing': ['Masinate vahe kolonnis meetrites.', 'Distance between vehicles in the column, in metres.'],
  'data-k=march.pltGap': ['Vahe kahe rühma vahel kolonnis meetrites.', 'Distance between platoons in the column, in metres.'],
  'data-k=march.scout': ['Kui kaugel põhijõudude ees luure liigub.', 'How far ahead of the main body the scouts move.'],
  'data-k=attack.width': ['Kui laialt üks kompanii ründab.', 'How wide one company attacks.'],
  'data-k=attack.gap': ['Vahe jagude vahel rivis meetrites.', 'Distance between squads in the line, in metres.'],
  'data-k=attack.echelons': ['Mitmes laines rünnatakse. Kahe ešeloni puhul tuleb osa jõust tagapool.', 'In how many waves the attack comes. With two, part of the force follows behind.'],
  'data-k=attack.depth': ['Kui kaugel esimese taga teine ešelon tuleb.', 'How far behind the first the second echelon follows.'],
  'data-k=attack.deployAt': ['Kui kaugel eesmärgist minnakse kolonnist lahingrivvi.', 'How far from the objective the column forms a battle line.'],
  'data-k=attack.dismount': ['Kui kaugel eesmärgist tuleb jalavägi masinatest maha.', 'How far from the objective the infantry dismounts.'],
  'data-k=attack.prep': ['Mitu minutit enne rünnakut toetus tegutseb. 0 tähendab, et seda ei ole.', 'Minutes of supporting fire before the attack. 0 means none.'],
  'data-k=attack.commitLoss': ['Mitu protsenti kaotusi peab esimesel ešelonil olema, et teine appi läheks.', 'Losses of the first echelon, in percent, at which the second comes to help.'],
  'data-k=attack.flank': ['Kui kaugelt kõrvalt tiivale minnakse. 0 tähendab, et minnakse otse.', 'How far to the side a flanking move goes. 0 means straight ahead.'],
  'data-k=defend.width': ['Kui laia ala üks kompanii kaitseb.', 'How wide an area one company defends.'],
  'data-k=defend.depth': ['Kui kaugel esimese taga on teine kaitseliin.', 'How far behind the first the second line of defence is.'],
  'data-k=defend.echelons': ['Mitu kaitseliini on üksteise taga.', 'How many lines of defence there are.'],
  'data-k=march.hide': HIDE, 'data-k=attack.hide': HIDE, 'data-k=defend.hide': HIDE,
  'data-k=arms': 'arm.*', 'data-k=go+': 'enGo',
};

/** Selgituse tekst võtme `f.<tunnus>` järgi. */
export const fieldText = (key: string): { et: string; en: string } | undefined => {
  const x = key.startsWith('f.') ? FIELDS[key.slice(2)] : undefined;
  return Array.isArray(x) ? { et: x[0], en: x[1] } : undefined;
};

/**
 * KIHT: FRONTEND. Lühike mängujuhend ülariba küsimärgi taga: sammud järjest ja iga sammu juures nupp „Näita“, mis avab menüüs õige koha.
 * Nuppude ja osade nimed tulevad sõnastikust ({k:võti}) ning tähised labels.ts-ist ({s:osa}), et juhend ei jääks nimede muutudes vanaks.
 * Siin on tekstid ja see, millal samm on kättesaadav; menüü avab main.ts.
 */
import { lang, t, type Key } from './i18n';
import { codeHtml, sectionCode } from './labels';

/** plan = oma plaan, wait/tom = TOM enne lahingut, play = lahing, replay = järelarutelu. `areaLock`: mänguala määrab mängu juht. */
export interface GuideCtx { at: 'plan' | 'wait' | 'tom' | 'play' | 'replay'; guest: boolean; /** Tohib rolli vahetada ka käivas mängus (sama reegel mis aknal „Oled“). */ admin: boolean; areaLock: boolean }
/** Koht menüüs: mis osad avada ja mida esile tõsta (CSS valija menüü sees). `quick` = nupuriba kaardi all, `top` = ülariba. */
export interface Where { side: 'left' | 'right' | 'quick' | 'top'; open: string[]; find: string }
type Txt = { et: string; en: string };
interface Step { id: string; title: Txt; text: Txt; /** Koht või põhjus, miks seda praegu avada ei saa. */ go: (c: GuideCtx) => Where | Txt }

const sec = (side: Where['side'], id: string, ...open: string[]): Where => ({ side, open: [id, ...open], find: `.sec[data-s="${id}"]` });
const BEFORE: Txt = { et: 'Seda tehakse enne mängu algust.', en: 'This is done before the game starts.' };
const CLOCK: Txt = { et: 'Avaneb, kui mängu looja kella käivitab.', en: 'Opens when the creator starts the clock.' };
const LATER: Txt = { et: 'Avaneb, kui lahing käib.', en: 'Opens when the battle is on.' };
const OVER: Txt = { et: 'Lahing on läbi, praegu vaatad salvestust.', en: 'The battle is over; you are watching the recording.' };

const command = (c: GuideCtx) => (c.at === 'play' ? sec('left', 'run', 'own', 'bat', 'orders', 'units') : c.at === 'replay' ? OVER : LATER);
const order = (c: GuideCtx) => (c.at === 'wait' ? CLOCK : c.at === 'plan' || c.at === 'tom' ? sec('left', 'ord') : sec('left', 'brief'));
/** Üksuste valimine käib planeerimisel ja lahingus ühtemoodi, seega on see samm igal pool sama. */
const PICK: Step = {
  id: 'pick', title: { et: 'Vali ja liiguta mitut üksust', en: 'Select and move several units' },
  go: (c) => (c.at === 'wait' ? CLOCK : c.at === 'replay' ? OVER : { side: 'quick', open: [], find: '#quickRow' }),
  text: {
    et: 'Klõps ikoonil valib ühe üksuse, Ctrl + klõps lisab või võtab ära.\nMitu korraga: klõpsa tühjal kohal ja siis vastasnurgas või joonista vasakut nuppu all hoides nende ümber joon. Kui lahingus on keegi juba valitud, vajuta enne {k:pickArea}.\nValitute ringil lohista {k:ringMove} sihtkohta ja {k:ringLook} vaatesuunda.\nParemklõps avab kiirmenüü; vastase märgil või tühjal kohal saadab sealt valitud missioon üksused kohe sinna. Kaarti nihutab hiire keskmine nupp või tühik koos vasaku nupuga.\nTelefonis nihutab kaarti sõrm; mitme valimiseks vajuta {k:multi}, menüü avab pikk vajutus.',
    en: 'A click on an icon selects one unit, Ctrl + click adds or removes one.\nSeveral at once: click an empty spot and then the opposite corner, or hold the left button and draw a line around them. If something is already selected in the battle, press {k:pickArea} first.\nOn the ring around the selection drag {k:ringMove} to the destination and {k:ringLook} to where they look.\nRight-click opens the quick menu; on an enemy or an empty spot, a mission chosen there sends the units straight to it. Move the map with the middle button, or with Space and the left button.\nOn a phone one finger moves the map; press {k:multi} to select several, a long press opens the menu.',
  },
};
const BATTLE: Step = {
  id: 'battle', go: command, title: { et: 'Juhi lahingut', en: 'Command the battle' },
  text: {
    et: 'Vali üksus kaardil või osas {s:units}. Siis klõpsa kaardil sihtkohta: sinna lähevad kõik valitud. Teised käsud on osas {s:orders} ja kaardi all. Paus ja kiirus (◀◀ 1× ▶▶) on ülaribal kella kõrval ning osas {s:run}; neid saab muuta mängu looja. Mängu lõpetab {k:endexBtn} samas kõrval (telefonis kaardi all) ja näitab lühikokkuvõtet. Nuppe selgitab i-täht nende järel.',
    en: 'Select a unit on the map or in {s:units}. Then click the destination on the map: all selected units go there. Other orders are in {s:orders} and below the map. Pause and speed (◀◀ 1× ▶▶) are next to the clock in the top bar and in {s:run}; the creator of the game controls them. {k:endexBtn} next to them (below the map on a phone) ends the game and shows a short summary. The i after the buttons explains them.',
  },
};

const STEPS: Step[] = [
  { id: 'side', title: { et: 'Vali pool', en: 'Choose a side' }, go: (c) => (c.at === 'plan' ? sec('left', 'role') : c.at === 'replay' ? OVER : c.admin ? { side: 'top', open: [], find: '#roleBtn' } : { et: 'Mängu ajal on sinu roll lukus.', en: 'Your role is locked during the game.' }), text: {
    et: 'Osas {s:role} vali {k:playOwn} või {k:playFoe} ning oma ametikoht ja üksus. Muuta saad ainult oma poole üksusi. Adminil on ka {k:playAdmin}, kes näeb ja muudab mõlemat poolt.\nRolli vahetad ülariba nupust {k:youAre}: planeerimisel igal ajal, käivas mängus ainult admin. Valmis mängus jääb mängija selle poole eest, mille ta esimesena avas.',
    en: 'In {s:role} choose {k:playOwn} or {k:playFoe}, then your position and unit. You can change only the units of your own side. An admin also has {k:playAdmin}, who sees and changes both sides.\nSwitch the role with the button {k:youAre} in the top bar: any time while planning, in a running game only an admin. In a ready game a player stays on the side they opened first.' } },
  { id: 'area', title: { et: 'Määra mänguala', en: 'Set the game area' }, go: (c) => (c.at !== 'plan' ? BEFORE : c.areaLock ? { et: 'Selles mängus määrab mänguala mängu juht.', en: 'The game master sets the area of this game.' } : { side: 'right', open: ['setup', 'area'], find: '#gArea' }), text: {
    et: 'Liiguta ja suumi kaart mängu kohale. Osas {s:area} vajuta {k:setArea} või {k:setArea2}: siis klõpsa kaardil ühte nurka ja vastasnurka. Ala on kuni 12 x 12 km. Hiljem muutmiseks klõpsa ala katkendjoonel või vajuta {k:areaEdit} ning lohista nurka või serva. Serva keskel olevast täpist lohistades tekib sinna uus nurk, nii saab ala teha ebakorrapäraseks nagu vastutusala. Ilma mängualata üksused kaardile ei tule.',
    en: 'Move and zoom the map to the place of the game. In {s:area} press {k:setArea} or {k:setArea2}: then click one corner on the map and the opposite corner. The area is up to 12 x 12 km. To change it later, click its dashed line or press {k:areaEdit} and drag a corner or an edge. Drag the dot in the middle of an edge to make a new corner there and give the area any shape. Without a game area no units appear on the map.' } },
  { id: 'units', title: { et: 'Pane üksused kaardile', en: 'Put units on the map' }, go: (c) => (c.at === 'plan' ? { side: 'right', open: ['players'], find: '.strs' } : BEFORE), text: {
    et: 'Osas {s:players} ava loend {k:strPick} ja vali üksus. Jaod ilmuvad mänguala serva. Lohista need kaardil õigesse kohta. Kui mänguala on veel määramata, on selle nupud siinsamas valiku all ja aknas {k:startGame}.\nÜksiku tingmärgi lisad osast {s:ours}. Valiku ülaosas on {k:galFreq}: märgid, mida oled ise kõige rohkem kaardile pannud.',
    en: 'In {s:players} open the list {k:strPick} and choose a unit. Its squads appear at the edge of the game area. Drag them to the right place. If there is no game area yet, its buttons are right below the choice and in the {k:startGame} window.\nAdd a single symbol from {s:ours}. At the top of the list is {k:galFreq}: the symbols you have placed most often.' } },
  PICK,
  { id: 'order', title: { et: 'Kirjuta käsk ja joonista plaan', en: 'Write the order and draw the plan' }, go: order, text: {
    et: 'Loe või kirjuta {s:ord}; kui ülem käsku andnud ei ole, kirjuta see ise või jäta tühjaks. Mõtle ülesanne läbi: {s:sol}. Siis vajuta {k:emu}: ülema käsk ja lahenduskäik lähevad õigetele väljadele. Muuda {s:own} oma üksusele sobivaks. Joonistamise tööriistad avab kolmnurk sinu käsu rea lõpus, löökide nooled {k:ownArrows} ja {k:foeArrows} on kaardi all. Lahingu ajal saab käsku ainult lugeda.\nKaardi ülaservas näitab {k:foeStart} vastase alguspunkte ja rünnakusuunda, mille sinu pool on oletanud. Teine klõps peidab need. Lahingus kaob punkt, kui üksus on sealt ära liikunud.\nPlaneerimise aega loeb kell ülaribal: käivita nupuga {k:clkGo}, teine etapp algab nupuga {k:clkNext}. Üle aja läheb kell punaseks.\nVastase üksus, mille paned kaardile punase või sinisena, on sinu oletus: sellel on katkendlik raam ja küsimärk, mängus see ei osale ja teine pool seda ei näe. Paremklõps sellel avab {k:estMine}.',
    en: 'Read or write {s:ord}; if none was given, write it yourself or leave it empty. Think the task through: {s:sol}. Then press {k:emu}: the higher order and the solution go to the right fields. Adapt {s:own} to your unit. The triangle at the end of a row in your order opens its drawing tools; the arrows {k:ownArrows} and {k:foeArrows} are below the map. During the battle the order is read-only.\n{k:foeStart} at the top of the map shows the enemy start points and the attack direction your side has assumed; another click hides them. In the battle a point disappears when the unit has left it.\nThe clock in the top bar counts the planning time: start it with {k:clkGo}, the second stage with {k:clkNext}. It turns red when time is up.\nAn enemy unit you put on the map as red or blue is your assumption: it has a dashed frame and a question mark, takes no part in the game and the other side does not see it. Right-click it to open {k:estMine}.' } },
  { id: 'save', title: { et: 'Salvesta plaan nimega', en: 'Save the plan with a name' }, go: (c) => (c.at === 'plan' ? sec('right', 'games') : { et: 'Käiv mäng salvestub ise.', en: 'A running game saves itself.' }), text: {
    et: 'Kirjuta üleval lahtrisse {k:planNameL} nimi ja vajuta osas {s:games} nuppu {k:srvSave}. Kui muudad valmis mängu, on nupu nimi {k:opUpdate}. Mustand salvestub ise.\nNimekirjas {k:srvList} saad plaani ümber nimetada ({k:nmRename}) ja teha sellest uue nimega koopia ({k:nmCopy}).',
    en: 'Type the {k:planNameL} in the top bar and press {k:srvSave} in {s:games}. If you are editing a ready game, the button is {k:opUpdate}. The draft saves itself.\nIn the list {k:srvList} you can rename a plan ({k:nmRename}) and copy it under a new name ({k:nmCopy}).' } },
  { id: 'start', title: { et: 'Alusta mängu või liitu koodiga', en: 'Start a game or join with a code' }, go: (c) => (c.at === 'plan' ? sec('right', 'players') : BEFORE), text: {
    et: 'Vajuta osas {s:players} nuppu {k:startGame}. Kui mängid teise inimese vastu, saada talle kood, mis pärast alustamist ilmub.\nValmis mängul on kood juba enne alustamist: mängu juht vajutab mängul nuppu {k:ocMake} ja saadab koodi mängijatele.\nTeise mängu minekuks kirjuta kood lahtrisse {k:ngJoinCode}, vajuta {k:join} ning vali pool ja roll.\nVaatlejana näed mõlemat poolt, aga muuta ei saa midagi: vajuta osas {s:role} nuppu {k:roleWatch} ja kirjuta kood, mille sai admin nupuga {k:wtMake}.',
    en: 'Press {k:startGame} in {s:players}. To play another person, send them the code shown after starting.\nA ready game has a code before it starts: the game leader presses {k:ocMake} on the game and sends the code to the players.\nTo enter someone else’s game, type its code under {k:ngJoinCode}, press {k:join} and pick your side and role.\nAs an observer you see both sides but change nothing: press {k:roleWatch} in {s:role} and type the code the admin made with {k:wtMake}.' } },
  BATTLE,
  { id: 'review', title: { et: 'Vaata mäng üle', en: 'Review the game' }, go: (c) => (c.at === 'plan' ? { side: 'right', open: ['replay'], find: '#fRes' } : c.at === 'replay' ? sec('left', 'aar') : { et: 'Avaneb, kui mäng on läbi.', en: 'Opens when the game is over.' }), text: {
    et: 'Kohe pärast mängu lõppu keri seda ülaribal: ◀◀ on minut tagasi, ▶▶ minut edasi ja ▶ esitab mängu. {k:planAgain} viib tagasi algplaani juurde, {k:gameAgain} alustab sama plaaniga uue mängu.\nHiljem vajuta osas {s:replay} nuppu {k:replayBtn} ja klõpsa mängul: kõrvale tekib eelvaade kaardi ja nuppudega. Vali seal {k:aarTitle}. Mitu mängu korraga kustutad linnukestega. Sealt saad uue mängu alustada ka mängu keskelt. Nupp {k:nmPlan} teeb mängu algseisust uue plaani, millega saab uute mängijatega mängida.',
    en: 'Right after the game, scroll it in the top bar: ◀◀ is one minute back, ▶▶ one minute forward and ▶ plays the game. {k:planAgain} takes you back to the starting plan, {k:gameAgain} starts a new game with the same plan.\nLater press {k:replayBtn} in {s:replay} and click a game: a preview with a map and buttons appears beside it. Choose {k:aarTitle} there. Tick several games to delete them at once. There you can also start a new game from any moment. {k:nmPlan} turns the start of the game into a new plan to play with new players.' } },
];

/** Koodiga liitunud külalisel ei ole plaane ega salvestusi: ainult see, mida ta päriselt teha saab. */
const GUEST: Step[] = [
  { id: 'side', title: { et: 'Vaata, kes sa oled', en: 'See who you are' }, go: (c) => (c.at === 'wait' ? CLOCK : sec('left', 'role')), text: {
    et: 'Poole ja üksuse valisid liitumisel. Need on kirjas osas {s:role}. Mängu ajal poolt vahetada ei saa. Vaatleja poolt ei vali: ta näeb mõlemat, aga muuta ei saa midagi.', en: 'You chose your side and unit when joining. They are shown in {s:role}. You cannot change side during the game. An observer has no side: they see both but change nothing.' } },
  { id: 'order', title: { et: 'Loe käsk läbi', en: 'Read the order' }, go: order, text: {
    et: 'Osas B on käsk, mille järgi sinu pool tegutseb.', en: 'Part B holds the order your side follows.' } },
  PICK,
  BATTLE,
  { id: 'log', title: { et: 'Jälgi, mis juhtub', en: 'Follow what happens' }, go: (c) => (c.at === 'play' ? sec('left', 'log', 'rep') : LATER), text: {
    et: 'Osas {s:log} on kirjas, mida üksused nägid ja mis juhtus. Klõps ettekandel viib kaardil selle kohta.', en: '{s:log} lists what your units saw and what happened. Click a report to go there on the map.' } },
  { id: 'leave', title: { et: 'Lahku mängust', en: 'Leave the game' }, go: (c) => (c.at === 'wait' ? CLOCK : { side: 'right', open: ['players'], find: '#gQuit' }), text: {
    et: 'Kui mäng on läbi, vajuta osas {s:players} nuppu {k:gsLeave}.', en: 'When the game is over, press {k:gsLeave} in {s:players}.' } },
];

/** Juhendi alguses: kust saab teada, mida just praegu teha. */
const HELPER: Txt = { et: 'Kui sa ei tea, mida järgmisena teha, vajuta ülal nuppu {k:assist}. Enne mängu näitab see ka, mis on alustamiseks veel tegemata.', en: 'If you do not know what to do next, press {k:assist} at the top. Before the game it also lists what is still missing to start.' };
const say = (x: Txt) => (lang() === 'en' ? x.en : x.et);
const stepsOf = (c: GuideCtx) => (c.guest ? GUEST : STEPS);
/** Samm, mille juures mängija praegu on (planeerimisel ei saa seda kindlalt öelda). */
const nowStep = (c: GuideCtx) => ({ plan: '', wait: '', tom: 'order', play: 'battle', replay: 'review' })[c.at];

export const guideWhere = (id: string, c: GuideCtx): Where | null => {
  const g = stepsOf(c).find((s) => s.id === id)?.go(c);
  return g && 'side' in g ? g : null;
};

export function guideHtml(c: GuideCtx, esc: (s: unknown) => string): string {
  const fill = (s: string) => esc(s).replace(/\{([ks]):(\w+)\}/g, (_, kind: string, k: string) =>
    kind === 'k' ? `<b>„${esc(t(k as Key))}“</b>` : `<span class="gsec">${codeHtml(sectionCode(k))}<b>${esc(t(`sec_${k}` as Key))}</b></span>`);
  return `<h2>${esc(t('guideT'))}</h2><p>${fill(say(HELPER))}</p><ol class="steps">${stepsOf(c).map((s, i) => {
    const g = s.go(c), now = nowStep(c) === s.id;
    return `<li data-step="${s.id}" class="${now ? 'now' : ''}" ${now ? 'aria-current="step"' : ''}><span class="n">${i + 1}</span><div><h3>${esc(say(s.title))}</h3>${say(s.text).split('\n').map((x) => `<p>${fill(x)}</p>`).join('')}${
      'side' in g ? '' : `<p class="small">${esc(say(g))}</p>`}</div>${'side' in g ? `<button data-show="${s.id}" aria-label="${esc(`${t('guideShow')}: ${say(s.title)}`)}">${esc(t('guideShow'))}</button>` : ''}</li>`;
  }).join('')}</ol><div class="row"><button data-x class="on">${esc(t('close'))}</button></div>`;
}

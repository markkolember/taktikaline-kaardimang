import type { Post } from './formation.js';
import type { BriefText } from './brief.js';
import type { ColumnState } from './column.js';
import type { Tactic } from './tactics.js';
import type { SheetKey, EnemySheet, Land } from './enemy.js';

/** Pool: sinine (b) või punane (r). */
export type Side = 'b' | 'r';
export const otherSide = (s: Side): Side => (s === 'b' ? 'r' : 'b');

export type UnitType = 'inf' | 'mech' | 'rec' | 'mor' | 'boat'
  // soomustehnika ja veokid: meie poole Pasi, CV90, Sisu ja MAN, vastase MT-LB, BMD-2 ja BRDM-2
  | 'pasi' | 'cv90' | 'sisu' | 'man' | 'mtlb' | 'bmd2' | 'brdm'
  // iseliikuv kaudtuli: 120 mm 2S9 Nona, 152/155 mm haubits ja reaktiivsuurtükk
  | 'nona' | 'spg' | 'mlrs'
  // tank, pioneerid ja kerge (81 mm) miinipilduja
  | 'tank' | 'eng' | 'mor81'
  // vastase automaatgranaadiheitja (AGM): laseb otse ja kaugemale kaartult
  | 'ags';

/** Mille järgi arvutivastane tegutseb: üldine, motolaskurid (tuli ja kaks ešeloni) või õhudessant (tiivalt ja kiiresti) või admini taktikaleht (tactics.ts). */
export type Doctrine = 'general' | 'motor' | 'airborne' | 'own' | 'custom';
export const DOCTRINES: Doctrine[] = ['general', 'motor', 'airborne', 'own', 'custom'];

/** Tulereeglid. */
export type Roe = 'free' | 'return' | 'hold';

/** Liikumisviis: kiire (rohkem nähtav), tavaline või varjatud (aeglane, raskem märgata). */
export type Pace = 'fast' | 'normal' | 'stealth';
/**
 * Käitumine, mida üksus ise järgib, kui mängija talle parajasti käsku ei anna:
 * ainult käsud, enesekaitse (hoiab kohta, taandub suurte kaotuste korral), rünnak (võtab eesmärke) või luure (vaatleb ja väldib lahingut).
 */
export type Mode = 'manual' | 'defend' | 'attack' | 'recon';
export const MODES: Mode[] = ['manual', 'defend', 'attack', 'recon'];
/** Arvutivastase tase. See muudab ainult otsuseid, mitte üksuste tugevust ega nähtavust. */
export type AiLevel = 'easy' | 'normal' | 'hard';
export const AI_LEVELS: AiLevel[] = ['easy', 'normal', 'hard'];

/**
 * Mille järgi arvuti juhitav pool tegutseb: `sheet` = ainult tüüptaktika ja kaardile pandud tüüpskeem, `ai` = variandi valib arvuti ülem
 * (koos õpituga) ja tüüptaktikat ei järgita, `both` = ülem valib variandi ja üksused teevad seda tüüptaktika järgi (vaikimisi).
 */
export type AiMode = 'both' | 'sheet' | 'ai';
export const AI_MODES: AiMode[] = ['both', 'sheet', 'ai'];

/** Tegevusvariant, mille arvuti juhitav pool lahinguks valib (vt commander.ts). */
export type CourseId = 'attack' | 'flank_left' | 'flank_right' | 'delay' | 'defend';
export const COURSES: CourseId[] = ['attack', 'flank_left', 'flank_right', 'delay', 'defend'];
/** Arvuti juhitava poole valitud variant ja põhjendus. Vastaspool näeb seda alles järelarutelus. */
export interface Command { coa: CourseId; why: string; /** 'learned' = reeglite valikut muutis varasematest mängudest õpitu (learn.ts). */ by: 'rules' | 'learned' | 'ollama'; model?: string; level: AiLevel; /** Üksused jäävad kaitses oma algkohtadele (tüüpskeemi järgi), mitte ei kogune eesmärgile. */ stay?: true }
/** Kaudtule laskemoon: kildmürsk või suits. */
export type Shell = 'he' | 'air' | 'smoke';
export const parseShell = (x: unknown): Shell => (x === 'smoke' || x === 'air' ? x : 'he');

/** Punkt mänguala kohalikus koordinaadistikus meetrites: x itta, y lõunasse, alguspunkt ala loodenurgas. */
export type Pt = [number, number];

/** Kuidas üksus kaardil välja näeb (plaani tingmärk). Mängu arvutust see ei mõjuta. */
export interface UnitLook {
  /** Veebiäpi tingmärgi kataloogi võti. */
  key: string;
  /** NATO APP-6D kood (12 numbrit), kui märk on valitud NATO kataloogist. */
  app6?: string;
  echelon: string;
  designation: string;
}

/** Kaevumise tase: 1 kerge vari (tekib paigal olles ise), 2 kaevik, 3 katvarjega positsioon. */
export type DigLevel = 1 | 2 | 3;
/** Üksuse droonid: ühekordsed FPV-d ja korduvkasutatavad luuredroonid (ISR). */
export interface DroneKit { fpv: number; isr: number }

/** Missioon: mida üksus teeb ja kuidas (mission.ts). */
export type MissionKind = 'seize' | 'defend' | 'recon' | 'support' | 'move' | 'sneak' | 'withdraw';
/** Käimasolev missioon mängus. */
export interface Mission {
  kind: MissionKind;
  to: Pt;
  /** Koht on käes: edasi tegutseb üksus missiooni käitumise järgi. */
  done?: boolean;
  /** Peatus teel (tulevahetus või vaatlus): ülejäänud teekond ja peatuse algus. */
  rest?: Pt[];
  /** Teekonda sihtkohta on katkestuse järel uuesti proovitud. */
  tried?: boolean;
  since?: number;
}

export interface UnitPlan {
  id: string;
  /** Plaanis antud missioon: kehtib marsruudi lõpp-punktis. */
  task?: MissionKind;
  /** Vaatlussuund ja kaitsesuund mängu alguses, tuhandikes (0 = põhi). Puudub = suund eesmärgi poole. */
  watch?: number;
  front?: number;
  /** Taktikalehe element (kolonni osa), kuhu üksus kuulub (tactics.ts). */
  el?: string;
  side: Side;
  type: UnitType;
  name: string;
  x: number;
  y: number;
  /** Planeeritud marsruut: punktid, mida üksus mängu alguses järjest läbib. */
  route: Pt[];
  roe?: Roe;
  /** Isikkoosseis (mehi). Kaardil jagatakse üksus suumi järgi võitlejateks, paarideks jne. */
  strength?: number;
  /** Struktuurisõlm (vt org.ts), mille alla üksus kuulub. Määrab, kes võib üksust käsutada. */
  org?: string;
  /** Ajutine allutus: struktuurisõlm, mille ülem käsutab üksust praegu oma tavalise ülema asemel. */
  att?: string;
  look?: UnitLook;
  /** Millise tasemeni üksus oma positsioonil kaevub (marsruudi korral pärast kohalejõudmist). */
  dig?: DigLevel;
  /** Positsioon on mängu alguseks valmis kaevatud. */
  dugIn?: boolean;
  drones?: DroneKit;
  /** Koosseis ametikohtade kaupa (kaardil võitlejateks jagamiseks). */
  roster?: string[];
  /** Võitlejate relvad koosseisu järjekorras (guns.ts). Puudub = jagu laseb nagu oma liigi tavaline üksus. */
  guns?: SquadGuns;
  /** Veoauto kindlustus: liivakotid vähendavad peal olijate kaotusi varitsuses (drill.ts). */
  bags?: true;
}

/** Ühe võitleja relv: tuleosa (automaat = 1), tema ametikoha tavaline osa, relva optimaalne kaugus ja tankitõrje kaugus (0 = ei ole), meetrites.
 *  `max`: kaugemal see relv ei loe (püstol); puudub, kui relv laseb jao tavalise kauguseni. */
export interface Gun { fire: number; norm: number; reach: number; anti: number; max?: number }
/** `shared`: jao ühises varustuses on tankitõrjerelv. */
export interface SquadGuns { men: Gun[]; shared?: true }

export interface Objective {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Punkte minutis, kui eesmärk on ühe poole käes. */
  value: number;
}

/** Plaani joonis mängus: tegevuse tingmärk, piirjoon, kaitserajatis jne. Kaitserajatised mõjutavad mängu (works.ts). */
export interface Graphic {
  id: string;
  gtype: string;
  /** Sinise või punase oma, must on mõlemale teada. */
  color: Side | 'k';
  /** Poole hinnang vastasest (joonis vastase värviga): teada ainult hindajale ja mängu ei mõjuta. */
  est?: Side;
  /** Kõrgema ülema käsuga ülevalt määratud märk. */
  up?: true;
  /** Kelle käsuga see määrati: 1 aste kõrgem ülem (nt „1k kü“). */
  by?: string;
  /** Kes vastutusala sees vastutab. */
  resp?: string;
  /** Kes vastutab teisel pool piiri. */
  outer?: string;
  /** Vastutusala etapp ja ajad. */
  sched?: AreaSched;
  /** Ajajoone aeg (nt D+3). */
  when?: string;
  label: string;
  pts: Pt[];
}

/** Maastikuruudustik. Rakud loetakse rida-realt loodenurgast. */
export interface TerrainGrid {
  w: number;
  h: number;
  /** Ühe raku külje pikkus meetrites. */
  cell: number;
  /** Maastikuklass iga raku kohta (vt Terrain). */
  data: Uint8Array;
  /** Mänguala kuju meetrites ja päris maastik selle all (area.ts withRing). Puudub, kui ala on terve ristkülik. Maastiku faili ei salvestata. */
  ring?: Pt[];
  land?: Uint8Array;
  /** Maapinna kõrgus meetrites hõredamal ruudustikul (vt elevation.ts). Puudub vanemates plaanides: siis on maa tasane. */
  elev?: Float32Array;
  /** Selles mängus muudetud kiiruse kordajad maastikuklassi järgi (enemy.ts withGo). Faili ei salvestata. */
  go?: Partial<Record<UnitType, readonly number[]>>;
}

/** Maastik failis ja andmebaasis: klassid ja kõrgused kokku pakitud. */
export interface TerrainFile { w: number; h: number; cell: number; rle: string; elev?: string }

/** Mänguala geograafiline piir: [lääs, lõuna, ida, põhi] kraadides. */
export type BBox = [number, number, number, number];

/** Ilm. Tuule suund on see, kust tuul puhub (kraadides põhjast). */
export interface Weather {
  precip: 'none' | 'rain' | 'snow';
  /** Saju tugevus 0–3. */
  intensity: number;
  /** Nähtavus meetrites (udu). */
  visibility: number;
  /** Tuule kiirus m/s. */
  wind: number;
  windDir: number;
  temp: number;
  /** Lume paksus sentimeetrites. */
  snow: number;
  /** Pilvisus protsentides: 0 selge, 100 lauspilves. */
  cloud: number;
  /** Vaatlusjaam, kui andmed on päris vaatlusest. */
  station?: string;
}
/** Kust ilm tuleb: määratud plaanis, juhuslik või päris vaatlusandmed. */
export type WeatherMode = 'fixed' | 'random' | 'real';

/** Millal tuletoetuse ülesanne algab: mängu minutil, kui vastast nähakse sihtkohas, või käsu peale. */
export type FireTrigger = { kind: 'time'; at: number } | { kind: 'enemy'; r: number } | { kind: 'manual' };
/** Tuletoetuse ülesanne: päästik, kes, kuhu, millega, mida, miks ja lõppeesmärk. */
export interface FireTask {
  id: string;
  name: string;
  unit: string;
  to: Pt;
  shell: Shell;
  rounds: number;
  trigger: FireTrigger;
  /** Kõrgema üksuse ülesanne, millest see on kopeeritud: siis kehtib ainult koopia, et sama tuld ei lastaks kaks korda. */
  of?: string;
  /** Mille peale tuli on (tulemaatriksi veerg). */
  on?: string;
  what: string;
  why: string;
  end: string;
}
/** Timeline’i tegevus. Aeg on minutites alguspäeva keskööst. `indirect` on kaudne tegevus (näiteks naabri oma). */
export interface TimelineItem { id: string; start: number; end: number; text: string; who: string; indirect: boolean }
/** Üksuse ülesanne käsus: mida, millega, miks ja lõppeesmärk. */
export interface UnitTask { unit: string; what: string; with: string; why: string; end: string }
/** Droonide plaani väljad: ülesanne, positsioon, kanal, aeg, tule alustamise joon, keda ja mille peale teavitada, sagedus, striimi sagedus ja kõrgused. */
export const DRONE_FIELDS = ['task', 'pos', 'channel', 'time', 'line', 'notify', 'about', 'freq', 'stream', 'alt'] as const;
export type DroneField = (typeof DRONE_FIELDS)[number];
export type DroneTask = { id: string; kind: 'fpv' | 'isr' } & Record<DroneField, string>;
/** Käsk punktide 0–5 järgi (väljad ja punktid failis brief.ts) ning poole enda lahenduskäik. */
export interface Brief {
  text: Partial<Record<BriefText, string>>;
  tasks: UnitTask[];
  fires: FireTask[];
  timeline: TimelineItem[];
  /** FPV ja ISR droonide plaan: kõik väljad on vaba tekst. */
  drones?: DroneTask[];
  /** Kõrgema ülema käsu kihis: selle kirjutas mängija ise ja see on tema ülema märge (nt „1k kü“); tühi, kui ülemat struktuuris ei ole. */
  by?: string;
  /** Poole enda kihis: kõrgema ülema käsk, mille mängija ise kirjutas, sest ülem ei ole seda andnud (ühises mängus on ülema kiht mängu juhi oma). */
  up?: { by: string; text: Partial<Record<BriefText, string>> };
  /** Mis on nupuga „Emuleeri“ juba minu käsku kopeeritud: allika koht ja selle sisu lühend (emulate.ts). */
  emu?: Record<string, string>;
}
/** Käsu kiht: admini antud siniste (ab) ja punaste (ar) käsk ning poolte enda plaan (b, r). */
export type BriefTier = 'ab' | 'ar' | 'b' | 'r';

/**
 * Mida mängijad vastasest näevad (admini valik): 'all' kõik mõlemalt poolt, 'seen' ainult praegu nähtav, 'live' ainult see, mida oma üksused praegu näevad
 * või kuulevad (silmist kadunud vastane kaob ka kaardilt, aga tegutseb edasi), 'memory' lisaks viimati nähtud koht.
 */
export type Vision = 'all' | 'seen' | 'live' | 'memory';
export const VISIONS: Vision[] = ['all', 'seen', 'live', 'memory'];
/** Admini enda vaade: mõlemad pooled korraga ('all') või ühe poole pilt sama täpselt, nagu see pool ise näeks. */
export interface Eye { vision: Vision; side: Side }

/** Jõudude suhe (odds.ts): mitu korda peab ründaja olema kaevunud kaitsjast tugevam ja kui tugevalt see mõjub (%). */
export interface Odds { need: number; effect: number }
/** Relvastuse seaded ühe üksuse liigi kohta (arms.ts). Protsendid on mängu tasakaalu jaoks, 100 = tavaline. */
export interface Arms {
  /** Suurim ja vähim laskekaugus (m); `lob` on kaartult laskmise kaugus relval, mis laseb muidu otse (0 = ei lase). */
  range: number; minRange: number; lob: number;
  /** Häiriv laskekaugus (m): efektiivsest kaugemal surub otsetuli maha, aga kaotusi peaaegu ei tekita. */
  far: number;
  /** Efektiivne mõju (kahju, %), häiriv mõju (mahasurumine, %) ja plahvatuse mõjuala raadius (m). */
  effect: number; harass: number; area: number;
  /** Kui suur osa mõjust (%) jõuab metsa ja kaevikusse; `air` on sama kaeviku kohta õhus lõhkedes. */
  trees: number; dug: number; air: number;
  /** Päevanorm ehk 1 DOS (laske, otsetulel minutit tuld), päevanormide arv varus ja tühja laskemoonavaru täitmise aeg (min). */
  norm: number; dos: number; refill: number;
}
export type ArmsSet = Partial<Record<UnitType, Partial<Arms>>>;
/** Muudetud läbivus: kiirus väljaspool teid protsentides põhikiirusest üksuse liigi ja maastiku kaupa, 0 = ei pääse (enemy.ts). */
export type GoSet = Partial<Record<UnitType, Partial<Record<Land, number>>>>;

export interface Scenario {
  id: string;
  name: string;
  bbox: BBox;
  /** Ala laius ja kõrgus meetrites. */
  width: number;
  height: number;
  /** Mänguala kuju meetrites, kui see ei ole terve ristkülik. Reeglid loevad seda maastiku küljest (area.ts). */
  ring?: Pt[];
  terrain: TerrainGrid;
  units: UnitPlan[];
  /** Reserv: need üksused on olemas, aga ei ole kaardil ega osale mängus. */
  reserve?: UnitPlan[];
  objectives: Objective[];
  /** Planeeritud kestus minutites: Timeline’i pikkus ja arvuti tempo. Mängu see ei lõpeta. */
  durationMin: number;
  /** Mitu minutit kestab kaeviku (tase 2) valmimine. Kerge vari on valmis kolmandiku, katvari kahekordse ajaga. */
  digMin?: number;
  /** Ründaja vajalik ülekaal kaitstud positsiooni vastu; puudumisel ODDS_DEFAULTS. */
  odds?: Odds;
  /** Plaanis muudetud relvastuse seaded. */
  arms?: ArmsSet;
  /** Plaanis muudetud masinate läbivus. */
  go?: GoSet;
  /** Vastase lehe koopia poole kohta (enemy.ts): struktuur ja taktika, mille järgi arvuti seda poolt juhib. Vastaspoolele ei saadeta. */
  enemy?: Partial<Record<Side, { key: SheetKey; sheet: EnemySheet }>>;
  seed: number;
  graphics?: Graphic[];
  /** Mängu algusaeg minutites keskööst (kohalik aeg) ja kuu 1–12. Neist sõltub valgus. */
  startMin?: number;
  month?: number;
  /** Mängu kuupäev (AAAA-KK-PP), kui see on määratud; `month` on siis sama kuu. */
  date?: string;
  aiLevel?: AiLevel;
  /** Mille järgi arvuti juhitav pool tegutseb; puudub = `both`. Pooltele ei saadeta. */
  aiMode?: AiMode;
  /** Kumma poole arvuti millise taktika järgi tegutseb. Vastaspoolele seda ei saadeta. */
  doctrine?: Partial<Record<Side, Doctrine>>;
  /** Admini taktikalehe koopia poole kohta: hilisem muutmine andmebaasis juba tehtud mängu ei muuda. Pooltele ei saadeta. */
  tactics?: Partial<Record<Side, Tactic>>;
  /** Kas oma poole üksusi, mida ükski mängija ei juhi, juhib arvuti. */
  friendlyAi?: boolean;
  /** Käitumine, millega mängijate üksused alustavad. */
  defaultMode?: Mode;
  /** Nähtavus mängu alguses; admin saab seda mängu ajal muuta. */
  vision?: Vision;
  weatherMode?: WeatherMode;
  weather?: Weather;
  briefs?: Partial<Record<BriefTier, Brief>>;
}

/** Jagunenud jao osa (meeskond). */
export interface TeamPart {
  /** Üksus, millest meeskond pärineb. */
  of: string;
  /** Terve jao nimi, mille ühinenud jagu tagasi saab. */
  name: string;
  /** Meeskonna täht (A, B, C ...). */
  letter: string;
  /** Millised terve jao võitlejad (järjekorranumbrid koosseisus) on selles meeskonnas. */
  slots: number[];
  /** Mitu võitlejat oli terves jaos. */
  whole: number;
  /** Hävinud masinast pääsenud juht, kes tegutseb jalgsi edasi (transport.ts). Jao osa ta ei ole. */
  crew?: true;
}

export interface Unit extends UnitPlan {
  /** Ainult jagunenud jaol. */
  part?: TeamPart;
  mission?: Mission;
  /** Vaatlussuund tuhandikes ning mängija antud võitlejate kohad ja suunad (formation.ts). */
  watch?: number;
  posts?: Record<number, Post>;
  looks?: Record<number, number>;
  hp: number;
  /** Kestev tulevahetus samas kohas: koht, algus ja viimane lask või tabamus (abilise jaoks, advisor.ts). */
  fight?: { x: number; y: number; from: number; last: number };
  /** Soomuki või veoki peal olevad üksused. Neid pole mängu üldises nimekirjas enne, kui nad maha tulevad. */
  cargo?: Unit[];
  /** Jao võitlejad (kohad koosseisus), kes juhivad jao masinat: nad on masina meeskonnas ja jao koosseisus neid ei loeta. */
  drivers?: number[];
  /** Masin, mille peale üksus on teel. */
  boardTo?: string;
  /** Sihtkohas tulevad peal olijad ise maha. */
  drop?: true;
  /** Ringkaitse: paigal olles on võitlejad ringis näoga väljapoole. */
  ring?: true;
  /** Millal üksus viimati kontakti peale ise tegutses (drill.ts) ja mis ajani ta mängija käsu tõttu ise ei reageeri. */
  drillAt?: number;
  /** Millal masin viimati varitsusse sattus. */
  ambushAt?: number;
  calm?: number;
  /** Kuhu soomuki esikülg vaatab (radiaanides): külje ja tagaosa soomus on nõrgem. */
  face?: number;
  roe: Roe;
  /** Teekond, mida üksus praegu järgib (teeotsingu järel). */
  path: Pt[];
  /** Kas üksus tulistas viimasel sammul (paljastab ta). */
  firing: boolean;
  /** Kes viimati tema pihta tulistas (enesekaitse jaoks). */
  attackedBy: string[];
  home: Pt;
  /** Arvuti juhitava poole viivituse skeem: tee järgmisele joonele, kuhu minnakse alles vastase survel (commander.ts holdRoutes). */
  fallTo?: Pt[];
  /** On alguspunktist ära liikunud (startpoints.ts). */
  gone?: true;
  /** Allesjäänud suitsugranaadid. */
  smoke: number;
  pace: Pace;
  mode: Mode;
  /** Mahasurumine 0–100: vähendab tuld ja kiirust, alates PINNED ei saa üksus liikuda. */
  supp: number;
  /** Laskemoon protsentides. */
  ammo: number;
  /** Järelejäänud päevavarud (DOS), millest laskemoona täiendatakse. */
  dos?: number;
  /** Mängu algusest kulutatud laskemoon protsentides ühest täis varust (100 = üks varu). */
  used?: number;
  /** Kaevumine 0–3 (vt DigLevel): kasvab paigal olles ja vähendab kahju. */
  dug: number;
  /** Millise tasemeni kaevutakse. */
  digTo: DigLevel;
  /** Millal on luuredrooni aku jälle laetud. */
  isrReady: number;
  /** Mänguaeg, millal üksus viimati tule all oli. */
  hitAt: number;
  /** Käimasolev kaudtule ülesanne (ainult miinipilduja). */
  fire: null | FireMission;
  /** Kuni selle ajani järgib arvuti juhitav üksus mängija antud käsku. */
  manualUntil: number;
  /** Millal viimati mingi ettekanne tehti, et sama teadet ei korrataks. */
  said: Record<string, number>;
}

export interface FireMission {
  x: number;
  y: number;
  shell: Shell;
  rounds: number;
  /** Järgmise lasu aeg. */
  next: number;
  /** Arvuti enda tulekutse (fires.ts): tuleplaani ülesanne tohib selle katkestada. */
  auto?: boolean;
}

/** Lennus olev mürsk või äsjane plahvatus. */
export interface Round {
  x: number;
  y: number;
  /** Maandumise aeg. */
  at: number;
  side: Side;
  from: string;
  shell: Shell;
  /** Plahvatuse raadius ja kahju, kui need erinevad miinipilduja omast. */
  r?: number;
  dmg?: number;
  /** Kui suur osa mõjust metsas alles jääb (0–1). */
  trees?: number;
  /** Kui suur osa mõjust kaevikusse jõuab ja häiriva mõju kordaja (arms.ts). */
  dug?: number;
  harass?: number;
}

/** Millest kahju tekkis: otsetuli, kaudtuli, FPV-droon, drooni heide või miin. */
export type DamageCause = 'direct' | 'indirect' | 'fpv' | 'drop' | 'mine';

/** Ühe tabamuse või tulelöögi kahjude hinnang. Loend jääb mängu seisu alles, et lahingut saaks hiljem arutada. */
export interface DamageEntry {
  n: number;
  /** Mänguaeg sekundites. */
  t: number;
  /** Kahju saanud pool, üksus ja selle nimi. */
  side: Side;
  unit: string;
  name: string;
  cause: DamageCause;
  /** Kaotatud mehed ja üksuse tugevus (protsentides) pärast tabamust. */
  lost: number;
  hp: number;
  /** Kaevumine tabamuse ajal (0–3). */
  dug: number;
  x: number;
  y: number;
  /** Rünnanud üksus, kui see on üks kindel üksus. */
  src?: string;
}

/** Tabamus, mille kahju veel koguneb (tulelöök kestab). */
export interface PendingDamage extends Omit<DamageEntry, 'n'> { since: number; left: number; of: number; seen: boolean }

/** Ühe poole tulelöök ühte kohta: pärast viimast mürsku hinnatakse selle tulemust. */
export interface Salvo { side: Side; x: number; y: number; t: number }

/** Kahju hinnang vastase kohta: vaatleja ei tea täpset arvu. */
export type DamageGrade = 'none' | 'light' | 'heavy' | 'destroyed';

/** Õhus olev droon. */
export interface Drone {
  id: string;
  side: Side;
  kind: 'fpv' | 'isr';
  /** Üksus, kes drooni juhib. */
  from: string;
  x: number;
  y: number;
  to: Pt;
  /** FPV jälgitav vastase üksus. */
  target?: string;
  /** Luuredroon pöördub tagasi. */
  back: boolean;
  /** Aku lõpeb. */
  until: number;
  /** Allesjäänud heited. */
  drops: number;
}

/** Vastase üksus, kus teda viimati nähti. */
export interface Contact {
  id: string;
  type: UnitType;
  x: number;
  y: number;
  t: number;
  /** Mis ajast teda jälgitakse; algab uuesti, kui ta oli vahepeal pikemalt kadunud. */
  since?: number;
}

/** Ettekande liik. Teksti teeb veebiäpp (i18n võti ev_<kood>), nii et iga mängija näeb seda oma keeles. */
export type EventCode =
  | 'contact' | 'arrived' | 'underFire' | 'pinned' | 'losses' | 'vehicleHit' | 'ammoLow' | 'ammoOut' | 'resupplied' | 'noRoute'
  | 'missionDone' | 'fixed' | 'fixedOut' | 'attached' | 'detached' | 'mount' | 'mountNone' | 'dismount' | 'bailOut' | 'drill' | 'ambush'
  | 'firePlan' | 'firePlanFail' | 'split' | 'merge' | 'mergeFar' | 'dugIn'
  | 'droneUp' | 'noFly' | 'droneDown' | 'droneLost' | 'droneBack' | 'fpvMiss' | 'dropMiss' | 'dropNone'
  /** Oma kahju ning hinnang vastase kahjule (bda). */
  | 'damage' | 'bda' | 'bdaNone' | 'bdaUnknown'
  /** Nõrgaks jäänud üksus läheb ise algkohta; põhjus `why`: hp või ammo. */
  | 'fallBack'
  | 'smoke' | 'fireMission' | 'fireDone' | 'lost' | 'killed' | 'captured' | 'mines' | 'over';

export interface GameEvent {
  /** Järjekorranumber, et server saadaks igale mängijale ainult uued ettekanded. */
  n: number;
  t: number;
  code: EventCode;
  p: Record<string, string | number>;
  /** Kui määratud, näeb sündmust ainult see pool (näiteks luure ettekanne). */
  to?: Side;
  /** Koht kaardil, kuhu ettekanne viitab. */
  at?: Pt;
}

export interface Smoke {
  x: number;
  y: number;
  r: number;
  until: number;
}

export interface Shot {
  from: string;
  to: string;
}

export interface GameState {
  scenario: Scenario;
  /** Mängus kehtiv ilm. */
  weather: Weather;
  /** Käivitunud tuletoetuse ülesanded. */
  fired: string[];
  t: number;
  units: Unit[];
  control: Record<string, Side | null>;
  /** Eesmärgid, kus mõlemad pooled on kohal ja ühel on selge ülekaal: kelle käes see on ja mitu sekundit juba. */
  press?: Record<string, { side: Side; t: number }>;
  /** Mille peale ajahüpe viimati peatus (pool ja uudise liik) ja mis mänguajal. */
  halted?: Record<string, number>;
  score: Record<Side, number>;
  kills: Record<Side, number>;
  shots: Shot[];
  events: GameEvent[];
  over: null | { winner: Side | null; reason: 'destroyed' | 'time' | 'ended' };
  rng: number;
  /** Pool(ed), mida juhib mängusisene arvutivastane. */
  ai: Side[];
  /** Admini valik, mida mängijad vastasest näevad. */
  vision?: Vision;
  aiTimer: number;
  /** Mängijate poole arvuti juhitavate üksuste taimer, kui vastase tase erineb keskmisest. */
  ownTimer?: number;
  /** Arvuti juhitava poole tegevusvariant. Mängijatele mängu ajal ei saadeta. */
  command?: Partial<Record<Side, Command>>;
  /** Arvuti staabi märkmed taktika järgimiseks (vt doctrine.ts). Mängijatele ei saadeta. */
  staff?: Partial<Record<Side, Staff>>;
  /** Kaitsepositsioonid vastase lehe järgi: üksus ja tema koht. */
  posts?: Partial<Record<Side, { goal: string; at: Record<string, Pt>; /** Kellele on koht juba kätte antud. */ sent?: string[] }>>;
  /** Taktikalehe järgi liikuvate elementide seis (vt column.ts). Mängijatele ei saadeta. */
  columns?: Partial<Record<Side, ColumnState>>;
  smokes: Smoke[];
  /** Vastase üksused, mida kumbki pool on näinud, koos viimase teadaoleva asukohaga. */
  contacts: Record<Side, Contact[]>;
  /** Lennus olevad mürsud ja viimaste sekundite plahvatused. */
  rounds: Round[];
  /** Vastase kaitserajatised, mille kumbki pool on leidnud. */
  found: Record<Side, string[]>;
  /** Sündmuste loendur. */
  eventN: number;
  /** Üksused, mida juhib arvuti, kuigi nende poolel on mängijaid (keegi neid ei juhi). */
  auto: string[];
  /** Õhus olevad droonid ja nende loendur. */
  drones: Drone[];
  droneN: number;
  /** Kahjude hinnangud, veel kogunevad kahjud ja hindamata tulelöögid. */
  damage: DamageEntry[];
  hurting: PendingDamage[];
  salvos: Salvo[];
  /** Hävitatud üksused lõpukokkuvõtte jaoks. */
  dead: { id?: string; side: Side; type: UnitType; name: string; t: number; strength: number; part?: TeamPart }[];
}

/** Mida arvuti oma lahinguplaanist meeles peab. */
export interface Staff {
  /** Tuleettevalmistuse lõpp mänguajas: seni põhijõud ootavad. */
  prep: number;
  /** Teise ešeloni üksused ja kas nad on lahingusse saadetud. */
  second: string[];
  committed: boolean;
  /** Üksused, mis lähevad eesmärgile tiivalt, ja kummalt poolt (1 või -1). */
  wing: string[];
  flank: 1 | -1;
  /** Esimese ešeloni koosseis alguses, kaotuste hindamiseks. */
  first: string[];
  /** Vastase lehe järgi: üksuse koht lahingrivis (−0,5 kuni 0,5 rivi laiusest) ja minut, millal ta kolonnis teele läheb (s). */
  slot?: Record<string, number>;
  start?: Record<string, number>;
  /** Mitu jagu rünnakul on (rivi laius) ja kompaniivälised masinad, mis jäävad taha. */
  squads?: number;
  rear?: string[];
  /** Iseliikuvad kaudtulerelvad, mis on lasknud ja peavad positsiooni vahetama. */
  shot: string[];
}

/**
 * Käsk üksusele. `slots` annab käsu ainult neile jao võitlejatele (pooljagu, lahingpaar): nad eralduvad enne omaette üksuseks.
 */
export type Order = OrderBody & { slots?: number[] };
export type OrderBody =
  /** Missioon: üksus läheb kohale ja tegutseb seal ise (mission.ts). */
  | { kind: 'mission'; unitId: string; mission: MissionKind; to: Pt }
  /** Jalgsi üksus läheb lähima vaba kohaga oma masina peale; `on` on kindel masin, kaugemalt minnakse selle juurde jalgsi. */
  | { kind: 'mount'; unitId: string; on?: string }
  /** Masinast tulevad kõik maha. */
  | { kind: 'dismount'; unitId: string }
  /** `drop`: masina peal olijad tulevad sihtkohas ise maha. */
  | { kind: 'move'; unitId: string; to: Pt; append?: boolean; drop?: boolean }
  | { kind: 'stop'; unitId: string }
  /** Üks võitleja (koht koosseisus) läheb seisva jao ümbruses uuele kohale. */
  | { kind: 'post'; unitId: string; slot: number; to: Pt }
  /** Vaatlussuund punkti poole: üksusele või ühele võitlejale. */
  | { kind: 'look'; unitId: string; slot?: number; to: Pt }
  /** Jagab jao (või meeskonna) kaheks. */
  | { kind: 'split'; unitId: string }
  /** Võtab sama jao lähedal olevad meeskonnad jälle kokku. */
  | { kind: 'merge'; unitId: string }
  | { kind: 'roe'; unitId: string; roe: Roe }
  | { kind: 'pace'; unitId: string; pace: Pace }
  | { kind: 'mode'; unitId: string; mode: Mode }
  /** Suits üksuse enda asukohta. */
  | { kind: 'smoke'; unitId: string }
  /** Kaudtuli kaardil valitud punkti. */
  | { kind: 'fire'; unitId: string; to: Pt; shell: Shell; rounds?: number }
  /** Kaevumine antud tasemeni. */
  | { kind: 'dig'; unitId: string; level: DigLevel }
  /** FPV-droon ründab valitud kohas olevat vastast. */
  | { kind: 'fpv'; unitId: string; to: Pt }
  /** Luuredroon lendab kohale ja vaatleb seal; uus käsk suunab ta ümber. */
  | { kind: 'isr'; unitId: string; to: Pt }
  /** Luuredroon heidab lõhkekeha enda all nähtavale vastasele. */
  | { kind: 'drop'; unitId: string }
  /** Käivitab tuletoetuse plaani ülesande kohe. */
  | { kind: 'fireTask'; unitId: string; task: string };

/** Vastutusala vastutus ajas: mis etapis, mis ajast mis ajani ning millisel etapijoonel kellele üle antakse. */
export interface AreaSched { stage?: string; from?: string; until?: string; /** Üleandmise etapijoone id. */ line?: string; /** Kes võtab üle. */ next?: string }
export const SCHED_KEYS = ['stage', 'from', 'until', 'line', 'next'] as const;
export function parseSched(raw: unknown): AreaSched | undefined {
  const o = (raw ?? {}) as Record<string, unknown>;
  const got = SCHED_KEYS.flatMap((k) => (typeof o[k] === 'string' && o[k] ? [[k, (o[k] as string).slice(0, 60)]] : []));
  return got.length ? Object.fromEntries(got) : undefined;
}

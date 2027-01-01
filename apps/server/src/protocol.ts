import type { Advice } from '@tkm/engine';
import type { OrderVersion } from './orderlog.js';
import type { OrderEntry, AiLevel, AiMode, Attach, Eye, Fix, Odds, Order, Vision, Role, Side, SideView, TomPhase, TomSettings } from '@tkm/engine';
import type { ScenarioFile } from '@tkm/engine';

/** Brauser -> server. Roll valitakse pärast sisselogimist (pool + struktuuri sõlm või admin). */
/** Kumba poolt juhib arvuti; `both` on arvuti mäng arvuti vastu, mida vaatab admin. */
export type AiSide = Side | 'both';
/** Uue mängu nimi ja kas see on avalik: avalikku mängu näevad loendis kõik kasutajad, privaatsega liitutakse koodi või lingiga. */
export interface NewGame { name?: string; /** Mille järgi arvuti juhitav pool tegutseb; puudub = nii, nagu plaanis või valmis mängus. */ aiMode?: AiMode; pub?: boolean; /** Mäng tehti redaktoris olevast oma plaanist: selle käskude arhiiv läheb mänguga kaasa. */ archive?: boolean; /** Mängu juht kirjutab TOM-is ise ühe poole plaani, aga jääb juhiks. Kehtib ainult admini kontol. */ lead?: boolean }
export type ClientMsg =
  /** `keepH` on aegumistähtaeg tundides: selle möödudes kustutatakse mäng ja tulemus. `ai` on pool, mida juhib serveris arvuti (puudub = mõlemal poolel on mängijad), `level` selle raskusaste. */
  | ({ t: 'create'; scenario: ScenarioFile; role: Role; ai?: AiSide; keepH?: number; level?: AiLevel } & NewGame)
  /** Mäng ühisest operatsioonist: stsenaariumi paneb kokku server, vastuseks tuleb 'joined'. */
  | ({ t: 'create'; op: number; role: Role; ai?: AiSide; keepH?: number; level?: AiLevel } & NewGame)
  /** Mäng salvestatud olukorrast: tekib uus mäng uue koodiga, salvestatud olukord jääb alles. */
  | { t: 'create'; snap: number; role: Role; keepH?: number }
  /** Uuesti mängimine lõppenud mängu salvestise hetkest `at` (sekundites). Vastus on 'joined'. */
  | { t: 'create'; replay: string; at: number; role: Role; ai?: AiSide; keepH?: number; /** Uue mängu nimi; puudumisel sama mis enne. */ name?: string }
  | { t: 'join'; code: string; role: Role; lead?: boolean }
  /** Vaatlejaks eraldi koodiga. Vastus on 'joined' (`watch`), edasi võib ta ainult küsida ja oma vaadet vahetada. */
  | { t: 'watch'; code: string }
  | { t: 'order'; order: Order }
  /** TOM: poole plaani mustand (`data` kaardi jaoks, `part` mängu jaoks). Saadetakse iga muudatuse järel, seega on serveris alati viimane seis. */
  | { t: 'plan'; data: any; part: unknown }
  /** TOM: pool on etapiga valmis. Kui kõik on valmis, algab järgmine etapp kohe. */
  | { t: 'ready'; ready: boolean }
  /** Vastase alguspunktid nupu „VA algpositsioon“ jaoks. `side` on oma pool ja loeb ainult mängu juhil. Vastus on 'foeStart'. */
  | { t: 'foeStart'; side?: Side }
  /** Käskude arhiiv: nimekiri või (`id`) ühe versiooni sisu. Vastus on 'orders'. */
  | { t: 'orders'; id?: number }
  /** Salvestab mängu hetkeseisu nimega (mängu looja või admin). Vastus on 'saved'. */
  | { t: 'snapshot'; name: string }
  /** Ajutine allutamine. `take` = võtan üksuse enda alla (muidu annab seda see, kes üksust praegu käsutab). */
  | { t: 'attach'; attach: Attach; take?: boolean }
  /** Admini korrektuur ühele üksusele, ainult pausi ajal. */
  | { t: 'fix'; fix: Fix }
  /** `vision` (mida mängijad vastasest näevad) tohib muuta ainult admin-konto. `end` lõpetab lahingu enne aega. */
  | { t: 'control'; paused?: boolean; speed?: number; vision?: Vision; end?: boolean; /** Jõudude suhe, ainult admin. */ odds?: Odds; /** Ajahüpe minutites. */ jump?: number; /** Kas hüpe peatub olulise sündmuse peale. */ jumpStop?: boolean; /** Admini enda vaade. */ eye?: Eye; /** TOM: admin alustab järgmist etappi enne aja lõppu. */ next?: boolean };

/** Mitu mängijat on kummalgi poolel ja mitu admini jälgib. */
export interface Peers { b: number; r: number; a: number; /** Vaatlejaid. */ v?: number; ai?: AiSide }

/** TOM-i hetkeseis ühele mängijale. `left` on sekundites, `write` ütleb, kas see mängija kirjutab oma poole plaani. */
export interface TomStatus {
  phase: TomPhase; left: number; paused: boolean; write: boolean; writer: string; /** Kirjutab ainult oma käsku, kaart on kirjutaja oma. */ text?: boolean; /** Otsene ülem, kes on mängus: tema käsk tuleb osasse B ise. */ boss?: string; ready: Record<Side, boolean>; set: TomSettings; name: string;
}

/**
 * Server -> brauser. Seisus on ainult need ettekanded, mida sellele mängijale pole veel saadetud.
 * `cmd` on üksused, mida see mängija võib käsutada. Veateade on kood (i18n err_<kood>).
 */
export type ServerMsg =
  | { t: 'created'; code: string; role: Role; cmd: string[] }
  | { t: 'joined'; code: string; role: Role; host: boolean; /** Vaatleja: `code` on vaatleja kood. */ watch?: boolean; scenario: ScenarioFile; cmd: string[]; tom?: TomStatus }
  | { t: 'peers'; peers: Peers; /** Vaatleja kood, ainult admini kontole. */ watch?: string }
  /** Vaatlejale: mängija andis käsu. */
  | { t: 'act'; act: OrderEntry }
  | { t: 'tom'; tom: TomStatus }
  /** TOM: olukord avanes või plaan läks lukku ja algas lahing. */
  | { t: 'scenario'; scenario: ScenarioFile; cmd: string[] }
  /** TOM: admini plaan (ainult oma poole osa) ja poole plaani viimane seis. */
  | { t: 'tomPlan'; data: any; sides: Partial<Record<Side, any>> }
  /** TOM: kaaslane muutis poole plaani. */
  | { t: 'sidePlan'; side: Side; data: any }
  /** Admini vaade muutus: stsenaarium selles ulatuses, mida uues vaates näha tohib. */
  | { t: 'scene'; scenario: ScenarioFile; cmd: string[] }
  /** Ainult asukohad [pikkus, laius]: muud teise poole plaanist mängija ei saa. */
  | { t: 'foeStart'; points: [number, number][] }
  | { t: 'orders'; list?: OrderVersion[]; data?: string | null }
  | { t: 'saved'; name: string }
  | { t: 'cmd'; cmd: string[] }
  | { t: 'state'; view: SideView; paused: boolean; speed: number; /** Ajahüpe on pooleli. */ jumping?: boolean; /** Hüpe ei peatu sündmuste peale. */ jumpThrough?: boolean; /** Jõudude suhe adminile. */ odds?: Odds; /** Abilise vihjed sellele mängijale. */ advice?: Advice[]; /** Ainult admin-kontole: tema enda vaade. */ eye?: Eye }
  | { t: 'error'; message: string };

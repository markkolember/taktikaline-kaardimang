import type { Order, Role, Side, SideView } from '@tkm/engine';
import type { ScenarioFile } from '@tkm/engine';

/** Brauser -> server. Roll valitakse pärast sisselogimist (pool + struktuuri sõlm või admin). */
export type ClientMsg =
  /** `keepH` on aegumistähtaeg tundides: selle möödudes kustutatakse mäng ja tulemus. `ai` on pool, mida juhib serveris arvuti (puudub = mõlemal poolel on mängijad). */
  | { t: 'create'; scenario: ScenarioFile; role: Role; ai?: Side; keepH?: number }
  /** Mäng ühisest operatsioonist: stsenaariumi paneb kokku server, vastuseks tuleb 'joined'. */
  | { t: 'create'; op: number; role: Role; ai?: Side; keepH?: number }
  | { t: 'join'; code: string; role: Role }
  | { t: 'order'; order: Order }
  /** `reveal` (vastast näeb kõike või ainult nähtavuse järgi) tohib muuta ainult admin-konto. */
  | { t: 'control'; paused?: boolean; speed?: number; reveal?: boolean; /** Ajahüpe minutites. */ jump?: number };

/** Mitu mängijat on kummalgi poolel ja mitu admini jälgib. */
export interface Peers { b: number; r: number; a: number; ai?: Side }

/**
 * Server -> brauser. Seisus on ainult need ettekanded, mida sellele mängijale pole veel saadetud.
 * `cmd` on üksused, mida see mängija võib käsutada. Veateade on kood (i18n err_<kood>).
 */
export type ServerMsg =
  | { t: 'created'; code: string; role: Role; cmd: string[] }
  | { t: 'joined'; code: string; role: Role; host: boolean; scenario: ScenarioFile; cmd: string[] }
  | { t: 'peers'; peers: Peers }
  | { t: 'cmd'; cmd: string[] }
  | { t: 'state'; view: SideView; paused: boolean; speed: number; /** Ajahüpe on pooleli. */ jumping?: boolean }
  | { t: 'error'; message: string };

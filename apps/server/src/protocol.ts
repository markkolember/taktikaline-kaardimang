import type { Order, Role, SideView } from '@tkm/engine';
import type { ScenarioFile } from '@tkm/engine';

/** Brauser -> server. Roll valitakse pärast sisselogimist (pool + struktuuri sõlm või admin). */
export type ClientMsg =
  | { t: 'create'; scenario: ScenarioFile; role: Role }
  | { t: 'join'; code: string; role: Role }
  | { t: 'order'; order: Order }
  | { t: 'control'; paused?: boolean; speed?: number };

/** Mitu mängijat on kummalgi poolel ja mitu admini jälgib. */
export interface Peers { b: number; r: number; a: number }

/** Server -> brauser. `cmd` on üksused, mida see mängija võib käsutada. Veateade on kood (i18n err_<kood>). */
export type ServerMsg =
  | { t: 'created'; code: string; role: Role; cmd: string[] }
  | { t: 'joined'; code: string; role: Role; host: boolean; scenario: ScenarioFile; cmd: string[] }
  | { t: 'peers'; peers: Peers }
  | { t: 'cmd'; cmd: string[] }
  | { t: 'state'; view: SideView; paused: boolean; speed: number }
  | { t: 'error'; message: string };

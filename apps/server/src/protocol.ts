import type { Order, Side, SideView } from '@tkm/engine';
import type { ScenarioFile } from '@tkm/engine';

/** Brauser -> server */
export type ClientMsg =
  | { t: 'create'; scenario: ScenarioFile; side: Side }
  | { t: 'join'; code: string; side?: Side }
  | { t: 'order'; order: Order }
  | { t: 'control'; paused?: boolean; speed?: number };

/** Server -> brauser */
export type ServerMsg =
  | { t: 'created'; code: string; side: Side }
  | { t: 'joined'; code: string; side: Side; host: boolean; scenario: ScenarioFile }
  | { t: 'peer'; connected: boolean }
  | { t: 'state'; view: SideView; paused: boolean; speed: number }
  | { t: 'error'; message: string };

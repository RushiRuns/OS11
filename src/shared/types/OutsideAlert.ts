/** The cards OS11 shows over other windows: one alert on its own, several in one list. */
export type AlertKind = 'reminder' | 'repeat' | 'followup' | 'focus' | 'break' | 'info';

export type AlertDone = 'completed' | 'snoozed_15m' | 'snoozed_1h' | 'snoozed_tomorrow';

export type SnoozePreset = '15m' | '1h' | 'tomorrow';

export interface AlertTag {
  name: string;
  color?: string | null;
}

export interface OutsideAlert {
  id: string;
  kind: AlertKind;
  taskId: string | null;
  title: string;
  /** "5:30 PM": when it came due */
  time: string;
  /** The task's project, area or list */
  place?: string;
  tags?: AlertTag[];
  /** "Repeats every day" */
  repeats?: string;
  waitingOn?: string;
  /** Focus and break cards: "25 minutes on <task>", and the task alone */
  note?: string;
  taskName?: string;
  minutes?: number;
  /** A focus interval or a break is waiting to be started */
  canStart?: boolean;
  /** What was chosen on the card. It is carried out a few seconds later, so that it can be undone. */
  done?: AlertDone;
}

export interface AlertsState {
  alerts: OutsideAlert[];
  /** Goes up when something new is shown: the card plays the tone once for each step */
  ring: number;
  sound: string;
}

export type AlertAction =
  | { type: 'complete' | 'undo' | 'close' | 'open' | 'start'; id: string }
  | { type: 'snooze'; id: string; preset: SnoozePreset }
  | { type: 'snooze_all' | 'undo_all' | 'close_all' | 'open_all' };

/** The card as drawn, in CSS pixels: the window is made to fit it */
export interface AlertLayout {
  width: number;
  /** Its height at its tallest (opened, when pointed at) */
  height: number;
  /** Its height when the pointer is away */
  rest: number;
}

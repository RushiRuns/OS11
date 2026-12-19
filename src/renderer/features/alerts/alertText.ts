import type { AlertDone, AlertKind, OutsideAlert } from '../../../shared/types/OutsideAlert.js';

export const KIND_WORD: Record<AlertKind, string> = {
  reminder: 'Reminder',
  repeat: 'Repeats',
  followup: 'Follow up',
  focus: 'Focus',
  break: 'Break',
  info: 'Focus',
};

export const DONE_TEXT: Record<AlertDone, string> = {
  completed: 'Completed',
  snoozed_15m: 'Snoozed for 15 minutes',
  snoozed_1h: 'Snoozed for 1 hour',
  snoozed_tomorrow: 'Snoozed until tomorrow, 8 AM',
};

export const isTimer = (kind: AlertKind): boolean => kind === 'focus' || kind === 'break' || kind === 'info';

export const isTickable = (alert: OutsideAlert): boolean => !isTimer(alert.kind) && alert.taskId !== null;

const same = (alerts: OutsideAlert[], ...kinds: AlertKind[]): boolean => alerts.every((a) => kinds.includes(a.kind));

export function heading(alerts: OutsideAlert[]): string {
  const count = alerts.length;
  if (same(alerts, 'reminder')) return `${count} reminders are due`;
  if (same(alerts, 'repeat')) return `${count} repeating tasks are due`;
  if (same(alerts, 'followup')) return `${count} follow-ups are due`;
  if (same(alerts, 'focus')) return `${count} focus sessions finished`;
  return `${count} things need you`;
}

/** The button that opens the app on all of them */
export function openWord(alerts: OutsideAlert[]): string {
  if (same(alerts, 'focus', 'break', 'info')) return 'Open Pomodoro';
  if (same(alerts, 'followup')) return 'Open Waiting For';
  if (same(alerts, 'reminder') || same(alerts, 'repeat')) return 'Open My Day';
  return 'See all';
}

/** The line under a title in the list of several. `mixed` lists say what each row is. */
export function rowDetail(alert: OutsideAlert, mixed: boolean): string[] {
  if (mixed) {
    const word = alert.kind === 'repeat' && alert.repeats ? alert.repeats : KIND_WORD[alert.kind];
    return [word, alert.kind === 'followup' ? (alert.waitingOn ?? alert.time) : alert.time];
  }
  if (alert.kind === 'followup') return [alert.waitingOn ? `Waiting for ${alert.waitingOn}` : 'Waiting for a reply'];
  if (alert.kind === 'repeat') return [alert.time, alert.repeats ?? 'Repeats'];
  if (alert.kind === 'focus') return alert.minutes ? [`${alert.minutes} minutes`, alert.time] : [alert.time];
  // Its tags follow the time; a task with none says where it lives
  return alert.place && !alert.tags?.length ? [alert.time, alert.place] : [alert.time];
}

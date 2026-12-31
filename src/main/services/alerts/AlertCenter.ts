import type {
  AlertAction,
  AlertDone,
  AlertKind,
  AlertsState,
  OutsideAlert,
  SnoozePreset,
} from '../../../shared/types/OutsideAlert.js';
import type { Task } from '../../../shared/types/index.js';
import type { AlertInput } from './outlet.js';
import { repeatMoment } from '../../../shared/utils/repeat-time.js';
import { isInQuietHours } from './quiet.js';

/** Local to this computer: the alerts still waiting for you, so that a restart does not lose them */
const KEPT_KEY = 'outside_alerts_waiting';
const KEPT_FOR_MS = 24 * 60 * 60 * 1000;
/** Alerts that arrive together make one card */
const GATHER_MS = 250;
/** How long a card stays on the screen: as long as Windows keeps its own notifications up, unless told otherwise */
export const SHOWN_MS = 5000;
/** How often Windows and the quiet hours are asked again while something waits */
export const LOOK_AGAIN_MS = 30 * 1000;

const TASK_KINDS: AlertKind[] = ['reminder', 'repeat', 'followup'];

export interface AlertCenterDeps {
  getTask(id: string): Task | null;
  /** The words about a task on its card: where it is, its tags, how it repeats */
  describe(task: Task): Pick<OutsideAlert, 'place' | 'tags' | 'repeats'>;
  getSetting<T>(key: string, fallback: T): T;
  setSetting(key: string, value: unknown): void;
  isSystemQuiet(): Promise<boolean>;
  view: { show(state: AlertsState): void; hide(): void };
  perform: {
    complete(taskId: string): void;
    snooze(taskId: string, reminderId: string | undefined, until: Date): void;
    openTask(taskId: string): void;
    openList(listId: string): void;
    showAll(): void;
    startTimer(): void;
  };
  now?: () => number;
}

interface Entry {
  alert: OutsideAlert;
  reminderId?: string;
  at: number;
  until?: Date;
  /** It has been on a card */
  seen: boolean;
}

/** "5:30 PM", as the app writes times */
export function clockTime(at: number): string {
  const date = new Date(at);
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function snoozeUntil(preset: SnoozePreset, now: number): Date {
  if (preset === '15m') return new Date(now + 15 * 60 * 1000);
  if (preset === '1h') return new Date(now + 60 * 60 * 1000);
  const morning = new Date(now);
  morning.setDate(morning.getDate() + 1);
  morning.setHours(8, 0, 0, 0);
  return morning;
}

const SNOOZED: Record<SnoozePreset, AlertDone> = {
  '15m': 'snoozed_15m',
  '1h': 'snoozed_1h',
  tomorrow: 'snoozed_tomorrow',
};

const isOpenTask = (task: Task | null): task is Task =>
  task !== null && task.is_completed !== 1 && task.is_trashed !== 1;

/**
 * Keeps the alerts that are waiting for you and decides when their card is on the screen: never during Do not disturb
 * or the quiet hours. What is held back then is shown when they end. A card that is shown leaves by itself after a few
 * seconds, and what was chosen on it is carried out then.
 */
export class AlertCenter {
  private entries: Entry[] = [];
  private started = false;
  private restored = false;
  private visible = false;
  private ring = 0;
  private serial = 0;
  private gather?: ReturnType<typeof setTimeout>;
  private watch?: ReturnType<typeof setInterval>;
  private working: Promise<void> = Promise.resolve();
  /** The card's time on the screen: what is left of it, since when that has been running, and the timer that ends it */
  private left = SHOWN_MS;
  private since = 0;
  private leaving?: ReturnType<typeof setTimeout>;
  /** The pointer is on the card: its time does not run */
  private pointed = false;

  constructor(private deps: AlertCenterDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** Cards can be shown from now on (the app is ready for them) */
  public start(): void {
    this.restore();
    this.started = true;
    this.soon();
  }

  public add(input: AlertInput): void {
    const kind: AlertKind = input.kind ?? (input.type === 'pomodoro' ? 'info' : 'reminder');
    const taskKind = TASK_KINDS.includes(kind);
    const wanted = taskKind ? 'alerts_reminders' : 'alerts_pomodoro';
    if (this.deps.getSetting<boolean>(wanted, true) === false) return;

    const task = input.taskId ? this.deps.getTask(input.taskId) : null;
    if (taskKind && input.taskId && !isOpenTask(task)) return;
    this.restore();

    // A reminder of nobody's own, for a task that repeats at a time, is that time coming
    const moment = !input.kind && !input.reminderId && task ? repeatMoment(task) : null;
    const at = input.at ?? moment ?? this.now();
    // A reminder for a task you are waiting on is a follow-up
    const waiting = Boolean(task?.waiting_on || task?.waiting_since);
    const shown: AlertKind = moment !== null ? 'repeat' : kind === 'reminder' && waiting ? 'followup' : kind;
    const alert: OutsideAlert = {
      id: `alert-${at}-${++this.serial}`,
      kind: shown,
      taskId: input.taskId,
      title: input.cardTitle ?? (taskKind && task ? task.title : input.title),
      time: clockTime(at),
    };

    if (taskKind && task) {
      Object.assign(alert, this.deps.describe(task));
      if (shown === 'followup') alert.waitingOn = task.waiting_on ?? undefined;
      // One task, one row: a newer alert takes the older one's place
      for (const old of this.entries.filter((e) => e.alert.taskId === task.id && TASK_KINDS.includes(e.alert.kind))) {
        this.settle(old);
      }
    } else if (kind === 'focus' || kind === 'break') {
      alert.taskName = input.taskName;
      alert.minutes = input.minutes;
      alert.canStart = input.canStart;
      const length = input.minutes ? `${input.minutes} minutes` : '';
      alert.note = input.taskName ? `${length ? `${length} on ` : ''}${input.taskName}` : length || input.body;
      // Only the newest one can be started
      for (const old of this.entries) if (old.alert.canStart) old.alert.canStart = false;
    } else {
      alert.note = input.body;
    }

    this.entries.push({ alert, reminderId: input.reminderId, at, seen: false });
    this.keep();
    this.soon();
  }

  public act(action: AlertAction): void {
    const one = 'id' in action ? this.entries.find((e) => e.alert.id === action.id) : undefined;
    switch (action.type) {
      case 'complete':
        if (one?.alert.taskId) this.choose(one, 'completed');
        break;
      case 'snooze':
        if (one?.alert.taskId) this.choose(one, SNOOZED[action.preset], snoozeUntil(action.preset, this.now()));
        break;
      case 'undo':
        if (one) this.unchoose(one);
        break;
      case 'close':
        if (one) this.settle(one);
        break;
      case 'open':
        if (one) this.open(one);
        break;
      case 'start':
        if (one?.alert.canStart) {
          this.settle(one);
          this.deps.perform.startTimer();
        }
        break;
      case 'snooze_all': {
        const until = snoozeUntil('1h', this.now());
        for (const entry of this.entries) {
          if (entry.alert.taskId && TASK_KINDS.includes(entry.alert.kind) && !entry.alert.done) {
            this.choose(entry, 'snoozed_1h', until);
          }
        }
        break;
      }
      case 'undo_all':
        for (const entry of this.entries) if (entry.alert.done === 'snoozed_1h') this.unchoose(entry);
        break;
      case 'close_all':
        for (const entry of [...this.entries]) this.settle(entry);
        break;
      case 'open_all':
        this.openAll();
        break;
    }
    this.keep();
    this.update();
  }

  /** The card says it is drawn: its time starts, if it is not already running */
  public drawn(): void {
    if (this.visible && !this.leaving) this.count();
  }

  /** The pointer came onto the card, or left it */
  public point(over: boolean): void {
    if (!this.visible || over === this.pointed) return;
    this.pointed = over;
    if (!over) return this.count();
    if (this.leaving) this.left = Math.max(0, this.left - (this.now() - this.since));
    this.stopCounting();
  }

  /** Looks again: what is still to be shown, and whether this is a time to show it */
  public refresh(): Promise<void> {
    this.working = this.working.then(() => this.look()).catch((err) => {
      console.error('[OS11 Alerts] Could not refresh the alerts:', err);
    });
    return this.working;
  }

  /** Carries out every choice that could still be undone: the app is closing */
  public flush(): void {
    this.settleChosen();
    this.keep();
  }

  public dispose(): void {
    clearTimeout(this.gather);
    this.stopWatching();
    this.stopCounting();
    this.entries = [];
    this.started = false;
  }

  private soon(): void {
    if (!this.started) return;
    clearTimeout(this.gather);
    this.gather = setTimeout(() => void this.refresh(), GATHER_MS);
  }

  private async look(): Promise<void> {
    if (!this.started) return;
    // A task ticked off or binned elsewhere takes its alert with it
    this.entries = this.entries.filter(
      (e) => e.alert.done || !TASK_KINDS.includes(e.alert.kind) || !e.alert.taskId || isOpenTask(this.deps.getTask(e.alert.taskId))
    );
    if (this.entries.length === 0) return this.clear();

    this.watch ??= setInterval(() => void this.refresh(), LOOK_AGAIN_MS);
    if (await this.isQuiet()) {
      // What was chosen is carried out now, and a confirmation is no use later
      this.settleChosen();
      this.entries = this.entries.filter((e) => e.alert.kind !== 'info');
      this.keep();
      this.hide();
      if (this.entries.length === 0) this.stopWatching();
      return;
    }

    const news = this.entries.some((e) => !e.seen);
    // The timer plays its own sound, so only tasks ring
    if (this.entries.some((e) => !e.seen && TASK_KINDS.includes(e.alert.kind))) this.ring++;
    for (const entry of this.entries) entry.seen = true;
    // Something new gets the whole time, from when the card says it is drawn. Looking again gives no more.
    if (news || !this.visible) {
      this.stopCounting();
      this.left = SHOWN_MS;
    }
    this.visible = true;
    this.update();
  }

  private async isQuiet(): Promise<boolean> {
    if (this.deps.getSetting<boolean>('quiet_hours_enabled', false)) {
      const start = this.deps.getSetting<string>('quiet_hours_start', '22:00');
      const end = this.deps.getSetting<string>('quiet_hours_end', '08:00');
      if (isInQuietHours(new Date(this.now()), start, end)) return true;
    }
    return this.deps.isSystemQuiet();
  }

  private update(): void {
    if (this.entries.length === 0) return this.clear();
    if (!this.visible) return;
    const sound = this.deps.getSetting<string>('notification_sound', 'chime');
    this.deps.view.show({ alerts: this.entries.map((e) => ({ ...e.alert })), ring: this.ring, sound });
  }

  private clear(): void {
    this.stopWatching();
    this.hide();
  }

  private hide(): void {
    this.stopCounting();
    this.visible = false;
    this.pointed = false;
    this.deps.view.hide();
  }

  private stopWatching(): void {
    clearInterval(this.watch);
    this.watch = undefined;
  }

  private count(): void {
    this.stopCounting();
    if (this.pointed) return;
    this.since = this.now();
    this.leaving = setTimeout(() => this.leave(), this.left);
  }

  private stopCounting(): void {
    clearTimeout(this.leaving);
    this.leaving = undefined;
  }

  /** The card's time is up: it leaves, and what was chosen on it is carried out */
  private leave(): void {
    // Only what was on it: something that has just arrived is still to come
    for (const entry of this.entries.filter((e) => e.seen)) this.settle(entry);
    this.keep();
    this.hide();
    if (this.entries.length === 0) this.stopWatching();
  }

  private choose(entry: Entry, done: AlertDone, until?: Date): void {
    entry.alert.done = done;
    entry.until = until;
  }

  private unchoose(entry: Entry): void {
    entry.until = undefined;
    delete entry.alert.done;
  }

  private settleChosen(): void {
    for (const entry of this.entries.filter((e) => e.alert.done)) this.settle(entry);
  }

  /** Takes the alert off the card, carrying out what was chosen for it */
  private settle(entry: Entry): void {
    this.entries = this.entries.filter((e) => e !== entry);
    const { done, taskId } = entry.alert;
    if (!done || !taskId) return;
    try {
      if (done === 'completed') this.deps.perform.complete(taskId);
      else if (entry.until) this.deps.perform.snooze(taskId, entry.reminderId, entry.until);
    } catch (err) {
      console.error('[OS11 Alerts] Could not carry out the choice on the card:', err);
    }
  }

  private open(entry: Entry): void {
    const { taskId, kind } = entry.alert;
    this.settle(entry);
    if (kind === 'focus' || kind === 'break') this.deps.perform.openList('view_pomodoro');
    else if (taskId) this.deps.perform.openTask(taskId);
  }

  private openAll(): void {
    const kinds = new Set(this.entries.map((e) => e.alert.kind));
    for (const entry of [...this.entries]) this.settle(entry);
    const only = (...of: AlertKind[]) => [...kinds].every((kind) => of.includes(kind));
    if (only('focus', 'break')) this.deps.perform.openList('view_pomodoro');
    else if (only('followup')) this.deps.perform.openList('smart_waiting_for');
    else if (only('reminder') || only('repeat')) this.deps.perform.openList('smart_my_day');
    else this.deps.perform.showAll();
  }

  private keep(): void {
    const waiting = this.entries
      .filter((e) => e.alert.kind !== 'info' && !e.alert.done)
      .map(({ alert, reminderId, at }) => ({ alert, reminderId, at }));
    this.deps.setSetting(KEPT_KEY, waiting);
  }

  private restore(): void {
    if (this.restored) return;
    this.restored = true;
    const kept = this.deps.getSetting<Array<Pick<Entry, 'alert' | 'reminderId' | 'at'>>>(KEPT_KEY, []);
    if (!Array.isArray(kept)) return;
    for (const item of kept) {
      if (!item?.alert?.id || this.now() - item.at > KEPT_FOR_MS) continue;
      this.entries.push({ ...item, alert: { ...item.alert, canStart: false }, seen: false });
    }
  }
}

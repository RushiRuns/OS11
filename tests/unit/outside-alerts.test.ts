import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { AlertCenter, UNDO_MS, LOOK_AGAIN_MS, type AlertCenterDeps } from '../../src/main/services/alerts/AlertCenter.js';
import { isInQuietHours, isWindowsQuiet, readQuietAnswer } from '../../src/main/services/alerts/quiet.js';
import { moveLoginItem } from '../../src/main/app-identity.js';
import type { AlertsState } from '../../src/shared/types/OutsideAlert.js';
import type { Task } from '../../src/shared/types/index.js';

const task = (id: string, more: Partial<Task> = {}): Task =>
  ({ id, title: `Task ${id}`, is_completed: 0, is_trashed: 0, ...more }) as Task;

function setUp(settings: Record<string, unknown> = {}) {
  const tasks = new Map<string, Task>([
    ['a', task('a')],
    ['b', task('b')],
    ['w', task('w', { waiting_on: 'Airline support' })],
  ]);
  const stored: Record<string, unknown> = { ...settings };
  let shown: AlertsState | null = null;
  const system = { quiet: false };
  const perform = {
    complete: vi.fn(),
    snooze: vi.fn(),
    openTask: vi.fn(),
    openList: vi.fn(),
    showAll: vi.fn(),
    startTimer: vi.fn(),
  };
  const deps: AlertCenterDeps = {
    getTask: (id) => tasks.get(id) ?? null,
    describe: () => ({ place: 'Personal' }),
    getSetting: <T>(key: string, fallback: T) => (key in stored ? (stored[key] as T) : fallback),
    setSetting: (key, value) => {
      stored[key] = value;
    },
    isSystemQuiet: async () => system.quiet,
    view: {
      show: (state) => {
        shown = state;
      },
      hide: () => {
        shown = null;
      },
    },
    perform,
  };
  const center = new AlertCenter(deps);
  const remind = (id: string) =>
    center.add({ type: 'reminder', title: `Task ${id}`, body: '', taskId: id, reminderId: `r-${id}` });
  const settle = () => vi.advanceTimersByTimeAsync(300);
  return { center, deps, tasks, stored, system, perform, remind, settle, card: () => shown };
}

describe('The card outside the app', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 19, 17, 30));
  });
  afterEach(() => vi.useRealTimers());

  it('shows one alert on its own, and several together', async () => {
    const { center, remind, settle, card } = setUp();
    center.start();
    remind('a');
    await settle();
    expect(card()?.alerts).toHaveLength(1);
    expect(card()?.alerts[0]).toMatchObject({ kind: 'reminder', title: 'Task a', time: '5:30 PM', place: 'Personal' });
    remind('b');
    await settle();
    expect(card()?.alerts).toHaveLength(2);
    center.dispose();
  });

  it('keeps one row for a task, and calls a waiting one a follow-up', async () => {
    const { center, remind, settle, card } = setUp();
    center.start();
    remind('a');
    remind('a');
    remind('w');
    await settle();
    expect(card()?.alerts.map((a) => a.kind)).toEqual(['reminder', 'followup']);
    expect(card()?.alerts[1].waitingOn).toBe('Airline support');
    center.dispose();
  });

  it('calls a timed repeat a repeat, at the time of the task', async () => {
    const { center, tasks, settle, card } = setUp();
    tasks.set('r', task('r', { recurrence_rule: 'FREQ=DAILY', due_date: '2026-12-19', due_time: '08:00', all_day: 0 }));
    center.start();
    center.add({ type: 'reminder', title: 'Task r', body: '', taskId: 'r' });
    await settle();
    expect(card()?.alerts[0]).toMatchObject({ kind: 'repeat', time: '8:00 AM' });
    center.dispose();
  });

  it('stays away during Do not disturb, and comes when it ends', async () => {
    const { center, system, remind, settle, card } = setUp();
    system.quiet = true;
    center.start();
    remind('a');
    await settle();
    expect(card()).toBeNull();
    system.quiet = false;
    await vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS);
    expect(card()?.alerts).toHaveLength(1);
    expect(card()?.ring).toBe(1);
    center.dispose();
  });

  it('leaves the screen when Do not disturb starts while it is up', async () => {
    const { center, system, remind, settle, card } = setUp();
    center.start();
    remind('a');
    await settle();
    system.quiet = true;
    await vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS);
    expect(card()).toBeNull();
    center.dispose();
  });

  it('stays away during the quiet hours in Settings', async () => {
    const { center, remind, settle, card } = setUp({
      quiet_hours_enabled: true,
      quiet_hours_start: '17:00',
      quiet_hours_end: '18:00',
    });
    center.start();
    remind('a');
    await settle();
    expect(card()).toBeNull();
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    expect(card()?.alerts).toHaveLength(1);
    center.dispose();
  });

  it('shows no reminder while the reminders switch is off', async () => {
    const { center, remind, settle, card } = setUp({ alerts_reminders: false });
    center.start();
    remind('a');
    await settle();
    expect(card()).toBeNull();
  });

  it('shows no timer card while the Pomodoro switch is off', async () => {
    const { center, settle, card } = setUp({ alerts_pomodoro: false });
    center.start();
    center.add({ type: 'pomodoro', title: 'Interval Completed!', body: '', taskId: null, kind: 'focus' });
    await settle();
    expect(card()).toBeNull();
  });

  it('ticks a task off only once the chance to undo has passed', async () => {
    const { center, perform, remind, settle, card } = setUp();
    center.start();
    remind('a');
    await settle();
    const id = card()!.alerts[0].id;
    center.act({ type: 'complete', id });
    expect(card()?.alerts[0].done).toBe('completed');
    center.act({ type: 'undo', id });
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(perform.complete).not.toHaveBeenCalled();
    center.act({ type: 'complete', id });
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(perform.complete).toHaveBeenCalledWith('a');
    expect(card()).toBeNull();
  });

  it('carries the choice out at once when the card is closed or the app quits', async () => {
    const { center, perform, remind, settle, card } = setUp();
    center.start();
    remind('a');
    remind('b');
    await settle();
    center.act({ type: 'snooze', id: card()!.alerts[0].id, preset: '1h' });
    center.flush();
    expect(perform.snooze).toHaveBeenCalledWith('a', 'r-a', new Date(2026, 11, 19, 18, 30, 0, 300));
    center.act({ type: 'close_all' });
    expect(card()).toBeNull();
    expect(perform.complete).not.toHaveBeenCalled();
  });

  it('snoozes all until an hour from now, and can take that back', async () => {
    const { center, perform, remind, settle, card } = setUp();
    center.start();
    remind('a');
    remind('b');
    await settle();
    center.act({ type: 'snooze_all' });
    expect(card()?.alerts.map((a) => a.done)).toEqual(['snoozed_1h', 'snoozed_1h']);
    center.act({ type: 'undo_all' });
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(perform.snooze).not.toHaveBeenCalled();
    center.act({ type: 'snooze_all' });
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(perform.snooze).toHaveBeenCalledTimes(2);
  });

  it('opens the task, or the list they share', async () => {
    const { center, perform, remind, settle, card } = setUp();
    center.start();
    remind('a');
    await settle();
    center.act({ type: 'open', id: card()!.alerts[0].id });
    expect(perform.openTask).toHaveBeenCalledWith('a');
    remind('a');
    remind('b');
    await settle();
    center.act({ type: 'open_all' });
    expect(perform.openList).toHaveBeenCalledWith('smart_my_day');
  });

  it('drops a task that was ticked off in the app meanwhile', async () => {
    const { center, tasks, remind, settle, card } = setUp();
    center.start();
    remind('a');
    await settle();
    tasks.set('a', task('a', { is_completed: 1 }));
    await vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS);
    expect(card()).toBeNull();
  });

  it('keeps what was held back through a restart', async () => {
    const first = setUp();
    first.system.quiet = true;
    first.center.start();
    first.remind('a');
    await first.settle();
    first.center.dispose();

    const second = setUp(first.stored);
    second.center.start();
    await second.settle();
    expect(second.card()?.alerts.map((a) => a.taskId)).toEqual(['a']);
    second.center.dispose();
  });
});

describe('Quiet hours', () => {
  const at = (hours: number, minutes = 0) => new Date(2026, 11, 19, hours, minutes);

  it('covers the hours between, also over midnight', () => {
    expect(isInQuietHours(at(23), '22:00', '08:00')).toBe(true);
    expect(isInQuietHours(at(7, 59), '22:00', '08:00')).toBe(true);
    expect(isInQuietHours(at(8), '22:00', '08:00')).toBe(false);
    expect(isInQuietHours(at(13), '12:00', '14:00')).toBe(true);
    expect(isInQuietHours(at(13), '09:00', '09:00')).toBe(false);
  });
});

describe('Asking Windows for quiet', () => {
  it('is quiet for Do not disturb, full screen and presentations', () => {
    expect(readQuietAnswer('dnd=0 mode=Unrestricted state=5')).toBe(false);
    expect(readQuietAnswer('dnd=1 mode=PriorityOnly state=5')).toBe(true);
    expect(readQuietAnswer('dnd=-1 mode=AlarmsOnly state=5')).toBe(true);
    expect(readQuietAnswer('dnd=2 mode= state=-1')).toBe(true);
    expect(readQuietAnswer('dnd=0 mode=Unrestricted state=2')).toBe(true);
    expect(readQuietAnswer('dnd=0 mode=Unrestricted state=4')).toBe(true);
    expect(readQuietAnswer('dnd=-1 mode= state=-1')).toBeNull();
  });

  it('shows alerts when Windows cannot be asked', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await isWindowsQuiet(async () => Promise.reject(new Error('blocked')), 'win32')).toBe(false);
    expect(await isWindowsQuiet(async () => 'dnd=1 mode=PriorityOnly state=5', 'win32')).toBe(true);
    expect(await isWindowsQuiet(async () => 'dnd=1', 'darwin')).toBe(false);
  });
});

describe('The login item', () => {
  const appWith = (launchItems: Array<{ name: string; enabled: boolean }>) => ({
    getLoginItemSettings: vi.fn().mockReturnValue({ launchItems }),
    setLoginItemSettings: vi.fn(),
  });

  it('moves to the new name, keeping a switch-off', () => {
    const app = appWith([{ name: 'electron.app.OS11', enabled: false }]);
    moveLoginItem(app as never);
    expect(app.setLoginItemSettings.mock.calls).toEqual([
      [{ openAtLogin: false, name: 'electron.app.OS11' }],
      [{ openAtLogin: true, enabled: false }],
    ]);
  });

  it('adds nothing where there was none', () => {
    const app = appWith([]);
    moveLoginItem(app as never);
    expect(app.setLoginItemSettings).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, vi } from 'vitest';
import {
  repeatMoment,
  isWaitingForRepeatTime,
  shownTasks,
  firstRepeatDay,
} from '../../src/shared/utils/repeat-time.js';
import { isInMyDay } from '../../src/renderer/features/lists/my-day.js';
import { RepeatAlertService } from '../../src/main/services/reminder/RepeatAlertService.js';
import { skipChanges } from '../../src/renderer/features/tasks/saveRepeat.js';
import type { Task } from '../../src/shared/types/task.js';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

const task = (over: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    title: 'Water the plants',
    recurrence_rule: 'RRULE:FREQ=DAILY',
    due_date: '2026-12-11',
    due_time: '19:00',
    all_day: 0,
    is_completed: 0,
    is_trashed: 0,
    parent_task_id: null,
    my_day_date: null,
    ...over,
  }) as Task;

describe('a repeating task with a time', () => {
  it('appears at that time on its day', () => {
    expect(repeatMoment(task())).toBe(at(11, 19));
    expect(repeatMoment(task({ due_time: '19:00:00' }))).toBe(at(11, 19));
    expect(isWaitingForRepeatTime(task(), at(11, 18, 59))).toBe(true);
    expect(isWaitingForRepeatTime(task(), at(11, 19))).toBe(false);
  });

  it('leaves every other task alone', () => {
    for (const other of [
      task({ recurrence_rule: null }),
      task({ due_time: null }),
      task({ all_day: 1 }),
      task({ due_date: null }),
    ]) {
      expect(isWaitingForRepeatTime(other, at(1, 0))).toBe(false);
    }
    expect(isWaitingForRepeatTime(task({ is_completed: 1 }), at(1, 0))).toBe(false);
  });

  it('takes its subtasks out of the lists with it', () => {
    const parent = task();
    const child = task({ id: 't2', parent_task_id: 't1', recurrence_rule: null, due_time: null });
    const tasks = { t1: parent, t2: child };
    expect(shownTasks(tasks, at(11, 12))).toEqual([]);
    expect(shownTasks(tasks, at(11, 20))).toEqual([parent, child]);
  });

  it('is in My Day on its day, whatever the setting says', () => {
    expect(isInMyDay(task(), '2026-12-11', false)).toBe(true);
    expect(isInMyDay(task(), '2026-12-10', false)).toBe(false);
  });

  it('starts today if the time is ahead, otherwise tomorrow, on a weekday the rule names', () => {
    const noon = new Date(2026, 11, 11, 12); // a Friday
    expect(firstRepeatDay('RRULE:FREQ=DAILY', '19:00', noon)).toBe('2026-12-11');
    expect(firstRepeatDay('RRULE:FREQ=DAILY', '09:00', noon)).toBe('2026-12-12');
    expect(firstRepeatDay('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '09:00', noon)).toBe('2026-12-14');
  });
});

describe('skipping one time', () => {
  it('moves the task to its next day, out of My Day, and leaves it open', () => {
    expect(skipChanges(task({ my_day_date: '2026-12-11' }))).toEqual({
      id: 't1',
      due_date: '2026-12-12',
      my_day_date: null,
    });
  });

  it('counts from the due date, whatever the repeat is based on', () => {
    const weekly = task({ recurrence_rule: 'RRULE:FREQ=WEEKLY', recurrence_basis: 'after_completion' });
    expect(skipChanges(weekly, new Date(2026, 11, 20))?.due_date).toBe('2026-12-18');
  });

  it('does nothing to a task that does not repeat', () => {
    expect(skipChanges(task({ recurrence_rule: null }))).toBeNull();
  });
});

describe('reminders for repeat times', () => {
  const service = (tasks: Task[]) => {
    const saved: Record<string, unknown> = {};
    const send = vi.fn();
    const alerts = new RepeatAlertService(
      { getTimedRepeats: () => tasks },
      {
        get: ((key: string, fallback: unknown) => saved[key] ?? fallback) as never,
        set: (key: string, value: unknown) => {
          saved[key] = value;
        },
      },
      { send }
    );
    return { alerts, send };
  };

  it('reminds once, when the time comes', () => {
    const { alerts, send } = service([task()]);
    alerts.check(at(11, 18, 59));
    expect(send).not.toHaveBeenCalled();
    alerts.check(at(11, 19));
    alerts.check(at(11, 19, 1));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('reminder', 'Water the plants', expect.any(String), 't1');
  });

  it('says nothing the first time it ever looks', () => {
    const { alerts, send } = service([task()]);
    alerts.check(at(11, 20));
    expect(send).not.toHaveBeenCalled();
  });

  it('catches up after the app was closed, but only for a day', () => {
    const { alerts, send } = service([task(), task({ id: 'old', due_date: '2026-12-08' })]);
    alerts.check(at(7, 12));
    alerts.check(at(11, 21));
    expect(send).toHaveBeenCalledTimes(1);
  });
});

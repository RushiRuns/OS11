import { describe, it, expect, vi, afterEach } from 'vitest';
import { isInMyDay } from '../../src/renderer/features/lists/my-day.js';
import { selectCompletedTasks, useTaskStore } from '../../src/renderer/stores/taskStore.js';
import { taskServiceAdapter } from '../../src/renderer/services/task-service-adapter.js';
import type { Task } from '../../src/shared/types/task.js';
import { addDaysISO, toISODateOnly } from '../../src/shared/utils/date.js';

const today = toISODateOnly();
const yesterday = addDaysISO(today, -1);

const task = (fields: Partial<Task>): Task =>
  ({
    id: 'task-1',
    title: 'Pay the electricity bill',
    my_day_date: null,
    due_date: null,
    is_completed: 0,
    is_trashed: 0,
    completed_at: null,
    ...fields,
  }) as Task;

describe('Tasks due today in My Day', () => {
  const { updateTask } = useTaskStore.getState();

  afterEach(() => {
    vi.restoreAllMocks();
    useTaskStore.setState({ tasksById: {}, showDueTodayInMyDay: false, updateTask });
  });

  it('is off until the setting says otherwise', () => {
    expect(useTaskStore.getState().showDueTodayInMyDay).toBe(false);
  });

  it('always includes a task that was added today', () => {
    expect(isInMyDay(task({ my_day_date: today }), today, false)).toBe(true);
    expect(isInMyDay(task({ my_day_date: today }), today, true)).toBe(true);
  });

  it('includes a task due today only when the switch is on', () => {
    expect(isInMyDay(task({ due_date: today }), today, false)).toBe(false);
    expect(isInMyDay(task({ due_date: today }), today, true)).toBe(true);
  });

  it('leaves out late tasks even when the switch is on', () => {
    expect(isInMyDay(task({ due_date: yesterday }), today, true)).toBe(false);
  });

  it('lists a finished task due today under My Day only when the switch is on', () => {
    const tasksById = { 'task-1': task({ due_date: today, is_completed: 1 }) };

    expect(selectCompletedTasks({ tasksById, showDueTodayInMyDay: false }, 'smart_my_day')).toHaveLength(0);
    expect(selectCompletedTasks({ tasksById, showDueTodayInMyDay: true }, 'smart_my_day')).toHaveLength(1);
  });

  it('adds a task shown for its due date to My Day before giving it a time', async () => {
    const due = task({ due_date: today });
    const add = vi.fn(async () => due);
    const place = vi
      .spyOn(taskServiceAdapter, 'setTimeBlock')
      .mockResolvedValue({ ...due, my_day_date: today });
    useTaskStore.setState({ tasksById: { [due.id]: due }, showDueTodayInMyDay: true, updateTask: add });

    await useTaskStore.getState().scheduleTask(due.id, 600, 30);

    expect(add).toHaveBeenCalledWith({ id: due.id, my_day_date: today });
    expect(place).toHaveBeenCalledWith(due.id, 600, 30);
  });
});

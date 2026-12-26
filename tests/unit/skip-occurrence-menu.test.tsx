import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Task } from '../../src/shared/types/task.js';
import { TaskContextMenu } from '../../src/renderer/features/tasks/TaskContextMenu.js';
import { openRepeatTaskMenu } from '../../src/renderer/features/tasks/RepeatTaskMenu.js';
import { canSkipOccurrence, skipOccurrence } from '../../src/renderer/features/tasks/saveRepeat.js';
import { useTaskStore } from '../../src/renderer/stores/taskStore.js';

const task = (over: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    title: 'Water the plants',
    priority: 0,
    is_starred: 0,
    is_completed: 0,
    is_trashed: 0,
    due_date: '2030-03-10',
    recurrence_rule: 'RRULE:FREQ=DAILY',
    recurrence_basis: 'fixed',
    my_day_date: null,
    bucket: null,
    ...over,
  }) as Task;

const menu = (shown: Task): string =>
  renderToStaticMarkup(
    <TaskContextMenu task={shown} position={{ x: 10, y: 10 }} onClose={() => {}} />
  );

/** Right-clicks the task where there was no menu, and says whether the menu took the click */
const rightClick = (shown: Task): boolean => {
  const event = { preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 1, clientY: 2 };
  openRepeatTaskMenu(event as unknown as Parameters<typeof openRepeatTaskMenu>[0], shown);
  return event.preventDefault.mock.calls.length > 0;
};

describe('Skip occurrence in the task menu', () => {
  it('is there for an open repeating task', () => {
    expect(menu(task())).toContain('Skip occurrence');
  });

  it('is not there for a task that does not repeat, or one already done', () => {
    expect(menu(task({ recurrence_rule: null }))).not.toContain('Skip occurrence');
    expect(menu(task({ is_completed: 1 }))).not.toContain('Skip occurrence');
  });

  it('is not there when the repeat has no next day', () => {
    expect(canSkipOccurrence(task({ recurrence_rule: 'RRULE:FREQ=DAILY;COUNT=1' }))).toBe(false);
  });

  it('moves a task that a view read by itself, to the next day of its repeat', async () => {
    const updateTask = vi.fn(async (changes) => changes as Task);
    useTaskStore.setState({ tasksById: {}, updateTask });
    await skipOccurrence(task());
    expect(useTaskStore.getState().tasksById.t1).toBeDefined();
    expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2030-03-11' });
  });
});

describe('The menu where there was none', () => {
  it('takes the right-click of a repeating task, and leaves any other as it was', () => {
    expect(rightClick(task())).toBe(true);
    expect(rightClick(task({ recurrence_rule: null }))).toBe(false);
    expect(rightClick(task({ is_completed: 1 }))).toBe(false);
  });

  it('is wired to every place that had no right-click menu, and drawn once by the app', () => {
    const read = (file: string): string =>
      fs.readFileSync(path.resolve(__dirname, '../../src/renderer', file), 'utf-8');
    for (const file of [
      'features/lists/week/WeekItem.tsx',
      'features/lists/MyDaySchedule.tsx',
      'features/lists/SuggestionsSidebar.tsx',
      'features/lists/scheduler/TimeBlock.tsx',
      'features/lists/scheduler/SchedulerToPlace.tsx',
      'features/projects/ProjectCalendarView.tsx',
      'features/projects/ProjectTimelineView.tsx',
      'features/gtd/WaitingForView.tsx',
    ]) {
      expect(read(file), file).toContain('openRepeatTaskMenu(');
    }
    expect(read('App.tsx')).toContain('<RepeatTaskMenuHost />');
  });
});

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'fs';
import path from 'path';

const timed: Record<string, unknown>[] = [];

vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useScheduledTasks: () => timed,
  useTaskStore: { getState: () => ({}) },
}));
vi.mock('../../src/renderer/stores/schedulerUiStore.js', () => ({
  useSchedulerUiStore: { getState: () => ({}) },
}));

import { MyDaySchedule } from '../../src/renderer/features/lists/MyDaySchedule.js';
import { formatClock } from '../../src/renderer/features/lists/scheduler/useSchedulerLayout.js';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');

const task = (id: string, start: number, done = 0) => ({
  id,
  title: `Task ${id}`,
  scheduled_start_min: start,
  scheduled_duration_min: 60,
  is_completed: done,
});

describe('My Day schedule box (plan 54)', () => {
  it('says the time as the design does', () => {
    expect(formatClock(570)).toBe('9:30 AM');
    expect(formatClock(0)).toBe('12:00 AM');
    expect(formatClock(1050)).toBe('5:30 PM');
  });

  it('is not there when no task has a time', () => {
    timed.length = 0;
    expect(renderToStaticMarkup(<MyDaySchedule />)).toBe('');
  });

  it('lists what is still to do, with the start time', () => {
    timed.length = 0;
    timed.push(task('a', 570), task('b', 660, 1), task('c', 1050));
    const html = renderToStaticMarkup(<MyDaySchedule />);
    expect(html).toContain('9:30 AM');
    expect(html).toContain('Task c');
    expect(html).not.toContain('Task b');
    expect(html.indexOf('Task a')).toBeLessThan(html.indexOf('Task c'));
  });

  it('is left out while the scheduler is open or a search is on', () => {
    expect(read('src/renderer/features/tasks/TaskList.tsx')).toContain(
      '{isMyDay && !isSchedulerOpen && !search.isFiltering && <MyDaySchedule />}'
    );
  });

  it('leaves the time range off the rows', () => {
    expect(read('src/renderer/features/tasks/TaskCard.tsx')).not.toContain('formatTimeRange');
  });
});

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Task } from '../../src/shared/types/task.js';
import {
  DEFAULT_FILTER_CONFIG,
  clearFilter,
  clearSort,
  filterTasks,
  hasFilter,
  hasSort,
  sortTasks,
  type TaskFilterConfig,
} from '../../src/renderer/hooks/useFilteredTasks.js';
import { TaskListHeader } from '../../src/renderer/features/tasks/TaskListHeader.js';
import { useSortFilterStore } from '../../src/renderer/stores/sortFilterStore.js';

const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id,
    title: id,
    notes: null,
    project_id: null,
    area_id: null,
    priority: 0,
    is_starred: 0,
    is_completed: 0,
    due_date: null,
    due_time: null,
    scheduled_start_min: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00',
    ...over,
  }) as Task;

const config = (over: Partial<TaskFilterConfig>): TaskFilterConfig => ({ ...DEFAULT_FILTER_CONFIG, ...over });
const ids = (tasks: Task[]): string[] => tasks.map((t) => t.id);

describe('Filtering a list', () => {
  const tasks = [
    task('a', { project_id: 'p1', priority: 3 }),
    task('b', { project_id: 'p2' }),
    task('c', { area_id: 'work', is_starred: 1 }),
    task('d'),
  ];
  const projectsById = { p1: { area_id: 'work' }, p2: { area_id: 'home' } };

  it('keeps any of the ticked projects', () => {
    expect(ids(filterTasks(tasks, config({ projectIds: ['p1', 'p2'] })))).toEqual(['a', 'b']);
  });

  it('counts the tasks of a project as part of its area', () => {
    expect(ids(filterTasks(tasks, config({ areaIds: ['work'] }), { projectsById }))).toEqual(['a', 'c']);
  });

  it('wants every different filter to match', () => {
    const both = config({ areaIds: ['work'], priorityFilter: 3 });
    expect(ids(filterTasks(tasks, both, { projectsById }))).toEqual(['a']);
  });

  it('goes by the tags already read for a task, else by the tagged tasks looked up', () => {
    const found = filterTasks(tasks, config({ tagIds: ['t1'] }), {
      taskTagsByTaskId: { a: ['t1'], b: [] },
      taggedIds: new Set(['b', 'c']),
    });
    // b's tag has since been taken off; c has not been read yet
    expect(ids(found)).toEqual(['a', 'c']);
  });
});

describe('Sorting a list', () => {
  const tasks = [
    task('none', { sort_order: 1 }),
    task('evening', { due_time: '18:30', sort_order: 2 }),
    task('planned', { scheduled_start_min: 8 * 60, sort_order: 3 }),
    task('noon', { due_time: '12:00', sort_order: 4 }),
  ];

  it('sorts by the time of day, with tasks that have no time last', () => {
    expect(ids(sortTasks(tasks, 'time', 'asc'))).toEqual(['planned', 'noon', 'evening', 'none']);
    expect(ids(sortTasks(tasks, 'time', 'desc'))).toEqual(['evening', 'noon', 'planned', 'none']);
  });

  it('keeps undated tasks last with the latest date first too', () => {
    const dated = [task('none'), task('soon', { due_date: '2026-12-20' }), task('later', { due_date: '2027-01-05' })];
    expect(ids(sortTasks(dated, 'due_date', 'desc'))).toEqual(['later', 'soon', 'none']);
  });

  it('turns priority round', () => {
    const levels = [task('low', { priority: 1 }), task('high', { priority: 3 })];
    expect(ids(sortTasks(levels, 'priority', 'asc'))).toEqual(['high', 'low']);
    expect(ids(sortTasks(levels, 'priority', 'desc'))).toEqual(['low', 'high']);
  });
});

describe('Clearing', () => {
  const chosen = config({ sortBy: 'time', priorityFilter: 0, starredOnly: true, tagIds: ['t1'] });

  it('takes off the sort or the filter and leaves the other', () => {
    expect(hasSort(clearSort(chosen))).toBe(false);
    expect(hasFilter(clearSort(chosen))).toBe(true);
    expect(hasFilter(clearFilter(chosen))).toBe(false);
    expect(hasSort(clearFilter(chosen))).toBe(true);
  });

  it('counts "No priority" as a filter', () => {
    expect(hasFilter(config({ priorityFilter: 0 }))).toBe(true);
  });
});

describe('The sort and filter button in the header', () => {
  const buttons = (over: Partial<TaskFilterConfig>): string[] => {
    const html = renderToStaticMarkup(
      <TaskListHeader title="Inbox" count={1} filterConfig={config(over)} onFilterChange={() => {}} />
    );
    return [...html.matchAll(/aria-label="(Sort|Filter|Sort and filter)"/g)].map((m) => m[1]);
  };

  it('is not there while nothing is sorted or filtered', () => {
    expect(buttons({})).toEqual([]);
  });

  it('is one button, named for what is in force', () => {
    expect(buttons({ sortBy: 'time' })).toEqual(['Sort']);
    expect(buttons({ starredOnly: true })).toEqual(['Filter']);
    expect(buttons({ sortBy: 'time', starredOnly: true })).toEqual(['Sort and filter']);
  });
});

describe('Each list', () => {
  it('keeps its own sort and filter', () => {
    const { setConfig } = useSortFilterStore.getState();
    setConfig('smart_all', config({ sortBy: 'time' }));
    setConfig('smart_important', config({ starredOnly: true }));

    const { byList } = useSortFilterStore.getState();
    expect(byList.smart_all.sortBy).toBe('time');
    expect(byList.smart_important.sortBy).toBe('manual');
  });
});

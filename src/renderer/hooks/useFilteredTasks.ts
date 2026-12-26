import { useMemo } from 'react';
import type { Task } from '@shared/types/task.js';

export type SortOption = 'manual' | 'due_date' | 'time' | 'priority' | 'alphabetical' | 'created_at';
export type SortDirection = 'asc' | 'desc';

export interface TaskFilterConfig {
  sortBy: SortOption;
  sortDirection: SortDirection;
  priorityFilter: number | null; // null = any
  incompleteOnly: boolean;
  starredOnly: boolean;
  searchQuery: string;
  /** Ticks in one of these three mean "either"; different filters must all match */
  projectIds?: string[];
  areaIds?: string[];
  tagIds?: string[];
}

/** What the filters look up beyond the task itself */
export interface FilterLookups {
  /** An area also covers the tasks in its projects */
  projectsById?: Record<string, { area_id?: string | null }>;
  /** Tags already read for a task: the newest there is */
  taskTagsByTaskId?: Record<string, string[]>;
  /** Tasks carrying a ticked tag, for those whose tags are not read yet */
  taggedIds?: ReadonlySet<string>;
}

export const DEFAULT_FILTER_CONFIG: TaskFilterConfig = {
  sortBy: 'manual',
  sortDirection: 'asc',
  priorityFilter: null,
  incompleteOnly: false,
  starredOnly: false,
  searchQuery: '',
};

export const hasSort = (config: TaskFilterConfig): boolean => config.sortBy !== 'manual';

export const hasFilter = (config: TaskFilterConfig): boolean =>
  config.priorityFilter !== null ||
  config.starredOnly ||
  Boolean(config.projectIds?.length || config.areaIds?.length || config.tagIds?.length);

export const clearSort = (config: TaskFilterConfig): TaskFilterConfig => ({
  ...config,
  sortBy: 'manual',
  sortDirection: 'asc',
});

export const clearFilter = (config: TaskFilterConfig): TaskFilterConfig => ({
  ...config,
  priorityFilter: null,
  starredOnly: false,
  projectIds: [],
  areaIds: [],
  tagIds: [],
});

/** Minutes after midnight: the planned time, else the due time */
function minutesOfDay(task: Task): number | null {
  if (typeof task.scheduled_start_min === 'number') return task.scheduled_start_min;
  if (!task.due_time) return null;
  const [hours, minutes] = task.due_time.split(':').map(Number);
  return Number.isNaN(hours) ? null : hours * 60 + (minutes || 0);
}

export function filterTasks(tasks: Task[], config: TaskFilterConfig, lookups: FilterLookups = {}): Task[] {
  const { projectsById = {}, taskTagsByTaskId = {}, taggedIds } = lookups;
  const query = config.searchQuery.toLowerCase().trim();
  const { projectIds = [], areaIds = [], tagIds = [] } = config;

  const hasTag = (task: Task): boolean => {
    const known = taskTagsByTaskId[task.id] ?? task.tags?.map((tag) => tag.id);
    return known ? known.some((id) => tagIds.includes(id)) : Boolean(taggedIds?.has(task.id));
  };

  return tasks.filter((task) => {
    if (config.incompleteOnly && task.is_completed !== 0) return false;
    if (config.starredOnly && task.is_starred !== 1) return false;
    if (config.priorityFilter !== null && task.priority !== config.priorityFilter) return false;
    if (projectIds.length && !(task.project_id && projectIds.includes(task.project_id))) return false;
    if (areaIds.length) {
      const areaId = task.area_id || (task.project_id ? projectsById[task.project_id]?.area_id : null);
      if (!areaId || !areaIds.includes(areaId)) return false;
    }
    if (tagIds.length && !hasTag(task)) return false;
    if (query) {
      return task.title.toLowerCase().includes(query) || Boolean(task.notes?.toLowerCase().includes(query));
    }
    return true;
  });
}

/**
 * Pinned (starred) tasks first, each side keeping its own order. Gives back the same array when it is already so,
 * so a list that is in order does not look changed to the memos that hold it.
 */
export function pinnedFirst<T extends { is_starred: number }>(tasks: T[]): T[] {
  let seenUnpinned = false;
  let outOfOrder = false;
  for (const task of tasks) {
    if (task.is_starred === 1) {
      if (seenUnpinned) {
        outOfOrder = true;
        break;
      }
    } else {
      seenUnpinned = true;
    }
  }
  if (!outOfOrder) return tasks;
  return [...tasks.filter((t) => t.is_starred === 1), ...tasks.filter((t) => t.is_starred !== 1)];
}

export function sortTasks(tasks: Task[], sortBy: SortOption, direction: SortDirection): Task[] {
  const sign = direction === 'desc' ? -1 : 1;

  // Tasks with nothing to sort by stay at the end, whichever way round the rest go
  const emptyLast = <T,>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number => {
    if (a === null) return b === null ? 0 : 1;
    if (b === null) return -1;
    return compare(a, b) * sign;
  };

  const compare = (a: Task, b: Task): number => {
    switch (sortBy) {
      case 'due_date':
        return emptyLast(a.due_date || null, b.due_date || null, (x, y) => x.localeCompare(y));
      case 'time':
        return emptyLast(minutesOfDay(a), minutesOfDay(b), (x, y) => x - y);
      case 'priority':
        return (b.priority - a.priority) * sign; // Higher priority first
      case 'alphabetical':
        return a.title.localeCompare(b.title) * sign;
      case 'created_at':
        return b.created_at.localeCompare(a.created_at) * sign;
      default:
        return (a.sort_order - b.sort_order) * sign;
    }
  };

  // A pinned task always comes before an unpinned one, whatever the list is sorted by
  return [...tasks].sort(
    (a, b) => (b.is_starred === 1 ? 1 : 0) - (a.is_starred === 1 ? 1 : 0) || compare(a, b) || a.sort_order - b.sort_order
  );
}

export interface TaskTree {
  /** The top tasks to show, in the picked order */
  roots: Task[];
  /** Under a filter, the ids of the tasks to show; null when there is no filter */
  shown: ReadonlySet<string> | null;
  /** Tasks on show only for a subtask below them, which must be open */
  holders: ReadonlySet<string>;
}

/**
 * Sorts and filters tasks that have subtasks under them. A task that passes brings all its subtasks; a subtask
 * that passes brings the tasks above it. Sorting orders the top tasks only.
 */
export function sortAndFilterTree(
  roots: Task[],
  childrenOf: (id: string) => Task[],
  config: TaskFilterConfig,
  lookups: FilterLookups = {}
): TaskTree {
  const holders = new Set<string>();
  let shown: Set<string> | null = null;

  if (hasFilter(config)) {
    const kept = new Set<string>();
    const visit = (task: Task, under: boolean): boolean => {
      const passes = under || filterTasks([task], config, lookups).length > 0;
      let below = false;
      for (const child of childrenOf(task.id)) below = visit(child, passes) || below;
      if (passes || below) kept.add(task.id);
      if (!passes && below) holders.add(task.id);
      return passes || below;
    };
    for (const root of roots) visit(root, false);
    shown = kept;
  }

  const left = shown ? roots.filter((task) => shown.has(task.id)) : roots;
  return { roots: hasSort(config) ? sortTasks(left, config.sortBy, config.sortDirection) : left, shown, holders };
}

export function useFilteredTasks(tasks: Task[], config: TaskFilterConfig, lookups: FilterLookups = {}): Task[] {
  const { projectsById, taskTagsByTaskId, taggedIds } = lookups;

  return useMemo(
    () =>
      sortTasks(
        filterTasks(tasks, config, { projectsById, taskTagsByTaskId, taggedIds }),
        config.sortBy,
        config.sortDirection
      ),
    [tasks, config, projectsById, taskTagsByTaskId, taggedIds]
  );
}

export default useFilteredTasks;

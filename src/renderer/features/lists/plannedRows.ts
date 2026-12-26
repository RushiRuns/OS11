import type { Task } from '@shared/types/task.js';
import { toISODateOnly, isCalendarDate } from '@shared/utils/date.js';
import { nestedList, type NestedRow } from '../tasks/nestedList.js';

export type PlannedRow = NestedRow;

const dayOf = (task: Task): string | null =>
  isCalendarDate(task.due_date) ? toISODateOnly(task.due_date!) : null;

/** The day a task is shown on: its own, or for a subtask without one the day of the task above it */
export function shownPlannedDay(task: Task, tasksById: Record<string, Task>): string | null {
  const seen = new Set<string>();
  let cursor: Task | undefined = task;
  while (cursor && !seen.has(cursor.id)) {
    const day = dayOf(cursor);
    if (day) return day;
    seen.add(cursor.id);
    cursor = cursor.parent_task_id ? tasksById[cursor.parent_task_id] : undefined;
  }
  return null;
}

/** Subtasks with no day of their own under a task that has one: Planned shows them, so search reads them */
export function undatedSubtasks(tasksById: Record<string, Task> = {}): Task[] {
  return Object.values(tasksById).filter(
    (t) => t.is_trashed === 0 && t.parent_task_id && !dayOf(t) && shownPlannedDay(t, tasksById) !== null
  );
}

/**
 * The rows of one day or bucket: each task with the subtasks that belong under it, which are those with no
 * day of their own or the same day as the task. One with another day stands on that day. `count` takes in
 * the subtasks of a closed task too.
 */
export function plannedRows({
  taskIds,
  tasksById,
  childrenByParentId,
  isShown,
  isExpanded,
}: {
  taskIds: string[];
  tasksById: Record<string, Task>;
  childrenByParentId: ReadonlyMap<string, Task[]>;
  isShown: (task: Task, parent: Task | null) => boolean;
  isExpanded: (task: Task) => boolean;
}): { rows: PlannedRow[]; count: number } {
  const tasks = taskIds
    .map((id) => tasksById[id])
    .filter((t): t is Task => Boolean(t) && isShown(t, null));
  const list = nestedList(
    tasks,
    childrenByParentId,
    (sub, parent, top) => (!dayOf(sub) || dayOf(sub) === dayOf(top)) && isShown(sub, parent)
  );

  const rows: PlannedRow[] = [];
  let count = 0;
  for (const top of list.tops) {
    const block = list.block(top, isExpanded);
    rows.push(...block.rows);
    count += block.size;
  }
  return { rows, count };
}

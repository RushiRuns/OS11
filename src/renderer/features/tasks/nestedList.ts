import type { Task } from '@shared/types/task.js';

export interface NestedRow {
  task: Task;
  depth: number;
  hasSubtasks: boolean;
  isExpanded: boolean;
  subtaskCount: { completed: number; total: number };
}

/** The subtasks of every task, each list in its own order */
export function subtasksByParent(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.is_trashed !== 0 || !task.parent_task_id) continue;
    const list = map.get(task.parent_task_id) ?? [];
    list.push(task);
    map.set(task.parent_task_id, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.sort_order - b.sort_order);
  return map;
}

/**
 * A list of tasks with the subtasks that belong under each. A listed subtask that is drawn under another
 * listed task is not drawn on its own as well.
 */
export function nestedList(
  listed: Task[],
  childrenByParentId: ReadonlyMap<string, Task[]>,
  isUnder: (sub: Task, parent: Task, top: Task) => boolean
): {
  /** The listed tasks that stand on their own */
  tops: Task[];
  /** Every subtask drawn under them, open or closed away */
  below: Task[];
  /** A top task and the rows under it; `size` counts those of a closed task too */
  block: (top: Task, isExpanded: (task: Task) => boolean) => { rows: NestedRow[]; size: number };
} {
  const under = (task: Task, top: Task) =>
    (childrenByParentId.get(task.id) ?? []).filter((sub) => isUnder(sub, task, top));

  const nested = new Set<string>();
  const below: Task[] = [];
  const mark = (task: Task, top: Task) => {
    for (const sub of under(task, top)) {
      if (!nested.has(sub.id)) {
        nested.add(sub.id);
        below.push(sub);
      }
      mark(sub, top);
    }
  };
  for (const task of listed) mark(task, task);

  const block = (top: Task, isExpanded: (task: Task) => boolean) => {
    const rows: NestedRow[] = [];
    let size = 0;
    const add = (task: Task, depth: number, open: boolean) => {
      size += 1;
      const all = childrenByParentId.get(task.id) ?? [];
      const expanded = isExpanded(task);
      if (open) {
        rows.push({
          task,
          depth,
          hasSubtasks: all.length > 0,
          isExpanded: expanded,
          subtaskCount: { completed: all.filter((c) => c.is_completed === 1).length, total: all.length },
        });
      }
      for (const sub of under(task, top)) add(sub, depth + 1, open && expanded);
    };
    add(top, 0, true);
    return { rows, size };
  };

  return { tops: listed.filter((task) => !nested.has(task.id)), below, block };
}

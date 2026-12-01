import type { Task } from '@shared/types/index.js';

/**
 * How much of each project is done, in percent. Counts every task of the project that is not in
 * the trash, subtasks too, as the area screen does. A project with no tasks has no entry.
 */
export function projectProgress(tasks: Task[]): Record<string, number> {
  const counts = new Map<string, { done: number; total: number }>();

  for (const task of tasks) {
    if (!task.project_id || task.is_trashed !== 0) continue;
    const count = counts.get(task.project_id) ?? { done: 0, total: 0 };
    count.total++;
    if (task.is_completed === 1) count.done++;
    counts.set(task.project_id, count);
  }

  return Object.fromEntries(
    Array.from(counts, ([id, { done, total }]) => [id, Math.round((done / total) * 100)])
  );
}

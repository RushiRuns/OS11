import type { Task } from '@shared/types/task.js';

/**
 * Whether a task is in My Day today: it was added to it, or it is due today and
 * Settings > General says those show there too.
 */
export function isInMyDay(
  task: Pick<Task, 'my_day_date' | 'due_date'>,
  today: string,
  showDueToday: boolean | undefined
): boolean {
  return task.my_day_date === today || (Boolean(showDueToday) && task.due_date === today);
}

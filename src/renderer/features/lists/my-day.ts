import type { Task } from '@shared/types/task.js';
import { repeatMoment } from '@shared/utils/repeat-time.js';

/**
 * Whether a task is in My Day today: it was added to it, or it is due today and
 * Settings > General says those show there too. A repeating task with a time is
 * always there on its day, since the time says when it is wanted.
 */
export function isInMyDay(
  task: Pick<Task, 'my_day_date' | 'due_date'> &
    Partial<Pick<Task, 'recurrence_rule' | 'due_time' | 'all_day'>>,
  today: string,
  showDueToday: boolean | undefined
): boolean {
  if (task.my_day_date === today) return true;
  return task.due_date === today && (Boolean(showDueToday) || repeatMoment(task) !== null);
}

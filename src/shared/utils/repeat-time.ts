/**
 * A repeating task with a time stays out of the lists until that time on its due day, and reminds then.
 * The same rule as on the phone (SYNC.md, "Repeating tasks with a time").
 */

interface TimedTask {
  recurrence_rule?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  all_day?: number;
  is_completed?: number;
}

interface TreeTask extends TimedTask {
  id: string;
  parent_task_id?: string | null;
}

const RULE_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** When the task appears, in this computer's time zone. Null unless it repeats and has a day and a time. */
export function repeatMoment(task: TimedTask): number | null {
  if (!task.recurrence_rule || !task.due_date || !task.due_time || task.all_day === 1) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(task.due_date);
  const time = /^(\d{1,2}):(\d{2})/.exec(task.due_time);
  if (!day || !time) return null;
  return new Date(+day[1], +day[2] - 1, +day[3], +time[1], +time[2]).getTime();
}

export function isWaitingForRepeatTime(task: TimedTask, now = Date.now()): boolean {
  const moment = repeatMoment(task);
  return moment !== null && task.is_completed !== 1 && now < moment;
}

/** Whether the lists leave the task out for now: its own time has not come, or that of a task above it */
export function isHiddenUntilTime<T extends TreeTask>(
  task: T,
  tasksById: Record<string, T>,
  now = Date.now()
): boolean {
  const seen = new Set<string>();
  let current: T | undefined = task;
  while (current && !seen.has(current.id)) {
    if (isWaitingForRepeatTime(current, now)) return true;
    seen.add(current.id);
    current = current.parent_task_id ? tasksById[current.parent_task_id] : undefined;
  }
  return false;
}

/** Every task the lists show now */
export function shownTasks<T extends TreeTask>(tasksById: Record<string, T>, now = Date.now()): T[] {
  return Object.values(tasksById).filter((task) => !isHiddenUntilTime(task, tasksById, now));
}

/**
 * The first day for a repeating task that has a time but no date yet: today if the time is still ahead,
 * otherwise tomorrow, moved on to one of the rule's weekdays if it names some.
 */
export function firstRepeatDay(rule: string, time: string, now = new Date()): string {
  const [hours, minutes] = time.split(':').map(Number);
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (day.getTime() <= now.getTime()) day.setDate(day.getDate() + 1);

  const named = /BYDAY=([A-Z,]+)/.exec(rule)?.[1].split(',');
  if (named?.some((name) => RULE_DAYS.includes(name))) {
    while (!named.includes(RULE_DAYS[day.getDay()])) day.setDate(day.getDate() + 1);
  }

  const two = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

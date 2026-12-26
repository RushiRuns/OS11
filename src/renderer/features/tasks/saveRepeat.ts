import type { Task, UpdateTaskPayload } from '@shared/types/task.js';
import { firstRepeatDay, isWaitingForRepeatTime } from '@shared/utils/repeat-time.js';
import { calculateNextOccurrence } from '@shared/utils/recurrence.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { formatTime } from '../../components/TimeField/timeText.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';

/** What to change on a task when the Repeat window is saved */
export function repeatChanges(
  task: Task,
  rule: string | null,
  basis: 'fixed' | 'after_completion' | null,
  time: string | null,
  now = new Date()
): UpdateTaskPayload {
  const changes: UpdateTaskPayload = { id: task.id, recurrence_rule: rule, recurrence_basis: basis };
  if (!rule) return changes;

  if (time) {
    changes.due_time = time;
    changes.all_day = 0;
    // A time needs a day to fall on
    if (!task.due_date) {
      changes.due_date = firstRepeatDay(rule, time, now);
      changes.bucket = null;
    }
  } else if (task.due_time && task.all_day !== 1) {
    changes.due_time = null;
    changes.all_day = 1;
  }
  return changes;
}

function dayWords(day: string, now: Date): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (day === toISODateOnly(now)) return 'today';
  if (day === toISODateOnly(tomorrow)) return 'tomorrow';
  const [year, month, date] = day.split('-').map(Number);
  return `on ${new Date(year, month - 1, date).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })}`;
}

/**
 * What to change on a repeating task to leave out this one time: it stays open and moves to the next day of its rule,
 * the same way as on the phone. Null if the rule has no next day.
 */
export function skipChanges(task: Task, now = new Date()): UpdateTaskPayload | null {
  if (!task.recurrence_rule) return null;
  // Counted from the due date whatever the basis, because nothing was completed
  const next = calculateNextOccurrence(task.recurrence_rule, 'fixed', task.due_date, now);
  if (!next) return null;

  // The result is noon UTC of the day, so its UTC fields name that day
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${next.getUTCFullYear()}-${two(next.getUTCMonth() + 1)}-${two(next.getUTCDate())}`;
  const changes: UpdateTaskPayload = { id: task.id, due_date: day };
  if (task.my_day_date) changes.my_day_date = null;
  if (!task.due_date) changes.bucket = null;
  return changes;
}

/** Only an open repeating task with a next day has a time that can be left out */
export function canSkipOccurrence(task: Task): boolean {
  return task.is_completed !== 1 && skipChanges(task) !== null;
}

/** Skips this one time, and says when the task comes next */
export async function skipOccurrence(task: Task): Promise<void> {
  const now = new Date();
  const changes = skipChanges(task, now);
  if (!changes?.due_date) return;
  // The store changes only what it holds, and a view can have read the task by itself
  if (!useTaskStore.getState().tasksById[task.id]) {
    useTaskStore.setState((state) => ({ tasksById: { ...state.tasksById, [task.id]: task } }));
  }
  const before: UpdateTaskPayload = {
    id: task.id,
    due_date: task.due_date ?? null,
    my_day_date: task.my_day_date ?? null,
    bucket: task.bucket ?? null,
  };
  await useTaskStore.getState().updateTask(changes);

  useUndoRedoStore.getState().pushAction({
    description: `Skipped. The next one is ${dayWords(changes.due_date, now)}`,
    showToast: true,
    undoFn: async () => {
      await useTaskStore.getState().updateTask(before);
    },
    redoFn: async () => {
      await useTaskStore.getState().updateTask(changes);
    },
  });
}

/** Saves the repeat, and says where the task went if it is now waiting for its time */
export async function saveRepeat(
  task: Task,
  rule: string | null,
  basis: 'fixed' | 'after_completion' | null,
  time: string | null
): Promise<void> {
  const changes = repeatChanges(task, rule, basis, time);
  const before: UpdateTaskPayload = {
    id: task.id,
    recurrence_rule: task.recurrence_rule ?? null,
    recurrence_basis: task.recurrence_basis ?? null,
    due_date: task.due_date ?? null,
    due_time: task.due_time ?? null,
    all_day: task.all_day,
    bucket: task.bucket ?? null,
  };
  const after = { ...task, ...changes };
  const { updateTask } = useTaskStore.getState();
  await updateTask(changes);

  if (time && after.due_date && isWaitingForRepeatTime(after)) {
    useUndoRedoStore.getState().pushAction({
      description: `Hidden until ${formatTime(time)} ${dayWords(after.due_date, new Date())}`,
      showToast: true,
      undoFn: async () => {
        await useTaskStore.getState().updateTask(before);
      },
      redoFn: async () => {
        await useTaskStore.getState().updateTask(changes);
      },
    });
  }
}

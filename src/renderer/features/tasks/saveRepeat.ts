import type { Task, UpdateTaskPayload } from '@shared/types/task.js';
import { firstRepeatDay, isWaitingForRepeatTime } from '@shared/utils/repeat-time.js';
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

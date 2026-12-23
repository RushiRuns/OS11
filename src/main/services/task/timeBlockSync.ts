import type { TaskRepository } from '../../repositories/TaskRepository.js';
import { blockFromDue, blockMatchesDue, dueFromBlock } from '../../domain/timeBlock.js';
import { toISODateOnly } from '../../../shared/utils/date.js';
import type { Task } from '@shared/types/index.js';

/**
 * Keeps the Planned calendar and the My Day scheduler describing the same slot.
 *
 * The calendar keeps a slot as due_date + due_time + estimated_minutes. The scheduler keeps it as
 * my_day_date + scheduled_start_min + scheduled_duration_min, and only for today. These functions
 * copy one into the other, and write straight to the repository so they never trigger each other.
 *
 * A due date is a deadline, so the scheduler never creates or changes one: it only mirrors the
 * time of a task that is already due today.
 */

function getOrThrow(repo: TaskRepository, id: string): Task {
  const task = repo.getById(id);
  if (!task) throw new Error(`Task not found: ${id}`);
  return task;
}

/** A subtask cannot be given a block, and a finished or trashed task has no slot to keep */
function cannotHoldBlock(task: Task): boolean {
  return task.is_trashed === 1 || task.is_completed === 1 || Boolean(task.parent_task_id);
}

/**
 * Calendar -> scheduler. Call after a task's date, time or length changed; `before` is the task as
 * it was. A task due today with a time is put in My Day with a block. A task that no longer has a
 * slot today loses the block, but only if that block was the copy of its old slot.
 */
export function mirrorDueIntoBlock(
  repo: TaskRepository,
  id: string,
  before: Task | null,
  today: string = toISODateOnly()
): Task {
  const task = getOrThrow(repo, id);
  if (cannotHoldBlock(task)) return task;

  const block = blockFromDue(task, today);
  if (block) {
    if (task.my_day_date !== today) repo.addToMyDay(id, today);
    if (task.scheduled_start_min !== block.start || task.scheduled_duration_min !== block.duration) {
      repo.setTimeBlock(id, block.start, block.duration);
    }
  } else if (before && blockMatchesDue(before, today) && typeof task.scheduled_start_min === 'number') {
    repo.clearTimeBlock(id);
  }
  return getOrThrow(repo, id);
}

/**
 * Scheduler -> calendar. Call after a block was placed, moved or resized. A task due today takes
 * the block's time and length. A task with another date, or none, is left alone.
 */
export function mirrorBlockIntoDue(repo: TaskRepository, id: string, today: string = toISODateOnly()): Task {
  const task = getOrThrow(repo, id);
  if (!task.due_date || task.due_date.slice(0, 10) !== today) return task;
  if (typeof task.scheduled_start_min !== 'number' || typeof task.scheduled_duration_min !== 'number') {
    return task;
  }

  const slot = dueFromBlock(task.scheduled_start_min, task.scheduled_duration_min);
  const unchanged =
    task.due_time === slot.due_time && !task.all_day && task.estimated_minutes === slot.estimated_minutes;
  if (unchanged) return task;

  repo.update(id, { due_time: slot.due_time, all_day: 0, estimated_minutes: slot.estimated_minutes });
  return getOrThrow(repo, id);
}

/**
 * Scheduler -> calendar, for a block taken off the scheduler. If the block was the copy of the
 * task's slot today, the task keeps its day and loses the time, so the calendar does not put the
 * block straight back. `before` is the task as it was, with its block.
 */
export function mirrorClearedBlockIntoDue(
  repo: TaskRepository,
  id: string,
  before: Task,
  today: string = toISODateOnly()
): Task {
  const task = getOrThrow(repo, id);
  if (!blockMatchesDue(before, today)) return task;
  if (!task.due_time && task.all_day) return task;

  repo.update(id, { due_time: null, all_day: 1 });
  return getOrThrow(repo, id);
}

/**
 * Start of day: tasks planned on the calendar for today get their block and their place in My Day,
 * because the rollover has just cleared the blocks of earlier days. Returns how many were placed.
 */
export function placeTodaysCalendarTasks(repo: TaskRepository, today: string = toISODateOnly()): number {
  let placed = 0;
  for (const task of repo.getAll()) {
    if (cannotHoldBlock(task)) continue;
    if (!blockFromDue(task, today) || typeof task.scheduled_start_min === 'number') continue;
    mirrorDueIntoBlock(repo, task.id, null, today);
    placed += 1;
  }
  return placed;
}

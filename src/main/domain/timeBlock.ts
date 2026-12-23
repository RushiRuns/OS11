import { ValidationError } from './task-validation.js';

export interface TimeBlockCandidate {
  start: number;
  duration: number;
}

export interface ExistingTimeBlock {
  id: string;
  start: number;
  duration: number;
}

/**
 * Validates scheduling parameters for a task time block.
 * - startMin: 0..1439, must be multiple of 15
 * - durationMin: 15..480, must be multiple of 15
 * - Invariant: startMin + durationMin <= 1440 (cannot cross midnight)
 */
export function validateTimeBlock(startMin: number, durationMin: number): void {
  if (typeof startMin !== 'number' || !Number.isInteger(startMin)) {
    throw new ValidationError('Scheduled start must be an integer minute value.');
  }

  if (typeof durationMin !== 'number' || !Number.isInteger(durationMin)) {
    throw new ValidationError('Scheduled duration must be an integer minute value.');
  }

  if (startMin < 0 || startMin >= 1440) {
    throw new ValidationError(`Scheduled start must be between 0 and 1439, got: ${startMin}`);
  }

  if (startMin % 15 !== 0) {
    throw new ValidationError(`Scheduled start must be a multiple of 15 minutes, got: ${startMin}`);
  }

  if (durationMin < 15 || durationMin > 480) {
    throw new ValidationError(`Scheduled duration must be between 15 and 480 minutes, got: ${durationMin}`);
  }

  if (durationMin % 15 !== 0) {
    throw new ValidationError(`Scheduled duration must be a multiple of 15 minutes, got: ${durationMin}`);
  }

  if (startMin + durationMin > 1440) {
    throw new ValidationError(
      `Scheduled time block cannot cross midnight (start ${startMin} + duration ${durationMin} = ${startMin + durationMin} > 1440).`
    );
  }
}

/** What the Planned calendar stores for a task's slot: a day, a clock time and a length. */
export interface DueFields {
  due_date?: string | null;
  due_time?: string | null;
  all_day?: number | boolean | null;
  estimated_minutes?: number | null;
}

/** What the My Day scheduler stores for the same slot. */
export interface BlockFields {
  scheduled_start_min?: number | null;
  scheduled_duration_min?: number | null;
}

const BLOCK_STEP = 15;
const DEFAULT_BLOCK_MINUTES = 30;
const MAX_BLOCK_MINUTES = 480;

/** "14:30" -> 870, or null when it is not a clock time */
export function clockToMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** 870 -> "14:30" */
export function minutesToClock(minutes: number): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/**
 * The scheduler block a calendar slot stands for, or null when the task has no slot today:
 * only a task due today, with a clock time and not all-day, has one. The scheduler works in
 * 15-minute steps and cannot cross midnight, so the start is rounded down to the step, the
 * length to the nearest step (15 to 480, 30 when there is no estimate) and a block that would
 * run past midnight is cut short.
 */
export function blockFromDue(task: DueFields, today: string): TimeBlockCandidate | null {
  if (!task.due_date || task.due_date.slice(0, 10) !== today) return null;
  if (task.all_day || !task.due_time) return null;
  const at = clockToMinutes(task.due_time);
  if (at === null) return null;

  const start = Math.floor(at / BLOCK_STEP) * BLOCK_STEP;
  const wanted = Math.round((task.estimated_minutes || DEFAULT_BLOCK_MINUTES) / BLOCK_STEP) * BLOCK_STEP;
  const duration = Math.min(MAX_BLOCK_MINUTES, Math.max(BLOCK_STEP, wanted), 1440 - start);
  return { start, duration };
}

/** The calendar slot a scheduler block stands for: the clock time and length to store. */
export function dueFromBlock(start: number, duration: number): { due_time: string; estimated_minutes: number } {
  return { due_time: minutesToClock(start), estimated_minutes: duration };
}

/** True when the task's scheduler block is the one its calendar slot asks for */
export function blockMatchesDue(task: DueFields & BlockFields, today: string): boolean {
  if (typeof task.scheduled_start_min !== 'number') return false;
  return blockFromDue(task, today)?.start === task.scheduled_start_min;
}

/**
 * Authoritative check for interval overlap using half-open intervals [start, start + duration).
 * Returns true if candidate overlaps any existing block (excluding ignoreId).
 */
export function findOverlap(
  blocks: ExistingTimeBlock[],
  candidate: TimeBlockCandidate,
  ignoreId?: string
): boolean {
  const candStart = candidate.start;
  const candEnd = candidate.start + candidate.duration;

  for (const block of blocks) {
    if (ignoreId && block.id === ignoreId) continue;
    const blockStart = block.start;
    const blockEnd = block.start + block.duration;

    // Half-open interval overlap check
    if (Math.max(blockStart, candStart) < Math.min(blockEnd, candEnd)) {
      return true;
    }
  }

  return false;
}

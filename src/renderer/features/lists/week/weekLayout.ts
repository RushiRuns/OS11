import { format, parseISO } from 'date-fns';
import type { Task } from '@shared/types/task.js';
import { addDaysISO, isCalendarDate, toISODateOnly } from '@shared/utils/date.js';
import { formatTime } from '../../../components/TimeField/timeText.js';

export const DAY_MINUTES = 24 * 60;
/** How long a task with no estimate is drawn */
export const DEFAULT_MINUTES = 30;
export const MIN_MINUTES = 15;
export const MAX_MINUTES = 8 * 60;
/** Moving and resizing step */
export const DRAG_STEP = 15;
/** A click on an empty slot lands on the half hour above it */
export const CLICK_STEP = 30;

/** A day, and the minutes after midnight; `null` is a task with a date but no time */
export interface Slot {
  date: string;
  start: number | null;
}

/** The Monday of the week that holds `date` */
export function weekStartOf(date: string): string {
  const day = parseISO(date).getDay();
  return addDaysISO(date, -((day + 6) % 7));
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
}

/** "21 – 27 December", "28 Dec – 3 Jan 2027". The year is left out when it is this one. */
export function rangeLabel(weekStart: string, today: string): string {
  const first = parseISO(weekStart);
  const last = parseISO(addDaysISO(weekStart, 6));
  const year = last.getFullYear() === parseISO(today).getFullYear() ? '' : ` ${last.getFullYear()}`;
  if (first.getMonth() === last.getMonth()) {
    return `${format(first, 'd')} – ${format(last, 'd MMMM')}${year}`;
  }
  return `${format(first, 'd MMM')} – ${format(last, 'd MMM')}${year}`;
}

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeOf(minutes: number): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function clockLabel(minutes: number): string {
  return formatTime(timeOf(minutes % DAY_MINUTES));
}

/** "1:00 – 1:45 PM", or "10:30 AM – 12 PM" across noon */
export function timeRange(start: number, end: number): string {
  const from = clockLabel(start);
  const to = clockLabel(end);
  return from.slice(-2) === to.slice(-2)
    ? `${from.slice(0, -3)} – ${to}`
    : `${from} – ${to.replace(':00', '')}`;
}

/** The same rule the task row uses to decide whether to show a time */
export function startOf(task: Task): number | null {
  return task.due_time && task.all_day !== 1 ? minutesOf(task.due_time) : null;
}

export function clampMinutes(minutes: number): number {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, minutes));
}

export function lengthOf(task: Task): number {
  return clampMinutes(task.estimated_minutes || DEFAULT_MINUTES);
}

/** The day a task is due, or null when it has none that is a real day */
export function dayOf(task: Task): string | null {
  return isCalendarDate(task.due_date) ? toISODateOnly(task.due_date as string) : null;
}

export function groupByDay(tasks: Task[]): Map<string, Task[]> {
  const days = new Map<string, Task[]>();
  for (const task of tasks) {
    const day = dayOf(task);
    if (day === null) continue;
    const list = days.get(day);
    if (list) list.push(task);
    else days.set(day, [task]);
  }
  return days;
}

/** Where a dragged block starts, kept on the step and inside the day */
export function dropStart(minute: number, length: number): number {
  const snapped = Math.round(minute / DRAG_STEP) * DRAG_STEP;
  return Math.min(DAY_MINUTES - Math.min(length, DAY_MINUTES), Math.max(0, snapped));
}

/** The length of a block whose lower edge was dragged to `minute` */
export function resizedLength(start: number, minute: number): number {
  const snapped = Math.round((minute - start) / DRAG_STEP) * DRAG_STEP;
  return clampMinutes(Math.min(snapped, DAY_MINUTES - start));
}

export function slotAt(minute: number): number {
  const slot = Math.floor(minute / CLICK_STEP) * CLICK_STEP;
  return Math.min(DAY_MINUTES - CLICK_STEP, Math.max(0, slot));
}

export interface Placed<T> {
  item: T;
  start: number;
  length: number;
  /** Which of `columns` side-by-side columns the block takes */
  column: number;
  columns: number;
}

/** Blocks that overlap share their day's width */
export function placeBlocks<T>(items: { item: T; start: number; length: number }[]): Placed<T>[] {
  const sorted = [...items]
    .sort((a, b) => a.start - b.start || b.length - a.length)
    .map((entry) => ({ ...entry, column: 0, columns: 1 }));

  let cluster: typeof sorted = [];
  let clusterEnd = 0;

  const flush = (): void => {
    const columnEnds: number[] = [];
    for (const block of cluster) {
      let column = columnEnds.findIndex((end) => end <= block.start);
      if (column < 0) column = columnEnds.length;
      columnEnds[column] = block.start + Math.max(block.length, MIN_MINUTES);
      block.column = column;
    }
    for (const block of cluster) block.columns = columnEnds.length;
    cluster = [];
  };

  for (const block of sorted) {
    if (cluster.length > 0 && block.start >= clusterEnd) flush();
    cluster.push(block);
    clusterEnd = Math.max(clusterEnd, block.start + Math.max(block.length, MIN_MINUTES));
  }
  flush();
  return sorted;
}

/** Open tasks dated before today that the shown week does not already hold, oldest first */
export function overdueOutside(tasks: Task[], today: string, days: string[]): Task[] {
  return tasks
    .filter((task) => {
      const day = dayOf(task);
      return task.is_completed !== 1 && day !== null && day < today && !days.includes(day);
    })
    .sort(
      (a, b) =>
        (dayOf(a) as string).localeCompare(dayOf(b) as string) ||
        (startOf(a) ?? 0) - (startOf(b) ?? 0)
    );
}

/**
 * When a task added at a slot is due, after reading its words. A typed day or time replaces the
 * slot's. The parser gives today's date to a time typed alone, so today counts as a typed day
 * only when the words say so.
 */
export function quickAddSlot(
  slot: Slot,
  words: { dueDate: string | null; dueTime: string | null },
  typed: string,
  today: string
): Slot {
  const namesDay =
    words.dueDate !== null && (words.dueDate !== today || /\b(today|tonight)\b/i.test(typed));
  return {
    date: namesDay ? (words.dueDate as string) : slot.date,
    start: words.dueTime ? minutesOf(words.dueTime) : slot.start,
  };
}

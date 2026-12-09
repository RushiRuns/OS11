import * as chrono from 'chrono-node';
import { toISODateOnly } from '@shared/utils/date.js';

export interface TypedDate {
  /** The words that were read, and where they start in the title */
  words: string;
  start: number;
  /** The title without them */
  title: string;
  /** YYYY-MM-DD */
  dueDate: string;
  /** HH:MM:00, when a time was typed */
  dueTime: string | null;
}

/**
 * Reads a date typed at the end of a title, such as "tmrw 3pm", "fri", "in 3d" or "15 nov".
 * Words the title had before the edit are left alone.
 */
export function readTypedDate(title: string, oldTitle: string, now: Date = new Date()): TypedDate | null {
  const found = chrono.parse(title, now, { forwardDate: true }).pop();
  if (!found || found.text.toLowerCase() === 'now') return null;
  if (!/^[\s.!]*$/.test(title.slice(found.index + found.text.length))) return null;

  const escaped = found.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`\\b${escaped}\\b`, 'i').test(oldTitle)) return null;

  // A month alone is not a day to set
  const start = found.start;
  if (!(start.isCertain('day') || start.isCertain('weekday') || start.isCertain('hour'))) return null;

  const rest = title
    .slice(0, found.index)
    .trimEnd()
    .replace(/\s+(by|due|on|at)$/i, '');
  if (!rest) return null;

  const date = start.date();
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    words: found.text,
    start: found.index,
    title: rest,
    dueDate: toISODateOnly(date),
    dueTime: start.isCertain('hour') ? `${two(date.getHours())}:${two(date.getMinutes())}:00` : null,
  };
}

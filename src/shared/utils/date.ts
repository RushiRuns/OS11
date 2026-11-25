import {
  format,
  isToday,
  isTomorrow,
  isYesterday,
  isBefore,
  startOfDay,
  parseISO,
  isValid,
  startOfWeek,
  endOfWeek,
  addDays,
  addWeeks,
} from 'date-fns';

export function toISODate(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function toISODateOnly(date: Date | string = new Date()): string {
  if (typeof date === 'string') {
    if (date.includes('T') || date.includes('Z')) {
      const parsed = parseISO(date);
      if (isValid(parsed)) {
        return format(parsed, 'yyyy-MM-dd');
      }
      return date.split('T')[0];
    }
    return date;
  }
  return format(date, 'yyyy-MM-dd');
}

/** How SQLite's `datetime('now')` writes a moment: in UTC, without saying so. */
const SQLITE_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/** Reads a stored timestamp, whether the app or SQLite wrote it. Check the result with `isValid`. */
export function parseStoredTimestamp(timestamp: string): Date {
  return parseISO(
    SQLITE_UTC_TIMESTAMP.test(timestamp) ? `${timestamp.replace(' ', 'T')}Z` : timestamp
  );
}

/**
 * The local calendar day on which a stored timestamp happened, `YYYY-MM-DD`. Timestamps are kept in UTC, so their
 * first ten characters are the UTC day: east of UTC that is still the previous day just after local midnight.
 * A plain `YYYY-MM-DD` is already a day, and anything that cannot be read comes back as its first ten characters.
 */
export function localDayOfTimestamp(timestamp: string): string {
  const parsed = parseStoredTimestamp(timestamp);
  return isValid(parsed) ? format(parsed, 'yyyy-MM-dd') : timestamp.slice(0, 10);
}

export function toISODateTime(date: Date = new Date()): string {
  return date.toISOString();
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = parseISO(toISODateOnly(dateStr));
  return format(addDays(d, days), 'yyyy-MM-dd');
}

export function getStartOfWeek(date: Date | string): Date {
  const d = typeof date === 'string' ? parseISO(toISODateOnly(date)) : date;
  return startOfWeek(d, { weekStartsOn: 1 });
}

export function getEndOfWeek(date: Date | string): Date {
  const d = typeof date === 'string' ? parseISO(toISODateOnly(date)) : date;
  return endOfWeek(d, { weekStartsOn: 1 });
}

export function getNextWeekRange(date: Date | string): { startISO: string; endISO: string } {
  const d = typeof date === 'string' ? parseISO(toISODateOnly(date)) : date;
  const nextWeekStart = startOfWeek(addWeeks(d, 1), { weekStartsOn: 1 });
  const nextWeekEnd = endOfWeek(addWeeks(d, 1), { weekStartsOn: 1 });
  return {
    startISO: format(nextWeekStart, 'yyyy-MM-dd'),
    endISO: format(nextWeekEnd, 'yyyy-MM-dd'),
  };
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * True when the value, cut down to its date part, is a real calendar day written `YYYY-MM-DD`.
 * Words like "someday", numbers like "20261117", and impossible days like "2026-02-30" are not.
 */
export function isCalendarDate(value: string | null | undefined): boolean {
  if (!value) return false;
  const dateOnly = toISODateOnly(value);
  return DATE_ONLY_PATTERN.test(dateOnly) && isValid(parseISO(dateOnly));
}

export function formatMonthLabel(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(toISODateOnly(date)) : date;
  // A bad value must not take the whole screen down: show what we were given instead.
  if (!isValid(d)) return typeof date === 'string' ? date : '';
  const now = new Date();
  if (d.getFullYear() === now.getFullYear()) {
    return format(d, 'MMMM');
  }
  return format(d, 'MMMM yyyy');
}

export function formatForDisplay(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const date = parseISO(isoString);
  if (!isValid(date)) return isoString;

  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  if (isYesterday(date)) return 'Yesterday';

  const now = new Date();
  if (date.getFullYear() === now.getFullYear()) {
    return format(date, 'EEE, MMM d');
  }
  return format(date, 'MMM d, yyyy');
}

export function formatOverdueLabel(isoString: string): string {
  const date = parseISO(isoString);
  if (!isValid(date)) return `Overdue · ${isoString}`;
  const now = new Date();
  const dateLabel =
    date.getFullYear() === now.getFullYear() ? format(date, 'MMM d') : format(date, 'MMM d, yyyy');
  return `Overdue · ${dateLabel}`;
}

export function isOverdue(dueDateISO: string | null | undefined): boolean {
  if (!dueDateISO) return false;
  const date = parseISO(dueDateISO);
  if (!isValid(date)) return false;

  // If input contains time (contains 'T' or ':'), compare against current timestamp
  if (dueDateISO.includes('T') || dueDateISO.includes(':')) {
    return isBefore(date, new Date());
  }

  // Otherwise, it's a date-only (YYYY-MM-DD), overdue if before start of today
  return isBefore(startOfDay(date), startOfDay(new Date()));
}

export function getEffectiveToday(dayStartsAt = '08:00', now = new Date()): string {
  const [startHour, startMin] = dayStartsAt.split(':').map(Number);
  const currentHour = now.getHours();
  const currentMin = now.getMinutes();
  const currentMinutes = currentHour * 60 + currentMin;
  const cutoffMinutes = (startHour || 0) * 60 + (startMin || 0);

  if (currentMinutes < cutoffMinutes) {
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    return toISODateOnly(yesterday);
  }
  return toISODateOnly(now);
}


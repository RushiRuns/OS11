import { rrulestr } from 'rrule';

export function isValidRRule(str: string): boolean {
  if (!str || typeof str !== 'string' || str.trim().length === 0) {
    return false;
  }
  try {
    rrulestr(str);
    return true;
  } catch {
    return false;
  }
}

export function nextOccurrence(rruleString: string, fromDate: Date = new Date()): Date | null {
  try {
    const rule = rrulestr(rruleString, { dtstart: fromDate });
    return rule.after(fromDate);
  } catch {
    return null;
  }
}

export function humanReadableRRule(str: string): string {
  try {
    const rule = rrulestr(str);
    return rule.toText();
  } catch {
    return str;
  }
}

export function expandOccurrences(str: string, from: Date, to: Date): Date[] {
  try {
    const rule = rrulestr(str, { dtstart: from });
    return rule.between(from, to, true);
  } catch {
    return [];
  }
}

export interface BuildCustomRRuleOptions {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  daysOfWeek?: string[];
}

export function buildCustomRRule(options: BuildCustomRRuleOptions): string {
  const parts: string[] = [`FREQ=${options.frequency}`];
  if (options.interval > 1) {
    parts.push(`INTERVAL=${options.interval}`);
  }
  if (options.frequency === 'WEEKLY' && options.daysOfWeek && options.daysOfWeek.length > 0) {
    parts.push(`BYDAY=${options.daysOfWeek.join(',')}`);
  }
  return `RRULE:${parts.join(';')}`;
}

/**
 * rrule does its arithmetic on a Date's UTC fields. A calendar day goes in as noon UTC of that day, so that
 * `toISOString()` of a result names the right day in every time zone.
 */
function ruleDay(year: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, 12));
}

/**
 * The next due date of a recurring task, as noon UTC of that day.
 *
 * Counted on calendar days only, the same way as on the phone (SYNC.md, "Recurring tasks"): from the due date for the
 * `fixed` basis, and from the local day of `completionDate` for `after_completion` or when there is no due date.
 */
export function calculateNextOccurrence(
  ruleStr: string,
  basis: 'fixed' | 'after_completion' | null | undefined,
  dueDateStr?: string | null,
  completionDate: Date = new Date()
): Date | null {
  if (!isValidRRule(ruleStr)) return null;

  try {
    const completionDay = ruleDay(
      completionDate.getFullYear(),
      completionDate.getMonth(),
      completionDate.getDate()
    );

    let baseDate = completionDay;
    if (basis !== 'after_completion' && dueDateStr) {
      // Take the written day, without reading it in any time zone
      const parts = dueDateStr.split('T')[0].split('-');
      baseDate =
        parts.length === 3
          ? ruleDay(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
          : new Date(dueDateStr);
    }

    const rule = rrulestr(ruleStr, { dtstart: baseDate });
    return rule.after(baseDate);
  } catch {
    return null;
  }
}

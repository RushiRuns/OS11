import { describe, it, expect } from 'vitest';
import { formatDueLabel, daysLate, lateLevel } from '../../src/renderer/features/tasks/due-label.js';

describe('formatDueLabel', () => {
  const fixedNow = new Date(2026, 9, 11, 15, 0, 0); // Oct 11, 2026 at 15:00 (3:00 PM)

  it('returns null when dueDate is missing or invalid', () => {
    expect(formatDueLabel(null, null, 0, fixedNow)).toBeNull();
    expect(formatDueLabel(undefined, undefined, 0, fixedNow)).toBeNull();
    expect(formatDueLabel('', null, 0, fixedNow)).toBeNull();
    expect(formatDueLabel('invalid-date', null, 0, fixedNow)).toBeNull();
  });

  it('formats Today, Tomorrow, and Yesterday without time', () => {
    const today = formatDueLabel('2026-10-11', null, 0, fixedNow);
    expect(today).toEqual({ label: 'Today', isOverdue: false });

    const tomorrow = formatDueLabel('2026-10-12', null, 0, fixedNow);
    expect(tomorrow).toEqual({ label: 'Tomorrow', isOverdue: false });

    const yesterday = formatDueLabel('2026-10-10', null, 0, fixedNow);
    expect(yesterday).toEqual({ label: 'Yesterday', isOverdue: true });
  });

  it('formats dates in current year as "d MMM"', () => {
    const result = formatDueLabel('2026-10-09', null, 0, fixedNow);
    expect(result).toEqual({ label: '9 Oct', isOverdue: true });

    const future = formatDueLabel('2026-11-05', null, 0, fixedNow);
    expect(future).toEqual({ label: '5 Nov', isOverdue: false });
  });

  it('formats dates in other years as "d MMM yyyy"', () => {
    const nextYear = formatDueLabel('2027-10-09', null, 0, fixedNow);
    expect(nextYear).toEqual({ label: '9 Oct 2027', isOverdue: false });

    const pastYear = formatDueLabel('2025-05-20', null, 0, fixedNow);
    expect(pastYear).toEqual({ label: '20 May 2025', isOverdue: true });
  });

  it('formats time with 12-hour AM/PM format when provided', () => {
    const afternoon = formatDueLabel('2026-10-11', '17:00', 0, fixedNow);
    expect(afternoon).toEqual({ label: 'Today, 5:00 PM', isOverdue: false });

    const morning = formatDueLabel('2026-10-12', '09:30', 0, fixedNow);
    expect(morning).toEqual({ label: 'Tomorrow, 9:30 AM', isOverdue: false });

    const midnight = formatDueLabel('2026-10-13', '00:00', 0, fixedNow);
    expect(midnight).toEqual({ label: '13 Oct, 12:00 AM', isOverdue: false });

    const noon = formatDueLabel('2026-10-13', '12:00', 0, fixedNow);
    expect(noon).toEqual({ label: '13 Oct, 12:00 PM', isOverdue: false });
  });

  it('evaluates overdue correctly with time on the same day', () => {
    // fixedNow is 15:00 (3:00 PM)
    const earlier = formatDueLabel('2026-10-11', '14:00', 0, fixedNow);
    expect(earlier).toEqual({ label: 'Today, 2:00 PM', isOverdue: true });

    const later = formatDueLabel('2026-10-11', '16:00', 0, fixedNow);
    expect(later).toEqual({ label: 'Today, 4:00 PM', isOverdue: false });
  });

  it('ignores time when allDay is 1', () => {
    const allDayTask = formatDueLabel('2026-10-11', '14:00', 1, fixedNow);
    expect(allDayTask).toEqual({ label: 'Today', isOverdue: false });
  });

  it('handles embedded ISO time when dueTime is not explicitly given', () => {
    const isoTask = formatDueLabel('2026-10-11T17:00:00', null, 0, fixedNow);
    expect(isoTask).toEqual({ label: 'Today, 5:00 PM', isOverdue: false });
  });

  it('handles leap years correctly', () => {
    const leapNow = new Date(2028, 1, 28, 12, 0, 0); // Feb 28, 2028
    const leapDay = formatDueLabel('2028-02-29', null, 0, leapNow);
    expect(leapDay).toEqual({ label: 'Tomorrow', isOverdue: false });
  });
});

describe('daysLate and lateLevel', () => {
  const now = new Date(2026, 11, 22, 15, 0, 0); // 22 Dec 2026, 3 PM

  it('counts whole local days after the due day', () => {
    expect(daysLate('2026-12-21', now)).toBe(1);
    expect(daysLate('2026-12-19', now)).toBe(3);
    expect(daysLate('2026-12-17', now)).toBe(5);
  });

  it('is 0 for today, later days, no date and a date it cannot read', () => {
    expect(daysLate('2026-12-22', now)).toBe(0);
    expect(daysLate('2026-12-25', now)).toBe(0);
    expect(daysLate(null, now)).toBe(0);
    expect(daysLate('someday', now)).toBe(0);
  });

  it('ignores the time of day and crosses month and year ends', () => {
    expect(daysLate('2026-12-22T01:00:00', now)).toBe(0);
    expect(daysLate('2026-11-30', now)).toBe(22);
    expect(daysLate('2025-12-22', now)).toBe(365);
  });

  it('keeps counting across a daylight-saving change', () => {
    const march = new Date(2026, 2, 10, 12, 0, 0);
    expect(daysLate('2026-03-05', march)).toBe(5);
  });

  it('draws 1 day quietly, 2 to 4 amber and 5 or more red', () => {
    expect([0, 1, 2, 4, 5, 30].map(lateLevel)).toEqual([0, 1, 2, 2, 3, 3]);
  });
});

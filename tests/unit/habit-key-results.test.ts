import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { habitWeek, habitSummary } from '../../src/renderer/features/goals/HabitWeek.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const quarter = {
  period_kind: 'quarter' as const,
  period_start: '2026-10-01',
  period_end: '2026-12-31',
};

describe('A habit’s week', () => {
  it('runs Monday to Sunday, also across a month', () => {
    const week = habitWeek('2026-12-02');
    expect(week.map((d) => d.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(week[0]).toMatchObject({ short: 'Mon', dayOfMonth: 30 });
  });

  it('keeps a Sunday in the week that is ending', () => {
    expect(habitWeek('2026-12-06')[0].date).toBe('2026-11-30');
  });

  it('counts the days of this quarter, or of the period', () => {
    expect(habitSummary(1, 8, quarter, '2026-11-18')).toBe('1 week streak · 8 days this quarter');
    expect(habitSummary(0, 1, quarter, '2026-11-18')).toBe('1 day this quarter');
    expect(habitSummary(0, 8, quarter, '2027-02-01')).toBe('8 days in this period');
    expect(habitSummary(2, 8, { ...quarter, period_kind: 'custom' }, '2026-11-18')).toBe(
      '2 week streak · 8 days in this period'
    );
  });

  it('shows in an opened habit row', () => {
    expect(read('features/goals/KeyResultRow.tsx')).toContain('<HabitWeek');
  });

  it('only uses names that tokens.css defines', () => {
    const tokens = read('styles/tokens.css');
    const used = [...read('features/goals/HabitWeek.module.css').matchAll(/var\((--[a-z0-9-]+)/g)];
    expect(used.map((m) => m[1]).filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});

describe('A wrong value', () => {
  it('switches the button off', () => {
    expect(read('features/goals/KeyResultModal.tsx')).toContain(
      'disabled={isSaving || !title.trim() || numbersMatch || daysWrong}'
    );
  });
});

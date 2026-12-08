import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { toAlerts, snoozeTime, alertTime } from '../../src/renderer/features/notifications/NotificationCenter.js';
import type { NotificationHistoryItem } from '../../src/shared/types/NotificationHistoryItem.js';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const folder = 'src/renderer/features/notifications';

const alert = (
  id: string,
  type: NotificationHistoryItem['type'],
  title: string,
  hour: number,
  day = 8
): NotificationHistoryItem => ({
  id,
  type,
  title,
  body: 'body',
  task_id: 'task-1',
  created_at: new Date(2026, 11, day, hour).toISOString(),
});

describe('Notifications panel (plan 47)', () => {
  it("puts one day's focus alerts into one row and counts the intervals", () => {
    const rows = toAlerts([
      alert('a', 'pomodoro', 'Focus Mode Activated 🍅', 9),
      alert('b', 'pomodoro', 'Interval Completed! 🍅', 10),
      alert('c', 'reminder', 'Call the bank', 11),
      alert('d', 'pomodoro', 'Interval Completed!', 9, 7),
    ]);

    expect(rows.map((row) => row.title)).toEqual([
      'Call the bank',
      '2 focus session updates',
      'Interval Completed!',
    ]);
    expect(rows[1].body).toBe('1 interval completed');
    expect(rows[1].items).toHaveLength(2);
    expect(rows[1].taskId).toBeNull();
    expect(rows[0].taskId).toBe('task-1');
  });

  it('keeps an emoji you typed in a task title, and tells a follow-up apart', () => {
    const rows = toAlerts([
      alert('a', 'reminder', 'Water the plants 🌱', 9),
      alert('b', 'reminder', 'Waiting For: Airline support', 8),
    ]);
    expect(rows[0].title).toBe('Water the plants 🌱');
    expect(rows[0].icon).toBe('reminder');
    expect(rows[1].icon).toBe('waiting');
  });

  it('snoozes by the same three choices as the Windows notification', () => {
    const from = new Date(2026, 11, 31, 23, 50);
    expect(snoozeTime('15m', from)).toEqual(new Date(2027, 0, 1, 0, 5));
    expect(snoozeTime('1h', from)).toEqual(new Date(2027, 0, 1, 0, 50));
    expect(snoozeTime('tomorrow_8am', from)).toEqual(new Date(2027, 0, 1, 8, 0));
  });

  it('shows a time, then a weekday, then a date as an alert gets older', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 12));
    const at = (day: number) => alertTime(new Date(2026, 11, day, 9, 21).toISOString());
    expect(at(8)).toMatch(/9:21/);
    expect(at(7)).toMatch(/9:21/);
    expect(at(3)).toBe(new Date(2026, 11, 3).toLocaleDateString([], { weekday: 'short' }));
    expect(at(1)).toBe(new Date(2026, 11, 1).toLocaleDateString([], { day: 'numeric', month: 'short' }));
    vi.useRealTimers();
  });

  it('has no emoji, also not in the titles it now sends', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    expect(read(`${folder}/NotificationCenter.tsx`)).not.toMatch(emoji);
    expect(read('src/main/services/pomodoro/PomodoroService.ts')).not.toMatch(emoji);
  });

  it('takes every colour from a token that exists', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    const css = read(`${folder}/NotificationCenter.module.css`);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });
});

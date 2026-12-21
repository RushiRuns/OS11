import { describe, it, expect } from 'vitest';
import {
  weekStartOf,
  weekDays,
  rangeLabel,
  timeRange,
  startOf,
  lengthOf,
  dropStart,
  resizedLength,
  slotAt,
  placeBlocks,
  overdueOutside,
  quickAddSlot,
} from '../../src/renderer/features/lists/week/weekLayout.js';
import type { Task } from '../../src/shared/types/task.js';

const task = (over: Partial<Task>): Task =>
  ({ id: 'a', title: 'A', due_date: '2026-12-21', due_time: null, all_day: 0, is_completed: 0, ...over }) as Task;

describe('The week on Planned', () => {
  it('starts on Monday, also from a Sunday', () => {
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21');
    expect(weekStartOf('2026-12-27')).toBe('2026-12-21');
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
  });

  it('names the week, with the year only when it is another one', () => {
    expect(rangeLabel('2026-12-21', '2026-12-21')).toBe('21 – 27 December');
    expect(rangeLabel('2026-11-30', '2026-12-21')).toBe('30 Nov – 6 Dec');
    expect(rangeLabel('2026-12-28', '2026-12-21')).toBe('28 Dec – 3 Jan 2027');
  });

  it('writes a time range once per half of the day', () => {
    expect(timeRange(13 * 60, 13 * 60 + 45)).toBe('1:00 – 1:45 PM');
    expect(timeRange(10 * 60 + 30, 12 * 60)).toBe('10:30 AM – 12 PM');
    expect(timeRange(23 * 60 + 30, 24 * 60)).toBe('11:30 PM – 12 AM');
  });

  it('treats a task with no time, or an all-day one, as date only', () => {
    expect(startOf(task({ due_time: '09:30' }))).toBe(570);
    expect(startOf(task({ due_time: '09:30:00' }))).toBe(570);
    expect(startOf(task({ due_time: '09:30', all_day: 1 }))).toBeNull();
    expect(startOf(task({}))).toBeNull();
  });

  it('draws a block as long as the estimate, or half an hour', () => {
    expect(lengthOf(task({}))).toBe(30);
    expect(lengthOf(task({ estimated_minutes: 90 }))).toBe(90);
    expect(lengthOf(task({ estimated_minutes: 5 }))).toBe(15);
    expect(lengthOf(task({ estimated_minutes: 2000 }))).toBe(480);
  });

  it('moves and resizes by quarter hours, inside the day', () => {
    expect(dropStart(607, 30)).toBe(600);
    expect(dropStart(-40, 30)).toBe(0);
    expect(dropStart(1439, 60)).toBe(1380);
    expect(resizedLength(600, 668)).toBe(75);
    expect(resizedLength(600, 540)).toBe(15);
    expect(resizedLength(1410, 1600)).toBe(30);
    expect(slotAt(614)).toBe(600);
    expect(slotAt(1439)).toBe(1410);
  });

  it('gives overlapping blocks a column each, and the rest the full width', () => {
    const placed = placeBlocks([
      { item: 'late', start: 900, length: 30 },
      { item: 'first', start: 540, length: 60 },
      { item: 'over', start: 570, length: 60 },
      { item: 'after', start: 600, length: 30 },
    ]);

    expect(placed.map((p) => [p.item, p.column, p.columns])).toEqual([
      ['first', 0, 2],
      ['over', 1, 2],
      ['after', 0, 2],
      ['late', 0, 1],
    ]);
  });

  it('lists as overdue only the open tasks the week does not show', () => {
    const tasks = [
      task({ id: 'old', due_date: '2026-12-10' }),
      task({ id: 'older', due_date: '2026-12-01' }),
      task({ id: 'done', due_date: '2026-12-02', is_completed: 1 }),
      task({ id: 'shown', due_date: '2026-12-21' }),
      task({ id: 'today', due_date: '2026-12-23' }),
      task({ id: 'words', due_date: 'someday' }),
    ];

    expect(overdueOutside(tasks, '2026-12-23', weekDays('2026-12-21')).map((t) => t.id)).toEqual([
      'older',
      'old',
    ]);
  });

  it('lets typed words replace the slot, but a time alone keeps the day', () => {
    const slot = { date: '2026-12-24', start: 600 };
    const today = '2026-12-21';
    const read = (dueDate: string | null, dueTime: string | null, typed: string) =>
      quickAddSlot(slot, { dueDate, dueTime }, typed, today);

    expect(read(null, null, 'Call Sam')).toEqual(slot);
    expect(read(today, '18:00:00', 'Gym 6pm')).toEqual({ date: '2026-12-24', start: 1080 });
    expect(read(today, '18:00:00', 'Gym today 6pm')).toEqual({ date: today, start: 1080 });
    expect(read('2026-12-29', null, 'Gym next tuesday')).toEqual({ date: '2026-12-29', start: 600 });
  });
});

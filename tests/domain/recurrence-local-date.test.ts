import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';

import { runMigrations } from '../../src/main/migrations/runner.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';
import { recurringOccurrenceId } from '../../src/main/sync/ids.js';
import { calculateNextOccurrence } from '../../src/shared/utils/recurrence.js';
import { JUST_AFTER_MIDNIGHT, restoreTime, useIndiaTime } from '../helpers/india-time.js';

/**
 * The phone builds the id of the next occurrence from its date too (SYNC.md, "Recurring tasks"), so both apps must
 * count from the same day. The Android test `RecurringCompletionDateTest` holds the same moments and dates.
 */
const MOMENTS = [
  ['02:00 on 25 November in India', '2026-11-24T20:30:00.000Z'],
  ['07:00 on 25 November in India', '2026-11-25T01:30:00.000Z'],
  ['23:30 on 25 November in India', '2026-11-25T18:00:00.000Z'],
] as const;

const RULES = [
  ['RRULE:FREQ=DAILY', '2026-11-26'],
  ['RRULE:FREQ=WEEKLY', '2026-12-02'],
  ['RRULE:FREQ=WEEKLY;BYDAY=WE', '2026-12-02'],
] as const;

const day = (date: Date | null) => date?.toISOString().split('T')[0];

afterEach(() => restoreTime());

describe.each(MOMENTS)('A task completed at %s', (_label, instant) => {
  beforeEach(() => useIndiaTime(instant));

  it.each(RULES)('repeats after completion by %s from the local date', (rule, expected) => {
    expect(day(calculateNextOccurrence(rule, 'after_completion', '2026-11-20', new Date()))).toBe(
      expected
    );
  });

  it.each(RULES)('without a due date, repeats by %s from the local date', (rule, expected) => {
    expect(day(calculateNextOccurrence(rule, 'fixed', null, new Date()))).toBe(expected);
  });

  it.each(RULES)('with a due date, repeats by %s from that date', (rule, expected) => {
    expect(day(calculateNextOccurrence(rule, 'fixed', '2026-11-25', new Date()))).toBe(expected);
  });
});

describe('The next date in other time zones', () => {
  it.each([
    // [zone, moment, the local date at that moment, the day after it]
    ['America/New_York', '2026-11-26T03:00:00.000Z', '2026-11-25', '2026-11-26'], // 22:00
    ['Pacific/Kiritimati', '2026-11-24T10:30:00.000Z', '2026-11-25', '2026-11-26'], // 00:30, UTC+14
  ])('counts from the local date in %s', (zone, instant, localDate, nextDate) => {
    useIndiaTime(instant);
    process.env.TZ = zone;

    expect(day(calculateNextOccurrence('RRULE:FREQ=DAILY', 'after_completion', null))).toBe(
      nextDate
    );
    expect(day(calculateNextOccurrence('RRULE:FREQ=DAILY', 'fixed', localDate))).toBe(nextDate);
  });
});

describe('Completing an "after completion" task just after midnight', () => {
  let db: Database.Database;

  beforeEach(() => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
  });

  afterEach(() => db.close());

  it('makes the next occurrence due tomorrow, with the id the phone would give it', () => {
    const taskRepo = new TaskRepository(db);
    const service = new TaskService(taskRepo, new IdentityRepository(db), new ReminderRepository(db));
    const task = service.create({
      title: 'Water the plants',
      due_date: '2026-11-20',
      recurrence_rule: 'RRULE:FREQ=DAILY',
      recurrence_basis: 'after_completion',
    });
    service.complete(task.id);

    const next = taskRepo.getById(recurringOccurrenceId(task.id, '2026-11-26'));
    expect(next?.due_date).toBe('2026-11-26');
  });
});

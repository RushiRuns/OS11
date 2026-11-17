import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';
import { recurringOccurrenceId } from '../../src/main/sync/ids.js';

const migrationsDir = path.resolve(__dirname, '../../src/main/migrations');

/** One desktop: its own database and its own task service. */
function makeDevice() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db, migrationsDir);
  const taskRepo = new TaskRepository(db);
  const service = new TaskService(taskRepo, new IdentityRepository(db), new ReminderRepository(db));
  return { db, taskRepo, service };
}

function weeklyTask(service: TaskService, extra: Record<string, unknown> = {}) {
  return service.create({
    title: 'Weekly sync',
    due_date: '2026-09-10',
    recurrence_rule: 'RRULE:FREQ=WEEKLY',
    recurrence_basis: 'fixed',
    ...extra,
  });
}

describe('Recurring completion uses the deterministic occurrence id (SYNC.md, Recurring tasks)', () => {
  let device: ReturnType<typeof makeDevice>;

  beforeEach(() => {
    device = makeDevice();
  });

  afterEach(() => {
    try {
      device.db.close();
    } catch {
      // ignore
    }
  });

  it('gives the next occurrence the id derived from the completed task and the new due date', () => {
    const source = weeklyTask(device.service);
    device.service.complete(source.id);

    const expectedId = recurringOccurrenceId(source.id, '2026-09-17');
    const next = device.taskRepo.getById(expectedId);

    expect(next).not.toBeNull();
    expect(next!.due_date).toBe('2026-09-17');
    expect(next!.title).toBe('Weekly sync');
    expect(next!.is_completed).toBe(0);
    expect(next!.recurrence_rule).toBe('RRULE:FREQ=WEEKLY');
  });

  it('makes the same row on two devices that complete the same task before they sync', () => {
    const phoneLike = makeDevice();
    try {
      // Both devices hold the same task (same id), as they do after a first sync.
      const source = weeklyTask(device.service, { id: 'shared-task-1' });
      weeklyTask(phoneLike.service, { id: 'shared-task-1' });

      device.service.complete(source.id);
      phoneLike.service.complete(source.id);

      const mine = device.taskRepo.getAll().filter((t) => t.id !== source.id).map((t) => t.id);
      const theirs = phoneLike.taskRepo.getAll().filter((t) => t.id !== source.id).map((t) => t.id);

      expect(mine).toHaveLength(1);
      expect(theirs).toEqual(mine);
    } finally {
      phoneLike.db.close();
    }
  });

  it('does not add a second copy when a task is completed, undone and completed again', () => {
    const source = weeklyTask(device.service);

    device.service.complete(source.id);
    device.service.uncomplete(source.id);
    device.service.complete(source.id);

    const copies = device.taskRepo.getAll().filter((t) => t.id !== source.id && t.title === 'Weekly sync');
    expect(copies).toHaveLength(1);
    expect(device.taskRepo.getById(source.id)!.is_completed).toBe(1);
  });

  it('leaves an occurrence that already exists alone, even one in the trash', () => {
    const source = weeklyTask(device.service);
    const occurrenceId = recurringOccurrenceId(source.id, '2026-09-17');

    // The other device's copy arrived first and the user trashed it.
    device.taskRepo.create({ id: occurrenceId, title: 'Weekly sync (from the phone)', due_date: '2026-09-17' });
    device.taskRepo.trash(occurrenceId);

    expect(() => device.service.complete(source.id)).not.toThrow();

    const row = device.taskRepo.getById(occurrenceId)!;
    expect(row.title).toBe('Weekly sync (from the phone)');
    expect(row.is_trashed).toBe(1);
    expect(device.taskRepo.getAll().filter((t) => t.id !== source.id && t.id !== occurrenceId)).toHaveLength(0);
  });

  it('still creates nothing when the recurrence is skipped', () => {
    const source = weeklyTask(device.service);
    device.service.complete(source.id, { skipRecurrence: true });
    expect(device.taskRepo.getAll().filter((t) => t.id !== source.id)).toHaveLength(0);
  });
});

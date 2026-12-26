import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';

import { runMigrations } from '../../src/main/migrations/runner.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { SettingsRepository } from '../../src/main/repositories/SettingsRepository.js';
import { TagRepository } from '../../src/main/repositories/TagRepository.js';
import { TaskHistoryRepository } from '../../src/main/repositories/TaskHistoryRepository.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';

const EARLIER = '2026-01-05T10:00:00.000Z';

describe('Finishing a task finishes its subtasks', () => {
  let db: Database.Database;
  let repo: TaskRepository;
  let service: TaskService;

  const add = (title: string, over: Record<string, unknown> = {}) => repo.create({ title, ...over }).id;
  const done = (id: string) => repo.getById(id)!.is_completed;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    repo = new TaskRepository(db);
    service = new TaskService(
      repo,
      new IdentityRepository(db),
      new ReminderRepository(db),
      new SettingsRepository(db),
      new TagRepository(db),
      new TaskHistoryRepository(db)
    );
  });

  afterEach(() => db.close());

  it('takes every open subtask, however deep, and says which', () => {
    const parent = add('Launch page');
    const copy = add('Write copy', { parent_task_id: parent });
    const draft = add('Draft', { parent_task_id: copy });
    const other = add('Other task');

    const result = service.complete(parent);

    expect([done(parent), done(copy), done(draft), done(other)]).toEqual([1, 1, 1, 0]);
    expect(result.cascadedTasks?.map((t) => t.id).sort()).toEqual([copy, draft].sort());
  });

  it('leaves a finished subtask with the time it was finished, and one in the trash alone', () => {
    const parent = add('Launch page');
    const early = add('Design', { parent_task_id: parent });
    const binned = add('Old idea', { parent_task_id: parent });
    repo.complete(early, EARLIER);
    db.prepare('UPDATE tasks SET is_trashed = 1 WHERE id = ?').run(binned);

    const result = service.complete(parent);

    expect(repo.getById(early)!.completed_at).toBe(EARLIER);
    expect(done(binned)).toBe(0);
    expect(result.cascadedTasks).toBeUndefined();
  });

  it('works from the circle too, and reopening the parent leaves the subtasks done', () => {
    const parent = add('Launch page');
    const copy = add('Write copy', { parent_task_id: parent });

    service.toggleComplete(parent);
    service.toggleComplete(parent);

    expect([done(parent), done(copy)]).toEqual([0, 1]);
  });

  it('does not finish the parent when a subtask is finished', () => {
    const parent = add('Launch page');
    const copy = add('Write copy', { parent_task_id: parent });

    service.complete(copy);

    expect(done(parent)).toBe(0);
  });

  it('gives a repeating parent its next copy, but a repeating subtask none', () => {
    const parent = add('Weekly review', { due_date: '2026-12-07', recurrence_rule: 'RRULE:FREQ=WEEKLY' });
    add('Clear inbox', { parent_task_id: parent, due_date: '2026-12-07', recurrence_rule: 'RRULE:FREQ=WEEKLY' });

    service.complete(parent);

    const titles = repo.getAll().filter((t) => t.is_completed === 0).map((t) => t.title);
    expect(titles).toEqual(['Weekly review']);
  });

  it('stops a finished subtask from waiting on anyone', () => {
    const parent = add('Launch page');
    const copy = add('Get approval', { parent_task_id: parent });
    repo.updateSchedulingFields(copy, { waiting_on: 'Asha', waiting_since: '2026-12-01' });

    service.complete(parent);

    expect(repo.getById(copy)!.waiting_on).toBeNull();
    expect(repo.getById(copy)!.waiting_since).toBeNull();
  });
});

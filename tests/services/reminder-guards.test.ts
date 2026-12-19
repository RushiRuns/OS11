import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';

import { runMigrations } from '../../src/main/migrations/runner.js';
import { NotificationRepository } from '../../src/main/repositories/NotificationRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { NotificationService } from '../../src/main/services/notification/NotificationService.js';
import { ReminderService, getSharedReminderService } from '../../src/main/services/reminder/ReminderService.js';
import { setAlertPresenter, type AlertInput } from '../../src/main/services/alerts/outlet.js';

describe('A reminder is shown only while there is something to remind about', () => {
  let db: Database.Database;
  let reminders: ReminderRepository;
  let tasks: TaskRepository;
  let service: ReminderService;
  let shown: AlertInput[];

  const later = () => new Date(Date.now() + 60_000).toISOString();

  beforeEach(() => {
    vi.useFakeTimers();
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    reminders = new ReminderRepository(db);
    tasks = new TaskRepository(db);
    service = new ReminderService(reminders, new NotificationService(new NotificationRepository(db)), tasks);
    shown = [];
    setAlertPresenter((input) => shown.push(input));
  });

  afterEach(() => {
    service.dispose();
    setAlertPresenter(null);
    db.close();
    vi.useRealTimers();
  });

  it('hands an open task to the card, with its reminder', () => {
    const task = tasks.create({ title: 'Walk' });
    const reminder = service.create({ task_id: task.id, remind_at: later() });
    vi.advanceTimersByTime(61_000);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ title: 'Walk', taskId: task.id, reminderId: reminder.id });
  });

  it('says nothing about a task that was ticked off', () => {
    const task = tasks.create({ title: 'Done already' });
    service.create({ task_id: task.id, remind_at: later() });
    tasks.complete(task.id, new Date().toISOString());
    vi.advanceTimersByTime(61_000);
    expect(shown).toEqual([]);
  });

  it('says nothing about a task in the bin', () => {
    const task = tasks.create({ title: 'Binned' });
    service.create({ task_id: task.id, remind_at: later() });
    tasks.trash(task.id, new Date().toISOString());
    vi.advanceTimersByTime(61_000);
    expect(shown).toEqual([]);
  });

  it('says nothing for a reminder that was deleted behind its timer', () => {
    const task = tasks.create({ title: 'Cancelled' });
    service.create({ task_id: task.id, remind_at: later() });
    reminders.deleteByTaskId(task.id);
    vi.advanceTimersByTime(61_000);
    expect(shown).toEqual([]);
  });

  it('is shown once, also when two services hold a timer for it', () => {
    const second = new ReminderService(reminders, new NotificationService(new NotificationRepository(db)), tasks);
    const task = tasks.create({ title: 'Once' });
    const reminder = service.create({ task_id: task.id, remind_at: later() });
    second.schedule(reminder);
    vi.advanceTimersByTime(61_000);
    expect(shown).toHaveLength(1);
    second.dispose();
  });

  it('follows a time that was moved after the timer was set', () => {
    const task = tasks.create({ title: 'Moved' });
    const reminder = service.create({ task_id: task.id, remind_at: later() });
    reminders.snooze(reminder.id, new Date(Date.now() + 3_600_000).toISOString());
    vi.advanceTimersByTime(61_000);
    expect(shown).toEqual([]);
    vi.advanceTimersByTime(3_600_000);
    expect(shown).toHaveLength(1);
  });

  it('the running app has one service', () => {
    expect(getSharedReminderService()).toBe(getSharedReminderService());
  });
});

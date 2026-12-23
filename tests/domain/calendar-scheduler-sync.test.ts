import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';

import { runMigrations } from '../../src/main/migrations/runner.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { SettingsRepository } from '../../src/main/repositories/SettingsRepository.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';
import { TaskSchedulingService } from '../../src/main/services/task/TaskSchedulingService.js';
import { blockFromDue, clockToMinutes, minutesToClock } from '../../src/main/domain/timeBlock.js';
import { MID_MORNING, TODAY, restoreTime, useIndiaTime } from '../helpers/india-time.js';

const TOMORROW = '2026-11-26';

describe('blockFromDue', () => {
  it('gives a block to a task due today with a time', () => {
    expect(
      blockFromDue({ due_date: TODAY, due_time: '14:00', all_day: 0, estimated_minutes: 45 }, TODAY)
    ).toEqual({ start: 840, duration: 45 });
  });

  it('uses 30 minutes when there is no estimate', () => {
    expect(blockFromDue({ due_date: TODAY, due_time: '09:30', all_day: 0 }, TODAY)).toEqual({
      start: 570,
      duration: 30,
    });
  });

  it('gives nothing for another day, no time or an all-day task', () => {
    expect(blockFromDue({ due_date: TOMORROW, due_time: '14:00', all_day: 0 }, TODAY)).toBeNull();
    expect(blockFromDue({ due_date: TODAY, due_time: null, all_day: 1 }, TODAY)).toBeNull();
    expect(blockFromDue({ due_date: TODAY, due_time: '14:00', all_day: 1 }, TODAY)).toBeNull();
    expect(blockFromDue({ due_date: null, due_time: '14:00', all_day: 0 }, TODAY)).toBeNull();
  });

  it('rounds to the scheduler step and stays inside the day', () => {
    expect(blockFromDue({ due_date: TODAY, due_time: '14:20', all_day: 0, estimated_minutes: 50 }, TODAY)).toEqual({
      start: 855,
      duration: 45,
    });
    expect(blockFromDue({ due_date: TODAY, due_time: '23:45', all_day: 0, estimated_minutes: 60 }, TODAY)).toEqual({
      start: 1425,
      duration: 15,
    });
    expect(blockFromDue({ due_date: TODAY, due_time: '08:00', all_day: 0, estimated_minutes: 900 }, TODAY)?.duration).toBe(
      480
    );
  });

  it('reads a date that carries a time part', () => {
    expect(blockFromDue({ due_date: `${TODAY}T00:00:00`, due_time: '10:00', all_day: 0 }, TODAY)?.start).toBe(600);
  });

  it('converts between clock text and minutes', () => {
    expect(clockToMinutes('14:30')).toBe(870);
    expect(clockToMinutes('25:00')).toBeNull();
    expect(clockToMinutes('nonsense')).toBeNull();
    expect(minutesToClock(870)).toBe('14:30');
    expect(minutesToClock(5)).toBe('00:05');
  });
});

describe('Planned calendar and My Day scheduler', () => {
  let db: Database.Database;
  let repo: TaskRepository;
  let service: TaskService;
  let scheduling: TaskSchedulingService;

  beforeEach(() => {
    useIndiaTime(MID_MORNING);
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    repo = new TaskRepository(db);
    service = new TaskService(
      repo,
      new IdentityRepository(db),
      new ReminderRepository(db),
      new SettingsRepository(db)
    );
    scheduling = new TaskSchedulingService(db, repo);
  });

  afterEach(() => {
    db.close();
    restoreTime();
  });

  const place = (id: string, dueDate: string, dueTime: string | null) =>
    scheduling.setDate({ taskId: id, dueDate, dueTime, allDay: dueTime === null }).task;

  describe('calendar to scheduler', () => {
    it('puts a task placed on today in My Day with a block of the same time', () => {
      const task = service.create({ title: 'Write report', estimated_minutes: 45 });
      const placed = place(task.id, TODAY, '14:00');

      expect(placed.my_day_date).toBe(TODAY);
      expect(placed.scheduled_start_min).toBe(840);
      expect(placed.scheduled_duration_min).toBe(45);
    });

    it('moves the block when the task is moved to another time today', () => {
      const task = service.create({ title: 'Write report' });
      place(task.id, TODAY, '14:00');
      const moved = place(task.id, TODAY, '16:30');

      expect(moved.scheduled_start_min).toBe(990);
    });

    it('changes the block length when the calendar block is resized', () => {
      const task = service.create({ title: 'Write report' });
      place(task.id, TODAY, '14:00');
      const resized = service.update(task.id, { id: task.id, estimated_minutes: 90 });

      expect(resized.scheduled_duration_min).toBe(90);
      expect(resized.scheduled_start_min).toBe(840);
    });

    it('takes the block away when the task moves to another day', () => {
      const task = service.create({ title: 'Write report' });
      place(task.id, TODAY, '14:00');
      const moved = place(task.id, TOMORROW, '14:00');

      expect(moved.scheduled_start_min).toBeNull();
      expect(moved.scheduled_duration_min).toBeNull();
      expect(moved.due_date).toBe(TOMORROW);
    });

    it('takes the block away when the task goes to the all-day row', () => {
      const task = service.create({ title: 'Write report' });
      place(task.id, TODAY, '14:00');
      const moved = place(task.id, TODAY, null);

      expect(moved.scheduled_start_min).toBeNull();
      expect(moved.due_date).toBe(TODAY);
    });

    it('takes the block away when the date is cleared', () => {
      const task = service.create({ title: 'Write report' });
      place(task.id, TODAY, '14:00');
      const cleared = scheduling.clearDate(task.id).task;

      expect(cleared.scheduled_start_min).toBeNull();
    });

    it('gives a block to nothing placed on a later day', () => {
      const task = service.create({ title: 'Later' });
      const placed = place(task.id, TOMORROW, '10:00');

      expect(placed.scheduled_start_min).toBeNull();
      expect(placed.my_day_date).toBeNull();
    });

    it('leaves a block the scheduler made by hand when the date moves', () => {
      const task = service.create({ title: 'By hand', due_date: TOMORROW });
      repo.addToMyDay(task.id, TODAY);
      service.scheduleTask(task.id, 600, 60);

      const moved = place(task.id, '2026-11-27', null);

      expect(moved.scheduled_start_min).toBe(600);
      expect(moved.scheduled_duration_min).toBe(60);
    });

    it('brings a task planned for today back as a block at the start of the day', () => {
      const task = service.create({ title: 'Planned yesterday' });
      // The calendar slot was saved while it was a later day, so no block was made then
      repo.update(task.id, { due_date: TODAY, due_time: '11:00', all_day: 0, estimated_minutes: 60 });
      expect(repo.getById(task.id)?.scheduled_start_min).toBeNull();

      service.ensureDayRollover();

      const after = repo.getById(task.id);
      expect(after?.my_day_date).toBe(TODAY);
      expect(after?.scheduled_start_min).toBe(660);
      expect(after?.scheduled_duration_min).toBe(60);
    });
  });

  describe('scheduler to calendar', () => {
    it('gives the calendar the time and length of a block placed on a task due today', () => {
      const task = service.create({ title: 'Call', due_date: TODAY });
      repo.addToMyDay(task.id, TODAY);

      const scheduled = service.scheduleTask(task.id, 840, 60);

      expect(scheduled.due_time).toBe('14:00');
      expect(scheduled.all_day).toBe(0);
      expect(scheduled.estimated_minutes).toBe(60);
      expect(scheduled.due_date).toBe(TODAY);
    });

    it('moves the calendar slot when the block is moved or resized', () => {
      const task = service.create({ title: 'Call', due_date: TODAY });
      repo.addToMyDay(task.id, TODAY);
      service.scheduleTask(task.id, 840, 60);

      const moved = service.updateTimeBlock(task.id, 900, 30);

      expect(moved.due_time).toBe('15:00');
      expect(moved.estimated_minutes).toBe(30);
    });

    it('does not give a due date to a task that has none', () => {
      const task = service.create({ title: 'No date' });
      repo.addToMyDay(task.id, TODAY);

      const scheduled = service.scheduleTask(task.id, 840, 60);

      expect(scheduled.due_date).toBeNull();
      expect(scheduled.due_time).toBeNull();
      expect(scheduled.scheduled_start_min).toBe(840);
    });

    it('does not change the deadline of a task due on another day', () => {
      const task = service.create({ title: 'Due later', due_date: '2026-11-30', due_time: '17:00', all_day: 0 });
      repo.addToMyDay(task.id, TODAY);

      const scheduled = service.scheduleTask(task.id, 840, 60);

      expect(scheduled.due_date).toBe('2026-11-30');
      expect(scheduled.due_time).toBe('17:00');
    });

    it('turns a task that came from the calendar into an all-day one when its block is removed', () => {
      const task = service.create({ title: 'Call' });
      place(task.id, TODAY, '14:00');

      const removed = service.unscheduleTask(task.id);

      expect(removed.scheduled_start_min).toBeNull();
      expect(removed.due_date).toBe(TODAY);
      expect(removed.due_time).toBeNull();
      expect(removed.all_day).toBe(1);
    });

    it('keeps the time of a task whose block was not a copy of it', () => {
      const task = service.create({ title: 'Deadline', due_date: TODAY, due_time: '17:00', all_day: 0 });
      repo.addToMyDay(task.id, TODAY);
      repo.setTimeBlock(task.id, 540, 60);

      const removed = service.unscheduleTask(task.id);

      expect(removed.due_time).toBe('17:00');
    });
  });
});

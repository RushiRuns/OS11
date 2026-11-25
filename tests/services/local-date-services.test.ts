import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const electron = vi.hoisted(() => ({
  showSaveDialog: vi.fn(),
  handlers: new Map<string, (...args: any[]) => unknown>(),
}));

vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '' },
  BrowserWindow: { fromWebContents: () => ({}) },
  dialog: { showSaveDialog: electron.showSaveDialog },
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => unknown) =>
      electron.handlers.set(channel, handler),
    on: vi.fn(),
  },
  Notification: vi.fn(),
  Tray: vi.fn(),
  Menu: { buildFromTemplate: vi.fn() },
  nativeImage: { createFromDataURL: vi.fn(), createEmpty: vi.fn() },
}));
vi.mock('../../src/main/tray/tray.js', () => ({ updateTrayPomodoroState: vi.fn() }));
vi.mock('../../src/main/window/timer-window.js', () => ({
  showTimerWindow: vi.fn(),
  hideTimerWindow: vi.fn(),
  getTimerWindow: () => null,
}));

import { runMigrations } from '../../src/main/migrations/runner.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { ProjectRepository } from '../../src/main/repositories/ProjectRepository.js';
import { PomodoroRepository } from '../../src/main/repositories/PomodoroRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { NotificationRepository } from '../../src/main/repositories/NotificationRepository.js';
import { SettingsRepository } from '../../src/main/repositories/SettingsRepository.js';
import { NotificationService } from '../../src/main/services/notification/NotificationService.js';
import { ReminderService } from '../../src/main/services/reminder/ReminderService.js';
import { TaskSchedulingService } from '../../src/main/services/task/TaskSchedulingService.js';
import { PomodoroService } from '../../src/main/services/pomodoro/PomodoroService.js';
import { CalendarService } from '../../src/main/services/calendar/CalendarService.js';
import { AnalyticsService } from '../../src/main/services/analytics/AnalyticsService.js';
import { ImportService } from '../../src/main/services/import/ImportService.js';
import { ExportService } from '../../src/main/services/export/ExportService.js';
import { BackupService } from '../../src/main/services/backup/BackupService.js';
import { registerAnalyticsHandlers } from '../../src/main/ipc/analytics-handlers.js';
import { localDayOfTimestamp } from '../../src/shared/utils/date.js';
import { IPC } from '../../src/shared/ipc-channels.js';
import {
  JUST_AFTER_MIDNIGHT,
  MID_MORNING,
  TODAY,
  restoreTime,
  useIndiaTime,
} from '../helpers/india-time.js';

const YESTERDAY = '2026-11-24';

/** The stored (UTC) form of a time of day in India. */
const india = (day: string, time: string): string =>
  new Date(`${day}T${time}:00+05:30`).toISOString();

let db: Database.Database;
let taskRepo: TaskRepository;

beforeEach(() => {
  useIndiaTime(JUST_AFTER_MIDNIGHT);
  electron.showSaveDialog.mockReset();
  electron.showSaveDialog.mockResolvedValue({ canceled: true });
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
  taskRepo = new TaskRepository(db);
});

afterEach(() => {
  db.close();
  restoreTime();
});

/** A task completed at that moment. */
function completed(at: string, fields: { due_date?: string; project_id?: string } = {}) {
  const task = taskRepo.create({ title: 'Done', ...fields });
  db.prepare('UPDATE tasks SET is_completed = 1, completed_at = ? WHERE id = ?').run(at, task.id);
  return task;
}

function focusSession(startedAt: string) {
  const repo = new PomodoroRepository(db);
  const session = repo.create({ type: 'work', duration_seconds: 1500, started_at: startedAt });
  repo.complete(session.id);
}

describe('The local day of a stored timestamp', () => {
  it('reads app timestamps, SQLite timestamps and plain days', () => {
    expect(localDayOfTimestamp('2026-11-24T20:30:00.000Z')).toBe(TODAY);
    expect(localDayOfTimestamp('2026-11-24 20:30:00')).toBe(TODAY); // datetime('now') is UTC
    expect(localDayOfTimestamp('2026-11-24')).toBe(YESTERDAY);
    expect(localDayOfTimestamp('someday')).toBe('someday');
  });
});

describe('Reminders and follow-ups, just after midnight', () => {
  const reminders = () =>
    new ReminderService(
      new ReminderRepository(db),
      new NotificationService(new NotificationRepository(db)),
      taskRepo
    );

  it("notifies today's follow-ups and records today as the day it did", () => {
    const task = taskRepo.create({
      title: 'Contract',
      waiting_since: YESTERDAY,
      follow_up_date: TODAY,
    });

    expect(reminders().checkDueFollowUps()).toBe(1);
    expect(taskRepo.getById(task.id)?.follow_up_notified_on).toBe(TODAY);
  });

  it("builds the morning summary from today's tasks", () => {
    taskRepo.create({ title: 'Water the plants', my_day_date: TODAY });

    expect(reminders().sendMorningSummary()).toBe(1);
  });

  it('counts a follow-up dated yesterday as overdue', () => {
    taskRepo.create({ title: 'Quote', waiting_since: '2026-11-20', follow_up_date: YESTERDAY });
    const scheduling = new TaskSchedulingService(db, taskRepo, new ProjectRepository(db));

    expect(scheduling.getGtdCounts().waitingOverdue).toBe(1);
  });
});

describe('Focus sessions of today', () => {
  const stats = () =>
    new PomodoroService(
      new PomodoroRepository(db),
      taskRepo,
      new NotificationService(new NotificationRepository(db))
    ).getTodayStats();

  beforeEach(() => {
    focusSession(india(YESTERDAY, '23:00'));
    focusSession(india(TODAY, '01:00'));
  });

  it('counts only those since local midnight, just after it', () => {
    expect(stats().completed_count).toBe(1);
    expect(stats().sessionsByDay).toEqual({ [TODAY]: 1 });
  });

  it('still counts a session from just after midnight later in the day', () => {
    vi.setSystemTime(new Date(MID_MORNING));

    expect(stats().completed_count).toBe(1);
    expect(stats().sessionsByDay).toEqual({ [TODAY]: 1 });
  });
});

describe('Analytics by local day', () => {
  const analytics = () => new AnalyticsService(db);

  it("counts a completion just after midnight as today's, on time or late by that day", () => {
    completed(india(TODAY, '01:00'), { due_date: YESTERDAY });
    completed(india(YESTERDAY, '23:00'), { due_date: YESTERDAY });

    const stats = analytics().getPersonalStats();
    expect(stats.tasksToday).toBe(1);
    expect(stats.streak).toBe(2);
    expect(stats.onTimeRate).toBe(50);
  });

  it('limits the personal figures to the local days asked for', () => {
    completed(india(TODAY, '01:00'));
    completed(india(YESTERDAY, '23:00'));
    focusSession(india(TODAY, '01:00'));
    focusSession(india(YESTERDAY, '23:00'));

    const stats = analytics().getPersonalStats(TODAY, TODAY);
    expect(stats.completedCount).toBe(1);
    expect(stats.totalFocusMinutes).toBe(25);
  });

  it('puts completions on their local day, in a range that ends today', () => {
    completed(india(TODAY, '01:00'), { due_date: YESTERDAY });

    const days = analytics().getCompletionsByDay();
    expect(days).toHaveLength(30);
    expect(days[0]!.date).toBe('2026-10-27');
    expect(days.at(-1)).toEqual({ date: TODAY, count: 1, onTimeCount: 0, lateCount: 1 });
  });

  it('lists every day once where the clocks change', () => {
    process.env.TZ = 'America/New_York';

    const days = analytics().getCompletionsByDay('2026-03-06', '2026-03-10');

    expect(days.map((d) => d.date)).toEqual([
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
      '2026-03-10',
    ]);
  });

  it('names the weekday and hour on the local clock', () => {
    completed(india(TODAY, '01:15')); // a Wednesday; Tuesday evening in UTC

    expect(analytics().getMostProductiveDay().dayName).toBe('Wednesday');
    expect(analytics().getMostProductiveHour().hour).toBe(1);
  });

  it('groups focus sessions by local day', () => {
    focusSession(india(TODAY, '01:00'));

    const stats = analytics().getPomodoroStats(TODAY, TODAY);
    expect(stats.sessionsPerDay.map((d) => d.date)).toEqual([TODAY]);
  });

  it('draws the burndown on local days', () => {
    const project = new ProjectRepository(db).create({ name: 'Launch', due_date: '2026-11-30' });
    db.prepare('UPDATE projects SET created_at = ? WHERE id = ?').run(
      india(YESTERDAY, '01:30'),
      project.id
    );
    completed(india(TODAY, '01:00'), { project_id: project.id });

    const { burndown } = analytics().getProjectStats(project.id);

    expect(burndown[0]).toMatchObject({ date: YESTERDAY, completed: 0 });
    expect(burndown[1]).toMatchObject({ date: TODAY, completed: 1 });
    expect(burndown.at(-1)!.date).toBe('2026-11-30');
  });

  it('judges overdue and recent work from the local date', () => {
    // A date far from the real one, so that SQLite's own clock cannot give the right answer by luck.
    vi.setSystemTime(new Date(india('2031-03-10', '02:00')));
    const project = new ProjectRepository(db).create({ name: 'Launch' });
    taskRepo.create({ title: 'Late', project_id: project.id, due_date: '2031-03-09' });
    taskRepo.create({ title: 'Not late', project_id: project.id, due_date: '2031-03-10' });
    completed(india('2031-02-10', '01:00'), { project_id: project.id }); // 28 days ago
    completed(india('2031-02-09', '23:00'), { project_id: project.id }); // 29 days ago

    const stats = analytics().getProjectStats(project.id);

    expect(stats.overdueTasks).toBe(1);
    expect(stats.velocity).toBe(0.3); // one task in four weeks
  });

  it.each([
    [IPC.ANALYTICS.EXPORT_PDF, `OS11-Analytics-Report-${TODAY}.pdf`],
    [IPC.ANALYTICS.EXPORT_CSV, `OS11-Analytics-Report-${TODAY}.csv`],
  ])('suggests a file name with the local date for %s', async (channel, expected) => {
    registerAnalyticsHandlers(analytics());

    await electron.handlers.get(channel)!({ sender: { printToPDF: async () => Buffer.alloc(0) } });

    expect(electron.showSaveDialog.mock.calls[0]![1].defaultPath).toBe(expected);
  });
});

describe('Calendar, export, import and backup', () => {
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-local-date-'));
  });

  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('puts the sample calendar events on today', async () => {
    const calendar = new CalendarService({ isEnabled: () => true } as any, taskRepo);

    await calendar.connectProvider('google');
    const events = await calendar.getEvents();

    expect(events.map((e) => localDayOfTimestamp(e.start_time))).toEqual([TODAY, TODAY]);
  });

  it('suggests an export file name with the local date', async () => {
    await new ExportService({ db }).promptSaveDialog('json');

    expect(electron.showSaveDialog.mock.calls[0]![0].defaultPath).toBe(`os11-export-${TODAY}.json`);
  });

  it.each(['March 5, 2026', '2026/03/05', '3/5/2026'])(
    'imports the due date "%s" as 5 March',
    async (written) => {
      await new ImportService(db).importData({
        format: 'ms_todo_csv',
        content: `Task Name,Due Date\nPay rent,"${written}"`,
      });

      expect(taskRepo.getAll().find((t) => t.title === 'Pay rent')?.due_date).toBe('2026-03-05');
    }
  );

  const backups = () =>
    new BackupService({
      db,
      settingsRepo: new SettingsRepository(db),
      exportService: { exportAttachmentsZip: (to: string) => fs.writeFileSync(to, 'zip') } as any,
      backupDir: folder,
    });

  /** A backup file made at that moment. */
  function existingBackup(at: string) {
    const stamp = at.replace(/[:.]/g, '-').slice(0, 19);
    const file = path.join(folder, `os11-backup-${stamp}_x.zip`);
    fs.writeFileSync(file, 'zip');
    fs.utimesSync(file, new Date(at), new Date(at));
  }

  it("makes today's backup when the last one was late yesterday evening", async () => {
    existingBackup(india(YESTERDAY, '23:00'));

    expect(await backups().checkAndRunDailyAutoBackup()).not.toBeNull();
  });

  it('does not back up twice on a day whose first backup was just after midnight', async () => {
    vi.setSystemTime(new Date(MID_MORNING));
    existingBackup(india(TODAY, '01:00'));

    expect(await backups().checkAndRunDailyAutoBackup()).toBeNull();
  });

  it('recognises from its name a backup whose file date was changed by copying', async () => {
    vi.setSystemTime(new Date(MID_MORNING));
    existingBackup(india(TODAY, '01:00'));
    const [name] = fs.readdirSync(folder);
    fs.utimesSync(path.join(folder, name!), new Date('2026-01-01'), new Date('2026-01-01'));

    expect(await backups().checkAndRunDailyAutoBackup()).toBeNull();
  });
});

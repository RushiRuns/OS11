import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';
import { buildCreatorPayload } from '../../src/renderer/features/tasks/InlineTaskCreator.js';

/**
 * 02:00 on 25 November in India is still 24 November in UTC. Anything that takes "today" from
 * toISOString() gets the wrong day here.
 */
const JUST_AFTER_MIDNIGHT = '2026-11-24T20:30:00.000Z';
const TODAY = '2026-11-25';
const originalTimeZone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = 'Asia/Kolkata';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(JUST_AFTER_MIDNIGHT));
});

afterEach(() => {
  vi.useRealTimers();
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

describe('Adding a task from the My Day row', () => {
  const typed = { title: 'Call mom', notes: '', dueDate: null };

  it('puts the task in My Day for the local date, filed in the Inbox', () => {
    const payload = buildCreatorPayload({ ...typed, listId: 'smart_my_day' });

    expect(payload.my_day_date).toBe(TODAY);
    expect(payload.list_id).toBe('list_inbox');
  });

  it('leaves tasks added anywhere else out of My Day', () => {
    expect(buildCreatorPayload({ ...typed, listId: 'list_inbox' }).my_day_date).toBeUndefined();
    expect(buildCreatorPayload({ ...typed, defaultProjectId: 'p1' }).my_day_date).toBeUndefined();
    expect(buildCreatorPayload({ ...typed, defaultAreaId: 'a1' }).list_id).toBeUndefined();
    expect(buildCreatorPayload({ ...typed }).list_id).toBe('list_inbox');
  });
});

describe('Today is the local date, also just after midnight', () => {
  let db: Database.Database;
  let taskService: TaskService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    const schemaPath = path.resolve(__dirname, '../../src/main/migrations/0001_initial_schema.sql');
    db.exec(fs.readFileSync(schemaPath, 'utf8'));
    taskService = new TaskService(
      new TaskRepository(db),
      new IdentityRepository(db),
      new ReminderRepository(db)
    );
  });

  afterEach(() => db.close());

  it('runs this test where the local and UTC dates differ', () => {
    expect(new Date().getDate()).toBe(25);
    expect(new Date().toISOString().startsWith('2026-11-24')).toBe(true);
  });

  it('adds to My Day with the local date', () => {
    const task = taskService.create({ title: 'Water the plants' });

    expect(taskService.addToMyDay(task.id).my_day_date).toBe(TODAY);
    expect(taskService.getMyDay().map((t) => t.id)).toContain(task.id);
  });

  it('places a new My Day task above the ones already there', () => {
    const older = taskService.create({ title: 'Older', my_day_date: TODAY, sort_order: -5000 });
    const newer = taskService.create({
      title: 'Newer',
      list_id: 'list_inbox',
      my_day_date: TODAY,
    });

    expect(newer.sort_order).toBeLessThan(older.sort_order);
  });
});

describe('No My Day code takes today from the UTC date', () => {
  const files = [
    'src/main/main.ts',
    'src/main/services/task/TaskService.ts',
    'src/renderer/features/lists/RolloverPrompt.tsx',
    'src/renderer/features/lists/SuggestionsSidebar.tsx',
    'src/renderer/features/quickadd/FloatingQuickAddModal.tsx',
    'src/renderer/features/quickadd/QuickAddBar.tsx',
    'src/renderer/features/sidebar/Sidebar.tsx',
    'src/renderer/features/tasks/BulkActionBar.tsx',
    'src/renderer/features/tasks/DetailPanel.tsx',
    'src/renderer/features/tasks/TaskList.tsx',
    'src/renderer/hooks/useKeyboardShortcuts.ts',
    'src/renderer/stores/taskStore.ts',
  ];
  // `new Date().toISOString()` cut to a day, or the same on a variable holding today or tomorrow.
  const utcDay =
    /(new Date\(\)|\btoday|\btomorrow)\.toISOString\(\)\s*\.(split\('T'\)\[0\]|slice\(0, ?10\))/;

  it.each(files)('%s', (file) => {
    const source = fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');
    expect(source.split('\n').filter((line) => utcDay.test(line))).toEqual([]);
  });
});

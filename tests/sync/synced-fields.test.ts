import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { SYNCED_SETTING_KEYS, SYNCED_ENTITIES, triggerColumns, wireFieldNames, toWire, fromWire, entityIdOf, splitEntityId, getEntityDef } from '../../src/main/sync/synced-fields.js';

const migrationsDir = path.resolve(__dirname, '../../src/main/migrations');

/**
 * Every column of every synced table is either synced or listed here as staying on this device. Adding a column makes
 * this test fail until someone decides which it is (and, if it is synced, which merge group it belongs to): that is the
 * rule of Android SCHEMA.md ("Adding a synced column means deciding its group").
 */
const STAYS_ON_THIS_DEVICE: Record<string, string[]> = {
  areas: ['is_collapsed', 'created_at', 'updated_at'],
  projects: ['group_id', 'is_pinned', 'pinned_sort_order', 'views', 'key_result_id', 'created_at', 'updated_at'],
  sections: ['is_collapsed', 'created_at'],
  tags: ['created_at'],
  milestones: ['created_at'],
  tasks: ['pomodoro_count', 'follow_up_notified_on', 'key_result_id', 'is_habit', 'list_id', 'created_by_device', 'assignee_device_id', 'created_at', 'updated_at'],
  reminders: ['is_triggered', 'snoozed_until', 'created_at'],
  // local_path is a path on this computer for a file; for a link it is the URL, sent as link_url (see below).
  attachments: ['local_path', 'thumbnail_path', 'created_at'],
  task_tags: [],
  task_dependencies: [],
  settings: [],
};

describe('Synced fields (SYNC.md section 12 item 6, Android SyncedFields.kt)', () => {
  let db: Database.Database;

  beforeAll(() => {
    db = new Database(':memory:');
    runMigrations(db, migrationsDir);
  });
  afterAll(() => db.close());

  const columnsOf = (table: string) => (db.pragma(`table_info(${table})`) as Array<{ name: string }>).map((c) => c.name);

  it('covers exactly the ten entities the phone applies, and the settings on the allowlist', () => {
    expect(SYNCED_ENTITIES.map((e) => e.entity).sort()).toEqual(
      ['areas', 'attachments', 'milestones', 'projects', 'reminders', 'sections', 'settings', 'tags', 'task_dependencies', 'task_tags', 'tasks'].sort()
    );
  });

  it('syncs exactly the seven settings of the allowlist (SCHEMA.md; Android TrackedWriter.SYNCED_SETTINGS_ALLOWLIST), in the triggers too', () => {
    const expected = ['day_starts_at', 'follow_up_notify_time', 'pomodoro_break_minutes', 'pomodoro_long_break_minutes', 'pomodoro_sessions_before_long_break', 'pomodoro_work_minutes', 'waiting_stale_days'];
    expect([...SYNCED_SETTING_KEYS].sort()).toEqual(expected);
    for (const name of ['trg_sync_settings_ai', 'trg_sync_settings_au', 'trg_sync_settings_ad']) {
      const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?").get(name) as { sql: string }).sql;
      const listed = [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).filter((k) => k !== 'settings');
      expect([...new Set(listed)].sort(), name).toEqual(expected);
    }
  });

  it('syncs the fields of the phone, in its order, for tasks', () => {
    expect(wireFieldNames(getEntityDef('tasks')!)).toEqual([
      'title', 'notes', 'workspace_id', 'area_id', 'project_id', 'section_id', 'parent_task_id',
      'due_date', 'due_time', 'all_day', 'recurrence_rule', 'recurrence_basis', 'priority',
      'is_starred', 'is_completed', 'completed_at', 'estimated_minutes', 'sort_order', 'my_day_date',
      'scheduled_start_min', 'scheduled_duration_min', 'bucket', 'waiting_on', 'waiting_since',
      'follow_up_date', 'reviewed_at', 'is_trashed', 'trashed_at',
    ]);
  });

  for (const def of SYNCED_ENTITIES) {
    describe(def.entity, () => {
      it('reads only columns that exist, and classifies every column as synced or staying on this device', () => {
        const actual = columnsOf(def.table);
        const synced = triggerColumns(def);
        for (const c of synced) expect(actual, `${def.table}.${c} is synced but does not exist`).toContain(c);

        const classified = new Set([...synced, ...STAYS_ON_THIS_DEVICE[def.entity]]);
        const unclassified = actual.filter((c) => !classified.has(c));
        expect(unclassified, `columns of ${def.table} that nobody classified`).toEqual([]);
        for (const c of STAYS_ON_THIS_DEVICE[def.entity]) expect(actual, `${def.table}.${c} is listed but gone`).toContain(c);
      });

      it('has triggers that mark a row for insert, delete and a change of exactly the synced columns', () => {
        const triggers = db
          .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE ?")
          .all(`trg_sync_${def.table}_%`) as Array<{ name: string; sql: string }>;
        const byName = Object.fromEntries(triggers.map((t) => [t.name, t.sql]));
        expect(Object.keys(byName).sort()).toEqual([`trg_sync_${def.table}_ad`, `trg_sync_${def.table}_ai`, `trg_sync_${def.table}_au`]);

        const updateColumns = /AFTER UPDATE OF ([^]*?) ON /.exec(byName[`trg_sync_${def.table}_au`])![1].split(',').map((c) => c.trim());
        expect([...updateColumns].sort()).toEqual([...triggerColumns(def)].sort());
      });

      it('never sends a column that stays on this device', () => {
        const names = wireFieldNames(def);
        for (const c of STAYS_ON_THIS_DEVICE[def.entity]) expect(names, c).not.toContain(c);
        // the one exception that looks like one: a link's URL, derived from local_path only when is_link = 1
        if (def.entity === 'attachments') {
          const linkUrl = def.fields.find((f) => f.name === 'link_url')!;
          expect(linkUrl.expr).toBe('CASE WHEN is_link = 1 THEN local_path ELSE NULL END');
        }
      });
    });
  }

  describe('ids', () => {
    it('writes a composite key as a|b and splits it back', () => {
      const def = getEntityDef('task_tags')!;
      expect(entityIdOf(def, { task_id: 't1', tag_id: 'g1' })).toBe('t1|g1');
      expect(splitEntityId(def, 't1|g1')).toEqual(['t1', 'g1']);
      expect(entityIdOf(getEntityDef('tasks')!, { id: 'abc' })).toBe('abc');
      expect(splitEntityId(getEntityDef('tasks')!, 'abc')).toEqual(['abc']);
    });
  });

  describe('wire values', () => {
    const field = (entity: string, name: string) => getEntityDef(entity)!.fields.find((f) => f.name === name)!;

    it('sends a 0/1 flag as true/false, because the phone only reads the text "true" as true', () => {
      expect(toWire(field('tasks', 'is_starred'), 1)).toBe(true);
      expect(toWire(field('tasks', 'is_starred'), 0)).toBe(false);
      expect(toWire(field('areas', 'is_default'), 1)).toBe(true);
      expect(toWire(field('tasks', 'all_day'), null)).toBeNull();
    });

    it('leaves text and numbers as they are, and NULL as null', () => {
      expect(toWire(field('tasks', 'title'), 'x')).toBe('x');
      expect(toWire(field('tasks', 'priority'), 3)).toBe(3);
      expect(toWire(field('tasks', 'sort_order'), 1024.5)).toBe(1024.5);
      expect(toWire(field('tasks', 'notes'), undefined)).toBeNull();
    });

    it('reads what the phone sends back into what the desktop stores', () => {
      expect(fromWire(field('tasks', 'is_starred'), true)).toBe(1);
      expect(fromWire(field('tasks', 'is_starred'), false)).toBe(0);
      expect(fromWire(field('tasks', 'is_starred'), 'true')).toBe(1);
      expect(fromWire(field('tasks', 'is_starred'), 1)).toBe(1);
      expect(fromWire(field('tasks', 'priority'), 3)).toBe(3);
      expect(fromWire(field('tasks', 'priority'), '2')).toBe(2);
      expect(fromWire(field('tasks', 'priority'), 'x')).toBeNull();
      expect(fromWire(field('tasks', 'sort_order'), 12.5)).toBe(12.5);
      expect(fromWire(field('tasks', 'title'), null)).toBeNull();
      expect(fromWire(field('tasks', 'title'), 'hello')).toBe('hello');
    });
  });
});

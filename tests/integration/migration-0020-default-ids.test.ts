import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { runMigrations } from '../../src/main/migrations/runner.js';

const realMigrationsDir = path.resolve(__dirname, '../../src/main/migrations');
const NOW = '2026-11-01T09:00:00.000Z';

type Row = Record<string, unknown>;

/** All rows of a table, ordered by a stable key, without the listed columns. */
function dump(db: Database.Database, table: string, orderBy: string, without: string[] = []): Row[] {
  return (db.prepare(`SELECT * FROM ${table} ORDER BY ${orderBy}`).all() as Row[]).map((row) => {
    const copy = { ...row };
    for (const col of without) delete copy[col];
    return copy;
  });
}

describe('Integration: Migration 0020 - default workspace and area ids', () => {
  let db: Database.Database;
  let tempDir: string;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-migration-0020-'));
    // Everything up to and including 0019.
    for (const file of fs.readdirSync(realMigrationsDir).filter((f) => f.endsWith('.sql') && f < '0020')) {
      fs.copyFileSync(path.join(realMigrationsDir, file), path.join(tempDir, file));
    }
    runMigrations(db, tempDir);
    expect(db.pragma('user_version', { simple: true })).toBe(19);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function applyMigration0020() {
    fs.copyFileSync(path.join(realMigrationsDir, '0020_default_ids.sql'), path.join(tempDir, '0020_default_ids.sql'));
    runMigrations(db, tempDir);
  }

  /**
   * A database shaped like the one an earlier draft of 0008 produced (found in the owner's real data): the default
   * area is 'area_personal', two areas live in a workspace 'workspace_default' next to 'ws_default', and some rows
   * point at an area that was deleted.
   */
  function makeLegacyDatabase() {
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.prepare("INSERT INTO workspaces (id, name, created_at, updated_at) VALUES ('workspace_default', 'Old', ?, ?)").run(NOW, NOW);
      db.prepare("UPDATE areas SET id = 'area_personal', workspace_id = 'workspace_default' WHERE id = 'area_default'").run();
      const area = db.prepare('INSERT INTO areas (id, workspace_id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
      area.run('area-b', 'workspace_default', 'Work', 1, NOW, NOW);
      area.run('area-c', 'ws_default', 'Home', 2, NOW, NOW);

      const project = db.prepare('INSERT INTO projects (id, name, area_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
      project.run('p-personal', 'Plan', 'area_personal', NOW, NOW);
      project.run('p-b', 'Launch', 'area-b', NOW, NOW);
      project.run('p-orphan', 'Orphan project', 'gone-area', NOW, NOW);

      const task = db.prepare(
        'INSERT INTO tasks (id, title, notes, project_id, area_id, is_trashed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      task.run('t-in-project', 'Write the plan', '<p>notes</p>', 'p-personal', 'area_personal', 0, NOW, '2026-11-02T10:00:00.000Z');
      task.run('t-loose', 'Loose in the default area', null, null, 'area_personal', 0, NOW, '2026-11-03T10:00:00.000Z');
      task.run('t-b', 'In the Work area', null, 'p-b', 'area-b', 0, NOW, '2026-11-04T10:00:00.000Z');
      task.run('t-inbox', 'Inbox item', null, null, null, 0, NOW, '2026-11-05T10:00:00.000Z');
      task.run('t-dangling-1', 'Trashed, area deleted', null, null, 'gone-area', 1, NOW, '2026-11-06T10:00:00.000Z');
      task.run('t-dangling-2', 'Trashed too', null, null, 'gone-area', 1, NOW, '2026-11-07T10:00:00.000Z');
      task.run('t-orphan-project', 'Task of the orphan project', null, 'p-orphan', 'gone-area', 0, NOW, '2026-11-08T10:00:00.000Z');

      const objective = db.prepare(
        "INSERT INTO objectives (id, title, area_id, period_start, period_end, created_at, updated_at) VALUES (?, ?, ?, '2026-10-01', '2026-12-31', ?, ?)"
      );
      objective.run('o-personal', 'Goal in the default area', 'area_personal', NOW, NOW);
      objective.run('o-orphan', 'Goal whose area was deleted', 'gone-area', NOW, NOW);
      objective.run('o-none', 'Goal without area', null, NOW, NOW);
    })();
    db.pragma('foreign_keys = ON');
    expect(db.pragma('foreign_key_check')).not.toEqual([]); // the legacy problems really are there
  }

  describe('a database with the legacy ids (like the real one)', () => {
    it('gives the default workspace and area the shared ids and repoints everything that used the old ones', () => {
      makeLegacyDatabase();
      applyMigration0020();
      expect(db.pragma('user_version', { simple: true })).toBe(20);

      expect(db.prepare('SELECT id FROM workspaces ORDER BY id').all()).toEqual([{ id: 'ws_default' }]);
      expect(db.prepare('SELECT id, workspace_id, is_default FROM areas ORDER BY id').all()).toEqual([
        { id: 'area-b', workspace_id: 'ws_default', is_default: 0 },
        { id: 'area-c', workspace_id: 'ws_default', is_default: 0 },
        { id: 'area_default', workspace_id: 'ws_default', is_default: 1 },
      ]);

      expect(db.prepare('SELECT id, area_id FROM projects ORDER BY id').all()).toEqual([
        { id: 'p-b', area_id: 'area-b' },
        { id: 'p-orphan', area_id: 'area_default' }, // its area was deleted: the default area
        { id: 'p-personal', area_id: 'area_default' },
      ]);

      expect(db.prepare('SELECT id, area_id FROM tasks ORDER BY id').all()).toEqual([
        { id: 't-b', area_id: 'area-b' },
        { id: 't-dangling-1', area_id: null }, // loose task, area deleted: no area
        { id: 't-dangling-2', area_id: null },
        { id: 't-in-project', area_id: 'area_default' },
        { id: 't-inbox', area_id: null },
        { id: 't-loose', area_id: 'area_default' },
        { id: 't-orphan-project', area_id: 'area_default' }, // follows its project
      ]);

      expect(db.prepare('SELECT id, area_id FROM objectives ORDER BY id').all()).toEqual([
        { id: 'o-none', area_id: null },
        { id: 'o-orphan', area_id: null },
        { id: 'o-personal', area_id: 'area_default' },
      ]);

      expect(db.pragma('foreign_key_check')).toEqual([]);
    });

    it('changes nothing else: no row is added or removed and no other field of a task, project or area moves', () => {
      makeLegacyDatabase();
      const before = {
        tasks: dump(db, 'tasks', 'id', ['area_id']),
        projects: dump(db, 'projects', 'id', ['area_id']),
        areas: dump(db, 'areas', 'name', ['id', 'workspace_id']),
        objectives: dump(db, 'objectives', 'id', ['area_id']),
        settings: dump(db, 'settings', 'key'),
        sections: dump(db, 'sections', 'id'),
      };

      applyMigration0020();

      expect({
        tasks: dump(db, 'tasks', 'id', ['area_id']),
        projects: dump(db, 'projects', 'id', ['area_id']),
        areas: dump(db, 'areas', 'name', ['id', 'workspace_id']),
        objectives: dump(db, 'objectives', 'id', ['area_id']),
        settings: dump(db, 'settings', 'key'),
        sections: dump(db, 'sections', 'id'),
      }).toEqual(before);
      // In particular the user-visible "last changed" times are exactly what they were.
      expect(db.prepare("SELECT updated_at FROM tasks WHERE id = 't-in-project'").get()).toEqual({
        updated_at: '2026-11-02T10:00:00.000Z',
      });
    });

    it('keeps the full-text search index in step with the tasks', () => {
      makeLegacyDatabase();
      applyMigration0020();
      expect(db.prepare("SELECT id FROM tasks_fts WHERE tasks_fts MATCH 'plan'").all()).toEqual([{ id: 't-in-project' }]);
      expect((db.prepare('SELECT COUNT(*) AS n FROM tasks_fts').get() as { n: number }).n).toBe(7);
    });

    it('puts the project-area trigger back exactly as migration 0009 defined it, and it still works', () => {
      makeLegacyDatabase();
      applyMigration0020();

      const trigger = db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_cascade_project_area_update'")
        .get() as { sql: string };
      const normalise = (s: string) => s.replace(/\s+/g, ' ').trim();
      const original = fs
        .readFileSync(path.join(realMigrationsDir, '0009_area_model_hardening.sql'), 'utf8')
        .match(/CREATE TRIGGER IF NOT EXISTS (trg_cascade_project_area_update[\s\S]*?END;)/)![1];
      expect(normalise(trigger.sql)).toBe(normalise(`CREATE TRIGGER ${original}`).replace(/;$/, ''));

      // A project moved to another area still takes its tasks with it.
      db.prepare("UPDATE projects SET area_id = 'area-c' WHERE id = 'p-personal'").run();
      expect(db.prepare("SELECT area_id FROM tasks WHERE id = 't-in-project'").get()).toEqual({ area_id: 'area-c' });
    });

    it('does nothing the second time', () => {
      makeLegacyDatabase();
      applyMigration0020();
      const after = {
        workspaces: dump(db, 'workspaces', 'id'),
        areas: dump(db, 'areas', 'id'),
        projects: dump(db, 'projects', 'id'),
        tasks: dump(db, 'tasks', 'id'),
        objectives: dump(db, 'objectives', 'id'),
      };

      const sql = fs.readFileSync(path.join(realMigrationsDir, '0020_default_ids.sql'), 'utf8');
      db.transaction(() => db.exec(sql))();

      expect({
        workspaces: dump(db, 'workspaces', 'id'),
        areas: dump(db, 'areas', 'id'),
        projects: dump(db, 'projects', 'id'),
        tasks: dump(db, 'tasks', 'id'),
        objectives: dump(db, 'objectives', 'id'),
      }).toEqual(after);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    });
  });

  describe('a database that is already right', () => {
    it('is left exactly as it was', () => {
      db.prepare("INSERT INTO projects (id, name, area_id, created_at, updated_at) VALUES ('p1', 'Plan', 'area_default', ?, ?)").run(NOW, NOW);
      db.prepare("INSERT INTO tasks (id, title, project_id, area_id, created_at, updated_at) VALUES ('t1', 'Task', 'p1', 'area_default', ?, '2026-11-02T10:00:00.000Z')").run(NOW);
      const before = {
        workspaces: dump(db, 'workspaces', 'id'),
        areas: dump(db, 'areas', 'id'),
        projects: dump(db, 'projects', 'id'),
        tasks: dump(db, 'tasks', 'id'),
      };

      applyMigration0020();

      expect(db.pragma('user_version', { simple: true })).toBe(20);
      expect({
        workspaces: dump(db, 'workspaces', 'id'),
        areas: dump(db, 'areas', 'id'),
        projects: dump(db, 'projects', 'id'),
        tasks: dump(db, 'tasks', 'id'),
      }).toEqual(before);
      expect(db.prepare("SELECT id FROM areas WHERE id = 'area_default'").get()).toBeDefined();
    });
  });

  describe('edge cases', () => {
    it('does not merge two areas when both area_personal and area_default exist', () => {
      db.prepare("INSERT INTO areas (id, workspace_id, name, sort_order, created_at, updated_at) VALUES ('area_personal', 'ws_default', 'Mine', 5, ?, ?)").run(NOW, NOW);
      db.prepare("INSERT INTO tasks (id, title, area_id, created_at, updated_at) VALUES ('t-a', 'In area_personal', 'area_personal', ?, ?)").run(NOW, NOW);
      db.prepare("INSERT INTO tasks (id, title, area_id, created_at, updated_at) VALUES ('t-b', 'In area_default', 'area_default', ?, ?)").run(NOW, NOW);

      applyMigration0020();

      expect(db.prepare('SELECT id, area_id FROM tasks ORDER BY id').all()).toEqual([
        { id: 't-a', area_id: 'area_personal' },
        { id: 't-b', area_id: 'area_default' },
      ]);
      expect(db.prepare("SELECT COUNT(*) AS n FROM areas WHERE id IN ('area_personal', 'area_default')").get()).toEqual({ n: 2 });
    });

    it('creates ws_default when only the legacy workspace exists', () => {
      db.pragma('foreign_keys = OFF');
      db.transaction(() => {
        db.prepare("UPDATE workspaces SET id = 'workspace_default' WHERE id = 'ws_default'").run();
        db.prepare("UPDATE areas SET workspace_id = 'workspace_default'").run();
      })();
      db.pragma('foreign_keys = ON');

      applyMigration0020();

      expect(db.prepare('SELECT id, name FROM workspaces').all()).toEqual([{ id: 'ws_default', name: 'Personal Workspace' }]);
      expect(db.prepare('SELECT DISTINCT workspace_id FROM areas').all()).toEqual([{ workspace_id: 'ws_default' }]);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    });

    it('does not invent an area_default when there is neither it nor area_personal', () => {
      db.pragma('foreign_keys = OFF');
      db.prepare("UPDATE areas SET id = 'some-uuid'").run();
      db.pragma('foreign_keys = ON');

      applyMigration0020();

      expect(db.prepare('SELECT id FROM areas').all()).toEqual([{ id: 'some-uuid' }]);
    });
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { runMigrations } from '../../src/main/migrations/runner.js';

const realMigrationsDir = path.resolve(__dirname, '../../src/main/migrations');
const SEED_HLC = '0000000000000-0000-00000000';

function columns(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
}

function tableExists(db: Database.Database, table: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}

describe('Integration: Migration 0019 - LAN sync foundation', () => {
  let db: Database.Database;
  let tempDir: string;

  /** Copies the real migrations whose number is below `upTo` (exclusive) into the temp folder. */
  function copyMigrations(upTo: string) {
    for (const file of fs.readdirSync(realMigrationsDir).filter((f) => f.endsWith('.sql') && f < upTo)) {
      fs.copyFileSync(path.join(realMigrationsDir, file), path.join(tempDir, file));
    }
  }

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-migration-0019-'));
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe('a fresh database', () => {
    beforeEach(() => {
      runMigrations(db, realMigrationsDir);
    });

    it('is at version 19 or later and has every sync table', () => {
      expect(db.pragma('user_version', { simple: true }) as number).toBeGreaterThanOrEqual(19);
      for (const table of [
        'sync_queue',
        'sync_field_clock',
        'sync_tombstone',
        'sync_local_state',
        'sync_peer_state',
        'sync_pending',
        'sync_conflict_log',
      ]) {
        expect(tableExists(db, table), table).toBe(true);
      }
    });

    it('gives sync_queue the outbox shape of the sync contract', () => {
      expect(columns(db, 'sync_queue')).toEqual([
        'seq',
        'id',
        'operation',
        'entity',
        'entity_id',
        'payload',
        'target_device_id',
        'created_at',
        'retry_count',
      ]);
    });

    it('numbers outbox rows in drain order, refuses a repeated id and an operation that is not upsert or delete', () => {
      const insert = db.prepare(
        `INSERT INTO sync_queue (id, operation, entity, entity_id, payload, created_at)
         VALUES (?, ?, 'tasks', 't1', '{}', '2026-11-17T10:00:00.000Z')`
      );
      insert.run('change-1', 'upsert');
      insert.run('change-2', 'delete');

      const seqs = (db.prepare('SELECT seq FROM sync_queue ORDER BY seq').all() as Array<{ seq: number }>).map((r) => r.seq);
      expect(seqs).toEqual([1, 2]);

      expect(() => insert.run('change-1', 'upsert')).toThrow(/UNIQUE/);
      expect(() => insert.run('change-3', 'insert')).toThrow(/CHECK/);
      expect(() => insert.run('change-4', 'update')).toThrow(/CHECK/);
    });

    it('never reuses a sequence number after a row is removed', () => {
      const insert = db.prepare(
        `INSERT INTO sync_queue (id, operation, entity, entity_id, payload, created_at)
         VALUES (?, 'upsert', 'tasks', 't1', '{}', '2026-11-17T10:00:00.000Z')`
      );
      insert.run('a');
      insert.run('b');
      db.prepare('DELETE FROM sync_queue').run();
      insert.run('c');
      expect((db.prepare("SELECT seq FROM sync_queue WHERE id = 'c'").get() as { seq: number }).seq).toBe(3);
    });

    it('keeps one clock per entity, row and group', () => {
      const insert = db.prepare(
        "INSERT INTO sync_field_clock (entity, entity_id, field, hlc) VALUES ('tasks', 't1', 'title', '0000000000010-0000-aaaa0001')"
      );
      insert.run();
      expect(() => insert.run()).toThrow(/UNIQUE|PRIMARY/);
    });

    it('keeps a tombstone with an optional snapshot of the deleted row', () => {
      db.prepare(
        `INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at, snapshot)
         VALUES ('tasks', 't1', '0000000000010-0000-aaaa0001', '2026-11-17T10:00:00.000Z', '{"title":"x"}')`
      ).run();
      db.prepare(
        `INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at)
         VALUES ('tasks', 't2', '0000000000010-0000-aaaa0001', '2026-11-17T10:00:00.000Z')`
      ).run();

      const rows = db.prepare('SELECT entity_id, snapshot FROM sync_tombstone ORDER BY entity_id').all();
      expect(rows).toEqual([
        { entity_id: 't1', snapshot: '{"title":"x"}' },
        { entity_id: 't2', snapshot: null },
      ]);
      expect(() =>
        db
          .prepare(
            `INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at)
             VALUES ('tasks', 't1', '0000000000011-0000-aaaa0001', '2026-11-17T10:00:00.000Z')`
          )
          .run()
      ).toThrow(/UNIQUE|PRIMARY/);
    });

    it('starts the local clock at the seed value and allows only one row', () => {
      expect(db.prepare('SELECT id, last_hlc FROM sync_local_state').all()).toEqual([{ id: 1, last_hlc: SEED_HLC }]);
      expect(() => db.prepare("INSERT INTO sync_local_state (id, last_hlc) VALUES (2, 'x')").run()).toThrow(/CHECK/);
    });

    it('ties a peer cursor to a device and removes it with the device', () => {
      db.prepare(
        `INSERT INTO devices (id, device_name, device_type, created_at)
         VALUES ('phone-1', 'Pixel', 'android', '2026-11-17T10:00:00.000Z')`
      ).run();
      db.prepare('INSERT INTO sync_peer_state (peer_device_id) VALUES (?)').run('phone-1');

      expect(db.prepare('SELECT * FROM sync_peer_state').get()).toEqual({
        peer_device_id: 'phone-1',
        last_sent_seq: 0,
        last_received_seq: 0,
        last_received_hlc: null,
        last_synced_at: null,
      });
      expect(() => db.prepare('INSERT INTO sync_peer_state (peer_device_id) VALUES (?)').run('nobody')).toThrow(/FOREIGN KEY/);

      db.prepare("DELETE FROM devices WHERE id = 'phone-1'").run();
      expect(db.prepare('SELECT COUNT(*) AS n FROM sync_peer_state').get()).toEqual({ n: 0 });
    });

    it('stores pending changes and conflict entries', () => {
      db.prepare(
        `INSERT INTO sync_pending (id, entity, entity_id, payload, waiting_for_entity, waiting_for_entity_id, received_at)
         VALUES ('p1', 'tasks', 't1', '{}', 'projects', 'proj-9', '2026-11-17T10:00:00.000Z')`
      ).run();
      db.prepare(
        `INSERT INTO sync_conflict_log (id, entity, entity_id, field, losing_value, winning_value, losing_device_id, occurred_at)
         VALUES ('c1', 'tasks', 't1', 'title', '"old"', '"new"', 'phone-1', '2026-11-17T10:00:00.000Z')`
      ).run();
      expect(db.prepare('SELECT COUNT(*) AS n FROM sync_pending').get()).toEqual({ n: 1 });
      expect(db.prepare('SELECT COUNT(*) AS n FROM sync_conflict_log').get()).toEqual({ n: 1 });
    });

    it('no longer has a bearer token column on devices', () => {
      expect(columns(db, 'devices')).toEqual([
        'id',
        'device_name',
        'device_type',
        'last_connected',
        'is_trusted',
        'created_at',
      ]);
    });

    it('has the fixed default workspace and default area that both apps agree on', () => {
      expect(db.prepare("SELECT id FROM workspaces WHERE id = 'ws_default'").get()).toEqual({ id: 'ws_default' });
      expect(db.prepare("SELECT id, workspace_id, is_default FROM areas WHERE id = 'area_default'").get()).toEqual({
        id: 'area_default',
        workspace_id: 'ws_default',
        is_default: 1,
      });
    });
  });

  describe('upgrading a database that already holds data (version 18)', () => {
    it('keeps every existing row, and the device it knew, and passes the foreign key check', () => {
      copyMigrations('0019');
      runMigrations(db, tempDir);
      expect(db.pragma('user_version', { simple: true })).toBe(18);

      const now = '2026-11-17T09:00:00.000Z';
      db.prepare("INSERT INTO projects (id, name, area_id, created_at, updated_at) VALUES ('proj-1', 'Roadmap', 'area_default', ?, ?)").run(now, now);
      db.prepare("INSERT INTO sections (id, project_id, name, created_at) VALUES ('sec-1', 'proj-1', 'Now', ?)").run(now);
      db.prepare("INSERT INTO tasks (id, title, notes, project_id, area_id, due_date, created_at, updated_at) VALUES ('task-1', 'Write the plan', '<p>notes</p>', 'proj-1', 'area_default', '2026-11-20', ?, ?)").run(now, now);
      db.prepare("INSERT INTO tasks (id, title, parent_task_id, created_at, updated_at) VALUES ('task-2', 'A subtask', 'task-1', ?, ?)").run(now, now);
      db.prepare("INSERT INTO tags (id, name, created_at) VALUES ('tag-1', 'work', ?)").run(now);
      db.prepare("INSERT INTO task_tags (task_id, tag_id) VALUES ('task-1', 'tag-1')").run();
      db.prepare("INSERT INTO reminders (id, task_id, remind_at, created_at) VALUES ('rem-1', 'task-1', '2026-11-20T08:00:00.000Z', ?)").run(now);
      db.prepare("INSERT INTO devices (id, device_name, device_type, pairing_token, created_at) VALUES ('dev-1', 'Old phone', 'android', 'token', ?)").run(now);

      const countBefore = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      const tables = ['workspaces', 'areas', 'projects', 'sections', 'tasks', 'tags', 'task_tags', 'reminders', 'devices', 'settings', 'modules'];
      const before = Object.fromEntries(tables.map((t) => [t, countBefore(t)]));
      const taskBefore = db.prepare("SELECT * FROM tasks WHERE id = 'task-1'").get();

      fs.copyFileSync(path.join(realMigrationsDir, '0019_sync_foundation.sql'), path.join(tempDir, '0019_sync_foundation.sql'));
      runMigrations(db, tempDir);
      expect(db.pragma('user_version', { simple: true })).toBe(19);

      for (const t of tables) expect(countBefore(t), t).toBe(before[t]);
      expect(db.prepare("SELECT * FROM tasks WHERE id = 'task-1'").get()).toEqual(taskBefore);
      expect(db.prepare("SELECT id, device_name, device_type, is_trusted FROM devices").all()).toEqual([
        { id: 'dev-1', device_name: 'Old phone', device_type: 'android', is_trusted: 1 },
      ]);
      expect(db.pragma('foreign_key_check')).toEqual([]);
      // The full-text index still follows the tasks table.
      expect(db.prepare("SELECT id FROM tasks_fts WHERE tasks_fts MATCH 'plan'").all()).toEqual([{ id: 'task-1' }]);
    });
  });

  describe('when the stored version does not match the real schema', () => {
    it('does not run 0019 again on a database that already has the sync tables (the outbox survives)', () => {
      runMigrations(db, realMigrationsDir);
      db.prepare(
        `INSERT INTO sync_queue (id, operation, entity, entity_id, payload, created_at)
         VALUES ('keep-me', 'upsert', 'tasks', 't1', '{}', '2026-11-17T10:00:00.000Z')`
      ).run();
      const version = db.pragma('user_version', { simple: true }) as number;

      db.pragma('user_version = 17');
      runMigrations(db, realMigrationsDir);

      expect(db.pragma('user_version', { simple: true })).toBe(version);
      expect(db.prepare('SELECT id FROM sync_queue').all()).toEqual([{ id: 'keep-me' }]);
    });

    it('applies 0019 again when a sync table is missing although the version says 19', () => {
      copyMigrations('0019');
      runMigrations(db, tempDir);
      fs.copyFileSync(path.join(realMigrationsDir, '0019_sync_foundation.sql'), path.join(tempDir, '0019_sync_foundation.sql'));
      runMigrations(db, tempDir);
      expect(db.pragma('user_version', { simple: true })).toBe(19);

      db.exec('DROP TABLE sync_pending');
      expect(tableExists(db, 'sync_pending')).toBe(false);

      // The device column is already gone, so the restored 0019 would fail on it: put it back like a restored backup would.
      db.exec("ALTER TABLE devices ADD COLUMN pairing_token TEXT NOT NULL DEFAULT ''");

      runMigrations(db, tempDir);
      expect(db.pragma('user_version', { simple: true })).toBe(19);
      expect(tableExists(db, 'sync_pending')).toBe(true);
    });
  });
});

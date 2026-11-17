import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { trackDatabase } from '../../src/main/sync/tracked-db.js';
import { bringExistingRowsUnderTracking, bringSettingsUnderTracking, clockFromTimestamp, getDeviceId, flushDirty } from '../../src/main/sync/tracker.js';
import { SYNCED_SETTING_KEYS } from '../../src/main/sync/synced-fields.js';
import { SEED_HLC, compareHlc, deviceSuffix } from '../../src/main/sync/hlc.js';

const migrationsDir = path.resolve(__dirname, '../../src/main/migrations');
const NOW = Date.parse('2026-11-17T12:00:00.000Z');

describe('Rows that existed before sync are brought under tracking once', () => {
  let db: Database.Database;

  interface QueueEntry {
    seq: number;
    operation: string;
    entity: string;
    entity_id: string;
    payload: Record<string, { value: unknown; hlc: string }>;
  }
  const queue = (): QueueEntry[] =>
    (db.prepare('SELECT * FROM sync_queue ORDER BY seq').all() as Array<Record<string, unknown>>).map((r) => ({ ...(r as unknown as QueueEntry), payload: JSON.parse(r.payload as string) }));
  const queueOf = (entity: string, id: string) => queue().filter((q) => q.entity === entity && q.entity_id === id);

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, migrationsDir);
    db.prepare('DELETE FROM sync_queue').run();
    db.prepare('DELETE FROM sync_dirty').run();
    db.prepare('DELETE FROM sync_field_clock').run();
    db.prepare('DELETE FROM sync_shadow').run();
  });

  afterEach(() => db.close());

  /** How many of the settings the migrations seed are on the sync allowlist (they are tracked with the rest). */
  function syncedSettings(): number {
    const keys = SYNCED_SETTING_KEYS.map((k) => `'${k}'`).join(', ');
    return (db.prepare(`SELECT COUNT(*) AS n FROM settings WHERE key IN (${keys})`).get() as { n: number }).n;
  }

  function legacyRows() {
    // Written by an older version of the app: nobody tracked it.
    db.prepare("INSERT INTO projects (id, name, area_id, created_at, updated_at) VALUES ('p1', 'Plan', 'area_default', '2026-10-01T08:00:00.000Z', '2026-10-05T08:00:00.000Z')").run();
    const task = db.prepare('INSERT INTO tasks (id, title, parent_task_id, project_id, area_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    // The subtask is stored before its parent (rowid order), as it can be in a real database: the parent must still go first.
    db.pragma('foreign_keys = OFF');
    task.run('t-child', 'Child', 't-parent', 'p1', 'area_default', '2026-10-02T08:00:00.000Z', '2026-10-03T08:00:00.000Z');
    db.pragma('foreign_keys = ON');
    task.run('t-parent', 'Parent', null, 'p1', 'area_default', '2026-10-02T08:00:00.000Z', '2026-10-04 09:30:00'); // SQLite's own format, UTC
    task.run('t-odd', 'Odd stamp', null, null, null, '', 'not a date');
    db.prepare("INSERT INTO tags (id, name, created_at) VALUES ('g1', 'work', '2026-10-06T08:00:00.000Z')").run();
    db.prepare("INSERT INTO task_tags (task_id, tag_id) VALUES ('t-parent', 'g1')").run();
  }

  it('gives every row a clock dated by its own updated_at, and one outbox entry the first sync will send', () => {
    legacyRows();
    const device = getDeviceId(db);

    const result = bringExistingRowsUnderTracking(db, { now: () => NOW });

    // the default area, the project, 3 tasks, the tag and the link, and the allowlisted settings the migrations seed
    expect(result).toEqual({ rows: 7 + syncedSettings() });
    const parent = queueOf('tasks', 't-parent')[0];
    expect(parent.operation).toBe('upsert');
    const stamps = new Set(Object.values(parent.payload).map((f) => f.hlc));
    expect(stamps).toEqual(new Set([`${String(Date.parse('2026-10-04T09:30:00Z')).padStart(13, '0')}-0000-${deviceSuffix(device)}`]));
    expect(Object.values(queueOf('tasks', 't-child')[0].payload)[0].hlc.startsWith(String(Date.parse('2026-10-03T08:00:00.000Z')))).toBe(true);
    expect(Object.values(queueOf('projects', 'p1')[0].payload)[0].hlc.startsWith(String(Date.parse('2026-10-05T08:00:00.000Z')))).toBe(true);
    // a tag has only created_at
    expect(Object.values(queueOf('tags', 'g1')[0].payload)[0].hlc.startsWith(String(Date.parse('2026-10-06T08:00:00.000Z')))).toBe(true);
  });

  it('gives a row with no usable date the seed clock, and a link too', () => {
    legacyRows();
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    expect(new Set(Object.values(queueOf('tasks', 't-odd')[0].payload).map((f) => f.hlc))).toEqual(new Set([SEED_HLC]));
    expect(queueOf('task_tags', 't-parent|g1')[0].payload).toEqual({ present: { value: true, hlc: SEED_HLC } });
  });

  it('never dates a row in the future', () => {
    expect(clockFromTimestamp('2099-01-01T00:00:00.000Z', 'aaaa0001', NOW)).toBe(`${NOW}-0000-aaaa0001`);
    expect(clockFromTimestamp('2026-11-01 09:00:00', 'aaaa0001', NOW)).toBe(`${Date.parse('2026-11-01T09:00:00Z')}-0000-aaaa0001`);
    expect(clockFromTimestamp(null, 'aaaa0001', NOW)).toBe(SEED_HLC);
    expect(clockFromTimestamp('', 'aaaa0001', NOW)).toBe(SEED_HLC);
    expect(clockFromTimestamp('garbage', 'aaaa0001', NOW)).toBe(SEED_HLC);
  });

  it('sends parents before their subtasks and areas before what is in them', () => {
    legacyRows();
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    const order = queue().map((q) => `${q.entity}:${q.entity_id}`);
    expect(order.indexOf('tasks:t-parent')).toBeLessThan(order.indexOf('tasks:t-child'));
    expect(order.indexOf('areas:area_default')).toBeLessThan(order.indexOf('projects:p1'));
    expect(order.indexOf('projects:p1')).toBeLessThan(order.indexOf('tasks:t-parent'));
    expect(order.indexOf('tags:g1')).toBeLessThan(order.indexOf('task_tags:t-parent|g1'));
  });

  it('fills the field clocks, the shadow copies and the baseline mark, and leaves nothing marked', () => {
    legacyRows();
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    expect((db.prepare("SELECT COUNT(*) AS n FROM sync_field_clock WHERE entity = 'tasks' AND entity_id = 't-parent'").get() as { n: number }).n).toBeGreaterThan(10);
    expect((db.prepare('SELECT COUNT(*) AS n FROM sync_shadow').get() as { n: number }).n).toBe(7 + syncedSettings());
    expect(db.prepare('SELECT COUNT(*) AS n FROM sync_dirty').get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM sync_meta WHERE key = 'tracking_baseline'").get()).toEqual({ n: 1 });
  });

  it('does nothing the second time', () => {
    legacyRows();
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    const queued = queue().length;
    expect(bringExistingRowsUnderTracking(db, { now: () => NOW })).toBeNull();
    expect(queue()).toHaveLength(queued);
  });

  it('leaves later edits looking like edits: only the changed field, newer than the baseline clock', () => {
    legacyRows();
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    const tracked = trackDatabase(db);
    const queued = queue().length;

    tracked.prepare("UPDATE tasks SET title = 'Parent, renamed' WHERE id = 't-parent'").run();

    const added = queue().slice(queued);
    expect(added).toHaveLength(1);
    expect(Object.keys(added[0].payload)).toEqual(['title']);
    const baseline = Object.values(queueOf('tasks', 't-parent')[0].payload)[0].hlc;
    expect(compareHlc(added[0].payload.title.hlc, baseline)).toBeGreaterThan(0);
  });

  it('does not touch a database that has no sync tables', () => {
    const old = new Database(':memory:');
    try {
      old.exec('CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)');
      expect(bringExistingRowsUnderTracking(old)).toBeNull();
    } finally {
      old.close();
    }
  });

  it('picks up rows written by raw SQL after the baseline when anything flushes', () => {
    bringExistingRowsUnderTracking(db, { now: () => NOW });
    db.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('late', 'Late', 'x', 'x')").run();
    expect(flushDirty(db)).toEqual({ examined: 1, queued: 1 });
  });
});

describe('The synced settings are brought under tracking after the rest (migration 0022)', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
  });
  afterEach(() => db.close());

  it('does it once for a database that was tracked before, with the seed clock, and only for the keys on the allowlist', () => {
    bringExistingRowsUnderTracking(db); // the first baseline (it already takes the allowlisted settings of a new database)
    db.prepare('DELETE FROM sync_queue').run();
    db.prepare("DELETE FROM sync_shadow WHERE entity = 'settings'").run();
    db.prepare("DELETE FROM sync_field_clock WHERE entity = 'settings'").run();
    db.prepare("DELETE FROM sync_meta WHERE key = 'tracking_baseline_settings'").run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('sidebar_show_all_tasks', 'true')").run(); // never synced

    const first = bringSettingsUnderTracking(db);
    expect(first!.rows).toBeGreaterThan(0);
    expect(first!.rows).toBeLessThanOrEqual(SYNCED_SETTING_KEYS.length);
    const queued = db.prepare("SELECT entity_id, payload FROM sync_queue WHERE entity = 'settings'").all() as Array<{ entity_id: string; payload: string }>;
    expect(queued.map((q) => q.entity_id).every((k) => SYNCED_SETTING_KEYS.includes(k))).toBe(true);
    for (const q of queued) expect(JSON.parse(q.payload).value.hlc).toBe(SEED_HLC); // anything a person does later beats it
    expect(db.prepare("SELECT COUNT(*) AS n FROM sync_shadow WHERE entity = 'settings' AND entity_id = 'sidebar_show_all_tasks'").get()).toEqual({ n: 0 });
    expect(bringSettingsUnderTracking(db)).toBeNull(); // once
  });
});

describe('The app database is wired for tracking (initDb)', () => {
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-db-wiring-'));
  });
  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('tracks writes made through getDb(), brings old rows under tracking on the first start only, and flushes on close', async () => {
    const { initDb, getDb, closeDb } = await import('../../src/main/repositories/db.js');
    const file = path.join(folder, 'os11.db');

    // Start 1: an old database (migrations 0001-0018 only), with data from before sync.
    const oldDir = fs.mkdtempSync(path.join(folder, 'old-migrations-'));
    for (const f of fs.readdirSync(migrationsDir).filter((x) => x.endsWith('.sql') && parseInt(x.slice(0, 4), 10) <= 18)) {
      fs.copyFileSync(path.join(migrationsDir, f), path.join(oldDir, f));
    }
    const legacy = new Database(file);
    legacy.pragma('foreign_keys = ON');
    runMigrations(legacy, oldDir);
    legacy.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('old-1', 'From before', '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')").run();
    legacy.close();

    // Start 2: the app opens it. Migrations 0019-0021 run and the old row is brought under tracking.
    const db = initDb(file);
    try {
      expect(db.pragma('user_version', { simple: true })).toBeGreaterThanOrEqual(21);
      const oldRowEntries = db.prepare("SELECT COUNT(*) AS n FROM sync_queue WHERE entity = 'tasks' AND entity_id = 'old-1'").get();
      expect(oldRowEntries).toEqual({ n: 1 });

      // A write through the app's handle is tracked at once.
      getDb().prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('new-1', 'After', 'x', 'x')").run();
      expect(db.prepare("SELECT COUNT(*) AS n FROM sync_queue WHERE entity = 'tasks' AND entity_id = 'new-1'").get()).toEqual({ n: 1 });
    } finally {
      closeDb();
    }

    // Start 3: opening it again adds nothing for the old row.
    const again = initDb(file);
    try {
      expect(again.prepare("SELECT COUNT(*) AS n FROM sync_queue WHERE entity = 'tasks' AND entity_id = 'old-1'").get()).toEqual({ n: 1 });
    } finally {
      closeDb();
    }
  });
});

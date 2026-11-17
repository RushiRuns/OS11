import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { runMigrations } from '../../src/main/migrations/runner.js';

const realMigrationsDir = path.resolve(__dirname, '../../src/main/migrations');

describe('Integration: the backup the runner makes before a migration', () => {
  let folder: string;
  let migrationsDir: string;
  let dbFile: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-backup-test-'));
    migrationsDir = path.join(folder, 'migrations');
    fs.mkdirSync(migrationsDir);
    dbFile = path.join(folder, 'os11.db');
    // Everything below 0019 is already applied; 0019 is the pending migration.
    for (const file of fs.readdirSync(realMigrationsDir).filter((f) => f.endsWith('.sql') && f < '0019')) {
      fs.copyFileSync(path.join(realMigrationsDir, file), path.join(migrationsDir, file));
    }
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('contains the newest writes, even when they are still only in the write-ahead log', () => {
    const db = new Database(dbFile);
    try {
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      runMigrations(db, migrationsDir);
      expect(db.pragma('user_version', { simple: true })).toBe(18);

      // Like the app: a write after the last checkpoint lives in the -wal file, not in the main file.
      db.prepare("INSERT INTO settings (key, value) VALUES ('wal_probe', '\"newest write\"')").run();
      expect(fs.statSync(`${dbFile}-wal`).size).toBeGreaterThan(0);
      const mainFileHasIt = (() => {
        const copy = path.join(folder, 'main-file-only.db');
        fs.copyFileSync(dbFile, copy); // the main file alone, the way the old backup copied it
        const probe = new Database(copy, { readonly: true });
        try {
          return Boolean(probe.prepare("SELECT 1 FROM settings WHERE key = 'wal_probe'").get());
        } finally {
          probe.close();
        }
      })();
      expect(mainFileHasIt, 'the probe write must only be in the WAL for this test to mean anything').toBe(false);

      fs.copyFileSync(path.join(realMigrationsDir, '0019_sync_foundation.sql'), path.join(migrationsDir, '0019_sync_foundation.sql'));
      runMigrations(db, migrationsDir);
      expect(db.pragma('user_version', { simple: true })).toBe(19);
    } finally {
      db.close();
    }

    const backup = new Database(`${dbFile}.pre-v19.bak`, { readonly: true });
    try {
      expect(backup.pragma('user_version', { simple: true })).toBe(18);
      expect(backup.prepare("SELECT value FROM settings WHERE key = 'wal_probe'").get()).toEqual({ value: '"newest write"' });
      expect(backup.pragma('integrity_check', { simple: true })).toBe('ok');
    } finally {
      backup.close();
    }
  });
});

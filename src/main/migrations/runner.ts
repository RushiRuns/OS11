import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

function hasTable(db: Database.Database, tableName: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(tableName);
  return Boolean(row);
}

function hasColumn(db: Database.Database, tableName: string, columnName: string): boolean {
  if (!hasTable(db, tableName)) return false;
  const cols = db.pragma(`table_info(${tableName})`) as Array<{ name: string }>;
  return cols.some((c) => c.name === columnName);
}

function hasIndex(db: Database.Database, indexName: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?").get(indexName);
  return Boolean(row);
}

function hasRow(db: Database.Database, tableName: string, columnName: string, value: string): boolean {
  if (!hasTable(db, tableName)) return false;
  const row = db.prepare(`SELECT 1 FROM ${tableName} WHERE ${columnName} = ? LIMIT 1`).get(value);
  return Boolean(row);
}

function hasV18Schema(db: Database.Database): boolean {
  return (
    hasTable(db, 'objectives') &&
    hasTable(db, 'key_results') &&
    hasTable(db, 'kr_check_ins') &&
    hasTable(db, 'kr_habit_logs') &&
    hasColumn(db, 'tasks', 'key_result_id') &&
    hasColumn(db, 'projects', 'key_result_id')
  );
}

// Migration 0019 (LAN sync foundation). Only the sync tables are checked, never devices.pairing_token: if this check
// demoted a database to 18, 0019 would run again and DROP the outbox, so it must not be fooled by anything but a
// really missing table.
function hasV19Schema(db: Database.Database): boolean {
  return (
    hasColumn(db, 'sync_queue', 'seq') &&
    hasTable(db, 'sync_field_clock') &&
    hasTable(db, 'sync_tombstone') &&
    hasTable(db, 'sync_local_state') &&
    hasTable(db, 'sync_peer_state') &&
    hasTable(db, 'sync_pending') &&
    hasTable(db, 'sync_conflict_log')
  );
}

function reconcileSchemaVersion(db: Database.Database, recordedVersion: number): number {
  let verifiedVersion = recordedVersion > 0 ? recordedVersion : 0;

  // A database that already has the sync tables must never run 0019 again: it would drop a filled outbox.
  if (verifiedVersion < 19 && hasV19Schema(db)) {
    verifiedVersion = 19;
  }

  if (verifiedVersion >= 19 && !hasV19Schema(db)) {
    verifiedVersion = 18;
  }

  if (verifiedVersion < 18 && hasV18Schema(db)) {
    verifiedVersion = 18;
  }

  if (verifiedVersion <= 0) return 0;

  if (verifiedVersion >= 18 && !hasV18Schema(db)) {
    verifiedVersion = 17;
  }

  if (
    verifiedVersion >= 17 &&
    (!hasTable(db, 'custom_groups') ||
      !hasTable(db, 'custom_group_sections') ||
      !hasTable(db, 'project_group_overrides') ||
      !hasTable(db, 'task_custom_values'))
  ) {
    verifiedVersion = 16;
  }

  if (
    verifiedVersion >= 16 &&
    verifiedVersion < 18 &&
    (!hasTable(db, 'goal_progress_logs') || !hasIndex(db, 'idx_goal_progress_logs_goal_id'))
  ) {
    verifiedVersion = 15;
  }

  if (
    verifiedVersion >= 15 &&
    verifiedVersion < 18 &&
    (!hasColumn(db, 'goals', 'longest_streak') || !hasTable(db, 'goal_habit_logs') || !hasIndex(db, 'idx_goal_habit_logs_goal'))
  ) {
    verifiedVersion = 14;
  }

  if (
    verifiedVersion >= 14 &&
    verifiedVersion < 18 &&
    (!hasColumn(db, 'goals', 'parent_goal_id') || !hasColumn(db, 'goals', 'category') || !hasIndex(db, 'idx_goals_parent_goal_id'))
  ) {
    verifiedVersion = 13;
  }

  if (
    verifiedVersion >= 13 &&
    verifiedVersion < 18 &&
    (!hasColumn(db, 'goals', 'status') || !hasColumn(db, 'goals', 'completed_at') || !hasIndex(db, 'idx_goals_status'))
  ) {
    verifiedVersion = 12;
  }

  if (
    verifiedVersion >= 12 &&
    (
      !hasColumn(db, 'tasks', 'bucket') ||
      !hasColumn(db, 'tasks', 'waiting_on') ||
      !hasColumn(db, 'tasks', 'waiting_since') ||
      !hasColumn(db, 'tasks', 'follow_up_date') ||
      !hasColumn(db, 'tasks', 'follow_up_notified_on') ||
      !hasColumn(db, 'tasks', 'reviewed_at') ||
      !hasColumn(db, 'projects', 'is_someday') ||
      !hasColumn(db, 'projects', 'reviewed_at') ||
      !hasIndex(db, 'idx_tasks_bucket') ||
      !hasIndex(db, 'idx_tasks_waiting') ||
      !hasIndex(db, 'idx_tasks_inbox') ||
      !hasIndex(db, 'idx_projects_someday') ||
      !hasRow(db, 'modules', 'module_name', 'anytime') ||
      !hasRow(db, 'modules', 'module_name', 'someday') ||
      !hasRow(db, 'modules', 'module_name', 'waiting_for') ||
      !hasRow(db, 'settings', 'key', 'gtd_someday_review_interval_days') ||
      !hasRow(db, 'settings', 'key', 'gtd_auto_clear_waiting_on_complete')
    )
  ) {
    verifiedVersion = 11;
  }
  if (
    verifiedVersion >= 11 &&
    (!hasColumn(db, 'tasks', 'scheduled_start_min') || !hasColumn(db, 'tasks', 'scheduled_duration_min'))
  ) {
    verifiedVersion = 10;
  }
  if (verifiedVersion >= 10 && !hasColumn(db, 'projects', 'views')) {
    verifiedVersion = 9;
  }
  if (verifiedVersion >= 9 && !hasColumn(db, 'areas', 'is_default')) {
    verifiedVersion = 8;
  }
  if (verifiedVersion >= 8 && !hasTable(db, 'areas')) {
    verifiedVersion = 7;
  }
  if (verifiedVersion >= 7 && !hasTable(db, 'lists')) {
    verifiedVersion = 6;
  }
  if (verifiedVersion >= 6 && !hasColumn(db, 'lists', 'is_pinned')) {
    verifiedVersion = 5;
  }
  if (verifiedVersion >= 5 && !hasColumn(db, 'projects', 'group_id')) {
    verifiedVersion = 4;
  }
  if (verifiedVersion >= 4 && !hasTable(db, 'task_history')) {
    verifiedVersion = 3;
  }
  if (verifiedVersion >= 3 && !hasColumn(db, 'attachments', 'is_link')) {
    verifiedVersion = 2;
  }
  if (verifiedVersion >= 2 && !hasColumn(db, 'tasks', 'is_habit')) {
    verifiedVersion = 1;
  }
  if (verifiedVersion >= 1 && !hasTable(db, 'tasks')) {
    verifiedVersion = 0;
  }

  if (verifiedVersion !== recordedVersion) {
    console.warn(
      `[OS11 Migration] Schema desynchronization detected: recorded user_version is ${recordedVersion}, but physical schema is at v${verifiedVersion}. Re-aligning version.`
    );
    db.pragma(`user_version = ${verifiedVersion}`);
  }

  return verifiedVersion;
}

export function runMigrations(db: Database.Database, migrationsDir: string): void {
  const recordedVersion = (db.pragma('user_version', { simple: true }) as number) ?? 0;
  const currentVersion = reconcileSchemaVersion(db, recordedVersion);

  if (!fs.existsSync(migrationsDir)) {
    return;
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const versionMatch = file.match(/^(\d+)_/);
    if (!versionMatch) continue;

    const fileVersion = parseInt(versionMatch[1], 10);
    if (fileVersion > currentVersion) {
      // Create backup before applying migration on real database files
      if (db.name && db.name !== ':memory:' && fs.existsSync(db.name)) {
        try {
          // In WAL mode the newest writes can sit in the -wal file while the main file is days old. Fold them into
          // the main file first, or the copy below would be a stale backup.
          try {
            db.pragma('wal_checkpoint(TRUNCATE)');
          } catch {
            // Not fatal: the copy below is still made.
          }
          const backupPath = `${db.name}.pre-v${fileVersion}.bak`;
          fs.copyFileSync(db.name, backupPath);
          console.log(`[OS11 Migration] Backed up database to ${backupPath}`);
        } catch (backupErr) {
          console.warn('[OS11 Migration] Database backup failed, proceeding with caution:', backupErr);
        }
      }

      console.log(`[OS11 Migration] Applying ${file} (target v${fileVersion})...`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      
      const applyMigration = db.transaction(() => {
        try {
          db.exec(sql);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('duplicate column')) {
            throw err;
          }
        }
        db.pragma(`user_version = ${fileVersion}`);
      });
      
      applyMigration();
      console.log(`[OS11 Migration] Successfully applied ${file}. Current version: ${fileVersion}`);
    }
  }
}


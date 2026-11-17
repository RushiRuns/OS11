-- ============================================================
-- Migration 0022: change tracking for the synced settings (ADR-0011, step D8)
--
-- SYNC.md section 7 and SCHEMA.md: of all settings only an allowlist travels, as `settings` entities keyed by `key` with one
-- field, `value` (the JSON text as stored). These triggers mark a row of `settings` for tracking only when its key is on
-- the allowlist, so a sidebar preference or a theme never reaches the outbox. The list is the same as
-- SYNCED_SETTING_KEYS in src/main/sync/synced-fields.ts (a test checks that) and as the Android
-- TrackedWriter.SYNCED_SETTINGS_ALLOWLIST. Adds triggers only; no data change.
-- ============================================================

CREATE TRIGGER IF NOT EXISTS trg_sync_settings_ai AFTER INSERT ON settings
WHEN NEW.key IN ('day_starts_at', 'pomodoro_work_minutes', 'pomodoro_break_minutes', 'pomodoro_long_break_minutes', 'pomodoro_sessions_before_long_break', 'waiting_stale_days', 'follow_up_notify_time')
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'settings', NEW.key
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'settings' AND entity_id = NEW.key);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_settings_au AFTER UPDATE OF key, value ON settings
WHEN NEW.key IN ('day_starts_at', 'pomodoro_work_minutes', 'pomodoro_break_minutes', 'pomodoro_long_break_minutes', 'pomodoro_sessions_before_long_break', 'waiting_stale_days', 'follow_up_notify_time')
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'settings', NEW.key
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'settings' AND entity_id = NEW.key);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_settings_ad AFTER DELETE ON settings
WHEN OLD.key IN ('day_starts_at', 'pomodoro_work_minutes', 'pomodoro_break_minutes', 'pomodoro_long_break_minutes', 'pomodoro_sessions_before_long_break', 'waiting_stale_days', 'follow_up_notify_time')
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'settings', OLD.key
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'settings' AND entity_id = OLD.key);
END;

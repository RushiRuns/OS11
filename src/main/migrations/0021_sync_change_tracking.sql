-- ============================================================
-- Migration 0021: change tracking for LAN sync (ADR-0011, "Order of work" step 1)
--
-- How a local write reaches the outbox: every write to a synced table, by any code, marks the row in sync_dirty
-- (the triggers below, which also fire for foreign key cascades and for the other triggers' writes). One function
-- (src/main/sync/tracker.ts) then compares each marked row with sync_shadow, the last state it recorded, and stamps the
-- clocks, appends the outbox entry and writes the tombstone. So no write path can forget to be tracked.
--
--   sync_dirty   rows changed since they were last tracked. Written by the triggers, cleared by the tracker.
--   sync_shadow  the synced fields of every tracked row as the last tracker run saw them (JSON). It is what a change is
--                compared with, and the snapshot kept next to a tombstone (ADR-0011 item 16).
--   sync_meta    small facts about sync that are not a setting, such as "existing rows were brought under tracking".
--
-- The columns of each UPDATE trigger are the synced columns of src/main/sync/synced-fields.ts; a test checks that they
-- match. A column that is not listed (a per-device one) never marks a row. Adds tables and triggers only; no data change.
-- ============================================================

CREATE TABLE IF NOT EXISTS sync_dirty (
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS sync_shadow (
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  data      TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS sync_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- areas
CREATE TRIGGER IF NOT EXISTS trg_sync_areas_ai AFTER INSERT ON areas
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'areas', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'areas' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_areas_au AFTER UPDATE OF id, workspace_id, name, icon, color, sort_order, is_default ON areas
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'areas', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'areas' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'areas', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'areas' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_areas_ad AFTER DELETE ON areas
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'areas', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'areas' AND entity_id = OLD.id);
END;

-- projects
CREATE TRIGGER IF NOT EXISTS trg_sync_projects_ai AFTER INSERT ON projects
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'projects', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'projects' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_projects_au AFTER UPDATE OF id, area_id, name, description, color, icon, status, due_date, default_view, is_someday, reviewed_at, sort_order ON projects
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'projects', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'projects' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'projects', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'projects' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_projects_ad AFTER DELETE ON projects
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'projects', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'projects' AND entity_id = OLD.id);
END;

-- sections
CREATE TRIGGER IF NOT EXISTS trg_sync_sections_ai AFTER INSERT ON sections
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'sections', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'sections' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_sections_au AFTER UPDATE OF id, project_id, name, sort_order ON sections
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'sections', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'sections' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'sections', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'sections' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_sections_ad AFTER DELETE ON sections
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'sections', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'sections' AND entity_id = OLD.id);
END;

-- tags
CREATE TRIGGER IF NOT EXISTS trg_sync_tags_ai AFTER INSERT ON tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tags', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tags' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_tags_au AFTER UPDATE OF id, name, color, parent_tag_id, sort_order ON tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tags', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tags' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tags', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tags' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_tags_ad AFTER DELETE ON tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tags', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tags' AND entity_id = OLD.id);
END;

-- milestones
CREATE TRIGGER IF NOT EXISTS trg_sync_milestones_ai AFTER INSERT ON milestones
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'milestones', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'milestones' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_milestones_au AFTER UPDATE OF id, project_id, title, due_date, is_completed, sort_order ON milestones
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'milestones', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'milestones' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'milestones', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'milestones' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_milestones_ad AFTER DELETE ON milestones
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'milestones', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'milestones' AND entity_id = OLD.id);
END;

-- tasks
CREATE TRIGGER IF NOT EXISTS trg_sync_tasks_ai AFTER INSERT ON tasks
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tasks', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tasks' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_tasks_au AFTER UPDATE OF id, title, notes, area_id, project_id, section_id, parent_task_id, due_date, due_time, all_day, recurrence_rule, recurrence_basis, priority, is_starred, is_completed, completed_at, estimated_minutes, sort_order, my_day_date, scheduled_start_min, scheduled_duration_min, bucket, waiting_on, waiting_since, follow_up_date, reviewed_at, is_trashed, trashed_at ON tasks
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tasks', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tasks' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tasks', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tasks' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_tasks_ad AFTER DELETE ON tasks
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'tasks', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'tasks' AND entity_id = OLD.id);
END;

-- reminders
CREATE TRIGGER IF NOT EXISTS trg_sync_reminders_ai AFTER INSERT ON reminders
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'reminders', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'reminders' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_reminders_au AFTER UPDATE OF id, task_id, remind_at ON reminders
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'reminders', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'reminders' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'reminders', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'reminders' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_reminders_ad AFTER DELETE ON reminders
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'reminders', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'reminders' AND entity_id = OLD.id);
END;

-- attachments
CREATE TRIGGER IF NOT EXISTS trg_sync_attachments_ai AFTER INSERT ON attachments
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'attachments', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'attachments' AND entity_id = NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_attachments_au AFTER UPDATE OF id, task_id, filename, original_name, mime_type, size_bytes, is_link, local_path ON attachments
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'attachments', NEW.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'attachments' AND entity_id = NEW.id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'attachments', OLD.id
  WHERE OLD.id IS NOT NEW.id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'attachments' AND entity_id = OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_attachments_ad AFTER DELETE ON attachments
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'attachments', OLD.id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'attachments' AND entity_id = OLD.id);
END;

-- task_tags
CREATE TRIGGER IF NOT EXISTS trg_sync_task_tags_ai AFTER INSERT ON task_tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_tags', NEW.task_id || '|' || NEW.tag_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_tags' AND entity_id = NEW.task_id || '|' || NEW.tag_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_task_tags_au AFTER UPDATE OF task_id, tag_id ON task_tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_tags', NEW.task_id || '|' || NEW.tag_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_tags' AND entity_id = NEW.task_id || '|' || NEW.tag_id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_tags', OLD.task_id || '|' || OLD.tag_id
  WHERE OLD.task_id || '|' || OLD.tag_id IS NOT NEW.task_id || '|' || NEW.tag_id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_tags' AND entity_id = OLD.task_id || '|' || OLD.tag_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_task_tags_ad AFTER DELETE ON task_tags
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_tags', OLD.task_id || '|' || OLD.tag_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_tags' AND entity_id = OLD.task_id || '|' || OLD.tag_id);
END;

-- task_dependencies
CREATE TRIGGER IF NOT EXISTS trg_sync_task_dependencies_ai AFTER INSERT ON task_dependencies
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_dependencies', NEW.task_id || '|' || NEW.depends_on_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_dependencies' AND entity_id = NEW.task_id || '|' || NEW.depends_on_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_task_dependencies_au AFTER UPDATE OF task_id, depends_on_id ON task_dependencies
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_dependencies', NEW.task_id || '|' || NEW.depends_on_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_dependencies' AND entity_id = NEW.task_id || '|' || NEW.depends_on_id);
  -- the key itself changed: the old key is a delete and the new one a create
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_dependencies', OLD.task_id || '|' || OLD.depends_on_id
  WHERE OLD.task_id || '|' || OLD.depends_on_id IS NOT NEW.task_id || '|' || NEW.depends_on_id AND NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_dependencies' AND entity_id = OLD.task_id || '|' || OLD.depends_on_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_sync_task_dependencies_ad AFTER DELETE ON task_dependencies
BEGIN
  INSERT INTO sync_dirty (entity, entity_id)
  SELECT 'task_dependencies', OLD.task_id || '|' || OLD.depends_on_id
  WHERE NOT EXISTS (SELECT 1 FROM sync_dirty WHERE entity = 'task_dependencies' AND entity_id = OLD.task_id || '|' || OLD.depends_on_id);
END;


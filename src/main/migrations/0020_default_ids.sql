-- ============================================================
-- Migration 0020: the default workspace and the default area get the fixed ids both apps share
-- (ADR-0011 item 7, amended 2026-11-17; Android SCHEMA.md "Deterministic IDs").
--
-- Data only: no table changes. Why it is needed: migration 0008 says the default workspace is 'ws_default' and the
-- default area 'area_default', but a database that was migrated by an earlier draft of 0008 holds 'workspace_default'
-- and 'area_personal' instead (found on a copy of the owner's real database, 2026-11-17). The phone only accepts an
-- area whose workspace it knows, so those rows would never arrive there. Databases created by the committed 0008 are
-- already right and are left alone: every statement below does nothing when there is nothing to fix.
--
-- What it does, in order:
--   1. Moves every area of workspace 'workspace_default' into 'ws_default' and removes the empty old workspace.
--   2. Renames the area 'area_personal' to 'area_default' (unless 'area_default' already exists, in which case the two
--      areas are NOT merged) and repoints its projects, tasks and goals.
--   3. Repairs references to an area that no longer exists: a project goes to the default area (the rule 0008 used),
--      its tasks follow their project, a loose task or a goal gets no area.
--
-- It does not touch updated_at or any other field of a task, project or area: nothing the user can see changes.
-- Human review: modifies foreign key values of existing rows (approved by the owner on 2026-11-17). The runner makes a
-- .pre-v20.bak copy of the database file before it runs.
-- ============================================================

-- The renames below change a parent key before the rows that point at it; check the foreign keys at COMMIT instead of
-- after each statement. (Reset automatically at the end of the transaction the runner wraps around this file.)
PRAGMA defer_foreign_keys = ON;

-- This trigger would rewrite updated_at of every task of a project whose area changes. Recreated unchanged at the end.
DROP TRIGGER IF EXISTS trg_cascade_project_area_update;

-- 1. Workspace
INSERT OR IGNORE INTO workspaces (id, name, created_at, updated_at)
SELECT 'ws_default', 'Personal Workspace', datetime('now'), datetime('now')
WHERE EXISTS (SELECT 1 FROM workspaces WHERE id = 'workspace_default')
   OR EXISTS (SELECT 1 FROM areas WHERE workspace_id = 'workspace_default');

UPDATE areas SET workspace_id = 'ws_default' WHERE workspace_id = 'workspace_default';

DELETE FROM workspaces
WHERE id = 'workspace_default'
  AND NOT EXISTS (SELECT 1 FROM areas WHERE workspace_id = 'workspace_default');

-- 2. Default area
UPDATE areas SET id = 'area_default'
WHERE id = 'area_personal'
  AND NOT EXISTS (SELECT 1 FROM areas WHERE id = 'area_default');

-- Only when the rename happened (area_default exists and area_personal is gone).
UPDATE projects SET area_id = 'area_default'
WHERE area_id = 'area_personal'
  AND EXISTS (SELECT 1 FROM areas WHERE id = 'area_default')
  AND NOT EXISTS (SELECT 1 FROM areas WHERE id = 'area_personal');

UPDATE tasks SET area_id = 'area_default'
WHERE area_id = 'area_personal'
  AND EXISTS (SELECT 1 FROM areas WHERE id = 'area_default')
  AND NOT EXISTS (SELECT 1 FROM areas WHERE id = 'area_personal');

UPDATE objectives SET area_id = 'area_default'
WHERE area_id = 'area_personal'
  AND EXISTS (SELECT 1 FROM areas WHERE id = 'area_default')
  AND NOT EXISTS (SELECT 1 FROM areas WHERE id = 'area_personal');

-- 3. References to an area that does not exist (left behind by an old delete)
UPDATE projects
SET area_id = (SELECT id FROM areas WHERE id = 'area_default')
WHERE area_id IS NOT NULL AND area_id NOT IN (SELECT id FROM areas);

UPDATE tasks
SET area_id = (SELECT p.area_id FROM projects p WHERE p.id = tasks.project_id)
WHERE area_id IS NOT NULL AND area_id NOT IN (SELECT id FROM areas);

UPDATE objectives
SET area_id = NULL
WHERE area_id IS NOT NULL AND area_id NOT IN (SELECT id FROM areas);

-- The trigger of migration 0009, exactly as it was.
CREATE TRIGGER trg_cascade_project_area_update
AFTER UPDATE OF area_id ON projects
FOR EACH ROW
WHEN NEW.area_id IS NOT NULL AND (OLD.area_id IS NULL OR NEW.area_id != OLD.area_id)
BEGIN
  UPDATE tasks
  SET area_id = NEW.area_id,
      updated_at = datetime('now')
  WHERE project_id = OLD.id;
END;

# OS11 — Data Schema

> The data model is treated as sacred.
> No AI tool modifies schema files without a human reviewing the migration path.
> Every change here gets a corresponding file in `src/main/migrations/`.
> All dates are ISO 8601 strings. All IDs are UUIDs (v4). All booleans are INTEGER (0/1) in SQLite.
>
> Phase 1 (desktop only): Tables marked [Phase 2] are created in the schema from day one but remain unpopulated.
> This avoids a migration cascade when Phase 2 ships.

---

## Schema Version

Current version: `0021`
Migration files: `src/main/migrations/`
Version tracked in: `PRAGMA user_version`

---

## Table Index

| Table | Purpose | Phase |
|---|---|---|
| `tasks` | Core task records | 1 |
| `lists` | User-created lists and built-in smart lists | 1 |
| `list_groups` | Folder groupings for lists in the sidebar | 1 |
| `projects` | Multi-section task containers | 1 |
| `sections` | Named groups within a project (legacy) | 1 |
| `custom_groups` | Library of reusable custom groups | 1 |
| `custom_group_sections` | Ordered sections belonging to a custom group | 1 |
| `project_group_overrides` | Per-project section overrides (hide, rename, sort) | 1 |
| `task_custom_values` | Single-select task section assignment per group | 1 |
| `task_dependencies` | Dependency links between tasks | 1 |
| `milestones` | Key dates on project timelines | 1 |
| `tags` | Named, colored labels (supports nesting) | 1 |
| `task_tags` | Many-to-many join: task ↔ tag | 1 |
| `reminders` | Timed alerts per task | 1 |
| `attachments` | Local files attached to tasks | 1 |
| `comments` | Comment threads on tasks | 1 |
| `comment_reactions` | Emoji reactions on comments | 1 |
| `pomodoro_sessions` | Completed and in-progress focus sessions | 1 |
| `objectives` | Outcomes wanted in a period (OKR model) | 1 |
| `key_results` | Measurable proof of objective completion (metric, work, habit) | 1 |
| `kr_check_ins` | Dated updates on key results | 1 |
| `kr_habit_logs` | Daily completion ticks for habit key results | 1 |
| `notification_history` | In-app notification center log | 1 |
| `settings` | Key-value store for all app preferences | 1 |
| `modules` | Feature toggle state per module | 1 |
| `local_identity` | This device's identity (UUID + display name) | 1 |
| `users` | Known collaborators (peers, not cloud auth) | 2 |
| `collaboration_members` | Permission grants on shared lists and projects | 2 |
| `devices` | Trusted companion/peer devices (paired via QR) | 2 |
| `sync_queue` | Outbox of changes for companion/peer sync (reshaped in 0019) | 2 |
| `sync_field_clock` | Hybrid logical clock of every merge group of every synced row | 2 |
| `sync_tombstone` | Permanent deletes, with the deleted row's data until purge | 2 |
| `sync_local_state` | One row: the latest clock value this device issued | 2 |
| `sync_peer_state` | Per-peer sync cursors | 2 |
| `sync_pending` | Remote changes waiting for a parent row that has not arrived | 2 |
| `sync_conflict_log` | Values that lost a merge, shown as "changed on another device" | 2 |

---

## Tables

### `local_identity`

Created on first launch. Exactly one row. Identifies this device to companion apps and collaborators.

```sql
CREATE TABLE local_identity (
  id           TEXT PRIMARY KEY,   -- UUID v4, generated once on first launch
  display_name TEXT NOT NULL,      -- Set by user in Settings → Profile
  avatar_emoji TEXT,               -- Optional emoji avatar (no image upload)
  created_at   TEXT NOT NULL
);
```

**Note:** No email. No password. No external auth. This is the only identity record this device needs.

---

### `tasks`

```sql
CREATE TABLE tasks (
  id                  TEXT PRIMARY KEY,
  title               TEXT NOT NULL,
  notes               TEXT,                       -- Rich text stored as HTML; sanitized at service layer
  list_id             TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  project_id          TEXT REFERENCES projects(id) ON DELETE SET NULL,
  section_id          TEXT REFERENCES sections(id) ON DELETE SET NULL,
  parent_task_id      TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  due_date            TEXT,                       -- ISO 8601 date (YYYY-MM-DD)
  due_time            TEXT,                       -- ISO 8601 time (HH:mm:ss), null = all-day
  all_day             INTEGER NOT NULL DEFAULT 1,
  recurrence_rule     TEXT,                       -- RRULE string (RFC 5545)
  recurrence_basis    TEXT,                       -- 'fixed' | 'after_completion'
  priority            INTEGER NOT NULL DEFAULT 0, -- 0=None 1=Low 2=Medium 3=High 4=Critical
  is_starred          INTEGER NOT NULL DEFAULT 0,
  is_completed        INTEGER NOT NULL DEFAULT 0,
  completed_at        TEXT,
  estimated_minutes   INTEGER,
  assignee_device_id  TEXT,                       -- Phase 2: references devices(id)
  created_by_device   TEXT NOT NULL DEFAULT 'local',
  sort_order          REAL NOT NULL DEFAULT 0,    -- fractional indexing for manual sort
  my_day_date         TEXT,                       -- date added to My Day (YYYY-MM-DD)
  pomodoro_count      INTEGER NOT NULL DEFAULT 0,
  scheduled_start_min INTEGER CHECK (scheduled_start_min IS NULL OR (scheduled_start_min >= 0 AND scheduled_start_min < 1440)),
  scheduled_duration_min INTEGER CHECK (scheduled_duration_min IS NULL OR (scheduled_duration_min >= 15 AND scheduled_duration_min <= 480)),
  area_id             TEXT REFERENCES areas(id) ON DELETE SET NULL,
  bucket              TEXT CHECK (bucket IN ('anytime', 'someday')), -- NULL = no bucket
  waiting_on          TEXT,                       -- free text (who/what), max 120 chars
  waiting_since       TEXT,                       -- ISO timestamp; presence defines "waiting"
  follow_up_date      TEXT,                       -- YYYY-MM-DD local date
  follow_up_notified_on TEXT,                     -- YYYY-MM-DD date of last follow-up notification
  reviewed_at         TEXT,                       -- last reviewed ISO timestamp
  is_trashed          INTEGER NOT NULL DEFAULT 0,
  trashed_at          TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE INDEX idx_tasks_list_id       ON tasks(list_id);
CREATE INDEX idx_tasks_project_id    ON tasks(project_id);
CREATE INDEX idx_tasks_parent_id     ON tasks(parent_task_id);
CREATE INDEX idx_tasks_due_date      ON tasks(due_date);
CREATE INDEX idx_tasks_is_starred    ON tasks(is_starred);
CREATE INDEX idx_tasks_is_completed  ON tasks(is_completed);
CREATE INDEX idx_tasks_my_day_date   ON tasks(my_day_date);
CREATE INDEX idx_tasks_is_trashed    ON tasks(is_trashed);
CREATE INDEX idx_tasks_bucket        ON tasks(bucket, sort_order) WHERE bucket IS NOT NULL AND is_trashed = 0 AND is_completed = 0;
CREATE INDEX idx_tasks_waiting       ON tasks(follow_up_date, waiting_since) WHERE waiting_since IS NOT NULL AND is_trashed = 0 AND is_completed = 0;
CREATE INDEX idx_tasks_inbox         ON tasks(sort_order) WHERE area_id IS NULL AND project_id IS NULL AND parent_task_id IS NULL AND due_date IS NULL AND is_trashed = 0 AND is_completed = 0;
```

**Notes:**
- `parent_task_id` supports unlimited subtask nesting. Depth enforced in domain logic.
- `sort_order` uses fractional indexing — reordering one task never rewrites all others.
- `my_day_date` stores which day a task was added to My Day. Tasks where `my_day_date < today` surface in the midnight rollover prompt.
- `scheduled_start_min` and `scheduled_duration_min` represent time blocks assigned to today's My Day task (minutes since local midnight, duration 15-480 min). Both columns are set together or both null. They are cleared when a task is removed from My Day or during day rollover.
- `assignee_device_id` is a placeholder column. It is created now but remains null in Phase 1.

---

### `lists`

```sql
CREATE TABLE lists (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,
  icon                 TEXT,                      -- emoji or icon identifier
  color                TEXT,                      -- hex color string
  background_type      TEXT DEFAULT 'none',       -- 'none' | 'solid' | 'gradient' | 'image' | 'animated'
  background_value     TEXT,                      -- JSON: color hex, image path, gradient stops
  sort_order           REAL NOT NULL DEFAULT 0,
  is_smart             INTEGER NOT NULL DEFAULT 0,
  smart_type           TEXT,                      -- 'my_day' | 'important' | 'planned' | 'assigned' | 'all' | 'completed'
  group_id             TEXT REFERENCES list_groups(id) ON DELETE SET NULL,
  notification_enabled INTEGER NOT NULL DEFAULT 1,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE INDEX idx_lists_group_id   ON lists(group_id);
CREATE INDEX idx_lists_smart_type ON lists(smart_type) WHERE is_smart = 1;
```

**Notes:**
- No `owner_id` in Phase 1 — all lists are local to this device.
- Smart lists (`is_smart = 1`) are seeded at first launch. Their records are never deleted.
- `smart_type` determines the query used. Smart lists hold no task rows — they are computed views.

---

### `list_groups`

```sql
CREATE TABLE list_groups (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  sort_order   REAL NOT NULL DEFAULT 0,
  is_collapsed INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);
```

---

### `projects`

```sql
CREATE TABLE projects (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT,
  color        TEXT,
  icon         TEXT,
  status       TEXT NOT NULL DEFAULT 'active',    -- 'active' | 'archived' | 'completed'
  due_date     TEXT,
  default_view TEXT NOT NULL DEFAULT 'list',      -- 'list' | 'board' | 'timeline' | 'calendar' | 'table'
  area_id      TEXT REFERENCES areas(id) ON DELETE SET NULL,
  is_someday   INTEGER NOT NULL DEFAULT 0 CHECK (is_someday IN (0, 1)),
  reviewed_at  TEXT,
  sort_order   REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_someday ON projects(is_someday) WHERE is_someday = 1;
```

---

### `sections`

```sql
CREATE TABLE sections (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  sort_order   REAL NOT NULL DEFAULT 0,
  is_collapsed INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);

CREATE INDEX idx_sections_project_id ON sections(project_id);
```

---

### `custom_groups`

Library of reusable custom groups (for example "Coding", "Sprint", "Kanban").

```sql
CREATE TABLE custom_groups (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  sort_order    REAL NOT NULL DEFAULT 0,
  last_used_at  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT
);

CREATE UNIQUE INDEX uq_custom_groups_name
  ON custom_groups(name COLLATE NOCASE) WHERE deleted_at IS NULL;
```

---

### `custom_group_sections`

Sections belonging to a custom group (for example "Bugs to be fixed", "Features to be implemented").

```sql
CREATE TABLE custom_group_sections (
  id          TEXT PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES custom_groups(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  sort_order  REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  UNIQUE (id, group_id)
);

CREATE UNIQUE INDEX uq_custom_group_sections_name
  ON custom_group_sections(group_id, name COLLATE NOCASE) WHERE deleted_at IS NULL;
CREATE INDEX idx_custom_group_sections_group
  ON custom_group_sections(group_id, sort_order);
```

---

### `project_group_overrides`

Per-project section overrides. Allows a project to hide, rename, and reorder sections for itself without altering the shared group definition. No private sections allowed.

```sql
CREATE TABLE project_group_overrides (
  project_id     TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  section_id     TEXT NOT NULL REFERENCES custom_group_sections(id) ON DELETE CASCADE,
  is_hidden      INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)),
  name_override  TEXT CHECK (name_override IS NULL OR length(name_override) BETWEEN 1 AND 40),
  sort_override  REAL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  PRIMARY KEY (project_id, section_id)
);

CREATE INDEX idx_project_group_overrides_proj ON project_group_overrides(project_id);
```

---

### `task_custom_values`

Single-select task section assignment per group. Exactly one row per task per group. The composite foreign key guarantees the section belongs to the group.

```sql
CREATE TABLE task_custom_values (
  task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  group_id    TEXT NOT NULL,
  section_id  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (task_id, group_id),
  FOREIGN KEY (section_id, group_id)
    REFERENCES custom_group_sections(id, group_id) ON DELETE CASCADE
);

CREATE INDEX idx_task_custom_values_section
  ON task_custom_values(group_id, section_id);
```

---

### `task_dependencies`

```sql
CREATE TABLE task_dependencies (
  task_id       TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  depends_on_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on_id)
);
```

**Note:** Circular dependency detection enforced in domain logic before any insert.

---

### `milestones`

```sql
CREATE TABLE milestones (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  due_date     TEXT NOT NULL,
  is_completed INTEGER NOT NULL DEFAULT 0,
  sort_order   REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);

CREATE INDEX idx_milestones_project_id ON milestones(project_id);
```

---

### `tags`

```sql
CREATE TABLE tags (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,            -- full path for nested: 'work/client/Acme'
  color         TEXT,
  parent_tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL,
  sort_order    REAL NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
```

---

### `task_tags`

```sql
CREATE TABLE task_tags (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, tag_id)
);

CREATE INDEX idx_task_tags_tag_id ON task_tags(tag_id);
```

---

### `reminders`

```sql
CREATE TABLE reminders (
  id           TEXT PRIMARY KEY,
  task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  remind_at    TEXT NOT NULL,                    -- ISO 8601 datetime
  is_triggered INTEGER NOT NULL DEFAULT 0,
  snoozed_until TEXT,                            -- ISO 8601, null if not snoozed
  created_at   TEXT NOT NULL
);

CREATE INDEX idx_reminders_task_id   ON reminders(task_id);
CREATE INDEX idx_reminders_remind_at ON reminders(remind_at) WHERE is_triggered = 0;
```

**Note:** Location-based reminders are a companion-app feature (Phase 2). This table handles desktop time-based reminders only.

---

### `attachments`

```sql
CREATE TABLE attachments (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  filename      TEXT NOT NULL,                   -- sanitized filename stored on disk
  original_name TEXT NOT NULL,                   -- as uploaded by user
  mime_type     TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  local_path    TEXT NOT NULL,                   -- absolute path within app.getPath('userData')/attachments/
  created_at    TEXT NOT NULL
);

CREATE INDEX idx_attachments_task_id ON attachments(task_id);
```

**Note:** All attachments are local in Phase 1. The path is always within `app.getPath('userData')/attachments/`. Cloud upload is not planned.

---

### `comments`

```sql
CREATE TABLE comments (
  id                TEXT PRIMARY KEY,
  task_id           TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_device_id  TEXT NOT NULL DEFAULT 'local',
  author_name       TEXT NOT NULL,               -- denormalized display name at time of writing
  body              TEXT NOT NULL,
  parent_comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  is_resolved       INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX idx_comments_task_id ON comments(task_id);
```

---

### `comment_reactions`

```sql
CREATE TABLE comment_reactions (
  comment_id       TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  reactor_device_id TEXT NOT NULL DEFAULT 'local',
  emoji            TEXT NOT NULL,
  PRIMARY KEY (comment_id, reactor_device_id, emoji)
);
```

---

### `pomodoro_sessions`

```sql
CREATE TABLE pomodoro_sessions (
  id               TEXT PRIMARY KEY,
  task_id          TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  type             TEXT NOT NULL,                -- 'work' | 'short_break' | 'long_break'
  duration_seconds INTEGER NOT NULL,
  started_at       TEXT NOT NULL,
  ended_at         TEXT,
  was_completed    INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL
);

CREATE INDEX idx_pomodoro_task_id    ON pomodoro_sessions(task_id);
CREATE INDEX idx_pomodoro_started_at ON pomodoro_sessions(started_at);
```

---

### `objectives`

```sql
CREATE TABLE objectives (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  notes        TEXT,
  area_id      TEXT REFERENCES areas(id) ON DELETE SET NULL,
  period_kind  TEXT NOT NULL DEFAULT 'quarter' CHECK (period_kind IN ('quarter','custom')),
  period_start TEXT NOT NULL,   -- YYYY-MM-DD, local date
  period_end   TEXT NOT NULL,   -- YYYY-MM-DD, local date, inclusive
  cadence      TEXT NOT NULL DEFAULT 'weekly' CHECK (cadence IN ('daily','weekly','biweekly','monthly')),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed','archived')),
  completed_at TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  CHECK (period_end >= period_start)
);

CREATE INDEX idx_objectives_status ON objectives(status);
```

---

### `key_results`

```sql
CREATE TABLE key_results (
  id            TEXT PRIMARY KEY,
  objective_id  TEXT NOT NULL REFERENCES objectives(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('metric','work','habit')),
  unit          TEXT,                      -- display only: 'L', 'ms', '%'
  start_value   REAL NOT NULL DEFAULT 0,   -- metric only
  target_value  REAL NOT NULL DEFAULT 0,   -- metric: the target number. habit: check-ins per week. work: unused
  current_value REAL NOT NULL DEFAULT 0,   -- metric only: copy of the latest check-in value
  status        TEXT CHECK (status IN ('on_track','at_risk','off_track')),  -- latest check-in status, NULL before the first
  sort_order    REAL NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  CHECK (kind <> 'metric' OR start_value <> target_value),
  CHECK (kind <> 'habit' OR (target_value >= 1 AND target_value <= 7))
);

CREATE INDEX idx_key_results_objective ON key_results(objective_id);
```

---

### `kr_check_ins`

```sql
CREATE TABLE kr_check_ins (
  id            TEXT PRIMARY KEY,
  key_result_id TEXT NOT NULL REFERENCES key_results(id) ON DELETE CASCADE,
  checked_in_on TEXT NOT NULL,   -- YYYY-MM-DD, local date
  value         REAL,            -- metric: number entered. work/habit: snapshot (done count, period check-ins)
  status        TEXT NOT NULL CHECK (status IN ('on_track','at_risk','off_track')),
  note          TEXT,
  created_at    TEXT NOT NULL
);

CREATE INDEX idx_kr_check_ins_kr_date ON kr_check_ins(key_result_id, checked_in_on);
```

---

### `kr_habit_logs`

```sql
CREATE TABLE kr_habit_logs (
  key_result_id TEXT NOT NULL REFERENCES key_results(id) ON DELETE CASCADE,
  log_date      TEXT NOT NULL,   -- YYYY-MM-DD, local date
  created_at    TEXT NOT NULL,
  PRIMARY KEY (key_result_id, log_date)
);
```

---

### `notification_history`

```sql
CREATE TABLE notification_history (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL,                      -- 'due' | 'reminder' | 'pomodoro' | 'collaboration' | 'agenda' | 'goal' | 'streak'
  task_id    TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at    TEXT                                -- null = unread
);

CREATE INDEX idx_notif_created_at ON notification_history(created_at);
```

---

### `settings`

```sql
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL                            -- JSON-encoded value
);
```

**Seed values:**

| Key | Value shape | Default |
|---|---|---|
| `theme` | `"light" \| "dark" \| "auto"` | `"auto"` |
| `accent_color` | `"#hex"` | `"#0078d4"` |
| `font_size` | `"sm" \| "md" \| "lg" \| "xl"` | `"md"` |
| `font_family` | `string` | `"system"` |
| `density` | `"comfortable" \| "compact" \| "cozy"` | `"comfortable"` |
| `sidebar_position` | `"left" \| "right" \| "hidden"` | `"left"` |
| `launch_at_login` | `boolean` | `true` |
| `day_starts_at` | `"HH:mm"` | `"00:00"` |
| `pomodoro_work_minutes` | `number` | `25` |
| `pomodoro_break_minutes` | `number` | `5` |
| `pomodoro_long_break_minutes` | `number` | `15` |
| `pomodoro_sessions_before_long_break` | `number` | `4` |
| `vim_keybindings` | `boolean` | `false` |
| `active_profile_preset` | `"minimalist" \| "gtd" \| "team" \| "focus" \| "custom"` | `"custom"` |
| `app_lock_enabled` | `boolean` | `false` |
| `reduce_motion` | `boolean` | `false` |
| `task_card_style` | `"default" \| "rich" \| "minimal"` | `"default"` |
| `waiting_stale_days` | `number` | `7` |
| `follow_up_notify_time` | `"HH:mm"` | `"09:00"` |
| `show_someday_projects_in_sidebar` | `boolean` | `false` |
| `show_stalled_marker` | `boolean` | `true` |
| `triage_keys_enabled` | `boolean` | `true` |
| `follow_ups` | `boolean` | `true` |

---

### `modules`

```sql
CREATE TABLE modules (
  module_name TEXT PRIMARY KEY,
  is_enabled  INTEGER NOT NULL DEFAULT 1
);
```

**Seed values (Phase 1 modules only):**

| module_name | Default |
|---|---|
| `my_day` | 1 |
| `project_management` | 1 |
| `pomodoro` | 1 |
| `agenda` | 1 |
| `goals_habits` | 1 |
| `dashboard` | 1 |
| `file_attachments` | 1 |
| `nlp_parsing` | 1 |
| `anytime` | 0 |
| `someday` | 0 |
| `waiting_for` | 0 |
| `vim_keybindings` | 0 |
| `animated_backgrounds` | 0 |
| `habit_tracker` | 0 |
| `collaboration` | 0 — Phase 2, default off until companion ships |
| `companion_sync` | 0 — Phase 2 |

**Not included:** `calendar_integration`, `smart_reminders` (AI), `weekly_digest_email` — these require cloud or AI services and are not part of OS11's scope.

---

## Phase 2 Tables (created in schema now, populated later)

### `users`

Collaborators known to this device. Populated when a peer connects (Phase 2). No cloud auth — identity comes from the peer device's `local_identity` record.

```sql
CREATE TABLE users (
  id           TEXT PRIMARY KEY,                 -- device UUID from the peer's local_identity
  display_name TEXT NOT NULL,
  avatar_emoji TEXT,
  last_seen_at TEXT,
  created_at   TEXT NOT NULL
);
```

---

### `devices`

Trusted companion and peer devices, established via QR pairing.

```sql
CREATE TABLE devices (
  id              TEXT PRIMARY KEY,              -- UUID from the remote device's local_identity
  device_name     TEXT NOT NULL,                 -- e.g. "Krishna's Pixel 8"
  device_type     TEXT NOT NULL,                 -- 'android' | 'desktop'
  last_connected  TEXT,
  is_trusted      INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL
);
```

Since migration 0019 there is no token column: the long-lived device secret of a paired phone lives only in the OS
keychain (keytar), never in this table or in a log (ADR-0011 item 5).

---

### `collaboration_members`

Permission grants on shared lists and projects (Phase 2).

```sql
CREATE TABLE collaboration_members (
  id            TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,                   -- 'list' | 'project'
  resource_id   TEXT NOT NULL,
  device_id     TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  permission    TEXT NOT NULL DEFAULT 'editor',  -- 'viewer' | 'editor' | 'admin'
  invited_at    TEXT NOT NULL,
  accepted_at   TEXT
);

CREATE UNIQUE INDEX idx_collab_device_resource ON collaboration_members(resource_id, device_id);
```

---

## Sync tables (migration 0019)

LAN sync with the Android companion follows the Android repository's `SYNC.md` (ADR-0011). Migration 0019 creates the
tables below, with the same names and columns as the phone's `SCHEMA.md`. **Nothing writes to them yet**: the tracked
write path that fills them is the next step of the work (ADR-0011, "Order of work"). Sync scope of every synced field
and merge group is defined in `SYNC.md` sections 5 and 6.

### `sync_queue`

The outbox. Appended in the same transaction as the data write; the sync session drains it in `seq` order and does not
query live tables directly. Before 0019 this table had a different shape (`table_name`, `record_id`, `insert`/`update`)
and was never written or read.

```sql
CREATE TABLE sync_queue (
  seq              INTEGER PRIMARY KEY AUTOINCREMENT,   -- local drain order
  id               TEXT NOT NULL UNIQUE,                -- UUID v4, idempotency key on the wire
  operation        TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  entity           TEXT NOT NULL,                       -- table name
  entity_id        TEXT NOT NULL,                       -- row id or composite key 'a|b'
  payload          TEXT NOT NULL,                       -- JSON { field: { value, hlc } }; a delete carries delete_hlc
  target_device_id TEXT,                                -- null = all trusted peers
  created_at       TEXT NOT NULL,
  retry_count      INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_sync_queue_created_at ON sync_queue(created_at);
```

### `sync_field_clock`

One row per merge group (a one-field group is named after its field) that has ever been written. A deleted row keeps its
clock rows (ADR-0011 item 16).

```sql
CREATE TABLE sync_field_clock (
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field     TEXT NOT NULL,
  hlc       TEXT NOT NULL,                       -- '<13-digit wall ms>-<4 hex counter>-<8 hex device>'
  PRIMARY KEY (entity, entity_id, field)
);
```

### `sync_tombstone`

Permanent deletes. `snapshot` holds the deleted row's synced fields as JSON (`{}` for a link row such as a task-tag) until
the tombstone is purged (90 days and acknowledged by every trusted peer), so a newer edit from another device brings the
whole row back. NULL: the row's data was not available.

```sql
CREATE TABLE sync_tombstone (
  entity     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  hlc        TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  snapshot   TEXT,
  PRIMARY KEY (entity, entity_id)
);
```

### `sync_local_state`

One row: the latest clock value this device issued, updated in the same transaction as every write that ticks the
clock. Created by 0019 at the seed clock `0000000000000-0000-00000000`.

```sql
CREATE TABLE sync_local_state (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  last_hlc TEXT NOT NULL
);
```

### `sync_peer_state`

Per-peer cursors. `last_sent_seq`: the highest `sync_queue.seq` the peer confirmed. `last_received_seq`: the highest seq
of the peer's outbox applied here; a session sends it in `hello`, and it moves in the same transaction as the changes it
covers.

```sql
CREATE TABLE sync_peer_state (
  peer_device_id    TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  last_sent_seq     INTEGER NOT NULL DEFAULT 0,
  last_received_seq INTEGER NOT NULL DEFAULT 0,
  last_received_hlc TEXT,
  last_synced_at    TEXT
);
```

### `sync_pending`

Remote changes whose parent row has not arrived yet. Retried when the awaited row is applied; dropped after 14 days.
Two kinds of row live here. An ordinary row (`id` = the change's id) is a whole change from the phone, kept in `payload`.
A row whose `id` starts with `restore:` is a *remembered reference*, not a change: a task's project, area or section (or
a project's area, a tag's parent) that was emptied because the row it pointed at was deleted. `payload` is
`{"restore": {"field", "value", "hlc"}}`; if the deleted row is brought back by a later edit, and nobody has changed that
field since (its clock still equals `hlc`), the reference is given back. Only the first kind counts as "waiting" in the
status; both are dropped after 14 days.

```sql
CREATE TABLE sync_pending (
  id                    TEXT PRIMARY KEY,
  entity                TEXT NOT NULL,
  entity_id             TEXT NOT NULL,
  payload               TEXT NOT NULL,
  waiting_for_entity    TEXT NOT NULL,
  waiting_for_entity_id TEXT NOT NULL,
  received_at           TEXT NOT NULL
);

CREATE INDEX idx_sync_pending_waiting ON sync_pending(waiting_for_entity, waiting_for_entity_id);
```

### `sync_conflict_log`

The value that lost a merge, for "changed on another device" in the task detail. Two special rows: `field = '__rejected__'`
is a whole change from the phone that this desktop's tables refused (`losing_value` is the change, `winning_value` has the
reason); it is counted in the sync status instead of being lost. A row with a `note` inside `winning_value` records a
repair made by a rule of SYNC.md section 7 (a subtask cycle, two tags with one name).

```sql
CREATE TABLE sync_conflict_log (
  id               TEXT PRIMARY KEY,
  entity           TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  field            TEXT NOT NULL,
  losing_value     TEXT,
  winning_value    TEXT,
  losing_device_id TEXT,
  occurred_at      TEXT NOT NULL
);

CREATE INDEX idx_sync_conflict_entity ON sync_conflict_log(entity, entity_id);
```

### Change tracking (migration 0021)

How a local write reaches the outbox: triggers on every synced table (`trg_sync_<table>_ai/_au/_ad`) mark the row in
`sync_dirty` whoever wrote it, including foreign key cascades and other triggers. `src/main/sync/tracker.ts` then
compares each marked row with `sync_shadow` and writes the field clocks, the outbox entry or the tombstone, in the
same transaction as the write when there is one. The update triggers list exactly the synced columns, so a per-device
column never marks a row; a test keeps the triggers, the field definitions (`src/main/sync/synced-fields.ts`) and the
real columns in step, and fails when a new column has not been classified as synced or staying on this device.

```sql
CREATE TABLE sync_dirty (            -- rows changed since they were last tracked; written by triggers, cleared by the tracker
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,           -- 'a|b' for a link between two rows
  PRIMARY KEY (entity, entity_id)
) WITHOUT ROWID;

CREATE TABLE sync_shadow (           -- the synced fields of every tracked row as the tracker last saw them (JSON)
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  data      TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id)
) WITHOUT ROWID;

CREATE TABLE sync_meta (             -- small facts about sync; 'tracking_baseline' = existing rows were brought under tracking
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

Keys in `sync_meta`: `tracking_baseline` (see above); `tag_merge:<tag id>` = the id of the tag that replaced it after two
devices made a tag with the same name (changes that still name the old id are redirected); `clock_skew:<phone id>` = the
sentence the Settings page shows when that phone's clock was more than a day ahead (removed when a batch is applied or the
phone is unpaired); `snapshot_through:<phone id>` = the highest outbox number when a full snapshot was queued for that phone, so a
second one is not queued while the first is unconfirmed (removed when the phone is unpaired).

`sync_queue` is cleaned up (SYNC.md section 8, "Outbox retention"): rows every paired phone has confirmed are deleted once they are
older than 14 days. The newest row always stays, and the oldest rows go first, so `MIN(seq) - 1` is how much is gone. An attachment
file is on disk at `<user data>/attachments/<task id>/<attachment id><extension>`; `attachments.local_path` holds that path for a
file whose bytes are here and is empty for one that has not arrived (it is per computer and never synced).

Rows that existed before sync are brought under tracking once, when the app first opens the migrated database: each gets
a clock dated by its own `updated_at` (`created_at` where there is none; the seed clock where there is no usable
date) and one `upsert` in the outbox.

### Ids that both apps must share

Defined in `src/main/sync/ids.ts`, identical on the Android side (`DeterministicIds`):

- default workspace `ws_default` and default area `area_default` (literals, not UUIDs; seeded by migration 0008).
  A database migrated by an earlier draft of 0008 held `workspace_default` and `area_personal` instead; data-only
  migration 0020 renames them (and repairs references to an area that no longer exists). It is a no-op elsewhere;
- `OS11_NAMESPACE` = `6ba7b810-9dad-11d1-80b4-00c04fd430c8`;
- the next occurrence of a recurring task has the id `uuidv5(OS11_NAMESPACE, "occurrence:" + completedTaskId + ":" + newDueDate)`.
  Both apps work out `newDueDate` on calendar dates: from the old due date (`fixed`), or from the **local** date of
  completion, day changing at midnight (`after_completion`). See the Android `SYNC.md`, "Recurring tasks", and
  `calculateNextOccurrence` in `src/shared/utils/recurrence.ts`.

---

## Full-Text Search

FTS5 virtual table for fast task search. Kept in sync by triggers on `tasks` INSERT, UPDATE, DELETE. Search queries run in the worker thread.

```sql
CREATE VIRTUAL TABLE tasks_fts USING fts5(
  id UNINDEXED,
  title,
  notes,
  content=tasks,
  content_rowid=rowid
);
```

---

## Relationships — At a Glance

```
local_identity (1 row — this device)
  └── created_by_device → tasks

lists
  ├── belongs to → list_groups (optional)
  └── has many → tasks

projects
  ├── has many → sections
  ├── has many → milestones
  └── has many → tasks (via project_id)

tasks
  ├── has many → tasks (subtasks, via parent_task_id)
  ├── has many → reminders
  ├── has many → attachments
  ├── has many → comments
  ├── has many → pomodoro_sessions
  ├── belongs to → many tags (via task_tags)
  └── depends on → many tasks (via task_dependencies)

tags
  ├── parent → tag (nested tags)
  └── applied to → many tasks (via task_tags)

objectives
  └── has many → key_results
        ├── has many → kr_check_ins
        ├── has many → kr_habit_logs
        └── linked from → tasks & projects (via key_result_id)

-- Phase 2 --
devices ← paired via QR, device secret in OS keychain
  ├── has one → sync_peer_state (cursors)
  └── trusted for → sync_queue entries
```

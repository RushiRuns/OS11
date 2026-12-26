# OS11 — IPC Channel Catalog

> **Rule:** Every IPC channel in OS11 must be registered in this document and defined in `src/shared/ipc-channels.ts`.
> **Zero ad-hoc strings:** Handlers (`ipcMain.handle`) and callers (`ipcRenderer.invoke` via preload) must reference the constant keys.
> **Standard Response Envelope:** All IPC requests return `{ ok: true, data: T }` on success or `{ ok: false, error: string }` on failure.

---

## 1. Channel Groups

### APP
Window lifecycle, initial preloaded payload, system chrome controls, omnibar, and auto-updates.
- `app:get-startup-data` — Returns preloaded lists, initial 50 tasks, settings, identity for instant startup.
- `app:get-info` — Returns app version, OS platform, build metadata.
- `app:minimize` — Minimizes the active window.
- `app:maximize` — Toggles maximize / restore on the active window.
- `app:close` — Closes / hides the active window to tray.
- `app:quit` — Quits the entire application.
- `app:trim-memory` — Requests renderer to prune cache upon OS memory pressure.
- `app:set-always-on-top` — Sets always-on-top pin state and persists to settings.
- `app:get-always-on-top` — Retrieves current always-on-top state.
- `app:set-opacity` — Adjusts window opacity (50%–100%) and persists to settings.
- `app:show-omnibar` — Displays centered omnibar overlay window.
- `app:hide-omnibar` — Dismisses omnibar window.
- `app:focus-quick-add` — Focuses quick-add bar in main window.
- `app:check-for-updates` — Checks for application updates in background.
- `app:update-available` — Broadcasts when an update is available.
- `app:update-downloaded` — Broadcasts when an update has been downloaded and ready to install.
- `app:set-theme` — Sets application theme (`auto`, `light`, `dark`, `system`) and broadcasts to all windows.
- `app:set-accent-color` — Sets runtime interactive accent color and broadcasts derived color tokens.

### TASKS
Task entity CRUD, completion toggling, filtering, and reordering.
- `tasks:get-all` — Fetch tasks with optional list/project/tag/due date filters.
- `tasks:get-by-id` — Fetch single task entity by UUID.
- `tasks:get-by-list` — Fetch tasks for a specific list ID.
- `tasks:create` — Create a new task entity.
- `tasks:update` — Update specified attributes of an existing task.
- `tasks:delete` — Move task to trash.
- `tasks:restore` — Restore task from trash.
- `tasks:toggle-complete` — Toggle task completion status and update timestamps. Finishing also finishes the open subtasks, returned in `cascadedTasks`; reopening leaves them.
- `tasks:complete` — Mark task complete with optional { skipRecurrence: boolean } and recurrence generation. Open subtasks are completed too (no next copy for a repeating one) and returned in `cascadedTasks`.
- `tasks:star` — Mark task as starred/important.
- `tasks:unstar` — Remove starred mark from task.
- `tasks:duplicate` — Duplicate task and append " (Copy)".
- `tasks:make-subtask` — Assign parent task ID with cycle detection.
- `tasks:promote-subtask` — Promote subtask to top-level task.
- `tasks:get-subtasks` — Fetch subtasks for a parent task.
- `tasks:get-my-day` — Fetch tasks assigned to My Day for specified or current date.
- `tasks:get-important` — Fetch starred/important active tasks.
- `tasks:get-planned` — Fetch active tasks with a due date ordered chronologically.
- `tasks:get-completed` — Fetch completed tasks.
- `tasks:add-to-my-day` — Add task to My Day for specified or current date.
- `tasks:remove-from-my-day` — Remove task from My Day.
- `tasks:set-time-block` — Set scheduled start minute and duration minute on a My Day task.
- `tasks:clear-time-block` — Clear scheduled start minute and duration minute on a task.
- `tasks:rollover-to-today` — Move tasks to today's My Day and clear their time blocks in one atomic transaction.
- `tasks:reorder` — Update `sort_order` using fractional indexing.
- `tasks:batch-update` — Perform atomic update on multiple task IDs.
- `tasks:increment-pomodoro` — Increment the pomodoro count of a task upon completed focus interval.
- `tasks:get-history` — Retrieve chronological edit history diffs for a specific task.
- `tasks:restore-version` — Rollback task attributes to previous state recorded in a history entry.
- `tasks:get-inbox` — Retrieve untriaged Inbox tasks with offset and limit pagination.
- `tasks:get-anytime` — Retrieve active Anytime tasks with project and area context.
- `tasks:get-someday` — Retrieve active Someday tasks and parked projects.
- `tasks:get-waiting` — Retrieve active Waiting tasks with parent task titles.
- `tasks:get-counts` — Retrieve GTD sidebar counts (inbox, anytime, waiting, follow_ups_due) in one query.
- `tasks:set-bucket` — Assign or clear task Anytime/Someday bucket with date clearing.
- `tasks:mark-waiting` — Mark task waiting with waiting_on and optional follow_up_date.
- `tasks:resolve-waiting` — Resolve waiting status on a task and restore to active view.
- `tasks:snooze-follow-up` — Reschedule follow-up check date on a waiting task.
- `tasks:get-recent-waiting-on` — Retrieve recent unique waiting_on entries for typeahead suggestion.

### LISTS
Custom lists and smart list settings.
- `lists:get-all` — Retrieve all user-defined lists and smart list configurations.
- `lists:get-by-id` — Retrieve single list by UUID.
- `lists:create` — Create a new list.
- `lists:update` — Update list name, icon, color, or group.
- `lists:delete` — Delete list and handle cascading task reassignment.
- `lists:reorder` — Update list ordering in the sidebar.

### LIST_GROUPS
Sidebar groupings/folders for lists.
- `list-groups:get-all` — Retrieve all list groups.
- `list-groups:create` — Create a folder group for lists.
- `list-groups:update` — Rename or toggle group collapse state.
- `list-groups:delete` — Delete group without deleting contained lists.
- `list-groups:reorder` — Reorder list groups.

### PROJECTS
Structured projects containing sections, milestones, and tasks.
- `projects:get-all` — Retrieve all projects.
- `projects:get-by-id` — Retrieve detailed project model including sections and milestones.
- `projects:create` — Create new project.
- `projects:update` — Update project metadata, status, or date bounds.
- `projects:delete` — Delete project.
- `projects:reorder` — Reorder projects.
- `projects:archive` — Archive project status.
- `projects:get-activity` — Retrieve notification history audit events for project tasks.
- `projects:export-pdf` — Print project report to PDF via webContents.printToPDF.
- `projects:set-someday` — Move project to Someday (parked) or activate back to active.
- `projects:get-someday-impact` — Query open and dated task counts affected by parking a project.
- `projects:get-stalled` — Retrieve IDs of active projects having zero live tasks.

### SECTIONS
Named sections within a project.
- `sections:get-all` — Retrieve sections for a given project ID.
- `sections:create` — Add section to project.
- `sections:update` — Rename or modify section.
- `sections:delete` — Delete section.
- `sections:reorder` — Update fractional sort order of section.

### CUSTOM_GROUPS
Library of reusable custom groups with sections.
- `custom-groups:get-all` — Retrieve all non-deleted custom groups with their non-deleted sections.
- `custom-groups:create` — Create a new custom group and optional initial sections.
- `custom-groups:update` — Update custom group name or sort order.
- `custom-groups:delete` — Soft-delete a custom group (`deleted_at`).
- `custom-groups:restore` — Restore a soft-deleted custom group (`deleted_at = null`).
- `custom-groups:get-delete-impact` — Query task count and distinct project count affected before deleting.
- `custom-groups:mark-used` — Update `last_used_at` timestamp for MRU ordering.

### CUSTOM_GROUP_SECTIONS
Sections belonging to a custom group.
- `custom-group-sections:create` — Create a section in a custom group (enforces 12 section cap).
- `custom-group-sections:update` — Rename or update a section.
- `custom-group-sections:delete` — Soft-delete a section (`deleted_at`).
- `custom-group-sections:restore` — Restore a soft-deleted section.
- `custom-group-sections:reorder` — Batch update sort order of sections in a group.

### PROJECT_GROUP_OVERRIDES
Per-project section overrides (hide, rename, sort).
- `project-group-overrides:get-for-project` — Retrieve all overrides for a given project ID.
- `project-group-overrides:set` — Set hide, rename, or sort override for a project section.
- `project-group-overrides:clear` — Remove override and reset section to group default.

### TASK_CUSTOM_VALUES
Task assignments to custom group sections.
- `task-custom-values:get-for-project` — Retrieve task custom values for all tasks in a project and group.
- `task-custom-values:move-tasks` — Atomically assign or clear section value and sort order for tasks.


### MILESTONES
Key target dates on project timelines.
- `milestones:get-all` — Retrieve all milestones for a given project ID.
- `milestones:create` — Create a new milestone with target date.
- `milestones:update` — Update title, due date, or completion state of milestone.
- `milestones:delete` — Remove milestone.

### DEPENDENCIES
Task dependency relationships with cycle prevention.
- `dependencies:get-all` — Retrieve all dependencies or filter by project ID.
- `dependencies:get-for-task` — Retrieve prerequisite task IDs for a given task ID.
- `dependencies:add` — Add dependency link with circular dependency validation.
- `dependencies:remove` — Disassociate dependency link between two tasks.

### TAGS
System-wide hierarchical tags.
- `tags:get-all` — Retrieve all tags with parent relationships.
- `tags:create` — Create a new tag (name, color, parent_id).
- `tags:update` — Update tag name or color.
- `tags:delete` — Delete tag and detach from associated tasks.
- `tags:get-for-task` — Retrieve all tags associated with a specific task ID.
- `tags:add-to-task` — Associate a tag with a task.
- `tags:remove-from-task` — Disassociate a tag from a task.
- `tags:get-tasks-for-tag` — Retrieve all tasks labeled with a specific tag ID.
- `tags:merge` — Merge source tag into target tag and batch update associations.

### REMINDERS
Timed alerts and scheduled alarms.
- `reminders:get-all` — Fetch pending reminders.
- `reminders:get-by-task` — Fetch all scheduled reminders for a specific task.
- `reminders:set` — Schedule or update a reminder for a task.
- `reminders:dismiss` — Dismiss an active reminder alert.
- `reminders:snooze` — Postpone a reminder by a duration or preset.
- `reminders:delete` — Delete a scheduled reminder and clear active timer.

### CALENDAR
External calendar integration (Google, Apple, Outlook) with two-way sync.
- `calendar:get-status` — Retrieve module status, connected providers, and last sync timestamp.
- `calendar:get-events` — Query external calendar events within a date range.
- `calendar:connect` — Authenticate and connect provider via local loopback OAuth2 or CalDAV.
- `calendar:disconnect` — Disconnect provider and clear external event cache.
- `calendar:sync-task` — Sync scheduled task (`due_date`, `due_time`, `estimated_minutes`) to external calendar.

### ATTACHMENTS
Local task attachments and cloud storage links.
- `attachments:get-all` — Get attachments for a specific task ID.
- `attachments:get-every-attachment` — Get all attachments across tasks for global search and indexing.
- `attachments:get-counts` — Get task ID to attachment count map.
- `attachments:add` — Ingest a local file as an attachment.
- `attachments:upload` — Upload and sanitize local file into task storage directory.
- `attachments:pick-and-upload` — Open native system file picker and upload selected files.
- `attachments:add-link` — Attach cloud storage or external web URL.
- `attachments:delete` — Remove attachment record and delete backing file atomically.
- `attachments:open` — Open file with native OS default application or web URL in default browser.
- `attachments:export-all` — Open directory picker and copy all physical attachments for backup.

### POMODORO
Focus timer sessions and tracking.
- `pomodoro:start` — Begin focus session linked to a task.
- `pomodoro:pause` — Pause active session.
- `pomodoro:stop` — Complete or cancel session.
- `pomodoro:get-today-stats` — Get total completed focus intervals and duration today.
- `pomodoro:get-sessions` — Retrieve historical focus log.
- `pomodoro:sync-state` — Synchronize active session state and countdown with tray and mini window.
- `pomodoro:show-mini-window` — Display floating mini timer window.
- `pomodoro:hide-mini-window` — Hide floating mini timer window.
- `pomodoro:action` — Forward remote timer control actions (pause, resume, skip, reset) from mini window to renderer.

### GOALS (Legacy)
High-level objectives linked to projects and tasks.
- `goals:get-all` — Retrieve all active and achieved goals.
- `goals:get-by-id` — Retrieve single goal with progress calculation.
- `goals:create` — Create a goal with target date and metric.
- `goals:update` — Update goal progress or status.
- `goals:delete` — Delete a goal.
- `goals:link-task` — Associate or dissociate a task/project from a goal.
- `goals:get-all-links` — Retrieve all task and project links across all goals.

### OKR (Objectives & Key Results)
Objectives, key results, check-in rhythms, and habit tracking.
- `okr:load-all` — Retrieve all objectives, key results, check-ins, and habit logs.
- `okr:objective-create` — Create a quarterly or custom objective.
- `okr:objective-update` — Update objective fields, cadence, or status.
- `okr:objective-delete` — Delete an objective (returns snapshot and cleared link IDs).
- `okr:objective-restore` — Restore an objective from an undo snapshot and re-link tasks/projects.
- `okr:key-result-create` — Create a metric, work, or habit key result.
- `okr:key-result-update` — Update key result targets, kind, or sort order.
- `okr:key-result-delete` — Delete a key result and clear links on tasks/projects.
- `okr:check-in-record` — Record check-in entries across key results in a single transaction.
- `okr:check-in-undo` — Undo check-in entries and restore previous key result values.
- `okr:habit-toggle` — Toggle or record a daily habit completion tick for a habit key result.

### SETTINGS
Key-value application preferences.
- `settings:get-all` — Retrieve dictionary of all configuration settings.
- `settings:get` — Retrieve single setting value by key.
- `settings:set` — Persist setting key-value pair.
- `settings:reset` — Reset settings to factory defaults.
- `settings:empty-trash` — Permanently delete all tasks currently in trash.

### MODULES
Feature toggle engine for modular capability management.
- `modules:get-all` — Retrieve status (enabled/disabled) of all optional modules.
- `modules:set-active` — Enable or disable a feature module.
- `modules:toggle` — Toggle a feature module on/off.
- `modules:apply-preset` — Apply profile preset (`minimalist`, `gtd`, `focus`, `custom`).
- `modules:get-disable-impact` — Query affected task and project counts before disabling a module.

### REVIEW
Periodic review workflows for GTD and backlog maintenance.
- `review:get-gtd-steps` — Retrieve filtered step batches for Weekly Review (Inbox, Waiting, Someday, Stalled).
- `review:mark-reviewed` — Timestamp reviewed_at on kept Someday tasks and parked projects.

### SECURITY
App Lock and OS keychain passcode authentication.
- `security:get-status` — Retrieve lock and biometric capability status.
- `security:set-pin` — Set application passcode in OS keychain via Keytar.
- `security:verify-pin` — Perform constant-time PIN verification.
- `security:set-enabled` — Enable or disable passcode requirement.
- `security:lock` — Manually lock application session.
- `security:unlock` — Unlock application session.

### BACKGROUNDS
Custom desktop wallpapers and background images.
- `backgrounds:upload` — Open native file picker or import image file to `userData/backgrounds/`.
- `backgrounds:get-all` — Retrieve list of installed custom background images.


### SEARCH
FTS5 full-text search engine queries offloaded to worker thread.
- `search:query` — Perform FTS5 search across tasks, notes, comments, and attachments.
- `search:reindex` — Trigger full background re-indexing.

### NOTIFICATIONS
In-app notification center and native desktop alerts.
- `notifications:get-history` — Fetch historical notification log.
- `notifications:clear` — Clear notification log.
- `notifications:mark-read` — Mark a specific notification as read.
- `notifications:mark-all-read` — Mark all unread notifications as read.
- `notifications:send-native` — Trigger an OS native notification alert.

### IDENTITY
Local device cryptographic identity and display preferences.
- `identity:get` — Retrieve `local_identity` record (UUID, display name, avatar).
- `identity:update` — Update local display name or emoji avatar.

### SYNC
Local network synchronization with the Android companion (ADR-0011). Settings > Sync uses these. Nothing secret crosses them: no device secret, no pairing token as text, no private key.
- `sync:get-state` — The page's state: on or off, listening, address, paired phones with last sync and clock warning, discovery state, counts of waiting and refused changes.
- `sync:set-enabled` — Turns sync on or off (boolean) and remembers the choice (`sync_enabled`, off by default). Returns the new state.
- `sync:get-pairing-code` — The current pairing QR code as an SVG image, when it expires, and the address it contains. `{ ok: false, reason }` if not listening or no network.
- `sync:new-pairing-code` — A new QR code now; the old one stops working.
- `sync:unpair` — Forgets a phone (device id) and closes its connection.
- `sync:apply-anyway` — Accepts a phone whose clock is more than a day ahead, until it disconnects.
- `sync:state-changed` — Event: the state changed (a phone paired, connected, synced); payload is the new state.
- `sync:data-changed` — Event: the phone's changes arrived and were applied; the screens read their data again. Payload `{ entities }`.
- `sync:get-status`, `sync:pair-device`, `sync:queue-change` — reserved in the original plan, not used.

### NLP
Natural language quick-add processing using Chrono and regular expressions.
- `nlp:parse` — Parse unstructured task string into structured task properties (title, tags, list, priority, due date/time, recurrence, pomodoro).

### ANALYTICS
Productivity aggregation, chart metrics, and report export engine.
- `analytics:get-personal-stats` — Fetch personal metrics (completed count, streak, avg hours, on-time rate %, focus time).
- `analytics:get-productive-day` — Fetch day of week with highest completions.
- `analytics:get-productive-hour` — Fetch peak completion hour of day.
- `analytics:get-completions-by-day` — Fetch daily completion counts and on-time/late breakdown across date range.
- `analytics:get-tasks-by-list` — Fetch task distribution counts grouped by list.
- `analytics:get-tasks-by-tag` — Fetch task distribution counts grouped by tag.
- `analytics:get-tasks-by-priority` — Fetch task distribution counts grouped by priority.
- `analytics:get-pomodoro-stats` — Fetch completed pomodoro session totals, focus minutes, and daily breakdown.
- `analytics:get-project-stats` — Fetch project velocity, task counts, and burndown trajectory.
- `analytics:export-pdf` — Render dashboard to PDF via `printToPDF` and prompt save dialog.
- `analytics:export-csv` — Serialize aggregated metrics into CSV and prompt save dialog.

### EXPORT
Data portability and export engine for open document standards.
- `export:json` — Full round-trip snapshot of all tasks, lists, projects, tags, goals, pomodoro sessions, and settings.
- `export:csv` — Flat RFC 4180 CSV export of tasks with tags, projects, and metadata.
- `export:markdown` — Markdown export grouped by list in `- [ ]` checklist syntax.
- `export:attachments` — ZIP archive packaging JSON export and all user attachments.
- `export:print-pdf` — Generates print-ready HTML view for printing or saving to PDF.
- `export:select-destination` — Prompts native save file dialog to select destination path.

### IMPORT
Data migration engine from external task managers and OS11 backups.
- `import:select-file` — Prompts native open file dialog for JSON or CSV import.
- `import:execute` — Ingests data wrapped in an atomic SQLite transaction with live progress broadcasting.
- `import:progress` — Event channel broadcasting ingestion progress updates to renderer.

### BACKUP
Automated daily snapshots, rotation, and disaster recovery.
- `backup:create` — Generates ZIP backup containing JSON export and attachments.
- `backup:list` — Lists all backup archives in the backup folder sorted newest first.
- `backup:restore` — Restores database records and attachments from a backup ZIP archive.
- `backup:get-settings` — Fetches auto-backup toggle, folder, and retention limits.
- `backup:set-settings` — Updates auto-backup preferences and retention count.
- `backup:select-folder` — Prompts native folder picker dialog for custom backup destination.

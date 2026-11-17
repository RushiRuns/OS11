# What the Android app still needs for sync (found in the first real phone test, 2026-11-17)

The desktop side of LAN sync works with a real phone: pairing by QR, both directions, creates, edits, completes. These are
the things that are left, and which side each needs. Everything below was seen in the desktop's log or read in the Android
source (read only from the desktop repository; nothing in the Android project was changed from here).

## Needs the Android app

### 1. The clock's device part (a bug; one line)
`app/src/main/java/com/os11/app/di/DatabaseModule.kt`, line 26:

    DefaultHlcClock(clock, "local-device")

SYNC.md section 4: the device part is the first 8 hex characters of `local_identity.id` without dashes. `Hlc.format` turns
`"local-device"` into `localdev`, so every change the phone stamps carries `-localdev`, and a strict receiver refuses it. The
desktop accepts exactly that value (`LEGACY_PHONE_DEVICE_PART` in `src/main/sync/hlc.ts`) so nothing already stamped is lost.

To do: build the clock with the phone's real id (the one it sends in `hello`, e.g. `f8413eef-...` gives `f8413eef`), and make
`Hlc.parse` check the format (13 digits, 4 hex, 8 hex) so a test would have caught this. Changes already stamped `localdev`
stay as they are; they are only strings that sort after every hex suffix. When no phone has such clocks left, the desktop's
exception can be removed.

### 2. First pairing: the full snapshot (SYNC.md section 8, "First pairing and resync")
The phone only sends what is in its outbox, and the outbox is cut to the newest 5,000 entries (`MAX_OUTBOX_CAP`) and
emptied of what a peer acknowledged. A computer paired for the first time therefore never receives the rows that
existed before: in the test, only later edits arrived, as partial changes (for example "My Day" for a task the desktop
had never seen). The desktop now holds such a change back instead of making an empty task, but the task itself never comes.

To do: when a computer is paired for the first time (or asks with `resync_request`), send every synced row as an upsert with
all its fields and its stored clocks (`sync_field_clock`), and every tombstone (a delete with its `delete_hlc`), in ordinary
`changes` batches. The desktop applies them with the normal merge; rows it already has are not changed by an older clock.
The phone answers `resync_request` today with `resync_unsupported`.

### 3. Two tags with the same name (SYNC.md section 7)
The phone has no rule for a tag that arrives with a name another tag already has (different id). Its unique index on the name
makes the apply fail and the whole batch is lost. The rule: the lower id wins, links and sub-tags move to it, the other tag is
deleted. The desktop already does this (`remote-writer.ts`, `resolveTagCollision`); until the phone does, avoid making a tag on
one side that exists on the other under another id.

### 4. Settings from the desktop
The phone sends the 7 allowlisted settings (`SYNCED_SETTINGS_ALLOWLIST`) but does not apply a `settings` change it receives:
its remote entities are workspaces, tasks, areas, projects, sections, tags, milestones, reminders, attachments, task_tags and
task_dependencies. The desktop does not apply or send `settings` yet either. Both sides should do it together, with the
allowlist enforced on receiving (a peer must not be able to set any other key).

### 5. Attachment files (SYNC.md section 7, "Attachment blobs")
Not built on either side. Rows for file attachments arrive with an empty path on the desktop.

## Needs a decision, or SYNC.md updated (Android repository)
- Error codes the desktop sends that SYNC.md does not list: `clock_skew` (the phone's clock is more than a day ahead; the phone
  shows only "The computer refused to sync."), `bad_frame`, and `resync_unsupported` (sent by the phone).
- The `changes` and `ack` frames' fields are not in the field table (section 9); the desktop follows the Kotlin code.
- Subtask cycles (section 7): "the task keeps its previous parent" cannot be done without history. The desktop detaches the task
  whose placement clock is highest to the top level, on whichever device finds the cycle, and both reach the same result.
- Goals stay device-local by design (they do not sync).

## Needs the desktop only (done or deliberately left)
- Done: a change that cannot be read is now set aside in the conflict log (counted on the Settings > Sync page) and the cursor
  moves past it, so one bad change can no longer hold every later change back.
- Left on purpose: pruning the desktop's outbox. It is small (403 entries after the first real sync), and without the snapshot
  of item 2 a newly paired phone could only be brought up to date from the outbox.
- Left until the phone applies settings: syncing the 7 settings.
- Needs the owner's sign-off (the migrations README asks for it near the full-text index): inserting a task that has a project and
  no area fails with "database disk image is malformed" because of migration 0009's triggers; sync works around it.

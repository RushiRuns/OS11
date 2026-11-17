# Sync between the desktop and the Android app: what was found, what was done, what is left

Found in the first real phone test (2026-11-17), when the owner paired a real phone with the desktop. With the owner's permission
the findings that needed the Android app were fixed there too, on the branch `fix/desktop-sync-findings` of the Android
project (not merged, not pushed). This file is the status of each.

## Done on the Android side (branch `fix/desktop-sync-findings`)

### 1. The clock's device part (it was a bug)
`DatabaseModule.kt` made the clock with the placeholder id `"local-device"`, which `Hlc.format` turned into `localdev`, so every
change the phone stamped carried a device part that is not 8 hex characters (SYNC.md section 4). The desktop refused them.
Now `DefaultHlcClock` is made without an id and refuses to stamp until `bindDevice()` gives it the phone's real id (the first 8
hex characters of `local_identity.id`); `TrackedWriter` and `ApplyRemoteWriter` bind it before they stamp anything
(`HlcBinding.kt`). `bindDevice` accepts only a UUID or hex text, so a name cannot slip in again, and it picks up where the stored
clock left off. Changes already stamped `localdev` stay as they are; the desktop accepts exactly that value for them
(`LEGACY_PHONE_DEVICE_PART` in `src/main/sync/hlc.ts`) and the exception can go once no phone has such clocks left.

### 2. First pairing: "Send everything" (SYNC.md section 8)
The outbox only holds what changed since the phone last synced with any computer (and is cut to the newest 5,000), so a computer
paired for the first time never received the rows from before. `TrackedWriter.queueSnapshot()` queues every synced row with the
clocks it already has, and every tombstone, as ordinary changes; nothing is stamped anew, sending twice changes nothing, and a
newer edit on the other side is never overwritten. It is a button on the Sync screen ("Send everything", with a confirmation)
and not automatic on pairing, on purpose: it sends whatever is on the phone, including test data left over from earlier (the mock
desktop's "Mock task 1" to "Mock task 6" are on the owner's phone), so the person decides when, after cleaning up.

### 3. Two tags with the same name (SYNC.md section 7)
`ApplyRemoteWriter` now merges them like the desktop: the lower id wins, links and sub-tags move to it (tracked writes), the other
tag is deleted, and later changes that name the loser are pointed at the winner (the loser's tombstone keeps `__merged_into`).
Before, the unique name index made the whole batch fail.

### 4. A change with only some of a row's fields
A change that sets only "My Day" on a task the phone never received made an empty task, as it did on the desktop. It now waits
(in `sync_pending`) until the creation arrives and is applied after it.

### 5. Settings
The phone sent its 7 allowlisted settings but dropped the ones it received. It now applies them (`SettingRemote`): only the
allowlist is ever accepted, a value that is not JSON text is ignored before any clock is recorded, and a peer can never delete a
setting. The desktop sends and applies them too (migration 0022, `settings` entity with `onlyKeys`).

## Done on the desktop side
- Accepts the phone's old `localdev` clocks (and only them); sets an unreadable item aside in the conflict log, counted on the
  Settings > Sync page, and moves on instead of holding every later change back; a change with only some fields of an unknown
  row waits instead of creating an empty row; settings sync (item 5).

## Left
- **Attachment files**, **cleaning up the outbox** and **a resync request**: built on both sides on 2026-11-18, see
  "Done since" below. What is not built: files bigger than 25 MB, and a button on the desktop that asks the phone for everything
  (the phone answers such a request; only the phone's screen has the button).
- **The migrations README asks for the owner's sign-off** before anyone touches the full-text index area. Inserting a task that has a
  project and no area fails with "database disk image is malformed" because of migration 0009's triggers; sync works around it.
- **Goals** stay device-local by design.
- **The phone's date picker can send the word "someday" as a date.** `OSDatePicker.kt` (the "Someday" quick option) calls
  `onDateSelected("someday", null)`; on 2026-11-17 a task reached the desktop with `due_date = "someday"` and no `bucket`
  (SYNC.md: `bucket` and `due_date` are mutually exclusive, and a date is `YYYY-MM-DD`). It broke the desktop's Planned view. The desktop
  now refuses any change that puts something other than a real day (or null) in `tasks.due_date`, `tasks.my_day_date`,
  `projects.due_date` or `milestones.due_date`: the whole change is set aside as "could not be applied" with the reason, and the phone's
  copy stays as it is. The phone should turn that option into `bucket = "someday"` with `due_date = null` before it is saved.
  `tasks.follow_up_date` is not checked yet: SCHEMA.md does not say what format it has.

## SYNC.md (Android repository) corrections that were made
The error codes the desktop sends and the phone answers (`clock_skew`, `bad_frame`, `resync_unsupported`), the fields of the
`changes` and `ack` frames, the rule for subtask cycles (the desktop detaches the task whose placement clock is highest), the
legacy `localdev` clocks, and what "Send everything" is.

## Done since (2026-11-18): the outbox is cleaned up, a full resync works, attachment files travel
All of it is in the Android SYNC.md (sections 7, 8 and 9) and built on both sides.
- **Outbox cleanup.** A row goes when every paired phone confirmed it and it is older than 14 days; a phone not seen for 90 days does not
  hold it back; no paired phone means nothing is deleted; the newest row stays. Runs when sync starts and at the start of every session.
- **Cursor check and snapshot.** After the handshake each side compares the other's cursor with what its outbox still holds: a peer
  behind the cleaned-up part gets a snapshot (every row with its stored clocks, and every tombstone, as ordinary changes); a peer
  *ahead* of the outbox's numbering (this database came back from an older copy) gets the numbers reserved first.
- **`resync_request`** (`{ reason }`, the reason may be missing): the receiver queues a snapshot. The phone's Sync screen has "Get everything
  from the computer".
- **Attachment files.** Frames `blob_request`, `blob_offer`, `blob_done` and one binary chunk frame (SYNC.md section 9); one window of at
  most 1 MiB per request; SHA-256 of the whole file checked; resumable; 25 MB limit; the path is made from the two ids and a plain
  extension, never from the name the other side sent; a deleted attachment (or task) deletes its file on the device that applies it.

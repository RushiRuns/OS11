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
- **Attachment files** (SYNC.md section 7, "Attachment blobs"): not built on either side. Rows for file attachments arrive with an
  empty path on the desktop.
- **Pruning the desktop's outbox**: left on purpose (it is small: 403 entries after the first real sync, and a newly paired phone
  is brought up to date from it).
- **A resync request** (`resync_request`): the phone answers `resync_unsupported`; "Send everything" covers the first-pairing case.
- **The migrations README asks for the owner's sign-off** before anyone touches the full-text index area. Inserting a task that has a
  project and no area fails with "database disk image is malformed" because of migration 0009's triggers; sync works around it.
- **Goals** stay device-local by design.

## SYNC.md (Android repository) corrections that were made
The error codes the desktop sends and the phone answers (`clock_skew`, `bad_frame`, `resync_unsupported`), the fields of the
`changes` and `ack` frames, the rule for subtask cycles (the desktop detaches the task whose placement clock is highest), the
legacy `localdev` clocks, and what "Send everything" is.

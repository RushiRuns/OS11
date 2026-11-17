# ADR-0011: LAN sync with the Android companion follows the Android SYNC.md contract

## Status
Accepted (2026-11-12) by the owner ("Accept it"). Written from the Android repository (`SYNC.md`, `ADR-A15`,
`ADR-A18`). The Android half is already built (database version 5). No desktop sync code exists yet; this ADR only
fixes the contract and the order of work.

## Context
ARCHITECTURE.md designs sync from day one ("Phase 2": mDNS, WebSocket, `sync_queue`, last-write-wins) but never
fixed the details, and it says auth is a device UUID token. The Android app has since built the write path for sync
(a hybrid logical clock, per-field clocks, an outbox, tombstones) and written the contract both sides must follow in its
`SYNC.md`. A pure merge rule and a two-device simulator on the Android side (random creates, edits and deletes,
3,000 sequences, late, reordered and duplicated delivery) found one flaw in the first contract, now fixed (item 16).

What the desktop has today (checked 2026-11-12):
- `sync_queue` exists (`0001_initial_schema.sql`) with a different shape: `id`, `operation`, `table_name`, `record_id`,
  `payload`, `target_device_id`, `created_at`, `retry_count`. Nothing writes to it and nothing reads from it.
- No `sync/` code, no HLC, no tombstones, no field clocks, no WebSocket server, no TLS.
- `devices` has `pairing_token` (a bearer token), `local_identity` has the device UUID.
- `ws_default` and `area_default` already exist (migration `0008`), the same fixed ids Android moved to (ADR-A15).
- Per-device columns that must not sync exist: `reminders.is_triggered`, `reminders.snoozed_until`,
  `tasks.pomodoro_count`, `attachments.local_path`, `sections.is_collapsed`, `devices.pairing_token`, and the
  `key_result_id` columns added by the OKR migration (`0018`). Goals (objectives, key results) stay device-local in v1.1.

## Decision
Adopt the Android `SYNC.md` as the single contract, with these desktop changes (numbering is SYNC.md section 12):

1. **Reshape `sync_queue`**: `seq` (autoincrement), `id` (idempotency key), `operation` (`upsert`/`delete`), `entity`,
   `entity_id`, `payload` (per-field `{ value, hlc }`), `target_device_id`, `created_at`, `retry_count`. New migration
   `0019`; the current table is empty, so it is dropped and recreated.
2. **Add tables**: `sync_field_clock`, `sync_tombstone`, `sync_peer_state`, `sync_pending`, `sync_conflict_log`,
   `sync_local_state` (definitions in the Android `SCHEMA.md`; `sync_tombstone` has the `snapshot` column from item 16).
3. **HLC and merge groups identical on both sides**: format `<13-digit wall ms>-<4 hex counter>-<8 hex device>`; the
   merge group table of SYNC.md section 5. The shared vectors are the conformance test (see below).
4. **TLS**: `wss://` with a self-signed certificate; its fingerprint is in the pairing QR code. Replaces `ws://`.
5. **Auth**: one-time pairing token, long-lived device secret, challenge-response. `devices.pairing_token` stops being a
   bearer credential.
6. **Exclude per-device columns from sync** (list above, plus `devices.pairing_token`).
7. **Fixed ids**: already true for the default workspace and area; deterministic UUIDv5 ids for recurring occurrences with
   the shared namespace constant.
8. **Tag-name collision merge** (`tags.name` is UNIQUE): the lower id wins, links are repointed, the loser is tombstoned.
9. **Tombstones and cascade tombstones** on every permanent delete.
10. **`'local'` placeholder** author and device values rewritten to the real device id before the first send.
11. **Settings sync allowlist** (7 keys in the Android SCHEMA.md).
12. **`collaboration_members.resource_type`** values updated for the area/project hierarchy.
13. **Attachment blob transfer** (frames in SYNC.md section 9), paths derived from ids.
14. **Recurring completion** uses the deterministic occurrence id.
15. **React Native plan removed** from the desktop phases document: the Android app is native Kotlin; types and the
    NLP, recurrence and scheduling logic are shared through test vectors, not code.
16. **A permanently deleted row keeps its field values and clocks next to the tombstone** until the tombstone is purged
    (90 days and acknowledged by every trusted peer). Every field is then a register that only moves forward (last write
    wins per merge group on its clock, the tombstone is the newest delete clock), and a row shows when it has no tombstone
    or some group is newer than the tombstone. This is Android ADR-A18. Without it, a delete on one device and an edit of
    the same row on the other, before they meet, leave the two devices with different data forever. On the desktop this
    means `sync_tombstone.snapshot` (JSON of the row's synced fields, written in the delete's transaction) and keeping
    `sync_field_clock` rows on delete.

### Conformance
`domain/src/test/resources/vectors/sync/remote_apply_vectors.json` in the Android repository (17 cases: clocks, ties,
merge groups, tombstones, an edit after a delete) is copied into this repository's tests and run by a Vitest suite
against the desktop's merge function: same plan (`write`, `ignore`, `tombstone`) and same visibility for the same input.
Further shared files (HLC tick and receive, tag collision, deterministic ids) are added on both sides together.

### Order of work on the desktop
1. Migration `0019` (items 1, 2, 16) and the write path that fills the outbox, clocks and tombstones in the same
   transaction as every write (what the Android `TrackedWriter` does).
2. HLC, merge groups and the remote-apply writer, with the shared vectors.
3. Sync service in the main process: TLS server, pairing, challenge-response, frames, batching and acks.
4. mDNS advertisement of `os11-sync._tcp`, status in Settings, manual "Sync now", unpair.
5. Blobs, soak test, reset-and-resync.
The Android side builds its engine first against a mock desktop (`tools/mock-desktop/`, Node `ws`), so desktop work can
start from step 1 without waiting for the phone.

## Consequences
- Every desktop write to a synced table must go through one tracked writer; direct SQL elsewhere would break sync.
- A permanent delete keeps data for up to 90 days instead of freeing it at once.
- Both apps must bump `sync_schema_version` together when synced fields, entities or merge groups change; a mismatch
  refuses the session ("Update OS11 on both devices").
- Goals stay device-local; a synced task never carries a `key_result_id`.

## Open points
- Rows that are links between two others (`task_tags`, `task_dependencies`) have no field to carry a clock, so a re-add
  after a delete cannot beat the tombstone; they need a presence field with a clock. To be decided with the Android side.
- Whether the sync server runs only while the app window is open or also from the tray (assumed tray).

## Amendment (2026-11-17): the fixed ids were not true of every database
"Context" and item 7 say the default workspace and area are already `ws_default` and `area_default`. That is true of a
database created by the committed migration `0008`, but not of one that was migrated by an earlier draft of it. A copy of
the owner's real database showed: the default area is `area_personal` (no `area_default`), two of three areas belong to a
workspace `workspace_default` next to `ws_default`, and two trashed tasks point at an area that no longer exists. The
phone parks an area whose workspace it does not know and drops it after 14 days, so most of the data would never have
reached it.

Decision (owner approved "Yes, write 0020"): a data-only migration `0020_default_ids.sql` renames `area_personal` to
`area_default`, moves the areas of `workspace_default` into `ws_default` and removes the empty old workspace, repoints
projects, tasks and goals, and repairs references to a deleted area. It changes no other field (not `updated_at`), does
nothing on a database that is already right, and does not merge two areas if both ids exist. It runs before the first
clocks are stamped on existing rows, so sync never sees the old ids.

Found with it: the runner's backup copied only the main database file, which in WAL mode can be days older than the
newest writes. It now folds the write-ahead log into the main file first (`wal_checkpoint(TRUNCATE)`).

## Amendment (2026-11-17): how local writes are tracked
Consequences say "every desktop write to a synced table must go through one tracked writer". The desktop has about a
hundred write statements in eleven repositories, an import service that writes directly, three SQL triggers that rewrite
`tasks.area_id` and foreign key cascades that delete or change rows by themselves, so routing each call site by hand
would miss one sooner or later. Decision: tracking is done by the database, not by call sites.
- Migration `0021` puts triggers on the ten synced tables that mark a changed row in `sync_dirty` (SQLite fires them for
  cascades and for other triggers' writes too). One function, `flushDirty`, is the only code that stamps clocks, appends
  to the outbox and writes tombstones: a field is compared with `sync_shadow` (what was last tracked), a change is
  expanded to its whole merge group, a vanished row gets a tombstone that keeps its data (item 16).
- Every repository handle is wrapped so `flushDirty` runs at the end of each write transaction, or right after a single
  statement; a timer, closing the database and the start of a sync session pick up anything written through an unwrapped
  handle. A crash between a write and its tracking loses nothing: the mark is committed with the write.
- A test fails when a synced table gets a column that nobody classified, or a trigger drifts from the field list.
- Only the ten entities the phone applies are tracked; settings, comments and pomodoro sessions wait until it applies them.
- `workspace_id` is a constant (`ws_default`) on tasks and projects; areas send their own column.

## Amendment (2026-11-17): the transport (step 3 of the order of work)
- **`wss://` only.** The server (`src/main/sync/sync-server.ts`, package `ws` 8.18.0, exact) has no cleartext listener and no
  fallback. TLS 1.2 or newer. A plain HTTPS request gets "426 Upgrade Required" and nothing else.
- **Certificate.** Made once on the first run (`certificate.ts`), written as DER by hand with Node's `crypto`: no package and
  no `openssl` program. RSA 2048 with SHA-256, the same kind of certificate the Android mock desktop uses and the phone's
  pinned TLS client was built and tested against. (EC was considered first and dropped: the reason, a size limit of the
  credential store, was measured and does not exist.) The fingerprint in the QR code is the SHA-256 of the DER encoding. It
  is replaced only when unusable (missing or damaged half, key that does not match, under 30 days left); phones paired with
  the old one then have to pair again, and the status says so.
- **Secrets.** The certificate's private key and every phone's device secret are in the operating system credential store
  through `keytar` (already a dependency; measured on Windows: 2,000 characters round trip) and nowhere else: not in the
  database, not in a file, not in a log. If the credential store cannot be used, sync does not start; there is no file
  fallback. `devices.pairing_token` is gone (migration 0019).
- **Pairing and authentication** follow SYNC.md section 9 and the Android reference (`ServerAuthGate`): one-time token (16
  URL-safe characters from 12 random bytes, 5 minutes, single use, replaced when used, expired or guessed at ten times in a
  row), `pair` / `pair_ok`, `hello` / `challenge` / `auth` / `hello_ack`, refusal codes `otp_invalid`, `otp_expired`,
  `unknown_peer`, `auth_required`, `auth_failed`, `version_mismatch`. One addition not in SYNC.md's list, taken from the mock
  desktop: `bad_frame` for a frame that is not part of the protocol. The answer is `HMAC-SHA256(secret, nonce || phone id)`;
  `auth_vectors.json` passes and 2,000 random cases agree with the mock desktop's independent implementation.
- **Limits on strangers:** at most 8 connections that have not yet been accepted (more are turned away unread), 15 s to be
  accepted, frames over 1 MiB closed with 1009, binary frames refused (blobs come later), silent connections dropped by
  pinging every 30 s.
- **Opt-in.** The server does not start by itself. The Settings > Sync page (step D6) starts it and shows the pairing code.

## Amendment (2026-11-17): sessions and applying the phone's changes (step D4)
The session follows SYNC.md sections 5 and 6 and is a port of the Android `SyncSession`
(`src/main/sync/sync-session.ts`, `session-adapter.ts`); applying changes follows section 7 and is a port of
`ApplyRemoteWriter` (`remote-writer.ts`, `remote-entities.ts`, `change-codec.ts`, `peer-store.ts`).
- **Frames.** `hello` / `hello_ack` / `changes` / `ack` / `ping` / `pong` / `resync_request` / `error` / `bye`. The batch id is
  `<sender device id>-<first seq>-<last seq>`. A batch has at most 200 items or 256 KB, whichever comes first (about 130
  tasks), and one is in flight at a time. The `hello` carries the highest sequence number of the *other* device's outbox
  that was applied here; `hello_ack` carries ours. After a cut connection both sides resume from those, and an item seen
  twice is acknowledged and applied once (applying is idempotent, and the cursor moves in the same transaction as the
  rows). Unanswered frames are sent again every 5 s. `changes` and `ack` are not described field by field in SYNC.md: the
  shapes come from the Kotlin code and the mock desktop.
- **Clock skew.** A change more than 24 hours ahead of this computer's clock refuses the whole batch with `error` code
  `clock_skew` and closes the connection; nothing of it is applied. The Settings page shows why and offers "Apply anyway",
  which accepts that phone's clock until its connection ends (the desktop's own clock is never moved by it). `clock_skew` is
  **not in SYNC.md's list of codes**; a phone that does not know it shows a generic refusal. `resync_unsupported` is
  also not in the list: it is what a phone answers to a `resync_request`, since a full resync is built on neither side yet.
- **A bad change cannot block the rest.** A change this desktop's tables refuse is set aside in `sync_conflict_log`
  (`field = '__rejected__'`), counted in the status, and the following changes still apply. Each change runs in its own
  savepoint inside the batch's transaction. A frame that is not valid JSON, or an item with a bad id or clock, is a
  `bad_frame` refusal.
- **Never echoed.** What a phone sends is written with tracking marks cleared (`absorbRemoteWrites`), so it never enters this
  desktop's outbox and never bounces back.
- **Missing parent (section 7).** A change that points at a row that has not arrived waits in `sync_pending`, is applied
  when the row does, and is dropped after 14 days. An edit of a row whose creation is still waiting waits behind it.
- **Deleted parent** (not specified in SYNC.md; found with a random two-device simulator and decided here). Where the
  database itself would empty the reference when its target is deleted (a task's project, area or section, a project's
  area, a tag's parent), it is emptied here too, and *remembered*: if the target is brought back by a later edit and nobody
  changed the field in between, it is given back. Where a row cannot exist without its parent (a subtask, a reminder, an
  attachment, a section or milestone, a link), a new row waits, and a row that is already here and is put under a deleted
  parent is removed with a tombstone at the parent's clock, with its data kept (what the other device did when it saw the
  delete).
- **Same tag name on both devices (section 7).** The lower id wins, the loser's links and sub-tags are moved to it, the
  loser is deleted (tracked, so the phone learns it), and later changes naming the loser are redirected
  (`sync_meta` key `tag_merge:<id>`). **The phone has no such rule:** it would fail on its unique name index and lose the whole
  batch, so tags with the same name on both sides must be renamed before the first sync, or the phone must implement
  section 7.
- **Cycles.** SYNC.md says the later placement "is rejected and the task keeps its previous parent". Without history that
  is not possible to do the same way on both devices, so the desktop moves the task whose placement clock is highest to
  the top level, on whichever device finds the cycle, and the same is decided on both. A dependency cycle removes the link
  with the highest `present` clock. Both are written to the conflict log.
- **Pushing.** A local change reaches the outbox, then a connected phone, after a 300 ms pause (a burst of edits goes out as
  one batch). The pause is a timer, never inside the write itself, which may not be committed yet.
- **Not done, and said so.** Attachment *files* are not transferred (a file attachment made on the phone has an empty path
  here); the outbox is never pruned; there is no resync. Settings, comments and pomodoro sessions are not synced.
- **A limit that remains.** The simulator (random edits on two desktops, a link that loses, repeats, reorders and cuts
  frames) agrees on all but one of the first 3,000 histories. In that one, a task is deleted on one device and brought back
  by an edit while one of its subtasks is edited and its project has not arrived: one subtask stays missing on one device.
  It is kept as a test that is expected to fail (seed 2438), so nobody forgets it.
- **A bug that was already in the app.** Inserting a task that has a project and no area fails with "database disk image is
  malformed" (migration 0009's triggers against the full-text trigger). The app never does it; sync does it in two steps
  (insert, then set the project). Not fixed in the migrations, because their README asks for sign-off near the full-text
  index.

## Amendment (2026-11-17): being found on the Wi-Fi (step D5)
- **What is announced** (SYNC.md section 9, "Discovery"): the service `_os11-sync._tcp` on the port of the `wss://` server, named
  "OS11 <computer name>", with the TXT records `dev` (this desktop's device id, the same value as `dev` in the QR code) and `v`
  (`1`, as text). IPv4 only, as the phone looks for IPv4 only. Checked against the real package's records without any network
  traffic (`tests/sync/discovery.test.ts`).
- **Package:** `bonjour-service` 1.4.4, exact, owner-approved, installed with `--ignore-scripts` (see DEPENDENCIES.md).
- **A convenience, never trust.** The phone checks the pinned certificate and the challenge-response whoever answers. If
  announcing fails (the package cannot load, another program holds the mDNS port, a firewall refuses) the server keeps
  running and pairing by QR code is unaffected; the reason is in `status().discovery.error`. The package's own error handling
  would throw inside the main process, so `discovery.ts` hands it a handler and listens to its socket's `error` event.
- **Lifecycle.** Announcing starts after the server listens and ends when it stops. A check every 30 s compares the computer's
  IPv4 addresses with those announced and announces again after a change of network (a laptop moved to another Wi-Fi);
  a failure on one network is retried on the next.
- **Off unless asked for.** `SyncService` announces only when it is given `discovery: advertiseWithBonjour`. Tests do not,
  because announcing opens UDP port 5353 and can bring up the firewall question. **Step D6 must pass it** when it wires the
  service into the app.
- **Not verified:** that a real phone on a real Wi-Fi sees the announcement (D7), and the Windows firewall behaviour the first
  time the app announces (Windows may ask whether to let the app use private networks; "Private" is enough).

## Amendment (2026-11-17): the Settings > Sync page and wiring into the app (step D6)
- **Off until the owner turns it on.** The setting `sync_enabled` (settings table, default `false`) decides whether the server
  starts when the app starts. Nothing listens on the network before the owner chooses to. The page's switch is a button, as the
  other settings pages have ("Enabled" / "Disabled").
- **The page** (Settings > Sync) shows: the switch with the address it waits on; the pairing QR code as a picture (never its
  text) with a countdown, "New code", the address to type if scanning fails and the first 16 characters of the certificate
  fingerprint; the paired phones with "Connected now", "Last synced", "Unpair" (asked twice), and for a phone whose clock is a day
  ahead the reason and "Apply anyway"; and details: whether the phone can find this computer by itself, how many changes wait
  for a missing row, how many were refused. The code is black on white in every theme (a scanner reads dark on light) and is
  shown at a whole number of pixels per square. Read back with OpenCV's decoder, it gave the exact pairing text.
- **QR package:** `qrcode-generator` 2.0.4, exact, owner-approved, zero dependencies (see DEPENDENCIES.md). It was chosen over
  `qrcode` 1.5.4, which would have added 17 packages for a command-line tool we do not use.
- **Where it lives.** `src/main/sync/app-sync.ts` (the logic: the choice, the state, the QR picture, what happens when the phone's
  changes arrive; no Electron in it, tested with a real server and a second database), `app-sync-main.ts` (Electron: user data
  folder, credential store, announcing, the main window), `ipc/sync-handlers.ts` (channels `sync:get-state`, `sync:set-enabled`,
  `sync:get-pairing-code`, `sync:new-pairing-code`, `sync:unpair`, `sync:apply-anyway`, events `sync:state-changed`,
  `sync:data-changed`; payloads are checked; nothing secret crosses them). The Settings > Sync page is a plain view of its inputs
  (`SyncSettingsView`) plus a small container (`SyncSettings`).
- **When the phone's changes arrive** the main window reads everything again (`reloadAfterSync`: tasks, lists, projects, areas,
  tags, counts, attachments, and the sections and milestones of the projects that are open, which are replaced, not just
  added to, so one the phone deleted disappears). The first sync of many batches is one notice (250 ms after the last batch).
  If reminders were among the changes, their timers are set again (the app keeps reminder timers in memory); if tasks were, the
  tray badge is recounted.
- **Found while doing this: reminders.** Whether a reminder has gone off is kept per device and is not synced, so every reminder
  that came from the phone arrived as "not gone off", and every old one would have fired a notification on the first sync.
  A reminder that is already due when it arrives is now marked as having gone off (the phone is where it fires); one moved to a
  later time starts again.
- **Quitting.** The server and the announcement are closed first (a few hundred milliseconds), then the app quits again.
  The owner's choice is not changed by quitting.
- **Channel names.** `IPC.SYNC` already had three channels reserved in the original plan (`get-status`, `pair-device`,
  `queue-change`), unused; they are left alone and documented as such.
- **Not verified:** how the page looks inside the real app window (the page was shown in a browser with made-up data, light and
  dark, not in Electron), the Windows firewall question the first time the server and the announcement start, and a real phone
  scanning it (D7). The app was not started on the owner's real database.

## Amendment (2026-11-17): the first real phone test (step D7)
- **Found:** the first real sync (the phone's QR scan, the wss connection, the desktop's 400 items to the phone) worked. The
  phone's newer changes (from its outbox number 4181) were refused as "no valid clock": their device part was `localdev`, not
  8 hex characters. Cause, on the Android side (read only for this repository): `DatabaseModule.kt` builds the clock with the
  placeholder id `"local-device"` instead of the phone's `local_identity.id`, which SYNC.md section 4 requires; the phone's
  own parser only checks length and dashes, so its tests never noticed.
- **Decision (owner approved "Yes, accept localdev only"):** the desktop accepts exactly the device part `localdev`, nothing
  else that is not hex (`hlc.ts`, `LEGACY_PHONE_DEVICE_PART`), so the changes already stamped that way are not lost. It
  sorts after every hex suffix, so it matters only as the last tiebreaker. **The phone should still be fixed** (pass the real
  device id); the exception can then be removed once no phone has such clocks left.
- A rejection now names the field, the row and the value received, so a mismatch like this one can be read from the log.
- "Last synced" on the page counts a session that reached the syncing state even if no batch moved (before, a session with
  nothing new left it at the time of the last batch).
- **Unreadable items.** An item that cannot be read (a bad clock, a bad id) is now set aside in the conflict log, so the page counts it
  under "could not be applied", and the cursor moves past it. Before, a batch made only of such items left the cursor where it was
  and came again in every session, holding back everything after it.
- **What is left, and who needs to do it:** `docs/ANDROID-SYNC-HANDOFF.md` (the phone's clock id, the first-pairing snapshot, tags with
  the same name, applying settings, attachment files, and the SYNC.md corrections). Settings sync on the desktop and outbox pruning
  were left on purpose until the phone side exists (see that file).
- **Found in the same test: empty rows.** After the "localdev" change was accepted, six changes that set only `my_day_date` on
  tasks this computer had never received created six tasks with an empty title in the owner's real database (visible in My
  Day). Cause: the phone sends only changes made since it last synced with any computer, and the first-pairing full snapshot of
  SYNC.md section 8 ("First pairing and resync": every row with its clocks) is built on neither side, so tasks that
  existed on the phone before it was paired with this computer never arrive whole. **Fix (desktop):** a change that lacks a
  field a new row cannot exist without (a task's title, a project's name) now waits in `sync_pending` for the rest, instead of
  creating an empty row; it is applied when the creation arrives, together with later edits of that row, in order. The six
  rows already made were left alone on purpose: deleting them here would be tracked and sent to the phone as a delete of real
  tasks. **Still open (needs the phone):** the full snapshot on first pairing. Until it exists, tasks made on the phone before
  pairing do not appear here.

## Amendment (2026-11-17): settings sync, and the phone-side fixes (step D8)
The owner allowed changes to the Android project for what the first real phone test found
(branch `fix/desktop-sync-findings` there; see `docs/ANDROID-SYNC-HANDOFF.md` for each item).
- **Settings sync, both ways.** Of all settings only the seven of SCHEMA.md's allowlist travel (`day_starts_at`, the four pomodoro
  numbers, `waiting_stale_days`, `follow_up_notify_time`), as `settings` entities keyed by `key` with one field, `value`, the JSON text
  as stored. Migration `0022` adds triggers that mark a row only for those keys; `synced-fields.ts` has the entity with `onlyKeys`; a
  database that was tracked before has its seven keys brought under tracking once (`tracking_baseline_settings`, seed clock). The
  desktop refuses any other key from the phone, sets aside a value that is not JSON text, and never lets the phone delete a setting;
  when one arrives, what depends on the day start is told (`os11:day_starts_at_changed`). The phone does the same on its side. The
  list is the same in three places (the triggers, `SYNCED_SETTING_KEYS`, Android `SYNCED_SETTINGS_ALLOWLIST`) and a test fails when
  they differ. `sync_schema_version` stays 1: the phone already counted `settings` among what it sends.
- **Phone-side fixes** (Android): the clock stamps with the phone's real device id; "Send everything" (the first-pairing snapshot, a
  button); the same-name tag merge; a partial change to an unknown row waits; settings are applied.

## Amendment (2026-11-18): the outbox is cleaned up, a full resync works, attachment files travel (step D9)
The owner asked for the three things that were left (attachment files, cleaning up the outbox, a resync request). Both apps were
changed (desktop `feat/lan-sync`, Android `fix/desktop-sync-findings`); the contract is the Android `SYNC.md` sections 7, 8 and 9.
- **Gaps in SYNC.md found and filled** (and written into it): the fields of `blob_request`, `blob_offer` and `blob_done` and the layout
  of the binary chunk frame were not specified (only the names were); `resync_request` had a `reason` on the phone and no fields in the
  document; the outbox had no retention rule (only tombstones did). The choices are in the document: windows of 1 MiB per request as
  flow control (OkHttp closes a connection whose send queue passes 16 MiB), an offer that carries the SHA-256 of the whole file, ids that
  may become part of a path are `[A-Za-z0-9_-]{1,64}`, and 14 days / 90 days for the outbox.
- **Outbox** (`src/main/sync/outbox.ts`): `pruneOutbox`, `queueSnapshot`, `ensureOutboxCovers`. The pruned-through number is `MIN(seq) - 1`
  and the newest row is never deleted, which also keeps `MAX(seq)` honest for the "peer is ahead of us" check. No schema change: the one
  new fact is `sync_meta` key `snapshot_through:<phone id>`.
- **Files** (`blob-protocol.ts`, `blob-store.ts`, `blob-engine.ts`): one engine per connection, started when the session has nothing else
  to send; the server now accepts binary frames from an authenticated phone and refuses them before (`auth_required`). `attachments.local_path`
  is set only after the file passed its check, and it is not a synced field, so nothing is echoed back.
- **Known limits.** Files over 25 MB are rows only ("Too large to sync"). The snapshot goes into the outbox that every phone reads, so with
  two phones the second also receives it (harmless, wasted traffic). A file that the phone deleted while the computer was off is removed when
  the delete arrives; a file for an attachment that was removed some other way stays on disk. `protocol_version` was not bumped: an old
  build on one side and a new one on the other would see binary frames it does not know, so update both apps together.
- **Verified:** the engine and the disk side on two real folders and databases (loss, repeats, reordering, a flipped bit, a cut and resume),
  over the real secure connection on the desktop, and on the phone side in Robolectric with two real databases. **Not verified:** a real phone
  sending and receiving a real file (to be done by hand), and a transfer over a Wi-Fi that drops.

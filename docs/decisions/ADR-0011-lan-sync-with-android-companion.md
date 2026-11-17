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

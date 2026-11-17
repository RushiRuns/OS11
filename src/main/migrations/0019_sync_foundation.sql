-- ============================================================
-- Migration 0019: LAN sync foundation (ADR-0011 items 1, 2 and 16; Android SYNC.md section 12)
--
-- Gives the database the places sync needs. It does NOT write anything into them: the write path that fills
-- the outbox, the field clocks and the tombstones is the next step of the work (ADR-0011, "Order of work", step 1).
--
-- Human review: this migration drops a table (sync_queue, which nothing has ever written to or read from, see
-- ADR-0011 "Context") and a column (devices.pairing_token, a bearer credential that sync replaces with a device
-- secret kept in the OS keychain). Both are approved in ADR-0011 items 1 and 5.
-- ============================================================

-- 1. Outbox. Reshaped from the Phase 2 placeholder: drain order (seq), idempotency key (id), upsert/delete, and a
--    per-field payload { field: { value, hlc } }. Appended in the same transaction as the data write.
DROP TABLE IF EXISTS sync_queue;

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

-- 2. One row per merge group (a one-field group is named after its field) that has ever been written.
CREATE TABLE IF NOT EXISTS sync_field_clock (
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field     TEXT NOT NULL,
  hlc       TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id, field)
);

-- 3. Deletes. A permanent delete keeps the row's synced fields in `snapshot` (JSON, one key per synced field, '{}' for
--    a link row such as a task-tag) until the tombstone is purged, so a newer edit from another device brings the
--    whole row back (ADR-0011 item 16, Android ADR-A18). sync_field_clock rows are kept on delete for the same reason.
CREATE TABLE IF NOT EXISTS sync_tombstone (
  entity     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  hlc        TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  snapshot   TEXT,
  PRIMARY KEY (entity, entity_id)
);

-- 4. One row: the latest hybrid logical clock value this device issued. Updated in the same transaction as every
--    write that ticks the clock, so a crash can never reuse a value. Starts at the seed clock.
CREATE TABLE IF NOT EXISTS sync_local_state (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  last_hlc TEXT NOT NULL
);

INSERT OR IGNORE INTO sync_local_state (id, last_hlc) VALUES (1, '0000000000000-0000-00000000');

-- 5. Per-peer cursors. last_sent_seq: highest sync_queue.seq the peer confirmed. last_received_seq: highest seq of the
--    peer's outbox applied here (what a session sends in `hello`); it moves in the same transaction as the changes it
--    covers.
CREATE TABLE IF NOT EXISTS sync_peer_state (
  peer_device_id    TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  last_sent_seq     INTEGER NOT NULL DEFAULT 0,
  last_received_seq INTEGER NOT NULL DEFAULT 0,
  last_received_hlc TEXT,
  last_synced_at    TEXT
);

-- 6. Remote changes whose parent row has not arrived yet; retried when the awaited row is applied, dropped after 14 days.
CREATE TABLE IF NOT EXISTS sync_pending (
  id                    TEXT PRIMARY KEY,
  entity                TEXT NOT NULL,
  entity_id             TEXT NOT NULL,
  payload               TEXT NOT NULL,
  waiting_for_entity    TEXT NOT NULL,
  waiting_for_entity_id TEXT NOT NULL,
  received_at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_pending_waiting ON sync_pending(waiting_for_entity, waiting_for_entity_id);

-- 7. What the user sees as "changed on another device": the value that lost a merge.
CREATE TABLE IF NOT EXISTS sync_conflict_log (
  id               TEXT PRIMARY KEY,
  entity           TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  field            TEXT NOT NULL,
  losing_value     TEXT,
  winning_value    TEXT,
  losing_device_id TEXT,
  occurred_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_conflict_entity ON sync_conflict_log(entity, entity_id);

-- 8. devices.pairing_token was a bearer credential. Sync replaces it with a long-lived device secret that lives only in
--    the OS keychain (keytar) and a challenge-response, so the column goes (ADR-0011 item 5; Android SCHEMA.md does the
--    same). Nothing in the app has ever written to this table.
ALTER TABLE devices DROP COLUMN pairing_token;

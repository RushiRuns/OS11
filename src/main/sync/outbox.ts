import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { unwrapDatabase } from './db-handle.js';
import { SEED_HLC } from './hlc.js';
import { getGroupName } from './merge-groups.js';
import { SYNCED_ENTITIES, entityIdOf, getEntityDef, readSyncedRow, syncedRowsFilter, wireFieldNames } from './synced-fields.js';
import { flushDirty, hasTracking } from './tracker.js';

/**
 * The outbox's housekeeping and the full snapshot (SYNC.md section 8: "Outbox retention", "Snapshot, `resync_request` and
 * the cursor check"). Three things that belong together:
 *
 *  - `pruneOutbox` deletes outbox rows that every paired phone has confirmed, once they are older than 14 days. The newest
 *    row is never deleted and the rows that go are always the oldest ones, so the outbox is one unbroken run of numbers
 *    and `prunedThrough` (the lowest number left, minus one) says exactly how much is gone.
 *  - `queueSnapshot` puts every synced row (with its stored clocks) and every tombstone at the end of the outbox as
 *    ordinary changes. That is "send everything": a phone that missed changes that were pruned, a phone that was away too
 *    long, or one that asks, gets the whole current state through the normal batches.
 *  - `ensureOutboxCovers` is the cursor check done after the handshake: what the phone says it has applied (its cursor) is
 *    compared with what the outbox still holds.
 */

export const OUTBOX_KEEP_DAYS = 14;
/** A phone that has not been seen for this long no longer holds the outbox back (it is resynced when it returns). */
export const PEER_INACTIVE_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_KEY = 'snapshot_through:';

export interface OutboxOptions {
  /** Wall clock in ms, for tests. */
  now?: () => number;
}

/** The highest outbox number that is gone: the lowest number left minus one, 0 for an outbox that was never pruned. */
export function prunedThrough(handle: Database.Database): number {
  const db = unwrapDatabase(handle);
  const row = db.prepare('SELECT MIN(seq) AS lowest FROM sync_queue').get() as { lowest: number | null };
  return row.lowest === null ? 0 : row.lowest - 1;
}

/** The highest number of the outbox (0 when it is empty). Whatever is only marked as changed is tracked first. */
export function highestOutboxSeq(handle: Database.Database, options: OutboxOptions = {}): number {
  const db = unwrapDatabase(handle);
  flushDirty(db, { now: options.now });
  return (db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM sync_queue').get() as { n: number }).n;
}

interface PeerRow {
  id: string;
  last_connected: string | null;
  created_at: string;
  last_sent_seq: number | null;
  last_synced_at: string | null;
}

/**
 * Deletes the rows of the outbox that are no longer needed. Returns how many went.
 *
 * A row is needed while some paired phone has not confirmed it (its number is above that phone's `last_sent_seq`) and
 * while it is younger than 14 days. A phone not seen for 90 days does not count. With no paired phone nothing is
 * deleted: the outbox is what a first pairing sends.
 */
export function pruneOutbox(handle: Database.Database, options: OutboxOptions = {}): number {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return 0;
  const now = (options.now ?? Date.now)();
  const peers = db
    .prepare('SELECT d.id, d.last_connected, d.created_at, s.last_sent_seq, s.last_synced_at FROM devices d LEFT JOIN sync_peer_state s ON s.peer_device_id = d.id')
    .all() as PeerRow[];
  if (peers.length === 0) return 0;

  const seenCutoff = now - PEER_INACTIVE_DAYS * DAY_MS;
  let confirmedByAll = Number.POSITIVE_INFINITY;
  for (const peer of peers) {
    const seen = [peer.last_connected, peer.last_synced_at, peer.created_at].map((t) => (t ? Date.parse(t) : Number.NaN)).filter((ms) => Number.isFinite(ms));
    const lastSeen = seen.length > 0 ? Math.max(...seen) : 0;
    if (lastSeen < seenCutoff) continue; // away for months: it is resynced when it comes back
    confirmedByAll = Math.min(confirmedByAll, peer.last_sent_seq ?? 0);
  }

  const cutoffIso = new Date(now - OUTBOX_KEEP_DAYS * DAY_MS).toISOString();
  const run = db.transaction((): number => {
    const newest = (db.prepare('SELECT MAX(seq) AS n FROM sync_queue').get() as { n: number | null }).n;
    if (newest === null) return 0;
    // The first row that is still wanted for its age: everything before it may go, nothing after it (no gaps).
    const young = (db.prepare('SELECT MIN(seq) AS n FROM sync_queue WHERE created_at >= ?').get(cutoffIso) as { n: number | null }).n;
    const limit = Math.min(confirmedByAll, young === null ? Number.POSITIVE_INFINITY : young - 1, newest - 1);
    if (!Number.isFinite(limit) || limit <= 0) return 0;
    return db.prepare('DELETE FROM sync_queue WHERE seq <= ?').run(limit).changes;
  });
  return run();
}

/**
 * Makes sure the next rows of the outbox get numbers above `through`. A row's number is what a phone's cursor is compared
 * with, so a phone whose cursor is ahead of ours (our database came back from an older copy) would take every new row for
 * one it has already applied. The counter of the table only moves forward.
 */
export function reserveOutboxNumbers(handle: Database.Database, through: number): void {
  const db = unwrapDatabase(handle);
  const changed = db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = 'sync_queue' AND seq < ?").run(through, through).changes;
  if (changed === 0 && !db.prepare("SELECT 1 FROM sqlite_sequence WHERE name = 'sync_queue'").get()) {
    db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('sync_queue', ?)").run(through);
  }
}

/** True while a snapshot queued for this phone has not been fully confirmed by it. */
function snapshotInProgress(db: Database.Database, peerId: string): boolean {
  const mark = db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(SNAPSHOT_KEY + peerId) as { value: string } | undefined;
  if (!mark) return false;
  const through = Number(mark.value);
  if (!Number.isFinite(through)) return false;
  const state = db.prepare('SELECT last_sent_seq FROM sync_peer_state WHERE peer_device_id = ?').get(peerId) as { last_sent_seq: number } | undefined;
  return (state?.last_sent_seq ?? 0) < through;
}

/** Forgets that a snapshot was queued for a phone (it was unpaired: its confirmations start again from 0). */
export function forgetSnapshotMark(handle: Database.Database, peerId: string): void {
  unwrapDatabase(handle).prepare('DELETE FROM sync_meta WHERE key = ?').run(SNAPSHOT_KEY + peerId);
}

export interface SnapshotResult {
  /** Outbox rows written; 0 when a snapshot for this phone was already on its way. */
  queued: number;
  alreadyOnItsWay: boolean;
}

/**
 * Queues every synced row, with its stored clocks, and every tombstone, as ordinary changes at the end of the outbox.
 * Tombstones first, then the rows with parents before their subtasks, so the phone can place each at once. Applying a
 * snapshot twice changes nothing (the merge keeps what is newer), so a repeat is only wasted traffic, and a second one is
 * not queued while the first has not been confirmed.
 */
export function queueSnapshot(handle: Database.Database, peerId: string, options: OutboxOptions = {}): SnapshotResult {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return { queued: 0, alreadyOnItsWay: false };
  // Rows that were changed through a handle that does not track are tracked first, so their clocks exist.
  flushDirty(db, { now: options.now });
  const nowIso = new Date((options.now ?? Date.now)()).toISOString();

  const run = db.transaction((): SnapshotResult => {
    if (snapshotInProgress(db, peerId)) return { queued: 0, alreadyOnItsWay: true };
    const queue = db.prepare('INSERT INTO sync_queue (id, operation, entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    let queued = 0;

    for (const tomb of db.prepare('SELECT entity, entity_id, hlc FROM sync_tombstone ORDER BY entity, entity_id').all() as Array<{ entity: string; entity_id: string; hlc: string }>) {
      if (!getEntityDef(tomb.entity)) continue;
      queue.run(randomUUID(), 'delete', tomb.entity, tomb.entity_id, JSON.stringify({ delete_hlc: tomb.hlc }), nowIso);
      queued += 1;
    }

    const clocks = db.prepare('SELECT field, hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ?');
    for (const def of SYNCED_ENTITIES) {
      const order = def.entity === 'tasks' ? 'ORDER BY parent_task_id IS NOT NULL, rowid' : 'ORDER BY rowid';
      const found = db.prepare(`SELECT ${def.idColumns.join(', ')} FROM ${def.table} WHERE ${syncedRowsFilter(def)} ${order}`).all() as Array<Record<string, unknown>>;
      for (const row of found) {
        const entityId = entityIdOf(def, row);
        const current = readSyncedRow(db, def, entityId);
        if (!current) continue;
        const byGroup = new Map((clocks.all(def.entity, entityId) as Array<{ field: string; hlc: string }>).map((c) => [c.field, c.hlc]));
        const payload: Record<string, { value: unknown; hlc: string }> = {};
        for (const field of wireFieldNames(def)) payload[field] = { value: current[field] ?? null, hlc: byGroup.get(getGroupName(def.entity, field)) ?? SEED_HLC };
        queue.run(randomUUID(), 'upsert', def.entity, entityId, JSON.stringify(payload), nowIso);
        queued += 1;
      }
    }

    const highest = (db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM sync_queue').get() as { n: number }).n;
    db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(SNAPSHOT_KEY + peerId, String(highest));
    return { queued, alreadyOnItsWay: false };
  });
  return run();
}

/**
 * The cursor check after the handshake. `peerCursor` is what the phone says it has applied of this outbox. Returns a
 * sentence for the log when something was done, null when the outbox covers the phone as it is.
 */
export function ensureOutboxCovers(handle: Database.Database, peerId: string, peerCursor: number, options: OutboxOptions = {}): string | null {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return null;
  const highest = highestOutboxSeq(db, options);
  const gone = prunedThrough(db);
  if (peerCursor > highest) {
    reserveOutboxNumbers(db, peerCursor);
    const result = queueSnapshot(db, peerId, options);
    return `The phone says it has applied our changes up to ${peerCursor}, but our outbox ends at ${highest} (this computer's data came back from an older copy): numbers reserved up to ${peerCursor}, ${result.alreadyOnItsWay ? 'a snapshot is already on its way' : `snapshot queued (${result.queued} changes)`}`;
  }
  if (peerCursor < gone) {
    const result = queueSnapshot(db, peerId, options);
    return `The phone is behind the part of the outbox that was cleaned up (${peerCursor} < ${gone}): ${result.alreadyOnItsWay ? 'a snapshot is already on its way' : `snapshot queued (${result.queued} changes)`}`;
  }
  return null;
}

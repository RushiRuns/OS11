import type Database from 'better-sqlite3';
import { outboxRowToItem, type SyncItem } from './change-codec.js';
import { unwrapDatabase } from './db-handle.js';
import { compareHlc } from './hlc.js';
import type { BatchSummary, RemoteWriter } from './remote-writer.js';
import { flushDirty, getDeviceId } from './tracker.js';

/**
 * What a sync session needs from this desktop's data, one phone at a time (Android `SyncPeerStore`). Every method is a
 * short local operation.
 */
export interface SyncPeerStore {
  /** This device's id. */
  readonly deviceId: string;
  /** Own outbox entries with a sequence number above `afterSeq`, ascending, at most `limit`. */
  outboxAfter(afterSeq: number, limit: number): SyncItem[];
  /** The highest sequence number of the phone's outbox that this device has applied (0 if none). */
  cursorFrom(peerId: string): number;
  /**
   * Applies `items` from the phone (ascending, all above the cursor) and moves the cursor to `throughSeq`, as one
   * unit: after a crash either both happened or neither did. Applying a change twice changes nothing.
   */
  applyFromPeer(peerId: string, items: SyncItem[], throughSeq: number): void;
  /** The phone confirmed everything up to `seq` of the own outbox. */
  recordAcked(peerId: string, seq: number): void;
  /** The highest sequence number of the own outbox (0 if it is empty). */
  highestOutboxSeq(): number;
}

export interface PeerStoreOptions {
  now?: () => number;
  /** True if the phone's clock may be ahead by more than a day for the next batch ("Apply anyway"). */
  allowSkew?: (peerId: string) => boolean;
  /** Called after a batch was applied, so the screens can refresh. */
  onApplied?: (peerId: string, summary: BatchSummary) => void;
}

export class DesktopPeerStore implements SyncPeerStore {
  private readonly db: Database.Database;
  readonly deviceId: string;

  constructor(
    handle: Database.Database,
    private readonly writer: RemoteWriter,
    private readonly options: PeerStoreOptions = {}
  ) {
    this.db = unwrapDatabase(handle);
    this.deviceId = getDeviceId(this.db);
  }

  private nowMs(): number {
    return (this.options.now ?? Date.now)();
  }

  outboxAfter(afterSeq: number, limit: number): SyncItem[] {
    // Whatever was written here and is still only marked (through a handle that does not track, or inside a transaction
    // that did) is turned into outbox entries first, so a session never misses a local change because of how it was made.
    flushDirty(this.db, { now: this.options.now });
    const rows = this.db.prepare('SELECT seq, id, operation, entity, entity_id, payload FROM sync_queue WHERE seq > ? ORDER BY seq LIMIT ?').all(afterSeq, limit) as Array<{
      seq: number;
      id: string;
      operation: string;
      entity: string;
      entity_id: string;
      payload: string;
    }>;
    const items: SyncItem[] = [];
    for (const row of rows) {
      const item = outboxRowToItem(this.db, row);
      if (item) items.push(item);
    }
    return items;
  }

  highestOutboxSeq(): number {
    flushDirty(this.db, { now: this.options.now });
    return (this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM sync_queue').get() as { n: number }).n;
  }

  cursorFrom(peerId: string): number {
    const row = this.db.prepare('SELECT last_received_seq AS n FROM sync_peer_state WHERE peer_device_id = ?').get(peerId) as { n: number } | undefined;
    return row?.n ?? 0;
  }

  applyFromPeer(peerId: string, items: SyncItem[], throughSeq: number): void {
    const run = this.db.transaction((): BatchSummary => {
      // What this desktop changed itself is tracked first, so the phone's changes are never mixed up with it.
      flushDirty(this.db, { now: this.options.now });
      const state = this.db.prepare('SELECT last_received_seq, last_received_hlc, last_synced_at FROM sync_peer_state WHERE peer_device_id = ?').get(peerId) as
        | { last_received_seq: number; last_received_hlc: string | null; last_synced_at: string | null }
        | undefined;
      const lastSyncedMs = state?.last_synced_at ? Date.parse(state.last_synced_at) : 0;
      const summary = this.writer.applyBatch(items, { peerId, allowSkew: this.options.allowSkew?.(peerId) ?? false, lastSyncedMs: Number.isFinite(lastSyncedMs) ? lastSyncedMs : 0 });

      let newest = state?.last_received_hlc ?? null;
      for (const item of items) {
        for (const f of Object.values(item.change.fields)) if (newest === null || compareHlc(f.hlc, newest) > 0) newest = f.hlc;
        const d = item.change.deleteHlc;
        if (d && (newest === null || compareHlc(d, newest) > 0)) newest = d;
      }
      this.db
        .prepare(
          `INSERT INTO sync_peer_state (peer_device_id, last_received_seq, last_received_hlc, last_synced_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(peer_device_id) DO UPDATE SET last_received_seq = MAX(sync_peer_state.last_received_seq, excluded.last_received_seq),
             last_received_hlc = excluded.last_received_hlc, last_synced_at = excluded.last_synced_at`
        )
        .run(peerId, throughSeq, newest, new Date(this.nowMs()).toISOString());
      return summary;
    });
    const summary = run();
    this.options.onApplied?.(peerId, summary);
  }

  recordAcked(peerId: string, seq: number): void {
    this.db
      .prepare(
        `INSERT INTO sync_peer_state (peer_device_id, last_sent_seq, last_synced_at) VALUES (?, ?, ?)
         ON CONFLICT(peer_device_id) DO UPDATE SET last_sent_seq = MAX(sync_peer_state.last_sent_seq, excluded.last_sent_seq), last_synced_at = excluded.last_synced_at`
      )
      .run(peerId, seq, new Date(this.nowMs()).toISOString());
  }
}

import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { unwrapDatabase } from './db-handle.js';
import { HlcClock, SEED_HLC, createStoredClock, formatHlc } from './hlc.js';
import { getGroupName } from './merge-groups.js';
import {
  SYNCED_ENTITIES,
  entityIdOf,
  getEntityDef,
  readSyncedRow,
  syncedRowsFilter,
  wireFieldNames,
  type EntityDef,
} from './synced-fields.js';

/**
 * The one place where a local write becomes sync data (SYNC.md section 5, "TrackedWriter").
 *
 * The triggers of migration 0021 mark every row that was inserted, updated (in a synced column) or deleted in
 * `sync_dirty`, whoever wrote it. `flushDirty` then looks at each marked row and compares it with `sync_shadow`, the
 * state it recorded last time:
 *  - a row that is gone: a tombstone with the row's data kept next to it, and a `delete` in the outbox;
 *  - a row that is new or changed: every changed field is expanded to its whole merge group, the groups get one new
 *    clock, and one `upsert` with `{ field: { value, hlc } }` goes to the outbox;
 *  - nothing changed (a per-device column, a repeated write): nothing is written and nothing is queued.
 * Everything happens in one transaction, which is the caller's own when there is one, so a write and its tracking
 * commit or roll back together.
 */

export interface FlushResult {
  /** Rows that were marked. */
  examined: number;
  /** Outbox entries written. */
  queued: number;
}

export interface TrackerOptions {
  /** Wall clock in ms, for tests. */
  now?: () => number;
}

const trackingCache = new WeakMap<Database.Database, { version: number; has: boolean }>();
const deviceIdCache = new WeakMap<Database.Database, string>();
const clockCache = new WeakMap<Database.Database, HlcClock>();

const ENTITY_ORDER = new Map(SYNCED_ENTITIES.map((e, i) => [e.entity, i]));

const outboxListeners = new Set<() => void>();

/**
 * Called after tracking wrote something new to the outbox, so a sync session can send it. The listener must not read
 * the outbox at once: the write may still be inside a transaction that is not committed (set a timer instead).
 */
export function onOutboxGrew(listener: () => void): () => void {
  outboxListeners.add(listener);
  return () => outboxListeners.delete(listener);
}

/** True when this database has the sync tables and triggers (migrations 0019 and 0021). Older schemas are skipped. */
export function hasTracking(handle: Database.Database): boolean {
  const db = unwrapDatabase(handle);
  const version = db.pragma('user_version', { simple: true }) as number;
  const cached = trackingCache.get(db);
  if (cached && cached.version === version) return cached.has;
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('sync_dirty', 'sync_shadow', 'sync_queue', 'sync_field_clock', 'sync_tombstone', 'sync_local_state', 'sync_meta')").all() as Array<{ name: string }>).length;
  const hasSeq = (db.pragma('table_info(sync_queue)') as Array<{ name: string }>).some((c) => c.name === 'seq');
  const has = names === 7 && hasSeq;
  trackingCache.set(db, { version, has });
  return has;
}

/**
 * This device's id (`local_identity.id`), created on first use exactly as `IdentityRepository.get()` does. Done here
 * with SQL, not through the repository, because the repository layer sits on top of the code that calls this.
 */
export function getDeviceId(handle: Database.Database): string {
  const db = unwrapDatabase(handle);
  const cached = deviceIdCache.get(db);
  if (cached) return cached;
  let row = db.prepare('SELECT id FROM local_identity LIMIT 1').get() as { id: string } | undefined;
  if (!row) {
    row = { id: uuidv4() };
    db.prepare('INSERT INTO local_identity (id, display_name, avatar_emoji, created_at) VALUES (?, ?, ?, ?)').run(row.id, 'Local User', null, new Date().toISOString());
  }
  deviceIdCache.set(db, row.id);
  return row.id;
}

/** The clock of this database. One per connection, so two writers never issue the same value. */
export function getClock(handle: Database.Database, options: TrackerOptions = {}): HlcClock {
  const db = unwrapDatabase(handle);
  if (options.now) return createStoredClock(db, getDeviceId(db), options.now);
  let clock = clockCache.get(db);
  if (!clock) {
    clock = createStoredClock(db, getDeviceId(db));
    clockCache.set(db, clock);
  }
  return clock;
}

/** True when some row is waiting to be tracked. */
export function hasDirtyRows(handle: Database.Database): boolean {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return false;
  return Boolean(db.prepare('SELECT 1 FROM sync_dirty LIMIT 1').get());
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null) && (a === undefined) === (b === undefined);
}

interface Statements {
  dirty: Database.Statement;
  clearDirty: Database.Statement;
  getShadow: Database.Statement;
  putShadow: Database.Statement;
  dropShadow: Database.Statement;
  putClock: Database.Statement;
  putTombstone: Database.Statement;
  queue: Database.Statement;
}

function prepare(db: Database.Database): Statements {
  return {
    dirty: db.prepare('SELECT entity, entity_id FROM sync_dirty'),
    clearDirty: db.prepare('DELETE FROM sync_dirty WHERE entity = ? AND entity_id = ?'),
    getShadow: db.prepare('SELECT data FROM sync_shadow WHERE entity = ? AND entity_id = ?'),
    putShadow: db.prepare('INSERT INTO sync_shadow (entity, entity_id, data) VALUES (?, ?, ?) ON CONFLICT(entity, entity_id) DO UPDATE SET data = excluded.data'),
    dropShadow: db.prepare('DELETE FROM sync_shadow WHERE entity = ? AND entity_id = ?'),
    putClock: db.prepare('INSERT INTO sync_field_clock (entity, entity_id, field, hlc) VALUES (?, ?, ?, ?) ON CONFLICT(entity, entity_id, field) DO UPDATE SET hlc = excluded.hlc'),
    putTombstone: db.prepare('INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at, snapshot) VALUES (?, ?, ?, ?, ?) ON CONFLICT(entity, entity_id) DO UPDATE SET hlc = excluded.hlc, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot'),
    queue: db.prepare("INSERT INTO sync_queue (id, operation, entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)"),
  };
}

/** Tracks one marked row. Returns true when an outbox entry was written. */
function trackRow(db: Database.Database, st: Statements, clock: HlcClock, def: EntityDef, entityId: string, nowIso: string): boolean {
  const current = readSyncedRow(db, def, entityId);
  const shadowRow = st.getShadow.get(def.entity, entityId) as { data: string } | undefined;
  const previous = shadowRow ? (JSON.parse(shadowRow.data) as Record<string, unknown>) : null;

  if (current === null) {
    if (previous === null) return false; // created and removed before it was ever tracked: nothing to tell anyone
    const hlc = clock.tick();
    // The row's data stays next to the tombstone until it is purged (ADR-0011 item 16). A link has no fields: '{}'.
    st.putTombstone.run(def.entity, entityId, hlc, nowIso, def.link ? '{}' : JSON.stringify(previous));
    st.queue.run(randomUUID(), 'delete', def.entity, entityId, JSON.stringify({ delete_hlc: hlc }), nowIso);
    st.dropShadow.run(def.entity, entityId);
    return true;
  }

  const names = wireFieldNames(def);
  const changed = previous === null ? names : names.filter((f) => !sameValue(current[f], previous[f]));
  if (changed.length === 0) return false;

  // A group wins whole, so every field of a touched group travels with the same clock.
  const groups = new Set(changed.map((f) => getGroupName(def.entity, f)));
  const send = names.filter((f) => groups.has(getGroupName(def.entity, f)));
  const hlc = clock.tick();
  for (const group of groups) st.putClock.run(def.entity, entityId, group, hlc);
  const payload: Record<string, { value: unknown; hlc: string }> = {};
  for (const f of send) payload[f] = { value: current[f] ?? null, hlc };
  st.queue.run(randomUUID(), 'upsert', def.entity, entityId, JSON.stringify(payload), nowIso);
  st.putShadow.run(def.entity, entityId, JSON.stringify(current));
  return true;
}

/**
 * Turns every marked row into clocks, outbox entries and tombstones. Safe to call at any time and as often as you like:
 * with nothing marked it does one lookup. Runs inside the caller's transaction if one is open.
 */
export function flushDirty(handle: Database.Database, options: TrackerOptions = {}): FlushResult {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db) || !hasDirtyRows(db)) return { examined: 0, queued: 0 };
  const now = options.now ?? Date.now;
  const clock = getClock(db, options);
  const run = db.transaction((): FlushResult => {
    const st = prepare(db);
    const marked = (st.dirty.all() as Array<{ entity: string; entity_id: string }>).sort(
      (a, b) => (ENTITY_ORDER.get(a.entity) ?? 99) - (ENTITY_ORDER.get(b.entity) ?? 99) || (a.entity_id < b.entity_id ? -1 : 1)
    );
    const nowIso = new Date(now()).toISOString();
    let queued = 0;
    for (const { entity, entity_id } of marked) {
      const def = getEntityDef(entity);
      if (def && trackRow(db, st, clock, def, entity_id, nowIso)) queued += 1;
      st.clearDirty.run(entity, entity_id);
    }
    return { examined: marked.length, queued };
  });
  const result = run();
  if (result.queued > 0) {
    for (const listener of outboxListeners) {
      try {
        listener();
      } catch {
        // a listener that fails must not break tracking
      }
    }
  }
  return result;
}

/**
 * For changes that came from the other device: marks every row they touched as already known, without queueing
 * anything (the other device made these changes, it must not be sent them back). A row that is gone gets a tombstone at
 * `removedAtHlc` (its data kept next to it), unless it already has an equal or newer one. Rows that were marked but
 * are still there get their shadow brought up to date. Call it right after applying one change, with nothing else
 * marked (tracking of local writes is flushed before a batch is applied).
 */
export function absorbRemoteWrites(handle: Database.Database, options: { removedAtHlc?: string; now?: () => number } = {}): number {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return 0;
  const marked = db.prepare('SELECT entity, entity_id FROM sync_dirty').all() as Array<{ entity: string; entity_id: string }>;
  if (marked.length === 0) return 0;
  const st = prepare(db);
  const nowIso = new Date((options.now ?? Date.now)()).toISOString();
  const upsertTombstone = db.prepare(
    `INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at, snapshot) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(entity, entity_id) DO UPDATE SET hlc = excluded.hlc, deleted_at = excluded.deleted_at, snapshot = COALESCE(sync_tombstone.snapshot, excluded.snapshot)
     WHERE excluded.hlc > sync_tombstone.hlc`
  );
  for (const { entity, entity_id } of marked) {
    const def = getEntityDef(entity);
    if (def) {
      const current = readSyncedRow(db, def, entity_id);
      if (current === null) {
        const shadowRow = st.getShadow.get(entity, entity_id) as { data: string } | undefined;
        if (shadowRow) {
          const hlc = options.removedAtHlc ?? getClock(db).tick();
          upsertTombstone.run(entity, entity_id, hlc, nowIso, def.link ? '{}' : shadowRow.data);
          st.dropShadow.run(entity, entity_id);
        }
      } else {
        st.putShadow.run(entity, entity_id, JSON.stringify(current));
      }
    }
    st.clearDirty.run(entity, entity_id);
  }
  return marked.length;
}

/** `flushDirty` for places that must not fail: a tracking problem is logged and the marks stay for the next try. */
export function flushDirtySafely(handle: Database.Database, options: TrackerOptions = {}): FlushResult {
  try {
    return flushDirty(handle, options);
  } catch (err) {
    console.error('[OS11 Sync] Could not track local changes (they stay marked and are retried):', err);
    return { examined: 0, queued: 0 };
  }
}

// --- rows that existed before tracking ------------------------------------------------------------------------

/** A clock for a row whose only date is a timestamp column: that moment, or the seed clock if it cannot be read. */
export function clockFromTimestamp(stamp: unknown, deviceId: string, nowMs: number): string {
  if (typeof stamp !== 'string' || stamp.length === 0) return SEED_HLC;
  // The app writes ISO strings ('2026-11-01T09:00:00.000Z'); SQLite's datetime('now') writes '2026-11-01 09:00:00' (UTC).
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp) ? `${stamp.replace(' ', 'T')}Z` : stamp;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) return SEED_HLC;
  return formatHlc(Math.min(ms, nowMs), 0, deviceId);
}

export interface BaselineResult {
  rows: number;
}

const BASELINE_KEY = 'tracking_baseline';
const SETTINGS_BASELINE_KEY = 'tracking_baseline_settings';

/**
 * Brings the rows that existed before sync under tracking, once: a clock for every group of every row (dated by the
 * row's own `updated_at` or `created_at`, the seed clock if it has none), one `upsert` per row in the outbox so the
 * first sync sends them, and a shadow copy. Returns null if it was already done or the schema has no tracking.
 */
export function bringExistingRowsUnderTracking(handle: Database.Database, options: TrackerOptions = {}): BaselineResult | null {
  return baseline(handle, options, SYNCED_ENTITIES, BASELINE_KEY);
}

/**
 * The same for the settings on the allowlist, which started to sync after the other entities (migration 0022): a database
 * that was brought under tracking before has its allowlisted settings brought under it now, once.
 */
export function bringSettingsUnderTracking(handle: Database.Database, options: TrackerOptions = {}): BaselineResult | null {
  return baseline(
    handle,
    options,
    SYNCED_ENTITIES.filter((e) => e.entity === 'settings'),
    SETTINGS_BASELINE_KEY
  );
}

function baseline(handle: Database.Database, options: TrackerOptions, defs: readonly EntityDef[], metaKey: string): BaselineResult | null {
  const db = unwrapDatabase(handle);
  if (!hasTracking(db)) return null;
  if (db.prepare('SELECT 1 FROM sync_meta WHERE key = ?').get(metaKey)) return null;
  const now = options.now ?? Date.now;
  const deviceId = getDeviceId(db);

  const run = db.transaction((): BaselineResult => {
    const st = prepare(db);
    const nowMs = now();
    const nowIso = new Date(nowMs).toISOString();
    let rows = 0;
    for (const def of defs) {
      const idSelect = def.idColumns.join(', ');
      const stampSelect = def.timestampColumn ? `, ${def.timestampColumn} AS stamp` : '';
      // Parents before their subtasks, so the other device can place them at once.
      const order = def.entity === 'tasks' ? 'ORDER BY parent_task_id IS NOT NULL, rowid' : 'ORDER BY rowid';
      const found = db.prepare(`SELECT ${idSelect}${stampSelect} FROM ${def.table} WHERE ${syncedRowsFilter(def)} ${order}`).all() as Array<Record<string, unknown>>;
      for (const row of found) {
        const entityId = entityIdOf(def, row);
        if (st.getShadow.get(def.entity, entityId)) continue; // already tracked
        const current = readSyncedRow(db, def, entityId);
        if (!current) continue;
        const hlc = clockFromTimestamp(row.stamp, deviceId, nowMs);
        const names = wireFieldNames(def);
        for (const group of new Set(names.map((f) => getGroupName(def.entity, f)))) st.putClock.run(def.entity, entityId, group, hlc);
        const payload: Record<string, { value: unknown; hlc: string }> = {};
        for (const f of names) payload[f] = { value: current[f] ?? null, hlc };
        st.queue.run(randomUUID(), 'upsert', def.entity, entityId, JSON.stringify(payload), nowIso);
        st.putShadow.run(def.entity, entityId, JSON.stringify(current));
        rows += 1;
      }
    }
    if (metaKey === BASELINE_KEY) db.prepare('DELETE FROM sync_dirty').run(); // everything is tracked now
    db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?)').run(metaKey, JSON.stringify({ at: nowIso, rows }));
    return { rows };
  });
  return run();
}

import type Database from 'better-sqlite3';
import { isValidHlc } from './hlc.js';
import type { Change, FieldWrite } from './remote-apply.js';
import { getEntityDef, splitEntityId } from './synced-fields.js';

/**
 * Outbox rows and changes as they travel: `{ seq, change: { id, operation, entity, entityId, fields | deleteHlc } }`
 * (Android `SyncItem` and `Change`, `SyncFrame.kt`). Everything that comes from the other device is untrusted and is
 * checked here before anything else looks at it.
 */

export interface SyncItem {
  seq: number;
  change: Change;
}

/** Ids of rows: UUIDs, the fixed `ws_default` and `area_default`, nothing with control characters or separators. */
const SAFE_ID = /^[A-Za-z0-9_.:@-]{1,128}$/;
const MAX_FIELDS = 64;

interface OutboxRow {
  seq: number;
  id: string;
  operation: string;
  entity: string;
  entity_id: string;
  payload: string;
}

/** An outbox row as a change, or null for a delete whose clock cannot be found (it is skipped, like on the phone). */
export function outboxRowToItem(db: Database.Database, row: OutboxRow): SyncItem | null {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(row.payload) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (row.operation === 'upsert') {
    return { seq: row.seq, change: { id: row.id, operation: 'upsert', entity: row.entity, entityId: row.entity_id, fields: payload as Record<string, FieldWrite>, deleteHlc: null } };
  }
  let hlc = typeof payload.delete_hlc === 'string' ? payload.delete_hlc : null;
  if (hlc === null) {
    const tomb = db.prepare('SELECT hlc FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(row.entity, row.entity_id) as { hlc: string } | undefined;
    hlc = tomb?.hlc ?? null;
  }
  if (hlc === null) return null;
  return { seq: row.seq, change: { id: row.id, operation: 'delete', entity: row.entity, entityId: row.entity_id, fields: {}, deleteHlc: hlc } };
}

/** The JSON object a `changes` frame carries for one item. */
export function itemToWire(item: SyncItem): Record<string, unknown> {
  const c = item.change;
  const change =
    c.operation === 'upsert'
      ? { id: c.id, operation: c.operation, entity: c.entity, entityId: c.entityId, fields: c.fields }
      : { id: c.id, operation: c.operation, entity: c.entity, entityId: c.entityId, deleteHlc: c.deleteHlc };
  return { seq: item.seq, change };
}

/** The size of an item on the wire, for the batch limit. */
export function itemSize(item: SyncItem): number {
  return JSON.stringify(itemToWire(item)).length;
}

export function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_ID.test(id);
}

/** True for an id that names a row of this entity (a pair `a|b` for a link). */
export function isValidEntityId(entity: string, entityId: unknown): entityId is string {
  const def = getEntityDef(entity);
  if (!def || typeof entityId !== 'string') return false;
  const parts = entityId.split('|');
  return parts.length === def.idColumns.length && parts.every(isSafeId);
}

export type ParsedItem = { ok: true; item: SyncItem } | { ok: false; reason: string; seq: number | null };

const isScalar = (v: unknown): boolean => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/**
 * Checks one item from the other device. An entity this build does not know is *valid* (it is skipped later, as the
 * phone skips what it does not know); a malformed one is not.
 */
export function parseIncomingItem(raw: unknown): ParsedItem {
  const bad = (reason: string, seq: number | null = null): ParsedItem => ({ ok: false, reason, seq });
  if (typeof raw !== 'object' || raw === null) return bad('item is not an object');
  const { seq, change } = raw as { seq?: unknown; change?: unknown };
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return bad('item has no valid seq');
  if (typeof change !== 'object' || change === null) return bad('item has no change', seq);
  const c = change as Record<string, unknown>;
  if (typeof c.id !== 'string' || c.id.length === 0 || c.id.length > 128) return bad('change has no valid id', seq);
  if (c.operation !== 'upsert' && c.operation !== 'delete') return bad('change has an unknown operation', seq);
  if (typeof c.entity !== 'string' || c.entity.length === 0 || c.entity.length > 64) return bad('change has no entity', seq);
  const known = getEntityDef(c.entity);
  if (known && !isValidEntityId(c.entity, c.entityId)) return bad('change has an unusable entity id', seq);
  if (!known && (typeof c.entityId !== 'string' || c.entityId.length === 0 || c.entityId.length > 256)) return bad('change has an unusable entity id', seq);

  if (c.operation === 'delete') {
    if (!isValidHlc(c.deleteHlc)) return bad('delete has no valid clock', seq);
    return { ok: true, item: { seq, change: { id: c.id, operation: 'delete', entity: c.entity, entityId: c.entityId as string, fields: {}, deleteHlc: c.deleteHlc } } };
  }

  const fieldsRaw = (c.fields ?? {}) as unknown;
  if (typeof fieldsRaw !== 'object' || fieldsRaw === null || Array.isArray(fieldsRaw)) return bad('upsert has no fields object', seq);
  const entries = Object.entries(fieldsRaw as Record<string, unknown>);
  if (entries.length > MAX_FIELDS) return bad('upsert has too many fields', seq);
  const fields: Record<string, FieldWrite> = {};
  for (const [name, write] of entries) {
    if (name.length === 0 || name.length > 64) return bad('upsert has an unusable field name', seq);
    if (typeof write !== 'object' || write === null) return bad(`field ${name} is not a value with a clock`, seq);
    const { value, hlc } = write as { value?: unknown; hlc?: unknown };
    // What the phone sent is named in the reason (a clock is not private), so a mismatch between the two sides can be seen.
    if (!isValidHlc(hlc)) return bad(`field ${name} of ${String(c.entity)} ${String(c.entityId)} has no valid clock (got ${JSON.stringify(hlc === undefined ? null : hlc)?.slice(0, 80)}; seq ${seq})`, seq);
    if (!isScalar(value === undefined ? null : value)) return bad(`field ${name} is not a plain value`, seq);
    fields[name] = { value: value === undefined ? null : value, hlc };
  }
  return { ok: true, item: { seq, change: { id: c.id, operation: 'upsert', entity: c.entity, entityId: c.entityId as string, fields, deleteHlc: null } } };
}

/** The ids a link entity is made of, or null if it is not a link. */
export function linkParts(entity: string, entityId: string): string[] | null {
  const def = getEntityDef(entity);
  return def?.link ? splitEntityId(def, entityId) : null;
}

import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { SyncItem } from './change-codec.js';
import { unwrapDatabase } from './db-handle.js';
import { ClockSkewError, SEED_HLC, compareHlc, parseHlc } from './hlc.js';
import { getGroupName } from './merge-groups.js';
import { findMissingParent, loadRow, missingRequiredFields, removeRow, rowExists, saveRow, type MissingParent, type WriteContext } from './remote-entities.js';
import { isVisible, planRemoteApply, type Change, type RowState } from './remote-apply.js';
import { firstBadDate, getEntityDef, isSyncedKey, wireFieldNames } from './synced-fields.js';
import { absorbRemoteWrites, flushDirty, getClock, getDeviceId } from './tracker.js';

/**
 * The only remote writer of synced tables (SYNC.md section 3): carries out what `planRemoteApply` decides for a change
 * from the phone, in the desktop's database. It is a port of the Android `ApplyRemoteWriter` plus the desktop's half of
 * the special cases of SYNC.md section 7. It runs inside the caller's transaction (the peer store's), so a batch and
 * its cursor are applied together or not at all.
 *
 *  - A write that wins is laid over the stored row, or creates it. If the row was deleted (ADR-A18) the data kept in the
 *    tombstone's snapshot comes back first; while the row stays hidden the snapshot absorbs the write instead.
 *  - A delete raises the tombstone; when nothing newer is in the row, the row is removed with its data in the snapshot,
 *    and so is everything the database removes with it (subtasks, reminders, links...), each with its own tombstone.
 *  - A change that points at a row this device does not have yet is parked in `sync_pending` and retried when that row
 *    arrives (section 7, "missing parent").
 *  - What the phone sends is never sent back: the rows it touched are marked as already known (`absorbRemoteWrites`).
 *  - A change that cannot be applied (a value the desktop's table refuses) is set aside in `sync_conflict_log`, so one
 *    bad change cannot block every later one.
 */

export type Outcome = 'applied' | 'ignored' | 'parked' | 'rejected';

export interface ApplyContext {
  /** The phone's device id. */
  peerId: string;
  /** Apply even though the phone's clock is more than a day ahead ("Apply anyway"). The local clock is not moved. */
  allowSkew?: boolean;
  /** When the phone and this desktop last completed a sync, in ms; changes made since then on both sides are conflicts. */
  lastSyncedMs?: number;
}

export interface BatchSummary {
  applied: number;
  ignored: number;
  parked: number;
  rejected: number;
  /** Which kinds of rows the applied changes were about (sorted, each once), so the app knows what to read again. */
  entities: string[];
}

const MAX_RETRY_DEPTH = 20;
const MAX_REPAIRS = 50;
const PENDING_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

interface Local {
  state: RowState;
  tombstone: { hlc: string; snapshot: string | null } | null;
}

/** A setting's value is the JSON text of the value, as the settings table keeps it (a string, a number, a flag...). */
function isJsonText(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 4096) return false;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export class RemoteWriter {
  private readonly db: Database.Database;
  private savepoints = 0;
  /** Files of attachments that were removed by applied changes. Deleted only after the batch has committed. */
  private filesToDelete: string[] = [];

  constructor(
    handle: Database.Database,
    private readonly now: () => number = Date.now
  ) {
    this.db = unwrapDatabase(handle);
  }

  /** Applies a batch (inside the caller's transaction). A clock too far ahead throws and nothing is applied. */
  applyBatch(items: SyncItem[], ctx: ApplyContext): BatchSummary {
    const summary: BatchSummary = { applied: 0, ignored: 0, parked: 0, rejected: 0, entities: [] };
    const touched = new Set<string>();
    for (const item of items) {
      const outcome = this.applyChange(item.change, ctx);
      summary[outcome] += 1;
      if (outcome === 'applied') touched.add(item.change.entity);
    }
    summary.entities = [...touched].sort();
    return summary;
  }

  /**
   * The files of the attachment rows that the applied changes removed (an attachment, or a task with its attachments), so
   * the caller can delete them once the batch has committed. Returns them and forgets them.
   */
  takeFilesToDelete(): string[] {
    const files = this.filesToDelete;
    this.filesToDelete = [];
    return files;
  }

  /** Notes the file of the attachment row(s) that are about to be removed with this row. */
  private rememberFilesOf(entity: string, id: string): void {
    if (entity !== 'attachments' && entity !== 'tasks') return;
    const rows = (entity === 'attachments'
      ? this.db.prepare("SELECT local_path FROM attachments WHERE id = ? AND is_link = 0")
      : this.db.prepare("SELECT local_path FROM attachments WHERE task_id = ? AND is_link = 0")
    ).all(id) as Array<{ local_path: string | null }>;
    for (const row of rows) if (row.local_path) this.filesToDelete.push(row.local_path);
  }

  applyChange(change: Change, ctx: ApplyContext): Outcome {
    const name = `rw_${(this.savepoints += 1)}`;
    this.db.exec(`SAVEPOINT ${name}`);
    const filesBefore = this.filesToDelete.length;
    try {
      const outcome = this.applyOne(change, ctx, 0);
      this.db.exec(`RELEASE ${name}`);
      return outcome;
    } catch (err) {
      this.filesToDelete.length = filesBefore; // what was removed is back: its files stay
      this.db.exec(`ROLLBACK TO ${name}`);
      this.db.exec(`RELEASE ${name}`);
      if (err instanceof ClockSkewError) throw err; // the whole batch is refused
      this.reject(change, ctx, err);
      return 'rejected';
    }
  }

  /** Drops changes that have waited for their parent for more than 14 days (SYNC.md section 7). Returns how many. */
  purgeStalePending(): number {
    const cutoff = new Date(this.now() - PENDING_MAX_AGE_MS).toISOString();
    return this.db.prepare('DELETE FROM sync_pending WHERE received_at < ?').run(cutoff).changes;
  }

  // --- one change -------------------------------------------------------------------------------------------------

  private applyOne(original: Change, ctx: ApplyContext, depth: number): Outcome {
    const def = getEntityDef(original.entity);
    if (!def) return 'ignored'; // an entity this build does not know
    // A setting that is not on the allowlist is never accepted, whatever the phone says (it could set an app lock or a path),
    // and a setting is never deleted.
    if (!isSyncedKey(def, original.entityId) || (def.entity === 'settings' && original.operation === 'delete')) return 'ignored';
    if (def.entity === 'settings') {
      const value = original.fields.value?.value;
      if (original.fields.value !== undefined && !isJsonText(value)) throw new Error(`The setting ${original.entityId} is not JSON text`);
    }
    // A date column holds a real day or nothing. Checked before the clock is folded in, so a refused change leaves no trace
    // but its entry in the list of changes that could not be applied.
    const badDate = firstBadDate(def, original.fields);
    if (badDate) throw new Error(`${def.entity}.${badDate.field} is not a calendar day (YYYY-MM-DD): ${JSON.stringify(badDate.value)}`);
    const change = this.redirect(original);
    if (change === null) return 'ignored';
    if (!ctx.allowSkew) this.foldClock(change);

    const local = this.loadLocal(change.entity, change.entityId);
    const plan = planRemoteApply(change.entity, local.state, change);
    const stored = loadRow(this.db, change.entity, change.entityId);
    let outcome: Outcome = 'ignored';
    if (plan.kind === 'write') outcome = this.write(change, local, plan.fields, stored, ctx, depth);
    else if (plan.kind === 'tombstone') outcome = this.tombstone(change, local, plan.tombstone, stored, ctx, depth);
    if (outcome !== 'parked') this.logConflicts(change, local, plan.kind === 'write' ? plan.fields : {}, stored, ctx);
    return outcome;
  }

  /** The phone's clock moves ours forward (SYNC.md section 4); the value is stored with the change. */
  private foldClock(change: Change): void {
    const clocks = [...Object.values(change.fields).map((f) => f.hlc), ...(change.deleteHlc ? [change.deleteHlc] : [])];
    if (clocks.length === 0) return;
    const newest = clocks.reduce((a, b) => (compareHlc(a, b) >= 0 ? a : b));
    getClock(this.db).receive(newest);
  }

  private loadLocal(entity: string, id: string): Local {
    const groupClocks: Record<string, string> = {};
    for (const row of this.db.prepare('SELECT field, hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ?').all(entity, id) as Array<{ field: string; hlc: string }>) {
      const group = getGroupName(entity, row.field);
      if (groupClocks[group] === undefined || compareHlc(row.hlc, groupClocks[group]) > 0) groupClocks[group] = row.hlc;
    }
    const tombstone = (this.db.prepare('SELECT hlc, snapshot FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(entity, id) as Local['tombstone'] | undefined) ?? null;
    return { state: { groupClocks, tombstone: tombstone?.hlc ?? null }, tombstone };
  }

  // --- writes -----------------------------------------------------------------------------------------------------

  private write(change: Change, local: Local, won: Record<string, { value: unknown; hlc: string }>, stored: Record<string, unknown> | null, ctx: ApplyContext, depth: number): Outcome {
    const { entity, entityId: id } = change;
    const def = getEntityDef(entity)!;
    const wonValues = Object.fromEntries(Object.entries(won).map(([f, w]) => [f, w.value]));
    const clocks = { ...local.state.groupClocks };
    for (const [field, w] of Object.entries(won)) {
      const group = getGroupName(entity, field);
      clocks[group] = compareHlc(w.hlc, clocks[group] ?? SEED_HLC) > 0 ? w.hlc : (clocks[group] ?? SEED_HLC);
    }
    const snapshot = local.tombstone?.snapshot ? (JSON.parse(local.tombstone.snapshot) as Record<string, unknown>) : null;
    const visible = isVisible({ groupClocks: clocks, tombstone: local.state.tombstone });
    const writeCtx: WriteContext = { nowIso: new Date(this.now()).toISOString(), peerId: ctx.peerId };

    if (visible) {
      const full = { ...(stored ?? snapshot ?? {}), ...wonValues };
      // A change to a row whose creation is still waiting for its parent waits too, behind the creation: made on its own
      // it would create a row out of that one field.
      if (stored === null && snapshot === null) {
        // Only one that still has to wait counts: when the row it waits for is here, it is about to be applied itself (this
        // very change may be one of those being retried), and holding this one back behind it would hold both back for good.
        const ahead = (
          this.db
            .prepare("SELECT waiting_for_entity AS entity, waiting_for_entity_id AS id FROM sync_pending WHERE entity = ? AND entity_id = ? AND id NOT LIKE 'restore:%' ORDER BY rowid")
            .all(entity, id) as Array<{ entity: string; id: string }>
        ).find((p) => !(p.entity === entity && p.id === id) && !rowExists(this.db, p.entity, p.id)); // (one waiting for this very row is waiting for this change)
        if (ahead) {
          this.park(change, { entity: ahead.entity, id: ahead.id, field: null, onDelete: 'cascade' });
          return 'parked';
        }
      }
      // Only some of the fields of a row this device has never seen: it waits for the rest (the creation, which may still
      // come) instead of becoming an empty row.
      if (stored === null && snapshot === null && missingRequiredFields(this.db, entity, full).length > 0) {
        this.park(change, { entity, id, field: null, onDelete: 'cascade' });
        return 'parked';
      }
      let afterSave: (() => void) | null = null;
      if (entity === 'tags') {
        const resolution = this.resolveTagCollision(id, full, change, ctx);
        if (resolution.kind === 'merged_away') {
          this.recordClocks(entity, id, won);
          this.setTombstone(entity, id, this.newest(change), JSON.stringify(full));
          return 'applied';
        }
        afterSave = resolution.after;
      }
      // A reference to a row that was deleted is not "late". Where the database would empty the reference when its
      // parent is deleted (a task's project, area or section, a project's area, a tag's parent) it is emptied here
      // too, or the two devices would disagree for good about a task added to a project the other deleted. A row that
      // cannot exist without its parent (a reminder, a subtask, a link) waits instead: if the parent is brought back by
      // a later edit it is applied then, and if not it is never seen, which is what the other device ends up with.
      let missing: MissingParent | null = findMissingParent(this.db, entity, id, full);
      for (let guard = 0; missing && missing.onDelete === 'null' && missing.field !== null && this.isDeleted(missing) && guard < 8; guard++) {
        // Remembered, so that if the row comes back (an edit after the delete) the reference does too.
        this.rememberReference(entity, id, missing.field, missing, clocks[getGroupName(entity, missing.field)] ?? SEED_HLC);
        full[missing.field] = null;
        wonValues[missing.field] = null;
        missing = findMissingParent(this.db, entity, id, full);
      }
      if (missing && stored !== null && missing.onDelete === 'cascade' && this.isDeleted(missing)) {
        // A row that is here is being put under a parent that was deleted (a task nested under a task the other device
        // deleted at the same time). The database's rule is that it goes with its parent, which is what the other device
        // did when it saw the delete: the row is removed, its data kept next to a tombstone at the parent's clock.
        const parentHlc = (this.db.prepare('SELECT hlc FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(missing.entity, missing.id) as { hlc: string }).hlc;
        this.recordClocks(entity, id, won);
        this.rememberFilesOf(entity, id);
        removeRow(this.db, entity, id);
        this.setTombstone(entity, id, parentHlc, def.link ? '{}' : JSON.stringify({ ...stored, ...wonValues }));
        absorbRemoteWrites(this.db, { removedAtHlc: parentHlc, now: this.now });
        return 'applied';
      }
      if (missing) {
        this.park(change, missing);
        return 'parked';
      }
      saveRow(this.db, entity, id, stored ? wonValues : full, writeCtx);
      if (local.tombstone?.snapshot) this.db.prepare('UPDATE sync_tombstone SET snapshot = NULL WHERE entity = ? AND entity_id = ?').run(entity, id);
      absorbRemoteWrites(this.db, { now: this.now });
      afterSave?.();
      // The new clocks first: a cycle is repaired by comparing them, and this change's must be among them.
      this.recordClocks(entity, id, won);
      if (entity === 'tasks' && ('parent_task_id' in wonValues || !stored)) this.repairParentCycle(id, ctx);
      if (entity === 'task_dependencies') this.repairDependencyCycle(id, ctx);
      this.retryPending(entity, id, ctx, depth);
      return 'applied';
    } else if (local.tombstone) {
      // Still deleted: the row's data stays in the snapshot, with this write on top.
      const merged = { ...(snapshot ?? stored ?? {}), ...wonValues };
      this.db.prepare('UPDATE sync_tombstone SET snapshot = ? WHERE entity = ? AND entity_id = ?').run(def.link ? '{}' : JSON.stringify(merged), entity, id);
    }
    this.recordClocks(entity, id, won);
    return 'applied';
  }

  /** True when the row is gone because it was deleted (it has a tombstone), as opposed to not having arrived yet. */
  private isDeleted(ref: { entity: string; id: string }): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(ref.entity, ref.id));
  }

  private recordClocks(entity: string, id: string, won: Record<string, { hlc: string }>): void {
    const put = this.db.prepare('INSERT INTO sync_field_clock (entity, entity_id, field, hlc) VALUES (?, ?, ?, ?) ON CONFLICT(entity, entity_id, field) DO UPDATE SET hlc = excluded.hlc WHERE excluded.hlc > sync_field_clock.hlc');
    for (const [field, w] of Object.entries(won)) put.run(entity, id, getGroupName(entity, field), w.hlc);
  }

  private newest(change: Change): string {
    const all = [...Object.values(change.fields).map((f) => f.hlc), ...(change.deleteHlc ? [change.deleteHlc] : [])];
    return all.reduce((a, b) => (compareHlc(a, b) >= 0 ? a : b));
  }

  private setTombstone(entity: string, id: string, hlc: string, snapshot: string | null): void {
    this.db
      .prepare(
        `INSERT INTO sync_tombstone (entity, entity_id, hlc, deleted_at, snapshot) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(entity, entity_id) DO UPDATE SET hlc = CASE WHEN excluded.hlc > sync_tombstone.hlc THEN excluded.hlc ELSE sync_tombstone.hlc END,
           deleted_at = excluded.deleted_at, snapshot = COALESCE(excluded.snapshot, sync_tombstone.snapshot)`
      )
      .run(entity, id, hlc, new Date(this.now()).toISOString(), snapshot);
  }

  // --- deletes ----------------------------------------------------------------------------------------------------

  private tombstone(change: Change, local: Local, tombstone: string, stored: Record<string, unknown> | null, ctx: ApplyContext, depth: number): Outcome {
    const { entity, entityId: id } = change;
    const def = getEntityDef(entity)!;
    const hidden = !isVisible({ groupClocks: local.state.groupClocks, tombstone });
    let snapshot = local.tombstone?.snapshot ?? null;
    if (hidden && stored) {
      snapshot = def.link ? '{}' : JSON.stringify(stored);
      this.rememberReferencesTo(entity, id);
      this.rememberFilesOf(entity, id);
      removeRow(this.db, entity, id);
      this.setTombstone(entity, id, tombstone, snapshot);
      // Whatever the database removed with it (subtasks, reminders, links) gets a tombstone at the same clock.
      absorbRemoteWrites(this.db, { removedAtHlc: tombstone, now: this.now });
    } else {
      this.setTombstone(entity, id, tombstone, snapshot);
    }
    // What was waiting for this row will not get it: a reference that the database would empty is emptied now.
    if (hidden) this.retryPending(entity, id, ctx, depth);
    return 'applied';
  }

  // --- changes waiting for a parent -------------------------------------------------------------------------------

  private park(change: Change, waitingFor: MissingParent): void {
    this.db
      .prepare(
        `INSERT INTO sync_pending (id, entity, entity_id, payload, waiting_for_entity, waiting_for_entity_id, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, waiting_for_entity = excluded.waiting_for_entity, waiting_for_entity_id = excluded.waiting_for_entity_id`
      )
      .run(change.id, change.entity, change.entityId, JSON.stringify(change), waitingFor.entity, waitingFor.id, new Date(this.now()).toISOString());
  }

  /** A row arrived: apply the changes that were waiting for it (and, through them, the ones waiting for those). */
  private retryPending(entity: string, id: string, ctx: ApplyContext, depth: number): void {
    if (depth >= MAX_RETRY_DEPTH) return;
    const waiting = this.db.prepare('SELECT id, entity, entity_id, payload FROM sync_pending WHERE waiting_for_entity = ? AND waiting_for_entity_id = ? ORDER BY rowid').all(entity, id) as Array<{ id: string; entity: string; entity_id: string; payload: string }>;
    for (const pending of waiting) {
      const payload = JSON.parse(pending.payload) as Change & { restore?: { field: string; value: string; hlc: string } };
      if (payload.restore) {
        // A remembered reference: it waits for the target to be back, and is given back only if nobody changed it since.
        if (!rowExists(this.db, entity, id)) continue;
        this.db.prepare('DELETE FROM sync_pending WHERE id = ?').run(pending.id);
        this.restoreReference(pending.entity, pending.entity_id, payload.restore);
        continue;
      }
      this.db.prepare('DELETE FROM sync_pending WHERE id = ?').run(pending.id);
      this.applyOne(payload, ctx, depth + 1);
    }
  }

  // --- references emptied because their target was deleted --------------------------------------------------------

  /** Where a delete of a row of this entity empties a reference (the database's ON DELETE SET NULL). */
  private static readonly EMPTIED_BY_DELETE: Record<string, Array<{ table: string; entity: string; column: string }>> = {
    projects: [{ table: 'tasks', entity: 'tasks', column: 'project_id' }],
    areas: [{ table: 'tasks', entity: 'tasks', column: 'area_id' }, { table: 'projects', entity: 'projects', column: 'area_id' }],
    sections: [{ table: 'tasks', entity: 'tasks', column: 'section_id' }],
    tags: [{ table: 'tags', entity: 'tags', column: 'parent_tag_id' }],
  };

  private rememberReference(entity: string, id: string, field: string, parent: { entity: string; id: string }, hlc: string): void {
    this.db
      .prepare(
        `INSERT INTO sync_pending (id, entity, entity_id, payload, waiting_for_entity, waiting_for_entity_id, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, waiting_for_entity = excluded.waiting_for_entity, waiting_for_entity_id = excluded.waiting_for_entity_id, received_at = excluded.received_at`
      )
      .run(`restore:${entity}:${id}:${field}`, entity, id, JSON.stringify({ restore: { field, value: parent.id, hlc } }), parent.entity, parent.id, new Date(this.now()).toISOString());
  }

  /** Before a row is removed: remembers which rows point at it through a reference the database will empty. */
  private rememberReferencesTo(entity: string, id: string): void {
    for (const ref of RemoteWriter.EMPTIED_BY_DELETE[entity] ?? []) {
      const children = this.db.prepare(`SELECT id FROM ${ref.table} WHERE ${ref.column} = ?`).all(id) as Array<{ id: string }>;
      for (const child of children) {
        this.rememberReference(ref.entity, child.id, ref.column, { entity, id }, this.clockOf(ref.entity, child.id, getGroupName(ref.entity, ref.column)));
      }
    }
  }

  /** Gives a reference back to a row whose target is back, if the reference is still empty and nobody has changed it. */
  private restoreReference(entity: string, id: string, restore: { field: string; value: string; hlc: string }): void {
    const def = getEntityDef(entity);
    if (!def) return;
    const current = loadRow(this.db, entity, id);
    const unchanged = this.clockOf(entity, id, getGroupName(entity, restore.field)) === restore.hlc;
    if (current === null || current[restore.field] !== null || !unchanged) return;
    this.db.prepare(`UPDATE ${def.table} SET ${restore.field} = ? WHERE id = ?`).run(restore.value, id);
    absorbRemoteWrites(this.db, { now: this.now });
  }

  // --- tags: the same name on both devices (SYNC.md section 7) ---------------------------------------------------

  /**
   * `tags.name` is unique. Two devices that each made the tag "work" have two rows with different ids; the lower id wins,
   * the links of the loser move to the winner, the loser is deleted. Both devices apply the same rule on their own.
   */
  private resolveTagCollision(id: string, full: Record<string, unknown>, change: Change, ctx: ApplyContext): { kind: 'ok'; after: (() => void) | null } | { kind: 'merged_away' } {
    const name = typeof full.name === 'string' ? full.name : null;
    if (name === null) return { kind: 'ok', after: null };
    const other = this.db.prepare('SELECT id FROM tags WHERE name = ? AND id != ?').get(name, id) as { id: string } | undefined;
    if (!other) {
      this.db.prepare('DELETE FROM sync_meta WHERE key = ?').run(`tag_merge:${id}`);
      return { kind: 'ok', after: null };
    }
    if (id < other.id) {
      // The phone's tag wins: the local one is deleted (tracked, so the phone learns it), its links and sub-tags move over.
      const links = (this.db.prepare('SELECT task_id FROM task_tags WHERE tag_id = ?').all(other.id) as Array<{ task_id: string }>).map((r) => r.task_id);
      const kids = (this.db.prepare('SELECT id FROM tags WHERE parent_tag_id = ?').all(other.id) as Array<{ id: string }>).map((r) => r.id);
      this.db.prepare('DELETE FROM tags WHERE id = ?').run(other.id);
      flushDirty(this.db, { now: this.now });
      this.db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`tag_merge:${other.id}`, id);
      this.logConflict(change.entity, id, 'name', other.id, id, ctx.peerId, 'tag name collision: the local tag lost');
      return {
        kind: 'ok',
        after: () => {
          for (const taskId of links) this.db.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(taskId, id);
          for (const kid of kids) this.db.prepare('UPDATE tags SET parent_tag_id = ? WHERE id = ?').run(id, kid);
          flushDirty(this.db, { now: this.now });
        },
      };
    }
    // The local tag wins: the phone's is not created. Links that point at it are redirected (see `redirect`).
    this.db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`tag_merge:${id}`, other.id);
    this.logConflict(change.entity, id, 'name', id, other.id, ctx.peerId, 'tag name collision: the phone\'s tag lost');
    return { kind: 'merged_away' };
  }

  /** A change that mentions a tag that was merged away is pointed at the tag that won. */
  private redirect(change: Change): Change | null {
    const winnerOf = (tagId: string): string | null => {
      const row = this.db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(`tag_merge:${tagId}`) as { value: string } | undefined;
      return row?.value ?? null;
    };
    if (change.entity === 'task_tags') {
      const [taskId, tagId] = change.entityId.split('|');
      const winner = winnerOf(tagId);
      if (!winner) return change;
      // A new link to the merged tag becomes a link to the winner; removing a link to a tag that no longer exists is moot.
      return change.operation === 'upsert' ? { ...change, entityId: `${taskId}|${winner}` } : null;
    }
    if (change.entity === 'tags' && change.operation === 'upsert' && change.fields.parent_tag_id && typeof change.fields.parent_tag_id.value === 'string') {
      const winner = winnerOf(change.fields.parent_tag_id.value);
      if (winner) return { ...change, fields: { ...change.fields, parent_tag_id: { ...change.fields.parent_tag_id, value: winner } } };
    }
    return change;
  }

  // --- cycles (SYNC.md section 7) ---------------------------------------------------------------------------------

  private clockOf(entity: string, id: string, group: string): string {
    const row = this.db.prepare('SELECT hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ? AND field = ?').get(entity, id, group) as { hlc: string } | undefined;
    return row?.hlc ?? SEED_HLC;
  }

  /**
   * Two devices can each nest a task under the other. A cycle would make the task tree endless, so the task whose parent
   * was set last (the highest `placement` clock in the cycle) is put back at the top level, and the event is logged.
   * Both devices make the same choice from the same clocks.
   */
  private repairParentCycle(taskId: string, ctx: ApplyContext): void {
    const parentOf = (id: string) => (this.db.prepare('SELECT parent_task_id AS p FROM tasks WHERE id = ?').get(id) as { p: string | null } | undefined)?.p ?? null;
    for (let i = 0; i < MAX_REPAIRS; i++) {
      const members: string[] = [taskId];
      const seen = new Set(members);
      let current = parentOf(taskId);
      let cycle = false;
      while (current !== null) {
        if (current === taskId) {
          cycle = true;
          break;
        }
        if (seen.has(current)) break; // loops somewhere above, not through this task: not this change's doing
        seen.add(current);
        members.push(current);
        current = parentOf(current);
      }
      if (!cycle) return;
      const latest = members.reduce((best, m) => (compareHlc(this.clockOf('tasks', m, 'placement'), this.clockOf('tasks', best, 'placement')) > 0 ? m : best));
      const oldParent = parentOf(latest);
      this.db.prepare('UPDATE tasks SET parent_task_id = NULL WHERE id = ?').run(latest);
      absorbRemoteWrites(this.db, { now: this.now });
      this.logConflict('tasks', latest, 'parent_task_id', oldParent, null, ctx.peerId, 'subtask cycle: the later placement was undone');
    }
  }

  /** The same for "task A waits for task B": the link that was added last is taken out. */
  private repairDependencyCycle(linkId: string, ctx: ApplyContext): void {
    const [from, to] = linkId.split('|');
    for (let i = 0; i < MAX_REPAIRS; i++) {
      const edges = this.findDependencyCycle(from, to);
      if (!edges) return;
      const latest = edges.reduce((best, e) => (compareHlc(this.clockOf('task_dependencies', e, 'present'), this.clockOf('task_dependencies', best, 'present')) > 0 ? e : best));
      const [a, b] = latest.split('|');
      const hlc = this.clockOf('task_dependencies', latest, 'present');
      this.db.prepare('DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?').run(a, b);
      // A tombstone at the link's own clock: hidden now, back only if someone adds it again later.
      this.setTombstone('task_dependencies', latest, hlc, '{}');
      absorbRemoteWrites(this.db, { removedAtHlc: hlc, now: this.now });
      this.logConflict('task_dependencies', latest, 'present', 'true', 'false', ctx.peerId, 'dependency cycle: the later link was removed');
      if (latest === linkId) return;
    }
  }

  /** The links of a cycle that the link `from -> to` is part of, or null. */
  private findDependencyCycle(from: string, to: string): string[] | null {
    if (from === to) return [`${from}|${to}`];
    const next = this.db.prepare('SELECT depends_on_id AS d FROM task_dependencies WHERE task_id = ?');
    const via = new Map<string, string>(); // task -> the task it was reached from
    const queue = [to];
    const seen = new Set(queue);
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const { d } of next.all(current) as Array<{ d: string }>) {
        if (seen.has(d)) continue;
        via.set(d, current);
        if (d === from) {
          const edges = [`${from}|${to}`];
          for (let at = from; at !== to; ) {
            const prev = via.get(at)!;
            edges.push(`${prev}|${at}`);
            at = prev;
          }
          return edges;
        }
        seen.add(d);
        queue.push(d);
      }
    }
    return null;
  }

  // --- conflicts and rejections -----------------------------------------------------------------------------------

  /**
   * "Both sides changed the same thing since the last sync and the values differ": the value that lost goes into
   * `sync_conflict_log`, so nothing is destroyed silently (SYNC.md section 6).
   */
  private logConflicts(change: Change, local: Local, won: Record<string, unknown>, stored: Record<string, unknown> | null, ctx: ApplyContext): void {
    if (!stored || change.operation !== 'upsert') return;
    const since = ctx.lastSyncedMs ?? 0;
    for (const [field, write] of Object.entries(change.fields)) {
      const group = getGroupName(change.entity, field);
      const localClock = local.state.groupClocks[group];
      if (!localClock) continue;
      const localValue = stored[field];
      if (sameValue(localValue, write.value)) continue;
      if (parseHlc(localClock).wallMs <= since || parseHlc(write.hlc).wallMs <= since) continue; // not concurrent
      const incomingWon = field in won;
      this.logConflict(change.entity, change.entityId, field, incomingWon ? localValue : write.value, incomingWon ? write.value : localValue, incomingWon ? getDeviceId(this.db) : ctx.peerId, null);
    }
  }

  private logConflict(entity: string, id: string, field: string, losing: unknown, winning: unknown, losingDevice: string, note: string | null): void {
    this.db
      .prepare('INSERT INTO sync_conflict_log (id, entity, entity_id, field, losing_value, winning_value, losing_device_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), entity, id, field, JSON.stringify(losing ?? null), JSON.stringify(note ? { value: winning ?? null, note } : (winning ?? null)), losingDevice, new Date(this.now()).toISOString());
  }

  /** A change the desktop's tables refuse is set aside, visibly, so the changes after it still arrive. */
  private reject(change: Change, ctx: ApplyContext, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    this.db
      .prepare('INSERT INTO sync_conflict_log (id, entity, entity_id, field, losing_value, winning_value, losing_device_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), change.entity, change.entityId, '__rejected__', JSON.stringify(change), JSON.stringify({ note: message }), ctx.peerId, new Date(this.now()).toISOString());
  }

  /** For tests and status: how many changes are waiting for a parent (not the references remembered for later). */
  pendingCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM sync_pending WHERE id NOT LIKE 'restore:%'").get() as { n: number }).n;
  }

  /** True when a row of this entity is stored here. */
  has(entity: string, id: string): boolean {
    return rowExists(this.db, entity, id);
  }

  /** The synced field names of an entity, for callers that build changes. */
  static fieldNames(entity: string): string[] {
    const def = getEntityDef(entity);
    return def ? wireFieldNames(def) : [];
  }
}

import { compareHlc, parseHlc } from './hlc.js';
import { getGroupName } from './merge-groups.js';

/**
 * The merge rule (SYNC.md sections 5 and 6, Android ADR-A18), identical to the Android `RemoteApply.kt`: a pure
 * decision, local state plus an incoming change gives a plan. No database, no clock, no I/O, so the same rule runs in
 * the writer that applies remote changes, in the tests and against the shared vectors.
 *
 * Every piece of a row is a register that only moves forward, so two devices that have seen the same changes end up
 * identical, whatever the order and however many times a change arrives:
 *  - each merge group is last-write-wins on its clock (equal clocks keep the local value);
 *  - the tombstone is the newest delete clock seen;
 *  - the row shows when it has no tombstone, or some group is newer than the tombstone.
 *
 * A deleted row keeps its values and clocks until the tombstone is purged. That is what makes "edit after a delete"
 * converge (ADR-A18).
 */

export type Operation = 'upsert' | 'delete';

export interface FieldWrite {
  /** The value; `null` sets the column to NULL. */
  value: unknown;
  hlc: string;
}

/** One entry of an outbox, as it travels (Android `Change`). */
export interface Change {
  /** Idempotency key. */
  id: string;
  operation: Operation;
  /** Table name. */
  entity: string;
  /** Row id, or `a|b` for a link between two rows. */
  entityId: string;
  /** Empty for a delete. */
  fields: Record<string, FieldWrite>;
  /** Set for a delete. */
  deleteHlc: string | null;
}

/** What one device holds about one row, as far as merging is concerned. */
export interface RowState {
  /** The clock of every merge group written so far (a one-field group is named after its field). */
  groupClocks: Readonly<Record<string, string>>;
  /** The newest delete clock seen, if the row was permanently deleted. */
  tombstone: string | null;
}

export type ApplyPlan =
  /** Nothing changes: the change is older than what the device has, or was already applied. */
  | { kind: 'ignore' }
  /** Write these fields and their clocks. Only the groups that won are in `fields`. */
  | { kind: 'write'; fields: Record<string, FieldWrite> }
  /** Raise the row's tombstone. The row's values and clocks stay where they are. */
  | { kind: 'tombstone'; tombstone: string };

/** A row shows unless it was deleted and nothing was written to it after the delete. */
export function isVisible(state: RowState): boolean {
  if (state.tombstone === null) return true;
  return Object.values(state.groupClocks).some((clock) => compareHlc(clock, state.tombstone as string) > 0);
}

export function planRemoteApply(entity: string, local: RowState, change: Change): ApplyPlan {
  return change.operation === 'upsert' ? planUpsert(entity, local, change) : planDelete(local, change);
}

function planUpsert(entity: string, local: RowState, change: Change): ApplyPlan {
  const byGroup = new Map<string, Array<[string, FieldWrite]>>();
  for (const entry of Object.entries(change.fields)) {
    const group = getGroupName(entity, entry[0]);
    const list = byGroup.get(group);
    if (list) list.push(entry);
    else byGroup.set(group, [entry]);
  }

  const won: Record<string, FieldWrite> = {};
  for (const [group, entries] of byGroup) {
    // Fields of one group are written under one clock; take the newest defensively.
    let incoming = entries[0][1].hlc;
    for (const [, write] of entries) {
      parseHlc(write.hlc); // an invalid clock is an error, not "older"
      if (compareHlc(write.hlc, incoming) > 0) incoming = write.hlc;
    }
    const localClock = local.groupClocks[group];
    if (localClock === undefined || compareHlc(incoming, localClock) > 0) {
      for (const [field, write] of entries) won[field] = write;
    }
  }
  return Object.keys(won).length === 0 ? { kind: 'ignore' } : { kind: 'write', fields: won };
}

function planDelete(local: RowState, change: Change): ApplyPlan {
  if (change.deleteHlc === null || change.deleteHlc === undefined) {
    throw new Error('A delete change needs deleteHlc');
  }
  parseHlc(change.deleteHlc);
  if (local.tombstone !== null && compareHlc(local.tombstone, change.deleteHlc) >= 0) {
    return { kind: 'ignore' };
  }
  return { kind: 'tombstone', tombstone: change.deleteHlc };
}

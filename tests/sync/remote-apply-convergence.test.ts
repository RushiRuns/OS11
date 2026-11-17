import { describe, it, expect } from 'vitest';
import { formatHlc } from '../../src/main/sync/hlc.js';
import { planRemoteApply, isVisible, type Change, type RowState } from '../../src/main/sync/remote-apply.js';
import { getGroupName } from '../../src/main/sync/merge-groups.js';

/**
 * Properties of the merge rule (SYNC.md section 6): applying the same changes in any order, with repeats, gives the
 * same row on every device. A small model of one row stands in for the database.
 */
interface Replica {
  values: Record<string, unknown>;
  clocks: Record<string, string>;
  tombstone: string | null;
}

function applyTo(replica: Replica, change: Change): void {
  const state: RowState = { groupClocks: replica.clocks, tombstone: replica.tombstone };
  const plan = planRemoteApply('tasks', state, change);
  if (plan.kind === 'write') {
    for (const [field, write] of Object.entries(plan.fields)) {
      replica.values[field] = write.value;
      replica.clocks[getGroupName('tasks', field)] = write.hlc;
    }
  } else if (plan.kind === 'tombstone') {
    replica.tombstone = plan.tombstone;
  }
}

function summary(replica: Replica) {
  return {
    values: Object.fromEntries(Object.entries(replica.values).sort()),
    clocks: Object.fromEntries(Object.entries(replica.clocks).sort()),
    tombstone: replica.tombstone,
    visible: isVisible({ groupClocks: replica.clocks, tombstone: replica.tombstone }),
  };
}

/** A small deterministic random number generator, so a failure can be replayed from its seed. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GROUPS: string[][] = [
  ['title'],
  ['notes'],
  ['sort_order'],
  ['bucket', 'due_date', 'due_time', 'all_day', 'recurrence_rule', 'recurrence_basis'],
  ['is_completed', 'completed_at'],
  ['area_id', 'project_id', 'section_id', 'parent_task_id'],
];

function randomChanges(seed: number): Change[] {
  const rnd = mulberry32(seed);
  const devices = ['aaaa0001', 'bbbb0002', 'cccc0003'];
  const counters: Record<string, number> = {};
  const changes: Change[] = [];
  const count = 4 + Math.floor(rnd() * 12);
  for (let i = 0; i < count; i++) {
    const device = devices[Math.floor(rnd() * devices.length)];
    counters[device] = (counters[device] ?? 0) + 1; // every clock is unique, as real ones are
    const hlc = formatHlc(1000 + Math.floor(rnd() * 20), counters[device], device);
    if (rnd() < 0.2) {
      changes.push({ id: `c${seed}-${i}`, operation: 'delete', entity: 'tasks', entityId: 'row', fields: {}, deleteHlc: hlc });
    } else {
      const fields: Change['fields'] = {};
      for (const group of GROUPS) {
        if (rnd() < 0.4) for (const field of group) fields[field] = { value: `${device}:${i}:${field}`, hlc };
      }
      if (Object.keys(fields).length === 0) fields.title = { value: `${device}:${i}:title`, hlc };
      changes.push({ id: `c${seed}-${i}`, operation: 'upsert', entity: 'tasks', entityId: 'row', fields, deleteHlc: null });
    }
  }
  return changes;
}

function shuffled<T>(items: T[], rnd: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

describe('RemoteApply converges (SYNC.md section 6)', () => {
  it('gives the same row for any delivery order, with duplicates, over 2,000 random histories', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const changes = randomChanges(seed);
      const rnd = mulberry32(seed * 7919);

      const inOrder: Replica = { values: {}, clocks: {}, tombstone: null };
      for (const c of changes) applyTo(inOrder, c);

      const scrambled: Replica = { values: {}, clocks: {}, tombstone: null };
      // reordered, and about a third of the changes delivered twice
      const delivery = shuffled([...changes, ...changes.filter(() => rnd() < 0.34)], rnd);
      for (const c of delivery) applyTo(scrambled, c);

      expect(summary(scrambled), `seed ${seed}`).toEqual(summary(inOrder));
    }
  });

  it('is idempotent: applying a change again changes nothing', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const changes = randomChanges(seed);
      const replica: Replica = { values: {}, clocks: {}, tombstone: null };
      for (const c of changes) applyTo(replica, c);
      const once = summary(replica);
      for (const c of changes) applyTo(replica, c);
      expect(summary(replica), `seed ${seed}`).toEqual(once);
    }
  });

  it('never splits a merge group: its fields always come from one change', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const replica: Replica = { values: {}, clocks: {}, tombstone: null };
      for (const c of shuffled(randomChanges(seed), mulberry32(seed))) applyTo(replica, c);
      for (const group of GROUPS.filter((g) => g.length > 1)) {
        const origins = new Set(group.filter((f) => f in replica.values).map((f) => String(replica.values[f]).split(':').slice(0, 2).join(':')));
        expect(origins.size, `seed ${seed}, group ${group[0]}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('brings a deleted row back when a newer edit arrives, with the fields the delete did not touch (ADR-A18)', () => {
    const replica: Replica = { values: {}, clocks: {}, tombstone: null };
    const at = (n: number, d = 'aaaa0001') => formatHlc(n, 0, d);
    applyTo(replica, { id: '1', operation: 'upsert', entity: 'tasks', entityId: 'r', fields: { title: { value: 'T', hlc: at(1) }, notes: { value: 'N', hlc: at(1) } }, deleteHlc: null });
    applyTo(replica, { id: '2', operation: 'delete', entity: 'tasks', entityId: 'r', fields: {}, deleteHlc: at(5, 'bbbb0002') });
    expect(summary(replica).visible).toBe(false);
    applyTo(replica, { id: '3', operation: 'upsert', entity: 'tasks', entityId: 'r', fields: { title: { value: 'T2', hlc: at(9) } }, deleteHlc: null });
    expect(summary(replica)).toMatchObject({ visible: true, values: { title: 'T2', notes: 'N' } });
  });

  it('refuses a malformed clock or a delete without its clock instead of treating it as old', () => {
    const state: RowState = { groupClocks: {}, tombstone: null };
    expect(() =>
      planRemoteApply('tasks', state, { id: 'x', operation: 'upsert', entity: 'tasks', entityId: 'r', fields: { title: { value: 'a', hlc: 'not-a-clock' } }, deleteHlc: null })
    ).toThrow(/Invalid HLC/);
    expect(() =>
      planRemoteApply('tasks', state, { id: 'x', operation: 'delete', entity: 'tasks', entityId: 'r', fields: {}, deleteHlc: null })
    ).toThrow(/deleteHlc/);
  });
});

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { planRemoteApply, isVisible, type Change, type RowState } from '../../src/main/sync/remote-apply.js';
import { getGroupName, getGroupFields, isGroupField, allGroups } from '../../src/main/sync/merge-groups.js';

/**
 * The conformance test of the sync contract: `vectors/remote_apply_vectors.json` is a byte-for-byte copy of the Android
 * repository's `domain/src/test/resources/vectors/sync/remote_apply_vectors.json` (never edit it here), and this test
 * does what the Android `RemoteApplyVectorTest` does: same plan and same visibility for the same input.
 */
interface Vector {
  id: string;
  entity: string;
  local: { groupClocks: Record<string, string>; tombstone: string | null };
  change: { operation: 'upsert' | 'delete'; fields?: Record<string, { hlc: string }>; deleteHlc: string | null };
  expect: { plan: 'ignore' | 'write' | 'tombstone'; writtenFields?: string[]; tombstone: string | null };
  visibleAfter: boolean;
}

const file = path.resolve(__dirname, 'vectors/remote_apply_vectors.json');
const vectors = (JSON.parse(fs.readFileSync(file, 'utf8')) as { cases: Vector[] }).cases;

describe('Shared vectors: RemoteApply (remote_apply_vectors.json)', () => {
  it('has the cases of the contract', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(15);
    expect(new Set(vectors.map((v) => v.id)).size).toBe(vectors.length);
  });

  for (const v of vectors) {
    it(`${v.id}`, () => {
      const local: RowState = { groupClocks: v.local.groupClocks, tombstone: v.local.tombstone };
      const change: Change = {
        id: v.id,
        operation: v.change.operation,
        entity: v.entity,
        entityId: 'row',
        fields: Object.fromEntries(Object.entries(v.change.fields ?? {}).map(([f, w]) => [f, { value: 'v', hlc: w.hlc }])),
        deleteHlc: v.change.deleteHlc,
      };

      const plan = planRemoteApply(v.entity, local, change);
      expect(plan.kind, 'plan').toBe(v.expect.plan);

      let after: RowState = local;
      if (plan.kind === 'write') {
        expect(Object.keys(plan.fields).sort(), 'written fields').toEqual(v.expect.writtenFields ?? []);
        const clocks = { ...local.groupClocks };
        for (const [field, write] of Object.entries(plan.fields)) clocks[getGroupName(v.entity, field)] = write.hlc;
        after = { ...local, groupClocks: clocks };
      } else if (plan.kind === 'tombstone') {
        expect(plan.tombstone, 'tombstone').toBe(v.expect.tombstone);
        after = { ...local, tombstone: plan.tombstone };
      }
      expect(isVisible(after), 'visible after').toBe(v.visibleAfter);
    });
  }
});

describe('Merge groups (SYNC.md section 5)', () => {
  it('has exactly the groups of the contract', () => {
    expect(allGroups()).toEqual({
      tasks: {
        when: ['bucket', 'due_date', 'due_time', 'all_day', 'recurrence_rule', 'recurrence_basis'],
        waiting: ['waiting_on', 'waiting_since', 'follow_up_date'],
        completion: ['is_completed', 'completed_at'],
        trash: ['is_trashed', 'trashed_at'],
        placement: ['area_id', 'project_id', 'section_id', 'parent_task_id'],
        myday: ['my_day_date', 'scheduled_start_min', 'scheduled_duration_min'],
      },
      projects: { status: ['status', 'due_date'] },
    });
  });

  it('names a group after its field when the field is alone, and after the group otherwise', () => {
    expect(getGroupName('tasks', 'title')).toBe('title');
    expect(getGroupName('tasks', 'sort_order')).toBe('sort_order');
    expect(getGroupName('tasks', 'bucket')).toBe('when');
    expect(getGroupName('tasks', 'due_date')).toBe('when');
    expect(getGroupName('tasks', 'parent_task_id')).toBe('placement');
    expect(getGroupName('projects', 'due_date')).toBe('status');
    expect(getGroupName('milestones', 'due_date')).toBe('due_date'); // another entity's due_date is not in a group
    expect(getGroupName('areas', 'name')).toBe('name');
  });

  it('lists the fields that travel together', () => {
    expect([...getGroupFields('tasks', 'is_completed')]).toEqual(['is_completed', 'completed_at']);
    expect([...getGroupFields('tasks', 'title')]).toEqual(['title']);
    expect([...getGroupFields('tags', 'name')]).toEqual(['name']);
    expect(isGroupField('tasks', 'bucket')).toBe(true);
    expect(isGroupField('tasks', 'title')).toBe(false);
  });
});

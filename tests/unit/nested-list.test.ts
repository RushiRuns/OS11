import { describe, it, expect } from 'vitest';
import type { Task } from '../../src/shared/types/task.js';
import { nestedList, subtasksByParent } from '../../src/renderer/features/tasks/nestedList.js';

const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({ id, parent_task_id: null, sort_order: 0, is_completed: 0, is_trashed: 0, ...fields }) as Task;

const report = task('report');
const draft = task('draft', { parent_task_id: 'report', sort_order: 2 });
const outline = task('outline', { parent_task_id: 'report', sort_order: 1 });
const lone = task('lone', { parent_task_id: 'elsewhere' });
const children = subtasksByParent([report, draft, outline, lone]);

describe('a flat list with its subtasks nested', () => {
  // The list holds a task, one of its subtasks, and a subtask whose task is not in it
  const list = nestedList([draft, report, lone], children, () => true);

  it('draws a listed subtask only under its task', () => {
    expect(list.tops.map((t) => t.id)).toEqual(['report', 'lone']);
  });

  it('brings the subtasks in their own order, also those not listed', () => {
    const block = list.block(report, () => true);
    expect(block.rows.map((r) => [r.task.id, r.depth])).toEqual([
      ['report', 0],
      ['outline', 1],
      ['draft', 1],
    ]);
    expect(list.below.map((t) => t.id).sort()).toEqual(['draft', 'outline']);
  });

  it('closes a task and still counts what is under it', () => {
    const block = list.block(report, () => false);
    expect(block.rows).toHaveLength(1);
    expect(block.size).toBe(3);
    expect(block.rows[0].subtaskCount).toEqual({ completed: 0, total: 2 });
  });
});

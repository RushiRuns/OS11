import { describe, it, expect } from 'vitest';
import type { Task } from '../../src/shared/types/task.js';
import { groupTasks, headRow } from '../../src/renderer/hooks/useGroupedTasks.js';
import { planGroupedDrop, type FlattenedTaskItem } from '../../src/renderer/features/tasks/TaskList.js';

const today = '2026-12-26';

const row = (id: string, fields: Partial<Task> = {}, depth = 0, hasSubtasks = false): FlattenedTaskItem =>
  ({
    task: {
      id,
      title: id,
      priority: 0,
      due_date: null,
      due_time: null,
      my_day_date: null,
      scheduled_start_min: null,
      project_id: null,
      area_id: null,
      parent_task_id: null,
      sort_order: 0,
      tags: [],
      ...fields,
    } as Task,
    depth,
    hasSubtasks,
    isExpanded: true,
    subtaskCount: { completed: 0, total: 0 },
  }) as FlattenedTaskItem;

// A task whose subtask differs from it in every value a list can be grouped by
const parent = row(
  'parent',
  { priority: 3, due_date: today, scheduled_start_min: 600, project_id: 'p1', area_id: 'a1', tags: [{ id: 't1' }] as Task['tags'] },
  0,
  true
);
const child = row(
  'child',
  { parent_task_id: 'parent', priority: 1, due_date: '2027-03-01', scheduled_start_min: 1100, project_id: 'p2', area_id: 'a2', tags: [{ id: 't2' }] as Task['tags'] },
  1
);

describe('a task and its subtasks in every grouping', () => {
  it.each(['priority', 'date', 'time', 'tag', 'project', 'area'] as const)('grouped by %s', (groupBy) => {
    const groups = groupTasks({
      items: [parent, child],
      groupBy,
      todayStr: today,
      projectsById: { p1: { id: 'p1', name: 'One' }, p2: { id: 'p2', name: 'Two' } } as never,
      areasById: { a1: { id: 'a1', name: 'One' }, a2: { id: 'a2', name: 'Two' } } as never,
    });
    const filled = groups.filter((g) => g.items.length > 0);
    expect(filled).toHaveLength(1);
    expect(filled[0].items.map((i) => i.task.id)).toEqual(['parent', 'child']);
  });

  it('counts a drop on a subtask as a drop on its task', () => {
    const items = [row('other'), parent, child];
    expect(headRow(items, 'child')?.task.id).toBe('parent');
    expect(headRow(items, 'other')?.task.id).toBe('other');
  });
});

describe('dropping in a list with groups', () => {
  const box = { top: 100, height: 40 };
  const plan = (
    items: FlattenedTaskItem[],
    active: FlattenedTaskItem,
    overId: string,
    { leavesGroup = false, deltaX = 0 } = {}
  ) =>
    planGroupedDrop({
      items,
      active,
      leavesGroup,
      activeId: active.task.id,
      overId,
      deltaX,
      activeRect: { top: 130, height: 40 },
      overRect: box,
      indentPx: 28,
      rowGapPx: 4,
    });

  it('gives no parent to a task coming from another group, even on a subtask row', () => {
    const mover = row('mover');
    const drop = plan([parent, child, row('next')], mover, 'child', { leavesGroup: true, deltaX: 60 });
    expect(drop).toMatchObject({ parentId: null, depth: 0, prevSiblingId: 'parent', nextSiblingId: 'next' });
  });

  it('takes a subtask dragged to another group out from under its task', () => {
    const drop = plan([row('there')], child, 'there', { leavesGroup: true });
    expect(drop?.parentId).toBeNull();
  });

  it('never turns a task with subtasks into a subtask by dragging sideways', () => {
    const items = [row('first'), parent, child];
    const drop = plan(items, parent, 'first', { deltaX: 60 });
    expect(drop).toMatchObject({ parentId: null, depth: 0 });
  });

  it('still nests a task without subtasks inside its own group', () => {
    const second = row('second');
    const drop = planGroupedDrop({
      items: [row('first'), second],
      active: second,
      leavesGroup: false,
      activeId: 'second',
      overId: 'second',
      deltaX: 60,
      activeRect: box,
      overRect: box,
      indentPx: 28,
      rowGapPx: 4,
    });
    expect(drop?.parentId).toBe('first');
  });
});

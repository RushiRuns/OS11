import { describe, it, expect, vi } from 'vitest';
import { keepSubtaskDates, useTaskStore } from '../../src/renderer/stores/taskStore.js';
import type { Task } from '../../src/shared/types/task.js';
import { resolvePlannedDrop } from '../../src/renderer/hooks/usePlannedGroups.js';
import { plannedRows, shownPlannedDay, undatedSubtasks } from '../../src/renderer/features/lists/plannedRows.js';

const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({
    id,
    title: id,
    due_date: null,
    parent_task_id: null,
    sort_order: 0,
    is_completed: 0,
    is_trashed: 0,
    ...fields,
  }) as Task;

const all = [
  task('report', { due_date: '2026-12-28' }),
  task('draft', { parent_task_id: 'report', sort_order: 1 }),
  task('check', { parent_task_id: 'report', sort_order: 2, due_date: '2026-12-28' }),
  task('send', { parent_task_id: 'report', sort_order: 3, due_date: '2027-01-04' }),
  task('proof', { parent_task_id: 'draft' }),
];
const tasksById = Object.fromEntries(all.map((t) => [t.id, t]));
const childrenByParentId = new Map<string, Task[]>();
for (const t of all) {
  if (!t.parent_task_id) continue;
  childrenByParentId.set(t.parent_task_id, [...(childrenByParentId.get(t.parent_task_id) ?? []), t]);
}

const rowsFor = (taskIds: string[], closed: string[] = []) =>
  plannedRows({
    taskIds,
    tasksById,
    childrenByParentId,
    isShown: () => true,
    isExpanded: (t) => !closed.includes(t.id),
  });
const drawn = (result: ReturnType<typeof rowsFor>) => result.rows.map((r) => [r.task.id, r.depth]);

describe('subtasks in Planned', () => {
  it('puts subtasks with no day, or the same day, under their task', () => {
    const day = rowsFor(['check', 'report']);
    expect(drawn(day)).toEqual([
      ['report', 0],
      ['draft', 1],
      ['proof', 2],
      ['check', 1],
    ]);
    expect(day.count).toBe(4);
    expect(day.rows[0]).toMatchObject({ hasSubtasks: true, subtaskCount: { completed: 0, total: 3 } });
  });

  it('leaves a subtask with another day on that day', () => {
    expect(drawn(rowsFor(['send']))).toEqual([['send', 0]]);
  });

  it('hides the subtasks of a closed task and still counts them', () => {
    const day = rowsFor(['report', 'check'], ['report']);
    expect(drawn(day)).toEqual([['report', 0]]);
    expect(day.count).toBe(4);
  });

  it('keeps a subtask on its task’s day when it is dropped back there', () => {
    const draft = tasksById.draft;
    expect(shownPlannedDay(draft, tasksById)).toBe('2026-12-28');
    const over = { type: 'planned-group', kind: 'later', targetDropDateISO: '2026-12-28' };
    const shown = { ...draft, due_date: shownPlannedDay(draft, tasksById) };
    expect(resolvePlannedDrop(shown, over, '2026-12-26')).toBeNull();
  });

  it('lets search read the subtasks that have no day', () => {
    expect(undatedSubtasks(tasksById).map((t) => t.id).sort()).toEqual(['draft', 'proof']);
  });
});

describe('undoing a move to another day', () => {
  it('gives the subtasks their own dates back', async () => {
    const sub = (id: string, due_date: string | null) =>
      ({ id, parent_task_id: 'parent', is_trashed: 0, due_date, due_time: null, all_day: 1 }) as Task;
    const updateTask = vi.fn(async () => ({}) as Task);
    useTaskStore.setState({
      tasksById: { undated: sub('undated', null), own: sub('own', '2026-12-27'), still: sub('still', '2026-12-30') },
      updateTask,
    });
    const restore = keepSubtaskDates('parent');

    // The move passed the parent's new day down
    useTaskStore.setState({
      tasksById: { undated: sub('undated', '2026-12-26'), own: sub('own', '2026-12-26'), still: sub('still', '2026-12-30') },
    });
    await restore();

    expect(updateTask.mock.calls).toEqual([
      [{ id: 'undated', due_date: null, due_time: null, all_day: 1 }],
      [{ id: 'own', due_date: '2026-12-27', due_time: null, all_day: 1 }],
    ]);
  });
});


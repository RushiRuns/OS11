import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const toggled: string[] = [];
/** Stands in for the saved tasks */
let saved: Record<string, { is_completed: number; parent_task_id?: unknown }> = {};
vi.mock('../../src/renderer/services/task-service-adapter.js', () => ({
  taskServiceAdapter: {
    toggleComplete: vi.fn(async (id: string) => {
      toggled.push(id);
      const nowDone = saved[id].is_completed === 1 ? 0 : 1;
      saved[id] = { ...saved[id], is_completed: nowDone };
      const below = (parent: string): string[] =>
        Object.keys(saved)
          .filter((key) => saved[key].parent_task_id === parent)
          .flatMap((key) => [key, ...below(key)]);
      const closed = nowDone === 1 ? below(id).filter((key) => saved[key].is_completed !== 1) : [];
      for (const key of closed) saved[key] = { ...saved[key], is_completed: 1 };
      return { ...saved[id], cascadedTasks: closed.map((key) => saved[key]) };
    }),
  },
}));

import { useTaskStore } from '../../src/renderer/stores/taskStore.js';
import { useUndoRedoStore } from '../../src/renderer/hooks/useUndoRedo.js';
import { groupTasks, emptyTimeText } from '../../src/renderer/hooks/useGroupedTasks.js';

const read = (path: string) => readFileSync(resolve(__dirname, '../../src/renderer', path), 'utf-8');
const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  is_completed: 0,
  is_trashed: 0,
  parent_task_id: null,
  recurrence_rule: null,
  key_result_id: null,
  ...extra,
});

beforeEach(() => {
  toggled.length = 0;
  saved = {
    Groceries: task('Groceries'),
    Milk: task('Milk', { parent_task_id: 'Groceries' }),
    Beans: task('Beans', { parent_task_id: 'Milk' }),
    Bread: task('Bread', { parent_task_id: 'Groceries', is_completed: 1 }),
  };
  useTaskStore.setState({ tasksById: { ...saved } as never });
  useUndoRedoStore.setState({ undoStack: [], redoStack: [], lastToastAction: null });
});

describe('Finishing a task with open subtasks', () => {
  const done = () => {
    const now = useTaskStore.getState().tasksById;
    return [now.Groceries, now.Milk, now.Beans, now.Bread].map((t) => t.is_completed);
  };

  it('finishes every subtask below it along with it, and says nothing', async () => {
    await useTaskStore.getState().toggleComplete('Groceries');

    expect(done()).toEqual([1, 1, 1, 1]);
    expect(toggled).toEqual(['Groceries']);
    expect(useUndoRedoStore.getState().lastToastAction).toBeNull();
    expect(useUndoRedoStore.getState().undoStack).toHaveLength(1);
  });

  it('reopens just those on Undo, and finishes them again on Redo, still without a word', async () => {
    await useTaskStore.getState().toggleComplete('Groceries');

    await useUndoRedoStore.getState().undo();
    expect(done()).toEqual([0, 0, 0, 1]);

    await useUndoRedoStore.getState().redo();
    expect(done()).toEqual([1, 1, 1, 1]);
    expect(useUndoRedoStore.getState().lastToastAction).toBeNull();
  });

  it('takes down an older message, whose Undo would now reopen the wrong task', async () => {
    useUndoRedoStore.getState().pushAction({ description: 'Earlier step', undoFn: () => {} });
    await useTaskStore.getState().toggleComplete('Groceries');

    expect(useUndoRedoStore.getState().lastToastAction).toBeNull();
  });

  it('does not finish the parent when the last subtask is finished', async () => {
    await useTaskStore.getState().toggleComplete('Beans');
    await useTaskStore.getState().toggleComplete('Milk');

    expect(done()).toEqual([0, 1, 1, 1]);
  });
});

describe('Group by: Time', () => {
  const item = (id: string, due_time: string) => ({ task: task(id, { due_time, scheduled_start_min: null }), depth: 0 });

  it('keeps the parts of the day when they are empty, and Night and Any Time only with tasks', () => {
    const groups = groupTasks({ items: [item('a', '09:00')] as never, groupBy: 'time', todayStr: '2026-11-18' });

    expect(groups.map((g) => g.title)).toEqual(['Morning', 'Afternoon', 'Evening']);
    expect(emptyTimeText('time-afternoon')).toBe('Nothing for this afternoon');
    expect(emptyTimeText('time-any')).toBeNull();
  });

  it('shows nothing at all for an empty list', () => {
    expect(groupTasks({ items: [], groupBy: 'time', todayStr: '2026-11-18' })).toEqual([]);
  });
});

describe('Keys on a row', () => {
  it('finishes, opens, edits and sets the priority', () => {
    const card = read('features/tasks/TaskCard.tsx');
    expect(card).toContain("shortcuts['complete_task']");
    expect(card).toContain("e.key.toLowerCase() === 'e'");
    expect(card).toContain('priority: Number(e.key)');
  });
});

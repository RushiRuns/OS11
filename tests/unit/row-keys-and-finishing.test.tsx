import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

const toggled: string[] = [];
/** Stands in for the saved tasks */
let saved: Record<string, { is_completed: number }> = {};
vi.mock('../../src/renderer/services/task-service-adapter.js', () => ({
  taskServiceAdapter: {
    toggleComplete: vi.fn(async (id: string) => {
      toggled.push(id);
      saved[id] = { ...saved[id], is_completed: saved[id].is_completed === 1 ? 0 : 1 };
      return saved[id];
    }),
  },
}));

import { useTaskStore } from '../../src/renderer/stores/taskStore.js';
import { useUndoRedoStore } from '../../src/renderer/hooks/useUndoRedo.js';
import { groupTasks, emptyTimeText } from '../../src/renderer/hooks/useGroupedTasks.js';
import { Toast } from '../../src/renderer/components/Toast/Toast.js';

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
  it('asks about every open subtask below it, and leaves them open', async () => {
    await useTaskStore.getState().toggleComplete('Groceries');
    const toast = useUndoRedoStore.getState().lastToastAction;

    expect(toast?.description).toBe('Groceries done. Complete all 2 subtasks too?');
    expect(toast?.offer?.label).toBe('Complete all');
    expect(toggled).toEqual(['Groceries']);
  });

  it('finishes them on "Complete all", and Undo reopens just those', async () => {
    await useTaskStore.getState().toggleComplete('Groceries');
    await useUndoRedoStore.getState().lastToastAction?.offer?.run();

    expect(toggled).toEqual(['Groceries', 'Milk', 'Beans']);
    expect(useUndoRedoStore.getState().lastToastAction?.description).toBe('Completed 2 subtasks');

    await useUndoRedoStore.getState().undo();
    const now = useTaskStore.getState().tasksById;
    expect([now.Milk.is_completed, now.Beans.is_completed, now.Bread.is_completed, now.Groceries.is_completed]).toEqual([0, 0, 1, 1]);
  });

  it('shows both buttons', () => {
    const html = renderToStaticMarkup(
      <Toast id="t" message="Done?" variant="undo" offerLabel="Complete all" onOffer={() => {}} onDismiss={() => {}} />
    );
    expect(html).toContain('>Complete all<');
    expect(html).toContain('>Undo<');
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

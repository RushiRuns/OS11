// The bar's Complete goes the same way as a row's circle. A plain field update would finish a
// repeating task without making its next date.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/services/ipc.js', () => ({ invoke: vi.fn() }));
vi.mock('../../src/renderer/services/task-service-adapter.js', () => ({
  taskServiceAdapter: { toggleComplete: vi.fn(), update: vi.fn(), getAll: vi.fn() },
}));
vi.mock('../../src/renderer/utils/sound-effects.js', () => ({
  playTaskCompleteSound: vi.fn(),
  playTaskCreateSound: vi.fn(),
}));

import { completeTasks, useTaskStore } from '../../src/renderer/stores/taskStore.js';
import { useUndoRedoStore } from '../../src/renderer/hooks/useUndoRedo.js';
import { taskServiceAdapter } from '../../src/renderer/services/task-service-adapter.js';
import { playTaskCompleteSound } from '../../src/renderer/utils/sound-effects.js';

const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, title: id, is_completed: 0, is_trashed: 0, recurrence_rule: null, ...fields }) as Task;

describe('completing the picked tasks', () => {
  const loadTasks = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(taskServiceAdapter.toggleComplete).mockImplementation(async (id: string) => {
      const before = useTaskStore.getState().tasksById[id]!;
      return { ...before, is_completed: before.is_completed === 1 ? 0 : 1 };
    });
    useUndoRedoStore.setState({ undoStack: [], redoStack: [], lastToastAction: null });
    useTaskStore.setState({
      tasksById: {
        repeats: task('repeats', { recurrence_rule: 'FREQ=DAILY' }),
        once: task('once'),
        done: task('done', { is_completed: 1 }),
      },
      loadTasks,
    });
  });

  it('completes each open one the way that makes the next repeat, and leaves a finished one', async () => {
    await completeTasks(['repeats', 'once', 'done']);

    expect(vi.mocked(taskServiceAdapter.toggleComplete).mock.calls).toEqual([['repeats'], ['once']]);
    expect(taskServiceAdapter.update).not.toHaveBeenCalled();
    // The next date is a new task, so the lists are read again
    expect(loadTasks).toHaveBeenCalled();
    expect(playTaskCompleteSound).toHaveBeenCalledTimes(1);
  });

  it('offers one Undo that reopens only what it finished', async () => {
    await completeTasks(['repeats', 'once', 'done']);

    const message = useUndoRedoStore.getState().lastToastAction;
    expect(message?.description).toBe('Completed 2 tasks');
    expect(useUndoRedoStore.getState().undoStack).toHaveLength(1);

    await useUndoRedoStore.getState().undo();

    const { tasksById } = useTaskStore.getState();
    expect([tasksById.repeats!.is_completed, tasksById.once!.is_completed]).toEqual([0, 0]);
    expect(tasksById.done!.is_completed).toBe(1);
  });
});

import { create } from 'zustand';
import type { Task, CreateTaskPayload, UpdateTaskPayload } from '@shared/types/task.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { taskServiceAdapter } from '../services/task-service-adapter.js';
import { playTaskCompleteSound, playTaskCreateSound } from '../utils/sound-effects.js';
import { useAppStore } from './app-store.js';
import { useCountsStore } from './countsStore.js';
import { useOkrStore } from './okrStore.js';
import { useUndoRedoStore } from '../hooks/useUndoRedo.js';
import { localDateKey } from '@shared/utils/okr.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { isInMyDay } from '../features/lists/my-day.js';
import { shownTasks } from '@shared/utils/repeat-time.js';

export function maybeCheckInLinkedHabit(taskId: string) {
  try {
    const task = useTaskStore.getState().tasksById[taskId];
    if (task?.key_result_id) {
      const okrStore = useOkrStore.getState();
      const kr = okrStore.keyResultsById[task.key_result_id];
      if (kr && kr.kind === 'habit') {
        const todayStr = localDateKey(new Date());
        const logs = okrStore.habitLogsByKeyResultId[kr.id] || [];
        const alreadyLogged = logs.some((l) => l.log_date === todayStr);
        if (!alreadyLogged) {
          okrStore.toggleHabitLog(kr.id, todayStr).catch(() => {});
        }
      }
    }
  } catch {
    // Non-blocking best-effort check-in
  }
}

export function getDescendantTaskIds(parentId: string, tasksById: Record<string, Task>): string[] {
  const directChildren = Object.values(tasksById).filter(
    (t) => t.parent_task_id === parentId && t.is_trashed === 0
  );
  return directChildren.flatMap((c) => [c.id, ...getDescendantTaskIds(c.id, tasksById)]);
}

export type RightSlotActive = 'scheduler' | 'suggestions' | 'detail' | null;
export type RightSlotPrevious = 'scheduler' | 'suggestions' | null;

export interface TaskStoreState {
  tasksById: Record<string, Task>;
  loading: boolean;
  error: string | null;
  selectedTaskId: string | null;
  rightSlotActive: RightSlotActive;
  rightSlotPrevious: RightSlotPrevious;
  /** Settings > General: tasks due today show in My Day without being added */
  showDueTodayInMyDay: boolean;

  // Primary Actions
  loadTasks: () => Promise<void>;
  loadTasksByList: (listId: string) => Promise<void>;
  appendTasks: (tasks: Task[]) => void;
  setSelectedTaskId: (id: string | null) => void;
  setRightSlot: (slot: RightSlotActive) => void;
  toggleRightSlotPeer: (peer: 'scheduler' | 'suggestions') => void;
  openDetail: (taskId: string) => void;
  closeDetail: () => void;

  // Optimistic Mutations (PERFORMANCE.md §11)
  createTask: (payload: CreateTaskPayload) => Promise<Task>;
  updateTask: (payload: UpdateTaskPayload) => Promise<Task>;
  toggleComplete: (id: string) => Promise<Task>;
  completeTask: (id: string, options?: { skipRecurrence?: boolean }) => Promise<Task>;
  toggleStar: (id: string) => Promise<Task>;
  deleteTask: (id: string) => Promise<boolean>;
  restoreTask: (id: string) => Promise<Task>;
  duplicateTask: (id: string) => Promise<Task>;
  makeSubtask: (id: string, parentId: string) => Promise<Task>;
  promoteSubtask: (id: string) => Promise<Task>;
  reorderTask: (id: string, sortOrder: number) => Promise<Task>;
  moveTask: (id: string, target: { parentId?: string | null; sortOrder: number }) => Promise<Task>;
  scheduleTask: (id: string, startMin: number, durationMin: number) => Promise<Task>;
  updateTimeBlock: (id: string, startMin: number, durationMin: number) => Promise<Task>;
  unscheduleTask: (id: string) => Promise<Task>;
  rollOverToToday: (ids: string[], today?: string) => Promise<Task[]>;
  setBucket: (taskId: string, bucket: 'anytime' | 'someday' | null) => Promise<Task>;
  setDate: (payload: { taskId: string; dueDate: string | null; dueTime?: string | null; allDay?: boolean; recurrenceRule?: string | null }) => Promise<Task>;
  setWaiting: (payload: { taskId: string; waitingOn: string; followUpDate?: string | null }) => Promise<Task>;
  clearWaiting: (taskId: string) => Promise<Task>;
  restoreSchedulingState: (taskId: string, state: any) => Promise<Task>;

  // Rollback
  rollbackUpdate: (id: string, previousState: Task | null) => void;
}

// A drag-drop move persists in up to two IPC calls. While one is in flight a reload must not
// run: the change event fired by the first write would replace the optimistic sort_order with
// stale rows and the dropped task would flicker back for a frame.
let pendingMoves = 0;
let reloadAfterMoves = false;

/**
 * Puts a finished or reopened task in the store, with any subtasks that were finished along with it.
 * Returns the ids of those subtasks.
 */
function storeCompletion(id: string, updated: Task & { cascadedTasks?: Task[] }): string[] {
  const { cascadedTasks = [], ...task } = updated;
  useTaskStore.setState((state) => ({
    tasksById: {
      ...state.tasksById,
      [id]: task,
      ...Object.fromEntries(cascadedTasks.map((t) => [t.id, t])),
    },
  }));
  return cascadedTasks.map((t) => t.id);
}

/**
 * Finishes or reopens these tasks, leaving the ones that are already so.
 * Returns the ids of the subtasks that finishing them took along.
 */
async function setTasksDone(ids: string[], done: 0 | 1): Promise<string[]> {
  const alongWith: string[] = [];
  for (const id of ids) {
    const task = useTaskStore.getState().tasksById[id];
    if (!task || task.is_completed === done) continue;
    const closed = storeCompletion(id, await taskServiceAdapter.toggleComplete(id));
    if (done === 1) {
      alongWith.push(...closed);
      [id, ...closed].forEach(maybeCheckInLinkedHabit);
    }
  }
  if (ids.some((id) => useTaskStore.getState().tasksById[id]?.recurrence_rule)) {
    useTaskStore.getState().loadTasks().catch(() => {});
  }
  return alongWith;
}

/** Finishes the picked tasks as their own circles would, so a repeating one gets its next date */
export async function completeTasks(ids: string[]): Promise<void> {
  const open = ids.filter((id) => useTaskStore.getState().tasksById[id]?.is_completed === 0);
  if (open.length === 0) return;
  playTaskCompleteSound();
  const all = [...new Set([...open, ...(await setTasksDone(open, 1))])];
  useUndoRedoStore.getState().pushAction({
    description: open.length === 1 ? 'Completed 1 task' : `Completed ${open.length} tasks`,
    showToast: true,
    undoFn: async () => {
      await setTasksDone(all, 0);
    },
    redoFn: async () => {
      await setTasksDone(all, 1);
    },
  });
}

/**
 * Keeps a finished task for Undo. A task on its own says so in a message. One with subtasks takes
 * them along without a word; Ctrl+Z reopens it and just the ones that went with it.
 */
function announceCompletion(task: Task, closedIds: string[]): void {
  const titleStr = task.title || 'Untitled task';
  const title = titleStr.length > 36 ? titleStr.slice(0, 33) + '...' : titleStr;
  const description = `Completed: ${title}`;
  const hasSubtasks =
    closedIds.length > 0 ||
    Object.values(useTaskStore.getState().tasksById).some(
      (t) => t.parent_task_id === task.id && !t.is_trashed
    );

  if (hasSubtasks) {
    const ids = [task.id, ...closedIds];
    useUndoRedoStore.getState().pushAction({
      description,
      showToast: false,
      undoFn: async () => {
        await setTasksDone(ids, 0);
      },
      redoFn: async () => {
        await setTasksDone(ids, 1);
      },
    });
    // A message still up belongs to an earlier step, and its Undo would now reopen this task instead
    useUndoRedoStore.getState().clearToast();
    return;
  }

  const flip = async () => {
    await useTaskStore.getState().toggleComplete(task.id);
  };
  useUndoRedoStore.getState().pushAction({ description, showToast: true, undoFn: flip, redoFn: flip });
}

export const useTaskStore = create<TaskStoreState>((set, get) => ({
  tasksById: {},
  loading: false,
  error: null,
  selectedTaskId: null,
  rightSlotActive: null,
  rightSlotPrevious: null,
  showDueTodayInMyDay: false,

  loadTasks: async () => {
    if (pendingMoves > 0) {
      reloadAfterMoves = true;
      return;
    }
    set({ loading: true, error: null });
    try {
      const taskList = await taskServiceAdapter.getAll();
      const map: Record<string, Task> = {};
      for (const t of taskList) {
        map[t.id] = t;
      }
      set({ tasksById: map, loading: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, loading: false });
    }
  },

  loadTasksByList: async (listId: string) => {
    set({ loading: true, error: null });
    try {
      const taskList = await taskServiceAdapter.getByList(listId);
      set((state) => {
        const next = { ...state.tasksById };
        for (const t of taskList) {
          next[t.id] = t;
        }
        return { tasksById: next, loading: false };
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, loading: false });
    }
  },

  appendTasks: (tasks: Task[]) => {
    set((state) => {
      const next = { ...state.tasksById };
      for (const t of tasks) {
        next[t.id] = t;
      }
      return { tasksById: next };
    });
  },

  setRightSlot: (slot: RightSlotActive) => {
    set({ rightSlotActive: slot });
  },

  toggleRightSlotPeer: (peer: 'scheduler' | 'suggestions') => {
    set((state) => {
      if (state.rightSlotActive === peer) {
        return {
          rightSlotActive: null,
          rightSlotPrevious: null,
        };
      }
      return {
        selectedTaskId: null,
        rightSlotActive: peer,
        rightSlotPrevious: null,
      };
    });
  },

  openDetail: (taskId: string) => {
    set((state) => {
      const prevPeer: RightSlotPrevious =
        state.rightSlotActive === 'scheduler' || state.rightSlotActive === 'suggestions'
          ? state.rightSlotActive
          : state.rightSlotPrevious;
      return {
        selectedTaskId: taskId,
        rightSlotActive: 'detail',
        rightSlotPrevious: prevPeer,
      };
    });
  },

  closeDetail: () => {
    let isMyDay = false;
    try {
      isMyDay = useAppStore.getState().activeListId === 'smart_my_day';
    } catch {
      // ignore
    }
    set((state) => {
      const nextSlot = isMyDay && state.rightSlotPrevious ? state.rightSlotPrevious : null;
      return {
        selectedTaskId: null,
        rightSlotActive: nextSlot,
        rightSlotPrevious: null,
      };
    });
  },

  setSelectedTaskId: (id: string | null) => {
    if (id) {
      get().openDetail(id);
    } else {
      get().closeDetail();
    }
  },

  createTask: async (payload: CreateTaskPayload): Promise<Task> => {
    // Normalize title to start with capital letter if provided
    if (typeof payload.title === 'string') {
      payload = { ...payload, title: capitalizeFirstLetter(payload.title) };
    }

    // 1. Generate optimistic task with sort_order placing it at the top of its scope
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const currentTasks = Object.values(get().tasksById);

    let matchingTasks: Task[] = [];
    if (payload.parent_task_id) {
      matchingTasks = currentTasks.filter(
        (t) => t.parent_task_id === payload.parent_task_id && t.is_trashed === 0
      );
    } else if (payload.project_id) {
      matchingTasks = currentTasks.filter(
        (t) =>
          t.project_id === payload.project_id &&
          t.is_trashed === 0 &&
          !t.parent_task_id &&
          (payload.section_id ? t.section_id === payload.section_id : true)
      );
    } else if (payload.area_id) {
      matchingTasks = currentTasks.filter(
        (t) =>
          t.area_id === payload.area_id &&
          !t.project_id &&
          !t.parent_task_id &&
          t.is_trashed === 0
      );
    } else if (payload.my_day_date) {
      matchingTasks = currentTasks.filter(
        (t) => t.my_day_date === payload.my_day_date && t.is_trashed === 0 && !t.parent_task_id
      );
    } else if (payload.list_id) {
      matchingTasks = currentTasks.filter(
        (t) => t.list_id === payload.list_id && t.is_trashed === 0 && !t.parent_task_id
      );
    } else {
      matchingTasks = currentTasks.filter((t) => t.is_trashed === 0 && !t.parent_task_id);
    }

    let minSortOrder = Infinity;
    for (const t of matchingTasks) {
      if (typeof t.sort_order === 'number' && t.sort_order < minSortOrder) {
        minSortOrder = t.sort_order;
      }
    }
    const computedSortOrder = minSortOrder !== Infinity ? minSortOrder - 1000 : 1000;

    const optimisticTask: Task = {
      id: tempId,
      title: payload.title,
      notes: payload.notes ?? null,
      list_id: payload.list_id ?? null,
      project_id: payload.project_id ?? null,
      area_id: payload.area_id ?? null,
      section_id: payload.section_id ?? null,
      parent_task_id: payload.parent_task_id ?? null,
      due_date: payload.due_date ?? null,
      due_time: payload.due_time ?? null,
      all_day: payload.all_day ? 1 : 0,
      recurrence_rule: payload.recurrence_rule ?? null,
      recurrence_basis: null,
      priority: payload.priority ?? 0,
      is_starred: payload.is_starred ? 1 : 0,
      is_completed: 0,
      completed_at: null,
      estimated_minutes: payload.estimated_minutes ?? null,
      assignee_device_id: null,
      created_by_device: 'local',
      sort_order: payload.sort_order ?? computedSortOrder,
      my_day_date: payload.my_day_date ?? null,
      pomodoro_count: 0,
      is_trashed: 0,
      trashed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      tasksById: { ...state.tasksById, [tempId]: optimisticTask },
    }));
    playTaskCreateSound();

    try {
      const realTask = await taskServiceAdapter.create(payload);
      set((state) => {
        const next = { ...state.tasksById };
        delete next[tempId];
        next[realTask.id] = realTask;
        return { tasksById: next };
      });
      return realTask;
    } catch (err) {
      get().rollbackUpdate(tempId, null);
      throw err;
    }
  },

  updateTask: async (payload: UpdateTaskPayload): Promise<Task> => {
    if (typeof payload.title === 'string') {
      payload = { ...payload, title: capitalizeFirstLetter(payload.title) };
    }

    const currentTasksById = get().tasksById;
    const existing = currentTasksById[payload.id];
    if (!existing) {
      throw new Error(`Task ${payload.id} not found in store`);
    }

    // Auto-detach individual subtask if moving to a different container than its parent
    let autoDetachParent = false;
    if (existing.parent_task_id && payload.parent_task_id === undefined) {
      const parent = currentTasksById[existing.parent_task_id];
      if (parent) {
        const targetProjectId = payload.project_id !== undefined ? payload.project_id : existing.project_id;
        const targetAreaId = payload.area_id !== undefined ? payload.area_id : existing.area_id;
        const targetListId = payload.list_id !== undefined ? payload.list_id : existing.list_id;

        const containerChanged =
          (payload.project_id !== undefined && targetProjectId !== parent.project_id) ||
          (payload.area_id !== undefined && targetAreaId !== parent.area_id) ||
          (payload.list_id !== undefined && targetListId !== parent.list_id);

        if (containerChanged) {
          autoDetachParent = true;
          payload = { ...payload, parent_task_id: null };
        }
      }
    }

    const previousSnapshots: Record<string, Task> = {
      [payload.id]: { ...existing },
    };

    const optimisticParent: Task = {
      ...existing,
      ...payload,
      parent_task_id: autoDetachParent
        ? null
        : payload.parent_task_id !== undefined
          ? payload.parent_task_id
          : existing.parent_task_id,
      updated_at: new Date().toISOString(),
    };

    const nextTasksById = {
      ...currentTasksById,
      [payload.id]: optimisticParent,
    };

    // Check if we need to cascade to descendants
    const shouldCascade =
      payload.project_id !== undefined ||
      payload.area_id !== undefined ||
      payload.list_id !== undefined ||
      payload.bucket !== undefined ||
      payload.my_day_date !== undefined ||
      payload.due_date !== undefined;

    if (shouldCascade) {
      const descendantIds = getDescendantTaskIds(payload.id, currentTasksById);
      for (const descId of descendantIds) {
        const sub = currentTasksById[descId];
        if (sub) {
          previousSnapshots[descId] = { ...sub };
          const subOptimistic: Task = { ...sub };

          if (payload.project_id !== undefined) subOptimistic.project_id = optimisticParent.project_id;
          if (payload.area_id !== undefined) subOptimistic.area_id = optimisticParent.area_id;
          if (payload.list_id !== undefined) subOptimistic.list_id = optimisticParent.list_id;

          if (payload.bucket !== undefined) {
            const hadOverride = Boolean(sub.bucket && sub.bucket !== existing.bucket);
            if (!hadOverride) {
              subOptimistic.bucket = optimisticParent.bucket;
            }
          }

          if (payload.my_day_date !== undefined) {
            subOptimistic.my_day_date = optimisticParent.my_day_date;
          }

          if (payload.due_date !== undefined) {
            const hadDateOverride = Boolean(sub.due_date && sub.due_date !== existing.due_date);
            if (!hadDateOverride) {
              subOptimistic.due_date = optimisticParent.due_date;
              if (optimisticParent.due_time !== undefined) subOptimistic.due_time = optimisticParent.due_time;
              if (optimisticParent.all_day !== undefined) subOptimistic.all_day = optimisticParent.all_day;
            }
          }

          subOptimistic.updated_at = new Date().toISOString();
          nextTasksById[descId] = subOptimistic;
        }
      }
    }

    set({ tasksById: nextTasksById });

    try {
      const realTask = await taskServiceAdapter.update(payload);
      set((state) => {
        const updatedMap = {
          ...state.tasksById,
          [realTask.id]: realTask,
        };
        if (realTask.cascadedTasks && Array.isArray(realTask.cascadedTasks)) {
          for (const c of realTask.cascadedTasks) {
            updatedMap[c.id] = c;
          }
        }
        return { tasksById: updatedMap };
      });
      return realTask;
    } catch (err) {
      set((state) => ({
        tasksById: {
          ...state.tasksById,
          ...previousSnapshots,
        },
      }));
      throw err;
    }
  },


  toggleComplete: async (id: string): Promise<Task> => {
    const existing = get().tasksById[id];
    if (!existing) {
      throw new Error(`Task ${id} not found`);
    }

    const previousSnapshot: Task = { ...existing };
    const nextCompleted = existing.is_completed === 1 ? 0 : 1;
    if (nextCompleted === 1) {
      playTaskCompleteSound();
    }
    const optimistic: Task = {
      ...existing,
      is_completed: nextCompleted,
      completed_at: nextCompleted === 1 ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      tasksById: { ...state.tasksById, [id]: optimistic },
    }));

    try {
      const updated = await taskServiceAdapter.toggleComplete(id);
      const closed = storeCompletion(id, updated);
      if (existing.recurrence_rule && nextCompleted === 1) {
        get().loadTasks().catch(() => {});
      }
      if (nextCompleted === 1) {
        [id, ...closed].forEach(maybeCheckInLinkedHabit);
        announceCompletion(existing, closed);
      }
      return updated;
    } catch (err) {
      get().rollbackUpdate(id, previousSnapshot);
      throw err;
    }
  },

  completeTask: async (id: string, options?: { skipRecurrence?: boolean }): Promise<Task> => {
    const existing = get().tasksById[id];
    if (!existing) {
      throw new Error(`Task ${id} not found`);
    }

    playTaskCompleteSound();
    const previousSnapshot: Task = { ...existing };
    const optimistic: Task = {
      ...existing,
      is_completed: 1,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      tasksById: { ...state.tasksById, [id]: optimistic },
    }));

    try {
      const updated = await taskServiceAdapter.complete(id, options);
      const closed = storeCompletion(id, updated);
      if (existing.recurrence_rule && !options?.skipRecurrence) {
        get().loadTasks().catch(() => {});
      }
      [id, ...closed].forEach(maybeCheckInLinkedHabit);
      announceCompletion(existing, closed);
      return updated;
    } catch (err) {
      get().rollbackUpdate(id, previousSnapshot);
      throw err;
    }
  },

  toggleStar: async (id: string): Promise<Task> => {
    const existing = get().tasksById[id];
    if (!existing) {
      throw new Error(`Task ${id} not found`);
    }

    const previousSnapshot: Task = { ...existing };
    const nextStarred = existing.is_starred === 1 ? 0 : 1;
    const optimistic: Task = {
      ...existing,
      is_starred: nextStarred,
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      tasksById: { ...state.tasksById, [id]: optimistic },
    }));

    try {
      const updated = nextStarred === 1
        ? await taskServiceAdapter.star(id)
        : await taskServiceAdapter.unstar(id);

      set((state) => ({
        tasksById: { ...state.tasksById, [id]: updated },
      }));
      return updated;
    } catch (err) {
      get().rollbackUpdate(id, previousSnapshot);
      throw err;
    }
  },

  deleteTask: async (id: string): Promise<boolean> => {
    const existing = get().tasksById[id];
    if (!existing) return false;

    const previousSnapshot: Task = { ...existing };

    // Optimistic soft delete: mark as trashed and remove from active map
    set((state) => {
      const next = { ...state.tasksById };
      delete next[id];
      return {
        tasksById: next,
        selectedTaskId: state.selectedTaskId === id ? null : state.selectedTaskId,
      };
    });

    try {
      const ok = await taskServiceAdapter.delete(id);
      return ok;
    } catch (err) {
      get().rollbackUpdate(id, previousSnapshot);
      throw err;
    }
  },

  restoreTask: async (id: string): Promise<Task> => {
    const restored = await taskServiceAdapter.restore(id);
    set((state) => ({
      tasksById: { ...state.tasksById, [restored.id]: restored },
    }));
    return restored;
  },

  duplicateTask: async (id: string): Promise<Task> => {
    const duplicated = await taskServiceAdapter.duplicate(id);
    set((state) => ({
      tasksById: { ...state.tasksById, [duplicated.id]: duplicated },
    }));
    return duplicated;
  },

  makeSubtask: async (id: string, parentId: string): Promise<Task> => {
    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: { ...state.tasksById[id], parent_task_id: parentId },
        },
      };
    });

    try {
      const updated = await taskServiceAdapter.makeSubtask(id, parentId);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: updated },
      }));
      return updated;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  promoteSubtask: async (id: string): Promise<Task> => {
    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: { ...state.tasksById[id], parent_task_id: null },
        },
      };
    });

    try {
      const updated = await taskServiceAdapter.promoteSubtask(id);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: updated },
      }));
      return updated;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  reorderTask: async (id: string, sortOrder: number): Promise<Task> => {
    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: { ...state.tasksById[id], sort_order: sortOrder },
        },
      };
    });

    try {
      const updated = await taskServiceAdapter.reorder(id, sortOrder);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: updated },
      }));
      return updated;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  moveTask: async (id, { parentId, sortOrder }) => {
    const existing = get().tasksById[id];
    if (!existing) throw new Error(`moveTask: unknown task ${id}`);
    const previousSnapshot = { ...existing };

    // undefined means "leave the parent alone".
    const currentParentId = existing.parent_task_id ?? null;
    const newParent: string | null | undefined =
      parentId !== currentParentId ? parentId : undefined;

    // One synchronous optimistic write: parent and position change in the same render, so the
    // row jumps once, straight to its final slot.
    set((state) => ({
      tasksById: {
        ...state.tasksById,
        [id]: {
          ...state.tasksById[id],
          ...(newParent !== undefined ? { parent_task_id: newParent } : {}),
          sort_order: sortOrder,
        },
      },
    }));

    pendingMoves += 1;
    try {
      // The intermediate response is intentionally NOT written to the store: it still carries
      // the old sort_order and would flash the row back for a frame.
      if (newParent === null) {
        await taskServiceAdapter.promoteSubtask(id);
      } else if (newParent !== undefined) {
        await taskServiceAdapter.makeSubtask(id, newParent);
      }
      const persisted = await taskServiceAdapter.reorder(id, sortOrder);
      set((state) => ({ tasksById: { ...state.tasksById, [id]: persisted } }));
      return persisted;
    } catch (err) {
      get().rollbackUpdate(id, previousSnapshot);
      throw err;
    } finally {
      pendingMoves -= 1;
      if (pendingMoves === 0 && reloadAfterMoves) {
        reloadAfterMoves = false;
        void get().loadTasks();
      }
    }
  },

  scheduleTask: async (id: string, startMin: number, durationMin: number): Promise<Task> => {
    // Only an added task can have a time, so one shown for its due date is added first
    const today = toISODateOnly();
    const task = get().tasksById[id];
    if (task && task.my_day_date !== today && isInMyDay(task, today, get().showDueTodayInMyDay)) {
      await get().updateTask({ id, my_day_date: today });
    }

    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: {
            ...state.tasksById[id],
            scheduled_start_min: startMin,
            scheduled_duration_min: durationMin,
            updated_at: new Date().toISOString(),
          },
        },
      };
    });

    try {
      const persisted = await taskServiceAdapter.setTimeBlock(id, startMin, durationMin);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: persisted },
      }));
      return persisted;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  updateTimeBlock: async (id: string, startMin: number, durationMin: number): Promise<Task> => {
    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: {
            ...state.tasksById[id],
            scheduled_start_min: startMin,
            scheduled_duration_min: durationMin,
            updated_at: new Date().toISOString(),
          },
        },
      };
    });

    try {
      const persisted = await taskServiceAdapter.setTimeBlock(id, startMin, durationMin);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: persisted },
      }));
      return persisted;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  unscheduleTask: async (id: string): Promise<Task> => {
    const existing = get().tasksById[id];
    const previousSnapshot = existing ? { ...existing } : null;

    set((state) => {
      if (!state.tasksById[id]) return state;
      return {
        tasksById: {
          ...state.tasksById,
          [id]: {
            ...state.tasksById[id],
            scheduled_start_min: null,
            scheduled_duration_min: null,
            updated_at: new Date().toISOString(),
          },
        },
      };
    });

    try {
      const persisted = await taskServiceAdapter.clearTimeBlock(id);
      set((state) => ({
        tasksById: { ...state.tasksById, [id]: persisted },
      }));
      return persisted;
    } catch (err) {
      if (previousSnapshot) {
        get().rollbackUpdate(id, previousSnapshot);
      }
      throw err;
    }
  },

  rollOverToToday: async (ids: string[], today?: string): Promise<Task[]> => {
    const targetDate = today ?? toISODateOnly();
    const previousSnapshots: Record<string, Task> = {};
    for (const id of ids) {
      if (get().tasksById[id]) {
        previousSnapshots[id] = { ...get().tasksById[id] };
      }
    }

    set((state) => {
      const next = { ...state.tasksById };
      for (const id of ids) {
        if (next[id]) {
          next[id] = {
            ...next[id],
            my_day_date: targetDate,
            scheduled_start_min: null,
            scheduled_duration_min: null,
            updated_at: new Date().toISOString(),
          };
        }
      }
      return { tasksById: next };
    });

    try {
      const persistedTasks = await taskServiceAdapter.rolloverToToday(ids, targetDate);
      set((state) => {
        const next = { ...state.tasksById };
        for (const t of persistedTasks) {
          next[t.id] = t;
        }
        return { tasksById: next };
      });
      return persistedTasks;
    } catch (err) {
      set((state) => ({
        tasksById: {
          ...state.tasksById,
          ...previousSnapshots,
        },
      }));
      throw err;
    }
  },

  setBucket: async (taskId: string, bucket: 'anytime' | 'someday' | null): Promise<Task> => {
    const currentTasksById = get().tasksById;
    const existing = currentTasksById[taskId];
    if (!existing) throw new Error(`Task ${taskId} not found`);

    const previousSnapshots: Record<string, Task> = {
      [taskId]: { ...existing },
    };

    const optimistic: Task = {
      ...existing,
      bucket,
      due_date: bucket ? null : existing.due_date,
      due_time: bucket ? null : existing.due_time,
      updated_at: new Date().toISOString(),
    };

    const nextTasksById = {
      ...currentTasksById,
      [taskId]: optimistic,
    };

    const descendantIds = getDescendantTaskIds(taskId, currentTasksById);
    for (const descId of descendantIds) {
      const sub = currentTasksById[descId];
      if (sub) {
        previousSnapshots[descId] = { ...sub };
        const hadOverride = Boolean(sub.bucket && sub.bucket !== existing.bucket);
        if (!hadOverride) {
          nextTasksById[descId] = {
            ...sub,
            bucket,
            due_date: bucket ? null : sub.due_date,
            due_time: bucket ? null : sub.due_time,
            updated_at: new Date().toISOString(),
          };
        }
      }
    }

    set({ tasksById: nextTasksById });

    try {
      const res = await taskServiceAdapter.setBucket({ taskId, bucket });
      const returnedTask = res?.task ?? optimistic;
      set((state) => ({
        tasksById: { ...state.tasksById, [taskId]: returnedTask },
      }));
      useCountsStore.getState().loadCounts();
      return returnedTask;
    } catch (err) {
      set((state) => ({
        tasksById: { ...state.tasksById, ...previousSnapshots },
      }));
      throw err;
    }
  },

  setDate: async (payload: { taskId: string; dueDate: string | null; dueTime?: string | null; allDay?: boolean; recurrenceRule?: string | null }): Promise<Task> => {
    const currentTasksById = get().tasksById;
    const existing = currentTasksById[payload.taskId];
    if (!existing) throw new Error(`Task ${payload.taskId} not found`);

    const previousSnapshots: Record<string, Task> = {
      [payload.taskId]: { ...existing },
    };

    const optimistic: Task = {
      ...existing,
      due_date: payload.dueDate ?? null,
      due_time: payload.dueTime ?? null,
      // As the date service decides it, so a moved task does not sit in the wrong place for a moment
      all_day: (payload.allDay ?? !payload.dueTime) ? 1 : 0,
      bucket: payload.dueDate ? null : existing.bucket,
      updated_at: new Date().toISOString(),
    };

    const nextTasksById = {
      ...currentTasksById,
      [payload.taskId]: optimistic,
    };

    const descendantIds = getDescendantTaskIds(payload.taskId, currentTasksById);
    for (const descId of descendantIds) {
      const sub = currentTasksById[descId];
      if (sub) {
        previousSnapshots[descId] = { ...sub };
        const hadOverride = Boolean(sub.due_date && sub.due_date !== existing.due_date);
        if (!hadOverride) {
          nextTasksById[descId] = {
            ...sub,
            due_date: payload.dueDate ?? null,
            due_time: payload.dueTime ?? null,
            all_day: payload.allDay ? 1 : 0,
            bucket: payload.dueDate ? null : sub.bucket,
            updated_at: new Date().toISOString(),
          };
        }
      }
    }

    set({ tasksById: nextTasksById });

    try {
      const res = await taskServiceAdapter.setDate(payload);
      const returnedTask = res?.task ?? optimistic;
      set((state) => ({
        tasksById: { ...state.tasksById, [payload.taskId]: returnedTask },
      }));
      useCountsStore.getState().loadCounts();
      return returnedTask;
    } catch (err) {
      set((state) => ({
        tasksById: { ...state.tasksById, ...previousSnapshots },
      }));
      throw err;
    }
  },



  setWaiting: async (payload: { taskId: string; waitingOn: string; followUpDate?: string | null }): Promise<Task> => {
    const existing = get().tasksById[payload.taskId];
    if (!existing) throw new Error(`Task ${payload.taskId} not found`);
    const previousSnapshot: Task = { ...existing };
    const optimistic: Task = {
      ...existing,
      waiting_on: payload.waitingOn,
      waiting_since: existing.waiting_since ?? new Date().toISOString(),
      follow_up_date: payload.followUpDate ?? null,
      updated_at: new Date().toISOString(),
    };
    set((state) => ({
      tasksById: { ...state.tasksById, [payload.taskId]: optimistic },
    }));
    try {
      const res = await taskServiceAdapter.setWaiting(payload);
      set((state) => ({
        tasksById: { ...state.tasksById, [payload.taskId]: res.task },
      }));
      useCountsStore.getState().loadCounts();
      return res.task;
    } catch (err) {
      get().rollbackUpdate(payload.taskId, previousSnapshot);
      throw err;
    }
  },

  clearWaiting: async (taskId: string): Promise<Task> => {
    const existing = get().tasksById[taskId];
    if (!existing) throw new Error(`Task ${taskId} not found`);
    const previousSnapshot: Task = { ...existing };
    const optimistic: Task = {
      ...existing,
      waiting_on: null,
      waiting_since: null,
      follow_up_date: null,
      follow_up_notified_on: null,
      updated_at: new Date().toISOString(),
    };
    set((state) => ({
      tasksById: { ...state.tasksById, [taskId]: optimistic },
    }));
    try {
      const res = await taskServiceAdapter.clearWaiting(taskId);
      set((state) => ({
        tasksById: { ...state.tasksById, [taskId]: res.task },
      }));
      useCountsStore.getState().loadCounts();
      return res.task;
    } catch (err) {
      get().rollbackUpdate(taskId, previousSnapshot);
      throw err;
    }
  },

  restoreSchedulingState: async (taskId: string, state: any): Promise<Task> => {
    const existing = get().tasksById[taskId];
    if (!existing) throw new Error(`Task ${taskId} not found`);
    const previousSnapshot: Task = { ...existing };
    try {
      const res = await taskServiceAdapter.restoreSchedulingState(taskId, state);
      set((s) => ({
        tasksById: { ...s.tasksById, [taskId]: res.task },
      }));
      useCountsStore.getState().loadCounts();
      return res.task;
    } catch (err) {
      get().rollbackUpdate(taskId, previousSnapshot);
      throw err;
    }
  },

  rollbackUpdate: (id: string, previousState: Task | null) => {
    set((state) => {
      const next = { ...state.tasksById };
      if (previousState) {
        next[id] = previousState;
      } else {
        delete next[id];
      }
      return { tasksById: next };
    });
  },
}));

// Derived Selectors (PERFORMANCE.md §12)
export function useTask(id: string): Task | undefined {
  return useTaskStore((state) => state.tasksById[id]);
}

export function useTasksByList(listId: string): Task[] {
  return useTaskStore((state) => {
    const tasks = shownTasks(state.tasksById);
    if (listId === 'list_inbox') {
      return tasks
        .filter(
          (t) =>
            !t.area_id &&
            !t.project_id &&
            !t.parent_task_id &&
            !t.due_date &&
            !t.bucket &&
            !t.waiting_since &&
            t.is_completed === 0 &&
            t.is_trashed === 0
        )
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    if (listId === 'smart_anytime') {
      return tasks
        .filter((t) => t.bucket === 'anytime' && t.is_completed === 0 && t.is_trashed === 0)
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    if (listId === 'smart_someday') {
      return tasks
        .filter((t) => t.bucket === 'someday' && t.is_completed === 0 && t.is_trashed === 0)
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    if (listId === 'smart_waiting_for') {
      return tasks
        .filter((t) => t.waiting_since !== null && t.is_completed === 0 && t.is_trashed === 0)
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    return tasks
      .filter((t) => (t.list_id === listId || t.project_id === listId) && t.is_trashed === 0 && t.parent_task_id === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useTasksByArea(areaId: string): Task[] {
  return useTaskStore((state) => {
    const tasks = shownTasks(state.tasksById);
    return tasks
      .filter((t) => t.area_id === areaId && !t.project_id && t.is_trashed === 0 && t.parent_task_id === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useInboxTasks(): Task[] {
  return useTaskStore((state) => {
    const tasks = shownTasks(state.tasksById);
    return tasks
      .filter(
        (t) =>
          !t.area_id &&
          !t.project_id &&
          !t.parent_task_id &&
          !t.due_date &&
          !t.bucket &&
          !t.waiting_since &&
          t.is_completed === 0 &&
          t.is_trashed === 0
      )
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useAnytimeTasks(): Task[] {
  return useTaskStore((state) => {
    return shownTasks(state.tasksById)
      .filter((t) => t.bucket === 'anytime' && t.is_completed === 0 && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useSomedayTasks(): Task[] {
  return useTaskStore((state) => {
    return shownTasks(state.tasksById)
      .filter((t) => t.bucket === 'someday' && t.is_completed === 0 && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useWaitingForTasks(): Task[] {
  return useTaskStore((state) => {
    return shownTasks(state.tasksById)
      .filter((t) => t.waiting_since !== null && t.is_completed === 0 && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useMyDay(): Task[] {
  return useTaskStore((state) => {
    const today = toISODateOnly();
    return shownTasks(state.tasksById)
      .filter((t) => isInMyDay(t, today, state.showDueTodayInMyDay) && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useImportant(): Task[] {
  return useTaskStore((state) => {
    return shownTasks(state.tasksById)
      .filter((t) => t.is_starred === 1 && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function usePlanned(): Task[] {
  return useTaskStore((state) => {
    return Object.values(state.tasksById)
      .filter((t) => t.due_date !== null && t.is_trashed === 0)
      .sort((a, b) => {
        if (a.due_date && b.due_date) {
          return a.due_date.localeCompare(b.due_date);
        }
        return a.sort_order - b.sort_order;
      });
  });
}

export function useSubtasks(parentId: string): Task[] {
  return useTaskStore((state) => {
    return Object.values(state.tasksById)
      .filter((t) => t.parent_task_id === parentId && t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function selectCompletedTasks(
  state: { tasksById: Record<string, Task>; showDueTodayInMyDay?: boolean },
  containerId?: string
): Task[] {
  const today = toISODateOnly();
  return Object.values(state.tasksById)
    .filter((t) => {
      if (t.is_trashed === 1 || t.is_completed === 0) return false;
      if (
        containerId &&
        containerId !== 'smart_all' &&
        containerId !== 'smart_all_tasks' &&
        containerId !== 'smart_completed'
      ) {
        if (containerId === 'smart_my_day') {
          return isInMyDay(t, today, state.showDueTodayInMyDay);
        }
        if (containerId === 'smart_important') {
          return t.is_starred === 1;
        }
        if (containerId === 'smart_planned') {
          return t.due_date !== null;
        }
        if (containerId === 'smart_anytime') {
          return t.bucket === 'anytime';
        }
        if (containerId === 'smart_someday') {
          return t.bucket === 'someday';
        }
        if (containerId === 'smart_waiting_for') {
          return t.waiting_since !== null || Boolean(t.waiting_on);
        }
        if (containerId.startsWith('project:')) {
          return t.project_id === containerId.slice(8);
        }
        if (containerId.startsWith('area:')) {
          return t.area_id === containerId.slice(5) && !t.project_id;
        }
        if (containerId === 'list_inbox') {
          return !t.area_id && !t.project_id;
        }
        return t.list_id === containerId || t.project_id === containerId;
      }
      return true;
    })
    .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
}

export function useCompletedTasks(containerId?: string): Task[] {
  return useTaskStore((state) => selectCompletedTasks(state, containerId));
}

export function useAllActiveTasks(): Task[] {
  return useTaskStore((state) => {
    return shownTasks(state.tasksById)
      .filter((t) => t.is_trashed === 0 && t.parent_task_id === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useScheduledTasks(): Task[] {
  return useTaskStore((state) => {
    const today = toISODateOnly();
    return Object.values(state.tasksById)
      .filter(
        (t) =>
          t.my_day_date === today &&
          t.is_trashed === 0 &&
          t.scheduled_start_min !== null &&
          t.scheduled_duration_min !== null
      )
      .sort((a, b) => (a.scheduled_start_min ?? 0) - (b.scheduled_start_min ?? 0));
  });
}

export function usePlannedMinutes(): number {
  return useTaskStore((state) => {
    const today = toISODateOnly();
    return Object.values(state.tasksById)
      .filter(
        (t) =>
          t.my_day_date === today &&
          t.is_trashed === 0 &&
          t.scheduled_start_min !== null &&
          t.scheduled_duration_min !== null
      )
      .reduce((acc, t) => acc + (t.scheduled_duration_min ?? 0), 0);
  });
}

/** Today's open tasks that still need a time. Subtasks cannot be given one. */
const isUnplaced = (t: Task, today: string, showDueToday: boolean): boolean =>
  isInMyDay(t, today, showDueToday) &&
  t.is_trashed === 0 &&
  t.is_completed === 0 &&
  !t.parent_task_id &&
  t.scheduled_start_min === null;

export function useUnplacedTasks(): Task[] {
  return useTaskStore((state) => {
    const today = toISODateOnly();
    return shownTasks(state.tasksById)
      .filter((t) => isUnplaced(t, today, state.showDueTodayInMyDay))
      .sort((a, b) => a.sort_order - b.sort_order);
  });
}

export function useUnplacedCount(): number {
  return useTaskStore((state) => {
    const today = toISODateOnly();
    return shownTasks(state.tasksById).filter((t) => isUnplaced(t, today, state.showDueTodayInMyDay))
      .length;
  });
}


/**
 * A task moved to another day passes the day down to its subtasks. Call this before the move; the call it
 * returns, made once the task itself is put back, gives the subtasks their own days and times again.
 */
export function keepSubtaskDates(taskId: string): () => Promise<void> {
  const { tasksById } = useTaskStore.getState();
  const before = getDescendantTaskIds(taskId, tasksById).map((id) => tasksById[id]);
  return async () => {
    for (const { id, due_date, due_time, all_day } of before) {
      const { tasksById: now, updateTask } = useTaskStore.getState();
      const sub = now[id];
      if (!sub || (sub.due_date === due_date && sub.due_time === due_time && sub.all_day === all_day)) continue;
      await updateTask({ id, due_date, due_time, all_day });
    }
  };
}

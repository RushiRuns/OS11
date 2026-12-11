import { create } from 'zustand';

const STORAGE_KEY = 'os11:collapsed-tasks';

function savedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

interface CollapsedTasksState {
  /** Tasks whose subtasks are folded away, on every screen that shows them */
  collapsedIds: Set<string>;
  toggle: (taskId: string) => void;
}

export const useCollapsedTasksStore = create<CollapsedTasksState>((set) => ({
  collapsedIds: savedIds(),
  toggle: (taskId) =>
    set((state) => {
      const next = new Set(state.collapsedIds);
      if (!next.delete(taskId)) next.add(taskId);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // Without storage the choice still holds until the app closes
      }
      return { collapsedIds: next };
    }),
}));

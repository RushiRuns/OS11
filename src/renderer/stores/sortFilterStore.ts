import { create } from 'zustand';
import type { TaskFilterConfig } from '../hooks/useFilteredTasks.js';

interface SortFilterState {
  /** The sort and filter of each list, kept while the app is open */
  byList: Record<string, TaskFilterConfig>;
  setConfig: (listId: string, config: TaskFilterConfig) => void;
}

export const useSortFilterStore = create<SortFilterState>((set) => ({
  byList: {},
  setConfig: (listId, config) => set((state) => ({ byList: { ...state.byList, [listId]: config } })),
}));

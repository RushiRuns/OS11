import { useCallback, useMemo } from 'react';
import { useSortFilterStore } from '../stores/sortFilterStore.js';
import { useTagStore } from '../stores/tagStore.js';
import { useTaggedTaskIds } from './useTaggedTaskIds.js';
import { DEFAULT_FILTER_CONFIG, type FilterLookups, type TaskFilterConfig } from './useFilteredTasks.js';

/** The sort and filter of one screen, and what its tag filter has to look up */
export function useViewSortFilter(viewId: string): {
  config: TaskFilterConfig;
  setConfig: (config: TaskFilterConfig) => void;
  lookups: FilterLookups;
} {
  const config = useSortFilterStore((s) => s.byList[viewId] ?? DEFAULT_FILTER_CONFIG);
  const setListConfig = useSortFilterStore((s) => s.setConfig);
  const setConfig = useCallback(
    (next: TaskFilterConfig) => setListConfig(viewId, next),
    [viewId, setListConfig]
  );

  const taskTagsByTaskId = useTagStore((s) => s.taskTagsByTaskId);
  const taggedIds = useTaggedTaskIds(config.tagIds);
  // Handed over only while the tag filter is on, so reading a row's tags does not re-filter the list
  const tagsRead = config.tagIds?.length ? taskTagsByTaskId : undefined;
  const lookups = useMemo(() => ({ taskTagsByTaskId: tagsRead, taggedIds }), [tagsRead, taggedIds]);

  return { config, setConfig, lookups };
}

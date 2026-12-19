import { useEffect, useState } from 'react';
import type { Task } from '@shared/types/task.js';
import { IPC } from '@shared/ipc-channels.js';
import { ipc } from '../services/ipc.js';

/**
 * Every task carrying one of the given tags. Rows read their own tags only once they are on
 * screen, so a tag filter cannot rely on those alone.
 */
export function useTaggedTaskIds(tagIds: string[] | undefined): ReadonlySet<string> | undefined {
  const [found, setFound] = useState<ReadonlySet<string>>();
  const key = tagIds?.join(',') ?? '';

  useEffect(() => {
    if (!key) return;
    let stale = false;
    Promise.all(key.split(',').map((id) => ipc.invoke<Task[]>(IPC.TAGS.GET_TASKS_FOR_TAG, id)))
      .then((lists) => {
        if (!stale) setFound(new Set(lists.flat().map((task) => task.id)));
      })
      .catch((err) => console.error('Failed to read tagged tasks:', err));
    return () => {
      stale = true;
    };
  }, [key]);

  return key ? found : undefined;
}

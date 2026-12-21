import { IPC } from '@shared/ipc-channels.js';
import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import { ipc } from '../../../services/ipc.js';
import { useAreaStore } from '../../../stores/areaStore.js';
import { useProjectStore } from '../../../stores/projectStore.js';
import { useTagStore } from '../../../stores/tagStore.js';
import { useTaskStore } from '../../../stores/taskStore.js';
import { addTypedTags, buildCreatorPayload } from '../../tasks/InlineTaskCreator.js';
import { applyTypedWords, type WordsResult } from '../../tasks/creatorWords.js';
import { quickAddSlot, timeOf, type Slot } from './weekLayout.js';

/**
 * Adds the task typed into an empty slot, reading its words as the "New task" box does.
 * `onReady` is called in the same moment the task appears, to take the typing box away.
 */
export async function addTaskAtSlot(
  slot: Slot,
  typed: string,
  today: string,
  onReady: () => void
): Promise<void> {
  const base = buildCreatorPayload({ title: typed, notes: '', dueDate: slot.date });
  let words: WordsResult | null = null;
  let when = slot;

  // If reading the words fails, the task is saved as typed
  try {
    const parsed = await ipc.invoke<ParsedQuickAddResult>(IPC.NLP.PARSE, typed);
    if (parsed) {
      words = applyTypedWords(
        base,
        { ...parsed, dueDate: null, dueTime: null },
        {
          areas: Object.values(useAreaStore.getState().areasById),
          projects: Object.values(useProjectStore.getState().projectsById),
          tags: Object.values(useTagStore.getState().tagsById),
          defaultDate: slot.date,
          chosenDate: slot.date,
        }
      );
      when = quickAddSlot(slot, parsed, typed, today);
    }
  } catch {
    words = null;
  }

  const payload = words?.payload ?? base;
  // A typed "someday" has already taken the date away
  if (payload.due_date) {
    payload.due_date = when.date;
    payload.due_time = when.start === null ? null : timeOf(when.start);
    payload.all_day = when.start === null;
  }

  onReady();
  try {
    const created = await useTaskStore.getState().createTask(payload);
    if (words) await addTypedTags(created.id, words.tags);
  } catch (err) {
    console.error('[PlannedWeek] Failed to create task:', err);
  }
}

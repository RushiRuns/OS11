import type { ImportTaskDraft } from '@shared/utils/import-text-reader.js';
import type { CreateTaskPayload } from '@shared/types/task.js';

export type ImportDestination =
  | { kind: 'inbox' }
  | { kind: 'area'; id: string }
  | { kind: 'project'; id: string };

/** Where a task is filed, the same way the app files a task typed into that place. */
export function destinationFields(
  destination: ImportDestination
): Pick<CreateTaskPayload, 'list_id' | 'project_id' | 'area_id'> {
  if (destination.kind === 'area') {
    return { project_id: null, area_id: destination.id };
  }
  if (destination.kind === 'project') {
    return { list_id: destination.id, project_id: destination.id, area_id: null };
  }
  return { list_id: 'list_inbox', project_id: null, area_id: null };
}

export interface SaveDeps {
  createTask: (payload: CreateTaskPayload) => Promise<{ id: string }>;
  createTag: (name: string) => Promise<{ id: string }>;
  addTagToTask: (taskId: string, tagId: string) => Promise<void>;
  /** Existing tags, in any letter case */
  existingTags: { id: string; name: string }[];
}

export interface SaveSelection {
  /** Reader line numbers of the tasks and subtasks the user left ticked */
  ticked: Set<number>;
  /** Reader line numbers saved by an earlier try, with the id each one got */
  alreadySaved: Map<number, string>;
}

export interface SaveResult {
  /** Tasks and subtasks saved during this call */
  saved: { line: number; id: string }[];
  /** Set when it stopped early */
  failure: { line: number; message: string } | null;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Saves the ticked tasks one at a time, in the order pasted. Stops at the first error and says
 * where. Never throws.
 */
export async function saveImportDrafts(
  drafts: ImportTaskDraft[],
  destination: ImportDestination,
  selection: SaveSelection,
  deps: SaveDeps,
  now: number
): Promise<SaveResult> {
  const saved: { line: number; id: string }[] = [];
  const tagIds = new Map<string, string>();
  for (const tag of deps.existingTags) {
    const key = tag.name.toLowerCase();
    if (!tagIds.has(key)) tagIds.set(key, tag.id);
  }
  const filing = destinationFields(destination);

  const saveOne = async (draft: ImportTaskDraft, parentId: string | null): Promise<string> => {
    const payload: CreateTaskPayload = {
      title: draft.title,
      notes: draft.note,
      priority: draft.priority,
      due_date: draft.dueDate,
      sort_order: now + saved.length,
      ...filing,
    };
    if (parentId) payload.parent_task_id = parentId;

    const created = await deps.createTask(payload);
    saved.push({ line: draft.line, id: created.id });

    for (const name of draft.tagNames) {
      const key = name.toLowerCase();
      let tagId = tagIds.get(key);
      if (!tagId) {
        tagId = (await deps.createTag(name)).id;
        tagIds.set(key, tagId);
      }
      await deps.addTagToTask(created.id, tagId);
    }
    return created.id;
  };

  const wanted = (line: number): boolean =>
    selection.ticked.has(line) && !selection.alreadySaved.has(line);

  let failingLine = 0;
  try {
    for (const draft of drafts) {
      let parentId: string | null = selection.alreadySaved.get(draft.line) ?? null;
      if (wanted(draft.line)) {
        failingLine = draft.line;
        parentId = await saveOne(draft, null);
      }
      for (const sub of draft.subtasks) {
        if (!wanted(sub.line)) continue;
        failingLine = sub.line;
        await saveOne(sub, parentId);
      }
    }
  } catch (err) {
    return { saved, failure: { line: failingLine, message: messageOf(err) } };
  }
  return { saved, failure: null };
}

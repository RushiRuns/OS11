import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import type { CreateTaskPayload } from '@shared/types/task.js';

/** Index of the ":" that opens the notes field, or -1. A colon after a digit is part of a time. */
export function findNotesColon(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ':' && !(i > 0 && text[i - 1] >= '0' && text[i - 1] <= '9')) {
      return i;
    }
  }
  return -1;
}

export interface WordsContext {
  areas: { id: string; name: string }[];
  projects: { id: string; name: string; area_id?: string | null }[];
  tags: { id: string; name: string }[];
  /** The date the view starts with (`defaultDueDate`), or null */
  defaultDate: string | null;
  /** The date now in the box (the picker's choice or the default) */
  chosenDate: string | null;
}

export interface WordsResult {
  payload: CreateTaskPayload;
  /** Typed tags: `id` is set for an existing tag, null for one to create */
  tags: { name: string; id: string | null }[];
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** `base` is what `buildCreatorPayload` returned. Applies the typed words to it. */
export function applyTypedWords(
  base: CreateTaskPayload,
  parsed: ParsedQuickAddResult,
  context: WordsContext
): WordsResult {
  const payload: CreateTaskPayload = { ...base };
  let title = parsed.cleanTitle || base.title;

  // Area and project: a match replaces the view's place; a name that matches nothing goes back in the title.
  const project = parsed.projectName
    ? context.projects.find((p) => sameName(p.name, parsed.projectName as string))
    : undefined;
  const area = parsed.areaName
    ? context.areas.find((a) => sameName(a.name, parsed.areaName as string))
    : undefined;
  if (parsed.areaName && !area) title = `${title} @${parsed.areaName}`;
  if (parsed.projectName && !project) title = `${title} /${parsed.projectName}`;
  payload.title = title;

  if (project) {
    payload.project_id = project.id;
    payload.list_id = project.id;
    payload.area_id = project.area_id ?? area?.id ?? null;
  } else if (area) {
    payload.area_id = area.id;
    // A task in a project keeps that project's list; otherwise the area is its only place.
    if (!payload.project_id) payload.list_id = undefined;
  }

  // Date and time: the picker's choice wins over a typed date; a typed date wins over the view's default.
  const pickedWithButton = context.chosenDate !== context.defaultDate;
  if (!pickedWithButton && parsed.dueDate) {
    payload.due_date = parsed.dueDate;
    if (parsed.dueTime) {
      payload.due_time = parsed.dueTime;
      payload.all_day = 0;
    }
  }

  if (parsed.priority > 0) payload.priority = parsed.priority;
  if (parsed.recurrenceRule) payload.recurrence_rule = parsed.recurrenceRule;

  // A task has a date or a bucket, never both.
  if (parsed.bucket) {
    payload.bucket = parsed.bucket;
    payload.due_date = null;
    delete payload.due_time;
    delete payload.all_day;
    delete payload.recurrence_rule;
  } else if (payload.due_date && payload.bucket) {
    payload.bucket = null;
  }

  // Tags: once each, ignoring letter case.
  const tags: WordsResult['tags'] = [];
  for (const name of parsed.tagNames) {
    if (tags.some((t) => sameName(t.name, name))) continue;
    const existing = context.tags.find((t) => sameName(t.name, name));
    tags.push({ name, id: existing?.id ?? null });
  }

  return { payload, tags };
}

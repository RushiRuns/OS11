import { describe, it, expect } from 'vitest';
import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import type { CreateTaskPayload } from '@shared/types/task.js';
import { applyTypedWords, findNotesColon, type WordsContext } from './creatorWords.js';

function parsed(over: Partial<ParsedQuickAddResult> = {}): ParsedQuickAddResult {
  return {
    title: 'Call Sam',
    cleanTitle: 'Call Sam',
    dueDate: null,
    dueTime: null,
    allDay: true,
    priority: 0,
    tagNames: [],
    listName: null,
    areaName: null,
    projectName: null,
    pomodoroRequested: false,
    recurrenceRule: null,
    bucket: null,
    ...over,
  };
}

const base: CreateTaskPayload = {
  title: 'Call Sam tomorrow',
  notes: null,
  project_id: null,
  area_id: null,
  list_id: 'list_inbox',
  bucket: null,
  due_date: null,
};

function context(over: Partial<WordsContext> = {}): WordsContext {
  return {
    areas: [{ id: 'area-1', name: 'Health' }],
    projects: [{ id: 'proj-1', name: 'OS11', area_id: 'area-2' }],
    tags: [{ id: 'tag-1', name: 'Work' }],
    defaultDate: null,
    chosenDate: null,
    ...over,
  };
}

describe('natural language in the New task box', () => {
  it('finds the colon that opens notes, but not the one in a time', () => {
    expect(findNotesColon('Call at 5:30pm')).toBe(-1);
    expect(findNotesColon('Buy milk: 2L')).toBe(8);
    expect(findNotesColon('a: b 5:30')).toBe(1);
    expect(findNotesColon('')).toBe(-1);
  });

  it('uses the clean title and changes nothing else for a plain task', () => {
    const { payload, tags } = applyTypedWords(base, parsed(), context());
    expect(payload).toEqual({ ...base, title: 'Call Sam' });
    expect(tags).toEqual([]);
  });

  it('uses a typed date when the view has no default date', () => {
    const { payload } = applyTypedWords(base, parsed({ dueDate: '2026-12-19' }), context());
    expect(payload.due_date).toBe('2026-12-19');
  });

  it('lets a typed date win over the view default date', () => {
    const { payload } = applyTypedWords(
      { ...base, due_date: '2026-12-20' },
      parsed({ dueDate: '2026-12-19' }),
      context({ defaultDate: '2026-12-20', chosenDate: '2026-12-20' })
    );
    expect(payload.due_date).toBe('2026-12-19');
  });

  it('keeps a date chosen with the date button', () => {
    const { payload } = applyTypedWords(
      { ...base, due_date: '2026-12-24' },
      parsed({ dueDate: '2026-12-19', dueTime: '17:00:00', allDay: false }),
      context({ defaultDate: null, chosenDate: '2026-12-24' })
    );
    expect(payload.due_date).toBe('2026-12-24');
    expect(payload.due_time).toBeUndefined();
    expect(payload.all_day).toBeUndefined();
  });

  it('sets the time and takes the task out of all-day for a typed time', () => {
    const { payload } = applyTypedWords(
      base,
      parsed({ dueDate: '2026-12-19', dueTime: '17:00:00', allDay: false }),
      context()
    );
    expect(payload.due_time).toBe('17:00:00');
    expect(payload.all_day).toBe(0);
  });

  it('carries over priority and repeat, and sends no priority for 0', () => {
    const typed = applyTypedWords(
      base,
      parsed({ priority: 3, recurrenceRule: 'RRULE:FREQ=WEEKLY;BYDAY=MO' }),
      context()
    ).payload;
    expect(typed.priority).toBe(3);
    expect(typed.recurrence_rule).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(applyTypedWords(base, parsed(), context()).payload.priority).toBeUndefined();
  });

  it('puts a task in Someday and clears its date for ~someday', () => {
    const { payload } = applyTypedWords(
      { ...base, due_date: '2026-12-20' },
      parsed({ bucket: 'someday' }),
      context({ defaultDate: '2026-12-20', chosenDate: '2026-12-20' })
    );
    expect(payload.bucket).toBe('someday');
    expect(payload.due_date).toBeNull();
  });

  it('takes the task out of Anytime when a date is typed', () => {
    const { payload } = applyTypedWords(
      { ...base, bucket: 'anytime' },
      parsed({ dueDate: '2026-12-19' }),
      context()
    );
    expect(payload.bucket).toBeNull();
    expect(payload.due_date).toBe('2026-12-19');
  });

  it('matches @health to the area Health, ignoring letter case', () => {
    const { payload } = applyTypedWords(base, parsed({ areaName: 'health' }), context());
    expect(payload.area_id).toBe('area-1');
  });

  it('matches /OS11 to the project and files the task there', () => {
    const { payload } = applyTypedWords(base, parsed({ projectName: 'os11' }), context());
    expect(payload.project_id).toBe('proj-1');
    expect(payload.list_id).toBe('proj-1');
    expect(payload.area_id).toBe('area-2');
  });

  it('puts a name that matches nothing back at the end of the title', () => {
    const { payload } = applyTypedWords(base, parsed({ areaName: 'Nowhere' }), context());
    expect(payload.title).toBe('Call Sam @Nowhere');
    expect(payload.area_id).toBeNull();
  });

  it('matches an existing tag ignoring case and marks a new one', () => {
    const { tags } = applyTypedWords(base, parsed({ tagNames: ['work', 'Errands'] }), context());
    expect(tags).toEqual([
      { name: 'work', id: 'tag-1' },
      { name: 'Errands', id: null },
    ]);
  });
});

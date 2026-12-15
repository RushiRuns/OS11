import { getDay, parseISO } from 'date-fns';
import { addDaysISO, isCalendarDate } from './date.js';

export interface ImportTaskDraft {
  /** 1-based line in the pasted text */
  line: number;
  title: string;
  note: string | null;
  /** 0 none, 1 low, 2 medium, 3 high, 4 critical */
  priority: number;
  /** As written, without the '#' */
  tagNames: string[];
  /** Local YYYY-MM-DD */
  dueDate: string | null;
  /** Only filled on top-level tasks; a subtask has an empty list */
  subtasks: ImportTaskDraft[];
}

export interface ImportWarning {
  line: number;
  message: string;
}

export interface ImportReadResult {
  tasks: ImportTaskDraft[];
  warnings: ImportWarning[];
}

const PRIORITIES: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const BULLET_LINE = /^([ \t]*)(?:[-*•]|\d+[.)])[ \t]+(.*)$/;
const EMPTY_BOX = /^\[ \][ \t]*/;
const NOTE_PAIR = /(^|\s):([^:]+?):(?=\s|$)/g;
const TAG_WORD = /^#[A-Za-z0-9_\-À-ſ]+$/;
const ISO_DATE_WORD = /^\d{4}-\d{2}-\d{2}$/;

/** Indent width of a line; a tab counts as two spaces. */
function indentWidth(indent: string): number {
  return indent.replace(/\t/g, '  ').length;
}

/** The date a `@word` means, or null when the word is not understood. */
function readDateWord(word: string, today: string): string | null {
  const lower = word.toLowerCase();
  if (lower === 'today') return today;
  if (lower === 'tomorrow') return addDaysISO(today, 1);
  if (lower in WEEKDAYS) {
    const todayWeekday = getDay(parseISO(today));
    const ahead = (WEEKDAYS[lower] - todayWeekday + 7) % 7 || 7;
    return addDaysISO(today, ahead);
  }
  if (ISO_DATE_WORD.test(word) && isCalendarDate(word)) return word;
  return null;
}

interface ReadLine {
  title: string;
  note: string | null;
  priority: number;
  tagNames: string[];
  dueDate: string | null;
}

/** Reads the notes, priority, tags and date out of one bullet's text. */
function readBody(body: string, today: string, line: number, warnings: ImportWarning[]): ReadLine {
  let text = body;
  let note: string | null = null;

  const pairs = Array.from(text.matchAll(NOTE_PAIR));
  if (pairs.length === 1) {
    const found = pairs[0];
    const noteText = found[2].trim();
    if (noteText) {
      note = noteText;
      text = text.slice(0, found.index) + found[1] + text.slice(found.index + found[0].length);
    }
  } else if (pairs.length > 1) {
    warnings.push({ line, message: 'More than one note' });
  }

  const words = text.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  // Words that were understood. They are removed from the title only if they are applied.
  const priorityHits: { word: string; value: number }[] = [];
  const dateHits: { word: string; value: string }[] = [];
  const tagNames: string[] = [];

  words.forEach((word) => {
    if (word.length > 1 && word.startsWith('!')) {
      const value = PRIORITIES[word.slice(1).toLowerCase()];
      if (value) {
        priorityHits.push({ word, value });
      } else {
        warnings.push({ line, message: `Priority "${word}" not understood` });
      }
      kept.push(word);
      return;
    }
    if (word.length > 1 && word.startsWith('@')) {
      const value = readDateWord(word.slice(1), today);
      if (value) {
        dateHits.push({ word, value });
      } else {
        warnings.push({ line, message: `Date "${word}" not understood` });
      }
      kept.push(word);
      return;
    }
    if (TAG_WORD.test(word)) {
      const name = word.slice(1);
      if (!tagNames.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
        tagNames.push(name);
      }
      return;
    }
    kept.push(word);
  });

  let priority = 0;
  if (priorityHits.length === 1) {
    priority = priorityHits[0].value;
  } else if (priorityHits.length > 1) {
    warnings.push({ line, message: 'More than one priority' });
  }

  let dueDate: string | null = null;
  if (dateHits.length === 1) {
    dueDate = dateHits[0].value;
  } else if (dateHits.length > 1) {
    warnings.push({ line, message: 'More than one date' });
  }

  // A priority or date word that was applied leaves the title; every other word stays.
  const applied = new Set<string>();
  if (priorityHits.length === 1) applied.add(priorityHits[0].word);
  if (dateHits.length === 1) applied.add(dateHits[0].word);
  const title = kept.filter((word) => !applied.has(word)).join(' ').trim();

  return { title, note, priority, tagNames, dueDate };
}

/**
 * Turns text written in the OS11 import format into tasks, with warnings.
 * Anything unclear is reported and left alone; nothing is guessed.
 * `today` is a local `YYYY-MM-DD` string.
 */
export function readImportText(text: string, today: string): ImportReadResult {
  const tasks: ImportTaskDraft[] = [];
  const warnings: ImportWarning[] = [];

  let parent: ImportTaskDraft | null = null;
  // Indent of the first subtask under the current task; deeper bullets are too deep.
  let subtaskIndent: number | null = null;

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = index + 1;
    if (!rawLine.trim()) return;

    const bullet = BULLET_LINE.exec(rawLine);
    if (!bullet) {
      warnings.push({ line, message: 'Not a bullet, skipped' });
      return;
    }

    const indent = indentWidth(bullet[1]);
    const body = bullet[2].replace(EMPTY_BOX, '');
    const read = readBody(body, today, line, warnings);

    if (!read.title) {
      warnings.push({ line, message: 'No title' });
      return;
    }

    const draft: ImportTaskDraft = { line, ...read, subtasks: [] };

    if (indent < 2) {
      tasks.push(draft);
      parent = draft;
      subtaskIndent = null;
      return;
    }

    if (!parent) {
      warnings.push({ line, message: 'Subtask has no task above it' });
      tasks.push(draft);
      parent = draft;
      subtaskIndent = null;
      return;
    }

    if (subtaskIndent === null) {
      subtaskIndent = indent;
    } else if (indent >= subtaskIndent + 2) {
      warnings.push({ line, message: 'Subtasks go one level deep' });
    }
    parent.subtasks.push(draft);
  });

  return { tasks, warnings };
}

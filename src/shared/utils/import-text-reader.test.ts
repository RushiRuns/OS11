import { describe, it, expect } from 'vitest';
import { readImportText } from './import-text-reader.js';
import { IMPORT_TEXT_RULES } from './import-text-rules.js';

// 2026-12-15 is a Tuesday.
const TODAY = '2026-12-15';
const read = (text: string) => readImportText(text, TODAY);

describe('readImportText: tasks', () => {
  it('reads a bullet as a task', () => {
    const { tasks, warnings } = read('- Buy milk');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('Buy milk');
    expect(tasks[0].line).toBe(1);
    expect(warnings).toEqual([]);
  });

  it('accepts every bullet style and an empty box', () => {
    for (const text of ['* a', '• a', '1. a', '2) a', '- [ ] a']) {
      const { tasks } = read(text);
      expect(tasks.map((t) => t.title)).toEqual(['a']);
    }
  });

  it('reads Windows line endings like normal ones', () => {
    const unix = read('- one\n- two');
    const windows = read('- one\r\n- two');
    expect(windows).toEqual(unix);
    expect(windows.tasks).toHaveLength(2);
  });

  it('skips empty lines without a warning', () => {
    const { tasks, warnings } = read('- one\n\n   \n- two');
    expect(tasks).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it('skips a line that is not a bullet, with a warning', () => {
    const { tasks, warnings } = read('hello');
    expect(tasks).toEqual([]);
    expect(warnings).toEqual([{ line: 1, message: 'Not a bullet, skipped' }]);
  });

  it('warns when nothing is left of the title', () => {
    const { tasks, warnings } = read('- !high #work');
    expect(tasks).toEqual([]);
    expect(warnings).toEqual([{ line: 1, message: 'No title' }]);
  });
});

describe('readImportText: notes', () => {
  it('reads text between two colons as the note', () => {
    const { tasks } = read('- Call bank :ask about fees:');
    expect(tasks[0].title).toBe('Call bank');
    expect(tasks[0].note).toBe('ask about fees');
  });

  it('does not read a single colon as a note', () => {
    const { tasks, warnings } = read('- Meeting: prep slides');
    expect(tasks[0].title).toBe('Meeting: prep slides');
    expect(tasks[0].note).toBeNull();
    expect(warnings).toEqual([]);
  });

  it('does not read a time as a note', () => {
    const { tasks } = read('- Lunch at 10:30');
    expect(tasks[0].title).toBe('Lunch at 10:30');
    expect(tasks[0].note).toBeNull();
  });

  it('warns and applies none when there are two notes', () => {
    const { tasks, warnings } = read('- x :one: :two:');
    expect(tasks[0].note).toBeNull();
    expect(warnings).toEqual([{ line: 1, message: 'More than one note' }]);
  });
});

describe('readImportText: priority', () => {
  it('reads a priority in any letter case', () => {
    expect(read('- Send report !HIGH').tasks[0].priority).toBe(3);
    expect(read('- x !low').tasks[0].priority).toBe(1);
    expect(read('- x !medium').tasks[0].priority).toBe(2);
    expect(read('- x !critical').tasks[0].priority).toBe(4);
    expect(read('- x').tasks[0].priority).toBe(0);
  });

  it('removes an applied priority from the title', () => {
    expect(read('- Send report !HIGH').tasks[0].title).toBe('Send report');
  });

  it('does not apply an unknown priority and keeps it in the title', () => {
    const { tasks, warnings } = read('- x !urgent');
    expect(tasks[0].priority).toBe(0);
    expect(tasks[0].title).toBe('x !urgent');
    expect(warnings).toEqual([{ line: 1, message: 'Priority "!urgent" not understood' }]);
  });

  it('applies none when there are two priorities', () => {
    const { tasks, warnings } = read('- x !low !high');
    expect(tasks[0].priority).toBe(0);
    expect(tasks[0].title).toBe('x !low !high');
    expect(warnings).toEqual([{ line: 1, message: 'More than one priority' }]);
  });
});

describe('readImportText: tags', () => {
  it('reads tags and removes them from the title', () => {
    const { tasks } = read('- x #work #deep-work');
    expect(tasks[0].tagNames).toEqual(['work', 'deep-work']);
    expect(tasks[0].title).toBe('x');
  });

  it('keeps a tag once, ignoring letter case', () => {
    const { tasks } = read('- x #Work #work');
    expect(tasks[0].tagNames).toEqual(['Work']);
  });
});

describe('readImportText: due dates', () => {
  it('reads today and tomorrow', () => {
    expect(read('- x @today').tasks[0].dueDate).toBe('2026-12-15');
    expect(read('- x @tomorrow').tasks[0].dueDate).toBe('2026-12-16');
  });

  it('reads a weekday as the next one, never today', () => {
    expect(read('- x @friday').tasks[0].dueDate).toBe('2026-12-18');
    expect(read('- x @fri').tasks[0].dueDate).toBe('2026-12-18');
    expect(read('- x @tuesday').tasks[0].dueDate).toBe('2026-12-22');
    expect(read('- x @monday').tasks[0].dueDate).toBe('2026-12-21');
  });

  it('reads an exact date and rejects an impossible one', () => {
    expect(read('- x @2026-12-20').tasks[0].dueDate).toBe('2026-12-20');
    const bad = read('- x @2026-02-30');
    expect(bad.tasks[0].dueDate).toBeNull();
    expect(bad.warnings).toEqual([{ line: 1, message: 'Date "@2026-02-30" not understood' }]);
  });

  it('does not guess a misspelt date', () => {
    const { tasks, warnings } = read('- x @tommorow');
    expect(tasks[0].dueDate).toBeNull();
    expect(tasks[0].title).toBe('x @tommorow');
    expect(warnings).toEqual([{ line: 1, message: 'Date "@tommorow" not understood' }]);
  });

  it('applies none when there are two dates', () => {
    const { tasks, warnings } = read('- x @today @tomorrow');
    expect(tasks[0].dueDate).toBeNull();
    expect(warnings).toEqual([{ line: 1, message: 'More than one date' }]);
  });
});

describe('readImportText: subtasks', () => {
  it('reads indented bullets as subtasks', () => {
    const { tasks, warnings } = read('- Plan trip\n  - Book flight\n  - Book hotel\n- Next');
    expect(tasks.map((t) => t.title)).toEqual(['Plan trip', 'Next']);
    expect(tasks[0].subtasks.map((s) => s.title)).toEqual(['Book flight', 'Book hotel']);
    expect(tasks[0].subtasks[0].subtasks).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('reads tab-indented bullets as subtasks', () => {
    const { tasks } = read('- Plan\n\t- Step');
    expect(tasks[0].subtasks.map((s) => s.title)).toEqual(['Step']);
  });

  it('keeps a bullet nested two levels deep as a subtask of the top task, with a warning', () => {
    const { tasks, warnings } = read('- Top\n  - Sub\n    - Deeper');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].subtasks.map((s) => s.title)).toEqual(['Sub', 'Deeper']);
    expect(warnings).toEqual([{ line: 3, message: 'Subtasks go one level deep' }]);
  });

  it('turns an indented first line into a task, with a warning', () => {
    const { tasks, warnings } = read('  - Lonely');
    expect(tasks.map((t) => t.title)).toEqual(['Lonely']);
    expect(warnings).toEqual([{ line: 1, message: 'Subtask has no task above it' }]);
  });

  it('reads details on subtasks too', () => {
    const { tasks } = read('- Top\n  - Sub !high @friday');
    expect(tasks[0].subtasks[0].priority).toBe(3);
    expect(tasks[0].subtasks[0].dueDate).toBe('2026-12-18');
  });
});

describe('readImportText: a full line', () => {
  it('fills every field', () => {
    const { tasks, warnings } = read(
      '- Send report !high #work @tomorrow :use the new template:\n  - Draft intro\n  - Add charts'
    );
    expect(warnings).toEqual([]);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      line: 1,
      title: 'Send report',
      note: 'use the new template',
      priority: 3,
      tagNames: ['work'],
      dueDate: '2026-12-16',
    });
    expect(tasks[0].subtasks.map((s) => s.title)).toEqual(['Draft intro', 'Add charts']);
  });
});

describe('IMPORT_TEXT_RULES', () => {
  it('is short and its example is read without warnings', () => {
    expect(IMPORT_TEXT_RULES.split('\n').length).toBeLessThanOrEqual(60);
    const start = IMPORT_TEXT_RULES.indexOf('- Send the report');
    const end = IMPORT_TEXT_RULES.indexOf('Output only');
    const example = IMPORT_TEXT_RULES.slice(start, end);
    const { tasks, warnings } = read(example);
    expect(warnings).toEqual([]);
    expect(tasks.map((t) => t.title)).toEqual(['Send the report', 'Call the bank', 'Buy milk']);
    expect(tasks[0].subtasks).toHaveLength(2);
  });
});

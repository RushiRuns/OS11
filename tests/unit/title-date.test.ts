import { describe, it, expect } from 'vitest';
import { readTypedDate } from '../../src/renderer/features/tasks/titleDate.js';

// A Wednesday
const now = new Date(2026, 10, 18, 9, 0);
const read = (title: string, old = 'Call the landlord') => readTypedDate(title, old, now);

describe('A date typed while editing a title', () => {
  it.each([
    ['Call the landlord tmrw 3pm', '2026-11-19', '15:00:00'],
    ['Call the landlord fri', '2026-11-20', null],
    ['Call the landlord in 3d', '2026-11-21', null],
    ['Call the landlord 15 nov', '2027-11-15', null],
    ['Call the landlord tomorrow', '2026-11-19', null],
    ['Call the landlord on friday', '2026-11-20', null],
    ['Call the landlord by friday', '2026-11-20', null],
    ['Call the landlord at 5pm', '2026-11-18', '17:00:00'],
  ])('reads "%s"', (title, dueDate, dueTime) => {
    expect(read(title)).toMatchObject({ title: 'Call the landlord', dueDate, dueTime });
  });

  it.each([
    ['words in the middle', 'Call about the friday review', 'Call the landlord'],
    ['words the title already had', 'Plan Friday', 'Plan Friday review'],
    ['a title that is only a date', 'friday', 'Call the landlord'],
    ['no date at all', 'Call the landlord again', 'Call the landlord'],
    ['"now"', 'Do it now', 'Do it'],
    ['a month alone', 'Plan the garden in may', 'Plan the garden'],
  ])('leaves %s alone', (_what, title, old) => {
    expect(read(title, old)).toBeNull();
  });
});

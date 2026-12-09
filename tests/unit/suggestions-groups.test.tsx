import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Task } from '../../src/shared/types/task.js';

const task = (id: string, title: string, fields: Partial<Task>): Task =>
  ({
    id,
    title,
    is_completed: 0,
    is_trashed: 0,
    my_day_date: null,
    due_date: null,
    due_time: null,
    priority: 0,
    bucket: null,
    waiting_since: null,
    follow_up_date: null,
    created_at: '2026-12-01T10:00:00.000Z',
    ...fields,
  }) as Task;

const many = Object.fromEntries(
  Array.from({ length: 24 }, (_, i) => [
    `m${i}`,
    task(`m${i}`, `Anytime ${i}`, { bucket: 'anytime' }),
  ])
);
const tasksById: Record<string, Task> = {
  a: task('a', 'Send the invoice', { due_date: '2026-12-07', priority: 3 }),
  b: task('b', 'Refund the flight', { waiting_since: '2026-12-01', follow_up_date: '2026-12-09' }),
  c: task('c', 'Learn the piano', { bucket: 'someday', due_date: '2026-12-01' }),
  ...many,
};

vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: () => ({ tasksById, updateTask: vi.fn() }),
}));
vi.mock('../../src/renderer/hooks/useToday.js', () => ({ useToday: () => '2026-12-09' }));

import {
  SuggestionsSidebar,
  describeWhen,
} from '../../src/renderer/features/lists/SuggestionsSidebar.js';

const html = renderToStaticMarkup(<SuggestionsSidebar onClose={vi.fn()} />);
const now = new Date(2026, 11, 9, 12, 0);

describe('Suggestion groups (plan 56)', () => {
  it('says how late a task is, or when it is due', () => {
    const when = (due_date: string) =>
      describeWhen(task('x', 'x', { due_date }), false, '2026-12-09', now);
    expect(when('2026-12-07')).toEqual({ text: '2 days ago', isLate: true });
    expect(when('2026-12-08')).toEqual({ text: 'Yesterday', isLate: true });
    expect(when('2026-12-09')).toEqual({ text: 'Today', isLate: false });
    expect(when('2026-12-20')).toEqual({ text: '20 Dec', isLate: false });
    expect(describeWhen(task('x', 'x', {}), false, '2026-12-09', now)).toBeNull();
  });

  it('puts a follow-up that has come into Due', () => {
    expect(html).toContain('>Due (2)<');
    expect(html).toContain('Follow up today');
    expect(html).not.toContain('>Follow up today (');
  });

  it('lists Someday last, and every task of a group', () => {
    expect(html).toContain('>Anytime (24)<');
    expect(html).toContain('>Someday (1)<');
    expect(html).toContain('>27 tasks you could add today<');
    expect(html.indexOf('>Anytime (24)<')).toBeLessThan(html.indexOf('>Someday (1)<'));
  });

  it('starts with every group open', () => {
    expect(html).not.toContain('aria-expanded="false"');
    expect(html).toContain('Add to My Day: Learn the piano');
  });
});

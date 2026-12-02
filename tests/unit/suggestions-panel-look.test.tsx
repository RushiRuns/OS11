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
    priority: 0,
    bucket: null,
    waiting_since: null,
    follow_up_date: null,
    created_at: '2026-12-01T10:00:00.000Z',
    ...fields,
  }) as Task;

const tasksById: Record<string, Task> = {
  a: task('a', 'Send the invoice', { due_date: '2026-12-01' }),
  b: task('b', 'Refund the flight', { due_date: '2026-12-02' }),
  c: task('c', 'Back up the laptop', { bucket: 'anytime' }),
};

vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: () => ({ tasksById, updateTask: vi.fn() }),
}));
vi.mock('../../src/renderer/hooks/useToday.js', () => ({ useToday: () => '2026-12-02' }));

import { SuggestionsSidebar } from '../../src/renderer/features/lists/SuggestionsSidebar.js';

const html = renderToStaticMarkup(<SuggestionsSidebar onClose={vi.fn()} />);

describe('The suggestions panel', () => {
  it('has a title in words, not capital letters, and a line saying how many tasks', () => {
    expect(html).toContain('>Suggestions</h2>');
    expect(html).not.toContain('SUGGESTIONS');
    expect(html).toContain('>3 tasks you could add today<');
  });

  it('shows how many tasks each group has', () => {
    expect(html).toContain('>Due (2)<');
    expect(html).toContain('>Anytime (1)<');
  });

  it('adds a task with a plain plus, named for screen readers', () => {
    expect(html).toContain('aria-label="Add to My Day: Send the invoice"');
    expect(html).not.toContain('>Add</span>');
  });

  it('keeps the close button', () => {
    expect(html).toContain('aria-label="Close suggestions"');
  });
});

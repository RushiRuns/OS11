import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from '../../src/renderer/features/tasks/TaskCard.js';
import { sortTasks, pinnedFirst } from '../../src/renderer/hooks/useFilteredTasks.js';
import { sortTasksWithinDay } from '../../src/renderer/hooks/usePlannedGroups.js';
import { toISODateOnly } from '../../src/shared/utils/date.js';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: (selector: (state: unknown) => unknown) =>
    selector({ getTagsForTask: () => [], loadTagsForTask: () => {} }),
}));

vi.mock('../../src/renderer/stores/attachmentStore.js', () => ({
  useAttachmentStore: (selector: (state: unknown) => unknown) => selector({ countsByTaskId: {} }),
}));

const task = (fields: Partial<Task>): Task =>
  ({
    id: 'plain',
    title: 'Buy groceries',
    notes: null,
    is_completed: 0,
    is_starred: 0,
    priority: 0,
    due_date: null,
    due_time: null,
    all_day: 1,
    list_id: 'default',
    parent_task_id: null,
    sort_order: 100,
    is_trashed: 0,
    created_at: '2026-12-01T00:00:00.000Z',
    ...fields,
  }) as Task;

const render = (fields: Partial<Task>): string => renderToStaticMarkup(<TaskCard task={task(fields)} />);

const daysAgo = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODateOnly(d);
};

afterEach(() => vi.useRealTimers());

describe('Estimate on a task row', () => {
  it('shows the estimate as a chip, and nothing without one', () => {
    expect(render({ estimated_minutes: 45 })).toContain('data-testid="estimate-chip"');
    expect(render({ estimated_minutes: 45 })).toContain('45m');
    expect(render({ estimated_minutes: 90 })).toContain('1h 30m');
    expect(render({ estimated_minutes: null })).not.toContain('estimate-chip');
    expect(render({ estimated_minutes: 0 })).not.toContain('estimate-chip');
  });
});

describe('Late tasks on a task row', () => {
  it('says how many days late, and a stronger style the later it is', () => {
    expect(render({ due_date: daysAgo(1) })).toContain('1d late');
    expect(render({ due_date: daysAgo(3) })).toContain('3d late');
    expect(render({ due_date: daysAgo(6) })).toContain('6d late');
    expect(render({ due_date: daysAgo(1) })).toMatch(/metaDateLate1/);
    expect(render({ due_date: daysAgo(3) })).toMatch(/metaDateLate2/);
    expect(render({ due_date: daysAgo(6) })).toMatch(/metaDateLate3/);
  });

  it('does not call a task due today or later, or one that is done, late', () => {
    expect(render({ due_date: daysAgo(0) })).not.toContain('late');
    expect(render({ due_date: daysAgo(-2) })).not.toContain('late');
    expect(render({ due_date: daysAgo(4), is_completed: 1 })).not.toContain('d late');
  });
});

describe('The date on a task row', () => {
  it('can be clicked, and a row with no date shows no date to click', () => {
    const html = render({ due_date: daysAgo(-3) });
    expect(html).toMatch(/role="button"[^>]*aria-label="Due date: /);
    expect(render({ due_date: null })).not.toContain('Due date:');
  });
});

describe('Pinned tasks go to the top', () => {
  const a = task({ id: 'a', title: 'Alpha', sort_order: 1, due_date: '2026-12-30' });
  const b = task({ id: 'b', title: 'Bravo', sort_order: 2, is_starred: 1, due_date: '2026-12-31' });
  const c = task({ id: 'c', title: 'Charlie', sort_order: 3, is_starred: 1 });
  const d = task({ id: 'd', title: 'Delta', sort_order: 4 });

  it('puts pinned first and keeps each side in its order', () => {
    expect(sortTasks([a, b, c, d], 'manual', 'asc').map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('keeps pinned first whatever the list is sorted by, in either direction', () => {
    expect(sortTasks([a, b, c, d], 'alphabetical', 'asc').map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(sortTasks([a, b, c, d], 'alphabetical', 'desc').map((t) => t.id)).toEqual(['c', 'b', 'd', 'a']);
    expect(sortTasks([a, b, c, d], 'due_date', 'asc').map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('pinnedFirst gives back the same list when it is already in order', () => {
    const ordered = [b, c, a, d];
    expect(pinnedFirst(ordered)).toBe(ordered);
    expect(pinnedFirst([a, b, c, d]).map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('puts a pinned task first within its day', () => {
    const day = [a, b, c, d].sort(sortTasksWithinDay).map((t) => t.id);
    expect(day).toEqual(['b', 'c', 'a', 'd']);
  });
});

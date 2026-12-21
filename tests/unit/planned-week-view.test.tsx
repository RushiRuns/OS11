import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlannedWeek } from '../../src/renderer/features/lists/week/PlannedWeek.js';
import { PlannedView } from '../../src/renderer/features/lists/PlannedView.js';
import { addTaskAtSlot } from '../../src/renderer/features/lists/week/addTaskAtSlot.js';
import type { Task } from '../../src/shared/types/task.js';

const state = vi.hoisted(() => ({
  tasks: [] as unknown[],
  visible: {} as Record<string, boolean>,
  createTask: vi.fn(),
  addTagToTask: vi.fn(),
  parse: vi.fn(),
}));

/** A zustand store that reads from `value`, also while rendering to text */
const fakeStore = vi.hoisted(
  () => (value: () => Record<string, unknown>) =>
    Object.assign(
      (selector?: (s: Record<string, unknown>) => unknown) =>
        selector ? selector(value()) : value(),
      { getState: value, subscribe: () => () => {}, setState: () => {} }
    )
);

vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: fakeStore(() => ({
    loadTasks: vi.fn(),
    tasksById: {},
    loading: false,
    setDate: vi.fn(),
    updateTask: vi.fn(),
    toggleComplete: vi.fn(),
    toggleStar: vi.fn(),
    deleteTask: vi.fn(),
    restoreTask: vi.fn(),
    duplicateTask: vi.fn(),
    createTask: state.createTask,
  })),
  usePlanned: () => state.tasks,
}));

vi.mock('../../src/renderer/stores/projectStore.js', () => ({
  useProjectStore: fakeStore(() => ({
    projectsById: { p1: { id: 'p1', name: 'Site', color: '#27AE60', area_id: 'a1' } },
  })),
}));

vi.mock('../../src/renderer/stores/areaStore.js', () => ({
  useAreaStore: fakeStore(() => ({
    areasById: { a1: { id: 'a1', name: 'Work', color: '#E67E22' } },
  })),
}));

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: fakeStore(() => ({
    tagsById: { t1: { id: 't1', name: 'health' } },
    addTagToTask: state.addTagToTask,
  })),
}));

vi.mock('../../src/renderer/stores/viewGroupStore.js', () => ({
  useViewGroupStore: fakeStore(() => ({ visibleMap: state.visible, setVisible: vi.fn() })),
}));

vi.mock('../../src/renderer/services/ipc.js', () => ({
  ipc: { invoke: state.parse, on: () => () => {} },
}));

const TODAY = '2026-12-21';

const task = (id: string, over: Partial<Task>): Task =>
  ({
    id,
    title: id,
    due_date: TODAY,
    due_time: null,
    all_day: 0,
    priority: 0,
    is_completed: 0,
    is_trashed: 0,
    sort_order: 0,
    ...over,
  }) as Task;

const week = (tasks: Task[]): string =>
  renderToStaticMarkup(
    <PlannedWeek
      tasks={tasks}
      today={TODAY}
      weekStart={TODAY}
      markedIds={[]}
      scrollMemory={{ current: null }}
      onOpenTask={() => {}}
    />
  );

describe('The week view', () => {
  it('puts a timed task in its day with its times, and fills it with the project colour', () => {
    const html = week([
      task('Call', { due_time: '13:00', estimated_minutes: 45, project_id: 'p1' }),
      task('Pay', { due_time: '09:00', area_id: 'a1' }),
    ]);

    expect(html).toContain('aria-label="Call, Monday 21 December, 1:00 – 1:45 PM"');
    expect(html).toContain('--week-fill:#27AE60');
    expect(html).toContain('--week-fill:#E67E22');
  });

  it('leaves out the all-day row and the overdue strip when nothing is in them', () => {
    const html = week([task('Call', { due_time: '13:00' })]);

    expect(html).not.toContain('All day');
    expect(html).not.toContain('Overdue');
  });

  it('shows date-only tasks in the all-day row, three to a day', () => {
    const html = week(['One', 'Two', 'Three', 'Four', 'Five'].map((id) => task(id, {})));

    expect(html).toContain('All day');
    expect(html).toContain('aria-label="One, Monday 21 December, all day"');
    expect(html).not.toContain('aria-label="Four,');
    expect(html).toContain('+2 more');
  });

  it('lists older open tasks as overdue, with their date', () => {
    const html = week([task('Invoice', { due_date: '2026-12-19' })]);

    expect(html).toContain('Overdue');
    expect(html).toContain('aria-label="Invoice, overdue since Saturday 19 December"');
    expect(html).toContain('19 Dec');
  });
});

describe('Switching Planned between list and week', () => {
  beforeEach(() => {
    state.tasks = [];
    state.visible = {};
  });

  it('starts as a list, with one button to switch', () => {
    const html = renderToStaticMarkup(<PlannedView />);

    expect(html).toContain('aria-label="View switcher: currently List"');
    expect(html).toContain('aria-label="Calendar"');
    expect(html).not.toContain('aria-label="Next week"');
  });

  it('shows the week and its arrows once switched, without the small calendar', () => {
    state.visible = { planned_week: true, planned_calendar: true };
    const html = renderToStaticMarkup(<PlannedView />);

    expect(html).toContain('aria-label="View switcher: currently Calendar"');
    expect(html).toContain('aria-label="Next week"');
    expect(html).toContain('data-day-column');
    expect(html).not.toContain('aria-label="Calendar"');
  });
});

describe('Adding a task at a slot', () => {
  beforeEach(() => {
    state.createTask.mockReset().mockResolvedValue({ id: 'new' });
    state.addTagToTask.mockReset();
  });

  it('saves it at the slot, reading the typed time, priority and tags', async () => {
    state.parse.mockResolvedValue({
      cleanTitle: 'Gym',
      dueDate: TODAY,
      dueTime: '18:00:00',
      priority: 3,
      tagNames: ['health'],
      recurrenceRule: null,
    });
    const onReady = vi.fn();

    await addTaskAtSlot({ date: '2026-12-24', start: 600 }, 'Gym 6pm !high', TODAY, onReady);

    expect(onReady).toHaveBeenCalled();
    expect(state.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Gym',
        due_date: '2026-12-24',
        due_time: '18:00',
        all_day: false,
        priority: 3,
        list_id: 'list_inbox',
      })
    );
    expect(state.addTagToTask).toHaveBeenCalledWith('new', 't1');
  });

  it('saves the words as typed when they cannot be read', async () => {
    state.parse.mockRejectedValue(new Error('no parser'));

    await addTaskAtSlot({ date: '2026-12-24', start: null }, 'Buy milk', TODAY, () => {});

    expect(state.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Buy milk',
        due_date: '2026-12-24',
        due_time: null,
        all_day: true,
      })
    );
  });
});

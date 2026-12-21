import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { ProjectCalendarView } from '../../src/renderer/features/projects/ProjectCalendarView.js';
import calendarStyles from '../../src/renderer/features/projects/ProjectCalendarView.module.css';
import type { Project, Task } from '../../src/shared/types/index.js';
import { findAll, mount, textOf } from '../helpers/hook-harness.js';
import { MID_MORNING, TODAY, restoreTime, useIndiaTime } from '../helpers/india-time.js';

const updateTask = vi.fn();

vi.mock('react', async (importOriginal) =>
  (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal())
);
vi.mock('../../src/renderer/stores/selectionStore.js', async (importOriginal) =>
  (await import('../helpers/selection-store-stub.js')).withPlainSelectionStore(await importOriginal())
);
vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: () => ({ updateTask }),
}));

const project = { id: 'p1', name: 'Launch' } as Project;

function task(overrides: Partial<Task>): Task {
  return { id: 't1', title: 'Send invoice', priority: 0, is_completed: 0, ...overrides } as Task;
}

beforeEach(() => {
  updateTask.mockReset();
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

afterEach(() => {
  restoreTime();
  vi.unstubAllGlobals();
});

describe('Project calendar, east of UTC', () => {
  beforeEach(() => useIndiaTime(MID_MORNING));

  const render = (tasks: Task[]) =>
    mount(ProjectCalendarView, { project, tasks, onSelectTask: vi.fn() });

  /** The grid cell that shows this day number in the current month. */
  function cellForDay(tree: unknown, day: number) {
    const cells = findAll(tree, (el) => typeof el.props.onDrop === 'function').filter(
      (el) => !String(el.props.className).includes(String(calendarStyles.dayCellOtherMonth))
    );
    const cell = cells.find(
      (el) => textOf(findAll(el, (child) => child.type === 'span')[0]) === String(day)
    );
    if (!cell) throw new Error(`No cell for day ${day}`);
    return cell;
  }

  it('shows a task in the cell for its due date', () => {
    const view = render([task({ due_date: TODAY })]);

    expect(textOf(cellForDay(view.tree, 25))).toContain('Send invoice');
    expect(textOf(cellForDay(view.tree, 26))).not.toContain('Send invoice');
  });

  it('highlights the cell for today, and only that one', () => {
    const view = render([]);
    const todayCells = findAll(view.tree, (el) =>
      String(el.props.className).includes(`${calendarStyles.dayNumberToday}`)
    );

    expect(todayCells.map(textOf)).toEqual(['25']);
  });

  it('writes the day the task was dropped on', async () => {
    const view = render([task({ due_date: TODAY })]);

    await cellForDay(view.tree, 27).props.onDrop({
      preventDefault: vi.fn(),
      dataTransfer: { getData: () => 't1' },
    });

    expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2026-11-27' });
  });

  it('shows each day of the grid once, in order, including the neighbouring months', () => {
    const view = render([]);
    const dates = findAll(view.tree, (el) => typeof el.props.onDrop === 'function').map((el) =>
      String(el.key)
    );

    // 1 November 2026 is a Sunday, so the grid starts there and runs into December.
    expect(dates[0]).toBe('2026-11-01');
    expect(dates[29]).toBe('2026-11-30');
    expect(dates[30]).toBe('2026-12-01');
    expect(new Set(dates).size).toBe(dates.length);
  });
});

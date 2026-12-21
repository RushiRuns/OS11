import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { WaitingForView } from '../../src/renderer/features/gtd/WaitingForView.js';
import viewStyles from '../../src/renderer/features/gtd/WaitingForView.module.css';
import { WaitingPopover } from '../../src/renderer/features/gtd/WaitingPopover.js';
import { WaitingRow } from '../../src/renderer/features/tasks/WaitingRow.js';
import rowStyles from '../../src/renderer/features/tasks/WaitingRow.module.css';
import { ReminderEditor } from '../../src/renderer/features/tasks/ReminderEditor.js';
import { WeeklyReviewFlow } from '../../src/renderer/features/review/WeeklyReviewFlow.js';
import type { Task } from '../../src/shared/types/index.js';
import { findAll, mount, textOf } from '../helpers/hook-harness.js';
import { JUST_AFTER_MIDNIGHT, TODAY, restoreTime, useIndiaTime } from '../helpers/india-time.js';

const YESTERDAY = '2026-11-24';

const stores = vi.hoisted(() => ({
  tasks: [] as Array<{ id: string }>,
  setWaiting: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('react', async (importOriginal) =>
  (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal())
);
vi.mock('../../src/renderer/stores/selectionStore.js', async (importOriginal) =>
  (await import('../helpers/selection-store-stub.js')).withPlainSelectionStore(await importOriginal())
);
vi.mock('../../src/renderer/stores/taskStore.js', () => {
  const state = () => ({
    tasksById: Object.fromEntries(stores.tasks.map((t) => [t.id, t])),
    setWaiting: stores.setWaiting,
    clearWaiting: vi.fn(),
    toggleComplete: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
    createTask: vi.fn(),
    loadTasks: vi.fn(),
  });
  return {
    useTaskStore: Object.assign(() => state(), { getState: state }),
    useWaitingForTasks: () => stores.tasks,
  };
});
vi.mock('../../src/renderer/stores/projectStore.js', () => ({
  useProjectStore: () => ({ projectsById: {}, updateProject: vi.fn(), archiveProject: vi.fn() }),
}));
vi.mock('../../src/renderer/stores/app-store.js', () => ({
  useAppStore: () => vi.fn(),
}));
vi.mock('../../src/renderer/hooks/useViewSearch.js', () => ({
  useViewSearch: () => ({ isRowVisible: () => true, tokens: [] }),
}));
vi.mock('../../src/renderer/services/ipc.js', () => ({
  invoke: stores.invoke,
  ipc: { invoke: stores.invoke },
}));

function task(overrides: Partial<Task>): Task {
  return {
    id: 't1',
    title: 'Contract from Alice',
    is_completed: 0,
    is_trashed: 0,
    waiting_on: 'Alice',
    waiting_since: '2026-11-20',
    ...overrides,
  } as Task;
}

beforeEach(() => {
  stores.tasks = [];
  stores.setWaiting.mockReset();
  stores.invoke.mockReset();
  stores.invoke.mockResolvedValue([]);
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    innerWidth: 1340,
    innerHeight: 910,
  });
  useIndiaTime(JUST_AFTER_MIDNIGHT, { timers: true });
});

afterEach(() => {
  restoreTime();
  vi.unstubAllGlobals();
});

/** Moves the clock to 23:59 on the 25th. The returned function lets midnight pass. */
function justBeforeMidnight(): () => void {
  vi.setSystemTime(new Date('2026-11-25T18:29:00.000Z'));
  return () => vi.advanceTimersByTime(2 * 60 * 1000);
}

const hasClass = (className: unknown) => (el: { props: Record<string, any> }) =>
  String(el.props.className).split(' ').includes(String(className));

describe('Waiting For view', () => {
  const render = () => mount(WaitingForView, {});
  const overdueCards = (tree: unknown) => findAll(tree, hasClass(viewStyles.feelCardOverdue));

  it('counts a follow-up dated yesterday as overdue just after midnight', () => {
    stores.tasks = [task({ follow_up_date: YESTERDAY })];

    expect(overdueCards(render().tree)).toHaveLength(1);
  });

  it('notices that a follow-up became overdue when midnight passes while it is open', () => {
    const passMidnight = justBeforeMidnight();
    stores.tasks = [task({ follow_up_date: TODAY })];
    const view = render();
    expect(overdueCards(view.tree)).toHaveLength(0);

    passMidnight();

    expect(overdueCards(view.tree)).toHaveLength(1);
    view.unmount();
  });

  it('snoozes from the local date', async () => {
    stores.tasks = [task({ follow_up_date: YESTERDAY })];
    const view = render();
    const menu = findAll(view.tree, (el) => Array.isArray(el.props.items))[0]!;

    await menu.props.items.find((item: { id?: string }) => item.id === 'snooze-2d').onClick();

    expect(stores.setWaiting).toHaveBeenCalledWith({
      taskId: 't1',
      waitingOn: 'Alice',
      followUpDate: '2026-11-27',
    });
  });
});

describe('Waiting details window', () => {
  it.each([
    ['2 days', '2026-11-27'],
    ['1 week', '2026-12-02'],
    ['2 weeks', '2026-12-09'],
  ])('"%s" counts from the local date', (label, expected) => {
    const view = mount(WaitingPopover, { onSave: vi.fn(), onCancel: vi.fn() });

    findAll(view.tree, (el) => el.type === 'button' && textOf(el) === label)[0]!.props.onClick();

    expect(findAll(view.tree, (el) => el.props.label === 'Follow-up date')[0]!.props.value).toBe(expected);
  });
});

describe('Waiting row in the task details', () => {
  const render = (followUp: string) =>
    mount(WaitingRow, {
      task: task({ follow_up_date: followUp }),
      onUpdateWaiting: vi.fn(),
      onClearWaiting: vi.fn(),
    });
  const isOverdue = (tree: unknown) => findAll(tree, hasClass(rowStyles.overdue)).length === 1;

  it('counts a follow-up dated yesterday as overdue just after midnight', () => {
    expect(isOverdue(render(YESTERDAY).tree)).toBe(true);
  });

  it('notices that a follow-up became overdue when midnight passes while it is open', () => {
    const passMidnight = justBeforeMidnight();
    const view = render(TODAY);
    expect(isOverdue(view.tree)).toBe(false);

    passMidnight();

    expect(isOverdue(view.tree)).toBe(true);
    view.unmount();
  });
});

describe('Reminder editor', () => {
  it('starts the custom reminder on the local date for a task without a due date', () => {
    const view = mount(ReminderEditor, { taskId: 't1' });

    expect(findAll(view.tree, (el) => el.props.type === 'date')[0]!.props.value).toBe(TODAY);
  });
});

describe('Weekly review', () => {
  const render = () => mount(WeeklyReviewFlow, {});

  const click = async (tree: unknown, label: string) => {
    const button = findAll(
      tree,
      (el) => typeof el.props.onClick === 'function' && textOf(el).includes(label)
    )[0];
    if (!button) throw new Error(`No button "${label}"`);
    await button.props.onClick();
  };

  const inboxTask = () => task({ waiting_on: null, waiting_since: null });

  it.each([
    ['Today', TODAY],
    ['Tomorrow', '2026-11-26'],
  ])('"%s" in the inbox step uses the local date', async (label, expected) => {
    stores.tasks = [inboxTask()];

    await click(render().tree, label);

    expect(stores.invoke).toHaveBeenCalledWith(expect.any(String), {
      taskId: 't1',
      due_date: expected,
    });
  });

  it('moves "Today" to the next day when midnight passes while it is open', async () => {
    const passMidnight = justBeforeMidnight();
    stores.tasks = [inboxTask()];
    const view = render();

    passMidnight();
    await click(view.tree, 'Today');

    expect(stores.invoke).toHaveBeenCalledWith(expect.any(String), {
      taskId: 't1',
      due_date: '2026-11-26',
    });
    view.unmount();
  });

  it('shows the local day on which a someday task was last reviewed', async () => {
    // Reviewed at 01:00 on 20 November in India.
    stores.tasks = [
      task({ bucket: 'someday', waiting_since: null, reviewed_at: '2026-11-19T19:30:00.000Z' }),
    ];
    const view = render();

    await click(view.tree, 'Someday / Maybe');

    expect(textOf(view.tree)).toContain('Reviewed: 2026-11-20');
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { ProjectTimelineView } from '../../src/renderer/features/projects/ProjectTimelineView.js';
import timelineStyles from '../../src/renderer/features/projects/ProjectTimelineView.module.css';
import { MilestonesModal } from '../../src/renderer/features/projects/MilestonesModal.js';
import { DateField } from '../../src/renderer/components/DateField/DateField.js';
import type { Project, Task } from '../../src/shared/types/index.js';
import { findAll, mount, textOf } from '../helpers/hook-harness.js';
import {
  JUST_AFTER_MIDNIGHT,
  MID_MORNING,
  TODAY,
  restoreTime,
  useIndiaTime,
} from '../helpers/india-time.js';

const updateTask = vi.fn();
const createMilestone = vi.fn();
let mouseUp: ((event: { clientX: number }) => unknown) | undefined;

vi.mock('react', async (importOriginal) =>
  (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal())
);
vi.mock('../../src/renderer/stores/selectionStore.js', async (importOriginal) =>
  (await import('../helpers/selection-store-stub.js')).withPlainSelectionStore(await importOriginal())
);
vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: () => ({ updateTask }),
}));
vi.mock('../../src/renderer/stores/projectStore.js', () => ({
  useProjectStore: () => ({
    createMilestone,
    toggleMilestone: vi.fn(),
    deleteMilestone: vi.fn(),
    dependenciesByTaskId: {},
  }),
}));

const project = { id: 'p1', name: 'Launch' } as Project;

function task(overrides: Partial<Task>): Task {
  return { id: 't1', title: 'Send invoice', priority: 0, is_completed: 0, ...overrides } as Task;
}

beforeEach(() => {
  updateTask.mockReset();
  createMilestone.mockReset();
  mouseUp = undefined;
  vi.stubGlobal('window', {
    addEventListener: vi.fn((type: string, listener: typeof mouseUp) => {
      if (type === 'mouseup') mouseUp = listener;
    }),
    removeEventListener: vi.fn(),
  });
});

afterEach(() => {
  restoreTime();
  vi.unstubAllGlobals();
});

describe('Project timeline', () => {
  const render = (tasks: Task[]) =>
    mount(ProjectTimelineView, { project, tasks, milestones: [], onSelectTask: vi.fn() });

  const withClass = (tree: unknown, className: unknown) =>
    findAll(tree, (el) => String(el.props.className).split(' ').includes(String(className)));

  const todayTicks = (tree: unknown) => withClass(tree, timelineStyles.dateTickToday).map(textOf);

  /** Where the column labelled with this day of the month starts. */
  const tickLeft = (tree: unknown, label: string): number =>
    withClass(tree, timelineStyles.dateTick).find((el) => textOf(el) === label)!.props.style.left;

  const barFor = (tree: unknown) => withClass(tree, timelineStyles.taskBar)[0]!;

  async function dragBar(tree: unknown, days: number) {
    // The default "week" zoom draws one day 32 pixels wide.
    barFor(tree).props.onMouseDown({ stopPropagation: vi.fn(), clientX: 500 });
    await mouseUp!({ clientX: 500 + days * 32 });
  }

  it('highlights the column for today', () => {
    useIndiaTime(MID_MORNING);

    expect(todayTicks(render([]).tree)).toEqual(['25']);
  });

  it('draws the today line in the column for today just after midnight', () => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);
    const view = render([]);

    const [line] = withClass(view.tree, timelineStyles.todayLine);
    expect(line!.props.style.left).toBe(tickLeft(view.tree, '25') + 16);
  });

  it('moves the highlight when midnight passes while it is open', () => {
    useIndiaTime('2026-11-25T18:29:00.000Z', { timers: true }); // 23:59 on the 25th
    const view = render([]);
    expect(todayTicks(view.tree)).toEqual(['25']);

    vi.advanceTimersByTime(2 * 60 * 1000);

    expect(todayTicks(view.tree)).toEqual(['26']);
    view.unmount();
  });

  it('marks a task due yesterday as overdue just after midnight', () => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);
    const view = render([task({ due_date: '2026-11-24' })]);

    expect(barFor(view.tree).props.className).toContain(String(timelineStyles.taskBarOverdue));
  });

  it('writes today plus the drag distance for a task that had no due date', async () => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);

    await dragBar(render([task({ due_date: null })]).tree, 2);

    expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2026-11-27' });
  });

  it('writes the old due date plus the drag distance', async () => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);

    await dragBar(render([task({ due_date: '2026-11-30' })]).tree, 3);

    expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2026-12-03' });
  });

  it('puts a bar in the column of its due date, also west of UTC', () => {
    useIndiaTime(MID_MORNING);
    process.env.TZ = 'America/New_York';
    const view = render([task({ due_date: '2026-11-28' })]);

    expect(barFor(view.tree).props.style.left).toBe(tickLeft(view.tree, '28'));
  });
});

describe('Milestones window', () => {
  it('offers the local date for a new milestone just after midnight', async () => {
    useIndiaTime(JUST_AFTER_MIDNIGHT);
    const view = mount(MilestonesModal, { projectId: 'p1', milestones: [], onClose: vi.fn() });

    expect(findAll(view.tree, (el) => el.type === DateField)[0]!.props.value).toBe(TODAY);

    findAll(view.tree, (el) => el.props.type === 'text')[0]!.props.onChange({
      target: { value: 'Beta' },
    });
    await findAll(view.tree, (el) => el.type === 'form')[0]!.props.onSubmit({
      preventDefault: vi.fn(),
    });

    expect(createMilestone).toHaveBeenCalledWith({
      project_id: 'p1',
      title: 'Beta',
      due_date: TODAY,
    });
  });
});

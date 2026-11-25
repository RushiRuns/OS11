import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { Dashboard } from '../../src/renderer/features/dashboard/Dashboard.js';
import { ActivityHeatmap } from '../../src/renderer/features/dashboard/charts/ActivityHeatmap.js';
import { HabitTracker } from '../../src/renderer/features/goals/HabitTracker.js';
import { IPC } from '../../src/shared/ipc-channels.js';
import { findAll, mount } from '../helpers/hook-harness.js';
import { JUST_AFTER_MIDNIGHT, TODAY, restoreTime, useIndiaTime } from '../helpers/india-time.js';

const stores = vi.hoisted(() => ({
  invoke: vi.fn(),
  tasksById: {} as Record<string, unknown>,
}));

vi.mock('react', async (importOriginal) =>
  (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal())
);
vi.mock('../../src/renderer/services/ipc.js', () => ({
  invoke: stores.invoke,
  ipc: { invoke: stores.invoke },
}));
vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: (select: (state: unknown) => unknown) =>
    select({ tasksById: stores.tasksById, toggleComplete: vi.fn() }),
}));
vi.mock('../../src/renderer/stores/okrStore.js', () => ({
  useOkrStore: (select: (state: unknown) => unknown) =>
    select({
      keyResultsById: {},
      objectivesById: {},
      habitLogsByKeyResultId: {},
      toggleHabitLog: vi.fn(),
    }),
}));
vi.mock('../../src/renderer/stores/moduleStore.js', () => ({
  useModuleStore: (select: (state: unknown) => unknown) =>
    select({ isEnabled: () => true, toggleModule: vi.fn() }),
}));
vi.mock('../../src/renderer/hooks/useOkrMetrics.js', () => ({
  useOkrMetrics: () => ({ habitStreaksByKeyResultId: {} }),
}));

const BEFORE_MIDNIGHT = '2026-11-25T18:29:00.000Z'; // 23:59 on the 25th in India

beforeEach(() => {
  stores.invoke.mockReset();
  stores.invoke.mockResolvedValue([]);
  stores.tasksById = {};
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  useIndiaTime(JUST_AFTER_MIDNIGHT, { timers: true });
});

afterEach(() => {
  restoreTime();
  vi.unstubAllGlobals();
});

/** The date ranges the dashboard asked for: first the chosen range, then the year for the heatmap. */
const requestedRanges = () =>
  stores.invoke.mock.calls
    .filter(([channel]) => channel === IPC.ANALYTICS.GET_COMPLETIONS_BY_DAY)
    .map(([, range]) => range);

describe('Dashboard', () => {
  it('asks for ranges that end on the local date', () => {
    mount(Dashboard, {}).unmount();

    expect(requestedRanges()).toEqual([
      { from: '2026-10-27', to: TODAY },
      { from: '2025-11-26', to: TODAY },
    ]);
  });

  it('asks again with the new day when midnight passes while it is open', () => {
    vi.setSystemTime(new Date(BEFORE_MIDNIGHT));
    const view = mount(Dashboard, {});
    stores.invoke.mockClear();

    vi.advanceTimersByTime(2 * 60 * 1000);

    expect(requestedRanges()[0]).toEqual({ from: '2026-10-28', to: '2026-11-26' });
    view.unmount();
  });
});

describe('Activity heatmap', () => {
  const cells = (tree: unknown) =>
    findAll(tree, (el) => /^\d{4}-\d{2}-\d{2}$/.test(String(el.key)));

  const props = { completions: [{ date: TODAY, count: 12, onTimeCount: 12, lateCount: 0 }] };

  it('ends on the local date, with the completions of that day', () => {
    const view = mount(ActivityHeatmap as (p: typeof props) => any, props);
    const last = cells(view.tree).at(-1)!;

    expect(last.key).toBe(TODAY);
    expect(last.props.style.backgroundColor).toBe('var(--accent)');
  });

  it('adds the new day when midnight passes while it is open', () => {
    vi.setSystemTime(new Date(BEFORE_MIDNIGHT));
    const view = mount(ActivityHeatmap as (p: typeof props) => any, props);

    vi.advanceTimersByTime(2 * 60 * 1000);

    expect(cells(view.tree).at(-1)!.key).toBe('2026-11-26');
    view.unmount();
  });
});

describe('Habit tracker', () => {
  it('counts a habit completed just after midnight on the local day', () => {
    stores.tasksById = {
      h1: {
        id: 'h1',
        title: 'Stretch',
        is_habit: 1,
        is_trashed: 0,
        is_completed: 1,
        completed_at: new Date().toISOString(),
      },
    };
    const view = mount(HabitTracker, {});
    const titles = findAll(view.tree, (el) => el.key === TODAY).map((el) => el.props.title);

    expect(titles).toContain(`${TODAY}: 1 habit completed`);
    view.unmount();
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ProjectTimelineView } from '../../src/renderer/features/projects/ProjectTimelineView.js';
import styles from '../../src/renderer/features/projects/ProjectTimelineView.module.css';
import type { Project, Task } from '../../src/shared/types/index.js';
import { findAll, mount, textOf } from '../helpers/hook-harness.js';
import { MID_MORNING, restoreTime, useIndiaTime } from '../helpers/india-time.js';

vi.mock('react', async (importOriginal) =>
  (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal())
);
vi.mock('../../src/renderer/stores/selectionStore.js', async (importOriginal) =>
  (await import('../helpers/selection-store-stub.js')).withPlainSelectionStore(await importOriginal())
);
vi.mock('../../src/renderer/stores/taskStore.js', () => ({ useTaskStore: () => ({ updateTask: vi.fn() }) }));
vi.mock('../../src/renderer/stores/projectStore.js', () => ({
  useProjectStore: () => ({ toggleMilestone: vi.fn(), dependenciesByTaskId: {} }),
}));

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

describe('Notes at the timeline edges', () => {
  // The harness has no browser window; "today" listens to one
  beforeEach(() => vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  afterEach(() => {
    restoreTime();
    vi.unstubAllGlobals();
  });

  const task = (id: string, due_date: string | null) =>
    ({ id, title: id, priority: 0, is_completed: 0, due_date }) as Task;

  /** The timeline in a window that shows 640 pixels of chart, 20 days in the week zoom. */
  function render(tasks: Task[]) {
    const view = mount(ProjectTimelineView, {
      project: { id: 'p1' } as Project,
      tasks,
      milestones: [],
      onSelectTask: vi.fn(),
    });
    const scrollTo = vi.fn();
    const canvas = { scrollLeft: 0, clientWidth: 902, scrollTo };
    const find = (name: string) => findAll(view.tree, (el) => el.props.className === name)[0] as any;
    const attach = (name: string, node: unknown) => {
      const el = find(name);
      (el.ref ?? el.props.ref).current = node;
    };
    attach(String(styles.scrollCanvas), canvas);
    attach(String(styles.leftGutterColumn), { offsetWidth: 262 });
    const scroll = (left: number) => {
      canvas.scrollLeft = left;
      find(String(styles.scrollCanvas)).props.onScroll();
    };
    scroll(0);
    const notes = () => findAll(view.tree, (el) => el.props.className === String(styles.edgeNote));
    return { notes, scroll, scrollTo };
  }

  it('names the date of a task beyond the right edge, and slides to it', () => {
    useIndiaTime(MID_MORNING); // 25 November 2026

    const view = render([task('near', '2026-11-27'), task('far', '2026-12-25'), task('someday', null)]);

    expect(view.notes().map(textOf)).toEqual(['25 Dec →']);
    view.notes()[0]!.props.onClick();
    expect(view.scrollTo).toHaveBeenCalledWith({ left: expect.any(Number), behavior: 'smooth' });
    expect(view.scrollTo.mock.calls[0]![0].left).toBeGreaterThan(0);
  });

  it('names the date of a task before the left edge', () => {
    useIndiaTime(MID_MORNING);
    const view = render([task('near', '2026-11-27'), task('far', '2026-12-25')]);

    view.scroll(900);

    expect(view.notes().map(textOf)).toEqual(['← 27 Nov']);
  });
});

describe('Project details', () => {
  it('points an empty project at the New task bar', () => {
    expect(read('ProjectListView.tsx')).toContain('Choose New task below, or press C, to add the first one.');
  });

  it("changes a table date with the app's own picker", () => {
    const table = read('ProjectTableView.tsx');
    expect(table).toContain('<DatePicker');
    expect(table).not.toContain('type="date"');
  });

  it('writes "stalled" as words under the title, not a pill', () => {
    const css = read('ProjectHeader.module.css');
    expect(css).toContain('.stalled {');
    expect(css).not.toContain('stalledBadge');
  });
});

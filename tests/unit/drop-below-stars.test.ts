import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  planDrop,
  planGroupedDrop,
  pinnedSlot,
  type FlattenedTaskItem,
  INDENT_PX,
  ROW_GAP_PX,
} from '../../src/renderer/features/tasks/TaskList.js';
import { sortTasks } from '../../src/renderer/hooks/useFilteredTasks.js';
import { between } from '../../src/shared/utils/fractional-index.js';
import type { Task } from '../../src/shared/types/task.js';

// A starred task is drawn at the top whatever its number is, so its number must not be used to
// place a task that has no star.

const task = (id: string, sort_order: number, starred = false, parent: string | null = null) =>
  ({ id, title: id, sort_order, is_starred: starred ? 1 : 0, parent_task_id: parent, priority: 0, created_at: '' }) as Task;

const row = (t: Task, depth = 0): FlattenedTaskItem => ({
  task: t,
  depth,
  hasSubtasks: false,
  isExpanded: true,
  subtaskCount: { completed: 0, total: 0 },
});

const rect = (index: number) => ({ top: index * 44, height: 40 });

/** Drags `activeId` over the top or bottom half of the row `overId` */
function drag(items: FlattenedTaskItem[], activeId: string, overId: string, half: 'top' | 'bottom', deltaX = 0) {
  const at = (id: string) => items.findIndex((i) => i.task.id === id);
  const over = rect(at(overId));
  return {
    items,
    activeId,
    overId,
    deltaX,
    activeRect: { top: over.top + (half === 'top' ? -5 : 5), height: 40 },
    overRect: over,
    indentPx: INDENT_PX,
    rowGapPx: ROW_GAP_PX,
    rectOf: (id: string) => rect(at(id)),
  };
}

const order = (tasks: Task[]) => sortTasks(tasks, 'manual', 'asc').map((t) => t.id);

/** The list after the drop, worked out as the views work it out */
function after(tasks: Task[], activeId: string, plan: ReturnType<typeof planDrop>): string[] {
  if (!plan || plan.isNoop) return order(tasks);
  const number = (id: string | null) => tasks.find((t) => t.id === id)?.sort_order ?? null;
  const prev = number(plan.prevSiblingId);
  const next = number(plan.nextSiblingId);
  return order(
    tasks.map((t) =>
      t.id === activeId && (prev !== null || next !== null) ? { ...t, sort_order: between(prev, next) } : t
    )
  );
}

describe('dropping next to a starred task', () => {
  // The starred task is drawn first although its number belongs near the end
  const tasks = [task('a', 1000), task('b', 2000), task('c', 3000), task('star', 6000, true)];
  const items = sortTasks(tasks, 'manual', 'asc').map((t) => row(t));

  it('lands a task right below the starred one when dropped there', () => {
    const plan = planDrop(drag(items, 'c', 'star', 'bottom'));
    expect(after(tasks, 'c', plan)).toEqual(['star', 'c', 'a', 'b']);
  });

  it('lands a task right below the starred one when dropped above it, and draws the line there', () => {
    const plan = planDrop(drag(items, 'c', 'star', 'top'));
    expect(after(tasks, 'c', plan)).toEqual(['star', 'c', 'a', 'b']);
    expect(plan?.lineTop).toBe(rect(1).top - ROW_GAP_PX / 2);
  });

  it('shows no change for the task that is already first under the stars', () => {
    expect(planDrop(drag(items, 'a', 'star', 'top'))?.isNoop).toBe(true);
  });

  it('keeps a starred task above the others', () => {
    const two = [task('s1', 9000, true), task('s2', 9500, true), task('a', 1000), task('b', 2000)];
    const rows = sortTasks(two, 'manual', 'asc').map((t) => row(t));
    const plan = planDrop(drag(rows, 's1', 'b', 'bottom'));
    expect(after(two, 's1', plan)).toEqual(['s2', 's1', 'a', 'b']);
    expect(plan?.lineTop).toBe(rect(2).top - ROW_GAP_PX / 2);
  });

  it('draws the line under the last row when there is nothing but starred tasks below', () => {
    const only = [task('s1', 1000, true), task('a', 2000), task('s2', 3000, true)];
    const rows = sortTasks(only, 'manual', 'asc').map((t) => row(t));
    // Without a star, the one unstarred task has nowhere else to go
    expect(planDrop(drag(rows, 'a', 's1', 'top'))?.isNoop).toBe(true);
    const plan = planDrop(drag(rows, 's1', 'a', 'bottom'));
    expect(plan?.lineTop).toBe(rect(2).top - ROW_GAP_PX / 2);
  });

  it('still makes a subtask of a starred task by dragging to the right', () => {
    const plan = planDrop(drag(items, 'c', 'star', 'bottom', INDENT_PX));
    expect(plan).toMatchObject({ parentId: 'star', depth: 1 });
  });

  it('hides the line when the row it belongs by is not on screen', () => {
    const plan = planDrop({ ...drag(items, 'c', 'star', 'top'), rectOf: () => null });
    expect(plan?.lineTop).toBeNull();
    expect(plan?.isNoop).toBe(false);
  });

  it('puts every task where the line is, whatever is starred and wherever it is dropped', () => {
    const numbers = [3000, 6000, 1000, 5000, 2000];
    let drops = 0;
    for (let stars = 0; stars < 2 ** numbers.length; stars++) {
      const list = numbers.map((n, i) => task(`t${i}`, n, Boolean(stars & (1 << i))));
      const shown = order(list);
      const rows = sortTasks(list, 'manual', 'asc').map((t) => row(t));
      for (const moved of shown) {
        for (const over of shown) {
          for (const half of ['top', 'bottom'] as const) {
            const without = shown.filter((id) => id !== moved);
            const starred = (id: string) => list.find((t) => t.id === id)!.is_starred === 1;
            const asked =
              over === moved ? shown.indexOf(moved) : without.indexOf(over) + (half === 'bottom' ? 1 : 0);
            const border = without.filter(starred).length;
            const at = starred(moved) ? Math.min(asked, border) : Math.max(asked, border);
            const expected = [...without.slice(0, at), moved, ...without.slice(at)];

            const plan = planDrop(drag(rows, moved, over, half));
            expect(after(list, moved, plan), `${moved} on the ${half} of ${over}, stars ${stars}`).toEqual(expected);
            drops++;
          }
        }
      }
    }
    expect(drops).toBe(32 * 5 * 5 * 2);
  });
});

describe('dropping in a list with groups', () => {
  const group = [row(task('star', 6000, true)), row(task('a', 1000)), row(task('b', 2000))];
  const mover = row(task('mover', 4000));

  it('puts a task from another group under the starred one', () => {
    const items = group;
    const plan = planGroupedDrop({ ...drag(items, 'mover', 'star', 'top'), active: mover, leavesGroup: true });
    expect(plan).toMatchObject({ prevSiblingId: null, nextSiblingId: 'a', isNoop: false });
    expect(plan?.lineTop).toBe(rect(1).top - ROW_GAP_PX / 2);
  });

  it('gives the top of a group, below the stars, for a drop on its heading', () => {
    const slot = pinnedSlot(group.map((i) => i.task), 0, mover.task);
    expect(slot).toMatchObject({ gap: 1, prev: null, next: { id: 'a' } });
  });
});

describe('the list does not flash after a drop', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/features/tasks/TaskList.module.css'),
    'utf8'
  );

  it('does not switch the fade off and on again around a drag', () => {
    const rule = /\.taskListContainer\[data-dragging="true"\] \.virtualItem \{[^}]*\}/.exec(css)?.[0];
    expect(rule).toBeDefined();
    expect(rule).not.toContain('animation');
  });

  it('does not fade a row again once it has appeared', () => {
    expect(css).toMatch(/\.virtualItem\[data-shown\] \{\s*animation: none;\s*\}/);
  });
});

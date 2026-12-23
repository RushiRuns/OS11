import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  countOpenSubtasks,
  foldRowIds,
  groupKeyOfRow,
  hoveredGroupKey,
  planDrop,
} from '../../src/renderer/features/tasks/TaskList.js';
import { TaskCard } from '../../src/renderer/features/tasks/TaskCard.js';
import { TaskRowDragOverlay } from '../../src/renderer/features/tasks/TaskRowDragOverlay.js';
import { useDragUiStore } from '../../src/renderer/stores/dragUiStore.js';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: (selector: (state: unknown) => unknown) =>
    selector({ getTagsForTask: () => [], loadTagsForTask: () => {} }),
}));

vi.mock('../../src/renderer/stores/attachmentStore.js', () => ({
  useAttachmentStore: (selector: (state: unknown) => unknown) => selector({ countsByTaskId: {} }),
}));

const read = (file: string): string => readFileSync(path.resolve(process.cwd(), file), 'utf8');

/** The text between the braces of the rule that starts with `selector`, or '' */
function ruleBody(css: string, selector: string): string {
  const start = css.search(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`));
  if (start === -1) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') depth--;
    if (depth === 0) return css.slice(open + 1, i);
  }
  return '';
}

const tokens = read('src/renderer/styles/tokens.css');
const tokenNames = new Set([...tokens.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]));

/** What the project's rules forbid in a new rule: !important, a hex or rgb colour, a gradient, a missing variable */
function brokenRules(body: string): string[] {
  const broken: string[] = [];
  if (/!important/.test(body)) broken.push('!important');
  if (/#[0-9a-fA-F]{3,8}\b/.test(body)) broken.push('hex colour');
  if (/rgba?\(/.test(body)) broken.push('rgb colour');
  if (/gradient\(/.test(body)) broken.push('gradient');
  for (const match of body.matchAll(/var\((--[\w-]+)/g)) {
    if (!tokenNames.has(match[1])) broken.push(`missing ${match[1]}`);
  }
  return broken;
}

const task = (part: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    title: 'Review the sidebar design',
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
    ...part,
  }) as Task;

/** A row as a list draws it */
const row = (id: string, depth: number, parent: string | null = null) => ({
  task: task({ id, parent_task_id: parent }),
  depth,
});

describe('The rows that fold away with a carried task', () => {
  it('is the rows right under it, in a flat list', () => {
    const items = [row('a', 0), row('b', 0), row('b1', 1, 'b'), row('b2', 1, 'b'), row('c', 0)];
    expect(foldRowIds(items, 'b')).toEqual(['b1', 'b2']);
  });

  it('goes as deep as the subtasks go', () => {
    const items = [
      row('a', 0),
      row('b', 0),
      row('b1', 1, 'b'),
      row('b1a', 2, 'b1'),
      row('b1b', 2, 'b1'),
      row('b2', 1, 'b'),
      row('c', 0),
    ];
    expect(foldRowIds(items, 'b')).toEqual(['b1', 'b1a', 'b1b', 'b2']);
    // A subtask carried by itself takes only what is below it
    expect(foldRowIds(items, 'b1')).toEqual(['b1a', 'b1b']);
  });

  it('is nothing for the last row, a row without subtasks, or a row that is not there', () => {
    const items = [row('a', 0), row('b', 0), row('b1', 1, 'b')];
    expect(foldRowIds(items, 'b1')).toEqual([]);
    expect(foldRowIds(items, 'a')).toEqual([]);
    expect(foldRowIds(items, 'nope')).toEqual([]);
    expect(foldRowIds([], 'a')).toEqual([]);
  });

  it('stops at a deeper row whose parent is somewhere else', () => {
    const items = [row('b', 0), row('b1', 1, 'b'), row('x', 1, 'somewhere-else'), row('b2', 1, 'b')];
    expect(foldRowIds(items, 'b')).toEqual(['b1']);
  });
});

describe('Where a drop lands with the subtasks folded away', () => {
  const rows = [
    row('a', 0),
    row('b', 0),
    row('b1', 1, 'b'),
    row('b2', 1, 'b'),
    row('b2a', 2, 'b2'),
    row('c', 0),
    row('d', 0),
    row('d1', 1, 'd'),
  ];
  const removed = new Set(foldRowIds(rows, 'b'));
  const without = rows.filter((item) => !removed.has(item.task.id));

  const rect = (top: number) => ({ top, height: 36 });

  it('lists the rows it expects to remove', () => {
    expect([...removed]).toEqual(['b1', 'b2', 'b2a']);
  });

  it('gives the same plan with the subtree present or removed', () => {
    for (const overId of ['a', 'b', 'c', 'd']) {
      for (const deltaX of [-60, 0, 28, 60]) {
        for (const activeTop of [0, 40, 200]) {
          const input = {
            activeId: 'b',
            overId,
            deltaX,
            activeRect: rect(activeTop),
            overRect: rect(overId === 'a' ? 0 : overId === 'b' ? 40 : overId === 'c' ? 120 : 160),
            indentPx: 28,
            rowGapPx: 4,
          };
          const present = planDrop({ ...input, items: rows });
          const gone = planDrop({ ...input, items: without });
          expect(gone).toEqual(present);
        }
      }
    }
  });

  it('still refuses to drop a task onto its own subtask when the subtask is there', () => {
    expect(
      planDrop({
        items: rows,
        activeId: 'b',
        overId: 'b1',
        deltaX: 0,
        activeRect: rect(40),
        overRect: rect(80),
        indentPx: 28,
        rowGapPx: 4,
      })
    ).toBeNull();
  });
});

describe('Where a drop lands in a list with groups, with a subtask folded away', () => {
  // Group "3": P and its child C1. Group "1": C1's own child GC (shown as a row of its own, because
  // it is in another group than C1), then A and B.
  const rows = [row('p', 0), row('c1', 1, 'p'), row('gc', 0, 'c1'), row('a', 0), row('b', 0)];
  const removed = new Set(foldRowIds(rows, 'p'));
  const without = rows.filter((item) => !removed.has(item.task.id));
  const rect = (top: number) => ({ top, height: 36 });

  it('folds only the row right under the task, not the grandchild in the other group', () => {
    expect([...removed]).toEqual(['c1']);
  });

  it('gives the same plan as with the subtask there, when it is told which rows are folded away', () => {
    for (const overId of ['a', 'b', 'gc']) {
      for (const deltaX of [-28, 0, 28]) {
        for (const activeTop of [0, 100, 300]) {
          const input = {
            activeId: 'p',
            overId,
            deltaX,
            activeRect: rect(activeTop),
            overRect: rect(overId === 'gc' ? 80 : overId === 'a' ? 120 : 160),
            indentPx: 28,
            rowGapPx: 4,
          };
          expect(planDrop({ ...input, items: without, hiddenIds: removed })).toEqual(
            planDrop({ ...input, items: rows })
          );
        }
      }
    }
  });

  it('would take the grandchild for a root row without that, and put the task after it', () => {
    const input = {
      activeId: 'p',
      overId: 'a',
      deltaX: 0,
      activeRect: rect(0),
      overRect: rect(120),
      indentPx: 28,
      rowGapPx: 4,
    };
    expect(planDrop({ ...input, items: rows })?.prevSiblingId).toBeNull();
    expect(planDrop({ ...input, items: without })?.prevSiblingId).toBe('gc');
    expect(planDrop({ ...input, items: without, hiddenIds: removed })?.prevSiblingId).toBeNull();
  });

  it('is told the folded rows by all three lists', () => {
    for (const file of [
      'src/renderer/features/tasks/TaskList.tsx',
      'src/renderer/features/projects/ProjectListView.tsx',
      'src/renderer/features/areas/AreaView.tsx',
    ]) {
      expect(read(file)).toContain('hiddenIds: removedIds,');
    }
  });
});

describe('The group under the pointer', () => {
  const groups = [
    { key: 'g1', items: [{ task: { id: 'a' } }, { task: { id: 'b' } }] },
    { key: 'g2', items: [{ task: { id: 'c' } }] },
    { key: 'g3', items: [] },
  ];

  it('is the group of the row the pointer is over', () => {
    expect(groupKeyOfRow(groups, 'a')).toBe('g1');
    expect(groupKeyOfRow(groups, 'c')).toBe('g2');
    expect(groupKeyOfRow(groups, 'nope')).toBeNull();
    expect(groupKeyOfRow(groups, null)).toBeNull();
  });

  it('is the group a heading names, before any row is looked up', () => {
    expect(hoveredGroupKey(groups, 'group-header:g3', 'g3')).toBe('g3');
    expect(hoveredGroupKey(groups, 'c', null)).toBe('g2');
    expect(hoveredGroupKey(groups, null, null)).toBeNull();
  });
});

describe('The label of open subtasks', () => {
  const byId = (...tasks: Task[]): Record<string, Task> => Object.fromEntries(tasks.map((t) => [t.id, t]));

  it('counts the open subtasks, and not the done ones', () => {
    const tasks = byId(
      task({ id: 'p' }),
      task({ id: 'p1', parent_task_id: 'p' }),
      task({ id: 'p2', parent_task_id: 'p' }),
      task({ id: 'p3', parent_task_id: 'p', is_completed: 1 })
    );
    expect(countOpenSubtasks('p', tasks)).toBe(2);
  });

  it('counts the open ones nested below, and leaves out trashed ones', () => {
    const tasks = byId(
      task({ id: 'p' }),
      task({ id: 'p1', parent_task_id: 'p' }),
      task({ id: 'p1a', parent_task_id: 'p1' }),
      task({ id: 'p1b', parent_task_id: 'p1', is_completed: 1 }),
      task({ id: 'p2', parent_task_id: 'p', is_trashed: 1 })
    );
    expect(countOpenSubtasks('p', tasks)).toBe(2);
  });

  it('is zero for a task without subtasks', () => {
    expect(countOpenSubtasks('p', byId(task({ id: 'p' })))).toBe(0);
  });

  it('is the number the page puts into the carried item, from the same function', () => {
    const app = read('src/renderer/App.tsx');
    expect(app).toContain("import { TaskList, countOpenSubtasks } from './features/tasks/TaskList.js';");
    expect(app).toContain('openSubtasks: countOpenSubtasks((activeData.task as Task).id');
    expect(app).toContain('openSubtasks={activeDragItem.openSubtasks}');
    // The ring keeps its own numbers
    expect(app).toContain('subtaskCount={activeDragItem.subtaskCount}');
  });
});

describe('The carried card', () => {
  const render = (props: Record<string, unknown>): string =>
    renderToStaticMarkup(React.createElement(TaskRowDragOverlay, { task: task(), ...props }));

  it('says how many subtasks came along', () => {
    expect(render({ openSubtasks: 3 })).toContain('+3 subtasks');
    expect(render({ openSubtasks: 2 })).toContain('+2 subtasks');
  });

  it('says "subtask" for one', () => {
    const html = render({ openSubtasks: 1 });
    expect(html).toContain('+1 subtask');
    expect(html).not.toContain('+1 subtasks');
  });

  it('says nothing for none', () => {
    expect(render({ openSubtasks: 0 })).not.toContain('subtask');
    expect(render({})).not.toContain('subtask');
  });

  it('keeps the ring and its numbers, whatever the label says', () => {
    const html = render({ openSubtasks: 2, subtaskCount: { completed: 1, total: 3 } });
    expect(html).toContain('1/3');
    expect(html).toContain('+2 subtasks');
  });

  it('has no ring numbers without a count', () => {
    expect(render({ openSubtasks: 2 })).not.toContain('/3');
  });
});

describe('A row that is folded away', () => {
  const render = (props: Record<string, unknown>): string =>
    renderToStaticMarkup(React.createElement(TaskCard, { task: task({ id: 'sub' }), ...props }));

  // The row's own opening tag: the icons inside it are hidden from readers anyway
  const rootTag = (html: string): string => html.slice(0, html.indexOf('>'));

  it('says so in its data attribute, is hidden from readers and out of the tab order', () => {
    const tag = rootTag(render({ folded: true }));
    expect(tag).toContain('data-folded="true"');
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain('tabindex="-1"');
  });

  it('has none of that when it is not folded', () => {
    const tag = rootTag(render({}));
    expect(tag).not.toContain('data-folded');
    expect(tag).not.toContain('aria-hidden');
    expect(tag).toContain('tabindex="0"');
  });

  it('is out of the drop targets as well as the picking up, which `disabled: true` does not do', () => {
    const card = read('src/renderer/features/tasks/TaskCard.tsx');
    expect(card).toContain('disabled: folded ? { draggable: true, droppable: true } : effectiveDisableDrag');
  });

  it('leaves the look of the picked row to a style rule', () => {
    const card = read('src/renderer/features/tasks/TaskCard.tsx');
    expect(card).not.toContain('opacity: isDragging ? 0.35 : 1');
    expect(card).toContain('opacity: isDragging || folded ? undefined : 1');
    const css = read('src/renderer/features/tasks/TaskCard.module.css');
    expect(ruleBody(css, ".taskCard[data-dragging='true']")).toContain('opacity: var(--drag-source-opacity)');
    expect(css).not.toContain('data-droptarget');
  });
});

describe('The fold in the drag store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useDragUiStore.setState({ fold: null });
  });

  afterEach(() => {
    useDragUiStore.getState().releaseFold();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('starts with the rows shrinking in place, then removes them', () => {
    useDragUiStore.getState().beginFold('p', ['p1', 'p2']);
    expect(useDragUiStore.getState().fold).toMatchObject({ parentId: 'p', ids: ['p1', 'p2'], phase: 'shrinking' });
    vi.advanceTimersByTime(299);
    expect(useDragUiStore.getState().fold?.phase).toBe('shrinking');
    vi.advanceTimersByTime(2);
    expect(useDragUiStore.getState().fold?.phase).toBe('removed');
  });

  it('folds nothing for a task without subtasks', () => {
    useDragUiStore.getState().beginFold('p', []);
    expect(useDragUiStore.getState().fold).toBeNull();
  });

  it('is still there when the drag ends, because a list lets go of it when its drop is saved', () => {
    useDragUiStore.getState().beginFold('p', ['p1']);
    useDragUiStore.getState().end();
    expect(useDragUiStore.getState().fold).not.toBeNull();
  });

  it('opens the rows again after a release: folded for a moment, then gone', () => {
    useDragUiStore.getState().beginFold('p', ['p1']);
    vi.advanceTimersByTime(400);
    useDragUiStore.getState().releaseFold();
    expect(useDragUiStore.getState().fold?.phase).toBe('opening');
    vi.advanceTimersByTime(200);
    expect(useDragUiStore.getState().fold).toBeNull();
  });

  it('opens the rows at once from the first phase, for a drop that comes before they are removed', () => {
    useDragUiStore.getState().beginFold('p', ['p1']);
    vi.advanceTimersByTime(50);
    useDragUiStore.getState().releaseFold();
    expect(useDragUiStore.getState().fold?.phase).toBe('opening');
    vi.advanceTimersByTime(1000);
    expect(useDragUiStore.getState().fold).toBeNull();
  });

  it('lets go by itself when no list released it', () => {
    useDragUiStore.getState().beginFold('p', ['p1']);
    useDragUiStore.getState().end();
    vi.advanceTimersByTime(11000);
    expect(useDragUiStore.getState().fold).toBeNull();
  });

  it('is a release, twice, only once', () => {
    useDragUiStore.getState().beginFold('p', ['p1']);
    useDragUiStore.getState().releaseFold();
    const token = useDragUiStore.getState().fold?.token;
    useDragUiStore.getState().releaseFold();
    expect(useDragUiStore.getState().fold?.token).toBe(token);
    expect(useDragUiStore.getState().fold?.phase).toBe('opening');
  });
});

describe('How the three lists use the fold', () => {
  const sources = {
    list: read('src/renderer/features/tasks/TaskList.tsx'),
    project: read('src/renderer/features/projects/ProjectListView.tsx'),
    area: read('src/renderer/features/areas/AreaView.tsx'),
  };

  it('start it at the grab, with the rows under the carried task', () => {
    expect(sources.list).toContain('.beginFold(activeId, foldRowIds(displayedItems, activeId))');
    expect(sources.project).toContain('.beginFold(');
    expect(sources.project).toContain('foldRowIds(');
    expect(sources.area).toContain('.beginFold(activeId, foldRowIds(activeRows, activeId))');
  });

  it('let go of it when the drop ends, whichever way, and at once on Esc', () => {
    for (const source of Object.values(sources)) {
      expect(source).toContain('await finishDrop(event)');
      expect(source).toMatch(/finally \{\s*useDragUiStore\.getState\(\)\.releaseFold\(\);\s*\}/);
    }
    expect(sources.list).toContain('onDragCancel: handleDragCancel');
    expect(sources.project).toContain('onDragCancel: handleDragCancel');
    expect(sources.area).toMatch(/onDragCancel: \(\) => \{\s*setDropIndicator\(null\);\s*useDragUiStore\.getState\(\)\.releaseFold\(\);/);
  });

  it('open the rows in the same update as the move, for a drop between rows', () => {
    expect(sources.list).toContain('const moving = moveTask(activeId, { parentId: nextParentId, sortOrder: newSortOrder });');
    expect(sources.project).toContain('const moving = moveTask(activeId, { parentId: nextParentId, sortOrder: newSortOrder });');
    expect(sources.area).toMatch(/useDragUiStore\.getState\(\)\.releaseFold\(\);\s*await moveTask\(activeId, \{/);
  });

  it('keep the rows folded through the saves of a drop on a group heading', () => {
    // The heading branch has no release of its own: only the one after all its awaits
    const heading = sources.list.slice(
      sources.list.indexOf("if (overIdStr.startsWith('group-header:')) {"),
      sources.list.indexOf('// 2. Dropped onto another task row')
    );
    expect(heading).not.toContain('releaseFold');
  });

  it('draw the rows that stay, and mark the ones that are folded', () => {
    expect(sources.list).toContain('folded={foldedIds.has(task.id)}');
    expect(sources.list).toContain('folded={foldedIds.has(item.task.id)}');
    expect(sources.project).toContain('folded={foldedIds.has(item.task.id)}');
    expect(sources.area).toContain('folded={foldedIds.has(item.task.id)}');
  });

  it('plan the drop with the rows as drawn', () => {
    expect(sources.list).toContain('items: displayedItems,');
    expect(sources.project).toContain('items: activeRows,');
    expect(sources.area).toContain('items: activeRows,');
  });

  it('never write the fold to the saved collapse', () => {
    for (const source of Object.values(sources)) {
      expect(source).not.toMatch(/useCollapsedTasksStore\.getState\(\)\.(toggle|collapse|setCollapsed)/);
    }
    expect(read('src/renderer/stores/dragUiStore.ts')).not.toContain('collapsedTasksStore');
  });
});

describe('The look of each area of a list or page', () => {
  const list = read('src/renderer/features/tasks/TaskList.tsx');
  const project = read('src/renderer/features/projects/ProjectListView.tsx');
  const area = read('src/renderer/features/areas/AreaView.tsx');

  it('is switched on by the root of a list with groups, and not by one without', () => {
    expect(list).toContain("data-drag-areas={groupBy !== 'none' ? '' : undefined}");
    expect(project).toContain("data-drag-areas={groupBy !== 'none' ? '' : undefined}");
    expect(area).toContain('data-drag-areas=""');
    expect(list).toContain("groupBy === 'none' ? undefined : areaLook(areaZone, hoveredGroup, area)");
    expect(project).toContain("groupBy === 'none' ? undefined : areaLook(areaZone, hoveredGroup, area)");
  });

  it('marks every group, the title and tools, and the completed part', () => {
    expect(list).toContain('data-drag-area={areaOf(group.key)}');
    expect(project).toContain('data-drag-area={areaOf(group.key)}');
    expect(list).toContain('<div className={styles.dragPart} data-drag-area={areaOf(null)}>');
    expect(project).toContain('<div className={styles.dragPart} data-drag-area={areaOf(null)}>');
    expect(list).toContain('className={styles.completedSection} data-drag-area={areaOf(null)}');
    expect(project).toContain('className={styles.completedSection} data-drag-area={areaOf(null)}');
  });

  it('marks each project tile and the list on the area page, and the tile under the pointer is the one that clears', () => {
    expect(area).toContain('look={areaOf(`tile:project:${p.id}`)}');
    expect(area).toContain("data-drag-area={areaOf('list')}");
    expect(area).toContain("state.overId?.startsWith('tile:project:')");
    expect(area).toContain('data-drag-area={look}');
  });

  it('is not drawn for a time block, which has no dark layer', () => {
    expect(list).toContain("state.kind !== 'block'");
    expect(project).toContain("state.kind !== 'block'");
    expect(area).toContain("state.kind !== 'block'");
    expect(read('src/renderer/stores/dragUiStore.ts')).toContain("state.kind === 'block' ? 'none' : state.zone");
  });

  it('takes the group of the hovered row from a lookup in the lists, not from the store alone', () => {
    // The store only knows a group when the pointer is over its heading
    expect(list).toContain('hoveredGroupKey(groupedTasks, state.overId, state.overGroupKey)');
    expect(project).toContain('hoveredGroupKey(groupedTasks, state.overId, state.overGroupKey)');
  });
});

describe('The new rules of the style sheets', () => {
  const card = read('src/renderer/features/tasks/TaskCard.module.css');
  const overlay = read('src/renderer/features/tasks/TaskRowDragOverlay.module.css');
  const listCss = read('src/renderer/features/tasks/TaskList.module.css');
  const projectCss = read('src/renderer/features/projects/ProjectListView.module.css');
  const areaCss = read('src/renderer/features/areas/AreaView.module.css');
  const groupsCss = read('src/renderer/features/tasks/Groups.module.css');

  const rules: Array<[string, string, string]> = [
    ['TaskCard.module.css', card, ".taskCard[data-folded='true']"],
    ['TaskCard.module.css', card, ".taskCard[data-dragging='true']"],
    ['TaskRowDragOverlay.module.css', overlay, '.fold'],
    ['TaskList.module.css', listCss, '.dragPart'],
    ['TaskList.module.css', listCss, '.dropLine'],
    ['TaskList.module.css', listCss, '.dropDot'],
    ['TaskList.module.css', listCss, ".completedSection[data-drag-area='dim']::after"],
    ['ProjectListView.module.css', projectCss, '.dragPart'],
    ['ProjectListView.module.css', projectCss, '.dragPart:empty'],
    ['ProjectListView.module.css', projectCss, '.dropLine'],
    ['ProjectListView.module.css', projectCss, '.dropDot'],
    ['ProjectListView.module.css', projectCss, ".listContainer[data-drag-areas] [data-drag-area='dim']::after"],
    ['Groups.module.css', groupsCss, ".groupSection[data-drag-area='dim']::after"],
    [
      'AreaView.module.css',
      areaCss,
      '.header,\n.taskList,\n.completedSection,\n.tile,\n.addTile',
    ],
    [
      'AreaView.module.css',
      areaCss,
      ".header[data-drag-area='dim']::after,\n.taskList[data-drag-area='dim']::after,\n.completedSection[data-drag-area='dim']::after",
    ],
    [
      'AreaView.module.css',
      areaCss,
      ".tile[data-drag-area='dim']::after,\n.addTile[data-drag-area='dim']::after",
    ],
    ['AreaView.module.css', areaCss, '.dropLine'],
    ['AreaView.module.css', areaCss, '.dropDot'],
  ];

  it.each(rules)('%s: %s has no !important, hex, rgb, gradient or missing variable', (_file, css, selector) => {
    const body = ruleBody(css, selector);
    expect(body, `rule ${selector} was not found`).not.toBe('');
    expect(brokenRules(body)).toEqual([]);
  });

  it('shrinks a folded row to nothing, and its gap with it, with no inline style', () => {
    const body = ruleBody(card, ".taskCard[data-folded='true']");
    for (const line of [
      'height: 0;',
      'min-height: 0;',
      'padding-top: 0;',
      'padding-bottom: 0;',
      'margin-bottom: calc(-1 * var(--space-1));',
      'overflow: hidden;',
      'opacity: 0;',
      'pointer-events: none;',
    ]) {
      expect(body).toContain(line);
    }
  });

  it('lets every row animate its height, so that a row opening after a drop is not a jump', () => {
    const body = ruleBody(card, '.taskCard');
    expect(body).toContain('interpolate-size: allow-keywords;');
    expect(body).toMatch(/height var\(--motion-slow\) var\(--ease-out\)/);
    expect(body).toMatch(/min-height var\(--motion-slow\) var\(--ease-out\)/);
    expect(body).toMatch(/padding var\(--motion-slow\) var\(--ease-out\)/);
    expect(body).toMatch(/margin-bottom var\(--motion-slow\) var\(--ease-out\)/);
    // The row keeps the margin that the list's tests pin
    expect(body).toContain('margin: 0 calc(-1 * var(--task-row-bleed));');
  });

  it('draws the label small and blue, in line with the title', () => {
    const body = ruleBody(overlay, '.fold');
    expect(body).toContain('color: var(--accent);');
    expect(body).toContain('background: var(--accent-muted);');
    expect(body).toContain('flex: none;');
    expect(body).toContain('white-space: nowrap;');
  });

  it('draws the drop line above the dark layer in all three lists, with no inline z-index', () => {
    for (const css of [listCss, projectCss, areaCss]) {
      expect(ruleBody(css, '.dropLine')).toContain('z-index: var(--z-drag-lift);');
      expect(ruleBody(css, '.dropDot')).toContain('z-index: var(--z-drag-lift);');
    }
    expect(areaCss).not.toMatch(/z-index: 6[01];/);
    for (const file of [
      'src/renderer/features/tasks/TaskList.tsx',
      'src/renderer/features/projects/ProjectListView.tsx',
    ]) {
      const source = read(file);
      expect(source).not.toContain('zIndex: 60');
      expect(source).not.toContain('zIndex: 61');
      expect(source).toContain('className={styles.dropLine}');
      expect(source).toContain('className={styles.dropDot}');
    }
  });

  it('keeps only the position of the drop line inline, because that changes with every move', () => {
    for (const file of [
      'src/renderer/features/tasks/TaskList.tsx',
      'src/renderer/features/projects/ProjectListView.tsx',
    ]) {
      const source = read(file);
      const start = source.indexOf('className={styles.dropLine}');
      const block = source.slice(start, source.indexOf('/>', source.indexOf('className={styles.dropDot}')));
      expect(block).toContain('top: `${dropIndicator.top}px`');
      expect(block).toContain('left: `${dropIndicator.left}px`');
      expect(block).toContain('width: `${dropIndicator.width}px`');
      expect(block).not.toContain("position: 'fixed'");
      expect(block).not.toContain('background');
    }
  });

  it('positions every part that carries a dim layer, and the group lets it reach the side spaces', () => {
    expect(ruleBody(groupsCss, '.groupSection')).toContain('position: relative;');
    expect(ruleBody(groupsCss, ".groupSection[data-drag-area='dim']::after")).toContain(
      'inset: 0 calc(-1 * var(--view-padding-x));'
    );
    expect(ruleBody(listCss, '.dragPart')).toContain('position: relative;');
    expect(ruleBody(listCss, '.completedSection')).toContain('position: relative;');
    // The project list scrolls in a box 10 px wider than its rows: its layers stop at that edge, never wider
    expect(
      ruleBody(projectCss, ".listContainer[data-drag-areas] [data-drag-area='dim']::after")
    ).toContain('inset: 0 calc(-1 * var(--task-row-bleed));');
    expect(projectCss).not.toContain('--view-padding-x');
    expect(ruleBody(projectCss, '.dragPart')).toContain('position: relative;');
    expect(ruleBody(projectCss, '.completedSection')).toContain('position: relative;');
    expect(ruleBody(areaCss, '.header,\n.taskList,\n.completedSection,\n.tile,\n.addTile')).toContain(
      'position: relative;'
    );
  });

  it('gives a project tile a dim layer with the same rounded corners', () => {
    expect(
      ruleBody(areaCss, ".tile[data-drag-area='dim']::after,\n.addTile[data-drag-area='dim']::after")
    ).toContain('border-radius: inherit;');
  });

  it('does not position the section that holds the "New task" bar of an area', () => {
    expect(ruleBody(areaCss, '.tasksSection')).not.toContain('position');
  });

  it('no longer outlines the box of an empty group that the pointer is over', () => {
    expect(groupsCss).not.toContain('.groupSection:has(> .groupHeaderDropActive) .emptyDrop');
    // The box itself stays, and shows while a task is carried
    expect(ruleBody(groupsCss, '.emptyDrop')).toContain('border: 1px dashed transparent;');
    expect(ruleBody(groupsCss, "[data-dragging='true'] .emptyDrop")).toContain(
      'border-color: var(--border-default);'
    );
  });
});

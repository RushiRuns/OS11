import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getSidebarEdge } from '../../src/renderer/features/lists/scheduler/schedulerCollision.js';
import {
  areaLook,
  dragZoneAt,
  isSidebarDropId,
  ownRowIds,
  popNow,
  refusesDrop,
  shouldPop,
  shouldShrink,
  shrinkTransform,
  starTargets,
  tagTargets,
} from '../../src/renderer/features/tasks/dragRules.js';
import { useDragUiStore } from '../../src/renderer/stores/dragUiStore.js';
import { slideOffset } from '../../src/renderer/components/DragLayer/DragLanding.js';
import { TaskRowDragOverlay } from '../../src/renderer/features/tasks/TaskRowDragOverlay.js';
import { ListItem } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List } from '../../src/shared/types/List.js';
import type { Task } from '../../src/shared/types/task.js';

const read = (file: string): string => readFileSync(path.resolve(process.cwd(), file), 'utf8');

/** The text between the braces of the rule (or at-rule) that starts with `selector`, or '' */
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
    title: 'Plan the week',
    is_completed: 0,
    is_starred: 0,
    parent_task_id: null,
    ...part,
  }) as Task;

describe('Where the sidebar ends', () => {
  const rects = new Map<string | number, { right: number }>([
    ['list:smart_my_day', { right: 224 }],
    ['project:p1', { right: 216 }],
    ['task-1', { right: 900 }],
  ]);
  const rowData = { current: { type: 'sidebar-item' } };

  it('is the right edge of the rightmost sidebar row, whatever else is on the page', () => {
    const edge = getSidebarEdge(
      [
        { id: 'list:smart_my_day', data: rowData },
        { id: 'project:p1', data: rowData },
        { id: 'task-1', data: { current: { type: 'task-row' } } },
      ],
      rects
    );
    expect(edge).toBe(224);
  });

  it('is 0 when no sidebar row is on the page', () => {
    expect(getSidebarEdge([{ id: 'task-1', data: { current: { type: 'task-row' } } }], rects)).toBe(0);
    expect(getSidebarEdge([], rects)).toBe(0);
  });

  it('is the number the collision rule uses', () => {
    const source = read('src/renderer/features/lists/scheduler/schedulerCollision.ts');
    expect(source).toContain('getSidebarEdge(sidebarItems, droppableRects)');
  });
});

describe('The part of the window a drag is in', () => {
  const base = { x: 100, edge: 224, sidebarVisible: true, kind: 'task' as const, keyboard: false };

  it('is the sidebar for a task held with the pointer left of the sidebar edge', () => {
    expect(dragZoneAt(base)).toBe('sidebar');
    expect(dragZoneAt({ ...base, x: 224 })).toBe('sidebar');
    expect(dragZoneAt({ ...base, x: 225 })).toBe('main');
  });

  it('is never the sidebar when the sidebar is hidden', () => {
    expect(dragZoneAt({ ...base, sidebarVisible: false })).toBe('main');
  });

  it('is never the sidebar for a "To place" item, a time block or a drag with the keyboard', () => {
    expect(dragZoneAt({ ...base, kind: 'to-place' })).toBe('main');
    expect(dragZoneAt({ ...base, kind: 'block' })).toBe('main');
    expect(dragZoneAt({ ...base, keyboard: true })).toBe('main');
  });

  it('is nothing when nothing is carried', () => {
    expect(dragZoneAt({ ...base, kind: 'none' })).toBe('none');
  });
});

describe('Which sidebar rows refuse a task', () => {
  const open = { activeListId: 'smart_my_day', selectedProjectId: null };

  it('knows the rows that take a task by their drop id', () => {
    for (const id of ['list:smart_anytime', 'area:a1', 'project:p1', 'tag:t1']) {
      expect(isSidebarDropId(id)).toBe(true);
    }
    for (const id of ['tile:project:p1', 'scheduler-grid', 'my-day-list-drop-zone', null, undefined]) {
      expect(isSidebarDropId(id)).toBe(false);
    }
  });

  it('refuses the row of the open view, All Tasks and Completed', () => {
    expect(refusesDrop({ ...open, overId: 'list:smart_my_day' })).toBe(true);
    expect(refusesDrop({ ...open, overId: 'list:smart_all' })).toBe(true);
    expect(refusesDrop({ ...open, overId: 'list:smart_completed' })).toBe(true);
    expect(refusesDrop({ ...open, overId: 'list:smart_anytime' })).toBe(false);
    expect(refusesDrop({ ...open, overId: 'project:p1' })).toBe(false);
  });

  it('knows the row of an open area, tag and project', () => {
    expect(refusesDrop({ activeListId: 'area:a1', selectedProjectId: null, overId: 'area:a1' })).toBe(true);
    expect(refusesDrop({ activeListId: 'area:a1', selectedProjectId: null, overId: 'area:a2' })).toBe(false);
    expect(refusesDrop({ activeListId: 'tag:t1', selectedProjectId: null, overId: 'tag:t1' })).toBe(true);
    expect(refusesDrop({ activeListId: 'project:p1', selectedProjectId: null, overId: 'project:p1' })).toBe(true);
    expect(
      refusesDrop({ activeListId: 'view_projects', selectedProjectId: 'p2', overId: 'project:p2' })
    ).toBe(true);
    expect(
      refusesDrop({ activeListId: 'view_projects', selectedProjectId: 'p2', overId: 'project:p1' })
    ).toBe(false);
    expect(ownRowIds('view_projects', null)).toEqual(['list:view_projects']);
  });

  it('refuses Important only for a task that already has its star', () => {
    expect(refusesDrop({ ...open, overId: 'list:smart_important', task: task({ is_starred: 1 }) })).toBe(true);
    expect(refusesDrop({ ...open, overId: 'list:smart_important', task: task({ is_starred: 0 }) })).toBe(false);
    expect(refusesDrop({ ...open, overId: 'list:smart_important', task: null })).toBe(false);
  });

  it('refuses nothing that is not a sidebar row, such as an area page tile or the time grid', () => {
    expect(refusesDrop({ ...open, overId: 'tile:project:p1' })).toBe(false);
    expect(refusesDrop({ ...open, overId: 'scheduler-grid' })).toBe(false);
    expect(refusesDrop({ ...open, overId: null })).toBe(false);
  });

  it('is asked both by the look and by the drop, so a drop with the keyboard changes nothing either', () => {
    const app = read('src/renderer/App.tsx');
    expect(app.match(/refusesDrop\(\{/g)?.length).toBe(2);
    const drop = app.slice(app.indexOf('const handleAppDragEnd'));
    expect(drop.indexOf('refusesDrop({')).toBeGreaterThan(-1);
    expect(drop.indexOf('refusesDrop({')).toBeLessThan(drop.indexOf("overIdStr.startsWith('list:')"));
  });
});

describe('The card shrinking to a box', () => {
  it('shrinks only over a sidebar row that takes the task, and never with the keyboard', () => {
    const on = { zone: 'sidebar' as const, keyboard: false, overId: 'project:p1', refused: false };
    expect(shouldShrink(on)).toBe(true);
    expect(shouldShrink({ ...on, zone: 'main' })).toBe(false);
    expect(shouldShrink({ ...on, keyboard: true })).toBe(false);
    expect(shouldShrink({ ...on, refused: true })).toBe(false);
    expect(shouldShrink({ ...on, overId: null })).toBe(false);
    expect(shouldShrink({ ...on, overId: 'tile:project:p1' })).toBe(false);
  });

  it('keeps the point the card was held by under the pointer', () => {
    const width = 320;
    const height = 44;
    for (const grab of [
      { x: 0, y: 0 },
      { x: 160, y: 22 },
      { x: 300, y: 40 },
    ]) {
      const text = shrinkTransform(width, height, grab, 25, 15);
      const [, moveX, moveY, scaleX, scaleY] = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+), ([\d.]+)\)/.exec(
        text
      )!.map(Number) as unknown as number[];
      // The card turns about its middle, then moves
      const x = width / 2 + moveX + scaleX * (grab.x - width / 2);
      const y = height / 2 + moveY + scaleY * (grab.y - height / 2);
      expect(Math.abs(x - grab.x)).toBeLessThan(0.1);
      expect(Math.abs(y - grab.y)).toBeLessThan(0.1);
      expect(Math.abs(scaleX * width - 25)).toBeLessThan(0.1);
      expect(Math.abs(scaleY * height - 15)).toBeLessThan(0.1);
    }
  });

  it('holds a grab point outside the card to the card', () => {
    expect(shrinkTransform(200, 40, { x: 900, y: -5 }, 25, 15)).toBe(
      shrinkTransform(200, 40, { x: 200, y: 0 }, 25, 15)
    );
  });

  it('is drawn with and without the flag', () => {
    const plain = renderToStaticMarkup(React.createElement(TaskRowDragOverlay, { task: task() }));
    const shrunk = renderToStaticMarkup(
      React.createElement(TaskRowDragOverlay, { task: task(), shrunk: true })
    );
    expect(plain).toContain('data-shrunk="false"');
    expect(plain).not.toMatch(/class="[^"]*shrunk/);
    expect(shrunk).toContain('data-shrunk="true"');
    expect(shrunk).toMatch(/class="[^"]*shrunk/);
  });

  it('is found on the page by the live card only, not by the copy that finishes the drop', () => {
    const live = renderToStaticMarkup(React.createElement(TaskRowDragOverlay, { task: task() }));
    const copy = renderToStaticMarkup(
      React.createElement(TaskRowDragOverlay, { task: task(), landing: true })
    );
    expect(live).toContain('data-drag-card="live"');
    expect(copy).not.toContain('data-drag-card');
  });
});

describe('Where the box slides to', () => {
  it('moves the middle of the box to the middle of the row', () => {
    expect(
      slideOffset({ left: 100, top: 200, width: 25, height: 15 }, { left: 8, top: 100, width: 200, height: 32 })
    ).toEqual({ x: 108 - 112.5, y: 116 - 207.5 });
  });
});

describe('The drag state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useDragUiStore.getState().end();
    useDragUiStore.setState({ landing: null, popId: null, popPhase: null });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const landing = {
    mode: 'slide' as const,
    task: task(),
    rect: { left: 10, top: 10, width: 200, height: 40 },
    startTransform: 'none',
    shrunk: true,
    grab: null,
    targetId: 'project:p1',
  };

  it('starts on the main view, follows the pointer and the row under it, and is empty again at the end', () => {
    const store = useDragUiStore.getState();
    store.begin({ kind: 'task', keyboard: false, grab: { x: 4, y: 6 } });
    expect(useDragUiStore.getState()).toMatchObject({ kind: 'task', zone: 'main', keyboard: false });

    store.setZone('sidebar');
    store.setOver('project:p1', null, false);
    expect(useDragUiStore.getState()).toMatchObject({ zone: 'sidebar', overId: 'project:p1', overRefused: false });

    store.setOver('list:smart_all', 'group-a', true);
    expect(useDragUiStore.getState()).toMatchObject({ overGroupKey: 'group-a', overRefused: true });

    store.end();
    expect(useDragUiStore.getState()).toMatchObject({
      kind: 'none',
      zone: 'none',
      grab: null,
      overId: null,
      overRefused: false,
    });
  });

  it('keeps a landing and a pop that are playing when the drag ends', () => {
    const store = useDragUiStore.getState();
    store.begin({ kind: 'task', keyboard: false, grab: null });
    store.beginLanding(landing);
    store.end();
    expect(useDragUiStore.getState().landing?.targetId).toBe('project:p1');
    expect(useDragUiStore.getState().popId).toBe('project:p1');
  });

  it('lets the number pop only after the box has landed, and once', () => {
    const store = useDragUiStore.getState();
    store.beginLanding(landing);
    expect(useDragUiStore.getState()).toMatchObject({ popId: 'project:p1', popPhase: 'waiting' });

    store.finishLanding(useDragUiStore.getState().landing!.id);
    expect(useDragUiStore.getState().landing).toBeNull();
    expect(useDragUiStore.getState()).toMatchObject({ popId: 'project:p1', popPhase: 'landed' });

    store.clearPop(useDragUiStore.getState().popToken);
    expect(useDragUiStore.getState()).toMatchObject({ popId: null, popPhase: null });
  });

  it('gives up waiting for a number that never rises', () => {
    useDragUiStore.getState().landNow('list:smart_anytime');
    expect(useDragUiStore.getState().popPhase).toBe('landed');
    vi.advanceTimersByTime(3000);
    expect(useDragUiStore.getState()).toMatchObject({ popId: null, popPhase: null });
  });

  it('takes the pop back when the card fades instead of landing, and when the question is cancelled', () => {
    const store = useDragUiStore.getState();
    store.beginLanding({ ...landing, mode: 'fade', targetId: null });
    expect(useDragUiStore.getState().popId).toBeNull();

    store.beginLanding({ ...landing, mode: 'wait' });
    expect(useDragUiStore.getState().popPhase).toBe('waiting');
    store.setLandingMode('back');
    expect(useDragUiStore.getState()).toMatchObject({ popId: null, popPhase: null });
    expect(useDragUiStore.getState().landing).toMatchObject({ mode: 'back', shrunk: false });
  });

  it('ignores the end of a landing that was replaced', () => {
    const store = useDragUiStore.getState();
    store.beginLanding(landing);
    const first = useDragUiStore.getState().landing!.id;
    store.beginLanding({ ...landing, targetId: 'project:p2' });
    store.finishLanding(first);
    expect(useDragUiStore.getState().landing?.targetId).toBe('project:p2');
  });

  it('pops the number only when it has gone up since the drop', () => {
    expect(shouldPop(6, 7)).toBe(true);
    expect(shouldPop(6, 6)).toBe(false);
    expect(shouldPop(6, 5)).toBe(false);
    expect(shouldPop(null, 7)).toBe(false);
  });

  it('pops at the moment the box has landed and the number is above what it showed before the drop', () => {
    expect(popNow('landed', 6, 7)).toBe(true);
    // the number rose in the same moment as the drop: it waits for the box, and pops at the landing
    expect(popNow('waiting', 6, 7)).toBe(false);
    // landed, but the number has not risen (yet)
    expect(popNow('landed', 6, 6)).toBe(false);
    expect(popNow('landed', 6, 5)).toBe(false);
    // no drop on this row
    expect(popNow(null, 6, 7)).toBe(false);
    expect(popNow('landed', null, 7)).toBe(false);
  });

  it('keeps a pop that a drop with the keyboard armed when the fading card is gone', () => {
    const store = useDragUiStore.getState();
    store.beginLanding({ ...landing, mode: 'fade', targetId: null });
    store.landNow('list:smart_anytime');
    store.finishLanding(useDragUiStore.getState().landing!.id);
    expect(useDragUiStore.getState().landing).toBeNull();
    expect(useDragUiStore.getState()).toMatchObject({ popId: 'list:smart_anytime', popPhase: 'landed' });
  });

  it('is told where the card is held once dnd-kit has measured the row, not when the drag starts', () => {
    const store = useDragUiStore.getState();
    store.begin({ kind: 'task', keyboard: false, grab: null });
    store.setGrab({ x: 40, y: 12 });
    expect(useDragUiStore.getState().grab).toEqual({ x: 40, y: 12 });
    store.end();
    expect(useDragUiStore.getState().grab).toBeNull();

    // dnd-kit leaves the row's rectangle empty inside the start handler, so the handler must not use it
    const app = read('src/renderer/App.tsx');
    const start = app.slice(app.indexOf('const handleAppDragStart'), app.indexOf('const resetDragUi'));
    expect(start).not.toMatch(/rect\.current\.initial/);
    expect(read('src/renderer/components/DragLayer/DragZoneWatcher.tsx')).toMatch(/setGrab\(/);
  });
});

describe('The area function of a view with several drop areas', () => {
  it('clears the area under the pointer and dims the rest while the pointer is over the main view', () => {
    expect(areaLook('main', 'group-a', 'group-a')).toBe('clear');
    expect(areaLook('main', 'group-a', 'group-b')).toBe('dim');
    expect(areaLook('main', null, 'group-b')).toBe('dim');
  });

  it('dims a part that is never cleared, such as a title, whatever is under the pointer', () => {
    expect(areaLook('main', 'group-a', null)).toBe('dim');
    expect(areaLook('main', null, null)).toBe('dim');
  });

  it('marks nothing while the pointer is over the sidebar or nothing is carried', () => {
    expect(areaLook('sidebar', 'group-a', 'group-a')).toBeUndefined();
    expect(areaLook('none', null, 'group-a')).toBeUndefined();
  });
});

describe('Waiting For and tags follow to the subtasks', () => {
  const drop = read('src/renderer/App.tsx').slice(read('src/renderer/App.tsx').indexOf('const handleAppDragEnd'));

  it('puts the open subtasks on Waiting For with the task, and not the finished ones', () => {
    const waiting = drop.slice(drop.indexOf("targetListId === 'smart_waiting_for'"), drop.indexOf("targetListId === 'list_inbox'"));
    expect(waiting).toMatch(/const waitingIds = \[\s*activeTaskId,\s*\.\.\.descendantIds\.filter/);
    expect(waiting).toMatch(/is_completed !== 1/);
    expect(waiting).toMatch(/for \(const id of waitingIds\)/);
    expect(waiting).toMatch(/setWaiting\(\{ taskId: id,/);
  });

  it('reads the tags of the task and its subtasks before it works out who lacks the tag', () => {
    const tag = drop.slice(drop.indexOf("overIdStr.startsWith('tag:')"));
    expect(tag.indexOf('loadTagsForTask')).toBeGreaterThan(-1);
    expect(tag.indexOf('loadTagsForTask')).toBeLessThan(tag.indexOf('tagTargets('));
  });
});

describe('Starring and tagging a task with its subtasks', () => {
  it('stars the tasks that have no star yet and never takes one away', () => {
    const byId = { a: { is_starred: 0 }, b: { is_starred: 1 }, c: { is_starred: 0 } };
    expect(starTargets(['a', 'b', 'c', 'gone'], byId)).toEqual(['a', 'c']);
  });

  it('tags the tasks that lack the tag', () => {
    const tagged = { a: ['t1'], b: ['t2'], c: undefined };
    expect(tagTargets(['a', 'b', 'c'], 't1', tagged)).toEqual(['b', 'c']);
  });
});

describe('The sidebar row', () => {
  const list: List = {
    id: 'smart_my_day',
    name: 'My Day',
    icon: null,
    color: null,
    background_type: 'none',
    background_value: null,
    sort_order: 1,
    is_smart: 1,
    notification_enabled: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };
  const render = (props: Record<string, unknown>) =>
    renderToStaticMarkup(
      React.createElement(ListItem, { list, isActive: false, taskCount: 6, showCount: true, onClick: () => {}, ...props })
    );

  it('names its drop id, so the card can slide to it', () => {
    expect(render({ droppableId: 'list:smart_my_day' })).toContain('data-drop-id="list:smart_my_day"');
  });

  it('is plain at rest: not white, and its number does not pop', () => {
    const html = render({ droppableId: 'list:smart_my_day' });
    expect(html).not.toMatch(/class="[^"]*dropLit/);
    expect(html).not.toMatch(/rowCountPop/);
    expect(html).toContain('>6</span>');
  });
});

describe('The new styles', () => {
  const listItem = read('src/renderer/features/sidebar/ListItem.module.css');
  const sidebar = read('src/renderer/features/sidebar/Sidebar.module.css');
  const layout = read('src/renderer/styles/layout.module.css');
  const overlay = read('src/renderer/features/tasks/TaskRowDragOverlay.module.css');
  const landingCss = read('src/renderer/components/DragLayer/DragLanding.module.css');

  const added: Array<[string, string, string]> = [
    ['ListItem .dropLit', listItem, '.dropLit,\n.dropLit:hover'],
    ['ListItem .rowCountPop', listItem, '.rowCountPop'],
    ['ListItem @keyframes countPop', listItem, '@keyframes countPop'],
    ['Sidebar .areaHeadLit', sidebar, '.areaHeadLit,\n.areaHeadLit:hover'],
    ['layout veil', layout, '.mainCol::after,\n.sidebarCol::after'],
    [
      'layout veil on',
      layout,
      ".shellGrid[data-drag-zone='main']:not([data-drag-kind='block']) .mainCol::after,\n.shellGrid[data-drag-zone='sidebar'] .sidebarCol::after",
    ],
    ['layout areas off', layout, '.shellGrid[data-drag-zone] .mainCol:has([data-drag-areas])::after'],
    ['layout dim area', layout, "[data-drag-area='dim']::after"],
    ['overlay .preview', overlay, '.preview'],
    ['overlay .preview > *', overlay, '.preview > *'],
    ['overlay .shrunk', overlay, '.shrunk'],
    ['overlay .shrunk > *', overlay, '.shrunk > *'],
    ['landing .landing', landingCss, '.landing'],
  ];

  it.each(added)('%s exists and breaks none of the rules', (_name, css, selector) => {
    const body = ruleBody(css, selector);
    expect(body, `${selector} was not found`).not.toBe('');
    expect(brokenRules(body)).toEqual([]);
  });

  it('turns the dashed blue outline of a sidebar row into the white row', () => {
    expect(listItem).not.toContain('dropTargetActive');
    expect(ruleBody(listItem, '.dropLit,\n.dropLit:hover')).toContain('var(--surface-overlay)');
    expect(ruleBody(listItem, '.dropLit,\n.dropLit:hover')).toContain('var(--z-drag-lift)');
    expect(ruleBody(sidebar, '.areaHeadLit,\n.areaHeadLit:hover')).toContain('var(--surface-overlay)');
  });

  it('keeps the number markup that other tests look for', () => {
    expect(read('src/renderer/features/sidebar/ListItem.tsx')).toContain('{taskCount}');
  });

  it('puts the layer on the main view and on the sidebar column, which then holds its own corner', () => {
    expect(ruleBody(layout, '.sidebarCol')).toContain('position: relative');
    expect(ruleBody(layout, '.mainCol::after,\n.sidebarCol::after')).toContain('pointer-events: none');
    expect(ruleBody(layout, '.mainCol::after,\n.sidebarCol::after')).toContain('var(--z-overlay)');
  });

  it('keeps the dark layer off a time block drag and off a view that dims its own areas', () => {
    expect(layout).toContain(":not([data-drag-kind='block'])");
    expect(ruleBody(layout, '.shellGrid[data-drag-zone] .mainCol:has([data-drag-areas])::after')).toContain(
      'opacity: 0'
    );
  });

  it('shows the box in the accent colour with nothing inside it', () => {
    expect(ruleBody(overlay, '.shrunk')).toContain('var(--accent)');
    expect(ruleBody(overlay, '.shrunk > *')).toContain('opacity: 0');
  });
});

describe('The new tokens', () => {
  const light = tokens.slice(0, tokens.indexOf('@media (prefers-color-scheme: dark)'));
  const darkSystem = tokens.slice(
    tokens.indexOf('@media (prefers-color-scheme: dark)'),
    tokens.indexOf("[data-theme='dark'] {")
  );
  const darkChosen = tokens.slice(tokens.indexOf("[data-theme='dark'] {"));
  const dark = ['--drag-veil', '--drag-source-opacity', '--drag-card-shadow'];

  it('are all in the light block', () => {
    for (const name of [
      ...dark,
      '--drag-shrink-width',
      '--drag-shrink-height',
      '--motion-drag-fade',
      '--motion-drag-shrink',
      '--motion-drag-drop',
      '--motion-count-pop',
      '--z-drag-lift',
    ]) {
      expect(light, name).toMatch(new RegExp(`\\n\\s+${name}:`));
    }
  });

  it('give the box the size of 25 by 15 pixels', () => {
    expect(light).toMatch(/--drag-shrink-width: 25px;/);
    expect(light).toMatch(/--drag-shrink-height: 15px;/);
  });

  it('have their own values in both dark blocks, in the same place', () => {
    const order = (block: string): string[] =>
      [...block.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]).filter((name) => dark.includes(name));
    expect(order(darkSystem)).toEqual(dark);
    expect(order(darkChosen)).toEqual(dark);
    expect(darkSystem).toContain('--drag-veil: rgba(0, 0, 0, 0.3);');
    expect(darkChosen).toContain('--drag-veil: rgba(0, 0, 0, 0.3);');
  });

  it('lift a sidebar row one step above the dark layer', () => {
    expect(light).toContain('--z-drag-lift: calc(var(--z-overlay) + 1);');
  });
});

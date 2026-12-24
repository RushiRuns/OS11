import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  plannedGroupLook,
  plannedGroupLookIn,
} from '../../src/renderer/features/lists/PlannedDateGroup.js';
import { withEmptyDays } from '../../src/renderer/features/lists/withEmptyDays.js';
import { useDragUiStore } from '../../src/renderer/stores/dragUiStore.js';
import type { PlannedGroup } from '../../src/renderer/hooks/usePlannedGroups.js';
import { blockListLook } from '../../src/renderer/features/tasks/TaskList.js';
import { TimeBlockDragOverlay } from '../../src/renderer/features/lists/scheduler/TimeBlockDragOverlay.js';
import type { DragKind, DragZone } from '../../src/renderer/features/tasks/dragRules.js';
import {
  UNASSIGNED_COLUMN,
  boardAreaLook,
  boardClearColumnKey,
  boardColumnKey,
  boardFollowerIds,
} from '../../src/renderer/features/projects/ProjectBoardView.js';
import { BoardCard } from '../../src/renderer/features/projects/BoardCard.js';
import { BoardColumn } from '../../src/renderer/features/projects/BoardColumn.js';
import type { Section, Task } from '../../src/shared/types/index.js';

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

// ---- Planned: the look of the days, the title area, the calendar and the new task bar ----

const lists = 'src/renderer/features/lists';
const plannedSource = (file: string): string => read(`${lists}/${file}`).replace(/\r\n/g, '\n');
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const day = (
  kind: PlannedGroup['kind'],
  key: string,
  taskIds: string[] = ['a']
): PlannedGroup => ({ key, kind, label: key, taskIds });

const overdue = day('overdue', 'overdue:2026-12-21');
const overdueEarlier = day('overdue', 'overdue:2026-12-20');
const today = day('today', 'today');
const tomorrow = day('tomorrow', 'tomorrow');
const wednesday = day('this-week', 'this-week:2026-12-25');
const nextWeek = day('next-week', 'next-week');
const later = day('later', 'later:2027-02');
const allDays = [overdue, overdueEarlier, today, tomorrow, wednesday, nextWeek, later];

describe('Planned: the look of each day while a task is carried (plan 79)', () => {
  it('never clears Overdue, whichever key is hovered, not even its own', () => {
    for (const hovered of [null, 'today', 'tomorrow', 'next-week', overdue.key, overdueEarlier.key, 'overdue:']) {
      expect(plannedGroupLook('main', hovered, overdue)).toBe('dim');
      expect(plannedGroupLook('main', hovered, overdueEarlier)).toBe('dim');
    }
  });

  it('clears only the hovered day, and every other day is dim', () => {
    for (const hovered of allDays.filter((group) => group.kind !== 'overdue')) {
      const looks = allDays.map((group) => plannedGroupLook('main', hovered.key, group));
      expect(looks.filter((look) => look === 'clear')).toHaveLength(1);
      expect(plannedGroupLook('main', hovered.key, hovered)).toBe('clear');
      for (const group of allDays) {
        if (group !== hovered) expect(plannedGroupLook('main', hovered.key, group)).toBe('dim');
      }
    }
  });

  it('leaves every day dim when the pointer is over Overdue, so nothing is clear', () => {
    const looks = allDays.map((group) => plannedGroupLook('main', overdue.key, group));
    expect(looks).not.toContain('clear');
    expect(looks.every((look) => look === 'dim')).toBe(true);
  });

  it('leaves every day dim before the first hover has been heard of', () => {
    expect(allDays.map((group) => plannedGroupLook('main', null, group))).toEqual(
      allDays.map(() => 'dim')
    );
  });

  it('clears an empty "Nothing planned" day when it is the hovered one', () => {
    const shown = withEmptyDays([{ ...today, dateISO: '2026-12-23' }, nextWeek], '2026-12-23');
    const empties = shown.filter((group) => group.taskIds.length === 0);
    expect(empties.length).toBeGreaterThan(1);
    for (const empty of empties) {
      expect(plannedGroupLook('main', empty.key, empty)).toBe('clear');
      for (const group of shown) {
        if (group !== empty) expect(plannedGroupLook('main', empty.key, group)).toBe('dim');
      }
    }
  });

  it('marks nothing outside the main view (over the sidebar, or no drag)', () => {
    for (const zone of ['sidebar', 'none'] as const) {
      for (const group of allDays) {
        expect(plannedGroupLook(zone, group.key, group)).toBeUndefined();
        expect(plannedGroupLook(zone, null, group)).toBeUndefined();
      }
    }
  });
});

describe('Planned: the look a heading or row reads from the drag store (plan 79)', () => {
  const looksNow = (): string[] =>
    allDays.map((group) => plannedGroupLookIn(useDragUiStore.getState(), group) ?? 'none');

  afterEach(() => {
    useDragUiStore.getState().end();
  });

  it('is unmarked while nothing is carried', () => {
    expect(looksNow()).toEqual(allDays.map(() => 'none'));
  });

  it('clears the hovered day and dims the rest of the main view while a task is carried', () => {
    useDragUiStore.getState().begin({ kind: 'task', keyboard: false, grab: null });
    useDragUiStore.getState().setOver('droppable-row-t1', tomorrow.key, false);
    expect(looksNow()).toEqual(allDays.map((group) => (group === tomorrow ? 'clear' : 'dim')));
  });

  it('keeps Overdue dim and clears no day while the pointer is over Overdue', () => {
    useDragUiStore.getState().begin({ kind: 'task', keyboard: false, grab: null });
    useDragUiStore.getState().setOver('droppable-header-overdue-2026-12-21', overdue.key, false);
    expect(looksNow()).toEqual(allDays.map(() => 'dim'));
  });

  it('marks nothing over the sidebar', () => {
    useDragUiStore.getState().begin({ kind: 'task', keyboard: false, grab: null });
    useDragUiStore.getState().setOver('droppable-row-t1', tomorrow.key, false);
    useDragUiStore.getState().setZone('sidebar');
    expect(looksNow()).toEqual(allDays.map(() => 'none'));
  });

  it('marks nothing while a time block is carried, which has no dark layer', () => {
    useDragUiStore.getState().begin({ kind: 'block', keyboard: false, grab: null });
    useDragUiStore.getState().setOver('droppable-row-t1', tomorrow.key, false);
    expect(looksNow()).toEqual(allDays.map(() => 'none'));
  });

  it('is read by a heading and a row as a word, so a hover draws only the days whose look changes', () => {
    const source = plannedSource('PlannedDateGroup.tsx');
    expect(source).toContain('useDragUiStore((state) => plannedGroupLookIn(state, group))');
    expect(source).toContain("state.kind === 'block' ? 'none' : state.zone");
    expect(source).toContain('state.overGroupKey');
  });
});

describe('Planned: the days carry the marks, and the picked row is at 35% (plan 79)', () => {
  const timeline = plannedSource('PlannedTimeline.tsx');
  const group = plannedSource('PlannedDateGroup.tsx');

  it('has no inline opacity on a row, so only the card\'s own rule makes the picked row 35%', () => {
    expect(timeline).not.toContain('isDragging');
    expect(timeline).not.toMatch(/opacity\s*:/);
    expect(timeline).not.toMatch(/style=\{\{\s*opacity/);
  });

  it('marks the box each heading and row is placed in, the same for both of a day', () => {
    expect(timeline).toContain('const look = usePlannedGroupLook(group);');
    expect(timeline).toContain('data-drag-area={look}');
    expect(timeline).toMatch(/<div\s+ref=\{measure\}\s+data-index=\{index\}\s+data-drag-area=\{look\}\s+className=\{styles\.virtualItem\}/);
    const mapped = timeline.slice(timeline.indexOf('virtualizer.getVirtualItems().map'));
    expect(mapped).toContain('<PlannedPiece');
    expect(mapped).toContain('group={item.group}');
    expect(mapped).toContain('measure={virtualizer.measureElement}');
    expect(mapped).toContain('key={item.key}');
  });

  it('keeps the placement of the box: its measure, its index and its translate', () => {
    expect(timeline).toContain('style={{ transform: `translateY(${start}px)` }}');
    expect(timeline).toMatch(/<PlannedPiece[\s\S]*?index=\{virtualItem\.index\}[\s\S]*?start=\{virtualItem\.start\}/);
  });

  it('keeps the context menu with its due date and priority', () => {
    const menu = /<TaskContextMenu\s[\s\S]*?\/>/.exec(timeline)?.[0] ?? '';
    expect(menu).toContain('onSetDueDate=');
    expect(menu).toContain('onSetPriority=');
  });

  it('marks nothing inside the heading, so the day number under a row\'s layer is not darkened twice', () => {
    expect(group).not.toContain('data-drag-area');
    expect(plannedSource('PlannedDateGroup.module.css')).not.toContain('data-drag-area');
  });

  it('keeps the solid hover tints inside the clear day and the not-allowed cursor of Overdue', () => {
    const css = plannedSource('PlannedTimeline.module.css');
    expect(ruleBody(css, '.dropActiveRow')).toContain('background-color: var(--accent-muted)');
    expect(ruleBody(css, '.invalidDropRow')).toContain('cursor: not-allowed;');
    const heading = plannedSource('PlannedDateGroup.module.css');
    expect(ruleBody(heading, '.dropActive')).toContain('background-color: var(--accent-muted)');
    expect(ruleBody(heading, '.invalidDropActive')).toContain('background-color: var(--color-danger-muted)');
    expect(ruleBody(heading, '.invalidDropActive')).toContain('cursor: not-allowed;');
    expect(ruleBody(heading, '.overdue .large,\n.overdue .small')).toContain('color: var(--color-danger)');
  });
});

describe('Planned: the title, the calendar and the new task bar dim in the list (plan 79)', () => {
  const view = plannedSource('PlannedView.tsx');

  it('turns the whole-view layer off in the list only, where the parts carry their own', () => {
    expect(view).toContain(
      '<div className={styles.container} data-drag-areas={isWeek ? undefined : \'\'}>'
    );
  });

  it('reads the zone in a box of its own, so a change of zone does not draw the whole screen', () => {
    expect(view).toContain('const look = areaLook(useAreaZone(), null, null);');
    expect(view).toContain('data-drag-area={look}');
    const body = view.slice(view.indexOf('export function PlannedView('));
    expect(body).not.toContain('useAreaZone');
  });

  it('dims the title and its tools as one box', () => {
    expect(view).toContain('<DimPart as="header" className={styles.headerRow}>');
    expect(view).toMatch(/<\/DimPart>\s*\{\/\* Main Two-Panel Content Area \*\/\}/);
  });

  it('puts the calendar in a box that dims, inside the branch that is not the week', () => {
    const branch = view.slice(view.indexOf('{isCalendarOpen && ('));
    expect(branch).toMatch(/isWeek \? null : \(\s*<DimPart as="div" className=\{styles\.calendarDrag\}>\s*<PlannedMiniCalendar/);
  });

  it('lays a dim box over the new task bar in the list, and not in the week', () => {
    expect(view).toContain('{!isWeek && <DimPart as="div" className={styles.newTaskDrag} decoration />}');
    expect(view).toContain('aria-hidden={decoration ? true : undefined}');
  });

  it('keeps what the earlier tests of this screen look for', () => {
    expect(view).toContain('state.visibleMap?.[CALENDAR_ID] ?? false');
    expect(view).toContain('disabled={isDetailOpen}');
    expect(view).toContain('Everything with a date');
  });
});

describe('Planned: the new CSS rules follow the project rules (plan 79)', () => {
  const timeline = plannedSource('PlannedTimeline.module.css');
  const view = plannedSource('PlannedView.module.css');

  it('gives the box of a day a dark layer that reaches over the side padding', () => {
    const body = ruleBody(timeline, ".virtualItem[data-drag-area='dim']::after");
    expect(oneLine(body)).toBe('inset: 0 calc(-1 * var(--view-padding-x));');
    expect(brokenRules(body)).toEqual([]);
  });

  it('keeps the box of a day positioned, which the dark layer needs, and the rest of its rule', () => {
    const body = ruleBody(timeline, '.virtualItem');
    expect(body).toContain('position: absolute');
    expect(body).toContain('width: 100%');
    expect(brokenRules(body)).toEqual([]);
  });

  it('has no !important left in the timeline sheet', () => {
    expect(timeline).not.toContain('!important');
    expect(brokenRules(ruleBody(timeline, '.invalidDropRow'))).toEqual([]);
  });

  it('positions the title box and covers the room around it, line included', () => {
    const header = ruleBody(view, '.headerRow');
    expect(header).toContain('position: relative');
    expect(header).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(header).toContain('var(--view-padding-x)');
    expect(brokenRules(header)).toEqual([]);

    const body = ruleBody(view, ".headerRow[data-drag-area='dim']::after");
    expect(oneLine(body)).toBe(
      'inset: calc(-1 * var(--view-header-padding-top)) calc(-1 * var(--view-padding-x)) calc(-1 * var(--view-header-padding-bottom) - 1px);'
    );
    expect(brokenRules(body)).toEqual([]);
  });

  it('gives the calendar a box that is positioned and as tall as the column', () => {
    const body = ruleBody(view, '.calendarDrag');
    expect(body).toContain('position: relative');
    expect(body).toContain('flex: none');
    // It stretches with the column, so its layer also covers the space under the calendar
    expect(body).not.toContain('align-self');
    expect(body).not.toMatch(/margin|padding|width|height/);
    expect(brokenRules(body)).toEqual([]);
  });

  it('gives the new task bar a box over it that the dark layer can sit above the bar in', () => {
    const body = ruleBody(view, '.newTaskDrag');
    expect(body).toContain('position: absolute');
    expect(body).toContain('right: 0');
    expect(body).toContain('bottom: 0');
    expect(body).toContain('left: 0');
    expect(body).toContain('height: var(--new-task-bar-height)');
    expect(body).toContain('pointer-events: none');
    // A z-index or a transform would make a layer of its own, and the dark layer would stay below the bar
    expect(body).not.toMatch(/z-index|transform|opacity|filter|isolation/);
    expect(brokenRules(body)).toEqual([]);
  });

  it('adds no hex, rgb, gradient, !important or unknown variable to either sheet', () => {
    for (const css of [timeline, view]) {
      expect(css).not.toMatch(/!important/);
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/rgba?\(/);
      expect(css).not.toMatch(/gradient\(/);
    }
    for (const selector of [
      ".virtualItem[data-drag-area='dim']::after",
      '.virtualItem',
    ]) {
      expect(brokenRules(ruleBody(timeline, selector)), selector).toEqual([]);
    }
    for (const selector of [
      '.headerRow',
      ".headerRow[data-drag-area='dim']::after",
      '.calendarDrag',
      '.newTaskDrag',
    ]) {
      expect(brokenRules(ruleBody(view, selector)), selector).toEqual([]);
    }
  });
});

// ---- My Day schedule: the list while a block is carried, the panel, the floating block, the pill ----

const scheduler = read('src/renderer/features/lists/scheduler/SchedulerPanel.module.css').replace(/\r\n/g, '\n');
const listCss = read('src/renderer/features/tasks/TaskList.module.css').replace(/\r\n/g, '\n');
const listSource = read('src/renderer/features/tasks/TaskList.tsx');

describe('My Day schedule: the look of the My Day list while a time block is carried', () => {
  it('is clear while the block is over the list, and dim anywhere else', () => {
    expect(blockListLook('block', 'main', 'my-day-list-drop-zone')).toBe('clear');
    expect(blockListLook('block', 'main', 'scheduler-grid')).toBe('dim');
    expect(blockListLook('block', 'main', null)).toBe('dim');
    expect(blockListLook('block', 'main', 'list:smart_inbox')).toBe('dim');
  });

  it('has no look before the drag is over the main view', () => {
    expect(blockListLook('block', 'none', null)).toBeUndefined();
    expect(blockListLook('block', 'sidebar', 'my-day-list-drop-zone')).toBeUndefined();
  });

  it('is not drawn for any other kind of drag, so their whole-view layer is not touched', () => {
    const others: DragKind[] = ['none', 'task', 'to-place'];
    const zones: DragZone[] = ['none', 'main', 'sidebar'];
    for (const kind of others) {
      for (const zone of zones) {
        expect(blockListLook(kind, zone, 'my-day-list-drop-zone')).toBeUndefined();
        expect(blockListLook(kind, zone, null)).toBeUndefined();
      }
    }
  });

  it('is put on the root of the list, only in My Day, and never switches the whole-view layer off', () => {
    expect(listSource).toContain('data-drag-area={blockLook}');
    expect(listSource).toContain(
      'isMyDay ? blockListLook(state.kind, state.zone, state.overId) : undefined'
    );
    // data-drag-areas (the switch that turns the whole-view layer off) is still only set for groups
    expect(listSource.match(/data-drag-areas/g)).toHaveLength(1);
    expect(listSource).toContain("data-drag-areas={groupBy !== 'none' ? '' : undefined}");
  });

  it('keeps the pill words, and the list droppable that the look follows', () => {
    expect(listSource).toContain('Drop to unschedule');
    expect(listSource).toContain("id: 'my-day-list-drop-zone'");
  });

  it('lets the veil sit on a part that does not scroll (the root), not on the scroll box', () => {
    const root = ruleBody(listCss, '.taskListContainer');
    expect(root).toContain('position: relative;');
    expect(root).not.toContain('overflow-y');
    expect(ruleBody(listCss, '.virtualScrollArea')).toContain('overflow-y: auto;');
    const rootTag = listSource.slice(
      listSource.indexOf('className={styles.taskListContainer}'),
      listSource.indexOf('{/* Title and tools')
    );
    expect(rootTag).toContain('data-drag-area={blockLook}');
    const scrollTag = listSource.slice(
      listSource.indexOf('ref={setCombinedListRef}'),
      listSource.indexOf('Drop to unschedule')
    );
    expect(scrollTag).not.toContain('data-drag-area');
  });
});

describe('My Day schedule: the style rules of the schedule panel', () => {
  const rules = [
    '.dragOverlayBlock',
    '.dragOverlayOverGrid',
    '.dragOverlayOverList',
    '.dragOverlayOutside',
    '.timeBlock[data-dragging="true"]',
    '.timeBlock[data-dragging="true"] .resizeHandleTop,\n.timeBlock[data-dragging="true"] .resizeHandleBottom',
    '.toPlaceRowDragging',
  ];

  for (const selector of rules) {
    it(`has ${JSON.stringify(selector)}, free of !important, hex, rgb, gradients and missing variables`, () => {
      const body = ruleBody(scheduler, selector);
      expect(body).not.toBe('');
      expect(brokenRules(body)).toEqual([]);
    });
  }

  it('fades the block that is moved to 35% in place, instead of hiding it behind a dashed box', () => {
    const body = ruleBody(scheduler, '.timeBlock[data-dragging="true"]');
    expect(body).toContain('opacity: var(--drag-source-opacity);');
    expect(body).not.toContain('dashed');
    expect(body).not.toContain('background');
    expect(scheduler).not.toContain('[data-dragging="true"] .timeBlockContent');
    expect(scheduler).not.toContain('[data-dragging="true"] .timeBlockCheck');
  });

  it('lets a block that is let go come back up from 35%, not from nothing', () => {
    expect(ruleBody(scheduler, '.timeBlock[data-arrived="true"]')).toContain('animation: schedulerBlockLand var(--motion-default) var(--ease-out);');
    expect(scheduler).toMatch(/@keyframes schedulerBlockLand \{\s*from \{\s*opacity: var\(--drag-source-opacity\);\s*\}\s*to \{\s*opacity: 1;\s*\}\s*\}/);
    // A new block still grows in from nothing
    expect(ruleBody(scheduler, '.timeBlock[data-new="true"]')).toContain('animation: schedulerBlockIn');
  });

  it('still hides the resize grips of the block that is moved', () => {
    const body = ruleBody(
      scheduler,
      '.timeBlock[data-dragging="true"] .resizeHandleTop,\n.timeBlock[data-dragging="true"] .resizeHandleBottom'
    );
    expect(body).toContain('display: none;');
  });

  it('fades the "To place" row that the carried item came from to 35%', () => {
    expect(ruleBody(scheduler, '.toPlaceRowDragging')).toContain('opacity: var(--drag-source-opacity);');
    expect(ruleBody(scheduler, '.toPlaceRowDragging')).not.toContain('0.4');
  });

  it('draws the floating block as a soft card: no lift, no gradient, no accent fill', () => {
    const body = ruleBody(scheduler, '.dragOverlayBlock');
    expect(body).toContain('box-shadow: var(--drag-card-shadow);');
    expect(body).not.toContain('transform');
    expect(body).not.toContain('animation');
    expect(body).not.toContain('background-image');
    expect(body).not.toContain('z-index');
    expect(body).toContain('pointer-events: none;');
    expect(scheduler).not.toContain('schedulerGhostLift');
    expect(scheduler).not.toContain('linear-gradient');
  });

  it('keeps the floating block after .timeBlock, because it wins by order now', () => {
    const block = scheduler.search(/\n\.timeBlock \{/);
    const overlay = scheduler.search(/\n\.dragOverlayBlock \{/);
    expect(block).toBeGreaterThan(-1);
    expect(overlay).toBeGreaterThan(block);
    // and the three steps of its look come after it too
    expect(scheduler.search(/\n\.dragOverlayOverGrid \{/)).toBeGreaterThan(overlay);
    expect(scheduler.search(/\n\.dragOverlayOutside \{/)).toBeGreaterThan(overlay);
  });

  it('keeps the dashed name-and-time outline over the grid as it is', () => {
    expect(ruleBody(scheduler, '.ghostBlock')).toContain('dashed');
    expect(ruleBody(scheduler, '.ghostBlock')).toContain('var(--scheduler-dash-width) dashed var(--accent)');
    expect(ruleBody(scheduler, '.gridOver')).toContain('background-color: var(--surface-hover);');
  });
});

describe('My Day schedule: the panel never dims on a grab', () => {
  const files = [
    'src/renderer/features/lists/scheduler/SchedulerPanel.tsx',
    'src/renderer/features/lists/scheduler/SchedulerGrid.tsx',
    'src/renderer/features/lists/scheduler/SchedulerToPlace.tsx',
    'src/renderer/features/lists/scheduler/TimeBlock.tsx',
    'src/renderer/features/lists/scheduler/TimeBlockDragOverlay.tsx',
    'src/renderer/features/lists/scheduler/SchedulerPanel.module.css',
  ];

  for (const file of files) {
    it(`has no drag mark and no veil in ${path.basename(file)}`, () => {
      const source = read(file);
      expect(source).not.toContain('data-drag-area');
      expect(source).not.toContain('drag-veil');
    });
  }
});

describe('My Day schedule: the floating block', () => {
  const overlaySource = read('src/renderer/features/lists/scheduler/TimeBlockDragOverlay.tsx');
  const block = {
    id: 't1',
    title: 'Review the sidebar design',
    priority: 2,
    is_completed: 0,
    scheduled_start_min: 540,
    scheduled_duration_min: 60,
  } as unknown as Task;

  it('has no inline style: the classes already carry the cursor', () => {
    expect(overlaySource).not.toContain('style=');
    expect(overlaySource).not.toContain('cursor');
  });

  it('draws the title on a floating block without a style attribute', () => {
    const markup = renderToStaticMarkup(React.createElement(TimeBlockDragOverlay, { task: block }));
    expect(markup).toContain('dragOverlayBlock');
    expect(markup).toContain('Review the sidebar design');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain('style=');
  });

  it('says where it is with a class: over the grid, over the list, outside', () => {
    const over = (props: { isOverGrid?: boolean; isOverList?: boolean; isOutside?: boolean }): string =>
      renderToStaticMarkup(React.createElement(TimeBlockDragOverlay, { task: block, ...props }));
    expect(over({ isOverGrid: true })).toContain('dragOverlayOverGrid');
    expect(over({ isOverList: true })).toContain('dragOverlayOverList');
    expect(over({ isOutside: true })).toContain('dragOverlayOutside');
    expect(over({ isOutside: true })).not.toContain('style=');
  });
});

describe('My Day schedule: the "Drop to unschedule" pill and the list target', () => {
  it('builds the pill from the app tokens and keeps its words and shape', () => {
    const body = ruleBody(listCss, '.unscheduleBadge');
    expect(body).not.toBe('');
    expect(brokenRules(body)).toEqual([]);
    expect(body).toContain('var(--accent-muted)');
    expect(body).toContain('var(--surface-raised)');
    expect(body).toContain('var(--shadow-sm)');
    expect(body).toContain('z-index: var(--z-dropdown);');
    expect(body).toContain('border-radius: var(--radius-full);');
    expect(body).toContain('position: sticky;');
    expect(body).toContain('pointer-events: none;');
    expect(listSource).toContain('Drop to unschedule');
  });

  it('has no fallback colour and no fallback value on any variable in the pill', () => {
    const body = ruleBody(listCss, '.unscheduleBadge');
    expect(body).not.toMatch(/var\(--[\w-]+\s*,/);
  });

  it('draws the dashed target on the list from tokens only', () => {
    const body = ruleBody(listCss, '.unscheduleTarget');
    expect(body).not.toBe('');
    expect(brokenRules(body)).toEqual([]);
    expect(body).not.toMatch(/var\(--[\w-]+\s*,/);
    expect(body).toContain('dashed');
    expect(body).not.toContain('--accent-subtle');
  });

  it('keeps the shared fade-in that the completed part also uses', () => {
    expect(listCss).toContain('@keyframes fadeIn {');
    expect(ruleBody(listCss, '.completedSection')).toContain('fadeIn');
  });
});

// ---- Board: the clear column, the fold, the floating card, the rules ----

const boardDir = 'src/renderer/features/projects';
const cardTsx = read(`${boardDir}/BoardCard.tsx`);
const cardCss = read(`${boardDir}/BoardCard.module.css`);
const columnTsx = read(`${boardDir}/BoardColumn.tsx`);
const columnCss = read(`${boardDir}/BoardColumn.module.css`);
const viewTsx = read(`${boardDir}/ProjectBoardView.tsx`).replace(/\r\n/g, '\n');
const viewCss = read(`${boardDir}/ProjectBoardView.module.css`);
const appTsx = read('src/renderer/App.tsx');

const sections = new Set(['design', 'build', 'release']);

const card = (id: string, part: Partial<Task> = {}): Task =>
  ({
    id,
    title: `Card ${id}`,
    is_completed: 0,
    is_trashed: 0,
    parent_task_id: null,
    section_id: 'design',
    sort_order: 100,
    project_id: 'p1',
    ...part,
  }) as Task;

describe('Board: the column that is clear while a card is carried', () => {
  it('is the column the card is in', () => {
    expect(boardClearColumnKey('main', card('a', { section_id: 'build' }), sections)).toBe('build');
    expect(boardClearColumnKey('main', card('a', { section_id: 'design' }), sections)).toBe('design');
  });

  it('is "No Section" for a card with no section', () => {
    expect(boardClearColumnKey('main', card('a', { section_id: null }), sections)).toBe(UNASSIGNED_COLUMN);
    expect(boardClearColumnKey('main', { section_id: undefined }, sections)).toBe(UNASSIGNED_COLUMN);
    expect(UNASSIGNED_COLUMN).toBe('__unassigned__');
  });

  it('is "No Section" for a section that is gone, and for the card that was moved into "No Section"', () => {
    expect(boardClearColumnKey('main', card('a', { section_id: 'deleted' }), sections)).toBe(UNASSIGNED_COLUMN);
    expect(boardClearColumnKey('main', card('a', { section_id: '__unassigned__' }), sections)).toBe(
      UNASSIGNED_COLUMN
    );
  });

  it('is no column over the sidebar, or when nothing is carried', () => {
    expect(boardClearColumnKey('sidebar', card('a'), sections)).toBeNull();
    expect(boardClearColumnKey('none', card('a'), sections)).toBeNull();
    expect(boardClearColumnKey('main', null, sections)).toBeNull();
    expect(boardClearColumnKey('main', undefined, sections)).toBeNull();
  });

  it('names the column of a card the same way the board draws it', () => {
    expect(boardColumnKey('build', sections)).toBe('build');
    expect(boardColumnKey(null, sections)).toBe(UNASSIGNED_COLUMN);
    expect(boardColumnKey(undefined, sections)).toBe(UNASSIGNED_COLUMN);
    expect(boardColumnKey('', sections)).toBe(UNASSIGNED_COLUMN);
    expect(boardColumnKey('deleted', sections)).toBe(UNASSIGNED_COLUMN);
  });
});

describe('Board: which part of the board is clear and which is dim', () => {
  it('clears only the column of the card, and dims the other columns and the Add Column tile', () => {
    expect(boardAreaLook('main', 'build', 'build')).toBe('clear');
    expect(boardAreaLook('main', 'build', 'design')).toBe('dim');
    expect(boardAreaLook('main', 'build', UNASSIGNED_COLUMN)).toBe('dim');
    expect(boardAreaLook('main', 'build', null)).toBe('dim');
  });

  it('clears the "No Section" column when the card is in it', () => {
    expect(boardAreaLook('main', UNASSIGNED_COLUMN, UNASSIGNED_COLUMN)).toBe('clear');
    expect(boardAreaLook('main', UNASSIGNED_COLUMN, 'build')).toBe('dim');
  });

  it('marks nothing over the sidebar or without a card of this board', () => {
    expect(boardAreaLook('sidebar', null, 'build')).toBeUndefined();
    expect(boardAreaLook('main', null, 'build')).toBeUndefined();
    expect(boardAreaLook('main', null, null)).toBeUndefined();
    expect(boardAreaLook('none', null, null)).toBeUndefined();
  });
});

describe('Board: the subtasks that fold into a carried card', () => {
  it('are the subtasks in the same column, and not the ones in another column', () => {
    const tasks = [
      card('parent', { sort_order: 10 }),
      card('same', { parent_task_id: 'parent', sort_order: 20 }),
      card('other', { parent_task_id: 'parent', section_id: 'build', sort_order: 30 }),
      card('stranger', { sort_order: 40 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['same']);
  });

  it('go as deep as the subtasks go inside the column', () => {
    const tasks = [
      card('parent', { sort_order: 10 }),
      card('child', { parent_task_id: 'parent', sort_order: 20 }),
      card('grandchild', { parent_task_id: 'child', sort_order: 30 }),
      card('great', { parent_task_id: 'grandchild', sort_order: 40 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['child', 'grandchild', 'great']);
  });

  it('stop at a subtask that is in another column, and what hangs below it stays too', () => {
    const tasks = [
      card('parent', { sort_order: 10 }),
      card('away', { parent_task_id: 'parent', section_id: 'build', sort_order: 20 }),
      card('below', { parent_task_id: 'away', sort_order: 30 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual([]);
  });

  it('include the cards that are done, because the board draws them', () => {
    const tasks = [
      card('parent', { sort_order: 10 }),
      card('open', { parent_task_id: 'parent', sort_order: 20 }),
      card('done', { parent_task_id: 'parent', is_completed: 1, sort_order: 30 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['open', 'done']);
  });

  it('leave out the cards that are in the trash', () => {
    const tasks = [
      card('parent', { sort_order: 10 }),
      card('gone', { parent_task_id: 'parent', is_trashed: 1, sort_order: 20 }),
      card('kept', { parent_task_id: 'parent', sort_order: 30 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['kept']);
  });

  it('come in the order they have in the column, whatever the order of the list', () => {
    const tasks = [
      card('c', { parent_task_id: 'parent', sort_order: 300 }),
      card('parent', { sort_order: 10 }),
      card('a', { parent_task_id: 'parent', sort_order: 100 }),
      card('b', { parent_task_id: 'a', sort_order: 200 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['a', 'b', 'c']);
  });

  it('count a card with no section and a card with no section value as the same column', () => {
    const tasks = [
      card('parent', { section_id: null, sort_order: 10 }),
      card('one', { parent_task_id: 'parent', section_id: undefined as unknown as null, sort_order: 20 }),
      card('two', { parent_task_id: 'parent', section_id: null, sort_order: 30 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['one', 'two']);
  });

  it('count a deleted section as "No Section" too', () => {
    const tasks = [
      card('parent', { section_id: null, sort_order: 10 }),
      card('gone', { parent_task_id: 'parent', section_id: 'deleted', sort_order: 20 }),
    ];
    expect(boardFollowerIds(tasks, 'parent', sections)).toEqual(['gone']);
    const inColumn = [
      card('parent', { section_id: 'deleted', sort_order: 10 }),
      card('plain', { parent_task_id: 'parent', section_id: null, sort_order: 20 }),
    ];
    expect(boardFollowerIds(inColumn, 'parent', sections)).toEqual(['plain']);
  });

  it('are none for a card without subtasks, a card that is not on the board, or a loop', () => {
    expect(boardFollowerIds([card('a'), card('b')], 'a', sections)).toEqual([]);
    expect(boardFollowerIds([card('a')], 'missing', sections)).toEqual([]);
    const loop = [
      card('a', { parent_task_id: 'b' }),
      card('b', { parent_task_id: 'a' }),
      card('c'),
    ];
    expect(boardFollowerIds(loop, 'c', sections)).toEqual([]);
    // A card that is part of the loop ends the walk instead of going round for ever
    expect(boardFollowerIds(loop, 'a', sections)).toEqual(['b']);
  });
});

describe('Board: the picked card and the subtasks that fold into it', () => {
  const section: Section = {
    id: 'sec-1',
    project_id: 'p1',
    name: 'To Do',
    sort_order: 0,
    is_collapsed: 0,
    created_at: '',
  };
  const tasks = [
    card('t1', { section_id: 'sec-1', sort_order: 1 }),
    card('t2', { section_id: 'sec-1', sort_order: 2, title: 'Folded away' }),
    card('t3', { section_id: 'sec-1', sort_order: 3 }),
  ];
  const column = (extra: Partial<React.ComponentProps<typeof BoardColumn>> = {}) =>
    renderToStaticMarkup(
      React.createElement(BoardColumn, {
        section,
        tasks,
        onSelectTask: () => {},
        onToggleComplete: () => {},
        onTaskContextMenu: () => {},
        onAddCard: () => {},
        onRenameSection: () => {},
        onDeleteSection: () => {},
        ...extra,
      })
    );

  it('has no inline opacity for the picked card, so a style rule can leave it at 35%', () => {
    expect(cardTsx).not.toContain('isDragging ? 0');
    expect(cardTsx).not.toContain('cardStyle');
    expect(cardTsx).toContain("data-dragging={isDragging ? 'true' : 'false'}");
    const dragging = ruleBody(cardCss, ".boardCard[data-dragging='true']");
    expect(dragging).toContain('opacity: var(--drag-source-opacity)');
    expect(brokenRules(dragging)).toEqual([]);
  });

  it('marks a column dim or clear, and nothing when no card is carried', () => {
    expect(columnTsx).toContain('data-drag-area={dragLook}');
    expect(column({ dragLook: 'dim' })).toContain('data-drag-area="dim"');
    expect(column({ dragLook: 'clear' })).toContain('data-drag-area="clear"');
    expect(column()).not.toContain('data-drag-area');
  });

  it('has no dashed blue outline for the column under the card any more', () => {
    expect(columnTsx).not.toContain('data-dragover');
    expect(columnTsx).not.toContain('isOver');
    expect(columnCss).not.toContain('data-dragover');
    expect(columnCss).not.toMatch(/dashed var\(--accent\)/);
    expect(columnCss).not.toMatch(/2px dashed/);
    expect(column()).not.toContain('data-dragover');
  });

  it('keeps the grey dashed box and the words of an empty column', () => {
    expect(ruleBody(columnCss, '.emptyColumn')).toContain('1px dashed var(--border-default)');
    expect(renderToStaticMarkup(
      React.createElement(BoardColumn, {
        section,
        tasks: [],
        onSelectTask: () => {},
        onToggleComplete: () => {},
        onTaskContextMenu: () => {},
        onAddCard: () => {},
        onRenameSection: () => {},
        onDeleteSection: () => {},
      })
    )).toContain('Drop cards here');
  });

  it('marks a folded card, takes it out of the focus order and gives its row no gap', () => {
    const html = column({ foldedIds: new Set(['t2']) });
    expect(html.match(/data-folded="true"/g)).toHaveLength(1);
    expect(html.match(/foldedWrap/g)).toHaveLength(1);
    expect(html).toContain('aria-hidden="true"');
    expect(column()).not.toContain('data-folded');
    expect(column()).not.toContain('foldedWrap');
  });

  it('leaves the cards that have left the list out of it, and still counts them in the badge', () => {
    const html = column({ hiddenIds: new Set(['t2']) });
    expect(html).toContain('Card t1');
    expect(html).toContain('Card t3');
    expect(html).not.toContain('Folded away');
    expect(html).toContain('>3<');
  });

  it('shows the empty column when every card of it has left the list', () => {
    expect(column({ hiddenIds: new Set(['t1', 't2', 't3']) })).toContain('Drop cards here');
  });

  it('draws the card in its floating form with the hooks the drop landing looks for', () => {
    const html = renderToStaticMarkup(
      React.createElement(BoardCard, { task: tasks[0], isOverlay: true, openSubtasks: 2 })
    );
    expect(html).toContain('data-drag-card="live"');
    expect(html).toContain('data-shrunk="false"');
    expect(html).toContain('+2 subtasks');
    expect(html).not.toContain('data-folded');
  });

  it('says "subtask" for one, and nothing for none or for a card that is not floating', () => {
    const render = (props: Partial<React.ComponentProps<typeof BoardCard>>) =>
      renderToStaticMarkup(React.createElement(BoardCard, { task: tasks[0], ...props }));
    expect(render({ isOverlay: true, openSubtasks: 1 })).toContain('+1 subtask');
    expect(render({ isOverlay: true, openSubtasks: 1 })).not.toContain('+1 subtasks');
    expect(render({ isOverlay: true, openSubtasks: 0 })).not.toContain('+0');
    expect(render({ openSubtasks: 3 })).not.toContain('+3 subtasks');
    expect(render({})).not.toContain('data-drag-card');
    expect(render({})).not.toContain('data-shrunk');
  });

  it('tells the app that it is a board card, and folds out of the drop targets', () => {
    expect(cardTsx).toContain('board: true');
    expect(cardTsx).toContain('disabled: folded ? { draggable: true, droppable: true }');
    expect(cardTsx).toContain("data-folded={folded ? 'true' : undefined}");
  });

  it('has no hook that needs a drag context in the column or the card', () => {
    expect(columnTsx).not.toContain('useDndMonitor');
    expect(cardTsx).not.toContain('useDndMonitor');
    expect(columnTsx).not.toContain('useDndContext');
    expect(cardTsx).not.toContain('useDndContext');
  });
});

describe('Board: the floating card in App', () => {
  it('loads the card with a dynamic import, never a static one, so the board sheet stays out of the startup sheet', () => {
    expect(appTsx).not.toMatch(/^import\s+(?!type\b)[^;]*\bfrom\s+'\.\/features\/projects\/(BoardCard|BoardColumn|ProjectBoardView)(\.js)?'/m);
    expect(appTsx).not.toMatch(/^import\s+\{[^}]*\b(BoardCard|BoardColumn|ProjectBoardView)\b[^}]*\}\s+from/m);
    expect(appTsx).toContain("import type { BoardCardProps } from './features/projects/BoardCard.js';");
    expect(appTsx).toContain("import('./features/projects/BoardCard.js')");
    expect(appTsx).toContain('setBoardCardPreview(() => module.BoardCard)');
  });

  it('asks for the card above the early return of the small windows, so the hooks keep their order', () => {
    const preload = appTsx.indexOf('setBoardCardPreview(() => module.BoardCard)');
    const early = appTsx.indexOf('if (isOmnibar || isMiniTimer || isQuickAddModal || isAlerts) {');
    expect(preload).toBeGreaterThan(-1);
    expect(early).toBeGreaterThan(preload);
    expect(appTsx.indexOf('const boardFoldCount')).toBeLessThan(early);
  });

  it('only fetches the card while a project is open', () => {
    expect(appTsx).toContain("const isProjectOpen = activeListId.startsWith('project:') || activeListId === 'view_projects';");
    expect(appTsx).toMatch(/if \(!isProjectOpen\) return;\s+void import\('\.\/features\/projects\/BoardCard\.js'\)/);
  });

  it('keeps the strings that other tests pin', () => {
    expect(appTsx.match(/refusesDrop\(\{/g)).toHaveLength(2);
    expect(appTsx).toContain("import { TaskList, countOpenSubtasks } from './features/tasks/TaskList.js';");
    expect(appTsx).toContain('openSubtasks: countOpenSubtasks((activeData.task as Task).id');
    expect(appTsx).toContain('openSubtasks={activeDragItem.openSubtasks}');
    expect(appTsx).toContain('subtaskCount={activeDragItem.subtaskCount}');
    const start = appTsx.slice(appTsx.indexOf('const handleAppDragStart'), appTsx.indexOf('const resetDragUi'));
    expect(start).not.toMatch(/rect\.current\.initial/);
    expect(appTsx.replace(/\r\n/g, '\n')).toMatch(
      /if \(isOmnibar \|\| isMiniTimer \|\| isQuickAddModal\) return;\s+void import\('\.\/features\/tasks\/DetailPanel\.js'\);/
    );
  });

  it('knows a board card from a list row by the flag the card puts in its data', () => {
    const start = appTsx.slice(appTsx.indexOf('const handleAppDragStart'), appTsx.indexOf('const resetDragUi'));
    expect(start).toContain("activeData?.type === 'task-row' && activeData.board && activeData.task");
    expect(start).toContain('board: true');
  });

  it('shows the card in its own shape over the main view and the thin row over the sidebar', () => {
    const overlay = appTsx.slice(appTsx.indexOf('<DragOverlay'), appTsx.indexOf('<DragLanding />'));
    expect(overlay).toContain('BoardCardPreview && dragZone !== \'sidebar\'');
    expect(overlay).toContain('<BoardCardPreview task={activeDragItem.task} isOverlay openSubtasks={boardFoldCount} />');
    // The fallback for the board is the row that shrinks, with the number of cards that fold
    expect(overlay).toContain('openSubtasks={boardFoldCount}');
    expect(overlay).toContain('shrunk={cardShrunk}');
  });

  it('labels the carried card with the cards that really fold, not with every open subtask', () => {
    expect(appTsx).toContain(
      'state.fold && state.fold.parentId === activeDragItem?.task?.id ? state.fold.ids.length : 0'
    );
  });
});

describe('Board: the fold and the drop', () => {
  const drop = viewTsx.slice(viewTsx.indexOf('const handleDragEnd'), viewTsx.indexOf('useDndMonitor({'));
  const start = viewTsx.slice(viewTsx.indexOf('const handleDragStart'), viewTsx.indexOf('const handleDragOver'));

  it('folds only when the carried task is a card of this board', () => {
    expect(start).toContain('boardFollowerIds(localTasks, activeId, columnSectionIds)');
    expect(start).toContain('followerIdsRef.current.length > 0');
    expect(start).toContain('useDragUiStore.getState().beginFold(activeId, followerIdsRef.current)');
  });

  it('places the card among the cards that stay, not against its own subtasks', () => {
    expect(drop).toContain('!followerIds.includes(t.id)');
  });

  it('saves the card and its subtasks in the same tick, then opens the fold, then waits', () => {
    expect(drop).toContain('between(order, nextTask?.sort_order ?? null)');
    expect(drop).toContain('section_id: savedSectionId');
    const saveCard = drop.indexOf('const saves = [');
    const saveSubtasks = drop.indexOf('saves.push(updateTask');
    const open = drop.indexOf('      release();\n      await Promise.all(saves);');
    expect(saveCard).toBeGreaterThan(-1);
    expect(saveSubtasks).toBeGreaterThan(saveCard);
    expect(open).toBeGreaterThan(saveSubtasks);
    // Nothing is awaited before the last save has been started
    expect(drop.slice(saveCard, open)).not.toContain('await');
  });

  it('opens the fold on every way out of a drop, and after Esc', () => {
    expect(drop).toMatch(/\} finally \{\s+release\(\);\s+\}/);
    expect(drop).toContain('if (released) return;');
    expect(drop).toContain('useDragUiStore.getState().releaseFold()');
    const cancel = viewTsx.slice(viewTsx.indexOf('const handleDragCancel'), viewTsx.indexOf('useDndMonitor({'));
    expect(cancel).toContain('useDragUiStore.getState().releaseFold()');
  });

  it('decides about the "No Section" column before the folded cards leave the list', () => {
    expect(viewTsx).toContain('unassignedTasks.length > 0 &&');
    expect(viewTsx).toContain('hiddenIds={hiddenIds}');
    expect(viewTsx).toContain('foldedIds={foldedIds}');
    expect(viewTsx).not.toMatch(/activeTasks\s*=\s*[^;]*hiddenIds/);
  });

  it('marks the board and its parts for the dim layer only while a card of the board is carried', () => {
    expect(viewTsx).toContain("data-drag-areas={clearColumnKey !== null ? '' : undefined}");
    expect(viewTsx).toContain('data-drag-area={boardAreaLook(areaZone, clearColumnKey, null)}');
    expect(viewTsx).toContain('dragLook={boardAreaLook(areaZone, clearColumnKey, section.id)}');
    expect(viewTsx).toContain('dragLook={boardAreaLook(areaZone, clearColumnKey, UNASSIGNED_COLUMN)}');
  });
});

describe('Board: the new and changed rules follow the project rules', () => {
  const rules: Array<[string, string, string]> = [
    ['BoardCard.module.css', cardCss, '.boardCard'],
    ['BoardCard.module.css', cardCss, ".boardCard[data-dragging='true']"],
    ['BoardCard.module.css', cardCss, ".boardCard[data-folded='true']"],
    ['BoardCard.module.css', cardCss, '.boardCard.boardCardGhost'],
    ['BoardCard.module.css', cardCss, '.foldLabel'],
    ['BoardColumn.module.css', columnCss, '.column'],
    ['BoardColumn.module.css', columnCss, '.columnBody'],
    ['BoardColumn.module.css', columnCss, ".columnBody > [data-collapsed='false']"],
    ['BoardColumn.module.css', columnCss, '.columnBody > .foldedWrap'],
    ['ProjectBoardView.module.css', viewCss, '.addColumnColumn'],
  ];

  for (const [file, css, selector] of rules) {
    it(`${file} ${selector} exists and has no !important, hex or rgb colour, gradient or missing variable`, () => {
      const body = ruleBody(css, selector);
      expect(body).not.toBe('');
      expect(brokenRules(body)).toEqual([]);
    });
  }

  it('lets the board card shrink to nothing, all of it: height, padding and border', () => {
    const folded = ruleBody(cardCss, ".boardCard[data-folded='true']");
    for (const part of [
      'height: 0',
      'padding-top: 0',
      'padding-bottom: 0',
      'border-top-width: 0',
      'border-bottom-width: 0',
      'overflow: hidden',
      'opacity: 0',
      'pointer-events: none',
    ]) {
      expect(folded).toContain(part);
    }
    const base = ruleBody(cardCss, '.boardCard');
    expect(base).toContain('interpolate-size: allow-keywords');
    expect(base).toContain('height var(--motion-slow) var(--ease-out)');
    expect(base).toContain('padding var(--motion-slow) var(--ease-out)');
    expect(base).toContain('border-width var(--motion-slow) var(--ease-out)');
  });

  it('draws the floating card flat: no turn, no large shadow, the card shadow of the drag', () => {
    const ghost = ruleBody(cardCss, '.boardCard.boardCardGhost');
    expect(ghost).not.toContain('rotate');
    expect(ghost).not.toContain('transform');
    expect(ghost).not.toContain('--shadow-lg');
    expect(ghost).toContain('box-shadow: var(--drag-card-shadow)');
    expect(cardCss).not.toContain('rotate(');
  });

  it('keeps the rules that board-look pins', () => {
    expect(cardCss).not.toContain('border-left');
    expect(ruleBody(columnCss, '.column')).not.toContain('border');
    expect(ruleBody(columnCss, '.columnBody')).not.toContain('gap');
    expect(ruleBody(columnCss, ".columnBody > [data-collapsed='false']")).toContain('margin-bottom');
  });

  it('gives the column and the Add Column tile a box for the dim layer to sit in', () => {
    const column = ruleBody(columnCss, '.column');
    expect(column).toContain('position: relative');
    expect(column).toContain('align-self: stretch');
    expect(ruleBody(viewCss, '.addColumnColumn')).toContain('position: relative');
  });

  it('takes the margin of a folded card with it, and gives it back, in step with the card', () => {
    const wrap = ruleBody(columnCss, '.columnBody > .foldedWrap');
    expect(wrap).toContain('margin-bottom: 0');
    // The transition sits on the open state, so it runs both ways, and keeps the ones of the search collapse
    const open = ruleBody(columnCss, ".columnBody > [data-collapsed='false']");
    expect(open).toContain('margin-bottom var(--motion-slow) var(--ease-out)');
    expect(open).toContain('grid-template-rows var(--motion-row-collapse) var(--ease-out)');
    expect(open).toContain('opacity var(--motion-row-collapse) var(--ease-out)');
    expect(brokenRules(open)).toEqual([]);
  });

  it('puts the rule of the folded wrapper after the rule it overrides', () => {
    expect(columnCss.indexOf('.columnBody > .foldedWrap {')).toBeGreaterThan(
      columnCss.indexOf(".columnBody > [data-collapsed='false'] {")
    );
  });

  it('has no inline style on a board card but the colour of a tag', () => {
    const styles = cardTsx.match(/style=\{/g) ?? [];
    expect(styles).toHaveLength(1);
    expect(cardTsx).toContain("style={{ color: tag.color ?? 'var(--tag-gray)' }}");
  });
});

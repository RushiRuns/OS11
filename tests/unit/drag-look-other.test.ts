import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { closestCenter, type Active, type DroppableContainer } from '@dnd-kit/core';
import {
  CALENDAR_DAY_TYPE,
  calendarDayId,
  calendarDayOf,
  schedulerCollisionDetection,
} from '../../src/renderer/features/lists/scheduler/schedulerCollision.js';
import {
  CalendarChip,
  CalendarDay,
  CalendarDim,
  calendarChipDrag,
  calendarDayDrop,
  calendarDayLook,
} from '../../src/renderer/features/projects/ProjectCalendarView.js';
import { areaLook } from '../../src/renderer/features/tasks/dragRules.js';
import type * as DragUiStoreModule from '../../src/renderer/stores/dragUiStore.js';
import type { Project, Task } from '../../src/shared/types/index.js';
import {
  ProjectTimelineView,
  isBarCarried,
} from '../../src/renderer/features/projects/ProjectTimelineView.js';
import timelineStyles from '../../src/renderer/features/projects/ProjectTimelineView.module.css';
import { ListItem, landingSide } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List } from '../../src/shared/types/List.js';
import { findAll, mount, withHarnessHooks } from '../helpers/hook-harness.js';
import { MID_MORNING, restoreTime, useIndiaTime } from '../helpers/india-time.js';
import { withPlainSelectionStore } from '../helpers/selection-store-stub.js';

describe('Project calendar', () => {
  const read = (file: string): string =>
    readFileSync(path.resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

  /** The text between the braces of the rule that starts with `selector`, or '' */
  function ruleBody(css: string, selector: string): string {
    const start = css.search(
      new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`)
    );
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
  const tokenNames = new Set([...tokens.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(m => m[1]));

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

  const calendarTsx = read('src/renderer/features/projects/ProjectCalendarView.tsx');
  const calendarCss = read('src/renderer/features/projects/ProjectCalendarView.module.css');
  const collisionTs = read('src/renderer/features/lists/scheduler/schedulerCollision.ts');
  const appTsx = read('src/renderer/App.tsx');
  const taskCardTsx = read('src/renderer/features/tasks/TaskCard.tsx');

  const task = (overrides: Partial<Task> = {}): Task =>
    ({ id: 't1', title: 'Send invoice', priority: 0, is_completed: 0, ...overrides }) as Task;

  describe('Calendar day ids (plan 80)', () => {
    it('names a day by its local date, and reads the date back', () => {
      expect(CALENDAR_DAY_TYPE).toBe('calendar-day');
      expect(calendarDayId('2026-12-05')).toBe('cal-day:2026-12-05');
      expect(calendarDayOf('cal-day:2026-12-05')).toBe('2026-12-05');
      expect(calendarDayOf(calendarDayId('2027-01-31'))).toBe('2027-01-31');
    });

    it('reads nothing from any other id', () => {
      for (const id of [
        'list:smart_my_day',
        'tile:project:a',
        'tag:work',
        'cal-day:garbage',
        'cal-day:2026-1-05',
        'cal-day:2026-12-05x',
        'xcal-day:2026-12-05',
        'cal-day:',
        '',
        't1',
        null,
        undefined,
      ]) {
        expect(calendarDayOf(id)).toBeNull();
      }
    });
  });

  describe('Calendar days in the collision rule (plan 80)', () => {
    const box = (left: number, top: number, width: number, height: number) => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    });

    const gridBox = box(300, 190, 600, 400);
    const dayRects: Record<string, ReturnType<typeof box>> = {
      [calendarDayId('2026-12-09')]: box(300, 200, 190, 150),
      [calendarDayId('2026-12-10')]: box(500, 200, 190, 150),
      [calendarDayId('2026-12-11')]: box(700, 200, 190, 150),
    };
    const sidebarRects: Record<string, ReturnType<typeof box>> = {
      'list:smart_my_day': box(0, 100, 220, 30),
      'project:p1': box(0, 140, 220, 30),
    };
    const strayRect = box(300, 420, 590, 40);

    const container = (
      id: string,
      type: string,
      rect: ReturnType<typeof box>,
      node: unknown = { current: null }
    ): DroppableContainer =>
      ({
        id,
        key: id,
        data: { current: { type, groupKey: id } },
        disabled: false,
        node,
        rect: { current: rect },
      }) as unknown as DroppableContainer;

    const containers = [
      ...Object.entries(dayRects).map(([id, rect]) => container(id, CALENDAR_DAY_TYPE, rect)),
      ...Object.entries(sidebarRects).map(([id, rect]) => container(id, 'sidebar-item', rect)),
      container('stray', 'task-row', strayRect),
    ];
    const rects = new Map<string, ReturnType<typeof box>>([
      ...Object.entries(dayRects),
      ...Object.entries(sidebarRects),
      ['stray', strayRect],
    ]);
    const active = {
      id: 't1',
      data: { current: { type: 'task-row', taskId: 't1' } },
      rect: { current: { initial: null, translated: null } },
    } as unknown as Active;
    // The card is wide and its centre is over the last day, wherever the pointer is
    const wideCard = box(560, 220, 320, 40);

    const args = (x: number, y: number, list = containers, collisionRect = wideCard) => ({
      active,
      collisionRect,
      droppableContainers: list,
      droppableRects: rects as never,
      pointerCoordinates: { x, y },
    });
    const targets = (x: number, y: number, list = containers, collisionRect = wideCard) =>
      schedulerCollisionDetection(args(x, y, list, collisionRect)).map(c => c.id);

    it('takes the day under the pointer', () => {
      expect(targets(400, 250)).toEqual(['cal-day:2026-12-09']);
      expect(targets(600, 250)).toEqual(['cal-day:2026-12-10']);
      expect(targets(800, 340)).toEqual(['cal-day:2026-12-11']);
    });

    it('takes the pointed day, not the day nearest the centre of a wide card', () => {
      expect(targets(400, 250, containers, wideCard)).toEqual(['cal-day:2026-12-09']);
      // the same card over the last day, with no pointer rule, would be nearest that day
      const nearest = closestCenter({
        ...args(400, 250),
        droppableContainers: containers.filter(c => c.data.current?.type === CALENDAR_DAY_TYPE),
      }).map(c => c.id);
      expect(nearest[0]).not.toBe('cal-day:2026-12-09');
    });

    it('takes no day over the month header, the weekday row, a gap or below the grid', () => {
      const days = containers.filter(c => c.data.current?.type === CALENDAR_DAY_TYPE);
      for (const [x, y] of [
        [600, 120], // the month header
        [600, 165], // the weekday row
        [495, 250], // the gap between two days
        [600, 380], // below the days
        [600, 440], // over a stray row, which a calendar does not have
      ]) {
        expect(targets(x, y)).toEqual([]);
        // the nearest-centre fallback would have named a day
        expect(closestCenter({ ...args(x, y), droppableContainers: days })).not.toHaveLength(0);
      }
    });

    it('lets the sidebar win when the pointer is left of its edge', () => {
      expect(targets(100, 115)).toEqual(['list:smart_my_day']);
      expect(targets(100, 155)).toEqual(['project:p1']);
      expect(targets(100, 300)).toEqual([]);
      expect(targets(220, 115)).toEqual(['list:smart_my_day']);
      expect(targets(221, 115)).toEqual([]);
    });

    it('does not take a day that is scrolled out of the grid', () => {
      // A row of days scrolled up under the weekday row: its lower edge still shows at the top of the grid
      const scrolledOut = box(300, 110, 190, 85);
      const grid = { getBoundingClientRect: () => gridBox };
      const clipped = container(calendarDayId('2026-12-02'), CALENDAR_DAY_TYPE, scrolledOut, {
        current: { parentElement: grid },
      });
      const list = [clipped, ...containers.filter(c => c.id !== 'stray')];
      const scrolledRects = new Map(rects);
      scrolledRects.set(String(clipped.id), scrolledOut);
      const at = (x: number, y: number) =>
        schedulerCollisionDetection({
          ...args(x, y, list),
          droppableRects: scrolledRects as never,
        }).map(c => c.id);

      // the pointer is on the weekday row: inside the day's box, outside what the grid shows
      expect(at(400, 150)).toEqual([]);
      // the pointer is where the day shows through the grid's edge
      expect(at(400, 192)).toEqual(['cal-day:2026-12-02']);
      expect(at(400, 250)).toEqual(['cal-day:2026-12-09']);
    });

    it('does not take a day that is scrolled out of the grid below it, or past its side', () => {
      const grid = { getBoundingClientRect: () => gridBox };
      const dayIn = (date: string, rect: ReturnType<typeof box>) =>
        container(calendarDayId(date), CALENDAR_DAY_TYPE, rect, {
          current: { parentElement: grid },
        });
      const below = dayIn('2026-12-30', box(300, 560, 190, 150)); // grid ends at 590
      const beside = dayIn('2026-12-31', box(850, 300, 190, 150)); // grid ends at 900
      const list = [below, beside, ...containers.filter(c => c.id !== 'stray')];
      const wider = new Map(rects);
      wider.set(String(below.id), below.rect.current as never);
      wider.set(String(beside.id), beside.rect.current as never);
      const at = (x: number, y: number) =>
        schedulerCollisionDetection({ ...args(x, y, list), droppableRects: wider as never }).map(
          c => c.id
        );

      expect(at(400, 580)).toEqual(['cal-day:2026-12-30']);
      expect(at(400, 600)).toEqual([]);
      expect(at(880, 400)).toEqual(['cal-day:2026-12-31']);
      expect(at(950, 400)).toEqual([]);
    });

    it('leaves the other views alone when no calendar day is on screen', () => {
      const rows = containers.filter(c => c.data.current?.type !== CALENDAR_DAY_TYPE);
      expect(targets(600, 440, rows)).toEqual(['stray']);
    });

    it('puts the calendar rule after the sidebar rule and before the tile rule', () => {
      const sidebar = collisionTs.indexOf('getSidebarEdge(sidebarItems, droppableRects)');
      const days = collisionTs.indexOf('CALENDAR_DAY_TYPE);', sidebar);
      const tile = collisionTs.indexOf('const isProjectTile');
      expect(sidebar).toBeGreaterThan(-1);
      expect(days).toBeGreaterThan(sidebar);
      expect(tile).toBeGreaterThan(days);
      expect(collisionTs.slice(days, tile)).toContain(
        'pointerWithin({ ...args, droppableContainers: shownDays })'
      );
    });
  });

  describe('The drag of a calendar chip (plan 80)', () => {
    const count = { completed: 1, total: 3 };

    it('is carried by the bare task id, with the data of a task row', () => {
      const drag = calendarChipDrag(task({ id: 'abc' }), count);
      expect(drag.id).toBe('abc');
      expect(drag.data).toEqual({
        type: 'task-row',
        taskId: 'abc',
        task: task({ id: 'abc' }),
        subtaskCount: count,
      });
      expect(drag.data.task).toEqual(task({ id: 'abc' }));
    });

    it('has the same data keys as a task row, and is not a board card', () => {
      const chipKeys = Object.keys(calendarChipDrag(task(), count).data);
      const block = taskCardTsx.slice(taskCardTsx.indexOf('useSortable({'));
      const data = block.slice(block.indexOf('data: {') + 'data: {'.length);
      const rowKeys = [...data.slice(0, data.indexOf('}')).matchAll(/^\s*(\w+)/gm)].map(m => m[1]);

      expect(rowKeys).toEqual(['type', 'taskId', 'task', 'subtaskCount']);
      expect(chipKeys).toEqual(rowKeys);
      expect(chipKeys).not.toContain('board');
      expect(calendarChipDrag(task()).data.subtaskCount).toBeUndefined();
    });
  });

  describe('The drop of a calendar day (plan 80)', () => {
    it('is named by the date and carries the day as the key the look reads', () => {
      expect(calendarDayDrop('2026-12-05')).toEqual({
        id: 'cal-day:2026-12-05',
        data: { type: 'calendar-day', date: '2026-12-05', groupKey: '2026-12-05' },
      });
    });

    it('clears only the day under the pointer and dims the others', () => {
      const over = { kind: 'task' as const, zone: 'main' as const, overGroupKey: '2026-12-05' };
      expect(calendarDayLook(over, '2026-12-05')).toBe('clear');
      expect(calendarDayLook(over, '2026-12-06')).toBe('dim');
      expect(calendarDayLook({ ...over, overGroupKey: null }, '2026-12-05')).toBe('dim');
    });

    it('marks nothing over the sidebar, at rest, or for a time block', () => {
      const over = { kind: 'task' as const, zone: 'main' as const, overGroupKey: '2026-12-05' };
      expect(calendarDayLook({ ...over, zone: 'sidebar' }, '2026-12-05')).toBeUndefined();
      expect(calendarDayLook({ ...over, zone: 'sidebar' }, '2026-12-06')).toBeUndefined();
      expect(
        calendarDayLook({ ...over, zone: 'none', kind: 'none' }, '2026-12-06')
      ).toBeUndefined();
      expect(calendarDayLook({ ...over, kind: 'block' }, '2026-12-06')).toBeUndefined();
    });
  });

  describe('The chip, the day and the dim part, drawn (plan 80)', () => {
    const draw = (component: React.ElementType, props: object, children: string): string =>
      renderToStaticMarkup(React.createElement(component, props, children));
    const chip = () =>
      draw(
        CalendarChip,
        {
          task: task(),
          className: 'taskPill',
          title: 'Send invoice (Drag to change date)',
          onClick: () => {},
        },
        'Send invoice'
      );
    const day = (date: string) =>
      draw(CalendarDay, { date, className: 'dayCell', onDrop: () => {} }, 'body');
    const dim = () => draw(CalendarDim, { className: 'calendarNav' }, 'Dec');

    it('draws a chip with its words and class, not natively draggable and not a tab stop', () => {
      const markup = chip();
      expect(markup).toContain('class="taskPill"');
      expect(markup).toContain('title="Send invoice (Drag to change date)"');
      expect(markup).toContain('>Send invoice</div>');
      expect(markup).toContain('data-dragging="false"');
      expect(markup).not.toContain('draggable');
      expect(markup).not.toContain('tabindex');
      expect(markup).not.toContain('role=');
    });

    it('draws a day with no mark when nothing is carried', () => {
      const markup = day('2026-12-05');
      expect(markup).toContain('class="dayCell"');
      expect(markup).toContain('>body</div>');
      expect(markup).not.toContain('data-drag-area');
    });

    it('draws the dim part with no mark when nothing is carried', () => {
      expect(dim()).toBe('<div class="calendarNav">Dec</div>');
    });

    it('never clears the dim part: with no day to name it is dim over the main view and unmarked elsewhere', () => {
      for (const hovered of [null, '2026-12-05', 'cal-day:2026-12-05', '', 'anything']) {
        expect(areaLook('main', hovered, null)).toBe('dim');
        expect(areaLook('sidebar', hovered, null)).toBeUndefined();
        expect(areaLook('none', hovered, null)).toBeUndefined();
      }
    });
  });

  describe('The calendar view source (plan 80)', () => {
    const root = calendarTsx.slice(calendarTsx.indexOf('export function ProjectCalendarView('));

    it('has no native drag any more', () => {
      for (const text of [
        'draggable',
        'onDragStart',
        'onDragOver',
        'onDragLeave',
        'dayCellDragOver',
        'dragOverDate',
        'handleDragStart',
        'handleDragOver',
        'handleDragLeave',
        'setData(',
      ]) {
        expect(calendarTsx).not.toContain(text);
      }
    });

    it('carries the chip with the shared drag, by its listeners only', () => {
      expect(calendarTsx).toContain('useDraggable(calendarChipDrag(task, subtaskCount))');
      expect(calendarTsx).toContain('{...listeners}');
      expect(calendarTsx).not.toContain('{...attributes}');
      expect(calendarTsx).toContain("data-dragging={isDragging ? 'true' : 'false'}");
      expect(calendarTsx).toContain('useDroppable(calendarDayDrop(date))');
      expect(calendarTsx).toContain('data-drag-area={look}');
    });

    it('marks the root as a view of several drop areas, once and without a hook', () => {
      expect(calendarTsx.match(/data-drag-areas=""/g)).toHaveLength(1);
      expect(root).toContain('<div className={styles.calendarContainer} data-drag-areas="">');
    });

    it('keeps the root free of drag and store hooks the test harness cannot run', () => {
      for (const hook of [
        'useDraggable',
        'useDroppable',
        'useDragUiStore',
        'useAreaZone',
        'getState',
        'useDndMonitor',
      ]) {
        expect(root).not.toContain(hook);
      }
      expect(root).toContain('const { updateTask } = useTaskStore();');
      expect(root).toContain(
        'updateTask({\n      id: taskId,\n      due_date: targetDate,\n    })'
      );
    });

    it('counts the subtasks of each task for the card that is carried', () => {
      expect(root).toContain('subtaskCount={subtaskCounts.get(task.id)}');
      expect(root).toContain('const subtaskCounts = useMemo(');
    });

    it('keeps the words of the arrows and builds no date from the clock in UTC', () => {
      expect(calendarTsx).toContain('aria-label="Previous month"');
      expect(calendarTsx).toContain('aria-label="Next month"');
      expect(calendarTsx).not.toContain('toISOString');
    });

    it('dims the month header and the weekday row as parts of their own', () => {
      expect(calendarTsx).toContain('<CalendarDim className={styles.calendarNav}>');
      expect(calendarTsx).toContain('<CalendarDim className={styles.weekdayHeader}>');
      expect(calendarTsx).toContain('areaLook(useAreaZone(), null, null)');
    });
  });

  describe('The chip and the day: how they are wired (plan 80)', () => {
    const chip = calendarTsx.slice(
      calendarTsx.indexOf('export function CalendarChip('),
      calendarTsx.indexOf('interface CalendarDayProps')
    );
    const day = calendarTsx.slice(
      calendarTsx.indexOf('export function CalendarDay('),
      calendarTsx.indexOf('export function CalendarDim(')
    );
    const root = calendarTsx.slice(calendarTsx.indexOf('export function ProjectCalendarView('));
    /** The attributes of the first <div ...> of a component's markup */
    const openingTag = (source: string): string => {
      const start = source.indexOf('<div');
      return source.slice(start, source.indexOf('>', start));
    };

    it('hands the chip and the day to dnd-kit by their node refs, once each', () => {
      expect(chip).not.toBe('');
      expect(day).not.toBe('');
      expect(calendarTsx.match(/ref=\{setNodeRef\}/g)).toHaveLength(2);
      expect(chip.match(/ref=\{setNodeRef\}/g)).toHaveLength(1);
      expect(day.match(/ref=\{setNodeRef\}/g)).toHaveLength(1);
      expect(chip).toContain(
        'const { listeners, setNodeRef, isDragging } = useDraggable(calendarChipDrag(task, subtaskCount));'
      );
      expect(day).toContain('const { setNodeRef } = useDroppable(calendarDayDrop(date));');
    });

    it('puts the ref, the listeners and the held mark on the element of the chip', () => {
      const tag = openingTag(chip);
      expect(tag).toContain('ref={setNodeRef}');
      expect(tag).toContain('{...listeners}');
      expect(tag).toContain("data-dragging={isDragging ? 'true' : 'false'}");
      expect(tag).toContain('className={className}');
      expect(tag).toContain('onClick={onClick}');
    });

    it('puts the ref, the look and the old drop handler on the element of the day', () => {
      const tag = openingTag(day);
      expect(tag).toContain('ref={setNodeRef}');
      expect(tag).toContain('data-drag-area={look}');
      expect(tag).toContain('className={className}');
      expect(tag).toContain('onDrop={onDrop}');
    });

    it('asks for the look of the day by its own date', () => {
      expect(day).toContain(
        'const look = useDragUiStore((state) => calendarDayLook(state, date));'
      );
      expect(calendarTsx.match(/calendarDayLook\(state, date\)/g)).toHaveLength(1);
    });

    it('draws every day of the grid through CalendarDay, with its own date', () => {
      expect(root).toContain('<CalendarDay');
      expect(root).toContain('date={cell.dateStr}');
      expect(root).toContain('onDrop={(e) => handleDrop(e, cell.dateStr)}');
      expect(root).toContain('<CalendarChip');
    });
  });

  describe('The look of the days while a task is carried: the day, drawn against a store the test can reach (plan 80)', () => {
    // The real store always draws its first state on the server, so the day is drawn here against a copy of
    // the module that reads the store's current state. The mock lives for this block only.
    let Day: typeof CalendarDay;
    let Dim: typeof CalendarDim;
    let store: typeof DragUiStoreModule.useDragUiStore;

    beforeAll(async () => {
      vi.resetModules();
      vi.doMock('../../src/renderer/stores/dragUiStore.js', async importOriginal => {
        const real = (await importOriginal()) as typeof DragUiStoreModule;
        const current = <T>(select: (state: DragUiStoreModule.DragUiState) => T): T =>
          select(real.useDragUiStore.getState());
        return {
          ...real,
          useDragUiStore: Object.assign(current, real.useDragUiStore),
          useAreaZone: () => current(state => (state.kind === 'block' ? 'none' : state.zone)),
        };
      });
      ({ CalendarDay: Day, CalendarDim: Dim } =
        await import('../../src/renderer/features/projects/ProjectCalendarView.js'));
      ({ useDragUiStore: store } = await import('../../src/renderer/stores/dragUiStore.js'));
    });

    afterAll(() => {
      vi.doUnmock('../../src/renderer/stores/dragUiStore.js');
      vi.resetModules();
    });

    afterEach(() => {
      store.getState().end();
    });

    const drawn = (date: string): string | undefined =>
      renderToStaticMarkup(
        React.createElement(
          Day as React.ElementType,
          { date, className: 'dayCell', onDrop: () => {} },
          'body'
        )
      ).match(/data-drag-area="(\w+)"/)?.[1];

    const carry = (kind: 'task' | 'block' = 'task') => {
      store.getState().begin({ kind, keyboard: false, grab: null });
      store.getState().setOver('cal-day:2026-12-05', '2026-12-05', false);
    };

    it('is drawn from the store the test drives: the day is clear exactly while the pointer is on it', () => {
      expect(drawn('2026-12-05')).toBeUndefined();
      carry();
      expect(drawn('2026-12-05')).toBe('clear');
      store.getState().setOver('cal-day:2026-12-06', '2026-12-06', false);
      expect(drawn('2026-12-05')).toBe('dim');
      expect(drawn('2026-12-06')).toBe('clear');
    });

    it('clears the day under the pointer by its own date, and dims every other day', () => {
      carry();
      expect(drawn('2026-12-05')).toBe('clear');
      expect(drawn('2026-12-04')).toBe('dim');
      expect(drawn('2026-12-06')).toBe('dim');
      expect(drawn('2027-12-05')).toBe('dim');
    });

    it('dims every day when the pointer is on no day', () => {
      store.getState().begin({ kind: 'task', keyboard: false, grab: null });
      expect(drawn('2026-12-05')).toBe('dim');
      expect(drawn('2026-12-06')).toBe('dim');
    });

    it('marks nothing once the pointer is over the sidebar', () => {
      carry();
      store.getState().setZone('sidebar');
      expect(drawn('2026-12-05')).toBeUndefined();
      expect(drawn('2026-12-06')).toBeUndefined();
    });

    it('marks nothing while the thing carried is a time block', () => {
      carry('block');
      expect(drawn('2026-12-05')).toBeUndefined();
      expect(drawn('2026-12-06')).toBeUndefined();
    });

    const dimDrawn = (): string | undefined =>
      renderToStaticMarkup(
        React.createElement(Dim as React.ElementType, { className: 'calendarNav' }, 'Dec')
      ).match(/data-drag-area="(\w+)"/)?.[1];

    it('dims the month header and the weekday row while a task is carried over the main view, and never clears them', () => {
      expect(dimDrawn()).toBeUndefined();
      carry();
      expect(dimDrawn()).toBe('dim');
      store.getState().setOver('cal-day:2026-12-06', '2026-12-06', false);
      expect(dimDrawn()).toBe('dim');
      store.getState().setZone('sidebar');
      expect(dimDrawn()).toBeUndefined();
    });

    it('marks no month header or weekday row for a time block, or after the drop', () => {
      carry('block');
      expect(dimDrawn()).toBeUndefined();
      store.getState().end();
      carry();
      store.getState().end();
      expect(dimDrawn()).toBeUndefined();
    });

    it('marks nothing again after the drop', () => {
      carry();
      store.getState().end();
      expect(drawn('2026-12-05')).toBeUndefined();
    });
  });

  describe('The calendar view styles (plan 80)', () => {
    it('has no dashed blue day outline any more, and no layer of its own', () => {
      expect(calendarCss).not.toContain('dayCellDragOver');
      expect(calendarCss).not.toContain('dashed');
      expect(calendarCss).not.toContain('outline');
      expect(calendarCss).not.toContain('::after');
    });

    it('dims the picked chip in place, with a rule that the base chip rule does not hide', () => {
      const picked = ruleBody(calendarCss, ".taskPill[data-dragging='true']");
      expect(picked).toContain('opacity: var(--drag-source-opacity);');
      expect(picked).toContain('cursor: grabbing;');
      expect(brokenRules(picked)).toEqual([]);
      expect(tokenNames.has('--drag-source-opacity')).toBe(true);

      // The calendar-look test finds the base rule by its first ".taskPill {": that must stay the base rule
      const base = calendarCss.indexOf('.taskPill {');
      expect(calendarCss[base - 1]).toBe('\n');
      expect(ruleBody(calendarCss, '.taskPill')).toContain('cursor: grab;');
      expect(calendarCss.indexOf(".taskPill[data-dragging='true'] {")).toBeGreaterThan(base);
      expect(calendarCss).not.toMatch(/ \.taskPill \{/);
    });

    it('gives each part that can carry the dark layer a place to anchor it', () => {
      for (const selector of ['.calendarNav', '.weekdayHeader', '.dayCell']) {
        const body = ruleBody(calendarCss, selector);
        expect(body, selector).toContain('position: relative;');
        expect(brokenRules(body), selector).toEqual([]);
      }
    });

    it('has nothing in the sheet that the rules of the project forbid', () => {
      expect(brokenRules(calendarCss)).toEqual([]);
    });
  });

  describe('The calendar day drop in App (plan 80)', () => {
    const end = appTsx.slice(appTsx.indexOf('const handleAppDragEnd'));
    const branchStart = end.indexOf('const calendarDay = calendarDayOf(over.id);');
    const planned = end.indexOf(
      'const overData = over.data?.current as PlannedDropData | undefined;'
    );
    const branch = end.slice(branchStart, planned);

    it('imports the day reader from the collision file, not from the lazy calendar', () => {
      expect(appTsx).toMatch(
        /import \{ schedulerCollisionDetection, calendarDayOf \} from '\.\/features\/lists\/scheduler\/schedulerCollision\.js';/
      );
      expect(appTsx).not.toContain('ProjectCalendarView');
    });

    it('handles the day after the tag drop and before the Planned day drop', () => {
      expect(branchStart).toBeGreaterThan(end.indexOf("overIdStr.startsWith('tag:')"));
      expect(planned).toBeGreaterThan(branchStart);
      expect(branchStart).toBeGreaterThan(-1);
    });

    it('saves the due date with the call the calendar always used, and stops there', () => {
      expect(branch).toContain('const calendarDay = calendarDayOf(over.id);');
      expect(branch).toContain(
        'await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: calendarDay });'
      );
      expect(branch).toContain('task.due_date !== calendarDay');
      expect(branch).toMatch(/return;\s*}\s*$/);
      expect(branch).not.toContain('pushAction');
      expect(branch).not.toContain('refusesDrop');
      expect(branch).not.toContain('toISOString');
    });

    it('hands the key of the day under the pointer to the look store', () => {
      expect(appTsx).toContain(
        '(over?.data?.current as { groupKey?: string } | undefined)?.groupKey ?? null,'
      );
    });

    it('still asks refusesDrop in exactly two places', () => {
      expect(appTsx.match(/refusesDrop\(\{/g)).toHaveLength(2);
      const first = end.indexOf('refusesDrop({');
      expect(first).toBeGreaterThan(-1);
      expect(first).toBeLessThan(end.indexOf("overIdStr.startsWith('list:')"));
    });
  });
});

describe('Project timeline bars', () => {
  const read = (file: string): string =>
    readFileSync(path.resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

  /** The text between the braces of the rule that starts with `selector`, or '' */
  function ruleBody(css: string, selector: string): string {
    const start = css.search(
      new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`)
    );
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
  const tokenNames = new Set([...tokens.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(m => m[1]));

  /**
   * What the project's rules forbid in a new rule: !important, a hex or rgb colour, a gradient, a missing variable.
   * A property the rule declares itself (a per-element value set from the code) is not missing.
   */
  function brokenRules(body: string, ownNames: boolean = true): string[] {
    const own = new Set(ownNames ? [...body.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(m => m[1]) : []);
    const broken: string[] = [];
    if (/!important/.test(body)) broken.push('!important');
    if (/#[0-9a-fA-F]{3,8}\b/.test(body)) broken.push('hex colour');
    if (/rgba?\(/.test(body)) broken.push('rgb colour');
    if (/gradient\(/.test(body)) broken.push('gradient');
    for (const match of body.matchAll(/var\((--[\w-]+)/g)) {
      if (!tokenNames.has(match[1]) && !own.has(match[1])) broken.push(`missing ${match[1]}`);
    }
    return broken;
  }

  const tsx = read('src/renderer/features/projects/ProjectTimelineView.tsx');
  const css = read('src/renderer/features/projects/ProjectTimelineView.module.css');

  /** The source from `from` up to (not including) `to` */
  function between(source: string, from: string, to: string): string {
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    return start === -1 || end === -1 ? '' : source.slice(start, end);
  }

  type Specificity = [ids: number, classes: number, elements: number];

  /**
   * The specificity of one selector, as the cascade counts it: ids; classes, attributes and pseudo-classes;
   * elements and pseudo-elements. A functional pseudo-class (:not, :is, ...) is refused, not guessed at.
   */
  function specificity(selector: string): Specificity {
    if (/:(not|is|where|has|matches)\(/.test(selector)) {
      throw new Error(`No specificity for ${selector}: it uses a functional pseudo-class`);
    }
    let rest = selector;
    const take = (pattern: RegExp): number => {
      const found = rest.match(pattern)?.length ?? 0;
      rest = rest.replace(pattern, ' ');
      return found;
    };
    const attributes = take(/\[[^\]]*\]/g);
    const pseudoElements = take(/::[\w-]+(\([^)]*\))?|:(before|after|first-line|first-letter)\b/g);
    const ids = take(/#[\w-]+/g);
    const classes = take(/\.[\w-]+/g);
    const pseudoClasses = take(/:[\w-]+(\([^)]*\))?/g);
    const elements = rest.split(/[\s>+~]+/).filter(token => /^[a-zA-Z][\w-]*$/.test(token)).length;
    return [ids, classes + attributes + pseudoClasses, elements + pseudoElements];
  }

  /** Positive when `a` beats `b`, negative when it loses, 0 when they tie */
  const compareSpecificity = (a: Specificity, b: Specificity): number =>
    a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

  /** Every rule of a sheet, one entry per selector, in file order. Media rules are read through, other at-rules skipped. */
  function rulesOf(sheet: string): Array<{ selector: string; body: string; order: number }> {
    const found: Array<{ selector: string; body: string; order: number }> = [];
    const read = (text: string): void => {
      let from = 0;
      while (from < text.length) {
        const open = text.indexOf('{', from);
        if (open === -1) return;
        const prelude = text.slice(from, open).trim();
        let depth = 0;
        let close = open;
        for (; close < text.length; close++) {
          if (text[close] === '{') depth++;
          if (text[close] === '}' && --depth === 0) break;
        }
        const inner = text.slice(open + 1, close);
        if (/^@(media|supports)\b/.test(prelude)) read(inner);
        else if (!prelude.startsWith('@')) {
          for (const selector of prelude.split(',')) {
            found.push({
              selector: selector.trim().replace(/\s+/g, ' '),
              body: inner,
              order: found.length,
            });
          }
        }
        from = close + 1;
      }
    };
    read(sheet.replace(/\/\*[\s\S]*?\*\//g, ''));
    return found;
  }

  const SETS_OPACITY = /(?:^|[;\s])opacity\s*:/;

  /** The rules of a sheet that set an opacity on a bar (any selector with .taskBar in it) */
  const barOpacityRules = (sheet: string) =>
    rulesOf(sheet).filter(
      rule => rule.selector.includes('.taskBar') && SETS_OPACITY.test(rule.body)
    );

  /**
   * The bar rules that set an opacity and could win over the held rule: one that is more specific, or as
   * specific and later in the file. Empty when the held rule always wins.
   */
  function rivalsOfHeld(sheet: string, held: string = '.taskBar.taskBarHeld'): string[] {
    const rules = barOpacityRules(sheet);
    const mine = rules.find(rule => rule.selector === held);
    if (!mine) return [`${held} sets no opacity`];
    return rules
      .filter(rule => rule !== mine)
      .filter(rule => {
        const tie = compareSpecificity(specificity(rule.selector), specificity(held));
        return tie > 0 || (tie === 0 && rule.order > mine.order);
      })
      .map(rule => rule.selector);
  }

  describe('Timeline bars: when a press counts as carrying the bar (plan 80)', () => {
    it('is a click until the pointer has moved 4 px sideways, either way', () => {
      expect(isBarCarried(0)).toBe(false);
      expect(isBarCarried(3)).toBe(false);
      expect(isBarCarried(-3)).toBe(false);
      expect(isBarCarried(3.99)).toBe(false);
      expect(isBarCarried(-3.99)).toBe(false);
      expect(isBarCarried(4)).toBe(true);
      expect(isBarCarried(-4)).toBe(true);
      expect(isBarCarried(120)).toBe(true);
      expect(isBarCarried(-120)).toBe(true);
    });

    it('keeps the 4 px on its own line, apart from the two sizes that tokens.css pins', () => {
      expect(tsx).toMatch(/^const CARRY_AFTER_PX = 4;$/m);
      expect(tsx).toMatch(/^const ROW_HEIGHT = \d+;$/m);
      expect(tsx).toMatch(/^const NAMES_WIDTH = \d+;$/m);
    });
  });

  describe('Timeline bars: a bar at rest (plan 80)', () => {
    const project = { id: 'p1', name: 'Launch' } as Project;
    const task = (overrides: Partial<Task>): Task =>
      ({ id: 't1', title: 'Send invoice', priority: 0, is_completed: 0, ...overrides }) as Task;
    const tasks = [
      task({ id: 'open', due_date: '2026-11-30' }),
      task({ id: 'done', due_date: '2026-11-30', is_completed: 1 }),
      task({ id: 'none', due_date: null }),
    ];
    // React warns that a layout effect does nothing on the server; the page is only read as text here
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const markup = renderToStaticMarkup(
      React.createElement(ProjectTimelineView, {
        project,
        tasks,
        milestones: [],
        onSelectTask: () => undefined,
      })
    );
    quiet.mockRestore();

    /** The class list and style of every bar in the markup */
    const bars = [...markup.matchAll(/<div class="([^"]*)"([^>]*)>/g)]
      .filter(m => m[1]!.split(' ').includes(String(timelineStyles.taskBar)))
      .map(m => ({ classes: m[1]!.split(' '), rest: m[2]! }));

    it('draws one bar per task, none held and none with a preview', () => {
      expect(bars).toHaveLength(3);
      for (const bar of bars) {
        expect(bar.classes).not.toContain(String(timelineStyles.taskBarHeld));
        expect(bar.classes).not.toContain(String(timelineStyles.taskBarPreview));
      }
      for (const bar of bars) expect(bar.rest).not.toContain('aria-hidden');
    });

    it('sets only left and width on a bar, so a completed bar shows its own 0.55', () => {
      for (const bar of bars) {
        expect(bar.rest).toMatch(/style="left:[\d.]+(px)?;width:[\d.]+px"/);
        expect(bar.rest).not.toContain('opacity');
      }
      const done = bars.filter(b => b.classes.includes(String(timelineStyles.taskBarCompleted)));
      expect(done).toHaveLength(1);
    });
  });

  describe('Timeline bars: the drag handlers (plan 80)', () => {
    const handlers = between(tsx, 'const handleBarMouseDown', 'const canvasWidth');
    const mouseDown = between(handlers, 'const handleBarMouseDown', 'function end()');
    const mouseMove = between(handlers, 'function handleMouseMove', 'async function handleMouseUp');
    const mouseUp = between(handlers, 'async function handleMouseUp', 'endDragRef.current = end;');
    const registration = handlers.slice(handlers.indexOf('endDragRef.current = end;'));

    it('has all three pieces in the order the file reads them', () => {
      expect(handlers).not.toBe('');
      expect(mouseDown).not.toBe('');
      expect(mouseMove).not.toBe('');
      expect(mouseUp).not.toBe('');
      expect(registration).not.toBe('');
    });

    it('does not dim on the press itself, so a plain click never dims the bar', () => {
      expect(mouseDown).toContain('e.stopPropagation();');
      expect(mouseDown).toContain('dragStartXRef.current = e.clientX;');
      expect(mouseDown).toContain('dragOrigDateRef.current = task.due_date || today;');
      expect(mouseDown).not.toContain('setDraggingTaskId');
      expect(handlers.match(/setDraggingTaskId\(task\.id\)/g)).toHaveLength(1);
    });

    it('dims once, and only after the pointer has moved 4 px', () => {
      expect(mouseMove).toContain('if (!carried && isBarCarried(dragShiftRef.current)) {');
      expect(mouseMove).toContain('carried = true;');
      expect(mouseMove).toContain('setDraggingTaskId(task.id);');
      expect(mouseMove.indexOf('carried = true;')).toBeLessThan(
        mouseMove.indexOf('setDraggingTaskId(task.id);')
      );
      expect(tsx).toContain('Math.abs(shift) >= CARRY_AFTER_PX');
    });

    it('moves the preview through one custom property, also when the preview appears', () => {
      expect(mouseMove).toContain(
        "previewRef.current?.style.setProperty('--bar-shift', `${dragShiftRef.current}px`);"
      );
      expect(mouseMove).toContain(
        'dragShiftRef.current = moveEvent.clientX - dragStartXRef.current;'
      );
      // The move that crosses 4 px runs before the preview exists: the ref applies the latest value on mount
      expect(tsx).toContain('previewRef.current = el;');
      expect(tsx).toContain("el?.style.setProperty('--bar-shift', `${dragShiftRef.current}px`);");
      expect(tsx.match(/style\.setProperty\('--bar-shift'/g)).toHaveLength(2);
    });

    it('ends the drag when the move arrives with no button down (a release over the title bar)', () => {
      const guard = mouseMove.indexOf('if (moveEvent.buttons === 0) {');
      expect(guard).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(mouseMove.indexOf('dragShiftRef.current ='));
      expect(mouseMove.slice(guard, mouseMove.indexOf('dragShiftRef.current ='))).toContain(
        'end();'
      );
    });

    it('still saves from the mouse-up alone, with the same payload', () => {
      expect(mouseUp).toContain('end();');
      expect(mouseUp).toContain('const deltaX = upEvent.clientX - dragStartXRef.current;');
      expect(mouseUp).toContain('const daysShift = Math.round(deltaX / dayWidth);');
      expect(mouseUp).toContain('if (daysShift !== 0 && dragOrigDateRef.current) {');
      expect(mouseUp).toContain('await updateTask({ id: task.id, due_date: newDueDate });');
      expect(mouseUp).not.toContain('dragShiftRef');
      expect(mouseUp).not.toContain('carried');
      expect(tsx).not.toContain('toISOString');
    });

    it('listens once to each of mouse-move, mouse-up and blur, and lets go of all three', () => {
      expect(registration).toContain("window.addEventListener('mousemove', handleMouseMove);");
      expect(registration).toContain("window.addEventListener('mouseup', handleMouseUp);");
      expect(registration).toContain("window.addEventListener('blur', end);");
      expect(tsx.match(/window\.addEventListener\('mouseup'/g)).toHaveLength(1);
      expect(tsx.match(/window\.addEventListener\('mousemove'/g)).toHaveLength(1);
      expect(tsx.match(/window\.addEventListener\('blur'/g)).toHaveLength(1);
      const end = between(handlers, 'function end()', 'function handleMouseMove');
      expect(end).toContain("window.removeEventListener('mousemove', handleMouseMove);");
      expect(end).toContain("window.removeEventListener('mouseup', handleMouseUp);");
      expect(end).toContain("window.removeEventListener('blur', end);");
      expect(end).toContain('setDraggingTaskId(null);');
    });

    it('also lets go when the view goes away, using window and never document', () => {
      expect(tsx).toContain('useEffect(() => () => endDragRef.current?.(), []);');
      expect(tsx).toContain('endDragRef.current = end;');
      expect(tsx).toMatch(/import React, \{[^}]*\buseEffect\b[^}]*\} from 'react';/);
      expect(tsx).not.toMatch(/\bdocument\b/);
      expect(tsx).not.toContain('createPortal');
      expect(tsx).not.toContain('useDragUiStore');
    });

    it('keeps the order of the lines that the drag depends on (the run below drives the same order)', () => {
      const inOrder = (source: string, parts: string[]): void => {
        const at = parts.map(part => source.indexOf(part));
        for (const [i, part] of parts.entries()) expect(at[i], part).toBeGreaterThan(-1);
        expect(at, parts.join(' < ')).toEqual([...at].sort((a, b) => a - b));
      };

      // A move with no button down lets go and stops, before the shift is read
      inOrder(mouseMove, [
        'if (moveEvent.buttons === 0) {',
        'end();',
        'return;',
        'dragShiftRef.current = moveEvent.clientX - dragStartXRef.current;',
        "previewRef.current?.style.setProperty('--bar-shift', `${dragShiftRef.current}px`);",
        'if (!carried && isBarCarried(dragShiftRef.current)) {',
        'carried = true;',
        'setDraggingTaskId(task.id);',
      ]);
      const guard = mouseMove.indexOf('if (moveEvent.buttons === 0) {');
      expect(mouseMove.slice(guard, mouseMove.indexOf('dragShiftRef.current ='))).toMatch(
        /end\(\);\s*return;\s*}/
      );

      // The mouse-up lets go of the listeners and the preview before it saves, so a failed save leaves nothing behind
      inOrder(mouseUp, [
        'end();',
        'const deltaX = upEvent.clientX - dragStartXRef.current;',
        'const daysShift = Math.round(deltaX / dayWidth);',
        'await updateTask({ id: task.id, due_date: newDueDate });',
      ]);
      expect(mouseUp.match(/end\(\);/g)).toHaveLength(1);
      expect(mouseUp.match(/updateTask\(/g)).toHaveLength(1);

      // The way to let go is registered before the first listener goes up
      inOrder(registration, [
        'endDragRef.current = end;',
        "window.addEventListener('mousemove', handleMouseMove);",
        "window.addEventListener('mouseup', handleMouseUp);",
        "window.addEventListener('blur', end);",
      ]);
    });
  });

  describe('Timeline bars: the drag, run in the hook harness (plan 80)', () => {
    // The text checks above say what the handlers contain; this block runs them. It runs the real
    // ProjectTimelineView in the hook harness, with window listeners that a test can fire. The mocks are set
    // up here and taken away after this block (the file renders other components with the real React).
    type Listener = (event: Record<string, unknown>) => unknown;
    type PreviewElement = { style: { setProperty: (name: string, value: string) => void } };
    type RefCallback = (element: PreviewElement | null) => void;

    const updateTask = vi.fn();
    const project = { id: 'p1', name: 'Launch' } as Project;
    const barTask = (due: string | null): Task =>
      ({ id: 't1', title: 'Send invoice', priority: 0, is_completed: 0, due_date: due }) as Task;
    // The default "week" zoom draws one day 32 px wide, and the clock is 25 November 2026 in India
    const DAY = 32;
    const NONE = { mousemove: 0, mouseup: 0, blur: 0 };
    const ONE_EACH = { mousemove: 1, mouseup: 1, blur: 1 };

    let Timeline: typeof ProjectTimelineView;
    let listeners: Map<string, Set<Listener>>;
    let views: Array<{ unmount: () => void }>;

    beforeAll(async () => {
      vi.resetModules();
      vi.doMock('react', async importOriginal =>
        withHarnessHooks((await importOriginal()) as Record<string, unknown>)
      );
      vi.doMock('../../src/renderer/stores/selectionStore.js', async importOriginal =>
        withPlainSelectionStore(await importOriginal())
      );
      vi.doMock('../../src/renderer/stores/taskStore.js', () => ({
        useTaskStore: () => ({ updateTask }),
      }));
      vi.doMock('../../src/renderer/stores/projectStore.js', () => ({
        useProjectStore: () => ({ toggleMilestone: vi.fn(), dependenciesByTaskId: {} }),
      }));
      ({ ProjectTimelineView: Timeline } =
        await import('../../src/renderer/features/projects/ProjectTimelineView.js'));
    });

    afterAll(() => {
      vi.doUnmock('react');
      vi.doUnmock('../../src/renderer/stores/selectionStore.js');
      vi.doUnmock('../../src/renderer/stores/taskStore.js');
      vi.doUnmock('../../src/renderer/stores/projectStore.js');
      vi.resetModules();
    });

    beforeEach(() => {
      updateTask.mockReset();
      views = [];
      listeners = new Map();
      useIndiaTime(MID_MORNING);
      vi.stubGlobal('window', {
        addEventListener: (type: string, listener: Listener) => {
          listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
        },
        removeEventListener: (type: string, listener: Listener) => {
          listeners.get(type)?.delete(listener);
        },
      });
    });

    afterEach(() => {
      for (const view of views) view.unmount();
      restoreTime();
      vi.unstubAllGlobals();
    });

    const registered = () => ({
      mousemove: listeners.get('mousemove')?.size ?? 0,
      mouseup: listeners.get('mouseup')?.size ?? 0,
      blur: listeners.get('blur')?.size ?? 0,
    });

    /** What a browser does with an event: only the listeners that are still there run, each once */
    function fire(type: string, event: Record<string, unknown> = {}): Promise<unknown[]> {
      const heard = [...(listeners.get(type) ?? [])];
      return Promise.all(heard.filter(fn => listeners.get(type)?.has(fn)).map(fn => fn(event)));
    }

    const classesOf = (element: React.ReactElement<{ className?: unknown }>): string[] =>
      String(element.props.className).split(' ');
    const withClass = (tree: unknown, name: unknown) =>
      findAll(tree, el => classesOf(el).includes(String(name)));
    const refOf = (element: unknown): RefCallback | null => {
      const found = element as { ref?: RefCallback | null; props: { ref?: RefCallback | null } };
      return found.ref ?? found.props.ref ?? null;
    };

    /** One mounted timeline with one task, and the hands to press, move and let go */
    function open(due: string | null = '2026-11-30') {
      const onSelectTask = vi.fn();
      const view = mount(Timeline, {
        project,
        tasks: [barTask(due)],
        milestones: [],
        onSelectTask,
      });
      views.push(view);

      /** Every `--bar-shift` the page has written to a preview, in order */
      const writes: string[] = [];
      let hold: { callback: RefCallback; element: PreviewElement } | null = null;

      /** What React does after a render: gives the preview's element to its ref, and takes it back when it goes */
      const commit = (): void => {
        const [preview] = withClass(view.tree, timelineStyles.taskBarPreview);
        const callback = preview ? refOf(preview) : null;
        if (hold && hold.callback !== callback) {
          hold.callback(null);
          hold = null;
        }
        if (callback && !hold) {
          const element: PreviewElement = {
            style: { setProperty: (name, value) => void writes.push(`${name}: ${value}`) },
          };
          callback(element);
          hold = { callback, element };
        }
      };

      const bar = () =>
        withClass(view.tree, timelineStyles.taskBar).find(
          el => !classesOf(el).includes(String(timelineStyles.taskBarPreview))
        )!;

      /** Fires an event at the window, then lets React commit what it changed */
      const send = async (type: string, event: Record<string, unknown> = {}) => {
        try {
          return await fire(type, event);
        } finally {
          commit();
        }
      };

      return {
        writes,
        onSelectTask,
        click: () => bar().props.onClick({ ctrlKey: false, metaKey: false, shiftKey: false }),
        previews: (): number => withClass(view.tree, timelineStyles.taskBarPreview).length,
        isHeld: (): boolean => classesOf(bar()).includes(String(timelineStyles.taskBarHeld)),
        press(clientX: number, extra: Record<string, unknown> = {}) {
          const stopPropagation = vi.fn();
          bar().props.onMouseDown({ stopPropagation, clientX, ...extra });
          commit();
          return stopPropagation;
        },
        fire: send,
        move: (clientX: number, buttons = 1) => send('mousemove', { buttons, clientX }),
        up: (clientX: number) => send('mouseup', { clientX }),
        unmount() {
          view.unmount();
          commit();
        },
      };
    }

    it('listens once to each of mouse-move, mouse-up and blur from a press, and dims nothing yet', () => {
      const bar = open();
      expect(registered()).toEqual(NONE);

      const stop = bar.press(500);

      expect(stop).toHaveBeenCalledTimes(1);
      expect(registered()).toEqual(ONE_EACH);
      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
    });

    it.each(['ctrlKey', 'metaKey', 'shiftKey'])(
      'starts no drag from a press with %s: that picks the bar',
      key => {
        const bar = open();
        bar.press(500, { [key]: true });
        expect(registered()).toEqual(NONE);
        expect(bar.isHeld()).toBe(false);
      }
    );

    it('is a click for a move of 3 px either way: no held bar, no preview, the press still waits', async () => {
      const bar = open();
      bar.press(500);

      await bar.move(503);
      await bar.move(497);

      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
      expect(bar.writes).toEqual([]);
      expect(registered()).toEqual(ONE_EACH);
    });

    it('carries the bar at 4 px to the right: it is held, with exactly one preview', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(503);

      await bar.move(504);

      expect(bar.isHeld()).toBe(true);
      expect(bar.previews()).toBe(1);
      expect(registered()).toEqual(ONE_EACH);
    });

    it('carries the bar at 4 px to the left too', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(497);

      await bar.move(496);

      expect(bar.isHeld()).toBe(true);
      expect(bar.previews()).toBe(1);
      expect(bar.writes).toEqual(['--bar-shift: -4px']);
    });

    it('moves the preview with the pointer: each move writes its own shift, and no second preview appears', async () => {
      const bar = open();
      bar.press(500);

      await bar.move(504);
      // The preview did not exist for the move that crossed 4 px: its element takes the latest shift as it appears
      expect(bar.writes).toEqual(['--bar-shift: 4px']);

      for (const clientX of [510, 507, 480]) {
        await bar.move(clientX);
        expect(bar.previews()).toBe(1);
        expect(bar.isHeld()).toBe(true);
      }

      expect(bar.writes).toEqual([
        '--bar-shift: 4px',
        '--bar-shift: 10px',
        '--bar-shift: 7px',
        '--bar-shift: -20px',
      ]);
      expect(updateTask).not.toHaveBeenCalled();
    });

    it('lets go at a move with no button down, even a far one, and does not carry the bar', async () => {
      const bar = open();
      bar.press(500);

      await bar.move(600, 0);

      expect(registered()).toEqual(NONE);
      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
      expect(updateTask).not.toHaveBeenCalled();
    });

    it('lets go at a move with no button down after the carry: the preview goes, and nothing writes to it again', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(520);
      expect(bar.previews()).toBe(1);
      expect(bar.writes).toEqual(['--bar-shift: 20px']);

      await bar.move(540, 0);

      expect(registered()).toEqual(NONE);
      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
      expect(bar.writes).toEqual(['--bar-shift: 20px']);
      expect(updateTask).not.toHaveBeenCalled();
    });

    it.each([
      [596, '2026-12-03'],
      [436, '2026-11-28'],
    ])(
      'saves { id, due_date } from the mouse-up at %i px alone, with every listener already gone',
      async (upAt, due) => {
        const bar = open();
        const seen: unknown[] = [];
        updateTask.mockImplementation(async () => {
          seen.push({ ...registered(), previews: bar.previews(), held: bar.isHeld() });
        });
        bar.press(500);
        await bar.move(504);
        await bar.move(540);

        await bar.up(upAt);

        expect(updateTask).toHaveBeenCalledTimes(1);
        expect(updateTask.mock.calls[0]).toEqual([{ id: 't1', due_date: due }]);
        expect(Object.keys(updateTask.mock.calls[0]![0] as object).sort()).toEqual([
          'due_date',
          'id',
        ]);
        // When the save was asked for the drag was already over
        expect(seen).toEqual([{ ...NONE, previews: 0, held: false }]);
        expect(registered()).toEqual(NONE);
        expect(bar.isHeld()).toBe(false);
        expect(bar.previews()).toBe(0);
      }
    );

    it('measures the save from the mouse-up, not from the last move', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(504);
      await bar.move(540); // one day on, as the last move saw it

      await bar.up(500 + 3 * DAY);

      expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2026-12-03' });
    });

    it('writes today plus the drag distance for a bar with no due date', async () => {
      const bar = open(null);
      bar.press(500);
      await bar.move(520);

      await bar.up(500 + 2 * DAY);

      expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: '2026-11-27' });
    });

    it('saves nothing for a click, or for a drag that ends short of half a day, and lets go', async () => {
      const click = open();
      click.press(500);
      await click.up(500);
      expect(updateTask).not.toHaveBeenCalled();
      expect(registered()).toEqual(NONE);
      expect(click.isHeld()).toBe(false);

      const short = open();
      short.press(500);
      await short.move(510);
      expect(short.isHeld()).toBe(true);
      await short.up(510);
      expect(updateTask).not.toHaveBeenCalled();
      expect(registered()).toEqual(NONE);
      expect(short.isHeld()).toBe(false);
      expect(short.previews()).toBe(0);
    });

    it('leaves no listener and no preview behind when the save fails', async () => {
      const bar = open();
      updateTask.mockRejectedValue(new Error('disk full'));
      bar.press(500);
      await bar.move(520);
      expect(bar.previews()).toBe(1);

      await expect(bar.up(500 + 2 * DAY)).rejects.toThrow('disk full');

      expect(updateTask).toHaveBeenCalledTimes(1);
      expect(registered()).toEqual(NONE);
      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
    });

    it('ends the drag when the window loses focus, saves nothing and takes the preview away', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(540);
      expect(bar.previews()).toBe(1);

      await bar.fire('blur');

      expect(registered()).toEqual(NONE);
      expect(bar.isHeld()).toBe(false);
      expect(bar.previews()).toBe(0);
      // Nothing is listening any more, so a later release saves nothing either
      await bar.up(700);
      expect(updateTask).not.toHaveBeenCalled();
    });

    it('lets go of its listeners when the view goes away in the middle of a drag', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(540);
      expect(registered()).toEqual(ONE_EACH);

      bar.unmount();

      expect(registered()).toEqual(NONE);
      await bar.up(700);
      expect(updateTask).not.toHaveBeenCalled();
    });

    it('lets go of its listeners when the view goes away before the bar has moved, too', () => {
      const bar = open();
      bar.press(500);
      expect(registered()).toEqual(ONE_EACH);

      bar.unmount();

      expect(registered()).toEqual(NONE);
    });

    it('keeps the bar carried when the pointer comes back inside 4 px of the press', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(520);

      await bar.move(501);

      expect(bar.isHeld()).toBe(true);
      expect(bar.previews()).toBe(1);
      expect(bar.writes).toEqual(['--bar-shift: 20px', '--bar-shift: 1px']);
      expect(registered()).toEqual(ONE_EACH);
    });

    it.each([
      [20, '2026-12-01'],
      [-20, '2026-11-29'],
    ])('rounds a mouse-up %i px away to the nearest day', async (offset, due) => {
      const bar = open();
      bar.press(500);
      await bar.move(500 + Math.sign(offset) * 5);

      await bar.up(500 + offset);

      expect(updateTask).toHaveBeenCalledWith({ id: 't1', due_date: due });
    });

    it.each([12, -12])(
      'keeps the date for a mouse-up %i px away: under half a day',
      async offset => {
        const bar = open();
        bar.press(500);
        await bar.move(500 + Math.sign(offset) * 5);

        await bar.up(500 + offset);

        expect(updateTask).not.toHaveBeenCalled();
      }
    );

    it('holds only the bar that was pressed, with two bars on the page', async () => {
      const view = mount(Timeline, {
        project,
        tasks: [barTask('2026-11-30'), { ...barTask('2026-12-02'), id: 't2' } as Task],
        milestones: [],
        onSelectTask: vi.fn(),
      });
      views.push(view);
      const originals = () =>
        withClass(view.tree, timelineStyles.taskBar).filter(
          el => !classesOf(el).includes(String(timelineStyles.taskBarPreview))
        );
      expect(originals()).toHaveLength(2);

      originals()[0]!.props.onMouseDown({ stopPropagation: vi.fn(), clientX: 500 });
      await fire('mousemove', { buttons: 1, clientX: 520 });

      expect(
        originals().map(el => classesOf(el).includes(String(timelineStyles.taskBarHeld)))
      ).toEqual([true, false]);
    });

    it('selects the task when the bar is clicked', () => {
      const bar = open();
      bar.click();
      expect(bar.onSelectTask).toHaveBeenCalledTimes(1);
    });

    it('starts the next press clean after a drag has ended', async () => {
      const bar = open();
      bar.press(500);
      await bar.move(520);
      await bar.up(510);
      expect(bar.isHeld()).toBe(false);
      expect(registered()).toEqual(NONE);
      expect(updateTask).not.toHaveBeenCalled();

      bar.press(800);
      expect(registered()).toEqual(ONE_EACH);
      await bar.move(803);
      expect(bar.isHeld()).toBe(false);
      await bar.move(804);
      expect(bar.isHeld()).toBe(true);
      expect(bar.previews()).toBe(1);
    });
  });

  describe('Timeline bars: the markup of a bar and its preview (plan 80)', () => {
    const rows = between(tsx, 'Task Bar Rows', 'export default');
    const original = between(
      rows,
      'className={`${styles.taskBar} ${barState} ${isHeld',
      '{isHeld && ('
    );
    const preview = between(rows, '{isHeld && (', '{edgeNote(');

    it('gives the bar left and width only, with no opacity of its own', () => {
      expect(original).not.toBe('');
      expect(original).toContain('style={{ left, width }}');
      expect(original).not.toContain('opacity');
      expect(tsx).not.toMatch(/opacity:\s*draggingTaskId/);
      const styles = [...tsx.matchAll(/style=\{\{[^}]*\}\}/g)].map(m => m[0]);
      expect(styles.length).toBeGreaterThanOrEqual(2);
      for (const style of styles) expect(style).not.toContain('opacity');
    });

    it('marks the held bar and keeps the old attributes of the bar', () => {
      expect(original).toContain("${isHeld ? styles.taskBarHeld : ''}");
      expect(rows).toContain('const isHeld = draggingTaskId === task.id;');
      expect(original).toContain('onMouseDown={(e) => {');
      expect(original).toContain('handleBarMouseDown(e, task);');
      expect(original).toContain(
        "title={`${capitalizeFirstLetter(task.title)} (Due: ${task.due_date || 'None'})`}"
      );
      expect(tsx).toContain('styles.taskBarUndated');
    });

    it('draws the preview only while the bar is held, after the bar, with no words and no title', () => {
      expect(preview).not.toBe('');
      expect(rows.indexOf('{isHeld && (')).toBeGreaterThan(rows.indexOf('onMouseDown'));
      expect(rows.indexOf('{isHeld && (')).toBeGreaterThan(rows.indexOf('title={`'));
      expect(rows.indexOf('{isHeld && (')).toBeLessThan(rows.indexOf('{edgeNote('));
      expect(preview).toContain('aria-hidden="true"');
      expect(preview).toContain(
        'className={`${styles.taskBar} ${barState} ${styles.taskBarPreview}`}'
      );
      expect(preview).toContain('style={{ left, width }}');
      expect(preview).not.toContain('title=');
      expect(preview).not.toContain('onMouseDown');
      expect(preview).not.toContain('onClick');
      expect(preview).not.toContain('capitalizeFirstLetter');
      expect(preview.trimEnd().endsWith(')}')).toBe(true);
      expect(preview).toMatch(/\/>\s*\)\}\s*$/);
    });

    it('gives the preview the same state classes as the bar', () => {
      const state = between(rows, 'const barState', 'return (');
      expect(state).toContain('styles.taskBarCompleted');
      expect(state).toContain('styles.taskBarOverdue');
      expect(state).toContain('styles.taskBarUndated');
      expect(original).toContain('${barState}');
      expect(preview).toContain('${barState}');
    });

    it('puts the original bar before the preview in the tree, so the first bar found is the original', () => {
      const firstBar = rows.indexOf('className={`${styles.taskBar} ${barState} ${isHeld');
      const previewBar = rows.indexOf(
        'className={`${styles.taskBar} ${barState} ${styles.taskBarPreview}'
      );
      expect(firstBar).toBeGreaterThan(-1);
      expect(previewBar).toBeGreaterThan(firstBar);
    });
  });

  describe('Timeline bars: the new rules (plan 80)', () => {
    const held = ruleBody(css, '.taskBar.taskBarHeld');
    const preview = ruleBody(css, '.taskBar.taskBarPreview');

    it('dims the held bar with the shared token, and beats the completed bar', () => {
      expect(held).toContain('opacity: var(--drag-source-opacity);');
      expect(brokenRules(held)).toEqual([]);
      expect(tokenNames.has('--drag-source-opacity')).toBe(true);
      const completed = ruleBody(css, '.taskBarCompleted');
      expect(completed).toContain('opacity: 0.55;');
      expect(
        compareSpecificity(specificity('.taskBar.taskBarHeld'), specificity('.taskBarCompleted'))
      ).toBeGreaterThan(0);
      // Nothing else in the file sets an opacity that could win over the held rule (next test)
      expect(rivalsOfHeld(css)).toEqual([]);
    });

    it('keeps the carried thing at 35 percent: the token is 0.35 in every theme', () => {
      expect([...tokens.matchAll(/--drag-source-opacity:\s*([\d.]+);/g)].map(m => m[1])).toEqual([
        '0.35',
        '0.35',
        '0.35',
      ]);
    });

    it('moves the preview with no transition of its own, and the bars only fade', () => {
      expect(preview).not.toContain('transition');
      expect(ruleBody(css, '.taskBar')).toMatch(/transition: opacity [^;,]*;/);
    });

    it('nothing in their sheets beats the dim of the picked chip or of the held row', () => {
      const rivals = (sheet: string, picked: string): string[] => {
        const rules = rulesOf(sheet).filter(rule => SETS_OPACITY.test(rule.body));
        const mine = rules.find(rule => rule.selector === picked);
        if (!mine) return [`${picked} sets no opacity`];
        return rules
          .filter(rule => rule !== mine)
          .filter(rule => {
            const tie = compareSpecificity(specificity(rule.selector), specificity(picked));
            return tie > 0 || (tie === 0 && rule.order > mine.order);
          })
          .map(rule => rule.selector);
      };
      expect(
        rivals(
          read('src/renderer/features/projects/ProjectCalendarView.module.css'),
          ".taskPill[data-dragging='true']"
        )
      ).toEqual([]);
      expect(rivals(read('src/renderer/features/sidebar/ListItem.module.css'), '.rowHeld')).toEqual(
        []
      );
    });

    it('counts specificity the way the cascade does', () => {
      const cases: Array<[string, Specificity]> = [
        ['.a', [0, 1, 0]],
        ['.a.b', [0, 2, 0]],
        ['.a .b', [0, 2, 0]],
        ['.a > .b + .c ~ .d', [0, 4, 0]],
        ['.a:hover .b', [0, 3, 0]],
        ['.a:active', [0, 2, 0]],
        ['.a[data-x="y.z"]', [0, 2, 0]],
        ["button.a[aria-pressed='true']", [0, 2, 1]],
        ['#x .y', [1, 1, 0]],
        ['div', [0, 0, 1]],
        ['div p', [0, 0, 2]],
        ['.a::after', [0, 1, 1]],
        ['.a:before', [0, 1, 1]],
        ['.a:hover::after', [0, 2, 1]],
        ['.toolbar > span', [0, 1, 1]],
        ['*', [0, 0, 0]],
      ];
      for (const [selector, expected] of cases)
        expect(specificity(selector), selector).toEqual(expected);
      expect(() => specificity('.a:not(.b)')).toThrow(/functional pseudo-class/);
      expect(compareSpecificity([0, 2, 0], [0, 1, 9])).toBeGreaterThan(0);
      expect(compareSpecificity([1, 0, 0], [0, 9, 9])).toBeGreaterThan(0);
      expect(compareSpecificity([0, 1, 1], [0, 1, 1])).toBe(0);
    });

    it('has no other rule that sets an opacity on a bar and could win over the held rule', () => {
      const rules = barOpacityRules(css);
      // The sheet's bar opacities are these two, and a transition on opacity is not one of them
      expect(rules.map(rule => rule.selector)).toEqual([
        '.taskBarCompleted',
        '.taskBar.taskBarHeld',
      ]);
      expect(ruleBody(css, '.taskBar')).toContain('transition: opacity');
      expect(specificity('.taskBar.taskBarHeld')).toEqual([0, 2, 0]);
      expect(rivalsOfHeld(css)).toEqual([]);
    });

    it('would see a rival: the check flags a more specific rule, and a later one as specific', () => {
      // A small sheet of its own, so that this test checks the check and not the sheet of the project
      const base = `.taskBar {\n  transition: opacity var(--transition-fast);\n}\n\n.taskBarCompleted {\n  opacity: 0.55;\n}\n\n.taskBar.taskBarHeld {\n  opacity: var(--drag-source-opacity);\n}\n`;
      expect(rivalsOfHeld(base)).toEqual([]);

      // a hover rule on the row is more specific than the held rule
      expect(rivalsOfHeld(`${base}\n.taskRow:hover .taskBar {\n  opacity: 1;\n}\n`)).toEqual([
        '.taskRow:hover .taskBar',
      ]);
      // a rule with the same two classes, further down the file, would win the tie
      expect(rivalsOfHeld(`${base}\n.taskBar.taskBarCompleted {\n  opacity: 1;\n}\n`)).toEqual([
        '.taskBar.taskBarCompleted',
      ]);
      // a selector list is checked selector by selector
      expect(
        rivalsOfHeld(
          `${base}\n.taskBarOverdue,\n.taskRow .taskBar.taskBarOverdue {\n  opacity: 1;\n}\n`
        )
      ).toEqual(['.taskRow .taskBar.taskBarOverdue']);
      // inside a media rule too
      expect(
        rivalsOfHeld(
          `${base}\n@media (min-width: 1px) {\n  .taskRow .taskBar {\n    opacity: 1;\n  }\n}\n`
        )
      ).toEqual(['.taskRow .taskBar']);
      // the same two classes, but above the held rule, lose the tie
      expect(rivalsOfHeld(`.taskBar.taskBarCompleted {\n  opacity: 1;\n}\n${base}`)).toEqual([]);
      // a rule with fewer classes loses, wherever it is
      expect(rivalsOfHeld(`${base}\n.taskBarOverdue {\n  opacity: 0.8;\n}\n`)).toEqual([]);
      // a rule that is not about a bar is not a rival
      expect(rivalsOfHeld(`${base}\n.taskRow:hover .edgeNote {\n  opacity: 1;\n}\n`)).toEqual([]);
      // a held rule that sets no opacity is itself reported
      expect(rivalsOfHeld(base.replace('opacity: var(--drag-source-opacity);', ''))).toEqual([
        '.taskBar.taskBarHeld sets no opacity',
      ]);

      // The sheet of the project with that hover rule added is flagged for it, besides what it is flagged for already
      expect(rivalsOfHeld(`${css}\n.taskRow:hover .taskBar {\n  opacity: 1;\n}\n`)).toEqual([
        ...rivalsOfHeld(css),
        '.taskRow:hover .taskBar',
      ]);
    });

    it('lifts the preview with the shared shadow and lets the pointer through', () => {
      expect(preview).toContain('box-shadow: var(--drag-card-shadow);');
      expect(preview).toContain('pointer-events: none;');
      expect(preview).toContain('transform: translateX(var(--bar-shift));');
      expect(preview).toContain('--bar-shift: 0px;');
      expect(brokenRules(preview)).toEqual([]);
      expect(tokenNames.has('--drag-card-shadow')).toBe(true);
    });

    it('is not hiding a missing variable: the one name the preview rule declares itself is the only one allowed', () => {
      expect(brokenRules(preview, false)).toEqual(['missing --bar-shift']);
      expect(tokenNames.has('--bar-shift')).toBe(false);
      expect(brokenRules('opacity: var(--not-in-tokens);')).toEqual(['missing --not-in-tokens']);
      expect(brokenRules('color: #fff; background: rgb(0, 0, 0); opacity: 1 !important;')).toEqual([
        '!important',
        'hex colour',
        'rgb colour',
      ]);
    });

    it('paints the preview above the bars and the today line, under the names column and the header', () => {
      const z = (selector: string): number =>
        Number(ruleBody(css, selector).match(/z-index:\s*(\d+);/)?.[1]);
      expect(z('.taskBar.taskBarPreview')).toBeGreaterThan(z('.taskBar'));
      expect(z('.taskBar.taskBarPreview')).toBeGreaterThanOrEqual(z('.todayLine'));
      expect(z('.taskBar.taskBarPreview')).toBeLessThan(z('.leftGutterColumn'));
      expect(z('.taskBar.taskBarPreview')).toBeLessThan(z('.headerRow'));
    });

    it('uses the two new class names in the code, and both exist in the styles', () => {
      for (const name of ['taskBarHeld', 'taskBarPreview']) {
        expect(css).toMatch(new RegExp(`\\.${name}\\b`));
        expect(tsx).toContain(`styles.${name}`);
        expect(String(timelineStyles[name])).not.toBe('undefined');
      }
    });

    it('adds no !important, hex, rgb or gradient anywhere in the file', () => {
      expect(brokenRules(css)).toEqual([]);
    });
  });
});

describe('Sidebar reordering', () => {
  const read = (file: string): string =>
    readFileSync(path.resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

  /** The text between the braces of the rule that starts with `selector`, or '' */
  function ruleBody(css: string, selector: string): string {
    const start = css.search(
      new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`)
    );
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

  /** The rule of `selector` that comes after the text `marker`: a selector that also ends a list of selectors is first found there */
  function ruleBodyAfter(css: string, marker: string, selector: string): string {
    const at = css.indexOf(marker);
    return at === -1 ? '' : ruleBody(css.slice(at), selector);
  }

  const tokens = read('src/renderer/styles/tokens.css');
  const tokenNames = new Set([...tokens.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(m => m[1]));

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

  const render = (props: Record<string, unknown>): string =>
    renderToStaticMarkup(
      React.createElement(ListItem, {
        list,
        isActive: false,
        taskCount: 6,
        showCount: true,
        droppableId: 'list:smart_my_day',
        onClick: () => {},
        ...props,
      })
    );

  describe('Sidebar reordering: the marks on a row', () => {
    it('a resting row carries none of the new marks', () => {
      const html = render({ isDraggable: true });
      expect(html).not.toMatch(/rowHeld/);
      expect(html).not.toMatch(/rowLand/);
      expect(html).not.toMatch(/data-landing/);
    });

    it('a held row is marked held, and not as landing', () => {
      const html = render({ isDraggable: true, isHeld: true });
      expect(html).toMatch(/class="[^"]*rowHeld/);
      expect(html).not.toMatch(/rowLand/);
      expect(html).not.toMatch(/data-landing/);
    });

    it('a row with the carried row landing below it has the line at its bottom', () => {
      const html = render({ isDraggable: true, landing: 'below' });
      expect(html).toMatch(/class="[^"]*rowLandBelow/);
      expect(html).toContain('data-landing="below"');
      expect(html).not.toMatch(/rowLandAbove/);
      expect(html).not.toMatch(/rowHeld/);
    });

    it('a row with the carried row landing above it has the line at its top', () => {
      const html = render({ isDraggable: true, landing: 'above' });
      expect(html).toMatch(/class="[^"]*rowLandAbove/);
      expect(html).toContain('data-landing="above"');
      expect(html).not.toMatch(/rowLandBelow/);
    });

    it('keeps its drop id and its resting look under the new marks, and never borrows the dnd-kit marks', () => {
      const html = render({ isDraggable: true, isHeld: true, landing: 'below' });
      expect(html).toContain('data-drop-id="list:smart_my_day"');
      expect(html).toContain('>6</span>');
      expect(html).not.toMatch(/dropLit/);
      expect(html).not.toMatch(/rowCountPop/);
    });

    it('marks a row without a drop id the same way', () => {
      const html = render({ droppableId: undefined, isHeld: true, landing: 'above' });
      expect(html).toMatch(/class="[^"]*rowHeld/);
      expect(html).toMatch(/class="[^"]*rowLandAbove/);
    });

    it('names the new classes, and each one exists in the sheet', () => {
      const tsx = read('src/renderer/features/sidebar/ListItem.tsx');
      const css = read('src/renderer/features/sidebar/ListItem.module.css');
      for (const name of ['rowHeld', 'rowLandAbove', 'rowLandBelow']) {
        expect(tsx).toContain(`styles.${name}`);
        expect(css).toMatch(new RegExp(`\\.${name}\\b`));
      }
    });

    describe('the new rules and the rules of the shared drag', () => {
      const css = read('src/renderer/features/sidebar/ListItem.module.css');

      /** Every selector of a sheet, one by one (also the steps of a keyframe, which no check here looks at) */
      const selectorsOf = (sheet: string): string[] =>
        [...sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|\})\s*([^{}]+)\{/g)].flatMap(
          match => match[1]!.split(',').map(selector => selector.trim())
        );

      /** The selectors of the three new marks that also name a mark of the shared drag */
      const borrowers = (sheet: string): string[] =>
        selectorsOf(sheet).filter(
          selector =>
            /\.(rowHeld|rowLandAbove|rowLandBelow)\b/.test(selector) &&
            /dropLit|rowCountPop/.test(selector)
        );

      it('still defines the rules of plan 77 that the new marks must not touch', () => {
        const selectors = selectorsOf(css);
        expect(selectors.some(selector => /^\.dropLit\b/.test(selector))).toBe(true);
        expect(selectors.some(selector => /^\.rowCountPop\b/.test(selector))).toBe(true);
      });

      it('has the five selectors of the new marks, and none of them names dropLit or rowCountPop', () => {
        const added = selectorsOf(css).filter(selector =>
          /\.(rowHeld|rowLandAbove|rowLandBelow)\b/.test(selector)
        );
        expect([...new Set(added)].sort()).toEqual(
          [
            '.rowHeld',
            '.rowLandAbove',
            '.rowLandAbove::after',
            '.rowLandBelow',
            '.rowLandBelow::after',
          ].sort()
        );
        expect(borrowers(css)).toEqual([]);
      });

      it('would see a new mark that borrowed a mark of the shared drag', () => {
        expect(borrowers(`${css}\n.rowHeld.dropLit {\n  opacity: 1;\n}\n`)).toEqual([
          '.rowHeld.dropLit',
        ]);
        expect(
          borrowers(`${css}\n.rowCountPop .rowLandBelow::after {\n  opacity: 1;\n}\n`)
        ).toEqual(['.rowCountPop .rowLandBelow::after']);
      });
    });
  });

  describe('landingSide: which edge of the row under the pointer the carried row ends up at', () => {
    const order = ['a', 'b', 'c', 'd'];

    it('is below the row when the carried row comes from above it', () => {
      expect(landingSide(order, 'a', 'c')).toBe('below');
      expect(landingSide(order, 'a', 'b')).toBe('below');
      expect(landingSide(order, 'c', 'd')).toBe('below');
    });

    it('is above the row when the carried row comes from below it', () => {
      expect(landingSide(order, 'd', 'b')).toBe('above');
      expect(landingSide(order, 'b', 'a')).toBe('above');
      expect(landingSide(order, 'd', 'c')).toBe('above');
    });

    it('is nowhere for the carried row itself, or a row that is not in the list', () => {
      expect(landingSide(order, 'b', 'b')).toBeNull();
      expect(landingSide(order, 'x', 'b')).toBeNull();
      expect(landingSide(order, 'b', 'x')).toBeNull();
      expect(landingSide([], 'a', 'b')).toBeNull();
    });

    it('agrees with where the drop puts the row, for every pair (the drop splices to the target index)', () => {
      for (let from = 0; from < order.length; from++) {
        for (let to = 0; to < order.length; to++) {
          if (from === to) continue;
          const moved = [...order];
          const [item] = moved.splice(from, 1);
          moved.splice(to, 0, item);
          const side = landingSide(order, order[from], order[to]);
          const at = moved.indexOf(order[from]);
          const target = moved.indexOf(order[to]);
          expect(side).not.toBeNull();
          expect(at).toBe(side === 'below' ? target + 1 : target - 1);
        }
      }
    });

    it('uses the global order across areas, not the direction on screen', () => {
      // Global order P1..P4. Area 1 shows P1 and P3, area 2 shows P2 and P4.
      const global = ['project:P1', 'project:P2', 'project:P3', 'project:P4'];
      const area: Record<string, string> = { P1: 'A1', P2: 'A2', P3: 'A1', P4: 'A2' };

      // P2 (area 2) dropped on P3 (area 1): below P3 although the pointer moves up the screen
      expect(landingSide(global, 'project:P2', 'project:P3')).toBe('below');
      // P3 (area 1) dropped on P2 (area 2): above P2
      expect(landingSide(global, 'project:P3', 'project:P2')).toBe('above');

      // The row ends up directly under P3 in the area it moves into
      const moved = [...global];
      const [p2] = moved.splice(1, 1);
      moved.splice(2, 0, p2);
      area.P2 = 'A1';
      const areaOne = moved.filter(id => area[id.slice('project:'.length)] === 'A1');
      expect(areaOne).toEqual(['project:P1', 'project:P3', 'project:P2']);
    });
  });

  describe('The new sidebar styles, rule by rule', () => {
    const listItem = read('src/renderer/features/sidebar/ListItem.module.css');
    const sidebar = read('src/renderer/features/sidebar/Sidebar.module.css');

    const added: Array<[string, string, string]> = [
      ['.rowHeld', listItem, '.rowHeld'],
      ['.rowLandAbove, .rowLandBelow', listItem, '.rowLandAbove,\n.rowLandBelow'],
      [
        '.rowLandAbove::after, .rowLandBelow::after',
        listItem,
        '.rowLandAbove::after,\n.rowLandBelow::after',
      ],
      ['.rowLandAbove::after', listItem, '.rowLandAbove::after'],
      ['.groupDragOver', sidebar, '.groupDragOver'],
    ];

    it.each(added)('%s exists and breaks no rule of the project', (_name, css, selector) => {
      const body = ruleBody(css, selector);
      expect(body).not.toBe('');
      expect(brokenRules(body)).toEqual([]);
    });

    it('the held row takes the shared faded look of a carried thing', () => {
      expect(ruleBody(listItem, '.rowHeld')).toContain('opacity: var(--drag-source-opacity)');
    });

    it('the rows get a place for the line, and the line is a thin neutral strip inside the row', () => {
      expect(ruleBody(listItem, '.rowLandAbove,\n.rowLandBelow')).toContain('position: relative');
      const line = ruleBody(listItem, '.rowLandAbove::after,\n.rowLandBelow::after');
      expect(line).toContain("content: ''");
      expect(line).toContain('position: absolute');
      expect(line).toContain('right: 0');
      expect(line).toContain('left: 0');
      expect(line).toContain('height: var(--space-0-5)');
      expect(line).toContain('background: var(--text-tertiary)');
      expect(line).toContain('pointer-events: none');
      expect(line).not.toContain('var(--accent)');
    });

    it('the line is at the top for above and at the bottom for below, in rules of their own', () => {
      const above = ruleBody(listItem, '.rowLandAbove::after');
      const below = ruleBodyAfter(listItem, '.rowLandAbove::after {', '.rowLandBelow::after');
      expect(above.trim()).toBe('top: 0;');
      expect(below.trim()).toBe('bottom: 0;');
      expect(brokenRules(above)).toEqual([]);
      expect(brokenRules(below)).toEqual([]);
    });

    it("an area's outline is plain: solid, thin, neutral, not dashed and not blue", () => {
      const body = ruleBody(sidebar, '.groupDragOver');
      expect(body).toContain('background-color: var(--surface-hover)');
      expect(body).toMatch(/outline: [^;]*\bsolid\b/);
      expect(body).not.toContain('dashed');
      expect(body).not.toContain('var(--accent)');
      expect(body).toContain('var(--border-strong)');
    });

    it('the outline is one pixel and drawn inside the block', () => {
      const body = ruleBody(sidebar, '.groupDragOver');
      expect(body).toContain('outline: var(--space-px) solid var(--border-strong);');
      expect(body).toContain('outline-offset: calc(-1 * var(--space-px));');
    });

    it('keeps the rules of plan 77', () => {
      expect(ruleBody(listItem, '.dropLit,\n.dropLit:hover')).toContain('var(--z-drag-lift)');
      expect(ruleBody(listItem, '.rowCountPop')).toContain('countPop');
      expect(listItem).toContain('@keyframes countPop');
      expect(ruleBody(sidebar, '.areaHeadLit,\n.areaHeadLit:hover')).toContain(
        'var(--surface-overlay)'
      );
    });
  });

  describe('Sidebar.tsx wiring of the row marks', () => {
    const source = read('src/renderer/features/sidebar/Sidebar.tsx').replace(/\r\n/g, '\n');

    /**
     * One <ListItem ...> element, from just after its tag name: where it really ends (the `/>` outside every
     * brace and quote, so not the one of an icon inside a prop) and the names of its own props.
     */
    function scanListItem(text: string, from: number): { end: number; props: string[] } {
      const props: string[] = [];
      let depth = 0;
      let quote: string | null = null;
      for (let i = from; i < text.length; i++) {
        const ch = text[i]!;
        if (quote) {
          if (ch === '\\') i++;
          else if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
        } else if (depth === 0 && ch === '/' && text[i + 1] === '>') {
          return { end: i + 2, props };
        } else if (depth === 0 && /\s/.test(text[i - 1] ?? '') && /[A-Za-z_]/.test(ch)) {
          const name = /^[\w-]+/.exec(text.slice(i))![0];
          props.push(name);
          i += name.length - 1;
        }
      }
      throw new Error('A <ListItem> element never closes');
    }

    /** Every <ListItem ... /> of a source, whole, with the names of its props */
    function listItemRows(text: string): Array<{ text: string; props: string[] }> {
      return [...text.matchAll(/<ListItem(?=[\s/>])/g)].map(match => {
        const { end, props } = scanListItem(text, match.index! + match[0].length);
        return { text: text.slice(match.index!, end), props };
      });
    }

    /** What is wrong with the marks of the rows: a row that can be carried has both, no other row has either */
    function markProblems(text: string): string[] {
      return listItemRows(text).flatMap(row => {
        const label = row.text.slice(0, 60).replace(/\s+/g, ' ');
        const marks = ['isHeld', 'landing'].filter(name => row.props.includes(name));
        if (row.props.includes('isDraggable')) {
          return marks.length === 2
            ? []
            : [`can be carried but has ${marks.length} of 2 marks: ${label}`];
        }
        return marks.length === 0
          ? []
          : [`cannot be carried but has ${marks.join(' and ')}: ${label}`];
      });
    }

    it('takes the helper from ListItem', () => {
      expect(source).toMatch(/import \{ ListItem, landingSide \} from '\.\/ListItem\.js';/);
    });

    it('keeps the held mark apart from the dragging ids: it is set in a timer that is one tick late', () => {
      const start = source.match(/const startRowDrag = useCallback\(([\s\S]*?)\[\]\);/);
      expect(start).not.toBeNull();
      expect(start![1]).toMatch(/setTimeout\([\s\S]*setHeldRowId\(rowId\)[\s\S]*, 0\)/);
      // Nowhere else is a row set held, other than the clear
      expect([...source.matchAll(/setHeldRowId\(/g)]).toHaveLength(2);
      expect(source).toMatch(/setHeldRowId\(null\)/);
    });

    it('endRowDrag cancels the timer and clears both marks', () => {
      const end = source.match(/const endRowDrag = useCallback\(([\s\S]*?)\[\]\);/);
      expect(end).not.toBeNull();
      expect(end![1]).toContain('clearTimeout(heldTimer.current)');
      expect(end![1]).toContain('setHeldRowId(null)');
      expect(end![1]).toContain('setOverRowId(null)');
    });

    it('starts the mark in all three dragstart handlers', () => {
      const chunks = source.split('onDragStart=').slice(1);
      expect(chunks).toHaveLength(3);
      const handlers = chunks.map(chunk => chunk.slice(0, chunk.indexOf('onDragOver=')));
      expect(handlers[0]).toContain('startRowDrag(item.id)');
      expect(handlers[1]).toContain('startRowDrag(`project:${project.id}`)');
      expect(handlers[2]).toContain('startRowDrag(`project:${project.id}`)');
      // The existing ids are still set in the same handlers
      expect(handlers[0]).toContain('setDraggingTopItemId(item.id)');
      expect(handlers[1]).toContain('setDraggingProjectId(project.id)');
      expect(handlers[2]).toContain('setDraggingProjectId(project.id)');
    });

    it('ends the marks in the window dragend listener, which depends on endRowDrag', () => {
      const listener = source.match(
        /const handleDragEnd = \(\) => \{([\s\S]*?)\}, \[endRowDrag\]\);/
      );
      expect(listener).not.toBeNull();
      expect(listener![1]).toContain('endRowDrag();');
      expect(listener![1]).toContain("window.addEventListener('dragend', handleDragEnd)");
    });

    it('ends the marks before the first await of each drop path, since a drop across areas never reaches dragend', () => {
      const top = source.match(
        /const handleTopSectionDrop = async \([^)]*\) => \{([\s\S]*?)await /
      );
      const project = source.match(
        /const handleProjectItemDrop = async \([^)]*\) => \{([\s\S]*?)await /
      );
      const block = source.match(
        /onDrop=\{async \(e\) => \{\s*e\.preventDefault\(\);\s*setDragOverAreaId\(null\);([\s\S]*?)await /
      );
      for (const found of [top, project, block]) {
        expect(found).not.toBeNull();
        expect(found![1]).toContain('endRowDrag();');
      }
      // The paths are the right ones: the top path still reads the dropped task, the block still moves the project
      expect(top![1]).toContain("e.dataTransfer.getData('text/plain')");
      expect(project![1]).toContain("e.dataTransfer.getData('text/plain')");
      expect(block![1]).toContain('if (draggingProjectId)');
    });

    it('assigns the row under the pointer in the dragover handlers, so a row that takes no reorder never keeps a line', () => {
      expect(source).toContain(
        'setOverRowId(draggingTopItemId && draggingTopItemId !== targetId ? targetId : null)'
      );
      expect(source).toContain(
        'draggingProjectId && !draggingTopItemId && rowId !== `project:${draggingProjectId}` ? rowId : null'
      );
      const overs = source.split('onDragOver=').slice(1);
      const projectOvers = overs.filter(chunk => chunk.includes('setProjectOverRow('));
      expect(projectOvers).toHaveLength(2);
      for (const chunk of projectOvers) {
        expect(chunk.slice(0, 120)).toContain('(e, listId)');
      }
    });

    it('clears the row under the pointer over anything that is not a row to carry, without taking the drop', () => {
      const aside = source.match(/<aside([\s\S]*?)>\n {6}\{\/\* Top Profile Header/);
      expect(aside).not.toBeNull();
      expect(aside![1]).toContain('onDragOver={(e) => {');
      expect(aside![1]).toContain(`closest('[draggable="true"]')`);
      expect(aside![1]).toContain('setOverRowId(null)');
      expect(aside![1]).not.toContain('preventDefault');
    });

    it('works out the side from the order the drops splice: the top section, and all the projects', () => {
      expect(source).toMatch(
        /landingSide\(\s*topSectionItems\.map\(\(item\) => item\.id\),\s*draggingTopItemId,\s*overRowId\s*\)/
      );
      expect(source).toMatch(
        /landingSide\(\s*projects\.map\(\(p\) => `project:\$\{p\.id\}`\),\s*`project:\$\{draggingProjectId\}`,\s*overRowId\s*\)/
      );
    });

    it('keeps the drops that move a row to the index of the row it is dropped on: the line is drawn from them', () => {
      /** Each part is in the text, and in this order */
      const inOrder = (text: string, parts: string[]): void => {
        const at = parts.map(part => text.indexOf(part));
        for (const [i, part] of parts.entries()) expect(at[i], part).toBeGreaterThan(-1);
        expect(at, parts.join(' < ')).toEqual([...at].sort((a, b) => a - b));
      };

      // The top section: the same list the line is worked out from
      const top = source.slice(
        source.indexOf('const handleTopSectionDrop = async'),
        source.indexOf('// Context menu handler')
      );
      inOrder(top, [
        'const currentItems = [...topSectionItems];',
        'const dragIdx = currentItems.findIndex((i) => i.id === draggingTopItemId);',
        'const targetIdx = currentItems.findIndex((i) => i.id === targetItem.id);',
        'const [moved] = currentItems.splice(dragIdx, 1);',
        'currentItems.splice(targetIdx, 0, moved);',
      ]);
      expect(top.match(/\.splice\(/g)).toHaveLength(2);

      // The projects, across areas: handleProjectItemDrop hands a project drop to handleProjectDrop
      const projects = source.slice(
        source.indexOf('const handleProjectDrop = async'),
        source.indexOf('const handleProjectItemDrop = async')
      );
      inOrder(projects, [
        'const currentOrder = [...projects];',
        'const dragIdx = currentOrder.findIndex((p) => p.id === draggingProjectId);',
        'const targetIdx = currentOrder.findIndex((p) => p.id === targetProjectId);',
        'const [moved] = currentOrder.splice(dragIdx, 1);',
        'currentOrder.splice(targetIdx, 0, moved);',
        'const updates = currentOrder.map((p, index) => ({',
        'sortOrder: index,',
        'reorderProjects(updates);',
      ]);
      expect(projects.match(/\.splice\(/g)).toHaveLength(2);

      const itemDrop = source.slice(
        source.indexOf('const handleProjectItemDrop = async'),
        source.indexOf('const handleAreaContextMenu')
      );
      inOrder(itemDrop, ['endRowDrag();', 'handleProjectDrop(targetProjectId);']);
      expect(itemDrop.match(/handleProjectDrop\(/g)).toHaveLength(1);

      // No other drop reorders anything: the only splices of the file are those four, and one call reorders projects
      expect(source.match(/\.splice\(/g)).toHaveLength(4);
      expect(source.match(/reorderProjects\(/g)).toHaveLength(1);
      // The area block only moves a project into the area; its order is left alone
      expect(source).toContain('await updateProject(draggingProjectId, { area_id: area.id });');
    });

    it('gives the held and landing marks to the three rows that can be carried, and to no other row', () => {
      const rows = listItemRows(source);
      const carried = rows.filter(row => row.props.includes('isDraggable'));
      expect(rows).toHaveLength(5);
      expect(carried).toHaveLength(3);
      for (const row of carried) {
        expect(row.text).toMatch(/isHeld=\{/);
        expect(row.text).toMatch(/landing=\{/);
        expect(row.props).toContain('isHeld');
        expect(row.props).toContain('landing');
      }
      const others = rows.filter(row => !row.props.includes('isDraggable'));
      expect(others).toHaveLength(2);
      for (const row of others) {
        expect(row.text).not.toMatch(/isHeld=|landing=/);
        expect(row.props).not.toContain('isHeld');
        expect(row.props).not.toContain('landing');
      }
      expect(markProblems(source)).toEqual([]);
    });

    it('cuts every row at its real end, so a mark anywhere on a row is seen', () => {
      // Each element ends with its own "/>" and holds no other row
      for (const row of listItemRows(source)) {
        expect(row.text.endsWith('/>')).toBe(true);
        expect(row.text.match(/<ListItem/g)).toHaveLength(1);
      }
      // The lone-area "Tasks" row has an icon with a "/>" of its own before its last props: a cut at the first
      // "/>" would stop there
      const anchor = 'rowIcon={<RowListIcon />}';
      expect(source.split(anchor)).toHaveLength(2);
      const tasksRow = listItemRows(source).find(row => row.text.includes(anchor))!;
      expect(tasksRow.text.indexOf('/>')).toBeLessThan(tasksRow.text.length - 2);
      expect(tasksRow.props).toContain('onDrop');

      // A held mark put after the icon on that row is seen
      const held = source.replace(anchor, `${anchor}\n                isHeld={true}`);
      const heldProblems = markProblems(held);
      expect(heldProblems).toHaveLength(1);
      expect(heldProblems[0]).toMatch(/^cannot be carried but has isHeld: /);
      expect(heldProblems[0]).toContain('area_loose');
      // ...and a cut at the first "/>" of the element, as the test used to cut, would have missed it
      const oldCut = held
        .split('<ListItem')
        .slice(1)
        .find(row => row.includes(anchor))!;
      expect(oldCut.slice(0, oldCut.indexOf('/>'))).not.toMatch(/isHeld=/);

      // A landing mark on the other row that cannot be carried (a tag) is seen too
      const tagProp = "tag={{ name: tag.name, color: tag.color ?? 'var(--tag-gray)' }}";
      expect(source.split(tagProp)).toHaveLength(2);
      const landed = markProblems(source.replace(tagProp, `${tagProp}\n landing="above"`));
      expect(landed).toHaveLength(1);
      expect(landed[0]).toMatch(/^cannot be carried but has landing: /);

      // A row that can be carried and has lost a mark is seen
      const lacking = source.replace(
        'landing={overRowId === item.id ? (topLanding ?? undefined) : undefined}',
        ''
      );
      expect(lacking).not.toBe(source);
      expect(markProblems(lacking)).toEqual([
        expect.stringMatching(/^can be carried but has 1 of 2 marks: /),
      ]);
    });

    it('keeps the main view clear: the sidebar never begins the shared drag layer', () => {
      expect(source).not.toContain('useDragUiStore');
      expect(source.match(/dragUiStore/g)).toHaveLength(1);
    });

    it('names the row under the pointer by the id it is compared with', () => {
      expect(source.match(/setProjectOverRow\(listId\);/g)).toHaveLength(2);
      expect(source).toContain('onDragOver={(e) => handleTopSectionDragOver(e, item.id)}');
    });

    it('outlines the area block under the pointer, and sets it from the dragover', () => {
      expect(source.match(/\$\{isDragTarget \? styles\.groupDragOver : ''\}/g)).toHaveLength(1);
      expect(source.match(/setDragOverAreaId\(area\.id\);/g)).toHaveLength(1);
    });

    it('shows a row held only while it is still the row being dragged', () => {
      expect(source).toContain('isHeld={heldRowId === item.id && draggingTopItemId === item.id}');
      expect(
        source.split(
          'isHeld={heldRowId === `project:${project.id}` && draggingProjectId === project.id}'
        )
      ).toHaveLength(3);
    });

    it('shows the line only on the row under the pointer', () => {
      expect(source).toContain(
        'landing={overRowId === item.id ? (topLanding ?? undefined) : undefined}'
      );
      expect(source.split('overRowId === `project:${project.id}`')).toHaveLength(3);
    });
  });
});

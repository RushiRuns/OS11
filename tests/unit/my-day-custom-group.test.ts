import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { groupTasks, resolveGroupDropMutation } from '../../src/renderer/hooks/useGroupedTasks.js';
import type { FlattenedTaskItem } from '../../src/renderer/features/tasks/TaskList.js';
import type { Task, CustomGroupSection } from '../../src/shared/types/index.js';
import { useViewGroupStore } from '../../src/renderer/stores/viewGroupStore.js';
import { TaskListHeader } from '../../src/renderer/features/tasks/TaskListHeader.js';
import { DEFAULT_FILTER_CONFIG } from '../../src/renderer/hooks/useFilteredTasks.js';

// Setup mock window & localStorage
const store: Record<string, string> = {};
const localStorageMock = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, val: string) => {
    store[key] = val;
  },
  removeItem: (key: string) => {
    delete store[key];
  },
  clear: () => {
    for (const k in store) delete store[k];
  },
};

Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: localStorageMock,
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  },
  writable: true,
});

describe('My Day: Custom Group By Feature', () => {
  const sections: CustomGroupSection[] = [
    {
      id: 'sec-bugs',
      group_id: 'grp-1',
      name: 'Bugs',
      sort_order: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
    },
    {
      id: 'sec-features',
      group_id: 'grp-1',
      name: 'Features',
      sort_order: 1,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
    },
    {
      id: 'sec-docs',
      group_id: 'grp-1',
      name: 'Documentation',
      sort_order: 2,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
    },
  ];

  const makeMyDayTask = (id: string, projectId: string | null = null): FlattenedTaskItem => ({
    task: {
      id,
      title: `Task ${id}`,
      project_id: projectId,
      my_day_date: '2026-10-19',
      is_completed: 0,
      is_trashed: 0,
      sort_order: 100,
    } as Task,
    depth: 0,
    hasSubtasks: false,
    isExpanded: false,
    subtaskCount: { total: 0, completed: 0 },
  });

  beforeEach(() => {
    localStorageMock.clear();
    useViewGroupStore.getState().setGroupBy('smart_my_day', 'none');
    useViewGroupStore.getState().setActiveCustomGroup('smart_my_day', null);
    useViewGroupStore.getState().setHideEmpty('smart_my_day', false);
  });

  it('TC-MD-01: Correctly partitions My Day tasks across projects into custom sections and Unsorted', () => {
    const items = [
      makeMyDayTask('t1', 'proj-alpha'), // In Bugs
      makeMyDayTask('t2', 'proj-beta'),  // In Features
      makeMyDayTask('t3', null),         // No project, in Bugs
      makeMyDayTask('t4', 'proj-alpha'), // No section assigned -> Unsorted
    ];

    const taskCustomValues = {
      t1: 'sec-bugs',
      t2: 'sec-features',
      t3: 'sec-bugs',
    };

    const groups = groupTasks({
      items,
      groupBy: 'custom',
      customSections: sections,
      taskCustomValues,
      hideEmpty: false,
    });

    expect(groups.length).toBe(4); // Bugs, Features, Documentation (empty), Unsorted
    expect(groups[0].title).toBe('Bugs');
    expect(groups[0].items.map((i) => i.task.id)).toEqual(['t1', 't3']);

    expect(groups[1].title).toBe('Features');
    expect(groups[1].items.map((i) => i.task.id)).toEqual(['t2']);

    expect(groups[2].title).toBe('Documentation');
    expect(groups[2].items).toEqual([]);

    expect(groups[3].title).toBe('Unsorted');
    expect(groups[3].items.map((i) => i.task.id)).toEqual(['t4']);
  });

  it('TC-MD-02: Generates customSectionChange mutation when dropping task into another custom section', () => {
    const task = makeMyDayTask('t1', 'proj-alpha').task;
    const taskCustomValues = { t1: 'sec-bugs' };

    const mutation = resolveGroupDropMutation({
      task,
      groupBy: 'custom',
      targetGroupKey: 'custom-section:sec-features',
      customSections: sections,
      taskCustomValues,
      todayStr: '2026-10-19',
    });

    expect(mutation).not.toBeNull();
    expect(mutation?.customSectionChange).toEqual({
      targetSectionId: 'sec-features',
      previousSectionId: 'sec-bugs',
    });
    expect(mutation?.description).toBe('Moved "Task t1" to Features');
  });

  it('TC-MD-03: Generates customSectionChange mutation clearing section when dropped into Unsorted', () => {
    const task = makeMyDayTask('t1', 'proj-alpha').task;
    const taskCustomValues = { t1: 'sec-bugs' };

    const mutation = resolveGroupDropMutation({
      task,
      groupBy: 'custom',
      targetGroupKey: 'custom-section:__unsorted__',
      customSections: sections,
      taskCustomValues,
      todayStr: '2026-10-19',
    });

    expect(mutation).not.toBeNull();
    expect(mutation?.customSectionChange).toEqual({
      targetSectionId: null,
      previousSectionId: 'sec-bugs',
    });
    expect(mutation?.description).toBe('Moved "Task t1" to Unsorted');
  });

  it('TC-MD-04: Persists custom group selection and hide-empty state under smart_my_day viewId', () => {
    const viewId = 'smart_my_day';
    useViewGroupStore.getState().setGroupBy(viewId, 'custom');
    useViewGroupStore.getState().setActiveCustomGroup(viewId, 'grp-1');
    useViewGroupStore.getState().setHideEmpty(viewId, true);

    expect(useViewGroupStore.getState().getGroupBy(viewId)).toBe('custom');
    expect(useViewGroupStore.getState().getActiveCustomGroup(viewId)).toBe('grp-1');
    expect(useViewGroupStore.getState().isHideEmpty(viewId)).toBe(true);
  });

  it('TC-MD-05: Hides empty sections when hideEmpty is true', () => {
    const items = [
      makeMyDayTask('t1', 'proj-alpha'), // In Bugs
    ];

    const taskCustomValues = {
      t1: 'sec-bugs',
    };

    const groups = groupTasks({
      items,
      groupBy: 'custom',
      customSections: sections,
      taskCustomValues,
      hideEmpty: true,
    });

    // Bugs has 1 item, Features (0) and Documentation (0) hidden, Unsorted (0) hidden
    expect(groups.length).toBe(1);
    expect(groups[0].title).toBe('Bugs');
  });

  it('TC-MD-06: TaskListHeader renders with custom trigger button when groupBy is custom', () => {
    const html = renderToStaticMarkup(
      React.createElement(TaskListHeader, {
        title: 'My Day',
        count: 5,
        filterConfig: DEFAULT_FILTER_CONFIG,
        onFilterChange: () => {},
        isMyDayList: true,
        groupBy: 'custom',
        isGroupByVisible: true,
      })
    );

    // Should include Group by: label and the split button with Custom
    expect(html).toContain('Group by:');
    expect(html).toContain('groupTriggerGroup');
    expect(html).toContain('groupTriggerBtn');
    expect(html).toContain('Custom');
  });
});

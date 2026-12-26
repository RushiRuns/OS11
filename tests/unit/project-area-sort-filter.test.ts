import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect } from 'vitest';
import type { Task } from '../../src/shared/types/task.js';
import {
  DEFAULT_FILTER_CONFIG,
  sortAndFilterTree,
  type TaskFilterConfig,
} from '../../src/renderer/hooks/useFilteredTasks.js';
import { boardCards } from '../../src/renderer/features/projects/ProjectBoardView.js';

const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({
    id,
    title: id,
    priority: 0,
    is_starred: 0,
    is_completed: 0,
    is_trashed: 0,
    parent_task_id: null,
    sort_order: 0,
    ...fields,
  }) as Task;

const config = (fields: Partial<TaskFilterConfig>): TaskFilterConfig => ({ ...DEFAULT_FILTER_CONFIG, ...fields });

const tasks = [
  task('report', { priority: 1, sort_order: 1 }),
  task('draft', { parent_task_id: 'report', priority: 3, sort_order: 2 }),
  task('check', { parent_task_id: 'report', priority: 0, sort_order: 3 }),
  task('call', { priority: 3, sort_order: 4 }),
  task('old', { priority: 0, sort_order: 5, is_completed: 1 }),
];
const childrenOf = (id: string) => tasks.filter((t) => t.parent_task_id === id);
const roots = [tasks[0], tasks[3]];
const ids = (list: Task[]) => list.map((t) => t.id);

describe('sort and filter with subtasks', () => {
  it('changes nothing with no sort and no filter', () => {
    const tree = sortAndFilterTree(roots, childrenOf, DEFAULT_FILTER_CONFIG);
    expect(ids(tree.roots)).toEqual(['report', 'call']);
    expect(tree.shown).toBeNull();
  });

  it('keeps a task for its matching subtask, and only that subtask', () => {
    const tree = sortAndFilterTree(roots, childrenOf, config({ priorityFilter: 3 }));
    expect(ids(tree.roots)).toEqual(['report', 'call']);
    expect([...(tree.shown ?? [])].sort()).toEqual(['call', 'draft', 'report']);
    expect([...tree.holders]).toEqual(['report']);
  });

  it('brings every subtask of a task that matches itself', () => {
    const tree = sortAndFilterTree(roots, childrenOf, config({ priorityFilter: 1 }));
    expect(ids(tree.roots)).toEqual(['report']);
    expect([...(tree.shown ?? [])].sort()).toEqual(['check', 'draft', 'report']);
    expect(tree.holders.size).toBe(0);
  });

  it('sorts the top tasks only', () => {
    const tree = sortAndFilterTree(roots, childrenOf, config({ sortBy: 'priority' }));
    expect(ids(tree.roots)).toEqual(['call', 'report']);
  });
});

describe('board cards under sort and filter', () => {
  it('is the same list with no sort and no filter', () => {
    expect(boardCards(tasks, DEFAULT_FILTER_CONFIG)).toBe(tasks);
  });

  it('keeps subtasks after their card, in their own order, and done cards last', () => {
    expect(ids(boardCards(tasks, config({ sortBy: 'priority' })))).toEqual(['call', 'report', 'draft', 'check', 'old']);
  });

  it('filters open cards in place and leaves done cards', () => {
    expect(ids(boardCards(tasks, config({ priorityFilter: 3 })))).toEqual(['report', 'draft', 'call', 'old']);
  });
});

describe('where sort and filter are offered', () => {
  const source = (file: string) => fs.readFileSync(path.join(__dirname, '../../src/renderer/features', file), 'utf8');

  it('has both rows and the button in the project list and board', () => {
    const header = source('projects/ProjectHeader.tsx');
    expect(header).toContain("const sortable = currentView === 'list' || currentView === 'board';");
    expect(header).toContain('<span>Sort by</span>');
    expect(header).toContain('<span>Filter</span>');
    expect(header).toContain('<SortFilterMenu');
  });

  it('has both rows and the button in an area', () => {
    const area = source('areas/AreaView.tsx');
    expect(area).toContain("id: 'sort_by'");
    expect(area).toContain("id: 'filter'");
    expect(area).toContain('<SortFilterMenu');
  });
});

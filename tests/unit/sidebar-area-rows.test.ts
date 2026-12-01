import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { projectProgress } from '../../src/renderer/features/sidebar/project-progress.js';
import { ListItem } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List, Task } from '../../src/shared/types/index.js';

function task(id: string, fields: Partial<Task>): Task {
  return {
    id,
    title: id,
    list_id: 'smart_all',
    is_completed: 0,
    is_starred: 0,
    is_habit: 0,
    is_trashed: 0,
    all_day: 1,
    priority: 0,
    sort_order: 1,
    pomodoro_count: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    created_by_device: 'test',
    ...fields,
  };
}

describe('Sidebar project progress', () => {
  it('counts every task of the project that is not in the trash', () => {
    const progress = projectProgress([
      task('a', { project_id: 'p1', is_completed: 1 }),
      task('b', { project_id: 'p1' }),
      task('c', { project_id: 'p1', parent_task_id: 'b' }),
      task('d', { project_id: 'p1', is_trashed: 1, is_completed: 1 }),
      task('e', { project_id: 'p2', is_completed: 1 }),
      task('f', { project_id: null, is_completed: 1 }),
    ]);

    expect(progress).toEqual({ p1: 33, p2: 100 });
  });
});

describe('Sidebar project row', () => {
  const list: List = {
    id: 'project:p1',
    name: 'City planner',
    icon: '📁',
    color: null,
    background_type: 'none',
    background_value: null,
    sort_order: 1,
    is_smart: 0,
    notification_enabled: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };

  const render = (props: Partial<React.ComponentProps<typeof ListItem>>) =>
    renderToStaticMarkup(
      React.createElement(ListItem, { list, isActive: false, onClick: () => {}, ...props })
    );

  it('shows a progress mark and no count or emoji, and says both aloud', () => {
    const html = render({ progress: 25, taskCount: 3 });

    expect(html).toContain('aria-label="City planner, 3 items, 25 percent done"');
    expect(html).toContain('viewBox="0 0 18 14"');
    expect(html).not.toContain('📁');
    expect(html).not.toContain('>3</span>');
  });

  it('draws the mark for a project with nothing done', () => {
    const html = render({ progress: 0 });

    expect(html).toContain('aria-label="City planner, 0 percent done"');
    expect(html).toContain('viewBox="0 0 18 14"');
  });

  it('keeps a stalled project marked', () => {
    expect(render({ progress: 0, isStalled: true })).toContain(
      'Stalled project: no next action scheduled'
    );
  });
});

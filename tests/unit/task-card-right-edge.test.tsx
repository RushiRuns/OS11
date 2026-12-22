import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from '../../src/renderer/features/tasks/TaskCard.js';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: (selector: (state: unknown) => unknown) =>
    selector({ getTagsForTask: () => [], loadTagsForTask: () => {} }),
}));

vi.mock('../../src/renderer/stores/attachmentStore.js', () => ({
  useAttachmentStore: (selector: (state: unknown) => unknown) => selector({ countsByTaskId: {} }),
}));

const task = (fields: Partial<Task>): Task =>
  ({
    id: 'plain',
    title: 'Buy groceries',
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
    ...fields,
  }) as Task;

const render = (fields: Partial<Task>, parent = false): string =>
  renderToStaticMarkup(
    <TaskCard
      task={task(fields)}
      hasSubtasks={parent}
      subtaskCount={parent ? { completed: 1, total: 3 } : undefined}
    />
  );

describe('The right edge of a task row', () => {
  it.each([
    [1, 'Low priority'],
    [2, 'Medium priority'],
    [3, 'High priority'],
    [4, 'Critical priority'],
  ])('shows a flag named for priority %s', (priority, name) => {
    expect(render({ priority })).toContain(`aria-label="${name}"`);
  });

  it('shows no flag without a priority', () => {
    expect(render({ priority: 0 })).not.toMatch(/aria-label="[A-Za-z]+ priority"/);
  });

  it('shows a fold arrow only for a task with subtasks', () => {
    expect(render({}, true)).toContain('aria-label="Collapse subtasks"');
    expect(render({})).not.toContain('Collapse subtasks');
  });

  it('puts flag, star, details and fold arrow at the end, in that order', () => {
    const html = render({ priority: 3 }, true);
    const places = [
      'as complete',
      'Buy groceries</span>',
      'High priority',
      'Pin to the top',
      'Open task details',
      'Collapse subtasks',
    ].map((text) => html.indexOf(text));

    expect(places.every((place) => place > -1)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('keeps hidden buttons reachable by the keyboard', () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'src/renderer/features/tasks/TaskCard.module.css'),
      'utf-8'
    );
    const hidden = css.match(/\n\.rightControlBtn\s*\{([^}]*)\}/)![1];

    expect(hidden).toMatch(/width:\s*0;/);
    expect(hidden).not.toMatch(/display:\s*none|visibility:\s*hidden/);
    expect(css).toMatch(/\.taskCard:focus-within \.rightControlBtn/);
  });
});

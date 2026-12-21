import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from '../../src/renderer/features/tasks/TaskCard.js';
import { SubtaskRing } from '../../src/renderer/features/tasks/card-glyphs.js';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: (selector: (state: unknown) => unknown) =>
    selector({
      getTagsForTask: () => [{ id: 'tag-1', name: 'errands', color: 'green' }],
      loadTagsForTask: () => {},
    }),
}));

vi.mock('../../src/renderer/stores/attachmentStore.js', () => ({
  useAttachmentStore: (selector: (state: unknown) => unknown) =>
    selector({ countsByTaskId: { 'with-files': 2 } }),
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

const render = (fields: Partial<Task>, subtasks?: { completed: number; total: number }): string =>
  renderToStaticMarkup(
    <TaskCard task={task(fields)} hasSubtasks={Boolean(subtasks)} subtaskCount={subtasks} />
  );

describe('What a task row shows', () => {
  it('shows an icon for notes, with the notes as its tooltip, and not the text', () => {
    const html = render({ notes: '<p>Oat milk</p>' });

    expect(html).toContain('aria-label="Has notes"');
    expect(html).toContain('title="Oat milk"');
    expect(html).not.toContain('>Oat milk<');
  });

  it('shows no notes icon when the notes are empty', () => {
    expect(render({ notes: '<p></p>' })).not.toContain('Has notes');
  });

  it('shows each tag on the second line, as a coloured # and its name', () => {
    const html = render({});

    expect(html).toContain('data-testid="row-tag"');
    expect(html).toMatch(/style="color:green">#<\/span>errands/);
  });

  it('leaves out the tag of the screen the row is on', () => {
    const html = renderToStaticMarkup(<TaskCard task={task({})} hiddenTagId="tag-1" />);

    expect(html).not.toContain('errands');
  });

  it('shows a paperclip when the task has files', () => {
    expect(render({ id: 'with-files' })).toContain('aria-label="2 attachments"');
    expect(render({})).not.toContain('attachment');
  });

  it('shows one ring button with the count when the task has subtasks', () => {
    const html = render({}, { completed: 1, total: 3 });

    expect(html.match(/aria-label="1 of 3 subtasks completed"/g)).toHaveLength(1);
    expect(html).toMatch(/<button type="button"[^>]*aria-expanded="true"/);
    expect(html).toContain('>1/3<');
  });

  it('shows no ring without subtasks', () => {
    expect(render({})).not.toContain('subtasks completed');
  });

  it('puts notes, paperclip and ring in that order, before the second line', () => {
    const html = render(
      { id: 'with-files', notes: 'Oat milk', due_date: '2026-01-05' },
      { completed: 1, total: 3 }
    );
    const places = ['Has notes', '2 attachments', '1 of 3 subtasks', 'Due: '].map((text) =>
      html.indexOf(text)
    );

    expect(places.every((place) => place > -1)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

describe('SubtaskRing', () => {
  const ring = (completed: number, total: number): string =>
    renderToStaticMarkup(<SubtaskRing completed={completed} total={total} />);

  it('fills the share of the circle that is done', () => {
    expect(ring(1, 3)).toContain('stroke-dasharray="10.47 31.42"');
    expect(ring(3, 3)).toContain('stroke-dasharray="31.42 31.42"');
  });

  it.each([
    [0, 3],
    [0, 0],
  ])('draws only the faint circle for %s of %s', (completed, total) => {
    const html = ring(completed, total);

    expect(html.match(/<circle/g)).toHaveLength(1);
    expect(html).toContain('stroke-opacity="0.3"');
  });
});

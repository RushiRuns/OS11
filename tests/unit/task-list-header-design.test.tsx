import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskListHeader } from '../../src/renderer/features/tasks/TaskListHeader.js';
import type { TaskListHeaderProps } from '../../src/renderer/features/tasks/TaskListHeader.js';
import { ViewSearch } from '../../src/renderer/features/search/ViewSearch.js';
import type { ViewSearchState } from '../../src/renderer/features/search/ViewSearchContext.js';

const render = (props: Partial<TaskListHeaderProps>): string =>
  renderToStaticMarkup(
    <TaskListHeader
      title="My Day"
      count={3}
      isMyDayList
      filterConfig={{
        sortBy: 'manual',
        sortDirection: 'asc',
        priorityFilter: null,
        incompleteOnly: false,
        starredOnly: false,
        searchQuery: '',
      }}
      onFilterChange={() => {}}
      {...props}
    />
  );

/** The markup of one button, found by its accessible name. */
const button = (html: string, name: string): string => {
  const match = html.match(new RegExp(`<button[^>]*aria-label="${name}"[\\s\\S]*?</button>`));
  return match ? match[0] : '';
};

describe('The header of a task list', () => {
  it('draws the scheduler button as a calendar with a clock', () => {
    const scheduler = button(render({}), 'Toggle scheduler panel');

    expect(scheduler).toContain('width="19"');
    expect(scheduler).toContain('<circle cx="16" cy="16" r="6">');
  });

  it('draws the suggestions button as sparkles, not a light bulb', () => {
    const suggestions = button(render({}), 'Toggle suggestions');

    expect(suggestions).toContain('M20 3v4M22 5h-4');
    expect(suggestions).not.toContain('M9 18h6');
  });

  it('draws the list options as three hollow dots', () => {
    const options = button(render({}), 'List options');

    expect(options).toContain('fill="none"');
    expect(options.match(/<circle [^>]*r="1"/g)).toHaveLength(3);
  });

  it('marks an open panel with a class, not with a filled button', () => {
    const closed = button(render({}), 'Toggle scheduler panel');
    const open = button(render({ isSchedulerOpen: true }), 'Toggle scheduler panel');
    const classes = (html: string): string => html.match(/class="([^"]*)"/)?.[1] ?? '';

    expect(classes(open)).not.toBe(classes(closed));
    expect(classes(open)).toContain(classes(closed).trim());
  });

  it('draws the larger magnifier on the search button', () => {
    const state = { enabled: true, isOpen: false, viewName: 'Inbox', open: vi.fn() };
    const html = renderToStaticMarkup(
      <ViewSearch searchState={state as unknown as ViewSearchState} />
    );

    expect(html).toContain('width="19"');
    expect(html).toContain('m20.5 20.5-4.4-4.4');
  });
});

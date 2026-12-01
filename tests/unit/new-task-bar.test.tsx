import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { InlineTaskCreator } from '../../src/renderer/features/tasks/InlineTaskCreator.js';
import type { InlineTaskCreatorProps } from '../../src/renderer/features/tasks/InlineTaskCreator.js';

const keys = vi.hoisted(() => ({ shortcuts: {} as Record<string, string[]> }));

vi.mock('../../src/renderer/stores/shortcutStore.js', () => ({
  useShortcutStore: Object.assign((selector: (state: unknown) => unknown) => selector(keys), {
    getState: () => keys,
  }),
}));

const render = (props: InlineTaskCreatorProps = {}): string =>
  renderToStaticMarkup(<InlineTaskCreator listId="list_inbox" {...props} />);

const shownKey = (html: string): string | undefined => html.match(/<kbd[^>]*>([^<]*)<\/kbd>/)?.[1];

describe('The "New task" bar', () => {
  beforeEach(() => {
    keys.shortcuts = {};
  });

  it('shows a plus before the words', () => {
    const html = render();

    expect(html).toContain('M12 5v14M5 12h14');
    expect(html.indexOf('M12 5v14M5 12h14')).toBeLessThan(html.indexOf('>New task</span>'));
  });

  it('shows C as its key when the user has not chosen another', () => {
    expect(shownKey(render())).toBe('C');
  });

  it('shows the key the user chose', () => {
    keys.shortcuts = { new_task_in_view: ['Ctrl', 'J'] };

    expect(shownKey(render())).toBe('Ctrl+J');
  });

  it('shows no key when the shortcut is empty', () => {
    keys.shortcuts = { new_task_in_view: [] };

    expect(shownKey(render())).toBeUndefined();
  });

  it('shows no key under a section, which the shortcut does not open', () => {
    const html = render({ customValue: { groupId: 'group', sectionId: 'section' } });

    expect(html).toContain('>New task</span>');
    expect(shownKey(html)).toBeUndefined();
  });

  it('is left out while something else takes its place', () => {
    expect(render({ hideTrigger: true })).not.toContain('New task trigger');
  });
});

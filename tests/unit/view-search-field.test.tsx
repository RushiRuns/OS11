import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ViewSearch } from '../../src/renderer/features/search/ViewSearch.js';
import type { ViewSearchState } from '../../src/renderer/features/search/ViewSearchContext.js';

const render = (state: Partial<ViewSearchState>): string =>
  renderToStaticMarkup(
    <ViewSearch
      searchState={
        {
          enabled: true,
          viewName: 'Inbox',
          query: 'the',
          matchCount: 2,
          inputRef: { current: null },
          open: vi.fn(),
          close: vi.fn(),
          ...state,
        } as unknown as ViewSearchState
      }
    />
  );

describe('The search field once it is open', () => {
  it('draws the smaller magnifier', () => {
    const html = render({ isOpen: true });

    expect(html).toContain('width="15"');
    expect(html).toContain('stroke-width="1.9"');
    expect(html).toContain('m20.5 20.5-4.4-4.4');
    expect(html).not.toContain('r="8"');
  });

  it('keeps the field, the count and the close button', () => {
    const html = render({ isOpen: true });

    expect(html).toContain('role="searchbox"');
    expect(html).toContain('>2 matches<');
    expect(html).toContain('aria-label="Close search"');
  });

  it('shows the Esc key while nothing is typed', () => {
    expect(render({ isOpen: true, query: '' })).toContain('>Esc</kbd>');
  });

  it('leaves the closed button as it was', () => {
    const html = render({ isOpen: false });

    expect(html).toContain('width="19"');
    expect(html).not.toContain('role="searchbox"');
  });
});

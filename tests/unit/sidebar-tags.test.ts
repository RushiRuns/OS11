import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListItem } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List } from '../../src/shared/types/List.js';

describe('Sidebar tag', () => {
  const list: List = {
    id: 'tag:t1',
    name: '#health',
    icon: null,
    color: '#27AE60',
    background_type: 'none',
    background_value: null,
    sort_order: 1,
    is_smart: 0,
    notification_enabled: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };

  const html = renderToStaticMarkup(
    React.createElement(ListItem, {
      list,
      isActive: true,
      taskCount: 4,
      tag: { name: 'health', color: '#27AE60' },
      onClick: () => {},
    })
  );

  it('draws the name after a # in the colour of the tag', () => {
    expect(html).toMatch(/<b [^>]*style="color:#27AE60"[^>]*>#<\/b>/);
    expect(html).toContain('>health</span>');
  });

  it('shows no count, and says it aloud', () => {
    expect(html).toContain('aria-label="#health, 4 items"');
    expect(html).toContain('aria-selected="true"');
    expect(html).not.toContain('>4</span>');
  });
});

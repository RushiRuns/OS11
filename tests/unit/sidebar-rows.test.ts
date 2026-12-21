import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListItem } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List } from '../../src/shared/types/List.js';

describe('Sidebar list row', () => {
  const list: List = {
    id: 'smart_my_day',
    name: 'My Day',
    icon: '☀️',
    color: null,
    background_type: 'none',
    background_value: null,
    sort_order: 1,
    is_smart: 1,
    notification_enabled: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };

  const render = (taskCount: number, isActive = false) =>
    renderToStaticMarkup(
      React.createElement(ListItem, {
        list,
        isActive,
        taskCount,
        showCount: true,
        onClick: () => {},
      })
    );

  it('names the list and its count, and draws an icon in place of the emoji', () => {
    const html = render(6, true);

    expect(html).toContain('aria-label="My Day, 6 items"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('data-shape="myDay"');
    expect(html).toContain('>6</span>');
    expect(html).not.toContain('☀️');
  });

  it('shows no number for an empty list', () => {
    expect(render(0)).not.toContain('>0</span>');
  });
});

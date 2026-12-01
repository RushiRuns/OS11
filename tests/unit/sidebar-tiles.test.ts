import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { tileSpans } from '../../src/renderer/features/sidebar/tile-layout.js';
import { ListItem } from '../../src/renderer/features/sidebar/ListItem.js';
import type { List } from '../../src/shared/types/List.js';

describe('Sidebar tile layout', () => {
  const defaults = ['Inbox', 'My Day', 'Important', 'Planned', 'Anytime', 'Someday', 'Waiting For'];

  it('matches the board for the seven default lists', () => {
    expect(tileSpans(defaults)).toEqual([5, 7, 7, 5, 5, 7, 12]);
  });

  it('gives the longer name of a pair the wider tile after a reorder', () => {
    expect(tileSpans(['Planned', 'Inbox', 'My Day', 'Important'])).toEqual([7, 5, 5, 7]);
  });

  it('closes up when lists are switched off', () => {
    expect(tileSpans(defaults.slice(0, 5))).toEqual([5, 7, 7, 5, 12]);
    expect(tileSpans(['Inbox'])).toEqual([12]);
    expect(tileSpans([])).toEqual([]);
  });

  it('fills every row for any number of tiles', () => {
    for (let count = 1; count <= 14; count++) {
      const names = Array.from({ length: count }, (_, index) => 'x'.repeat((index % 3) + 1));
      const columns = tileSpans(names).reduce<number>((sum, span) => sum + span, 0);
      expect(columns).toBe(Math.ceil(count / 2) * 12);
    }
  });
});

describe('Sidebar tile', () => {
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
        tileSpan: 7,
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

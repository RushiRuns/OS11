import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlannedDateGroup, plannedDayLabel } from '../../src/renderer/features/lists/PlannedDateGroup.js';
import type { PlannedGroup } from '../../src/renderer/hooks/usePlannedGroups.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

const group = (part: Partial<PlannedGroup>): PlannedGroup => ({
  key: 'today',
  kind: 'today',
  label: 'Today',
  taskIds: ['a', 'b'],
  ...part,
});

describe('The days on Planned', () => {
  it('shows a single day as its number and one word', () => {
    expect(plannedDayLabel(group({ kind: 'overdue', dateISO: '2026-12-01' }))).toEqual({
      large: '1',
      small: 'Overdue',
    });
    expect(plannedDayLabel(group({ kind: 'today', dateISO: '2026-12-03' }))).toEqual({
      large: '3',
      small: 'Today',
    });
    expect(plannedDayLabel(group({ kind: 'tomorrow', dateISO: '2026-12-04' }))).toEqual({
      large: '4',
      small: 'Fri',
    });
    expect(plannedDayLabel(group({ kind: 'this-week', dateISO: '2026-12-05' }))).toEqual({
      large: '5',
      small: 'Sat',
    });
  });

  it('shows next week as its first and last day, also across two months', () => {
    expect(plannedDayLabel(group({ kind: 'next-week', targetDropDateISO: '2026-12-07' }))).toEqual({
      large: '7–13',
      small: 'Next week',
    });
    expect(plannedDayLabel(group({ kind: 'next-week', targetDropDateISO: '2026-11-30' }))).toEqual({
      large: '30–6',
      small: 'Next week',
    });
  });

  it('shows a later month by its name, with the year only when it is not this year', () => {
    const year = new Date().getFullYear();
    expect(plannedDayLabel(group({ kind: 'later', key: `later:${year}-12` }))).toEqual({
      large: 'Dec',
      small: 'Later',
    });
    expect(plannedDayLabel(group({ kind: 'later', key: 'later:2000-01' }))).toEqual({
      large: 'Jan',
      small: '2000',
    });
  });

  it('keeps the full name and the number of tasks for screen readers only', () => {
    const html = renderToStaticMarkup(
      <PlannedDateGroup group={group({ dateISO: '2026-12-03' })} taskCount={2} />
    );
    expect(html).toContain('aria-label="Today, 2 tasks"');
    expect(html).toContain('>3<');
    expect(html).not.toContain('>2<');
  });

  it('starts the tasks beside the date, and closer to it when there is little room', () => {
    const css = read('features/lists/PlannedTimeline.module.css');
    expect(rule(css, '.taskRowDroppable')).toContain('margin-left: var(--planned-gutter-width)');
    expect(rule(css, '.timelinePanel')).toContain('scrollbar-gutter: stable');
    expect(read('features/lists/PlannedDateGroup.module.css')).toContain('right: calc(-1 * var(--task-row-bleed))');
    expect(css).toMatch(/@container planned \(max-width: 860px\) \{\s*\.taskRowDroppable \{\s*margin-left: var\(--planned-gutter-width-narrow\);/);
  });

  it('takes its sizes from tokens that exist', () => {
    const css = read('features/lists/PlannedDateGroup.module.css');
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--planned-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

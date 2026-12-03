import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The calendar on Planned', () => {
  const css = read('features/lists/PlannedMiniCalendar.module.css');
  const view = read('features/lists/PlannedView.module.css');
  const tokens = read('styles/tokens.css');

  it('has the design\'s width and sits on the screen\'s own background', () => {
    expect(rule(css, '.calendarPanel')).toContain('width: var(--calendar-width)');
    expect(rule(css, '.calendarPanel')).toContain('var(--view-padding-x)');
    expect(rule(css, '.calendarPanel')).not.toContain('background');
  });

  it('fills today with the accent, also under the pointer', () => {
    expect(rule(css, '.todayCell:hover')).toContain('background-color: var(--accent)');
    expect(rule(css, '.todayCell:hover')).toContain('color: var(--text-on-accent)');
    expect(rule(css, '.todayCell .dot')).toContain('var(--text-on-accent)');
  });

  it('draws the ring on a day only while the keyboard is in the grid', () => {
    expect(css).toContain('.grid:focus-visible .focusedCell');
    expect(css).not.toMatch(/^\.focusedCell\b/m);
  });

  it('steps aside when the list gets narrow', () => {
    expect(rule(view, '.contentSplit')).toContain('container: planned / inline-size');
    expect(css).toMatch(/@container planned \(max-width: 720px\) \{\s*\.calendarPanel \{\s*display: none;/);
  });

  it('takes its sizes from tokens that exist', () => {
    const used = css.match(/var\(--calendar-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

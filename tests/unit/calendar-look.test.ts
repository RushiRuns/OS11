import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const tsx = read('ProjectCalendarView.tsx');
const css = read('ProjectCalendarView.module.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project calendar', () => {
  it('is not boxed in', () => {
    expect(rule('.calendarContainer')).not.toContain('border');
    expect(rule('.calendarContainer')).not.toContain('box-shadow');
  });

  it('draws its arrows, with names for them', () => {
    expect(tsx).not.toMatch(/◀|▶/);
    expect(tsx).toContain('aria-label="Previous month"');
    expect(tsx).toContain('aria-label="Next month"');
  });

  it('marks today with a circle on its number, not a tinted day', () => {
    expect(tsx).not.toContain('styles.dayCellToday');
    expect(rule('.dayNumber.dayNumberToday')).toContain('background-color: var(--accent)');
  });

  it('lists tasks as plain lines, up to two lines each', () => {
    expect(rule('.taskPill')).not.toContain('border:');
    expect(rule('.taskPillTitle')).toContain('-webkit-line-clamp: 2');
  });
});

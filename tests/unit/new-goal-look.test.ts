import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { periodChoice, quarterChoices } from '../../src/renderer/features/goals/periodChoice.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The New goal window', () => {
  const modal = read('CreateGoalModal.tsx');

  it('is a bare window that draws its own header', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Name the goal"');
    expect(modal).toContain('Enter to create');
    expect(modal).toContain('Check in weekly');
  });

  it('opens its period menu above the window', () => {
    expect(modal).toContain('<PeriodSelector');
    expect(rule(read('CreateGoalModal.module.css'), '.periodMenu')).toContain(
      'calc(var(--z-modal) + 2)'
    );
  });
});

describe('The period list', () => {
  const selector = read('PeriodSelector.tsx');

  it('ticks one row and shows the date fields only for custom dates', () => {
    expect(selector).toContain('Custom dates');
    expect(selector).toContain("choice === 'custom' && (");
    expect(selector).not.toContain('tablist');
  });

  it('shows what is wrong under the date fields', () => {
    expect(selector).toContain('aria-invalid');
    expect(read('PeriodPopover.tsx')).not.toContain('validationError');
  });

  it('knows which row the dates belong to, over the turn of the year', () => {
    expect(quarterChoices('2026-12-08').next).toEqual({
      label: 'Q1 2027',
      start: '2027-01-01',
      end: '2027-03-31',
    });
    expect(periodChoice('2026-12-08', '2026-10-01', '2026-12-31', 'quarter')).toBe('this_quarter');
    expect(periodChoice('2026-12-08', '2027-01-01', '2027-03-31', 'quarter')).toBe('next_quarter');
    expect(periodChoice('2026-12-08', '2026-10-01', '2026-12-31', 'custom')).toBe('custom');
    expect(periodChoice('2026-12-08', '2026-04-01', '2026-06-30', 'quarter')).toBe('custom');
  });
});

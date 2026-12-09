import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe("A goal's key results", () => {
  const row = read('KeyResultRow.tsx');
  const css = read('KeyResultRow.module.css');

  it('shows each one as a row with a square mark and a button that opens it', () => {
    expect(row).toContain('<ProgressMark');
    expect(row).not.toContain('ProgressRing');
    expect(row).toContain('aria-expanded={expanded}');
    expect(row).toContain('now · from');
    expect(rule(css, '.krContainer')).toContain('border-bottom');
  });

  it('opens in place with the number, the check-ins and then the work', () => {
    expect(row).toContain('Update number');
    expect(row).toContain('Linked work');
    expect(read('LinkedWork.tsx')).toContain('Link work');
    expect(row.indexOf('Check-ins</h3>')).toBeGreaterThan(0);
    expect(row.indexOf('Check-ins</h3>')).toBeLessThan(row.indexOf("'Supporting work'"));
  });

  it('keeps its menu from opening the row', () => {
    expect(row).toContain('onClick={(e) => e.stopPropagation()}');
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkInDay, stepValue } from '../../src/renderer/features/goals/CheckInSheet.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

describe('The New goal window', () => {
  const modal = read('CreateGoalModal.tsx');

  it('saves the reason, the rhythm and the area', () => {
    expect(modal).toContain('aria-label="Why this matters"');
    expect(modal).toContain('notes: why.trim() || null');
    expect(modal).toContain('area_id: areaId');
    expect(modal).not.toContain("cadence: 'weekly'");
  });

  it('uses no system date fields', () => {
    expect(read('PeriodSelector.tsx')).not.toContain('type="date"');
    expect(read('PeriodSelector.tsx')).toContain('<DateField');
  });
});

describe('The check-in window', () => {
  it('writes the day before the month', () => {
    expect(checkInDay('2026-12-09')).toBe('Wed, 9 Dec');
  });

  it('steps a number by one without a long tail', () => {
    expect(stepValue(9, -1)).toBe(8);
    expect(stepValue(0.2, 1)).toBe(1.2);
    expect(stepValue(2.1, 1)).toBe(3.1);
  });

  it('takes a note of more than one line', () => {
    expect(read('CheckInSheet.tsx')).toContain('<textarea');
    expect(read('KeyResultRow.module.css')).toContain('white-space: pre-line');
  });
});

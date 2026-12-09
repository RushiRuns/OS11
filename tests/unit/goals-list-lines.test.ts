import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { goalDetailsText } from '../../src/renderer/features/goals/GoalRow.js';
import type { Objective } from '../../src/shared/types/index.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const goal = (fields: Partial<Objective> = {}): Objective => ({
  id: 'g1',
  title: 'Ship it',
  notes: null,
  area_id: null,
  period_kind: 'quarter',
  period_start: '2026-10-01',
  period_end: '2026-12-31',
  cadence: 'weekly',
  status: 'active',
  completed_at: null,
  created_at: '2026-10-01T09:00:00.000Z',
  updated_at: '2026-10-01T09:00:00.000Z',
  ...fields,
});

const due = (dueDate: string, isDue = false, isOverdue = false) => ({
  dueDate,
  isDue,
  isOverdue,
  daysOverdue: 0,
});

const TODAY = '2026-11-18';

describe('The line under a goal', () => {
  it('says when the next check-in is, or when it was due', () => {
    expect(goalDetailsText(goal(), 3, due('2026-11-25'), TODAY)).toBe(
      '3 key results · next check-in 25 Nov'
    );
    expect(goalDetailsText(goal(), 1, due('2026-11-19'), TODAY)).toBe(
      '1 key result · next check-in tomorrow'
    );
    expect(goalDetailsText(goal(), 2, due('2026-11-18', true), TODAY)).toBe(
      '2 key results · check-in due today'
    );
    expect(goalDetailsText(goal(), 2, due('2026-11-15', true, true), TODAY)).toBe(
      '2 key results · check-in was due 15 Nov'
    );
  });

  it('names the period of a paused goal', () => {
    expect(goalDetailsText(goal({ status: 'paused' }), 1, due(''), TODAY)).toBe(
      '1 key result · Q4 2026'
    );
  });

  it('says when a goal was completed, and that one is archived', () => {
    const done = goal({
      status: 'completed',
      period_start: '2026-07-01',
      period_end: '2026-09-30',
      completed_at: '2026-09-24T12:00:00.000Z',
    });
    expect(goalDetailsText(done, 2, due(''), TODAY)).toBe('Completed 24 Sep · Q3 2026');
    expect(goalDetailsText(goal({ status: 'archived' }), 0, due(''), TODAY)).toBe(
      'Archived · Q4 2026'
    );
  });

  it('says a goal has no key results yet', () => {
    expect(goalDetailsText(goal(), 0, due(''), TODAY)).toBe('No key results yet');
  });

  it('shows the key result a search found, and opens folded groups that match', () => {
    expect(read('GoalRow.tsx')).toContain('Key result: <HighlightMark');
    expect(read('GoalsView.tsx')).toContain('search.groupOpen(label, userOpen, true)');
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const view = read('features/goals/GoalsView.tsx');
const row = read('features/goals/GoalRow.tsx');
const viewCss = read('features/goals/GoalsView.module.css');
const rowCss = read('features/goals/GoalRow.module.css');
const tokens = read('styles/tokens.css');

describe('The Goals list', () => {
  it('has its tabs under the title and a "New goal" bar at the bottom', () => {
    expect(view).toContain('styles.newGoalBar');
    expect(view).toContain('<header className={styles.header}>');
    expect(view).not.toContain('topTabBar');
    expect(view).not.toContain('createBtnQuiet');
    expect(view).not.toContain('style={{');
  });

  it('draws progress as the square mark of the sidebar', () => {
    expect(row).toContain('<ProgressMark');
    expect(row).not.toContain('ProgressRing');
  });

  it('separates rows with lines, not boxes or struck out titles', () => {
    expect(rowCss).toContain('.goalRow + .goalRow::before');
    expect(rowCss).not.toContain('line-through');
    expect(rowCss).not.toContain('statePill');
  });

  it('only uses names that tokens.css defines', () => {
    const used = [...`${viewCss}${rowCss}`.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});

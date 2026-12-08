import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const page = read('features/goals/GoalDetail.tsx');
const css = read('features/goals/GoalDetail.module.css');
const tokens = read('styles/tokens.css');

describe("A goal's own page", () => {
  it('has the square mark beside the title and an "Add key result" bar', () => {
    expect(page).toContain('<ProgressMark');
    expect(page).toContain('styles.addKrBar');
    expect(page).not.toContain('KEY RESULTS');
    expect(page).not.toContain('+ Add');
  });

  it('shows quiet chips, not pills', () => {
    const start = css.indexOf('\n.metaPill {');
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('border: none');
    expect(rule).not.toContain('--radius-full');
  });

  it("ticks the chosen row in a chip's menu", () => {
    expect(read('features/goals/GoalDropdownMenu.tsx')).toContain('detailStyles.menuTick');
  });

  it('only uses names that tokens.css defines', () => {
    const used = [...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});

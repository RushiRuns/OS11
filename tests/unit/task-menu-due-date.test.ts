import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const folder = 'src/renderer/features/tasks';

describe("Due date in the task's right-click menu (plan 48)", () => {
  const menu = read(`${folder}/TaskContextMenu.tsx`);

  it('offers the three one-click days, with Next week seven days away', () => {
    expect(menu).toContain("{ label: 'Today', date: today }");
    expect(menu).toContain("{ label: 'Tomorrow', date: addDaysISO(today, 1) }");
    expect(menu).toContain("{ label: 'Next week', date: addDaysISO(today, 7) }");
    expect(menu).toContain('aria-label="Choose a date"');
    expect(menu).not.toContain('Set Due Date');
  });

  it('keeps the time a task already has', () => {
    expect(menu).toContain('onSetDueDate?.(task.id, date, task.due_time ?? null, !task.due_time)');
  });

  it('writes in sentence style', () => {
    expect(menu).not.toMatch(/>(Star Task|Start Timer|Delete Task)<|'(Remove Star|Star Task)'/);
  });

  it('saves the due date and priority from a tag screen', () => {
    const tagMenu = read('src/renderer/features/tags/TagView.tsx').match(/<TaskContextMenu\s[\s\S]*?\n\s*\/>/);
    expect(tagMenu?.[0]).toContain('onSetDueDate=');
    expect(tagMenu?.[0]).toContain('onSetPriority=');
  });

  it('takes the new sizes from tokens', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    const css = read(`${folder}/TaskContextMenu.module.css`);
    for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });
});

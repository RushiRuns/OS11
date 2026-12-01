import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Regression: Grouped tasks priority indicator visibility in TaskList', () => {
  const read = (file: string): string =>
    fs.readFileSync(path.resolve(process.cwd(), 'src/renderer/features', file), 'utf-8');

  const taskCardCss = read('tasks/TaskCard.module.css');
  const clippingLists = [
    'tasks/TaskList.module.css',
    'projects/ProjectListView.module.css',
    'gtd/AnytimeView.module.css',
  ];

  it('TC-GPI-01: verifies TaskCard reaches past its list on both sides and draws no left priority bar', () => {
    // The row's own padding sits outside the list, so checkboxes and flags align with the header
    expect(taskCardCss).toMatch(
      /\.taskCard\s*\{[^}]*margin:\s*0 calc\(-1 \* var\(--task-row-bleed\)\);/
    );
    // Priority is a flag at the right of the row (TaskCard.tsx), not a ::before bar
    expect(taskCardCss).not.toMatch(/\.priority[1-4]::before/);
  });

  it.each(clippingLists)(
    'TC-GPI-02: verifies collapsibleInner in %s enforces overflow: hidden for accordion collapse',
    (file) => {
      expect(read(file)).toMatch(/\.collapsibleInner\s*\{[^}]*overflow:\s*hidden;/);
    }
  );

  it.each(clippingLists)(
    'TC-GPI-03: ensures %s leaves room for both row edges so the flag is not clipped',
    (file) => {
      const rule = read(file).match(/\.collapsibleInner\s*\{([^}]*)\}/)![1];

      expect(rule).toMatch(/margin:\s*0 calc\(-1 \* var\(--task-row-bleed\)\);/);
      expect(rule).toMatch(/padding:\s*0 var\(--task-row-bleed\);/);
    }
  );
});

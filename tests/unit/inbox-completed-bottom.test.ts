import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/tasks', file), 'utf8').replace(/\r\n/g, '\n');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('Completed in the Inbox stays at the bottom', () => {
  const css = read('TaskList.module.css');
  const view = read('TaskList.tsx');

  it('is pushed down in a short list and follows a long one', () => {
    expect(rule(css, '.dockCompleted')).toContain('flex-direction: column');
    expect(rule(css, '.dockCompleted > *')).toContain('flex-shrink: 0');
    expect(rule(css, '.dockCompleted > .completedSection')).toContain('margin-top: auto');
  });

  it('is so in the Inbox only', () => {
    expect(view).toContain("const docksCompleted = activeListId === 'list_inbox';");
    expect(view).toContain('docksCompleted ? styles.dockCompleted');
  });

  it('says All clear above it when nothing is left open, but not while searching', () => {
    expect(view).toContain('(completedTasks.length === 0 || (docksCompleted && !search.isFiltering))');
  });
});

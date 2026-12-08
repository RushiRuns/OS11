import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/tags', file), 'utf8');

const css = read('TagView.module.css');
const tsx = read('TagView.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of a tag', () => {
  it('draws the tag\'s "#" in its colour, not a shape', () => {
    expect(tsx).toContain('className={styles.hash}');
    expect(tsx).not.toContain('getTagShapeClass');
  });

  it('shows the number of open and completed tasks under the title', () => {
    expect(tsx).toContain("['open', 'Open', activeTasks.length]");
    expect(tsx).toContain("['completed', 'Completed', completedTasks.length]");
  });

  it('has the list header\'s title size and the line under it', () => {
    expect(rule('.title')).toContain('var(--view-title-size)');
    expect(rule('.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule('.header')).toContain('flex-wrap: wrap');
    expect(rule('.scrollArea')).toContain('var(--view-padding-x)');
  });

  it('says "No tasks yet" without an emoji', () => {
    expect(tsx).toContain('title="No tasks yet"');
    expect(tsx).not.toContain('🏷');
  });
});

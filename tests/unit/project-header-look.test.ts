import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const css = read('ProjectHeader.module.css');
const tsx = read('ProjectHeader.tsx');

const rule = (source: string, selector: string): string => {
  const start = source.indexOf(`${selector} {`);
  return start === -1 ? '' : source.slice(start, source.indexOf('}', start));
};

describe('The top of a project', () => {
  it('has the list header\'s title size and the line under it', () => {
    expect(rule(css, '.titleHeading')).toContain('var(--view-title-size)');
    expect(rule(css, '.topRow')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(read('Projects.module.css'), '.container')).toContain('var(--view-padding-x)');
  });

  it('draws its buttons the size of a list\'s', () => {
    expect(rule(css, '.moreBtn')).toContain('var(--view-tool-width)');
    expect(rule(read('ViewSwitcher.module.css'), '.cycleBtn')).toContain('var(--view-tool-width)');
  });

  it('lets the buttons drop under the title', () => {
    expect(rule(css, '.topRow')).toContain('flex-wrap: wrap');
    expect(rule(css, '.titleArea')).toContain('var(--view-title-min-width)');
  });

  it('has no emoji in the title row', () => {
    expect(tsx).not.toContain('📦 Someday / Maybe');
    expect(tsx).not.toContain('⚠️');
  });
});

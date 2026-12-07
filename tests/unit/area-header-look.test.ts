import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/areas', file), 'utf8');

const css = read('AreaView.module.css');
const tsx = read('AreaView.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of an area', () => {
  it('says what the area holds under the title, not in a pill', () => {
    expect(tsx).toContain("'tasks'} of its own`}");
    expect(tsx).not.toContain('styles.badge');
  });

  it('has the list header\'s title size and the line under it', () => {
    expect(rule('.title')).toContain('var(--view-title-size)');
    expect(rule('.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule('.container')).toContain('var(--view-padding-x)');
  });

  it('draws "+ New Project" as a quiet button', () => {
    expect(tsx).toContain('variant="ghost"');
    expect(rule('button.newProjectHeaderBtn')).not.toContain('box-shadow');
  });

  it('lets the buttons drop under the title', () => {
    expect(rule('.header')).toContain('flex-wrap: wrap');
  });
});

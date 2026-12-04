import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The frame of the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('sits on the page\'s own colour', () => {
    expect(rule(css, '.panelContainer')).toContain('background: var(--surface-base)');
    expect(read('styles/layout.module.css')).toContain(".detailCol[data-slot='detail'],");
  });

  it('puts a round checkbox, the title and the close button on one line over a rule', () => {
    expect(tsx).toMatch(/<Checkbox\s*shape="circle"\s*checked=\{currentTask\.is_completed === 1\}/);
    expect(rule(css, '.headerRow')).toContain('position: absolute');
    expect(rule(css, '.titleBlock')).toContain('min-height: var(--detail-head-height)');
    expect(rule(css, '.titleBlock')).toContain('border-bottom: var(--space-px) solid var(--border-subtle)');
    expect(rule(css, '.titleTextarea')).toContain('font-size: var(--detail-title-size)');
  });

  it('ends with a bar level with the "New task" bar, with a red delete icon', () => {
    expect(rule(css, '.footer')).toContain('height: var(--new-task-bar-height)');
    expect(rule(css, '.footer')).toContain('position: sticky');
    expect(rule(css, '.deleteBtn')).toContain('color: var(--color-danger)');
    expect(tsx).toContain('aria-label="Delete task"');
    expect(tsx).toContain('<TrashIconSvg className={styles.deleteIcon} />');
  });

  it('takes its sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

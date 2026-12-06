import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The pop-ups in the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('are a plain box with a thin edge, with one height of line', () => {
    expect(rule(css, '.glassContent')).toContain('background: var(--surface-overlay)');
    expect(rule(css, '.glassContent')).toContain('border: var(--space-px) solid var(--border-default)');
    expect(rule(css, '.glassContent')).not.toContain('backdrop-filter');
    expect(rule(css, '.glassContent:has(.glassItem)')).toContain('min-width: var(--detail-menu-width)');
    expect(rule(css, '.glassItem')).toContain('height: var(--detail-menu-item)');
    expect(css).toContain(".glassItem[aria-selected='true'] {");
  });

  it('show each priority as a flag and a short name', () => {
    expect(tsx).toContain("{opt.value === 0 ? 'None' : opt.short}");
    expect(tsx).not.toContain('styles.priorityDot');
  });

  it('set out the reminder pop-up as the design does', () => {
    expect(tsx.match(/<ClockIconSvg \/>/g)).toHaveLength(2);
    expect(tsx).toContain('<div className={styles.menuRule} role="separator" />');
    expect(tsx).toMatch(/>\s*Add reminder\s*<\/button>/);
    expect(rule(css, '.reminderInputsRow')).toContain('flex-direction: column');
    expect(tsx).toContain('collisionPadding={8}');
  });

  it('take their sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-menu-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

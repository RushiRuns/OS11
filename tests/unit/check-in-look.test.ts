import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The check-in window', () => {
  const sheet = read('features/goals/CheckInSheet.tsx');
  const css = read('features/goals/CheckInSheet.module.css');

  it('is a wider window with one column for each status', () => {
    expect(sheet).toContain('className={styles.window}');
    expect(sheet).toContain('<span>Key result</span>');
    expect(sheet).not.toContain('segmentedStatus');
    expect(rule(css, '.window.window')).toContain('var(--goal-sheet-width)');
    expect(read('components/primitives/Dialog/Dialog.tsx')).toContain('className?: string;');
  });

  it('names each round choice and says whether the note is open', () => {
    expect(sheet).toContain('role="radiogroup"');
    expect(sheet).toContain('aria-label={option.label}');
    expect(sheet).toContain('aria-expanded={isNoteVisible}');
  });

  it('scrolls only the key results', () => {
    expect(rule(css, '.list')).toContain('overflow-y: auto');
    expect(rule(css, '.form')).toContain('min-height: 0');
  });

  it('still saves with Ctrl and Enter', () => {
    expect(sheet).toContain("(e.ctrlKey || e.metaKey) && e.key === 'Enter'");
    expect(sheet).toContain('Ctrl + Enter to save');
  });
});

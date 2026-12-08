import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The key result window', () => {
  const modal = read('KeyResultModal.tsx');
  const css = read('KeyResultModal.module.css');

  it('draws its own header with the name and the goal it belongs to', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Name the key result"');
    expect(modal).toContain('of {goalTitle}');
    expect(modal).toContain('Enter to add');
    expect(modal).not.toContain('tablist');
    expect(modal).not.toContain('style={');
  });

  it('opens its measure menu above the window', () => {
    expect(modal).toContain('Measured by');
    expect(rule(css, '.menu')).toContain('calc(var(--z-modal) + 2)');
  });

  it('keeps a habit between one and seven days', () => {
    expect(modal).toContain('Math.min(7, Math.max(1, targetValue + by))');
  });

  it('turns resetting the history into a switch', () => {
    expect(modal).toContain('role="switch"');
  });

  it('gets the mark of an edited key result from its row', () => {
    // Any line ending: Git writes these files with CRLF on Windows
    expect(read('KeyResultRow.tsx')).toMatch(/initialKeyResult=\{keyResult\}\s+progress=\{progress\}/);
  });
});

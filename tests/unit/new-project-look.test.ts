import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const modal = read('features/projects/CreateProjectModal.tsx');
const css = read('features/projects/CreateProjectModal.module.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The New project window', () => {
  it('is a bare window that draws its own header', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Project name"');
    expect(modal).toContain('placeholder="Add a description"');
    expect(modal).toContain('Enter to create');
    expect(read('components/primitives/Dialog/Dialog.tsx')).toContain('styles.hiddenTitle');
  });

  it('keeps the less used properties behind "Add property"', () => {
    expect(modal).toContain('Add property');
    for (const property of ['folder', 'keyResult', 'color', 'someday']) {
      expect(modal).toContain(`extras.includes('${property}')`);
    }
  });

  it('chooses views from a menu, with one of them the default', () => {
    expect(modal).toContain('Make default');
    expect(modal).not.toContain('viewChip');
  });

  it('opens its menus above the window', () => {
    expect(rule('.menu')).toContain('calc(var(--z-modal) + 2)');
    expect(rule('.viewsMenu')).toContain('calc(var(--z-modal) + 2)');
  });
});

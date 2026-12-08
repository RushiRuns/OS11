import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const header = read('ProjectHeader.tsx');
const context = read('ProjectContextMenu.tsx');
const switcher = read('ViewSwitcher.tsx');
const switcherCss = read('ViewSwitcher.module.css');

const rule = (selector: string): string => {
  const start = switcherCss.indexOf(`${selector} {`);
  return start === -1 ? '' : switcherCss.slice(start, switcherCss.indexOf('}', start));
};

describe("A project's menus", () => {
  it('draw their icons instead of using emoji', () => {
    for (const source of [header, context]) {
      expect(source).toContain('<ProjectMenuIcon name="trash" />');
      expect(source).not.toMatch(/☑|☐|🗂|📑|📥|📊|📝|🖨|📌|✏|🛠|🚀|🗑|◆|▸/);
    }
  });

  it('write their rows like a sentence', () => {
    for (const source of [header, context]) {
      expect(source).toContain('Delete project');
      expect(source).toContain('Archive project');
      expect(source).not.toMatch(/Delete Project|Archive Project|Edit Project/);
    }
    expect(switcher).toContain('Project views');
  });

  it('tick the views that are on, without a box or a shadow', () => {
    expect(switcher).not.toContain('popoverCheckbox');
    expect(switcher).toContain('popoverTick');
    expect(rule('.popoverMenu')).not.toContain('box-shadow');
  });
});

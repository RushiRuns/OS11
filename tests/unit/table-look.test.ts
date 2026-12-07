import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const tsx = read('ProjectTableView.tsx');
const css = read('ProjectTableView.module.css');
const header = read('ProjectHeader.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project table', () => {
  it('is not boxed in', () => {
    expect(rule('.tableContainer')).not.toContain('border');
    expect(rule('.tableContainer')).not.toContain('box-shadow');
    expect(rule('.th')).not.toContain('border-right');
  });

  it('has the "New task" bar instead of a toolbar and an add row', () => {
    expect(tsx).toContain('<InlineTaskCreator defaultProjectId={project.id} />');
    expect(tsx).not.toMatch(/tableToolbar|addRow|⚙|＋/);
  });

  it('puts "Columns" and the counts in the project header', () => {
    expect(tsx).toContain('aria-label="Customize columns"');
    expect(tsx).toContain("getElementById('project-view-tools')");
    expect(header).toContain('id="project-view-tools"');
    expect(header).toContain('completed');
  });

  it('draws a round checkbox and a flag', () => {
    expect(tsx).toContain('shape="circle"');
    expect(tsx).toContain('<CardGlyph name="flag" />');
  });

  it('shows values as words until they are edited', () => {
    expect(tsx).toContain('formatDueLabel(');
    expect(rule('.fieldInput')).toContain('opacity: 0');
    expect(rule('.fieldInput:focus-visible')).toContain('opacity: 1');
  });
});

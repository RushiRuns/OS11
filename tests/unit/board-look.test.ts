import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const cardTsx = read('BoardCard.tsx');
const cardCss = read('BoardCard.module.css');
const columnTsx = read('BoardColumn.tsx');
const columnCss = read('BoardColumn.module.css');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project board', () => {
  it('draws a round checkbox and a flag instead of a coloured edge', () => {
    expect(cardTsx).toContain('shape="circle"');
    expect(cardTsx).toContain('<CardGlyph name="flag" />');
    expect(cardCss).not.toContain('border-left');
  });

  it('puts the details in one quiet line, without emoji', () => {
    expect(cardTsx).toContain('formatDueLabel(');
    expect(cardTsx).toContain('subtasks`}');
    expect(cardTsx).toContain('min`}');
    expect(cardTsx).not.toMatch(/📅|⏱|📎/);
  });

  it('draws columns without a box or a ring', () => {
    expect(columnTsx).not.toContain('columnRing');
    expect(columnTsx).not.toMatch(/✏|🗑/);
    expect(rule(columnCss, '.column')).not.toContain('border');
    expect(rule(columnCss, '.columnHeader')).toContain('border-bottom: 1px solid var(--border-subtle)');
  });

  it('leaves no holes for the cards a search hides', () => {
    expect(rule(columnCss, '.columnBody')).not.toContain('gap');
    expect(rule(columnCss, ".columnBody > [data-collapsed='false']")).toContain('margin-bottom');
  });

  it('offers "Add a card" as a plain line', () => {
    expect(columnTsx).toContain('placeholder="Add a card"');
    expect(rule(columnCss, '.addCard')).toContain('border: 1px solid transparent');
  });
});

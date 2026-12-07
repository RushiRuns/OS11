import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const tsx = read('features/projects/ProjectTimelineView.tsx');
const css = read('features/projects/ProjectTimelineView.module.css');
const tokens = read('styles/tokens.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project timeline', () => {
  it('has one quiet line above the chart', () => {
    expect(tsx).toContain('<span>Drag a bar to change its due date</span>');
    expect(tsx).not.toContain('Gantt Timeline');
    expect(tsx).not.toContain('Zoom:');
  });

  it('is not boxed in', () => {
    expect(rule('.timelineContainer')).not.toContain('border');
    expect(rule('.timelineContainer')).not.toContain('box-shadow');
  });

  it('draws bars without words, empty when there is no due date', () => {
    expect(tsx).not.toContain('<span>{capitalizeFirstLetter(task.title)}</span>');
    expect(tsx).toContain('styles.taskBarUndated');
  });

  it('keeps the sizes in the code and in the styles the same', () => {
    const size = (name: string): string | undefined =>
      tsx.match(new RegExp(`const ${name} = ([0-9]+);`))?.[1];
    expect(tokens).toContain(`--timeline-row-height: ${size('ROW_HEIGHT')}px;`);
    expect(tokens).toContain(`--timeline-names-width: ${size('NAMES_WIDTH')}px;`);
  });
});

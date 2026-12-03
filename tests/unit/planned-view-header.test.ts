import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/lists', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of Planned', () => {
  const view = read('PlannedView.module.css');
  const timeline = read('PlannedTimeline.module.css');
  const tsx = read('PlannedView.tsx');

  it('has the list header\'s title size and the line under it', () => {
    expect(rule(view, '.title')).toContain('var(--view-title-size)');
    expect(rule(view, '.headerRow')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(view, '.headerRow')).toContain('var(--view-padding-x)');
  });

  it('shows the count in brackets, not in a pill', () => {
    expect(tsx).toContain('{`(${totalPlannedCount})`}');
    expect(rule(view, '.countBadge')).not.toContain('border-radius');
  });

  it('starts the list and the new task field where the title starts', () => {
    expect(rule(timeline, '.timelinePanel')).toContain('padding: 0 var(--view-padding-x)');
    expect(rule(view, '.leftCol')).toContain('--task-creator-inset: var(--view-padding-x)');
  });
});

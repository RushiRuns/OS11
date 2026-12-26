import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/gtd', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe.each(['AnytimeView', 'SomedayView', 'WaitingForView'])('The top of %s', (name) => {
  const css = read(`${name}.module.css`);

  it('has the list header\'s title size and the line under it', () => {
    expect(rule(css, '.title')).toContain('var(--view-title-size)');
    expect(rule(css, '.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(css, '.header')).toContain('var(--view-padding-x)');
  });

  it('starts the list where the title starts', () => {
    expect(rule(css, '.scrollArea')).toContain('var(--view-padding-x)');
  });
});

// Every one of these has a line under its title: no number beside it
describe('The top of SomedayView, under its title', () => {
  const view = read('SomedayView.tsx');

  it('says which view this is, and has no count', () => {
    expect(view).toContain("'Parked tasks'");
    expect(view).toContain("'Parked projects'");
    expect(view).not.toContain('styles.badge');
  });

  it('switches with one icon button instead of two text tabs', () => {
    expect(view).not.toContain('role="tablist"');
    expect(view).toContain('className={styles.viewBtn}');
    expect(view).toContain('<ListIcon size={16} />');
    expect(view).toContain('<ProjectMenuIcon name="folder" />');
  });
});

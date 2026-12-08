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

// Waiting For and Anytime have a line under their titles in place of the number
describe.each(['SomedayView'])('The count at the top of %s', (name) => {
  it('is in brackets, not in a pill', () => {
    expect(read(`${name}.tsx`)).toMatch(/className=\{styles\.badge\}>\{`\(\$\{[^}]+\}\)`\}</);
    expect(rule(read(`${name}.module.css`), '.badge')).not.toContain('border-radius');
  });
});

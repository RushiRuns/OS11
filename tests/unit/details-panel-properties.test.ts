import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The properties in the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('stand side by side over a line, with "When" first', () => {
    expect(rule(css, '.propertiesBlock')).toContain('flex-wrap: wrap');
    expect(rule(css, '.propertiesBlock::after')).toContain('border-bottom');
    const when = tsx.indexOf('{/* When Row (Always) */}');
    expect(when).toBeGreaterThan(-1);
    expect(when).toBeLessThan(tsx.indexOf('{/* Priority Row (Always) */}'));
    expect(tsx.indexOf('{/* Priority Row (Always) */}')).toBeLessThan(
      tsx.indexOf('{/* Reminders Row (Always) */}')
    );
  });

  it('show a value alone, and a grey name when there is none', () => {
    expect(rule(css, '.propertyLabel > span')).toContain('clip-path: inset(50%)');
    expect(rule(css, '.namedRow .propertyLabel > span')).toContain('position: static');
    expect(tsx).toContain("short: 'Priority'");
    expect(tsx).toContain('{currentPriorityConfig.short}');
    expect(tsx).toContain("{reminders.length === 0 ? 'Reminder' : '+'}");
    expect(tsx).toContain('taskTags.length === 0');
    expect(tsx).not.toContain('Set date');
    expect(rule(css, '.propertyRow.unsetRow .addChipBtn')).toContain('transform: none');
  });

  it('show each tag with a "#" in its colour, each in a place of its own', () => {
    expect(rule(css, '.tagsRow')).toContain('display: contents');
    expect(tsx).toContain('<HashIconSvg color={tag.color} />');
    expect(tsx).not.toContain('getTagShapeClass');
  });

  it('takes its sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-(chip|hash)-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

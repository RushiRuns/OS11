import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { TagPicker } from '../../src/renderer/features/tags/TagPicker.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

describe('The tag pop-up', () => {
  const css = read('features/tags/TagPicker.module.css');

  it('has a magnifier, no emoji and no close button', () => {
    const html = renderToStaticMarkup(<TagPicker onClose={() => {}} />);
    expect(html).toContain('aria-label="Tag Picker"');
    expect(html).toContain('placeholder="Search or create tag..."');
    expect(html).not.toContain('🏷');
    expect(html).not.toContain('Close Tag Picker');
    expect(html).toContain('<circle cx="11" cy="11" r="7"');
  });

  it('has a backdrop on its own, and none inside another pop-up', () => {
    const alone = renderToStaticMarkup(<TagPicker onClose={() => {}} />);
    const inline = renderToStaticMarkup(<TagPicker inline onClose={() => {}} />);
    expect(alone).not.toContain('overlayInline');
    expect(alone).not.toContain('containerInline');
    expect(inline).toContain('overlayInline');
    expect(inline).toContain('containerInline');
  });

  it('is drawn from tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).toContain('height: var(--detail-menu-item)');
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-menu-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });

  it('opens under its button in the task details', () => {
    const panel = read('features/tasks/DetailPanel.tsx');
    expect(panel).toMatch(/<TagPicker\s+inline\s+taskId=\{currentTask\.id\}/);
    expect(panel).not.toContain('Tag Picker Modal');
  });
});

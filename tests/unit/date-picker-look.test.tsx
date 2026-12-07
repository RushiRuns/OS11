import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { DatePicker } from '../../src/renderer/components/DatePicker/DatePicker.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const html = renderToStaticMarkup(
  <DatePicker initialDate="2026-11-18" onSelect={() => {}} onClose={() => {}} />
);

describe('The date pop-up', () => {
  it('has three quick buttons, and "No date" as a line at the bottom', () => {
    for (const text of ['>Today<', '>Tomorrow<', '>Next week<', '>No date<']) {
      expect(html).toContain(text);
    }
    expect(html.indexOf('>No date<')).toBeGreaterThan(html.indexOf('>Time<'));
  });

  it('uses drawn icons, not emoji or text arrows', () => {
    expect(html).not.toMatch(/[📅◀▶⚡💡✕]/u);
    expect(read('features/tasks/BucketChips.tsx')).not.toMatch(/[⚡💡✕]/u);
    expect(html).toContain('aria-label="Previous month"');
  });

  it('marks the chosen day', () => {
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it('is a plain box that stays inside the window', () => {
    const css = read('components/DatePicker/DatePicker.module.css');
    expect(css).toContain('width: var(--date-picker-width);');
    expect(css).toContain('background: var(--surface-overlay);');
    expect(css).toContain('max-height: calc(100vh - var(--space-4));');
    expect(css).not.toContain('!important');
    expect(css).toContain('z-index: var(--z-sticky);');
    const tokens = read('styles/tokens.css');
    for (const name of css.match(/var\(--[a-z0-9-]+/g) ?? []) {
      expect(tokens).toContain(`${name.slice(4)}:`);
    }
  });
});

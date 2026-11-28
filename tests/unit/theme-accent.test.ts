import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ACCENT_PRESETS, DEFAULT_ACCENT, applyAccentColor } from '../../src/renderer/utils/theme.js';

describe('Accent colour', () => {
  // The only part of the page applyAccentColor touches: the inline styles on <html>.
  const inline = new Map<string, string>();

  beforeEach(() => {
    inline.clear();
    vi.stubGlobal('document', {
      documentElement: {
        style: {
          setProperty: (name: string, value: string) => inline.set(name, value),
          removeProperty: (name: string) => inline.delete(name),
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('replaces the accent tokens with a chosen colour, and keeps white text on it', () => {
    applyAccentColor('#8E44AD');

    expect(inline.get('--accent')).toBe('#8E44AD');
    expect(inline.get('--accent-muted')).toBe('rgba(142, 68, 173, 0.12)');
    expect(inline.get('--surface-selected')).toBe('rgba(142, 68, 173, 0.12)');
    expect(inline.get('--text-link')).toBe('#8E44AD');
    expect(inline.get('--text-on-accent')).toBe('#FFFFFF');
  });

  // #1B88FF is what every install stored before the design's blue became the default.
  it.each([DEFAULT_ACCENT, '#1B88FF', '#1b88ff', 'not-a-colour'])(
    'leaves the accent to tokens.css for %s, also after a chosen colour',
    (stored) => {
      applyAccentColor('#8E44AD');
      applyAccentColor(stored);

      expect([...inline.keys()]).toEqual([]);
    }
  );

  it('offers the default as the first accent in Settings', () => {
    expect(ACCENT_PRESETS[0].hex).toBe(DEFAULT_ACCENT);
  });
});

describe('Dark tokens', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/renderer/styles/tokens.css'), 'utf-8');

  /** The declarations of the rule that starts with `selector` on a line of its own. */
  function declarations(selector: RegExp): string[] {
    const start = css.search(selector);
    expect(start).toBeGreaterThan(-1);
    const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
    return body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  // The same colours are written twice: for the system setting and for the app's own theme switch.
  it('are the same for the system setting and for the chosen dark theme', () => {
    const system = declarations(/^ {2}:root:not\(\[data-theme='light'\]\) \{/m);
    const chosen = declarations(/^\[data-theme='dark'\] \{/m);

    expect(system.length).toBeGreaterThan(50);
    expect(system).toEqual(chosen);
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { applyFontFamily } from '../../src/renderer/utils/theme.js';

describe('Font family', () => {
  // The only part of the page applyFontFamily touches: the inline styles on <html>.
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

  it('applies a chosen font', () => {
    applyFontFamily('Manrope');

    expect(inline.get('--font-sans')).toBe("'Manrope', sans-serif");
  });

  it('applies the System UI choice as written', () => {
    applyFontFamily('system-ui, -apple-system, sans-serif');

    expect(inline.get('--font-sans')).toBe('system-ui, -apple-system, sans-serif');
  });

  // "system" is what every new install stores.
  it.each(['Inter', 'system', ''])(
    'leaves the font to tokens.css for "%s", also after a chosen font',
    (stored) => {
      applyFontFamily('Manrope');
      applyFontFamily(stored);

      expect([...inline.keys()]).toEqual([]);
    }
  );
});

describe('Packaged Inter', () => {
  const styles = path.resolve(process.cwd(), 'src/renderer/styles');
  const css = fs.readFileSync(path.join(styles, 'fonts.css'), 'utf-8');
  const faces = (css.match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((face) =>
    face.includes("font-family: 'Inter';")
  );

  it('is one file in the app that covers every weight', () => {
    expect(faces).toHaveLength(1);
    expect(faces[0]).toContain('font-weight: 100 900;');
    expect(faces[0]).not.toContain('local(');

    const file = /url\('([^']+)'\)/.exec(faces[0])?.[1] ?? '';
    expect(fs.existsSync(path.resolve(styles, file))).toBe(true);
  });
});

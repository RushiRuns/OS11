import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const source = readFileSync(
  path.resolve(process.cwd(), 'src/renderer/hooks/useKeyboardShortcuts.ts'),
  'utf8'
);

describe('The list shortcuts while a menu is open', () => {
  it('leave the arrows, Enter and Space to an open menu, pop-up or dialog', () => {
    expect(source).toContain('if (isInput || isChoiceOpen()) return;');
    for (const role of ['menu', 'listbox', 'dialog']) {
      expect(source).toContain(`[role="${role}"][data-state="open"]`);
    }
  });

  it('still run the ones that work anywhere before that gate', () => {
    const gate = source.indexOf('if (isInput || isChoiceOpen()) return;');
    expect(source.indexOf("shortcuts['command_palette']")).toBeLessThan(gate);
    expect(source.indexOf("shortcuts['undo']")).toBeLessThan(gate);
    expect(source.indexOf("e.key === 'ArrowDown'")).toBeGreaterThan(gate);
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const code = read('features/goals/KeyResultPickerPopover.tsx');
const css = read('features/goals/KeyResultPickerPopover.module.css');

describe('The "Key Result" pop-up', () => {
  it('uses the design\'s words', () => {
    expect(code).toContain('placeholder="Search key results"');
    expect(code).toContain("noneLabel = 'None'");
    expect(code).toContain('<span className={styles.krTitle}>{noneLabel}</span>');
    expect(code).toContain("return 'Number';");
    expect(code).toContain('`${keyResult.target_value} a week`');
    expect(code).not.toContain('Clear key result');
  });

  it('marks the chosen line with a tick', () => {
    expect(code.match(/aria-pressed=/g)).toHaveLength(2);
    expect(code).toContain('{chosen && <polyline points="20 6 9 17 4 12" />}');
  });

  it('shows above the New project dialog and keeps off the window edge', () => {
    expect(css).toContain('z-index: calc(var(--z-modal) + 2);');
    expect(code).toContain('collisionPadding={8}');
    expect(read('components/Popover/Popover.tsx')).toContain('collisionPadding={collisionPadding}');
  });

  it('opens by itself after "Add property"', () => {
    const panel = read('features/tasks/DetailPanel.tsx');
    expect(panel).toContain('open={isKeyResultPopoverOpen}');
    expect(panel).toContain('onOpenChange={setIsKeyResultPopoverOpen}');
  });

  it('is a plain box drawn with tokens that exist', () => {
    expect(css).toContain('width: var(--kr-picker-width);');
    expect(css).toContain('background: var(--surface-overlay);');
    expect(css).not.toContain('!important');
    const tokens = read('styles/tokens.css');
    for (const name of css.match(/var\(--[a-z0-9-]+/g) ?? []) {
      expect(tokens).toContain(`${name.slice(4)}:`);
    }
  });
});

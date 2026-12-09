import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8').replace(/\r\n/g, '\n');

const tokens = read('styles/tokens.css');

describe('Windows and switches in dark', () => {
  it('are set for both ways of turning dark on', () => {
    for (const line of [
      '--surface-dialog: var(--surface-raised);',
      '--surface-dialog-side: var(--surface-base);',
      '--switch-on: var(--accent-hover);',
    ]) {
      expect(tokens.split(line)).toHaveLength(3);
    }
  });

  it('paint every window with the window colour, and leave menus as they were', () => {
    expect(read('components/primitives/Dialog/Dialog.module.css')).toContain(
      'background-color: var(--surface-dialog);'
    );
    expect(read('components/primitives/DropdownMenu/DropdownMenu.module.css')).toContain(
      '--surface-overlay'
    );
  });

  it('give all four switches the same two colours', () => {
    for (const file of [
      'features/settings/SettingsView.module.css',
      'features/goals/KeyResultModal.module.css',
      'features/pomodoro/PomodoroView.module.css',
      'features/quickadd/FloatingQuickAddModal.module.css',
    ]) {
      const css = read(file);
      expect(css).toContain('var(--switch-on)');
      expect(css).toContain('var(--switch-knob)');
    }
  });
});

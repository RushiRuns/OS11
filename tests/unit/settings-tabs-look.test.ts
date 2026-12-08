import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { DEFAULT_SHORTCUTS } from '../../src/shared/constants/shortcuts.js';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const folder = 'src/renderer/features/settings';

describe('Settings: Appearance, Modules and Keyboard (plan 41)', () => {
  const appearance = read(`${folder}/AppearanceSettings.tsx`);
  const modules = read(`${folder}/ModulesPage.tsx`);
  const keyboard = read(`${folder}/KeyboardSettings.tsx`);
  const question = read(`${folder}/DisableModuleImpactDialog.tsx`);
  const tokens = read('src/renderer/styles/tokens.css');
  const stylesheets = [
    read(`${folder}/SettingsView.module.css`),
    read(`${folder}/DisableModuleImpactDialog.module.css`),
  ];

  it('uses no emoji', () => {
    for (const source of [appearance, modules, keyboard, question]) {
      expect(source).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('takes every colour from a token that exists', () => {
    for (const css of stylesheets) {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
      for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
        expect(tokens, name).toContain(`${name}:`);
      }
    }
  });

  it('shows each module with a switch', () => {
    expect(modules).toContain('<SettingSwitch');
    expect(modules.match(/\{ id: '[a-z_]+', name:/g)!.length).toBeGreaterThanOrEqual(17);
  });

  it('groups the shortcuts by category and keeps Edit within reach of the keyboard', () => {
    expect(new Set(DEFAULT_SHORTCUTS.map((s) => s.category)).size).toBeGreaterThan(1);
    expect(keyboard).toContain('categories.map');
    expect(stylesheets[0]).toContain('.keyRow:focus-within .keyEdit');
  });

  it('asks about disabling a module in a window of its own', () => {
    expect(question).toContain('<Dialog');
  });
});

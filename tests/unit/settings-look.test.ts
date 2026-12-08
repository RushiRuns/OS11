import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { useAppStore } from '../../src/renderer/stores/app-store.js';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');

describe('Settings window (plan 40)', () => {
  const view = read('src/renderer/features/settings/SettingsView.tsx');
  const css = read('src/renderer/features/settings/SettingsView.module.css');
  // The frame and the rows; the special parts below them are for later plans
  const frame = css.split('/* Theme selector cards */')[0];
  const tokens = read('src/renderer/styles/tokens.css');

  it('opens over the screen you were on and leaves that screen as it was', () => {
    useAppStore.getState().setActiveListId('view_planned');
    useAppStore.getState().setActiveListId('view_settings');
    expect(useAppStore.getState().isSettingsOpen).toBe(true);
    expect(useAppStore.getState().activeListId).toBe('view_planned');

    useAppStore.getState().closeSettings();
    expect(useAppStore.getState().isSettingsOpen).toBe(false);
    expect(useAppStore.getState().activeListId).toBe('view_planned');
  });

  it('closes when something else opens a screen', () => {
    useAppStore.getState().setActiveListId('view_settings');
    useAppStore.getState().setActiveListId('view_inbox');
    expect(useAppStore.getState().isSettingsOpen).toBe(false);
    expect(useAppStore.getState().activeListId).toBe('view_inbox');
  });

  it('is a window with nine tabs drawn with line icons', () => {
    expect(view).toContain('<Dialog');
    expect(view.match(/label: '/g)).toHaveLength(9);
    expect(view).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('takes the frame colours from tokens that exist', () => {
    expect(frame).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(frame).not.toContain('!important');
    const used = [...frame.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(20);
    for (const name of used) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });

  it('shows on/off settings as switches that screen readers can name', () => {
    const control = read('src/renderer/features/settings/SettingSwitch.tsx');
    expect(control).toContain('role="switch"');
    expect(control).toContain('aria-checked={checked}');
    expect(control).toContain('aria-label={label}');
  });
});

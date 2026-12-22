import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const electron = vi.hoisted(() => {
  const state = {
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    visible: false,
    sent: [] as { channel: string; value: unknown }[],
    ignoreCalls: 0,
  };
  class Window {
    webContents = {
      send: (channel: string, value: unknown) => state.sent.push({ channel, value }),
      on: () => {},
    };
    isDestroyed = () => false;
    isVisible = () => state.visible;
    showInactive = () => void (state.visible = true);
    hide = () => void (state.visible = false);
    destroy = () => {};
    on = () => {};
    setAlwaysOnTop = () => {};
    setResizable = () => {};
    setIgnoreMouseEvents = () => void (state.ignoreCalls += 1);
    setBounds = (bounds: typeof state.bounds) => void (state.bounds = { ...bounds });
    getBounds = () => ({ ...state.bounds });
    loadFile = () => {};
    loadURL = () => {};
  }
  return { state, Window };
});

vi.mock('electron', () => ({
  BrowserWindow: electron.Window,
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1536, height: 864 } }),
  },
}));
vi.mock('../../src/main/window/timer-window.js', () => ({ getTimerWindow: () => null }));

import {
  showAlertCard,
  hideAlertCard,
  setAlertCardLayout,
  setAlertCardOpen,
  destroyAlertCard,
} from '../../src/main/window/alert-window.js';
import { IPC } from '../../src/shared/ipc-channels.js';
import type { AlertsState } from '../../src/shared/types/OutsideAlert.js';

const RIM = 12;
const one: AlertsState = {
  alerts: [{ id: 'a', kind: 'info', taskId: null, title: 'Focus Mode Activated', time: '8:45 PM' }],
  ring: 0,
  sound: 'chime',
};
const layout = { width: 440, height: 150, rest: 50 };
const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');

describe('The window of the card outside the app', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    electron.state.visible = false;
    electron.state.sent = [];
    electron.state.ignoreCalls = 0;
    showAlertCard(one);
  });

  afterEach(() => {
    destroyAlertCard();
    vi.useRealTimers();
  });

  it('is as big as the card and its clear edge, close to the bottom right corner', () => {
    setAlertCardLayout(layout);
    expect(electron.state.visible).toBe(true);
    expect(electron.state.bounds).toEqual({
      x: 1536 - (440 + 2 * RIM),
      y: 864 - (50 + 2 * RIM),
      width: 440 + 2 * RIM,
      height: 50 + 2 * RIM,
    });
  });

  it('grows upwards when the card opens, with its bottom where it was, and shrinks after it has closed', () => {
    setAlertCardLayout(layout);
    const bottom = electron.state.bounds.y + electron.state.bounds.height;

    setAlertCardOpen(true);
    expect(electron.state.bounds.height).toBe(150 + 2 * RIM);
    expect(electron.state.bounds.y + electron.state.bounds.height).toBe(bottom);

    setAlertCardOpen(false);
    // The card closes first: the window waits for it
    expect(electron.state.bounds.height).toBe(150 + 2 * RIM);
    vi.advanceTimersByTime(300);
    expect(electron.state.bounds.height).toBe(50 + 2 * RIM);
    expect(electron.state.bounds.y + electron.state.bounds.height).toBe(bottom);
  });

  it('does not shrink while the pointer is back on the card', () => {
    setAlertCardLayout(layout);
    setAlertCardOpen(true);
    setAlertCardOpen(false);
    vi.advanceTimersByTime(50);
    setAlertCardOpen(true);
    vi.advanceTimersByTime(500);
    expect(electron.state.bounds.height).toBe(150 + 2 * RIM);
  });

  it('lets the card leave before the window is hidden', () => {
    setAlertCardLayout(layout);
    hideAlertCard();
    expect(electron.state.sent.at(-1)).toEqual({ channel: IPC.ALERTS.STATE, value: null });
    expect(electron.state.visible).toBe(true);
    vi.advanceTimersByTime(400);
    expect(electron.state.visible).toBe(false);
  });

  it('keeps the window when a new card comes while the old one is leaving', () => {
    setAlertCardLayout(layout);
    hideAlertCard();
    vi.advanceTimersByTime(50);
    showAlertCard(one);
    vi.advanceTimersByTime(500);
    expect(electron.state.visible).toBe(true);
  });

  it('never passes clicks through: every click on the card reaches it', () => {
    setAlertCardLayout(layout);
    setAlertCardOpen(true);
    expect(electron.state.ignoreCalls).toBe(0);
    const source = read('src/main/window/alert-window.ts');
    expect(source).not.toContain('setIgnoreMouseEvents');
    expect(source).not.toContain('getCursorScreenPoint');
  });

  it('has the same clear edge in the window and in its page', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    expect(tokens).toContain(`--alert-rim: ${RIM}px;`);
    expect(read('src/main/window/alert-window.ts')).toContain(`const RIM = ${RIM};`);
  });
});

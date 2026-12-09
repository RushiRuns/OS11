import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const electron = vi.hoisted(() => {
  const state = {
    cursor: { x: -999, y: -999 },
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    visible: false,
    sent: [] as { channel: string; value: unknown }[],
  };
  class Window {
    webContents = {
      send: (channel: string, value: unknown) => state.sent.push({ channel, value }),
      on: () => {},
    };
    constructor(options: { x: number; y: number; width: number; height: number }) {
      state.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
    }
    isDestroyed = () => false;
    isMinimized = () => false;
    isVisible = () => state.visible;
    show = () => void (state.visible = true);
    hide = () => void (state.visible = false);
    destroy = () => {};
    on = () => {};
    setAlwaysOnTop = () => {};
    setResizable = () => {};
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
    getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1040 } }),
    getCursorScreenPoint: () => electron.state.cursor,
  },
}));

import { showTimerWindow, hideTimerWindow, destroyTimerWindow } from '../../src/main/window/timer-window.js';
import { IPC } from '../../src/shared/ipc-channels.js';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const quickAdd = 'src/renderer/features/quickadd/FloatingQuickAddModal';
const mini = 'src/renderer/features/pomodoro/MiniTimerView';

describe('Quick add and the mini timer (plan 45)', () => {
  const tokens = read('src/renderer/styles/tokens.css');

  afterEach(() => {
    destroyTimerWindow();
    vi.useRealTimers();
  });

  it('uses no emoji', () => {
    for (const file of [`${quickAdd}.tsx`, `${mini}.tsx`]) {
      expect(read(file)).not.toMatch(/\p{Extended_Pictographic}|[✓✕▶⏸⏭☆]/u);
    }
  });

  it('takes every colour from a token that exists', () => {
    for (const file of [`${quickAdd}.module.css`, `${mini}.module.css`]) {
      const css = read(file);
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
      for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
        expect(tokens, name).toContain(`${name}:`);
      }
    }
  });

  it('tells the main window about a new task, and empties the form afterwards', () => {
    const source = read(`${quickAdd}.tsx`);
    expect(source).toContain('IPC.APP.TASK_ADDED');
    expect(source.indexOf('clearForm();')).toBeLessThan(source.indexOf('if (isContinue) {'));
  });

  it('grows the pill while pointed at, and puts it back where it was', () => {
    vi.useFakeTimers();
    showTimerWindow();
    const pill = { ...electron.state.bounds };
    expect(pill).toMatchObject({ width: 184, height: 64 }); // with the clear edge for the shadow

    electron.state.cursor = { x: pill.x + 80, y: pill.y + 24 };
    vi.advanceTimersByTime(200);
    expect(electron.state.bounds).toEqual({ x: pill.x - 26, y: pill.y - 18, width: 236, height: 100 });
    expect(electron.state.sent.at(-1)).toEqual({ channel: IPC.POMODORO.MINI_HOVER, value: true });

    electron.state.cursor = { x: -999, y: -999 };
    vi.advanceTimersByTime(400);
    expect(electron.state.bounds).toEqual(pill);
    expect(electron.state.sent.at(-1)).toEqual({ channel: IPC.POMODORO.MINI_HOVER, value: false });
  });

  it('keeps the pill where the open card was dragged to', () => {
    vi.useFakeTimers();
    showTimerWindow();
    const pill = { ...electron.state.bounds };
    electron.state.cursor = { x: pill.x + 80, y: pill.y + 24 };
    vi.advanceTimersByTime(200);

    electron.state.bounds = {
      ...electron.state.bounds,
      x: electron.state.bounds.x - 300,
      y: electron.state.bounds.y - 200,
    };
    hideTimerWindow();

    expect(electron.state.bounds).toEqual({ ...pill, x: pill.x - 300, y: pill.y - 200 });
    expect(electron.state.visible).toBe(false);
  });

  it('closes the window from Close as well as from Done', () => {
    const handlers = read('src/main/ipc/pomodoro-handlers.ts');
    expect(handlers).toContain("action === 'complete' || action === 'reset'");
  });
});

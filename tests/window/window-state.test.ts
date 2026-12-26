import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BrowserWindow, Rectangle } from 'electron';

const screenArea = { x: 0, y: 0, width: 1920, height: 1032 };
let folder = '';

vi.mock('electron', () => ({
  app: { getPath: () => folder },
  screen: {
    getAllDisplays: () => [{ workArea: screenArea }],
    getPrimaryDisplay: () => ({ workArea: screenArea }),
  },
}));

import {
  fitToScreens,
  openingState,
  rememberWindowState,
} from '../../src/main/window/window-state.js';

const bounds = { x: 120, y: 60, width: 1453, height: 875 };

/** A stand-in window: says what it is told to, and keeps its listeners so a test can fire them */
function fakeWindow(start: Rectangle = bounds) {
  const listeners: Record<string, () => void> = {};
  const state = { bounds: start, normal: start, maximized: false, minimized: false };
  const win = {
    on: (event: string, handler: () => void) => {
      listeners[event] = handler;
    },
    isDestroyed: () => false,
    isFullScreen: () => false,
    isMinimized: () => state.minimized,
    isMaximized: () => state.maximized,
    getBounds: () => state.bounds,
    getNormalBounds: () => state.normal,
    maximize: vi.fn(() => {
      state.maximized = true;
    }),
  };
  return { win: win as unknown as BrowserWindow, state, listeners, maximize: win.maximize };
}

/** What a window at `bounds` was opened with */
const open = (isMaximized = false) => ({ bounds, isMaximized });

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-window-'));
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('The main window is opened as it was left', () => {
  it('opens at the default size the first time, or when the file cannot be read', () => {
    const fresh = { bounds: { width: 960, height: 700 }, isMaximized: false };
    expect(openingState()).toEqual(fresh);
    fs.writeFileSync(path.join(folder, 'window-state.json'), 'not json');
    expect(openingState()).toEqual(fresh);
  });

  it('keeps the size and place a moment after they change', () => {
    const { win, listeners } = fakeWindow();
    rememberWindowState(win, open());
    listeners.resize();
    vi.advanceTimersByTime(500);
    expect(openingState()).toEqual({ bounds, isMaximized: false });
  });

  it('keeps maximized, with the size to go back to', () => {
    const { win, state, listeners } = fakeWindow();
    rememberWindowState(win, open());
    state.maximized = true;
    state.bounds = screenArea;
    listeners.maximize();
    vi.advanceTimersByTime(500);
    expect(openingState()).toEqual({ bounds, isMaximized: true });
  });

  it('does not grow from the pixel or two a scaled screen adds when it reads a size back', () => {
    const { win, state } = fakeWindow();
    const remembered = rememberWindowState(win, open());
    state.bounds = { x: 119, y: 61, width: 1456, height: 878 };
    remembered.saveNow();
    expect(openingState().bounds).toEqual(bounds);

    // A real change is saved as it is
    state.bounds = { ...bounds, width: 1500 };
    remembered.saveNow();
    expect(openingState().bounds).toEqual({ ...bounds, width: 1500 });
  });

  it('is not changed by minimizing', () => {
    const { win, state } = fakeWindow();
    const remembered = rememberWindowState(win, open());
    remembered.saveNow();
    state.minimized = true;
    state.bounds = { x: -32000, y: -32000, width: 160, height: 28 };
    remembered.saveNow();
    expect(openingState().bounds).toEqual(bounds);
  });

  it('maximizes on the first show only, and does not forget it if closed before that', () => {
    const { win, state, maximize } = fakeWindow();
    const remembered = rememberWindowState(win, open(true));
    expect(maximize).not.toHaveBeenCalled();
    remembered.saveNow();
    expect(openingState().isMaximized).toBe(true);

    remembered.shown();
    expect(maximize).toHaveBeenCalledTimes(1);
    state.maximized = false;
    remembered.shown();
    expect(maximize).toHaveBeenCalledTimes(1);
  });

  it('comes to the middle of the screen when its own screen is gone', () => {
    const onSecondScreen = { x: 2000, y: 100, width: 1453, height: 875 };
    expect(fitToScreens(onSecondScreen, [screenArea], screenArea)).toEqual({
      width: 1453,
      height: 875,
    });
    const tooBig = { x: 4000, y: 0, width: 2560, height: 1400 };
    expect(fitToScreens(tooBig, [screenArea], screenArea)).toEqual({ width: 1920, height: 1032 });
  });
});

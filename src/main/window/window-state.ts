import fs from 'node:fs';
import path from 'node:path';
import { app, screen, type BrowserWindow, type Rectangle } from 'electron';
import { APP_DEFAULTS } from '@shared/constants/index.js';

/**
 * Remembers the main window's size, place and whether it was maximized, from one run to the next, as Windows apps do.
 * Kept in a file of its own and not in the database: it belongs to this computer's screens, so it is never synced.
 */

export interface WindowState extends Rectangle {
  isMaximized: boolean;
}

/** The size to open with, and the place. Without a place the window opens in the middle. */
export type OpeningBounds = Pick<Rectangle, 'width' | 'height'> & Partial<Pick<Rectangle, 'x' | 'y'>>;

const STATE_FILE = 'window-state.json';
const SAVE_DELAY_MS = 400;
/** How much of the window's top must be on a screen for it to be dragged by hand */
const GRAB_WIDTH = 100;
const TITLE_BAR_HEIGHT = 40;
/** A window can sit this far above a screen's top and still be grabbed */
const ABOVE_TOP = 10;
/**
 * On a scaled screen (125%, 150%) Windows reads a window back a few pixels off what it was given. Saved as read, the
 * window would grow at every start, so a difference this small counts as no change.
 */
const SCALING_SLACK = 4;

const stateFile = (): string => path.join(app.getPath('userData'), STATE_FILE);

export function readWindowState(): WindowState | null {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as WindowState;
    const { x, y, width, height } = saved;
    if (![x, y, width, height].every(Number.isFinite)) return null;
    return { x, y, width, height, isMaximized: saved.isMaximized === true };
  } catch {
    // No file yet, or one that cannot be read
    return null;
  }
}

/** The saved place, unless its screen is gone: then the saved size, in the middle of the main screen */
export function fitToScreens(saved: Rectangle, areas: Rectangle[], primary: Rectangle): OpeningBounds {
  const width = Math.max(saved.width, APP_DEFAULTS.MIN_WIDTH);
  const height = Math.max(saved.height, APP_DEFAULTS.MIN_HEIGHT);
  const reachable = areas.some(
    (area) =>
      Math.min(saved.x + width, area.x + area.width) - Math.max(saved.x, area.x) >= GRAB_WIDTH &&
      saved.y >= area.y - ABOVE_TOP &&
      saved.y <= area.y + area.height - TITLE_BAR_HEIGHT
  );
  if (reachable) return { x: saved.x, y: saved.y, width, height };
  return { width: Math.min(width, primary.width), height: Math.min(height, primary.height) };
}

/** How the window should open: as it was left, or at the default size the first time */
export function openingState(): { bounds: OpeningBounds; isMaximized: boolean } {
  const fresh = {
    bounds: { width: APP_DEFAULTS.WINDOW_WIDTH, height: APP_DEFAULTS.WINDOW_HEIGHT },
    isMaximized: false,
  };
  const saved = readWindowState();
  if (!saved) return fresh;
  try {
    const areas = screen.getAllDisplays().map((display) => display.workArea);
    return {
      bounds: fitToScreens(saved, areas, screen.getPrimaryDisplay().workArea),
      isMaximized: saved.isMaximized,
    };
  } catch {
    return fresh;
  }
}

/** `now` as it should be saved: each number stays as it was unless it really changed */
function settled(now: Rectangle, before: OpeningBounds): Rectangle {
  const keep = (value: number, old: number | undefined): number =>
    old !== undefined && Math.abs(value - old) <= SCALING_SLACK ? old : value;
  return {
    x: keep(now.x, before.x),
    y: keep(now.y, before.y),
    width: keep(now.width, before.width),
    height: keep(now.height, before.height),
  };
}

/**
 * Saves the window's state as it changes, so that it is kept even if the app is ended from outside. `opening` is what
 * the window was opened with. `shown` is to be called when the window is shown; `saveNow` when it is closed.
 */
export function rememberWindowState(
  win: BrowserWindow,
  opening: { bounds: OpeningBounds; isMaximized: boolean }
): { saveNow: () => void; shown: () => void } {
  // Maximizing also shows a window, so a window left maximized waits for its first show
  let waitingToMaximize = opening.isMaximized;
  let kept = opening.bounds;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const saveNow = (): void => {
    clearTimeout(timer);
    try {
      // A minimized or full-screen window says nothing about how it should open
      if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
      const maximized = win.isMaximized();
      // While maximized, the size to keep is the one it goes back to
      const bounds = settled(maximized ? win.getNormalBounds() : win.getBounds(), kept);
      const state: WindowState = { ...bounds, isMaximized: maximized || waitingToMaximize };
      fs.writeFileSync(stateFile(), JSON.stringify(state));
      kept = bounds;
    } catch (err) {
      console.warn('[OS11 Main] Could not save the window size:', err);
    }
  };

  const saveSoon = (): void => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_DELAY_MS);
  };

  win.on('resize', saveSoon);
  win.on('move', saveSoon);
  win.on('maximize', saveSoon);
  win.on('unmaximize', saveSoon);

  return {
    saveNow,
    shown: () => {
      if (!waitingToMaximize) return;
      waitingToMaximize = false;
      win.maximize();
    },
  };
}

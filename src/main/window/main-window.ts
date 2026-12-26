import { BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_DEFAULTS } from '@shared/constants/index.js';
import { IPC } from '@shared/ipc-channels.js';
import { getAppIconPath } from '../utils/icon.js';
import { isAppQuitting } from './quit-state.js';
import { supportsGlass } from './glass.js';
import { openingState, rememberWindowState } from './window-state.js';

// Kept here as well so existing imports keep working; the flag itself lives in quit-state.ts.
export { setAppIsQuitting } from './quit-state.js';

let mainWindow: BrowserWindow | null = null;
let wasHidden = false;
let windowState: ReturnType<typeof rememberWindowState> | null = null;

export function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow;
  }

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const appIcon = getAppIconPath();

  const opening = openingState();

  mainWindow = new BrowserWindow({
    ...opening.bounds,
    minWidth: APP_DEFAULTS.MIN_WIDTH,
    minHeight: APP_DEFAULTS.MIN_HEIGHT,
    center: opening.bounds.x === undefined,
    show: false, // Never show on create (PERFORMANCE.md §1)
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : undefined,
    // The blurred material can only be asked for as the window is made. The page paints over all of
    // it, except behind a glass sidebar.
    ...(supportsGlass()
      ? { backgroundColor: '#00000000', backgroundMaterial: 'acrylic' as const }
      : { backgroundColor: '#0f172a' }),
    title: APP_DEFAULTS.APP_TITLE,
    autoHideMenuBar: true,
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const { x, y, width, height } = opening.bounds;
  // Said twice on purpose: on a second screen with another scaling, Windows can get the first size wrong
  if (x !== undefined && y !== undefined) mainWindow.setBounds?.({ x, y, width, height });
  windowState = rememberWindowState(mainWindow, opening);

  // Intercept window close: hide to tray, do NOT destroy (PERFORMANCE.md §1)
  mainWindow.on('close', (e) => {
    windowState?.saveNow();
    if (!isAppQuitting()) {
      e.preventDefault();
      wasHidden = true;
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return mainWindow;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }

  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    windowState?.shown();
    mainWindow.focus();
    if (typeof mainWindow.moveTop === 'function') {
      mainWindow.moveTop();
    }
  }
}

export function hideMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    wasHidden = true;
    mainWindow.hide();
  }
}

export function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    showMainWindow();
    return;
  }

  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    hideMainWindow();
  } else {
    showMainWindow();
  }
}

export function setAlwaysOnTop(pinned: boolean, opacity = 1.0): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }

  mainWindow.setAlwaysOnTop(pinned);

  // Clamped opacity 50% - 100% per specifications
  if (pinned && opacity < 1.0) {
    const clampedOpacity = Math.max(0.5, Math.min(1.0, opacity));
    mainWindow.setOpacity(clampedOpacity);
  } else {
    mainWindow.setOpacity(1.0);
  }

  return pinned;
}

export function focusQuickAdd(): void {
  const shouldNavigateToInbox = wasHidden || !mainWindow || !mainWindow.isVisible();
  showMainWindow();
  wasHidden = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.APP.FOCUS_QUICK_ADD, {
      navigateToInbox: shouldNavigateToInbox,
    });
  }
}

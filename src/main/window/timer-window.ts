import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC } from '@shared/ipc-channels.js';

/** The mini timer is a small pill, or a card with the task and its buttons. The tomato switches between them. */
/** A clear edge for the shadow, as --mini-rim in tokens.css. */
const RIM = 8;
const PILL = { width: 168 + 2 * RIM, height: 48 + 2 * RIM };
const CARD = { width: 220 + 2 * RIM, height: 84 + 2 * RIM };

let timerWindow: BrowserWindow | null = null;
let savedBounds: { x?: number; y?: number } = {};
/** Where the pill was and where the card was put, while the card is open. */
let opened: { pill: { x: number; y: number }; card: { x: number; y: number } } | null = null;

/** Where the pill goes back to: where it was, moved by however far the card was dragged. */
function pillPosition(): { x: number; y: number } {
  const now = timerWindow!.getBounds();
  if (!opened) return { x: now.x, y: now.y };
  // A scaled screen can report a pixel or two off what was asked for
  const moved = (value: number) => (Math.abs(value) > 2 ? value : 0);
  return {
    x: opened.pill.x + moved(now.x - opened.card.x),
    y: opened.pill.y + moved(now.y - opened.card.y),
  };
}

/** Keeps a window of this size on the screen it is on */
function keepOnScreen(at: { x: number; y: number }, size: { width: number; height: number }): { x: number; y: number } {
  const display =
    typeof screen.getDisplayMatching === 'function'
      ? screen.getDisplayMatching({ ...at, ...size })
      : screen.getPrimaryDisplay();
  const area = display?.workArea;
  if (!area) return at;
  return {
    x: Math.max(area.x, Math.min(at.x, area.x + area.width - size.width)),
    y: Math.max(area.y, Math.min(at.y, area.y + area.height - size.height)),
  };
}

function setExpanded(expanded: boolean): void {
  if (!timerWindow || timerWindow.isDestroyed() || expanded === Boolean(opened)) return;

  let target: { x: number; y: number; width: number; height: number };
  if (expanded) {
    const pill = pillPosition();
    // The card keeps the top left corner of the pill, so that the tomato stays under the pointer that clicked it
    const card = keepOnScreen(pill, CARD);
    opened = { pill, card };
    target = { ...card, ...CARD };
  } else {
    target = { ...pillPosition(), ...PILL };
    opened = null;
  }

  timerWindow.setResizable(true);
  timerWindow.setBounds(target);
  timerWindow.setResizable(false);
  timerWindow.webContents.send(IPC.POMODORO.MINI_EXPANDED, expanded);
}

/** The tomato was clicked: the pill becomes the card, and the card becomes the pill. */
export function toggleTimerExpanded(): boolean {
  setExpanded(!opened);
  return Boolean(opened);
}

export function isTimerExpanded(): boolean {
  return Boolean(opened);
}

export function createTimerWindow(): BrowserWindow {
  if (timerWindow && !timerWindow.isDestroyed()) {
    return timerWindow;
  }

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);

  let initialX = savedBounds.x;
  let initialY = savedBounds.y;

  if (initialX === undefined || initialY === undefined) {
    try {
      const primaryDisplay = screen.getPrimaryDisplay();
      const { width, height } = primaryDisplay.workAreaSize;
      // Placed so that the open card, which keeps the top left corner of the pill, keeps clear of the corner
      initialX = width - (20 - RIM) - CARD.width;
      initialY = height - (16 - RIM) - CARD.height;
    } catch {
      // Headless or testing fallback
    }
  }

  timerWindow = new BrowserWindow({
    width: PILL.width,
    height: PILL.height,
    x: initialX,
    y: initialY,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    show: false,
    skipTaskbar: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    timerWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  } catch {
    timerWindow.setAlwaysOnTop(true);
  }

  if (typeof timerWindow.setVisibleOnAllWorkspaces === 'function') {
    timerWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  // Prevent Windows Show Desktop (Win+D) from leaving mini window minimized
  timerWindow.on('minimize', () => {
    if (timerWindow && !timerWindow.isDestroyed()) {
      timerWindow.restore();
    }
  });

  // Lock zoom limits and prevent zoom accelerators (Ctrl+=, Ctrl+-, Ctrl+0, etc.)
  const applyZoomLock = () => {
    if (timerWindow && !timerWindow.isDestroyed()) {
      try {
        if (typeof timerWindow.webContents.setVisualZoomLevelLimits === 'function') {
          const res = timerWindow.webContents.setVisualZoomLevelLimits(1, 1);
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        }
        if (typeof timerWindow.webContents.setZoomLevel === 'function') {
          timerWindow.webContents.setZoomLevel(0);
        }
        if (typeof timerWindow.webContents.setZoomFactor === 'function') {
          timerWindow.webContents.setZoomFactor(1);
        }
      } catch {
        // Fallback for mock/headless
      }
    }
  };

  applyZoomLock();

  timerWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.control || input.meta)) {
      const key = (input.key || '').toLowerCase();
      if (
        key === '+' ||
        key === '=' ||
        key === '-' ||
        key === '_' ||
        key === '0' ||
        key === 'add' ||
        key === 'subtract' ||
        key === 'numpadadd' ||
        key === 'numpadsubtract'
      ) {
        event.preventDefault();
      }
    }
  });

  timerWindow.webContents.on('zoom-changed', (event) => {
    event.preventDefault();
  });

  timerWindow.webContents.on('did-finish-load', () => {
    applyZoomLock();
  });

  timerWindow.on('moved', () => {
    if (timerWindow && !timerWindow.isDestroyed()) {
      savedBounds = pillPosition();
    }
  });

  timerWindow.on('closed', () => {
    opened = null;
    timerWindow = null;
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    timerWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}#mini-timer`);
  } else {
    timerWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: 'mini-timer',
    });
  }

  return timerWindow;
}

export function showTimerWindow(): void {
  if (!timerWindow || timerWindow.isDestroyed()) {
    createTimerWindow();
  }
  if (timerWindow) {
    // It comes up as the card, with the task and its buttons; the tomato makes it a pill
    const fresh = !timerWindow.isVisible();
    if (timerWindow.isMinimized()) {
      timerWindow.restore();
    }
    timerWindow.show();
    try {
      timerWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    } catch {
      timerWindow.setAlwaysOnTop(true);
    }
    if (fresh) setExpanded(true);
  }
}

export function hideTimerWindow(): void {
  if (timerWindow && !timerWindow.isDestroyed() && timerWindow.isVisible()) {
    // The place it is kept is that of the pill
    setExpanded(false);
    timerWindow.hide();
  }
}

export function getTimerWindow(): BrowserWindow | null {
  return timerWindow;
}

export function destroyTimerWindow(): void {
  opened = null;
  if (timerWindow) {
    timerWindow.destroy();
    timerWindow = null;
  }
}

export default createTimerWindow;

import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC } from '@shared/ipc-channels.js';

/** The mini timer is a small pill, and a card with the task and its buttons while pointed at. */
/** A clear edge for the shadow, as --mini-rim in tokens.css. */
const RIM = 8;
const PILL = { width: 168 + 2 * RIM, height: 48 + 2 * RIM };
const CARD = { width: 220 + 2 * RIM, height: 84 + 2 * RIM };

let timerWindow: BrowserWindow | null = null;
let savedBounds: { x?: number; y?: number } = {};
let pointerWatch: ReturnType<typeof setInterval> | null = null;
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

function setOpen(open: boolean): void {
  if (!timerWindow || timerWindow.isDestroyed() || open === Boolean(opened)) return;

  let target: { x: number; y: number; width: number; height: number };
  if (open) {
    const pill = pillPosition();
    // The card opens around the pill, so the pointer that opened it stays on it
    const card = {
      x: pill.x - (CARD.width - PILL.width) / 2,
      y: pill.y - (CARD.height - PILL.height) / 2,
    };
    opened = { pill, card };
    target = { ...card, ...CARD };
  } else {
    target = { ...pillPosition(), ...PILL };
    opened = null;
  }

  timerWindow.setResizable(true);
  timerWindow.setBounds(target);
  timerWindow.setResizable(false);
  timerWindow.webContents.send(IPC.POMODORO.MINI_HOVER, open);
}

/** A window that can be dragged does not hear the pointer, so the main process looks for it. */
function watchPointer(): void {
  stopWatching();
  if (typeof screen?.getCursorScreenPoint !== 'function') return;
  let away = 0;
  pointerWatch = setInterval(() => {
    if (!timerWindow || timerWindow.isDestroyed() || !timerWindow.isVisible()) return;
    const point = screen.getCursorScreenPoint();
    const box = timerWindow.getBounds();
    // The clear edge does not count as the timer
    const over =
      point.x >= box.x + RIM &&
      point.x < box.x + box.width - RIM &&
      point.y >= box.y + RIM &&
      point.y < box.y + box.height - RIM;
    away = over ? 0 : away + 1;
    // Two looks away before closing, so a quick drag does not shrink it
    if (over) setOpen(true);
    else if (away > 1) setOpen(false);
  }, 150);
}

function stopWatching(): void {
  if (pointerWatch) clearInterval(pointerWatch);
  pointerWatch = null;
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
      // Placed so that the open card keeps clear of the corner
      initialX = width - (20 - RIM) - CARD.width + (CARD.width - PILL.width) / 2;
      initialY = height - (16 - RIM) - CARD.height + (CARD.height - PILL.height) / 2;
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
    stopWatching();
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
    if (timerWindow.isMinimized()) {
      timerWindow.restore();
    }
    timerWindow.show();
    try {
      timerWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    } catch {
      timerWindow.setAlwaysOnTop(true);
    }
    watchPointer();
  }
}

export function hideTimerWindow(): void {
  stopWatching();
  if (timerWindow && !timerWindow.isDestroyed() && timerWindow.isVisible()) {
    setOpen(false);
    timerWindow.hide();
  }
}

export function getTimerWindow(): BrowserWindow | null {
  return timerWindow;
}

export function destroyTimerWindow(): void {
  stopWatching();
  opened = null;
  if (timerWindow) {
    timerWindow.destroy();
    timerWindow = null;
  }
}

export default createTimerWindow;

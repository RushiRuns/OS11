import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC } from '@shared/ipc-channels.js';
import type { AlertLayout, AlertsState } from '../../shared/types/OutsideAlert.js';
import { getTimerWindow } from './timer-window.js';

/** A clear edge for the shadow, which is also the gap to the corner of the screen: --alert-rim in tokens.css */
const RIM = 12;
/** How long the card takes to open, and to leave: --alert-open and --alert-out in tokens.css */
const OPEN_MS = 160;
const LEAVE_MS = 160;

let alertWindow: BrowserWindow | null = null;
let state: AlertsState | null = null;
let layout: AlertLayout | null = null;
/** The card is opened (pointed at): its window is as tall as the whole card */
let open = false;
let shrinkTimer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

const alive = (): BrowserWindow | null => (alertWindow && !alertWindow.isDestroyed() ? alertWindow : null);

function create(): void {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const win = new BrowserWindow({
    width: 480,
    height: 120,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Like a Windows notification: it never takes the keyboard from what you are doing
    focusable: false,
    show: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  alertWindow = win;

  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor?.(1);
  });
  win.on('closed', () => {
    clearTimers();
    if (alertWindow === win) {
      alertWindow = null;
      layout = null;
      open = false;
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(`${process.env.VITE_DEV_SERVER_URL}#alerts`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'alerts' });
  }
}

function clearTimers(): void {
  clearTimeout(shrinkTimer);
  clearTimeout(hideTimer);
  shrinkTimer = undefined;
  hideTimer = undefined;
}

/**
 * Where the card goes: its window is exactly as big as the card and its clear edge, in the bottom right corner,
 * above the mini timer if that is there. Its bottom stays where it is: opening the card grows the window upwards.
 */
function place(win: BrowserWindow): void {
  if (!layout) return;
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.ceil(layout.width) + 2 * RIM;
  const height = Math.ceil(open ? layout.height : layout.rest) + 2 * RIM;
  const x = area.x + area.width - width;
  let bottom = area.y + area.height;

  const timer = getTimerWindow();
  if (timer && !timer.isDestroyed() && timer.isVisible()) {
    const box = timer.getBounds();
    if (box.x + box.width > x && box.y + box.height > bottom - height) bottom = box.y + RIM;
  }

  win.setResizable(true);
  win.setBounds({ x, y: Math.max(area.y, bottom - height), width, height });
  win.setResizable(false);
}

export function showAlertCard(next: AlertsState): void {
  const win = alive();
  const same = state !== null && JSON.stringify(state) === JSON.stringify(next);
  state = next;
  // A card that was leaving stays
  clearTimeout(hideTimer);
  hideTimer = undefined;
  if (!win) {
    create();
    return;
  }
  if (same && win.isVisible()) return;
  // It is shown once the card has said how big it is
  win.webContents.send(IPC.ALERTS.STATE, next);
}

/** The card leaves with a short fade, and its window is hidden once that is over */
export function hideAlertCard(): void {
  state = null;
  const win = alive();
  if (!win) return;
  clearTimeout(shrinkTimer);
  win.webContents.send(IPC.ALERTS.STATE, null);
  if (!win.isVisible()) return;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = undefined;
    const now = alive();
    if (!now || state) return;
    now.hide();
    open = false;
  }, LEAVE_MS + 40);
}

export function getAlertCardState(): AlertsState | null {
  return state;
}

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 2000;

/** The card has drawn itself: fit the window to it and show it, without taking the keyboard */
export function setAlertCardLayout(next: AlertLayout): void {
  const win = alive();
  if (!win || !state || !isSize(next?.width) || !isSize(next.height) || !isSize(next.rest)) return;
  layout = next;
  place(win);
  if (!win.isVisible()) {
    open = false;
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver', 1);
  }
}

/**
 * The card is pointed at, or the pointer has left it. The window grows upwards before the card opens, and shrinks
 * once it has closed again, so the card never has to wait for the window.
 */
export function setAlertCardOpen(next: boolean): void {
  const win = alive();
  if (!win || !layout) return;
  clearTimeout(shrinkTimer);
  shrinkTimer = undefined;
  if (next) {
    open = true;
    place(win);
    return;
  }
  shrinkTimer = setTimeout(() => {
    shrinkTimer = undefined;
    open = false;
    const now = alive();
    if (now) place(now);
  }, OPEN_MS + 40);
}

export function destroyAlertCard(): void {
  clearTimers();
  state = null;
  alive()?.destroy();
  alertWindow = null;
}

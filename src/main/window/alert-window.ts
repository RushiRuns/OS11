import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC } from '@shared/ipc-channels.js';
import type { AlertLayout, AlertsState } from '../../shared/types/OutsideAlert.js';
import { getTimerWindow } from './timer-window.js';

/** A clear edge for the shadow, and the gap to the corner of the screen: --alert-rim in tokens.css */
const RIM = 20;
/** How often the pointer is looked for while a card is up */
const LOOK_MS = 50;

let alertWindow: BrowserWindow | null = null;
let state: AlertsState | null = null;
let layout: AlertLayout | null = null;
let over = false;
let pointerWatch: ReturnType<typeof setInterval> | null = null;

const alive = (): BrowserWindow | null => (alertWindow && !alertWindow.isDestroyed() ? alertWindow : null);

function create(): void {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const win = new BrowserWindow({
    width: 480,
    height: 200,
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
    stopWatching();
    if (alertWindow === win) {
      alertWindow = null;
      layout = null;
      over = false;
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(`${process.env.VITE_DEV_SERVER_URL}#alerts`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'alerts' });
  }
}

/** Where the card goes: its window in the bottom right corner, above the mini timer if that is there */
function place(win: BrowserWindow, size: AlertLayout): void {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.ceil(size.width) + 2 * RIM;
  const height = Math.ceil(size.height) + 2 * RIM;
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

function setOver(next: boolean): void {
  over = next;
  const win = alive();
  if (!win) return;
  win.setIgnoreMouseEvents(!next);
  win.webContents.send(IPC.ALERTS.OVER, next);
}

/**
 * The window is as tall as the card at its tallest, so that opening it needs no resizing. The clear part of it must
 * not catch clicks, so the main process looks where the pointer is.
 */
function watchPointer(): void {
  if (pointerWatch || typeof screen?.getCursorScreenPoint !== 'function') return;
  pointerWatch = setInterval(() => {
    const win = alive();
    if (!win || !layout || !win.isVisible()) return;
    const point = screen.getCursorScreenPoint();
    const box = win.getBounds();
    // The card hangs from the top of its window, and opens downwards
    const height = over ? layout.height : layout.rest;
    const inside =
      point.x >= box.x + RIM &&
      point.x < box.x + box.width - RIM &&
      point.y >= box.y + RIM &&
      point.y < box.y + RIM + height;
    if (inside !== over) setOver(inside);
  }, LOOK_MS);
}

function stopWatching(): void {
  if (pointerWatch) clearInterval(pointerWatch);
  pointerWatch = null;
}

export function showAlertCard(next: AlertsState): void {
  const win = alive();
  const same = state !== null && JSON.stringify(state) === JSON.stringify(next);
  state = next;
  if (!win) {
    create();
    return;
  }
  if (same && win.isVisible()) return;
  // It is shown once the card has said how big it is
  win.webContents.send(IPC.ALERTS.STATE, next);
}

export function hideAlertCard(): void {
  stopWatching();
  state = null;
  const win = alive();
  if (!win) return;
  setOver(false);
  if (win.isVisible()) win.hide();
  win.webContents.send(IPC.ALERTS.STATE, null);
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
  place(win, next);
  if (!win.isVisible()) {
    over = false;
    win.setIgnoreMouseEvents(true);
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver', 1);
  }
  watchPointer();
}

export function destroyAlertCard(): void {
  stopWatching();
  state = null;
  alive()?.destroy();
  alertWindow = null;
}

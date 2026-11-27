import path from 'node:path';
import { app } from 'electron';
import { IPC } from '@shared/ipc-channels.js';
import { credentialService } from '../data-folder.js';
import { SettingsRepository } from '../repositories/SettingsRepository.js';
import { getDb } from '../repositories/db.js';
import { getMainWindow } from '../window/main-window.js';
import { AppSync } from './app-sync.js';
import { advertiseWithBonjour } from './discovery.js';
import { KeytarSecretStore } from './secret-store.js';

/**
 * The Electron half of app sync: where the data and the certificate live, the credential store, announcing on the
 * Wi-Fi, and the main window that is told when something changed. The logic is in `app-sync.ts`.
 */

let instance: AppSync | null = null;
let stopped = false;

export interface AppSyncHooks {
  /** After the phone's changes arrived and the screens were told: schedule reminders, refresh the tray badge. */
  afterApplied?: (summary: { entities: string[] }) => void;
}

function tellMainWindow(channel: string, payload?: unknown): void {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** Makes the controller (cheap, nothing is opened yet) and, if the owner had left sync on, starts it in the background. */
export function startAppSync(hooks: AppSyncHooks = {}): AppSync {
  if (instance) return instance;
  instance = new AppSync({
    db: getDb(),
    secrets: new KeytarSecretStore(credentialService(app, 'OS11 Sync')),
    directory: app.getPath('userData'),
    service: { attachmentsDir: path.join(app.getPath('userData'), 'attachments') },
    settings: new SettingsRepository(),
    discovery: advertiseWithBonjour,
    // The events carry device ids and counts, never a secret.
    log: (event) => console.log('[OS11 Sync]', JSON.stringify(event)),
    notifyState: (state) => tellMainWindow(IPC.SYNC.STATE_CHANGED, state),
    notifyDataChanged: (summary) => tellMainWindow(IPC.SYNC.DATA_CHANGED, summary),
    afterApplied: hooks.afterApplied,
  });
  void instance.init().catch((err) => console.error('[OS11 Sync] Could not start:', err));
  return instance;
}

export function getAppSync(): AppSync {
  if (!instance) throw new Error('Sync has not been set up yet.');
  return instance;
}

/** The longest the quit waits for sync to close: if it hangs, the app must still be able to quit. */
export const SHUTDOWN_WAIT_MS = 3000;

/**
 * At quit: lets the server close and the announcement be withdrawn before the process ends (a few hundred milliseconds),
 * then quits again. Waits at most `SHUTDOWN_WAIT_MS`. Returns true if it took over the quit.
 */
export function stopAppSyncBeforeQuit(event: { preventDefault: () => void }, quit: () => void): boolean {
  if (!instance || stopped) return false;
  event.preventDefault();
  stopped = true;
  let quitCalled = false;
  const quitOnce = () => {
    if (quitCalled) return;
    quitCalled = true;
    clearTimeout(timer);
    quit();
  };
  const timer = setTimeout(quitOnce, SHUTDOWN_WAIT_MS);
  void instance
    .shutdown()
    .catch(() => undefined)
    .finally(quitOnce);
  return true;
}

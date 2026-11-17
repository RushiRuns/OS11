import { ipcMain } from 'electron';
import { IPC } from '@shared/ipc-channels.js';
import type { AppSync } from '../sync/app-sync.js';
import { getAppSync } from '../sync/app-sync-main.js';

/** Settings > Sync: turn it on or off, the QR code, the paired phones. Nothing secret crosses this boundary. */

const ID_PATTERN = /^[A-Za-z0-9_.:@-]{1,128}$/;

function failure(err: unknown): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : String(err) };
}

export function registerSyncHandlers(sync: () => AppSync = getAppSync): void {
  ipcMain.handle(IPC.SYNC.GET_STATE, async () => {
    try {
      return { ok: true, data: sync().getState() };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.SYNC.SET_ENABLED, async (_event, enabled: unknown) => {
    try {
      if (typeof enabled !== 'boolean') return { ok: false, error: 'Sync can only be turned on or off.' };
      return { ok: true, data: await sync().setEnabled(enabled) };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.SYNC.GET_PAIRING_CODE, async () => {
    try {
      return { ok: true, data: sync().getPairing() };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.SYNC.NEW_PAIRING_CODE, async () => {
    try {
      return { ok: true, data: sync().newPairing() };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.SYNC.UNPAIR, async (_event, deviceId: unknown) => {
    try {
      if (typeof deviceId !== 'string' || !ID_PATTERN.test(deviceId)) return { ok: false, error: 'Which phone?' };
      return { ok: true, data: await sync().unpair(deviceId) };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.SYNC.APPLY_ANYWAY, async (_event, deviceId: unknown) => {
    try {
      if (typeof deviceId !== 'string' || !ID_PATTERN.test(deviceId)) return { ok: false, error: 'Which phone?' };
      return { ok: true, data: sync().applyAnyway(deviceId) };
    } catch (err) {
      return failure(err);
    }
  });
}

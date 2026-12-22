import { ipcMain } from 'electron';
import { IPC } from '@shared/ipc-channels.js';
import { PomodoroService } from '../services/pomodoro/PomodoroService.js';
import { setTrayPomodoroActionCallback } from '../tray/tray.js';
import { getMainWindow, showMainWindow } from '../window/main-window.js';
import type { CreatePomodoroPayload, ActivePomodoroSession } from '@shared/types/index.js';

export function registerPomodoroHandlers(service = new PomodoroService()): void {
  // Wire tray context menu callbacks to forward remote actions to renderer
  setTrayPomodoroActionCallback((action: 'pause' | 'resume' | 'skip' | 'reset') => {
    const mainWin = getMainWindow();
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('pomodoro:remote-action', action);
    }
  });

  ipcMain.handle(IPC.POMODORO.START, async (_event, payload: CreatePomodoroPayload) => {
    try {
      const data = service.startSession(payload);
      return { ok: true, data };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.STOP, async (_event, { id, endedAt }: { id: string; endedAt?: string }) => {
    try {
      service.completeSession(id, endedAt);
      return { ok: true, data: true };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.GET_TODAY_STATS, async () => {
    try {
      const data = service.getTodayStats();
      return { ok: true, data };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.GET_SESSIONS, async (_event, taskId: string) => {
    try {
      const data = service.getByTaskId(taskId);
      return { ok: true, data };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    IPC.POMODORO.SYNC_STATE,
    async (
      _event,
      payload: {
        activeSession: ActivePomodoroSession | null;
        timeText: string | null;
        progress?: number;
        taskTitle?: string | null;
        sourceView?: string | null;
      }
    ) => {
      try {
        service.syncState(payload);
        return { ok: true, data: true };
      } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle(IPC.POMODORO.SHOW_MINI_WINDOW, async () => {
    try {
      service.showMiniWindow();
      return { ok: true, data: true };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.HIDE_MINI_WINDOW, async () => {
    try {
      service.hideMiniWindow();
      return { ok: true, data: true };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.MINI_TOGGLE, async () => {
    try {
      return { ok: true, data: service.toggleMiniWindowSize() };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.POMODORO.MINI_GET, async () => {
    try {
      return { ok: true, data: service.isMiniWindowExpanded() };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    IPC.POMODORO.ACTION,
    async (
      _event,
      action: 'pause' | 'resume' | 'skip' | 'reset' | 'complete' | { action: 'start'; minutes: number; taskId?: string; taskTitle?: string }
    ) => {
      try {
        // Close and Done both take the mini timer off the screen
        if (action === 'complete' || action === 'reset') {
          service.hideMiniWindow();
        }
        if (action === 'complete') {
          showMainWindow();
        }
        const mainWin = getMainWindow();
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('pomodoro:remote-action', action);
        }
        return { ok: true, data: true };
      } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );
}

export default registerPomodoroHandlers;

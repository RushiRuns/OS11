import { ipcMain } from 'electron';
import { IPC } from '@shared/ipc-channels.js';
import type { AlertAction, AlertLayout } from '../../shared/types/OutsideAlert.js';
import type { AlertCenter } from '../services/alerts/AlertCenter.js';
import { getAlertCardState, setAlertCardLayout } from '../window/alert-window.js';

/** What the card outside the app asks of the main process */
export function registerAlertHandlers(center: Pick<AlertCenter, 'act' | 'drawn' | 'point'>): void {
  const answer = (work: () => unknown) => {
    try {
      return { ok: true, data: work() ?? null };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  ipcMain.handle(IPC.ALERTS.GET_STATE, async () => answer(() => getAlertCardState()));
  ipcMain.handle(IPC.ALERTS.ACT, async (_event, action: AlertAction) => answer(() => center.act(action)));
  ipcMain.handle(IPC.ALERTS.LAYOUT, async (_event, layout: AlertLayout) =>
    answer(() => {
      setAlertCardLayout(layout);
      center.drawn();
    })
  );
  ipcMain.handle(IPC.ALERTS.POINT, async (_event, over: boolean) => answer(() => center.point(over === true)));
}

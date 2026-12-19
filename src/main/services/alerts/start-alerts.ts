import { IPC } from '@shared/ipc-channels.js';
import { TaskRepository } from '../../repositories/TaskRepository.js';
import { SettingsRepository } from '../../repositories/SettingsRepository.js';
import { TaskService } from '../task/TaskService.js';
import { getSharedReminderService } from '../reminder/ReminderService.js';
import { getMainWindow, showMainWindow } from '../../window/main-window.js';
import { showAlertCard, hideAlertCard } from '../../window/alert-window.js';
import { registerAlertHandlers } from '../../ipc/alert-handlers.js';
import { setAlertPresenter } from './outlet.js';
import { AlertCenter } from './AlertCenter.js';
import { describeTask } from './describe.js';
import { isWindowsQuiet } from './quiet.js';

function tellMain(channel: string, payload?: unknown): void {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function showInMain(listId: string, taskId?: string): void {
  showMainWindow();
  tellMain(IPC.APP.SHOW_IN_MAIN, { listId, taskId });
}

/**
 * Connects the alerts to the app: everything that raises one now goes to OS11's own card. Call this before the
 * reminders are looked at, and `start()` once the app can open windows and answer them.
 */
export function createAlerts(hooks: { onTasksChanged: () => void }): AlertCenter {
  const settings = () => new SettingsRepository();
  const tasks = () => new TaskRepository();

  const center = new AlertCenter({
    getTask: (id) => tasks().getById(id),
    describe: describeTask,
    getSetting: <T>(key: string, fallback: T) => settings().get<T>(key, fallback),
    setSetting: (key, value) => settings().set(key, value),
    isSystemQuiet: () => isWindowsQuiet(),
    view: { show: showAlertCard, hide: hideAlertCard },
    perform: {
      complete: (taskId) => {
        const task = tasks().getById(taskId);
        if (!task || task.is_completed === 1 || task.is_trashed === 1) return;
        new TaskService().complete(taskId);
        tellMain(IPC.ALERTS.COMPLETED, taskId);
        hooks.onTasksChanged();
      },
      snooze: (taskId, reminderId, until) => {
        const reminders = getSharedReminderService();
        if (reminderId && reminders.getByTaskId(taskId).some((r) => r.id === reminderId)) {
          reminders.snooze(reminderId, until.toISOString());
        } else {
          reminders.create({ task_id: taskId, remind_at: until.toISOString() });
        }
      },
      openTask: (taskId) => showInMain(tasks().getById(taskId)?.list_id ?? 'smart_all', taskId),
      openList: (listId) => showInMain(listId),
      showAll: () => {
        showMainWindow();
        tellMain(IPC.ALERTS.SHOW_ALL);
      },
      // The timer lives in the main window; a waiting break or interval starts with "resume"
      startTimer: () => tellMain('pomodoro:remote-action', 'resume'),
    },
  });

  registerAlertHandlers(center);
  setAlertPresenter((input) => center.add(input));
  return center;
}

import { app, powerMonitor } from 'electron';
import { runStartupSequence, getReminderService } from './startup.js';
import { registerIpcHandlers } from './ipc/index.js';
import {
  createMainWindow,
  getMainWindow,
  showMainWindow,
  setAppIsQuitting,
  setAlwaysOnTop,
} from './window/main-window.js';
import { createSplashWindow, destroySplashWindow } from './window/splash-window.js';
import { createOmnibarWindow } from './window/omnibar-window.js';
import { createQuickAddModalWindow } from './window/quickadd-modal-window.js';
import { initTray, updateTrayBadge } from './tray/tray.js';
import { registerGlobalShortcuts, unregisterGlobalShortcuts } from './shortcuts.js';
import { initAutoUpdater } from './services/updater.js';
import { SettingsRepository } from './repositories/SettingsRepository.js';
import { TaskRepository } from './repositories/TaskRepository.js';
import { TaskService } from './services/task/TaskService.js';
import { setupGlobalDevTools } from './devtools.js';
import { IPC } from '@shared/ipc-channels.js';
import { startAppSync, stopAppSyncBeforeQuit } from './sync/app-sync-main.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { createAlerts } from './services/alerts/start-alerts.js';
import type { AlertCenter } from './services/alerts/AlertCenter.js';
import { APP_USER_MODEL_ID, moveLoginItem } from './app-identity.js';

let rolloverTimer: NodeJS.Timeout | null = null;
let alerts: AlertCenter | null = null;

/** The number on the tray icon: what is still open in My Day today. */
function refreshTrayBadge(): void {
  try {
    const taskRepo = new TaskRepository();
    const today = toISODateOnly();
    const myDayTasks = taskRepo.getMyDay(today);
    const pendingCount = myDayTasks.filter((t) => t.is_completed === 0).length;
    updateTrayBadge(pendingCount);
  } catch {
    // Tray default badge handles fallback
  }
}

export function runEnsureDayRollover(): void {
  try {
    const taskService = new TaskService();
    const cleared = taskService.ensureDayRollover();
    if (cleared > 0) {
      console.log(`[OS11 Main] ensureDayRollover: cleared ${cleared} stale scheduled time block(s).`);
      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC.TASKS.CHANGED);
      }
    }
  } catch (err) {
    console.error('[OS11 Main] Failed to execute ensureDayRollover:', err);
  }
}

export function scheduleNextDayRolloverTimer(): void {
  if (rolloverTimer) {
    clearTimeout(rolloverTimer);
    rolloverTimer = null;
  }

  try {
    const settingsRepo = new SettingsRepository();
    const dayStartsAt = settingsRepo.get<string>('day_starts_at', '00:00');
    const [hStr, mStr] = dayStartsAt.split(':');
    const targetH = parseInt(hStr, 10) || 0;
    const targetM = parseInt(mStr, 10) || 0;

    const now = new Date();
    const next = new Date(now);
    next.setHours(targetH, targetM, 0, 0);

    if (next.getTime() <= now.getTime()) {
      next.setDate(next.getDate() + 1);
    }

    const msUntil = Math.max(1000, next.getTime() - now.getTime());
    rolloverTimer = setTimeout(() => {
      runEnsureDayRollover();
      scheduleNextDayRolloverTimer();
    }, msUntil);
  } catch (err) {
    console.error('[OS11 Main] Failed to schedule rollover timer:', err);
  }
}

app.on('os11:day_starts_at_changed' as any, () => {
  scheduleNextDayRolloverTimer();
});

export async function bootstrapMainProcess(): Promise<void> {
  try {
    // 1. Check if launched in hidden mode (OS login item or CLI flag)
    const isHiddenLaunch =
      process.argv.includes('--hidden') ||
      process.argv.includes('--minimized') ||
      (app.isPackaged && app.getLoginItemSettings && app.getLoginItemSettings().wasOpenedAtLogin);

    // 2. Show splash screen on cold start if not starting hidden
    if (!isHiddenLaunch) {
      console.log('[OS11 Main] Displaying splash screen during cold start...');
      createSplashWindow();
    }

    // Before the reminders are looked at, so that the ones already due reach a card
    alerts = createAlerts({ onTasksChanged: refreshTrayBadge });

    // 3. Run database migrations and parallel startup preload
    console.log('[OS11 Main] Running startup sequence and migrations...');
    await runStartupSequence();

    // 4. Register IPC handlers across all 16 domains
    console.log('[OS11 Main] Registering IPC handlers...');
    registerIpcHandlers();
    alerts.start();

    // 4a. Sync with the phone: set up now, and started in the background only if the owner turned it on.
    startAppSync({
      afterApplied: (summary) => {
        // Reminders that came from the phone get their timers (and ones it deleted lose them).
        if (summary.entities.includes('reminders')) getReminderService()?.rescheduleAfterSleep();
        if (summary.entities.includes('tasks')) refreshTrayBadge();
        // A setting from the phone (when the day starts, ...): what depends on it is told, as when it is changed here.
        if (summary.entities.includes('settings')) app.emit('os11:day_starts_at_changed' as never);
      },
    });

    // 4b. Setup universal DevTools access across all current and future windows
    console.log('[OS11 Main] Setting up universal DevTools access...');
    setupGlobalDevTools();

    // 4c. Idempotently clear stale time blocks from previous days and schedule midnight rollover timer
    runEnsureDayRollover();
    scheduleNextDayRolloverTimer();

    // 5. Create main window (hidden on create per PERFORMANCE.md §1)
    console.log('[OS11 Main] Creating MainWindow (hidden)...');
    const mainWindow = createMainWindow();

    mainWindow.on('focus', () => {
      runEnsureDayRollover();
    });

    // 6. Create omnibar window (hidden on create)
    console.log('[OS11 Main] Creating OmnibarWindow (hidden)...');
    createOmnibarWindow();

    // 7. Create floating quick-add modal window (hidden on create)
    console.log('[OS11 Main] Creating QuickAddModalWindow (hidden)...');
    createQuickAddModalWindow();

    // 8. Initialize system tray
    console.log('[OS11 Main] Initializing System Tray...');
    initTray();

    // Calculate initial today tasks count for tray badge
    refreshTrayBadge();

    // 8. Register OS-level global shortcuts
    console.log('[OS11 Main] Registering Global Shortcuts...');
    registerGlobalShortcuts();

    // 9. Apply saved Always-on-Top and launch settings
    try {
      const settingsRepo = new SettingsRepository();
      const alwaysOnTopSaved = settingsRepo.get<boolean>('always_on_top', false);
      const opacitySaved = settingsRepo.get<number>('always_on_top_opacity', 1.0);
      if (alwaysOnTopSaved) {
        setAlwaysOnTop(true, opacitySaved);
      }
    } catch {
      // Settings fallback
    }

    // 10. Handshake between Splash and Main Window
    mainWindow.once('ready-to-show', () => {
      console.log('[OS11 Main] MainWindow is ready-to-show.');
      destroySplashWindow();

      if (!isHiddenLaunch) {
        showMainWindow();
      }
    });

    // 11. Initialize background non-blocking updater
    initAutoUpdater();

    // 12. Handle app activation (e.g. clicking dock icon on macOS)
    app.on('activate', () => {
      if (!getMainWindow()) {
        createMainWindow();
      } else {
        showMainWindow();
      }
    });
  } catch (err) {
    console.error('[OS11 Main] Startup error:', err);
    destroySplashWindow();
  }
}

// The installed app's Windows identity, the one its shortcut carries
if (app.isPackaged && process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
  moveLoginItem(app);
}

// Hook into app lifecycle. A second start of the same copy would remind about everything twice, so it only brings
// the first one forward. (A run from source keeps its own data folder, and so its own lock.)
if (app.requestSingleInstanceLock?.() === false) {
  app.exit(0);
} else {
  app.on('second-instance', () => showMainWindow());
  app.whenReady().then(bootstrapMainProcess);
}

// Handle clean shutdown
app.on('before-quit', () => {
  setAppIsQuitting(true);
  // What was ticked or snoozed on a card just now is still carried out
  alerts?.flush();
});

app.on('will-quit', (event) => {
  unregisterGlobalShortcuts();
  // The sync server closes and withdraws its announcement first, then the app quits again.
  stopAppSyncBeforeQuit(event, () => app.quit());
});

// Window all closed: keep alive in system tray for warm start (PERFORMANCE.md §1)
app.on('window-all-closed', () => {
  // Do NOT quit on Windows or Linux; stay alive in tray for warm start
  if (process.platform === 'darwin') {
    // Standard macOS behavior
  }
});

// Power Monitor: adjust and trigger overdue timers after system sleep
if (typeof powerMonitor !== 'undefined' && powerMonitor.on) {
  powerMonitor.on('resume', () => {
    console.log('[OS11 Main] System resumed from sleep; recalculating reminder schedules and day rollover...');
    getReminderService()?.rescheduleAfterSleep();
    runEnsureDayRollover();
    scheduleNextDayRolloverTimer();
    void alerts?.refresh();
  });
  // Back at the computer: what was held back may be shown now
  powerMonitor.on('unlock-screen', () => void alerts?.refresh());
}

// Memory pressure handling (PERFORMANCE.md §15)
app.on('render-process-gone', (_event, _webContents, details) => {
  console.warn('[OS11 Main] Render process gone:', details.reason);
});

process.on('warning', (warning) => {
  if (warning.name === 'MemoryWarning') {
    console.warn('[OS11 Main] Memory warning received, requesting renderer cache trim...');
    const win = getMainWindow();
    win?.webContents.send(IPC.APP.TRIM_MEMORY);
  }
});

export default bootstrapMainProcess;

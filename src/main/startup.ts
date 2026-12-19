import { initDb } from './repositories/db.js';
import { ListRepository } from './repositories/ListRepository.js';
import { TaskRepository } from './repositories/TaskRepository.js';
import { SettingsRepository } from './repositories/SettingsRepository.js';
import { ModuleRepository } from './repositories/ModuleRepository.js';
import { IdentityRepository } from './repositories/IdentityRepository.js';
import { workerManager } from './services/worker-manager.js';
import { ReminderService, getSharedReminderService } from './services/reminder/ReminderService.js';
import { RepeatAlertService } from './services/reminder/RepeatAlertService.js';
import { TaskHistoryRepository } from './repositories/TaskHistoryRepository.js';
import { BackupService } from './services/backup/BackupService.js';
import { TaskSchedulingService } from './services/task/TaskSchedulingService.js';
import type { List, Task, LocalIdentity, Module, GtdCounts } from '@shared/types/index.js';
import { app } from 'electron';
import path from 'node:path';

export interface StartupPayload {
  lists: List[];
  activeTasks: Task[];
  settings: Record<string, unknown>;
  modules: Module[];
  identity: LocalIdentity;
  counts?: GtdCounts;
}

let cachedStartupData: StartupPayload | null = null;
let reminderServiceInstance: ReminderService | null = null;

export async function runStartupSequence(): Promise<StartupPayload> {
  // 1. Run migrations synchronously first (PERFORMANCE.md §3)
  initDb();

  const listRepo = new ListRepository();
  const taskRepo = new TaskRepository();
  const settingsRepo = new SettingsRepository();
  const moduleRepo = new ModuleRepository();
  const identityRepo = new IdentityRepository();

  const dbPath = path.join(
    typeof app !== 'undefined' && app.getPath ? app.getPath('userData') : process.cwd(),
    'os11.db'
  );

  // 2. Parallel startup operations via Promise.all (PERFORMANCE.md §3)
  const [lists, settings, modules, identity] = await Promise.all([
    Promise.resolve(listRepo.getAll()),
    Promise.resolve(settingsRepo.getAll()),
    Promise.resolve(moduleRepo.getAll()),
    Promise.resolve(identityRepo.get()),
    Promise.resolve(workerManager.init(dbPath)),
  ]);

  // Load first 50 active tasks for instant display
  const defaultListId = lists[0]?.id || 'smart_my_day';
  const activeTasks = taskRepo.getFirst50(defaultListId);

  // Start background reminder processing
  reminderServiceInstance = getSharedReminderService();
  reminderServiceInstance.processOverdueAtStartup();
  reminderServiceInstance.startPeriodicFollowUpCheck();
  new RepeatAlertService().start();

  // Background maintenance tasks (purge old history > 30 days & daily auto-backup)
  setTimeout(async () => {
    try {
      const taskHistoryRepo = new TaskHistoryRepository();
      const purged = taskHistoryRepo.purgeOlderThan(30);
      if (purged > 0) {
        console.log(`[OS11 Startup] Purged ${purged} task history records older than 30 days.`);
      }
    } catch (e) {
      console.error('[OS11 Startup] Failed to purge old history:', e);
    }

    try {
      const backupService = new BackupService();
      const backup = await backupService.checkAndRunDailyAutoBackup();
      if (backup) {
        console.log(`[OS11 Startup] Created daily auto-backup: ${backup.fileName}`);
      }
    } catch (e) {
      console.error('[OS11 Startup] Failed daily auto-backup:', e);
    }
  }, 1500);

  let counts: GtdCounts | undefined;
  try {
    const schedulingService = new TaskSchedulingService();
    counts = schedulingService.getGtdCounts();
  } catch (err) {
    console.error('[OS11 Startup] Failed to calculate GTD counts:', err);
  }

  cachedStartupData = {
    lists,
    activeTasks,
    settings,
    modules,
    identity,
    counts,
  };

  return cachedStartupData;
}

export async function getStartupData(): Promise<StartupPayload> {
  if (cachedStartupData) {
    return cachedStartupData;
  }
  return runStartupSequence();
}

export function getReminderService(): ReminderService | null {
  return reminderServiceInstance;
}

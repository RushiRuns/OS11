import { app, BrowserWindow } from 'electron';
import { SettingsRepository } from '../../repositories/SettingsRepository.js';
import { IPC } from '@shared/ipc-channels.js';
import { supportsGlass } from '../../window/glass.js';
import type { SystemInfo, SettingsMap, SettingKey } from '@shared/types/index.js';

function broadcastToWindows(channel: string, ...args: unknown[]): void {
  try {
    const windows = BrowserWindow.getAllWindows();
    for (const win of windows) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, ...args);
      }
    }
  } catch {
    // Window manager or webContents not ready / tests
  }
}

export class SettingsService {
  private repository: SettingsRepository;

  constructor(repository?: SettingsRepository) {
    this.repository = repository ?? new SettingsRepository();
  }

  public get<T>(key: string, defaultValue: T): T;
  public get<T = unknown>(key: string): T | null;
  public get<T>(key: string, defaultValue?: T): T | null {
    return this.repository.get(key, defaultValue as T);
  }

  public set<T>(key: string, value: T): void {
    this.repository.set(key, value);
  }

  public getAll(): Record<string, unknown> {
    return this.repository.getAll();
  }

  public applyTheme(theme: SettingsMap['theme']): void {
    this.set('theme', theme);
    broadcastToWindows(IPC.SETTINGS.THEME_CHANGED, theme);
  }

  public applyAccentColor(hex: string): void {
    this.set('accent_color', hex);
    broadcastToWindows(IPC.SETTINGS.ACCENT_COLOR_CHANGED, hex);
  }

  public applyLoginItem(enabled: boolean): void {
    this.set('launch_at_login', enabled);
    try {
      if (typeof app !== 'undefined' && app.setLoginItemSettings) {
        app.setLoginItemSettings({ openAtLogin: enabled });
      }
    } catch {
      // In tests or headless environments
    }
  }

  public emptyTrash(): number {
    return this.repository.emptyTrash();
  }

  public reset(): Record<string, unknown> {
    // Reset to factory defaults
    const defaults: Partial<SettingsMap> = {
      theme: 'auto',
      accent_color: '#1B88FF',
      font_size: 'md',
      font_family: 'Inter',
      density: 'comfortable',
      sidebar_position: 'left',
      launch_at_login: true,
      day_starts_at: '08:00',
      pomodoro_work_minutes: 25,
      pomodoro_break_minutes: 5,
      pomodoro_long_break_minutes: 15,
      pomodoro_sessions_before_long_break: 4,
      pomodoro_auto_start: false,
      pomodoro_sound: 'chime',
      reduce_motion: false,
      vim_keybindings: false,
      active_profile_preset: 'custom',
      app_lock_enabled: false,
      task_card_style: 'default',
      quiet_hours_enabled: false,
      quiet_hours_start: '22:00',
      quiet_hours_end: '08:00',
      notification_sound: 'default',
      alerts_reminders: true,
      alerts_pomodoro: true,
      sound_effects_enabled: true,
      stealth_mode: false,
      auto_archive_days: 0,
      onboarding_completed: false,
      weekly_review_enabled: true,
      weekly_review_time: '17:00',
      weekly_review_day: 5,
      last_weekly_review_week: '',
      monthly_review_enabled: true,
      monthly_review_day: 1,
      last_monthly_review_month: '',
      ambient_sound_volume: 0.5,
      ambient_sound_track: 'rain',
      sidebar_show_all_tasks: false,
      sidebar_show_completed: false,
      sidebar_glass: true,
      my_day_show_due_today: false,
    };

    for (const [key, value] of Object.entries(defaults)) {
      this.set(key as SettingKey, value);
    }
    return this.getAll();
  }

  public getSystemInfo(): SystemInfo {
    try {
      return {
        version: typeof app !== 'undefined' && app.getVersion ? app.getVersion() : '0.1.0',
        electron: process.versions.electron ?? 'unknown',
        chrome: process.versions.chrome ?? 'unknown',
        node: process.versions.node ?? 'unknown',
        platform: process.platform,
        glass: supportsGlass(),
      };
    } catch {
      return {
        version: '0.1.0',
        electron: '34.3.0',
        chrome: '132.0.0',
        node: '20.18.0',
        platform: process.platform,
      };
    }
  }
}

export default SettingsService;

import { create } from 'zustand';
import { IPC } from '../../shared/ipc-channels.js';
import type {
  ActivePomodoroSession,
  PomodoroSettings,
  PomodoroType,
  PomodoroSession,
} from '../../shared/types/index.js';
import { invoke, ipc } from '../services/ipc.js';
import { playPomodoroSound } from '../utils/audio.js';
import { useTaskStore } from './taskStore.js';
import { useAppStore } from './app-store.js';

export interface PomodoroState {
  activeSession: ActivePomodoroSession | null;
  sessionCount: number;
  settings: PomodoroSettings;
  isFocusMode: boolean;
  isMiniWindowOpen: boolean;

  // Actions
  startSession: (
    taskId?: string | null,
    type?: PomodoroType,
    taskTitle?: string | null,
    sourceView?: string | null,
    durationSeconds?: number
  ) => Promise<void>;
  pauseSession: () => void;
  resumeSession: () => void;
  skipSession: () => Promise<void>;
  resetTimer: () => void;
  tickElapsed: () => void;
  linkTask: (taskId: string | null) => void;
  updateSettings: (newSettings: Partial<PomodoroSettings>) => void;
  loadSettings: () => Promise<void>;
  toggleFocusMode: (enabled?: boolean) => void;
  toggleMiniWindow: () => Promise<void>;
}

const DEFAULT_SETTINGS: PomodoroSettings = {
  workMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStart: false,
  soundAlert: 'chime',
  dndEnabled: true,
};

/** Where each setting is saved. */
const SETTING_KEYS = {
  workMinutes: 'pomodoro_work_minutes',
  breakMinutes: 'pomodoro_break_minutes',
  longBreakMinutes: 'pomodoro_long_break_minutes',
  sessionsBeforeLongBreak: 'pomodoro_sessions_before_long_break',
  autoStart: 'pomodoro_auto_start',
  soundAlert: 'pomodoro_sound',
} as const;

const NUMBERS = ['workMinutes', 'breakMinutes', 'longBreakMinutes', 'sessionsBeforeLongBreak'] as const;
const SOUND_NAMES: PomodoroSettings['soundAlert'][] = ['chime', 'bell', 'digital', 'calm', 'none'];

/** An interval that is shown but not started yet: it has no record until it is. */
const READY = 'ready-';

const lengthOf = (type: PomodoroType, settings: PomodoroSettings): number =>
  60 *
  (type === 'work'
    ? settings.workMinutes
    : type === 'short_break'
      ? settings.breakMinutes
      : settings.longBreakMinutes);

let timerInterval: ReturnType<typeof setInterval> | null = null;

export const usePomodoroStore = create<PomodoroState>((set, get) => {
  const syncToMain = (session: ActivePomodoroSession | null) => {
    if (!session) {
      invoke(IPC.POMODORO.SYNC_STATE, {
        activeSession: null,
        timeText: null,
        progress: 0,
        taskTitle: null,
        sourceView: null,
      }).catch(() => {});
      return;
    }

    const remaining = Math.max(0, session.durationSeconds - session.elapsedSeconds);
    const m = Math.floor(remaining / 60);
    const s = remaining % 60;
    const timeText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    const progress = session.durationSeconds > 0 ? (session.durationSeconds - session.elapsedSeconds) / session.durationSeconds : 0;

    invoke(IPC.POMODORO.SYNC_STATE, {
      activeSession: session,
      timeText,
      progress,
      taskTitle: session.taskTitle ?? null,
      sourceView: session.sourceView ?? null,
    }).catch(() => {});
  };

  const startInterval = () => {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      get().tickElapsed();
    }, 1000);
  };

  const stopInterval = () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  };

  // An interval waiting to start follows the length set for it
  const applyToReady = (settings: PomodoroSettings) => {
    const session = get().activeSession;
    if (!session?.id.startsWith(READY)) return;
    const updated = { ...session, durationSeconds: lengthOf(session.type, settings) };
    set({ activeSession: updated });
    syncToMain(updated);
  };

  // Wire listener for remote actions from Tray context menu or Mini Timer window
  if (typeof window !== 'undefined') {
    ipc.on('pomodoro:remote-action', (_event, rawAction: unknown) => {
      // The quick bar asks for a focus interval of so many minutes
      const asked = rawAction as {
        action?: string;
        minutes?: number;
        taskId?: string;
        taskTitle?: string;
      } | null;
      if (asked && typeof asked === 'object') {
        if (asked.action === 'start') {
          // With no length given (the mini timer's Play), it takes your usual one
          const start = () =>
            get().startSession(
              asked.taskId ?? null,
              'work',
              asked.taskTitle ?? null,
              null,
              asked.minutes && asked.minutes > 0 ? Math.round(asked.minutes * 60) : undefined
            );
          if (asked.minutes) start();
          else get().loadSettings().then(start);
        }
        return;
      }
      const action = rawAction as 'pause' | 'resume' | 'skip' | 'reset' | 'complete';
      // The main process has hidden the mini timer for these two
      if (action === 'reset' || action === 'complete') {
        set({ isMiniWindowOpen: false });
      }
      if (action === 'pause') {
        get().pauseSession();
      } else if (action === 'resume') {
        get().resumeSession();
      } else if (action === 'skip') {
        get().skipSession();
      } else if (action === 'reset') {
        get().resetTimer();
      } else if (action === 'complete') {
        const session = get().activeSession;
        const targetTaskId = session?.taskId;
        const targetSourceView = session?.sourceView;
        get().resetTimer();
        if (targetTaskId) {
          useTaskStore.getState().completeTask(targetTaskId).catch(() => {});
        }
        if (targetSourceView) {
          useAppStore.getState().setActiveListId(targetSourceView);
        }
      }
    });
  }

  return {
    activeSession: null,
    sessionCount: 0,
    settings: { ...DEFAULT_SETTINGS },
    isFocusMode: false,
    isMiniWindowOpen: false,

    startSession: async (
      taskId = null,
      type = 'work',
      taskTitle = null,
      sourceView = null,
      durationSeconds
    ) => {
      stopInterval();
      const duration = durationSeconds ?? lengthOf(type, get().settings);

      let sessionId = `session-${Date.now()}`;
      try {
        const record = await invoke<PomodoroSession>(IPC.POMODORO.START, {
          task_id: taskId,
          type,
          duration_seconds: duration,
        });
        if (record?.id) sessionId = record.id;
      } catch {
        // Fallback to local session ID
      }

      const resolvedTitle =
        taskTitle ?? (taskId ? useTaskStore.getState().tasksById[taskId]?.title ?? null : null);

      const session: ActivePomodoroSession = {
        id: sessionId,
        taskId: taskId ?? null,
        type,
        durationSeconds: duration,
        elapsedSeconds: 0,
        isPaused: false,
        taskTitle: resolvedTitle,
        sourceView: sourceView ?? null,
      };

      set({ activeSession: session });
      startInterval();
      syncToMain(session);
    },

    pauseSession: () => {
      stopInterval();
      const session = get().activeSession;
      if (session) {
        const updated = { ...session, isPaused: true };
        set({ activeSession: updated });
        syncToMain(updated);
      }
    },

    resumeSession: () => {
      const session = get().activeSession;
      if (session?.id.startsWith(READY)) {
        // Its first start: record it, so that it counts
        get().startSession(session.taskId, session.type, session.taskTitle, session.sourceView);
        return;
      }
      if (session) {
        const updated = { ...session, isPaused: false };
        set({ activeSession: updated });
        startInterval();
        syncToMain(updated);
      }
    },

    skipSession: async () => {
      stopInterval();
      const session = get().activeSession;
      if (!session) return;

      // A skipped interval is not recorded as finished
      const { settings, sessionCount } = get();
      let nextType: PomodoroType = 'work';
      let nextCount = sessionCount;

      if (session.type === 'work') {
        nextCount = sessionCount + 1;
        if (nextCount >= settings.sessionsBeforeLongBreak) {
          nextType = 'long_break';
          nextCount = 0;
        } else {
          nextType = 'short_break';
        }
      } else {
        nextType = 'work';
      }

      set({ sessionCount: nextCount });
      await get().startSession(
        session.taskId,
        nextType,
        session.taskTitle,
        session.sourceView
      );
    },

    resetTimer: () => {
      stopInterval();
      set({ activeSession: null });
      syncToMain(null);
    },

    tickElapsed: () => {
      const session = get().activeSession;
      if (!session || session.isPaused) return;

      const nextElapsed = session.elapsedSeconds + 1;
      if (nextElapsed >= session.durationSeconds) {
        // Session complete!
        stopInterval();
        playPomodoroSound(get().settings.soundAlert);

        // Record it as finished; a focus interval also gives its task one tomato
        invoke(IPC.POMODORO.STOP, { id: session.id, endedAt: new Date().toISOString() })
          .then(() => {
            if (session.type === 'work' && session.taskId) {
              return useTaskStore.getState().loadTasks();
            }
          })
          .catch(() => {});

        const { settings, sessionCount } = get();
        let nextType: PomodoroType = 'work';
        let nextCount = sessionCount;

        if (session.type === 'work') {
          nextCount = sessionCount + 1;
          if (nextCount >= settings.sessionsBeforeLongBreak) {
            nextType = 'long_break';
            nextCount = 0;
          } else {
            nextType = 'short_break';
          }
        } else {
          nextType = 'work';
        }

        set({ sessionCount: nextCount });

        if (settings.autoStart) {
          get().startSession(
            session.taskId,
            nextType,
            session.taskTitle,
            session.sourceView
          );
        } else {
          // Prepare next session in paused state
          const readySession: ActivePomodoroSession = {
            id: `${READY}${Date.now()}`,
            taskId: session.taskId,
            type: nextType,
            durationSeconds: lengthOf(nextType, settings),
            elapsedSeconds: 0,
            isPaused: true,
            taskTitle: session.taskTitle,
            sourceView: session.sourceView,
          };
          set({ activeSession: readySession });
          syncToMain(readySession);
        }
      } else {
        const updated = { ...session, elapsedSeconds: nextElapsed };
        set({ activeSession: updated });
        syncToMain(updated);
      }
    },

    linkTask: (taskId: string | null) => {
      const session = get().activeSession;
      if (session) {
        const title = taskId ? useTaskStore.getState().tasksById[taskId]?.title ?? null : null;
        const updated = { ...session, taskId, taskTitle: title };
        set({ activeSession: updated });
        syncToMain(updated);
      }
    },

    updateSettings: (newSettings: Partial<PomodoroSettings>) => {
      const settings = { ...get().settings, ...newSettings };
      set({ settings });
      applyToReady(settings);

      for (const name of Object.keys(newSettings) as (keyof PomodoroSettings)[]) {
        if (name === 'dndEnabled') continue;
        invoke(IPC.SETTINGS.SET, { key: SETTING_KEYS[name], value: settings[name] }).catch(() => {});
      }
    },

    loadSettings: async () => {
      let saved: Record<string, unknown> | undefined;
      try {
        saved = await invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL);
      } catch {
        return; // Keep what is there
      }
      if (!saved) return;

      const settings = { ...get().settings };
      for (const name of NUMBERS) {
        const value = Number(saved[SETTING_KEYS[name]]);
        if (Number.isInteger(value) && value > 0) settings[name] = value;
      }
      const autoStart = saved[SETTING_KEYS.autoStart];
      if (typeof autoStart === 'boolean') settings.autoStart = autoStart;
      const sound = SOUND_NAMES.find((s) => s === saved[SETTING_KEYS.soundAlert]);
      if (sound) settings.soundAlert = sound;

      set({ settings });
      applyToReady(settings);
    },

    toggleFocusMode: (enabled?: boolean) => {
      set((state) => ({
        isFocusMode: enabled !== undefined ? enabled : !state.isFocusMode,
      }));
    },

    toggleMiniWindow: async () => {
      const isOpen = get().isMiniWindowOpen;
      if (isOpen) {
        await invoke(IPC.POMODORO.HIDE_MINI_WINDOW);
        set({ isMiniWindowOpen: false });
      } else {
        await invoke(IPC.POMODORO.SHOW_MINI_WINDOW);
        set({ isMiniWindowOpen: true });
      }
    },
  };
});

// The saved settings, once at startup
if (typeof window !== 'undefined') {
  usePomodoroStore.getState().loadSettings();
}

export default usePomodoroStore;

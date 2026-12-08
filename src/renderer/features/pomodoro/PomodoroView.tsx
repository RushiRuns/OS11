import React, { useState, useEffect } from 'react';
import { DndContext, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { usePomodoroStore } from '../../stores/pomodoroStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { playPomodoroSound } from '../../utils/audio.js';
import { invoke } from '../../services/ipc.js';
import { IPC } from '../../../shared/ipc-channels.js';
import type { PomodoroStats, PomodoroSound, PomodoroType } from '../../../shared/types/index.js';
import { Popover } from '../../components/Popover/Popover.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { Tomato } from './Tomato.js';
import { TaskPicker } from './TaskPicker.js';
import styles from './PomodoroView.module.css';

const KIND: Record<PomodoroType, string> = {
  work: 'Focus',
  short_break: 'Short break',
  long_break: 'Long break',
};

const minutes = (values: number[]) => values.map((v) => ({ value: v, label: `${v} minutes` }));

/** A length set on the phone may not be one of these: show it too. */
const including = (options: { value: number; label: string }[], value: number, label: string) =>
  options.some((o) => o.value === value)
    ? options
    : [...options, { value, label }].sort((a, b) => a.value - b.value);

const FOCUS_LENGTHS = minutes([15, 20, 25, 30, 45, 50, 60]);
const SHORT_BREAKS = minutes([3, 5, 10]);
const LONG_BREAKS = minutes([10, 15, 20, 30]);
const CYCLE_LENGTHS = [2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }));
const SOUNDS: { value: PomodoroSound; label: string }[] = [
  { value: 'chime', label: 'Chime' },
  { value: 'bell', label: 'Bell' },
  { value: 'digital', label: 'Digital' },
  { value: 'calm', label: 'Calm' },
  { value: 'none', label: 'No sound' },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function ToolIcon({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

interface ChoiceProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: ChoiceProps<T>): React.ReactElement {
  return (
    <span className={styles.choice}>
      <select
        className={styles.select}
        aria-label={label}
        value={value}
        onChange={(e) => {
          const picked = options.find((o) => String(o.value) === e.target.value);
          if (picked) onChange(picked.value);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ProjectMenuIcon name="down" />
    </span>
  );
}

function TimerSettings(): React.ReactElement {
  const { settings, updateSettings } = usePomodoroStore();

  return (
    <>
      <p className={styles.settingsHeading}>Timer settings</p>
      <div className={styles.settingsRow}>
        <span>Focus</span>
        <Choice
          label="Focus"
          value={settings.workMinutes}
          options={including(FOCUS_LENGTHS, settings.workMinutes, `${settings.workMinutes} minutes`)}
          onChange={(workMinutes) => updateSettings({ workMinutes })}
        />
      </div>
      <div className={styles.settingsRow}>
        <span>Short break</span>
        <Choice
          label="Short break"
          value={settings.breakMinutes}
          options={including(SHORT_BREAKS, settings.breakMinutes, `${settings.breakMinutes} minutes`)}
          onChange={(breakMinutes) => updateSettings({ breakMinutes })}
        />
      </div>
      <div className={styles.settingsRow}>
        <span>Long break</span>
        <Choice
          label="Long break"
          value={settings.longBreakMinutes}
          options={including(LONG_BREAKS, settings.longBreakMinutes, `${settings.longBreakMinutes} minutes`)}
          onChange={(longBreakMinutes) => updateSettings({ longBreakMinutes })}
        />
      </div>
      <div className={styles.settingsRow}>
        <span>Intervals before a long break</span>
        <Choice
          label="Intervals before a long break"
          value={settings.sessionsBeforeLongBreak}
          options={including(
            CYCLE_LENGTHS,
            settings.sessionsBeforeLongBreak,
            String(settings.sessionsBeforeLongBreak)
          )}
          onChange={(sessionsBeforeLongBreak) => updateSettings({ sessionsBeforeLongBreak })}
        />
      </div>
      <div className={styles.settingsRow}>
        <span>Sound</span>
        <span className={styles.soundControls}>
          <Choice
            label="Sound"
            value={settings.soundAlert}
            options={SOUNDS}
            onChange={(soundAlert) => updateSettings({ soundAlert })}
          />
          <button
            type="button"
            className={styles.playSound}
            onClick={() => playPomodoroSound(settings.soundAlert)}
            aria-label="Play the sound"
            title="Play the sound"
          >
            <ProjectMenuIcon name="play" />
          </button>
        </span>
      </div>
      <label className={styles.settingsRow}>
        <span>Start breaks and focus automatically</span>
        <input
          type="checkbox"
          role="switch"
          className={styles.switch}
          checked={settings.autoStart}
          onChange={(e) => updateSettings({ autoStart: e.target.checked })}
        />
      </label>
    </>
  );
}

/** The whole timer takes a dropped task. */
function DropZone({
  onDropTask,
  children,
}: {
  onDropTask: (taskId: string) => void;
  children: React.ReactNode;
}): React.ReactElement {
  const { isOver, setNodeRef } = useDroppable({ id: 'pomodoro-card-drop' });

  // Native HTML5 drag and drop as well
  const handleNativeDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (taskId && useTaskStore.getState().tasksById[taskId]) {
      onDropTask(taskId);
    }
  };

  const handleNativeDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'link';
  };

  return (
    <div
      ref={setNodeRef}
      className={`${styles.timer} ${isOver ? styles.timerOver : ''}`}
      onDrop={handleNativeDrop}
      onDragOver={handleNativeDragOver}
    >
      {children}
    </div>
  );
}

export function PomodoroView(): React.ReactElement {
  const {
    activeSession,
    sessionCount,
    settings,
    isFocusMode,
    isMiniWindowOpen,
    startSession,
    pauseSession,
    resumeSession,
    skipSession,
    resetTimer,
    linkTask,
    toggleFocusMode,
    toggleMiniWindow,
  } = usePomodoroStore();
  const tasksById = useTaskStore((state) => state.tasksById);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  // The task chosen before a timer exists to hold it
  const [chosenTaskId, setChosenTaskId] = useState<string | null>(null);
  const [stats, setStats] = useState<PomodoroStats>({
    totalSessions: 0,
    totalMinutes: 0,
    sessionsByDay: {},
    completed_count: 0,
    total_seconds: 0,
  });

  const loadStats = async () => {
    try {
      const data = await invoke<PomodoroStats>(IPC.POMODORO.GET_TODAY_STATS);
      if (data) {
        setStats(data);
      }
    } catch {
      // Best effort fallback
    }
  };

  useEffect(() => {
    loadStats();
  }, [activeSession?.id]);

  // The phone may have changed them since the app started
  useEffect(() => {
    usePomodoroStore.getState().loadSettings();
  }, []);

  const chosen = chosenTaskId ? tasksById[chosenTaskId] : undefined;
  const openChoice = chosen && !chosen.completed_at && !chosen.is_trashed ? chosen.id : null;
  const taskId = activeSession ? activeSession.taskId : openChoice;
  const taskTitle = taskId
    ? (tasksById[taskId]?.title ?? activeSession?.taskTitle ?? null)
    : null;

  const chooseTask = (id: string | null) => {
    setChosenTaskId(id);
    linkTask(id);
  };

  const handleDndDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && over.id === 'pomodoro-card-drop') {
      chooseTask(String(active.id));
    }
  };

  // Time left, and how much of the tomato it has filled
  const type = activeSession?.type ?? 'work';
  const duration = activeSession ? activeSession.durationSeconds : settings.workMinutes * 60;
  const elapsed = activeSession ? activeSession.elapsedSeconds : 0;
  const remaining = Math.max(0, duration - elapsed);
  const time = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  const share = duration > 0 ? elapsed / duration : 0;
  const isRunning = activeSession !== null && !activeSession.isPaused;

  // Where this interval stands in the cycle
  const length = settings.sessionsBeforeLongBreak;
  const done =
    type === 'long_break' ? length : Math.min(sessionCount, type === 'work' ? length - 1 : length);
  const cycleText =
    type === 'work'
      ? `Interval ${done + 1} of ${length} · ${done + 1 >= length ? 'long' : 'short'} break next`
      : type === 'short_break'
        ? `Interval ${done} of ${length} done · focus next`
        : `All ${length} intervals done · focus next`;

  const intervalsToday = stats.completed_count ?? stats.totalSessions;
  const minutesToday = stats.totalMinutes ?? Math.round((stats.total_seconds ?? 0) / 60);

  return (
    <DndContext onDragEnd={handleDndDragEnd}>
      <div className={styles.page}>
        <header className={styles.header}>
          <div className={styles.titleColumn}>
            <h1 className={styles.title}>Pomodoro</h1>
            <p className={styles.subtitle}>
              {plural(intervalsToday, 'interval')} · {plural(minutesToday, 'minute')} of focus today
            </p>
          </div>

          <div className={styles.tools}>
            <button
              type="button"
              className={`${styles.tool} ${isFocusMode ? styles.toolOn : ''}`}
              onClick={() => toggleFocusMode()}
              aria-label="Focus mode"
              aria-pressed={isFocusMode}
              title="Focus mode (Ctrl+Shift+F)"
            >
              <ToolIcon>
                <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
                <circle cx="12" cy="12" r="3" />
              </ToolIcon>
            </button>

            <button
              type="button"
              className={`${styles.tool} ${isMiniWindowOpen ? styles.toolOn : ''}`}
              onClick={() => toggleMiniWindow()}
              aria-label="Mini window"
              aria-pressed={isMiniWindowOpen}
              title="Mini window"
            >
              <ToolIcon>
                <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
                <rect x="12" y="12" width="5" height="4" rx="1" />
              </ToolIcon>
            </button>

            <Popover
              open={isSettingsOpen}
              onOpenChange={setIsSettingsOpen}
              align="end"
              sideOffset={16}
              showArrow={false}
              className={styles.settingsPanel}
              trigger={
                <button
                  type="button"
                  className={`${styles.tool} ${isSettingsOpen ? styles.toolOn : ''}`}
                  aria-label="Timer settings"
                  title="Timer settings"
                >
                  <ToolIcon>
                    <path d="M6 4v8M6 16v4M12 4v3M12 11v9M18 4v10M18 18v2M3.5 12h5M9.5 11h5M15.5 14h5" />
                  </ToolIcon>
                </button>
              }
            >
              <TimerSettings />
            </Popover>
          </div>
        </header>

        <DropZone onDropTask={chooseTask}>
          <p className={styles.kind}>{KIND[type]}</p>
          <Tomato share={share} className={styles.tomatoLarge} />
          <div className={styles.time} role="timer">
            {time}
          </div>

          <div className={styles.cycle}>
            <span className={styles.cycleMarks}>
              {Array.from({ length }, (_, i) => {
                const current = type === 'work' && i === done;
                return (
                  <Tomato
                    key={i}
                    share={i < done ? 1 : current ? share : 0}
                    faded={i >= done && !(current && share > 0)}
                    className={styles.tomatoSmall}
                  />
                );
              })}
            </span>
            <span className={styles.cycleText}>{cycleText}</span>
          </div>

          <TaskPicker taskId={taskId} title={taskTitle} onChoose={chooseTask} />

          <div className={styles.controls}>
            {!activeSession ? (
              <button
                type="button"
                className={styles.mainButton}
                onClick={() => startSession(taskId, 'work')}
              >
                <ProjectMenuIcon name="play" />
                Start focus
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.mainButton}
                  onClick={isRunning ? pauseSession : resumeSession}
                >
                  <ProjectMenuIcon name={isRunning ? 'pause' : 'play'} />
                  {isRunning ? 'Pause' : 'Resume'}
                </button>
                <button type="button" className={styles.quietButton} onClick={skipSession}>
                  Skip
                </button>
                <button type="button" className={styles.quietButton} onClick={resetTimer}>
                  Reset
                </button>
              </>
            )}
          </div>
        </DropZone>
      </div>
    </DndContext>
  );
}

export default PomodoroView;

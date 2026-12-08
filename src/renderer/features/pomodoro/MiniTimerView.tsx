import React, { useState, useEffect } from 'react';
import { IPC } from '../../../shared/ipc-channels.js';
import type { ActivePomodoroSession } from '../../../shared/types/index.js';
import { invoke, ipc } from '../../services/ipc.js';
import { Tomato } from './Tomato.js';
import styles from './MiniTimerView.module.css';
import tomatoStyles from './PomodoroView.module.css';

export function MiniTimerView(): React.ReactElement {
  const [session, setSession] = useState<ActivePomodoroSession | null>(null);
  const [timeText, setTimeText] = useState<string>('25:00');
  const [taskTitle, setTaskTitle] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const unsub = ipc.on(
      'pomodoro:state-update',
      (_event, payload: unknown) => {
        const data = payload as {
          activeSession: ActivePomodoroSession | null;
          timeText: string | null;
          taskTitle?: string | null;
          sourceView?: string | null;
        };
        if (data) {
          setSession(data.activeSession);
          if (data.timeText) {
            setTimeText(data.timeText);
          } else if (!data.activeSession) {
            setTimeText('25:00');
          }
          if (data.taskTitle !== undefined) {
            setTaskTitle(data.taskTitle);
          } else if (data.activeSession?.taskTitle !== undefined) {
            setTaskTitle(data.activeSession.taskTitle);
          } else if (!data.activeSession) {
            setTaskTitle(null);
          }
        }
      }
    );

    return () => {
      unsub?.();
    };
  }, []);

  // The main process watches the pointer: a window that can be dragged does not hear it
  useEffect(() => {
    const unsub = ipc.on(IPC.POMODORO.MINI_HOVER, (_event, over: unknown) => {
      setIsOpen(Boolean(over));
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleAction = async (action: 'pause' | 'resume' | 'skip' | 'reset' | 'complete') => {
    try {
      if (action === 'reset') {
        setTimeText('25:00');
        setSession(null);
        setTaskTitle(null);
      }
      await invoke(IPC.POMODORO.ACTION, action);
    } catch {
      // Ignore
    }
  };

  const isPaused = session?.isPaused ?? false;
  const sessionType = session?.type ?? 'work';
  const typeLabel =
    sessionType === 'work' ? 'Focus' : sessionType === 'short_break' ? 'Short Break' : 'Long Break';
  const share = session ? Math.min(1, session.elapsedSeconds / session.durationSeconds) : 0;
  const isResting = isPaused || !session;
  const playLabel = isResting ? 'Resume' : 'Pause';

  return (
    <div className={`${styles.container} ${isOpen ? styles.open : ''}`} aria-label={typeLabel}>
      <div className={`${styles.timeRow} ${isResting ? styles.resting : ''}`}>
        {sessionType === 'work' ? (
          <Tomato
            share={share}
            faded={isResting}
            className={`${tomatoStyles.tomatoSmall} ${styles.mark}`}
          />
        ) : (
          <svg
            className={styles.mark}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 2v2M10 2v2M14 2v2" />
          </svg>
        )}
        <span className={styles.timeText}>{timeText}</span>
        <button
          type="button"
          className={styles.playBtn}
          onClick={() => handleAction(isPaused ? 'resume' : 'pause')}
          disabled={!session}
          title={playLabel}
          aria-label={playLabel}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={isResting ? 'M8 5v14l11-7z' : 'M9 5v14M15 5v14'} />
          </svg>
        </button>
      </div>

      <div className={styles.taskRow}>
        {taskTitle ? (
          <span className={styles.taskTitle} title={taskTitle}>
            {taskTitle}
          </span>
        ) : (
          <span className={styles.taskTitle}>No task linked</span>
        )}
        <button
          type="button"
          className={styles.smallBtn}
          onClick={() => handleAction('skip')}
          disabled={!session}
          title="Skip"
          aria-label="Skip"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 5v14l10-7zM19 5v14" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.smallBtn}
          onClick={() => handleAction('complete')}
          disabled={!session}
          title="Complete Task"
          aria-label="Complete Task"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 12 5 5 9-11" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.smallBtn}
          onClick={() => handleAction('reset')}
          title="Close / Reset"
          aria-label="Close"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export default MiniTimerView;

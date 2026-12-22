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
  // It comes up as the card, with the task and its buttons; the tomato makes it a pill and back
  const [isOpen, setIsOpen] = useState(true);
  const [usualMinutes, setUsualMinutes] = useState(25);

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

  // The window is a pill or a card: the main process changes its size and says which it is now
  useEffect(() => {
    const unsub = ipc.on(IPC.POMODORO.MINI_EXPANDED, (_event, expanded: unknown) => {
      setIsOpen(Boolean(expanded));
    });
    invoke<boolean>(IPC.POMODORO.MINI_GET)
      .then((expanded) => setIsOpen(Boolean(expanded)))
      .catch(() => {});
    return () => {
      unsub?.();
    };
  }, []);

  const toggleSize = () => {
    invoke(IPC.POMODORO.MINI_TOGGLE).catch(() => {});
  };

  // With nothing running, show the length a new focus would have
  useEffect(() => {
    if (session) return;
    invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL)
      .then((saved) => {
        const minutes = Number(saved?.pomodoro_work_minutes);
        if (Number.isInteger(minutes) && minutes > 0) setUsualMinutes(minutes);
      })
      .catch(() => {});
  }, [session, isOpen]);

  const startFocus = async () => {
    try {
      await invoke(IPC.POMODORO.ACTION, { action: 'start' });
    } catch {
      // Ignore
    }
  };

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
  const showsPlay = isPaused || !session;
  const playLabel = !session ? 'Start' : isPaused ? 'Resume' : 'Pause';

  return (
    <div className={`${styles.container} ${isOpen ? styles.open : ''}`} aria-label={typeLabel}>
      <div className={`${styles.timeRow} ${isPaused ? styles.resting : ''}`}>
        <button
          type="button"
          className={styles.markBtn}
          onClick={toggleSize}
          title={isOpen ? 'Show only the time' : 'Show the task and buttons'}
          aria-label={isOpen ? 'Show only the time' : 'Show the task and buttons'}
          aria-expanded={isOpen}
        >
          {sessionType === 'work' ? (
            <Tomato
              share={share}
              faded={isPaused}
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
        </button>
        <span className={styles.timeText}>
          {session ? timeText : `${String(usualMinutes).padStart(2, '0')}:00`}
        </span>
        <button
          type="button"
          className={styles.playBtn}
          onClick={() => (session ? handleAction(isPaused ? 'resume' : 'pause') : startFocus())}
          title={playLabel}
          aria-label={playLabel}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={showsPlay ? 'M8 5v14l11-7z' : 'M9 5v14M15 5v14'} />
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
        {session && (
          <>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => handleAction('skip')}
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
              title="Complete Task"
              aria-label="Complete Task"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12 5 5 9-11" />
              </svg>
            </button>
          </>
        )}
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

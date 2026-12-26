import React from 'react';
import { useScheduledTasks, useTaskStore } from '../../stores/taskStore.js';
import { useSchedulerUiStore } from '../../stores/schedulerUiStore.js';
import { formatClock, formatTimeRange } from './scheduler/useSchedulerLayout.js';
import { openRepeatTaskMenu } from '../tasks/RepeatTaskMenu.js';
import styles from './MyDaySchedule.module.css';

/** Opens the scheduler, picks the task's block and brings it into view. */
function showInScheduler(taskId: string): void {
  if (useTaskStore.getState().rightSlotActive !== 'scheduler') {
    useTaskStore.getState().toggleRightSlotPeer('scheduler');
  }
  useSchedulerUiStore.getState().setSelectedBlockId(taskId);
  setTimeout(() => {
    const el = document.querySelector(`[data-task-id="${taskId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      el.classList.add('os11-timeblock-flash');
      setTimeout(() => el.classList.remove('os11-timeblock-flash'), 1200);
    }
  }, 150);
}

/** What is still to do at a set time today, earliest first. Nothing when no task has a time. */
export function MyDaySchedule(): React.ReactElement | null {
  const timed = useScheduledTasks().filter((task) => task.is_completed === 0);
  if (timed.length === 0) return null;

  return (
    <ul className={styles.box} aria-label="Today's schedule">
      {timed.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className={styles.line}
            onClick={() => showInScheduler(task.id)}
            onContextMenu={(event) => openRepeatTaskMenu(event, task)}
            title={`${formatTimeRange(task.scheduled_start_min!, task.scheduled_duration_min!)} · ${task.title}`}
          >
            <span className={styles.time}>{formatClock(task.scheduled_start_min!)}</span>
            <span className={styles.title}>{task.title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

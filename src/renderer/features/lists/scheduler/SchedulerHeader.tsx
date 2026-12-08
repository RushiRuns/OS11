import React from 'react';
import { usePlannedMinutes, useUnplacedCount, useTaskStore } from '../../../stores/taskStore.js';
import styles from './SchedulerPanel.module.css';

export function formatPlannedTime(mins: number): string {
  const h = Math.floor(Math.max(0, mins) / 60);
  const m = Math.max(0, mins) % 60;
  if (h === 0) return `${m} min planned`;
  if (m === 0) return `${h} h planned`;
  return `${h} h ${m} min planned`;
}

export function SchedulerHeader(): React.ReactElement {
  const plannedMinutes = usePlannedMinutes();
  const unplacedCount = useUnplacedCount();

  const handleClose = () => {
    useTaskStore.getState().toggleRightSlotPeer('scheduler');
  };

  return (
    <div className={styles.header}>
      <div className={styles.headerTitleRow}>
        <div className={styles.headerLeft}>
          <h2 className={styles.title}>Today</h2>
          <div className={styles.metaRow}>
            <span>{formatPlannedTime(plannedMinutes)}</span>
            {unplacedCount > 0 ? (
              <span>· {unplacedCount} to place</span>
            ) : plannedMinutes > 0 ? (
              <span className={styles.allPlaced}>· All placed</span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          className={styles.closeButton}
          onClick={handleClose}
          aria-label="Close scheduler"
          title="Close scheduler"
        >
          <svg
            className={styles.closeIcon}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  );
}

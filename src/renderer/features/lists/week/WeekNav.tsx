import React from 'react';
import { rangeLabel } from './weekLayout.js';
import styles from './PlannedWeek.module.css';

export interface WeekNavProps {
  weekStart: string;
  today: string;
  /** Weeks to move by; 0 goes back to this week */
  onStep: (step: -1 | 0 | 1) => void;
}

function Chevron({ d }: { d: string }): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

export function WeekNav({ weekStart, today, onStep }: WeekNavProps): React.ReactElement {
  return (
    <div className={styles.nav}>
      <button
        type="button"
        className={styles.navButton}
        aria-label="Previous week"
        onClick={() => onStep(-1)}
      >
        <Chevron d="m15 18-6-6 6-6" />
      </button>
      <span className={styles.range} aria-live="polite">
        {rangeLabel(weekStart, today)}
      </span>
      <button
        type="button"
        className={styles.navButton}
        aria-label="Next week"
        onClick={() => onStep(1)}
      >
        <Chevron d="m9 18 6-6-6-6" />
      </button>
      <button type="button" className={styles.navButton} onClick={() => onStep(0)}>
        Today
      </button>
    </div>
  );
}

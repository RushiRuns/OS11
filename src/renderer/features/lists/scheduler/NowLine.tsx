import React, { useState, useEffect } from 'react';
import { PIXELS_PER_MINUTE } from './useSchedulerLayout.js';
import styles from './SchedulerPanel.module.css';

export function NowLine(): React.ReactElement {
  const [currentMinutes, setCurrentMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setCurrentMinutes(now.getHours() * 60 + now.getMinutes());
    };

    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, []);

  const top = currentMinutes * PIXELS_PER_MINUTE;
  const hours = Math.floor(currentMinutes / 60) % 12 || 12;
  const label = `${hours}:${String(currentMinutes % 60).padStart(2, '0')}`;

  return (
    <div
      className={styles.nowLineContainer}
      style={{ top: `${top}px` }}
      aria-hidden="true"
    >
      <span className={styles.nowLineLabel}>{label}</span>
      <div className={styles.nowLineDot} />
      <div className={styles.nowLineBar} />
    </div>
  );
}

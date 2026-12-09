import React, { useEffect, useRef, useState } from 'react';
import { formatTime, parseTime, HALF_HOURS } from './timeText.js';
import styles from './TimeField.module.css';

interface TimeListProps {
  /** "HH:MM", or null for no time */
  value: string | null;
  /** Adds "All day" above the times; picking it gives null */
  allowAllDay?: boolean;
  onPick: (time: string | null) => void;
}

/** A line to type any time into, above every half hour. */
export function TimeList({ value, allowAllDay, onPick }: TimeListProps): React.ReactElement {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const typed = parseTime(text);

  useEffect(() => {
    const list = listRef.current;
    // Opens at the chosen time, or at the morning
    const target = list?.querySelector<HTMLElement>(`[data-time="${value ?? '09:00'}"]`);
    if (list && target) list.scrollTop = target.offsetTop - list.clientHeight / 2;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = Array.from(listRef.current?.querySelectorAll('button') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const start = buttons.findIndex((b) => b.dataset.time === (value ?? '09:00'));
    const next = at < 0 ? start : at + (e.key === 'ArrowDown' ? 1 : -1);
    buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
  };

  return (
    <div onKeyDown={handleKeyDown}>
      <input
        type="text"
        className={styles.typeLine}
        placeholder="Type a time"
        aria-label="Type a time"
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          e.stopPropagation();
          if (typed) onPick(typed);
        }}
      />
      {typed && (
        <button type="button" className={styles.time} onClick={() => onPick(typed)}>
          Use {formatTime(typed)}
        </button>
      )}
      <div className={styles.times} ref={listRef}>
        {allowAllDay && (
          <button type="button" className={styles.time} aria-pressed={value === null} onClick={() => onPick(null)}>
            All day
          </button>
        )}
        {HALF_HOURS.map((time) => (
          <button
            key={time}
            type="button"
            data-time={time}
            className={styles.time}
            aria-pressed={value === time}
            onClick={() => onPick(time)}
          >
            {formatTime(time)}
          </button>
        ))}
      </div>
    </div>
  );
}

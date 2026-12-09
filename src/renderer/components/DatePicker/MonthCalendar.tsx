import React, { useEffect, useRef, useState } from 'react';
import { toISODateOnly } from '@shared/utils/date.js';
import styles from './DatePicker.module.css';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface MonthView {
  year: number;
  /** 0 to 11 */
  month: number;
}

/** The month a stored date is in, or this month. */
export function monthOf(date: string | null | undefined): MonthView {
  const d = date ? new Date(date.slice(0, 10) + 'T00:00:00') : new Date();
  return { year: d.getFullYear(), month: d.getMonth() };
}

interface MonthCalendarProps {
  view: MonthView;
  onViewChange: (view: MonthView) => void;
  selected: string | null;
  onPick: (date: string) => void;
}

const ARROW_DAYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** One month. The arrow keys move between days; Tab reaches the grid once. */
export function MonthCalendar({ view, onViewChange, selected, onPick }: MonthCalendarProps): React.ReactElement {
  const { year, month } = view;
  const gridRef = useRef<HTMLDivElement>(null);
  const [focusDate, setFocusDate] = useState<string | null>(null);

  useEffect(() => {
    if (focusDate) gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focusDate}"]`)?.focus();
  }, [focusDate, year, month]);

  const move = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    onViewChange({ year: d.getFullYear(), month: d.getMonth() });
  };

  const first = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.ceil((first + length) / 7) * 7;
  const cells = Array.from({ length: cellCount }, (_, i) => {
    const d = new Date(year, month, i - first + 1);
    return { day: d.getDate(), isCurrentMonth: d.getMonth() === month, date: toISODateOnly(d) };
  });

  const today = toISODateOnly(new Date());
  const inView = (date: string | null) => cells.some((c) => c.isCurrentMonth && c.date === date);
  const tabDate = [focusDate, selected, today].find((date) => inView(date ?? null))
    ?? cells.find((c) => c.isCurrentMonth)!.date;

  const handleKeyDown = (e: React.KeyboardEvent, date: string) => {
    const days = ARROW_DAYS[e.key];
    if (!days) return;
    e.preventDefault();
    e.stopPropagation();
    const next = new Date(date + 'T00:00:00');
    next.setDate(next.getDate() + days);
    onViewChange({ year: next.getFullYear(), month: next.getMonth() });
    setFocusDate(toISODateOnly(next));
  };

  return (
    <>
      <div className={styles.calendarNav}>
        <span className={styles.monthLabel}>
          {MONTHS[month]} {year}
        </span>
        <span className={styles.arrows}>
          <button type="button" className={styles.navArrow} onClick={() => move(-1)} aria-label="Previous month">
            <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button type="button" className={styles.navArrow} onClick={() => move(1)} aria-label="Next month">
            <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </span>
      </div>

      <div className={styles.weekdayGrid}>
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className={styles.daysGrid} ref={gridRef}>
        {cells.map((cell) => {
          const isSelected = cell.date === selected;
          return (
            <button
              key={cell.date}
              type="button"
              data-date={cell.date}
              tabIndex={cell.date === tabDate ? 0 : -1}
              className={`${styles.dayCell} ${!cell.isCurrentMonth ? styles.dayCellOtherMonth : ''} ${
                isSelected ? styles.dayCellSelected : ''
              } ${cell.date === today ? styles.dayCellToday : ''}`}
              aria-pressed={isSelected}
              onClick={() => onPick(cell.date)}
              onKeyDown={(e) => handleKeyDown(e, cell.date)}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </>
  );
}

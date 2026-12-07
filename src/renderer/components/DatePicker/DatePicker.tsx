import React, { useState, useEffect, useRef } from 'react';
import * as chrono from 'chrono-node';
import { BucketChips } from '../../features/tasks/BucketChips.js';
import styles from './DatePicker.module.css';

interface DatePickerProps {
  initialDate?: string | null;
  initialTime?: string | null;
  initialAllDay?: boolean;
  initialBucket?: 'anytime' | 'someday' | null;
  position?: { x: number; y: number };
  onSelect: (date: string | null, time: string | null, allDay: boolean) => void;
  onSelectBucket?: (bucket: 'anytime' | 'someday' | null) => void;
  onClose: () => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function DatePicker({
  initialDate,
  initialTime,
  initialAllDay = true,
  initialBucket,
  position,
  onSelect,
  onSelectBucket,
  onClose,
}: DatePickerProps): React.ReactElement {
  const [nlpInput, setNlpInput] = useState('');
  const [allDay, setAllDay] = useState(initialAllDay);
  const [timeValue, setTimeValue] = useState(initialTime || '09:00:00');

  // Active viewing month/year
  const baseDate = initialDate ? new Date(initialDate + 'T00:00:00') : new Date();
  const [viewYear, setViewYear] = useState(baseDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(baseDate.getMonth()); // 0-11
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(initialDate || null);

  const cardRef = useRef<HTMLDivElement>(null);

  // Close on Escape or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const formatDateStr = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const handleSelectDate = (dateStr: string | null) => {
    setSelectedDateStr(dateStr);
    if (dateStr && onSelectBucket) {
      onSelectBucket(null);
    }
    onSelect(dateStr, allDay ? null : timeValue, allDay);
    onClose();
  };

  const handleBucketSelect = (bucket: 'anytime' | 'someday' | null) => {
    if (onSelectBucket) {
      onSelectBucket(bucket);
      if (bucket) {
        onSelect(null, null, true);
        onClose();
      }
    }
  };

  // Quick options
  const handleToday = () => {
    handleSelectDate(formatDateStr(new Date()));
  };

  const handleTomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    handleSelectDate(formatDateStr(d));
  };

  const handleNextWeek = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    handleSelectDate(formatDateStr(d));
  };

  const handleNoDate = () => {
    handleSelectDate(null);
  };

  // Natural language input parser
  const handleNlpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNlpInput(val);
    if (!val.trim()) return;

    try {
      const parsed = chrono.parseDate(val);
      if (parsed) {
        const dateStr = formatDateStr(parsed);
        setSelectedDateStr(dateStr);
        setViewYear(parsed.getFullYear());
        setViewMonth(parsed.getMonth());
      }
    } catch {
      // Ignore parse errors
    }
  };

  const handleNlpKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedDateStr) {
        handleSelectDate(selectedDateStr);
      }
    }
  };

  // Month navigation
  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Calendar days calculation
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const calendarDays: Array<{ day: number; isCurrentMonth: boolean; dateStr: string }> = [];

  // Previous month trailing days
  for (let i = firstDayOfMonth - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
    const d = new Date(prevY, prevM, day);
    calendarDays.push({ day, isCurrentMonth: false, dateStr: formatDateStr(d) });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(viewYear, viewMonth, d);
    calendarDays.push({ day: d, isCurrentMonth: true, dateStr: formatDateStr(date) });
  }

  // Next month leading days (fill up to 35 or 42 cells)
  const remaining = (7 - (calendarDays.length % 7)) % 7;
  for (let d = 1; d <= remaining; d++) {
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
    const date = new Date(nextY, nextM, d);
    calendarDays.push({ day: d, isCurrentMonth: false, dateStr: formatDateStr(date) });
  }

  const todayStr = formatDateStr(new Date());
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // The pop-up is moved up or left as far as it needs to stay inside the window
  const cardHeight = onSelectBucket ? 450 : 385;
  const cardStyle: React.CSSProperties = position
    ? {
        top: Math.max(8, Math.min(position.y, window.innerHeight - cardHeight)),
        left: Math.min(position.x, window.innerWidth - 272),
      }
    : {
        top: '15%',
        left: 'calc(50% - 132px)',
      };

  return (
    <div className={styles.popoverBackdrop} onClick={onClose}>
      <div
        ref={cardRef}
        className={styles.datePickerCard}
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Choose date"
      >
        {/* NLP Input Bar */}
        <div className={styles.nlpInputRow}>
          <input
            type="text"
            className={styles.nlpInput}
            placeholder="Type a date, like “next Friday”"
            aria-label="Type a date"
            value={nlpInput}
            onChange={handleNlpChange}
            onKeyDown={handleNlpKeyDown}
            autoFocus
          />
        </div>

        {/* Quick Options */}
        <div className={styles.quickOptions}>
          <button type="button" className={styles.quickBtn} onClick={handleToday}>
            Today
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleTomorrow}>
            Tomorrow
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleNextWeek}>
            Next week
          </button>
        </div>

        {/* Month Navigation */}
        <div className={styles.calendarNav}>
          <span className={styles.monthLabel}>
            {monthNames[viewMonth]} {viewYear}
          </span>
          <span className={styles.arrows}>
            <button type="button" className={styles.navArrow} onClick={prevMonth} aria-label="Previous month">
              <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button type="button" className={styles.navArrow} onClick={nextMonth} aria-label="Next month">
              <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </span>
        </div>

        {/* Weekdays */}
        <div className={styles.weekdayGrid}>
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        {/* Days Grid */}
        <div className={styles.daysGrid}>
          {calendarDays.map((cell) => {
            const isSelected = cell.dateStr === selectedDateStr;
            const isToday = cell.dateStr === todayStr;

            return (
              <button
                key={cell.dateStr}
                type="button"
                className={`${styles.dayCell} ${
                  !cell.isCurrentMonth ? styles.dayCellOtherMonth : ''
                } ${isSelected ? styles.dayCellSelected : ''} ${
                  isToday ? styles.dayCellToday : ''
                }`}
                aria-pressed={isSelected}
                onClick={() => handleSelectDate(cell.dateStr)}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {/* Time Selector */}
        <div className={styles.timeSection}>
          <label className={styles.timeToggleLabel}>
            <input
              type="checkbox"
              checked={!allDay}
              onChange={(e) => setAllDay(!e.target.checked)}
            />
            <span>Time</span>
          </label>

          {allDay && <span className={styles.allDay}>All day</span>}

          {!allDay && (
            <select
              className={styles.timeSelect}
              value={timeValue}
              onChange={(e) => setTimeValue(e.target.value)}
            >
              <option value="09:00:00">9:00 AM</option>
              <option value="10:00:00">10:00 AM</option>
              <option value="12:00:00">12:00 PM</option>
              <option value="14:00:00">2:00 PM</option>
              <option value="17:00:00">5:00 PM</option>
              <option value="20:00:00">8:00 PM</option>
            </select>
          )}
        </div>

        {/* Without a day: the two buckets, then no date at all */}
        <div className={styles.lines}>
          {onSelectBucket && (
            <BucketChips currentBucket={initialBucket} onSelectBucket={handleBucketSelect} />
          )}
          <button type="button" className={styles.line} onClick={handleNoDate}>
            <svg className={styles.lineIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18M10 14l4 4M14 14l-4 4" />
            </svg>
            <span>No date</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default DatePicker;

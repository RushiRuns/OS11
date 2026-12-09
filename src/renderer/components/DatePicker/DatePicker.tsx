import React, { useState, useEffect, useRef } from 'react';
import * as chrono from 'chrono-node';
import * as RadixPopover from '@radix-ui/react-popover';
import { toISODateOnly } from '@shared/utils/date.js';
import { getRadixPortalContainer } from '../primitives/portal.js';
import { TimeList } from '../TimeField/TimeList.js';
import { formatTime } from '../TimeField/timeText.js';
import timeStyles from '../TimeField/TimeField.module.css';
import { MonthCalendar, monthOf } from './MonthCalendar.js';
import { BucketChips } from '../../features/tasks/BucketChips.js';
import styles from './DatePicker.module.css';

interface DatePickerProps {
  initialDate?: string | null;
  initialTime?: string | null;
  initialAllDay?: boolean;
  initialBucket?: 'anytime' | 'someday' | null;
  position?: { x: number; y: number };
  /** Left out where the days are already offered, as in a task's menu */
  hideQuickDays?: boolean;
  onSelect: (date: string | null, time: string | null, allDay: boolean) => void;
  onSelectBucket?: (bucket: 'anytime' | 'someday' | null) => void;
  onClose: () => void;
}

export function DatePicker({
  initialDate,
  initialTime,
  initialAllDay = true,
  initialBucket,
  position,
  hideQuickDays,
  onSelect,
  onSelectBucket,
  onClose,
}: DatePickerProps): React.ReactElement {
  const [nlpInput, setNlpInput] = useState('');
  const [allDay, setAllDay] = useState(initialAllDay);
  const [timeValue, setTimeValue] = useState(initialTime || '09:00:00');

  const [isTimeOpen, setIsTimeOpen] = useState(false);

  const [view, setView] = useState(() => monthOf(initialDate));
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(initialDate || null);

  const cardRef = useRef<HTMLDivElement>(null);

  // Close on Escape or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Not when the time list has just taken it
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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

  /** A task that already has a day takes the time at once; otherwise it waits for the day. */
  const handlePickTime = (time: string | null) => {
    setIsTimeOpen(false);
    const nextAllDay = time === null;
    const nextTime = time ? `${time}:00` : timeValue;
    setAllDay(nextAllDay);
    setTimeValue(nextTime);
    const changed = nextAllDay !== initialAllDay || (!nextAllDay && nextTime.slice(0, 5) !== initialTime?.slice(0, 5));
    if (selectedDateStr && changed) {
      onSelect(selectedDateStr, nextAllDay ? null : nextTime, nextAllDay);
      onClose();
    }
  };

  // Quick options
  const handleToday = () => {
    handleSelectDate(toISODateOnly(new Date()));
  };

  const handleTomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    handleSelectDate(toISODateOnly(d));
  };

  const handleNextWeek = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    handleSelectDate(toISODateOnly(d));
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
        const dateStr = toISODateOnly(parsed);
        setSelectedDateStr(dateStr);
        setView(monthOf(dateStr));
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

  // The pop-up is moved up or left as far as it needs to stay inside the window
  const cardHeight = (onSelectBucket ? 450 : 385) - (hideQuickDays ? 32 : 0);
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
        // Keeps the list's own keys (arrows, Enter, Space) away while this is open
        data-state="open"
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
        {!hideQuickDays && (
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
        )}

        <MonthCalendar view={view} onViewChange={setView} selected={selectedDateStr} onPick={handleSelectDate} />

        {/* Time: "All day" or the time, with the list beside it */}
        <div className={styles.timeSection}>
          <RadixPopover.Root open={isTimeOpen} onOpenChange={setIsTimeOpen}>
            <RadixPopover.Trigger asChild>
              <button type="button" className={`${styles.line} ${styles.timeLine}`}>
                <svg className={styles.lineIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>Time</span>
                <span className={styles.timeValue}>{allDay ? 'All day' : formatTime(timeValue)}</span>
                <svg className={styles.lineIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </RadixPopover.Trigger>
            <RadixPopover.Portal container={getRadixPortalContainer()}>
              <RadixPopover.Content
                className={`${timeStyles.popup} ${timeStyles.timePopup}`}
                aria-label="Time"
                side="right"
                align="end"
                sideOffset={10}
                collisionPadding={8}
              >
                <TimeList value={allDay ? null : timeValue.slice(0, 5)} allowAllDay onPick={handlePickTime} />
              </RadixPopover.Content>
            </RadixPopover.Portal>
          </RadixPopover.Root>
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

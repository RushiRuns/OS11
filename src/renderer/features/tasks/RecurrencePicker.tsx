import React, { useState, useMemo, useEffect } from 'react';
import {
  humanReadableRRule,
  buildCustomRRule,
  type BuildCustomRRuleOptions,
} from '../../../shared/utils/recurrence.js';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { TimeField } from '../../components/TimeField/TimeField.js';
import { formatTime } from '../../components/TimeField/timeText.js';
import { SettingSwitch } from '../settings/SettingSwitch.js';
import styles from './RecurrencePicker.module.css';

export interface RecurrencePickerProps {
  isOpen: boolean;
  onClose: () => void;
  currentRule?: string | null;
  currentBasis?: 'fixed' | 'after_completion' | null;
  /** "HH:MM", when the task has a time */
  currentTime?: string | null;
  onSave: (rule: string | null, basis: 'fixed' | 'after_completion' | null, time: string | null) => void;
  onSkipOccurrence?: () => void;
}

const PRESETS = [
  { label: 'Daily', rule: 'RRULE:FREQ=DAILY' },
  { label: 'Weekdays', rule: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: 'Weekly', rule: 'RRULE:FREQ=WEEKLY' },
  { label: 'Monthly', rule: 'RRULE:FREQ=MONTHLY' },
  { label: 'Yearly', rule: 'RRULE:FREQ=YEARLY' },
];

const DAYS_OF_WEEK = [
  { key: 'MO', label: 'M', name: 'Monday' },
  { key: 'TU', label: 'T', name: 'Tuesday' },
  { key: 'WE', label: 'W', name: 'Wednesday' },
  { key: 'TH', label: 'T', name: 'Thursday' },
  { key: 'FR', label: 'F', name: 'Friday' },
  { key: 'SA', label: 'S', name: 'Saturday' },
  { key: 'SU', label: 'S', name: 'Sunday' },
];

const UNITS: { value: BuildCustomRRuleOptions['frequency']; one: string; many: string }[] = [
  { value: 'DAILY', one: 'day', many: 'days' },
  { value: 'WEEKLY', one: 'week', many: 'weeks' },
  { value: 'MONTHLY', one: 'month', many: 'months' },
  { value: 'YEARLY', one: 'year', many: 'years' },
];

/** The phone writes rules without the "RRULE:" in front */
const bare = (rule: string) => rule.replace(/^RRULE:/, '');

export function RecurrencePicker({
  isOpen,
  onClose,
  currentRule,
  currentBasis,
  currentTime,
  onSave,
  onSkipOccurrence,
}: RecurrencePickerProps): React.ReactElement | null {
  const [selectedRule, setSelectedRule] = useState<string>(currentRule ?? PRESETS[0].rule);
  const [isAfterCompletion, setIsAfterCompletion] = useState<boolean>(currentBasis === 'after_completion');
  const [time, setTime] = useState<string | null>(currentTime ?? null);

  // Custom builder state
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [freq, setFreq] = useState<BuildCustomRRuleOptions['frequency']>('WEEKLY');
  const [interval, setInterval] = useState<number>(1);
  const [selectedDays, setSelectedDays] = useState<string[]>(['MO']);

  useEffect(() => {
    if (isOpen) {
      setSelectedRule(currentRule ?? PRESETS[0].rule);
      setIsAfterCompletion(currentBasis === 'after_completion');
      setTime(currentTime ?? null);
      setIsCustomMode(false);
    }
  }, [isOpen, currentRule, currentBasis, currentTime]);

  // Compute live custom rule if in custom mode
  const activeCustomRule = useMemo(() => {
    return buildCustomRRule({
      frequency: freq,
      interval: Math.max(1, interval),
      daysOfWeek: freq === 'WEEKLY' ? selectedDays : undefined,
    });
  }, [freq, interval, selectedDays]);

  const effectiveRule = isCustomMode ? activeCustomRule : selectedRule;
  const isPreset = PRESETS.some((p) => bare(p.rule) === bare(selectedRule));

  const summary = useMemo(() => {
    const text = humanReadableRRule(effectiveRule);
    const sentence = text.charAt(0).toUpperCase() + text.slice(1);
    return time ? `${sentence} at ${formatTime(time)}` : sentence;
  }, [effectiveRule, time]);

  if (!isOpen) return null;

  const handleDayToggle = (day: string) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleSave = () => {
    onSave(effectiveRule, isAfterCompletion ? 'after_completion' : 'fixed', time);
    onClose();
  };

  const handleRemove = () => {
    onSave(null, null, null);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title="Repeat" className={styles.window} bare>
      <div className={styles.head}>
        <span className={styles.title} aria-hidden="true">
          Repeat
        </span>
        <span className={styles.summary} aria-live="polite">
          {summary}
        </span>
      </div>

      <div className={styles.body}>
        <div className={styles.presets} role="group" aria-label="How often">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={styles.choice}
              aria-pressed={!isCustomMode && bare(selectedRule) === bare(p.rule)}
              onClick={() => {
                setSelectedRule(p.rule);
                setIsCustomMode(false);
              }}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            className={styles.choice}
            aria-pressed={isCustomMode || !isPreset}
            onClick={() => setIsCustomMode(true)}
          >
            Custom
          </button>
        </div>

        {isCustomMode && (
          <div className={styles.custom}>
            <div className={styles.every}>
              <span>Every</span>
              <input
                type="number"
                min="1"
                max="99"
                className={styles.input}
                aria-label="How many"
                value={interval}
                onChange={(e) => setInterval(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
              <select
                className={styles.select}
                aria-label="Days, weeks, months or years"
                value={freq}
                onChange={(e) => setFreq(e.target.value as BuildCustomRRuleOptions['frequency'])}
              >
                {UNITS.map((unit) => (
                  <option key={unit.value} value={unit.value}>
                    {interval === 1 ? unit.one : unit.many}
                  </option>
                ))}
              </select>
            </div>

            {freq === 'WEEKLY' && (
              <div className={styles.days}>
                {DAYS_OF_WEEK.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    className={styles.day}
                    aria-label={d.name}
                    aria-pressed={selectedDays.includes(d.key)}
                    onClick={() => handleDayToggle(d.key)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={styles.row}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>Time</span>
            <span className={styles.rowHint}>
              {time
                ? 'The task stays hidden until then, and you get a reminder.'
                : 'Add a time to hide the task until then and get a reminder.'}
            </span>
          </div>
          {time && (
            <button type="button" className={styles.quietButton} onClick={() => setTime(null)}>
              Clear
            </button>
          )}
          <div className={styles.timeBox}>
            <TimeField value={time} label="Repeat time" placeholder="Add time" modal onChange={setTime} />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>Repeat after completion</span>
            <span className={styles.rowHint}>
              {isAfterCompletion
                ? 'The next date counts from the day you finish it.'
                : 'The next date follows the calendar.'}
            </span>
          </div>
          <SettingSwitch
            label="Repeat after completion"
            checked={isAfterCompletion}
            onToggle={() => setIsAfterCompletion((on) => !on)}
          />
        </div>
      </div>

      <div className={styles.footer}>
        {currentRule && (
          <button type="button" className={styles.dangerButton} onClick={handleRemove}>
            Stop repeating
          </button>
        )}
        {currentRule && onSkipOccurrence && (
          <button
            type="button"
            className={styles.quietButton}
            onClick={() => {
              onSkipOccurrence();
              onClose();
            }}
            title="Complete task now without generating next recurring instance"
          >
            Skip occurrence
          </button>
        )}
        <span className={styles.spacer} />
        <button type="button" className={styles.cancelButton} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={styles.saveButton} onClick={handleSave}>
          Save
        </button>
      </div>
    </Dialog>
  );
}

export default RecurrencePicker;

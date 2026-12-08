import React, { useMemo } from 'react';
import { useToday } from '../../hooks/useToday.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { periodChoice, quarterChoices, type PeriodChoice } from './periodChoice.js';
import type { ObjectivePeriodKind } from '@shared/types/index.js';
import styles from './PeriodSelector.module.css';

export interface PeriodSelectorProps {
  startDate: string;
  endDate: string;
  periodKind: ObjectivePeriodKind;
  onChange: (start: string, end: string, kind: ObjectivePeriodKind) => void;
  /** What is wrong with the dates, shown under them */
  error?: string | null;
  className?: string;
}

export const PeriodSelector: React.FC<PeriodSelectorProps> = ({
  startDate,
  endDate,
  periodKind,
  onChange,
  error,
  className = '',
}) => {
  const todayStr = useToday();
  const { current, next } = useMemo(() => quarterChoices(todayStr), [todayStr]);
  const choice = periodChoice(todayStr, startDate, endDate, periodKind);

  const startIsWrong = Boolean(error) && !startDate;
  const endIsWrong = Boolean(error) && !startIsWrong;

  const row = (id: PeriodChoice, label: string, note: string | null, select: () => void) => (
    <button type="button" className={styles.choice} aria-pressed={choice === id} onClick={select}>
      <span className={styles.tick}>{choice === id && <ProjectMenuIcon name="check" />}</span>
      <span className={styles.name}>{label}</span>
      {note && <span className={styles.note}>{note}</span>}
    </button>
  );

  return (
    <div className={`${styles.periodControlWrapper} ${className}`.trim()}>
      <div role="group" aria-label="Period selection">
        {row('this_quarter', 'This quarter', current.label, () =>
          onChange(current.start, current.end, 'quarter')
        )}
        {row('next_quarter', 'Next quarter', next.label, () =>
          onChange(next.start, next.end, 'quarter')
        )}
        {row('custom', 'Custom dates', null, () => onChange(startDate, endDate, 'custom'))}
      </div>

      {choice === 'custom' && (
        <div className={styles.dateRow}>
          <label className={styles.dateField}>
            Starts
            <input
              type="date"
              className={styles.dateInput}
              value={startDate}
              onChange={(e) => onChange(e.target.value, endDate, 'custom')}
              aria-label="Start date"
              aria-invalid={startIsWrong}
            />
          </label>
          <label className={styles.dateField}>
            Ends
            <input
              type="date"
              className={styles.dateInput}
              value={endDate}
              onChange={(e) => onChange(startDate, e.target.value, 'custom')}
              aria-label="End date"
              aria-invalid={endIsWrong}
            />
          </label>
        </div>
      )}

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
    </div>
  );
};

export default PeriodSelector;

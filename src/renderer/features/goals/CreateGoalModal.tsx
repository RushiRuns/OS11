import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { Popover } from '../../components/Popover/Popover.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { currentQuarter, daysInPeriod } from '@shared/utils/okr.js';
import { useToday } from '../../hooks/useToday.js';
import { PeriodSelector } from './PeriodSelector.js';
import { periodChoice, quarterChoices } from './periodChoice.js';
import type { Objective, ObjectivePeriodKind } from '@shared/types/index.js';
import styles from './CreateGoalModal.module.css';

export interface CreateGoalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (objective: Objective) => void;
}

function dateProblem(start: string, end: string): string | null {
  if (!start.trim() || !end.trim()) return 'Both start and end dates are required.';
  if (end < start) return 'End date must be on or after the start date.';
  return null;
}

/** Said only for a period that today is inside */
function daysLeft(today: string, start: string, end: string): string | null {
  if (today < start || today > end) return null;
  const days = daysInPeriod(today, end) - 1;
  if (days === 0) return 'Ends today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

export const CreateGoalModal: React.FC<CreateGoalModalProps> = ({
  open,
  onOpenChange,
  onCreated,
}) => {
  const todayStr = useToday();
  const createObjective = useOkrStore((s) => s.createObjective);

  const [title, setTitle] = useState('');
  const curQ = currentQuarter(todayStr);

  const [startDate, setStartDate] = useState(curQ.start);
  const [endDate, setEndDate] = useState(curQ.end);
  const [periodKind, setPeriodKind] = useState<ObjectivePeriodKind>('quarter');

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      const q = currentQuarter(todayStr);
      setTitle('');
      setStartDate(q.start);
      setEndDate(q.end);
      setPeriodKind('quarter');
      setError(null);
    }
  }, [open, todayStr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Goal title is required.');
      return;
    }

    if (!startDate.trim() || !endDate.trim()) {
      setError('Both start and end dates are required.');
      return;
    }

    if (endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createObjective({
        title: title.trim(),
        period_kind: periodKind,
        period_start: startDate,
        period_end: endDate,
        cadence: 'weekly',
        status: 'active',
      });

      setTitle('');
      onOpenChange(false);
      if (onCreated) {
        onCreated(created);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const datesWrong = dateProblem(startDate, endDate);
  const problem = datesWrong ?? error;
  const choice = periodChoice(todayStr, startDate, endDate, periodKind);
  const quarters = quarterChoices(todayStr);
  const periodText = {
    this_quarter: `This quarter · ${quarters.current.label}`,
    next_quarter: `Next quarter · ${quarters.next.label}`,
    custom: 'Custom dates',
  }[choice];
  const left = datesWrong ? null : daysLeft(todayStr, startDate, endDate);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New goal" bare>
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.head}>
          <span className={styles.tile} aria-hidden="true">
            <ProgressMark progress={0} />
          </span>
          <input
            type="text"
            className={styles.nameInput}
            aria-label="Goal title"
            placeholder="Name the goal"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            autoFocus
          />
        </div>

        <div className={styles.properties}>
          <div className={styles.row}>
            <span className={styles.rowLabel}>
              <ProjectMenuIcon name="calendar" />
              Period
            </span>
            <Popover
              align="start"
              variant="glass"
              className={styles.periodMenu}
              trigger={
                <button type="button" className={styles.value} aria-label={`Period: ${periodText}`}>
                  {periodText}
                  <span className={styles.chevron}>
                    <ProjectMenuIcon name="down" />
                  </span>
                </button>
              }
            >
              <PeriodSelector
                startDate={startDate}
                endDate={endDate}
                periodKind={periodKind}
                error={datesWrong}
                onChange={(newStart, newEnd, newKind) => {
                  setStartDate(newStart);
                  setEndDate(newEnd);
                  setPeriodKind(newKind);
                  setError(null);
                }}
              />
            </Popover>
            {left && <span className={styles.aside}>{left}</span>}
          </div>

          <div className={styles.row}>
            <span className={styles.rowLabel}>
              <ProjectMenuIcon name="repeat" />
              Rhythm
            </span>
            <span className={styles.plain}>Check in weekly</span>
            <span className={styles.aside}>You can change this on the goal</span>
          </div>
        </div>

        <div className={styles.footer}>
          <span
            className={problem ? styles.problem : styles.hint}
            role={error ? 'alert' : undefined}
          >
            {problem ?? 'Enter to create'}
          </span>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.submitBtn}
            disabled={isSubmitting || Boolean(datesWrong)}
          >
            {isSubmitting ? 'Creating...' : 'Create goal'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default CreateGoalModal;

import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { Popover } from '../../components/Popover/Popover.js';
import {
  DropdownMenu,
  type DropdownMenuItemConfig,
} from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { currentQuarter, daysInPeriod } from '@shared/utils/okr.js';
import { useToday } from '../../hooks/useToday.js';
import { PeriodSelector } from './PeriodSelector.js';
import { periodChoice, quarterChoices } from './periodChoice.js';
import type { Objective, ObjectiveCadence, ObjectivePeriodKind } from '@shared/types/index.js';
import styles from './CreateGoalModal.module.css';

export interface CreateGoalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (objective: Objective) => void;
}

const RHYTHMS: { id: ObjectiveCadence; label: string; value: string }[] = [
  { id: 'daily', label: 'Daily', value: 'Check in daily' },
  { id: 'weekly', label: 'Weekly', value: 'Check in weekly' },
  { id: 'biweekly', label: 'Every 2 weeks', value: 'Check in every 2 weeks' },
  { id: 'monthly', label: 'Monthly', value: 'Check in monthly' },
];

const tick = (on: boolean): React.ReactNode => (on ? <ProjectMenuIcon name="check" /> : null);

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
  const areasById = useAreaStore((s) => s.areasById);
  const orderedAreaIds = useAreaStore((s) => s.orderedAreaIds);

  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [cadence, setCadence] = useState<ObjectiveCadence>('weekly');
  const [periodOpen, setPeriodOpen] = useState(false);
  const [showArea, setShowArea] = useState(false);
  const [areaId, setAreaId] = useState<string | null>(null);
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
      setWhy('');
      setCadence('weekly');
      setPeriodOpen(false);
      setShowArea(false);
      setAreaId(null);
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
        cadence,
        status: 'active',
        notes: why.trim() || null,
        area_id: areaId,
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
  // While the period menu is open, it says what is wrong with the dates itself
  const problem = datesWrong ? (periodOpen ? null : datesWrong) : error;
  const choice = periodChoice(todayStr, startDate, endDate, periodKind);
  const quarters = quarterChoices(todayStr);
  const periodText = {
    this_quarter: `This quarter · ${quarters.current.label}`,
    next_quarter: `Next quarter · ${quarters.next.label}`,
    custom: 'Custom dates',
  }[choice];
  const left = datesWrong ? null : daysLeft(todayStr, startDate, endDate);
  const rhythm = RHYTHMS.find((r) => r.id === cadence) ?? RHYTHMS[1];
  const rhythmItems: DropdownMenuItemConfig[] = RHYTHMS.map((r) => ({
    id: r.id,
    label: r.label,
    note: tick(r.id === cadence),
    onClick: () => setCadence(r.id),
  }));
  const areaName = (areaId && areasById[areaId]?.name) || 'No area';
  const areaItems: DropdownMenuItemConfig[] = [
    { id: 'none', label: 'No area', note: tick(!areaId), onClick: () => setAreaId(null) },
    ...orderedAreaIds.map((id) => ({
      id,
      label: areasById[id]?.name ?? id,
      note: tick(id === areaId),
      onClick: () => setAreaId(id),
    })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New goal" bare>
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.head}>
          <span className={styles.tile} aria-hidden="true">
            <ProgressMark progress={0} />
          </span>
          <div className={styles.names}>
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
            <textarea
              className={styles.why}
              aria-label="Why this matters"
              placeholder="Why this matters"
              rows={1}
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              onKeyDown={(e) => {
                // Enter creates, as the footer says; Shift and Enter starts a new line
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </div>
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
              open={periodOpen}
              onOpenChange={setPeriodOpen}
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
            <DropdownMenu
              align="start"
              className={styles.menu}
              items={rhythmItems}
              trigger={
                <button
                  type="button"
                  className={styles.value}
                  aria-label={`Rhythm: ${rhythm.value}`}
                >
                  {rhythm.value}
                  <span className={styles.chevron}>
                    <ProjectMenuIcon name="down" />
                  </span>
                </button>
              }
            />
          </div>

          {orderedAreaIds.length > 0 && showArea && (
            <div className={styles.row}>
              <span className={styles.rowLabel}>
                <ProjectMenuIcon name="area" />
                Area
              </span>
              <DropdownMenu
                align="start"
                className={styles.menu}
                items={areaItems}
                trigger={
                  <button type="button" className={styles.value} aria-label={`Area: ${areaName}`}>
                    {areaName}
                    <span className={styles.chevron}>
                      <ProjectMenuIcon name="down" />
                    </span>
                  </button>
                }
              />
            </div>
          )}

          {orderedAreaIds.length > 0 && !showArea && (
            <button type="button" className={styles.addProperty} onClick={() => setShowArea(true)}>
              <ProjectMenuIcon name="plus" />
              Add property
            </button>
          )}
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

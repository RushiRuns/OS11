import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import { formatDueLabel } from '../tasks/due-label.js';
import type { Objective, KeyResult, KeyResultStatus, CheckInEntryPayload } from '@shared/types/index.js';
import styles from './CheckInSheet.module.css';

export interface CheckInSheetProps {
  objective: Objective;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-09" as "Wed, 9 Dec" */
export function checkInDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${WEEKDAYS[new Date(year, month - 1, day).getDay()]}, ${day} ${MONTHS[month - 1]}`;
}

/** One more or one less, without the long tail that adding decimals can leave */
export function stepValue(value: number, by: number): number {
  return Math.round((value + by) * 1000) / 1000;
}

interface FormKRState {
  value: number;
  status: KeyResultStatus;
  note: string;
}

const STATUSES: { id: KeyResultStatus; label: string; fill: string }[] = [
  { id: 'on_track', label: 'On track', fill: styles.fillOnTrack },
  { id: 'at_risk', label: 'At risk', fill: styles.fillAtRisk },
  { id: 'off_track', label: 'Off track', fill: styles.fillOffTrack },
];

/** "today" and "yesterday" read better without a capital in the middle of a line */
function dayText(date: string): string {
  const label = formatDueLabel(date)?.label ?? date;
  return label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label;
}

export const CheckInSheet: React.FC<CheckInSheetProps> = ({
  objective,
  open,
  onOpenChange,
}) => {
  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const keyResultsById = useOkrStore((s) => s.keyResultsById);
  const checkInsByKeyResultId = useOkrStore((s) => s.checkInsByKeyResultId);
  const recordCheckIns = useOkrStore((s) => s.recordCheckIns);

  const keyResults: KeyResult[] = Object.values(keyResultsById)
    .filter((kr) => kr.objective_id === objective.id)
    .sort((a, b) => {
      // Stale key results first (older checked_in_on first)
      const aCheckIns = checkInsByKeyResultId[a.id] || [];
      const bCheckIns = checkInsByKeyResultId[b.id] || [];
      const aLatest = aCheckIns[0]?.checked_in_on || '';
      const bLatest = bCheckIns[0]?.checked_in_on || '';
      return aLatest.localeCompare(bLatest);
    });

  const [formState, setFormState] = useState<Record<string, FormKRState>>({});
  const [notesRevealed, setNotesRevealed] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      const initial: Record<string, FormKRState> = {};
      const initialNotes: Record<string, boolean> = {};
      for (const kr of keyResults) {
        const lastCheckIn = (checkInsByKeyResultId[kr.id] || [])[0];
        const status = lastCheckIn?.status ?? kr.status ?? 'on_track';
        initial[kr.id] = {
          value: kr.current_value,
          status,
          note: '',
        };
        if (status === 'at_risk' || status === 'off_track') {
          initialNotes[kr.id] = true;
        }
      }
      setFormState(initial);
      setNotesRevealed(initialNotes);
    }
  }, [open, keyResultsById]);

  const handleChange = (krId: string, updates: Partial<FormKRState>) => {
    setFormState((prev) => ({
      ...prev,
      [krId]: {
        ...prev[krId],
        ...updates,
      },
    }));
    if (updates.status === 'at_risk' || updates.status === 'off_track') {
      setNotesRevealed((prev) => ({ ...prev, [krId]: true }));
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    const entries: CheckInEntryPayload[] = keyResults.map((kr) => {
      const state = formState[kr.id] || {
        value: kr.current_value,
        status: kr.status || 'on_track',
        note: '',
      };
      return {
        keyResultId: kr.id,
        value: Number(state.value),
        status: state.status,
        note: state.note.trim() ? state.note.trim() : null,
      };
    });

    setIsSubmitting(true);
    try {
      await recordCheckIns(entries, todayStr);
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Keyboard shortcut Ctrl/Cmd + Enter to save
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };


  /** The grey line under a key result's name */
  const aboutText = (kr: KeyResult) => {
    if (kr.kind === 'habit') {
      const weekCount = metrics.habitStatsMap.get(kr.id)?.weekCount ?? 0;
      return `${weekCount} of ${kr.target_value} this week`;
    }
    const last = (checkInsByKeyResultId[kr.id] || [])[0];
    if (!last) return 'No check-in yet';
    if (kr.kind === 'work') return `Last check-in: ${dayText(last.checked_in_on)}`;
    const unit = kr.unit ? ` ${kr.unit}` : '';
    return `Last: ${last.value}${unit}, ${dayText(last.checked_in_on)}`;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Check in"
      className={styles.window}
      bare
    >
      <form className={styles.form} onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
        <div className={styles.head}>
          <p className={styles.heading} aria-hidden="true">
            Check in
          </p>
          <p className={styles.about}>
            {objective.title} · {checkInDay(todayStr)}
          </p>
        </div>

        <div className={styles.list}>
          <div className={styles.columns} aria-hidden="true">
            <span>Key result</span>
            <span className={styles.centred}>Now</span>
            {STATUSES.map((option) => (
              <span key={option.id} className={styles.centred}>
                {option.label}
              </span>
            ))}
          </div>

          {keyResults.map((kr, idx) => {
            const state = formState[kr.id] || {
              value: kr.current_value,
              status: kr.status || 'on_track',
              note: '',
            };
            const isNoteVisible =
              notesRevealed[kr.id] ||
              state.status === 'at_risk' ||
              state.status === 'off_track' ||
              Boolean(state.note.trim());
            const noteClass = state.note.trim()
              ? styles.noteFilled
              : isNoteVisible
                ? styles.noteOpen
                : '';

            return (
              <div key={kr.id} className={styles.item}>
                <div className={styles.line}>
                  <div className={styles.name}>
                    <span className={styles.title}>{kr.title}</span>
                    <span className={styles.last}>{aboutText(kr)}</span>
                  </div>

                  <div className={styles.now}>
                    {kr.kind === 'metric' ? (
                      <>
                        <span className={styles.stepper}>
                          <button
                            type="button"
                            className={styles.stepBtn}
                            aria-label={`One less: ${kr.title}`}
                            onClick={() => handleChange(kr.id, { value: stepValue(state.value, -1) })}
                          >
                            <ProjectMenuIcon name="minus" />
                          </button>
                          <input
                            type="number"
                            className={styles.numberInput}
                            aria-label={`Value now: ${kr.title}`}
                            value={state.value}
                            onChange={(e) => handleChange(kr.id, { value: Number(e.target.value) })}
                            autoFocus={idx === 0}
                          />
                          <button
                            type="button"
                            className={styles.stepBtn}
                            aria-label={`One more: ${kr.title}`}
                            onClick={() => handleChange(kr.id, { value: stepValue(state.value, 1) })}
                          >
                            <ProjectMenuIcon name="plus" />
                          </button>
                        </span>
                        {kr.unit && <span className={styles.unit}>{kr.unit}</span>}
                      </>
                    ) : (
                      <span className={styles.percent}>
                        {metrics.krProgressMap.get(kr.id) ?? 0}%
                      </span>
                    )}
                  </div>

                  <div
                    className={styles.statuses}
                    role="radiogroup"
                    aria-label={`Health of ${kr.title}`}
                  >
                    {STATUSES.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={state.status === option.id}
                        aria-label={option.label}
                        title={option.label}
                        className={styles.statusBtn}
                        onClick={() => handleChange(kr.id, { status: option.id })}
                      >
                        <span
                          className={`${styles.radio} ${state.status === option.id ? option.fill : ''}`}
                        />
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className={`${styles.noteBtn} ${noteClass}`}
                    aria-label={`Add note: ${kr.title}`}
                    aria-expanded={isNoteVisible}
                    title="Add note"
                    onClick={() => setNotesRevealed((prev) => ({ ...prev, [kr.id]: true }))}
                  >
                    <ProjectMenuIcon name="note" />
                  </button>
                </div>

                {isNoteVisible && (
                  <textarea
                    rows={1}
                    className={styles.noteInput}
                    aria-label={`Note: ${kr.title}`}
                    placeholder={
                      state.status !== 'on_track'
                        ? 'What is putting this at risk or off track?'
                        : 'Add note...'
                    }
                    value={state.note}
                    onChange={(e) => handleChange(kr.id, { note: e.target.value })}
                    autoFocus={state.status === 'at_risk' || state.status === 'off_track'}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className={styles.footer}>
          <span className={styles.hint}>Ctrl + Enter to save</span>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save check-in'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default CheckInSheet;

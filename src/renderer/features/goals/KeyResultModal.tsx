import React, { useState, useEffect, useRef } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { Popover } from '../../components/Popover/Popover.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { useOkrStore } from '../../stores/okrStore.js';
import type { KeyResult, KeyResultKind } from '@shared/types/index.js';
import styles from './KeyResultModal.module.css';

const MEASURES: { id: KeyResultKind; label: string; about: string }[] = [
  { id: 'metric', label: 'A number', about: 'Moves from a start value to a target' },
  { id: 'work', label: 'Work I complete', about: 'Counts the projects and tasks you link' },
  { id: 'habit', label: 'A habit', about: 'Days a week that you do it' },
];

export interface KeyResultModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  objectiveId: string;
  initialKeyResult?: KeyResult;
  /** How far an edited key result is, for the square mark */
  progress?: number;
  onSave: (payload: {
    objective_id: string;
    title: string;
    kind: KeyResultKind;
    unit?: string | null;
    start_value?: number;
    target_value?: number;
    resetHistory?: boolean;
  }) => Promise<void>;
}

export const KeyResultModal: React.FC<KeyResultModalProps> = ({
  open,
  onOpenChange,
  objectiveId,
  initialKeyResult,
  progress = 0,
  onSave,
}) => {
  const isEditing = Boolean(initialKeyResult);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const goalTitle = useOkrStore((s) => s.objectivesById[objectiveId]?.title ?? '');
  const [measuresOpen, setMeasuresOpen] = useState(false);

  const [kind, setKind] = useState<KeyResultKind>(initialKeyResult?.kind ?? 'metric');
  const [title, setTitle] = useState(initialKeyResult?.title ?? '');
  const [unit, setUnit] = useState(initialKeyResult?.unit ?? '');
  const [startValue, setStartValue] = useState<number>(initialKeyResult?.start_value ?? 0);
  const [targetValue, setTargetValue] = useState<number>(
    initialKeyResult?.target_value ?? (initialKeyResult?.kind === 'habit' ? 3 : 100)
  );
  const [resetHistory, setResetHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setKind(initialKeyResult?.kind ?? 'metric');
      setTitle(initialKeyResult?.title ?? '');
      setUnit(initialKeyResult?.unit ?? '');
      setStartValue(initialKeyResult?.start_value ?? 0);
      setTargetValue(
        initialKeyResult?.target_value ?? (initialKeyResult?.kind === 'habit' ? 3 : 100)
      );
      setResetHistory(false);
      setError(null);
      setIsSaving(false);

      // Focus title input on open
      setTimeout(() => {
        const input = titleInputRef.current;
        input?.focus();
        // The window selects the whole name when it opens; put the cursor after it instead
        input?.setSelectionRange(input.value.length, input.value.length);
      }, 50);
    }
  }, [open, initialKeyResult]);

  const handleKindChange = (newKind: KeyResultKind) => {
    setKind(newKind);
    setError(null);
    if (newKind === 'habit') {
      setTargetValue(3);
    } else if (newKind === 'metric') {
      setTargetValue(100);
    } else {
      setTargetValue(0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Key result title is required.');
      return;
    }

    if (kind === 'metric') {
      if (startValue === targetValue) {
        setError('Target value must be different from start value.');
        return;
      }
    } else if (kind === 'habit') {
      if (targetValue < 1 || targetValue > 7) {
        setError('Habit frequency must be between 1 and 7 days per week.');
        return;
      }
    }

    setIsSaving(true);
    try {
      await onSave({
        objective_id: objectiveId,
        title: trimmedTitle,
        kind,
        unit: kind === 'metric' && unit.trim() ? unit.trim() : null,
        start_value: kind === 'metric' ? Number(startValue) : 0,
        target_value: kind === 'metric' || kind === 'habit' ? Number(targetValue) : 0,
        resetHistory,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const numbersMatch = kind === 'metric' && startValue === targetValue;
  const daysWrong =
    kind === 'habit' && !(Number.isInteger(targetValue) && targetValue >= 1 && targetValue <= 7);
  const direction = numbersMatch
    ? 'Start and target must differ'
    : `Goes ${targetValue > startValue ? 'up' : 'down'} from ${startValue} to ${targetValue}`;
  const measure = MEASURES.find((m) => m.id === kind) ?? MEASURES[0];
  const stepDays = (by: number) => setTargetValue(Math.min(7, Math.max(1, targetValue + by)));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? 'Edit key result' : 'New key result'}
      bare
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.head}>
          <span className={styles.tile} aria-hidden="true">
            <ProgressMark progress={progress} />
          </span>
          <div className={styles.heading}>
            <input
              ref={titleInputRef}
              type="text"
              className={styles.nameInput}
              aria-label="Key result title"
              placeholder="Name the key result"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <span className={styles.about}>
              {isEditing ? 'Key result' : 'New key result'} of {goalTitle}
            </span>
          </div>
        </div>

        <div className={styles.properties}>
          <div className={styles.row}>
            <span className={styles.rowLabel}>
              <ProjectMenuIcon name="gauge" />
              Measured by
            </span>
            <Popover
              align="start"
              variant="glass"
              className={styles.menu}
              open={measuresOpen}
              onOpenChange={setMeasuresOpen}
              trigger={
                <button
                  type="button"
                  className={styles.value}
                  aria-label={`Measured by: ${measure.label}`}
                >
                  {measure.label}
                  <span className={styles.chevron}>
                    <ProjectMenuIcon name="down" />
                  </span>
                </button>
              }
            >
              <div role="radiogroup" aria-label="Measured by">
                {MEASURES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={kind === option.id}
                    className={styles.option}
                    onClick={() => {
                      // Choosing the same one again keeps the target that was typed
                      if (option.id !== kind) handleKindChange(option.id);
                      setMeasuresOpen(false);
                    }}
                  >
                    <span className={styles.tick}>
                      {kind === option.id && <ProjectMenuIcon name="check" />}
                    </span>
                    <span className={styles.optionText}>
                      {option.label}
                      <span className={styles.optionAbout}>{option.about}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Popover>
          </div>

          {kind === 'metric' && (
            <>
              <div className={styles.row}>
                <label htmlFor="kr-modal-start" className={styles.rowLabel}>
                  <ProjectMenuIcon name="flag" />
                  Start
                </label>
                <input
                  id="kr-modal-start"
                  type="number"
                  className={styles.numberInput}
                  value={startValue}
                  onChange={(e) => setStartValue(Number(e.target.value))}
                />
              </div>

              <div className={styles.row}>
                <label htmlFor="kr-modal-target" className={styles.rowLabel}>
                  <ProjectMenuIcon name="target" />
                  Target
                </label>
                <input
                  id="kr-modal-target"
                  type="number"
                  className={styles.numberInput}
                  aria-invalid={numbersMatch}
                  value={targetValue}
                  onChange={(e) => setTargetValue(Number(e.target.value))}
                />
                <span className={numbersMatch ? styles.asideWrong : styles.aside}>{direction}</span>
              </div>

              <div className={styles.row}>
                <label htmlFor="kr-modal-unit" className={styles.rowLabel}>
                  <ProjectMenuIcon name="ruler" />
                  Unit
                </label>
                <input
                  id="kr-modal-unit"
                  type="text"
                  className={styles.unitInput}
                  placeholder="Optional, e.g. %, $, ms"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
              </div>
            </>
          )}

          {kind === 'work' && (
            <p className={styles.explain}>Progress comes from the projects and tasks you link.</p>
          )}

          {kind === 'habit' && (
            <div className={styles.row}>
              <label htmlFor="kr-modal-habit-target" className={styles.rowLabel}>
                <ProjectMenuIcon name="repeat" />
                How often
              </label>
              <span className={styles.stepper}>
                <button
                  type="button"
                  className={styles.stepBtn}
                  aria-label="One day less"
                  onClick={() => stepDays(-1)}
                >
                  <ProjectMenuIcon name="minus" />
                </button>
                <input
                  id="kr-modal-habit-target"
                  type="number"
                  min="1"
                  max="7"
                  className={styles.stepInput}
                  aria-invalid={daysWrong}
                  value={targetValue}
                  onChange={(e) => setTargetValue(Number(e.target.value))}
                />
                <button
                  type="button"
                  className={styles.stepBtn}
                  aria-label="One day more"
                  onClick={() => stepDays(1)}
                >
                  <ProjectMenuIcon name="plus" />
                </button>
              </span>
              <span className={daysWrong ? styles.asideWrong : styles.aside}>
                {daysWrong ? '1 to 7 days a week' : 'days a week'}
              </span>
            </div>
          )}
        </div>

        {isEditing && (
          <label className={styles.resetRow}>
            <span className={styles.rowLabel}>
              <ProjectMenuIcon name="reset" />
              Reset history
            </span>
            <input
              type="checkbox"
              role="switch"
              className={styles.switch}
              checked={resetHistory}
              onChange={(e) => setResetHistory(e.target.checked)}
            />
            <span className={styles.aside}>Deletes check-ins and returns to the start value</span>
          </label>
        )}

        <div className={styles.footer}>
          <span className={error ? styles.problem : styles.hint} role={error ? 'alert' : undefined}>
            {error ?? (isEditing ? 'Enter to save' : 'Enter to add')}
          </span>
          <button type="button" className={styles.cancelBtn} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.submitBtn}
            disabled={isSaving || !title.trim() || numbersMatch || daysWrong}
          >
            {isSaving ? 'Saving...' : isEditing ? 'Save changes' : 'Add key result'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default KeyResultModal;

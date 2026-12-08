# Plan 38: the "Add key result" and "Edit key result" window

Follow `AGENTS.md` at the project root.

## Goal

Make this one window match the design. It is used both to add and to edit a key result.

- A square mark, a large name, and under it which goal the key result belongs to.
- "Measured by" is a small menu: "A number", "Work I complete", "A habit".
- One quiet row each for "Start", "Target" and "Unit". For a habit, one row "How often" with "-" and "+".
- When editing, "Reset history" is a switch.
- Along the bottom "Enter to add" or "Enter to save", "Cancel" and the blue button.

What is saved is the same as before.

## Design

All in `docs/rebuild/designs/38-key-result-window/`.

| Picture | What it shows |
|---|---|
| `add-light.png` and `-dark.png` | Adding, with the "Measured by" menu open |
| `habit-light.png` and `-dark.png` | Adding a habit |
| `edit-light.png` and `-dark.png` | Editing a number |
| `same-light.png` and `-dark.png` | Start and target are equal |

Match the **window**. The page behind it is another design. Ignore that.

Where the app differs from the pictures **on purpose**:

- When start and target are equal, the blue button stays on. Pressing it shows the message at the bottom left.
- The window may be a little narrower than in the pictures.

Not part of this plan: the window that asks before deleting.

## Files you may edit

1. `src/renderer/features/goals/KeyResultModal.tsx`
2. `src/renderer/features/goals/KeyResultModal.module.css`
3. `src/renderer/features/goals/KeyResultRow.tsx`
4. `src/renderer/features/projects/ProjectMenuIcons.tsx`
5. `src/renderer/styles/tokens.css`
6. `tests/unit/key-result-window-look.test.ts` (new)

Nothing else.

## Steps

There are two kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p38-before goal-krw
```

Expected: the lines `saved goal-krw-add`, `saved goal-krw-menu`, `saved goal-krw-work`, `saved goal-krw-habit`, `saved goal-krw-edit`, `saved goal-krw-same`, then `12 pictures in docs\rebuild\shots\screens\p38-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/key-result-window-look.test.ts` with exactly this content. It describes what must be built. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The key result window', () => {
  const modal = read('KeyResultModal.tsx');
  const css = read('KeyResultModal.module.css');

  it('draws its own header with the name and the goal it belongs to', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Name the key result"');
    expect(modal).toContain('of {goalTitle}');
    expect(modal).toContain('Enter to add');
    expect(modal).not.toContain('tablist');
    expect(modal).not.toContain('style={');
  });

  it('opens its measure menu above the window', () => {
    expect(modal).toContain('Measured by');
    expect(rule(css, '.menu')).toContain('calc(var(--z-modal) + 2)');
  });

  it('keeps a habit between one and seven days', () => {
    expect(modal).toContain('Math.min(7, Math.max(1, targetValue + by))');
  });

  it('turns resetting the history into a switch', () => {
    expect(modal).toContain('role="switch"');
  });

  it('gets the mark of an edited key result from its row', () => {
    expect(read('KeyResultRow.tsx')).toContain('progress={progress}\n');
  });
});
```

### Step 3: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-check-radio: 14px;
```

With:

```css
  --goal-check-radio: 14px;
  --goal-field-number: 92px;        /* the key result window's boxes */
  --goal-field-unit: 190px;
  --goal-switch-width: 36px;
  --goal-switch-height: 20px;
```

### Step 4: new icons

All of this step is in `src/renderer/features/projects/ProjectMenuIcons.tsx`.

Replace:

```tsx
  note: <path d="M4 7h16M4 12h16M4 17h10" />,
```

With:

```tsx
  note: <path d="M4 7h16M4 12h16M4 17h10" />,
  gauge: <path d="M4.5 18a9 9 0 1 1 15 0M12 14l4-4" />,
  flag: <path d="M5 21V4h12l-2 4 2 4H5" />,
  ruler: <path d="M4 16 16 4l4 4L8 20zM9 11l2 2M12 8l2 2" />,
  reset: <path d="M4 5v5h5M4.5 10a8 8 0 1 1 0 5" />,
  minus: <path d="M5 12h14" />,
```

### Step 5: the row hands over its progress

All of this step is in `src/renderer/features/goals/KeyResultRow.tsx`.

Replace:

```tsx
        initialKeyResult={keyResult}
```

With:

```tsx
        initialKeyResult={keyResult}
        progress={progress}
```

### Step 6: the window's styles

**Replace the whole file** `src/renderer/features/goals/KeyResultModal.module.css` with:

```css
/* The window that adds or edits a key result */

.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}

.head {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--dialog-padding) var(--space-16) var(--dialog-padding) var(--dialog-padding);
  border-bottom: 1px solid var(--border-subtle);
}

.tile {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: var(--project-tile-size);
  height: var(--project-tile-size);
  border: 1px solid var(--border-subtle);
  border-radius: var(--menu-radius);
}

.tile svg {
  width: var(--goal-mark-width);
  height: var(--goal-mark-height);
}

.heading {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.nameInput {
  width: 100%;
  height: var(--space-8);
  padding: 0;
  background: transparent;
  border: none;
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--project-name-size);
  font-weight: var(--weight-bold);
}

.nameInput::placeholder {
  color: var(--text-placeholder);
}

.about {
  overflow: hidden;
  color: var(--text-secondary);
  font-size: var(--dialog-text-size);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.properties {
  display: flex;
  flex-direction: column;
  padding: var(--space-2) var(--dialog-padding);
}

.row,
.resetRow {
  display: flex;
  align-items: center;
  min-height: var(--space-10);
}

.resetRow {
  padding: var(--space-2) var(--dialog-padding);
  border-top: 1px solid var(--border-subtle);
  cursor: pointer;
}

.rowLabel {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-3);
  width: var(--project-label-width);
  color: var(--text-secondary);
  font-size: var(--text-base);
}

.value {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--menu-item-height);
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-size: var(--text-base);
  cursor: pointer;
}

.value:hover,
.value[data-state='open'] {
  background-color: var(--surface-hover);
}

.chevron {
  display: inline-flex;
  color: var(--text-tertiary);
}

/* The menu opens outside the window, so it has to sit above it */
.menu {
  z-index: calc(var(--z-modal) + 2);
  width: var(--goal-period-width);
  padding: var(--menu-padding);
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  box-shadow: var(--shadow-popover-glass);
}

/* The ring belongs to the row you are on, not to the whole menu. Twice, to beat the app's rule */
.menu.menu:focus-visible {
  box-shadow: var(--shadow-popover-glass);
}

.option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
}

.option:hover,
.option:focus-visible {
  background-color: var(--surface-hover);
}

.tick {
  display: inline-flex;
  flex-shrink: 0;
  width: var(--space-4);
}

.optionText {
  display: flex;
  flex-direction: column;
}

.optionAbout {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.numberInput,
.unitInput,
.stepper {
  box-sizing: border-box;
  height: var(--space-8);
  border: 1px solid var(--border-default);
  border-radius: var(--dialog-button-radius);
}

.numberInput,
.unitInput {
  padding: 0 var(--space-2);
  background: transparent;
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
}

.numberInput {
  width: var(--goal-field-number);
}

.unitInput {
  width: var(--goal-field-unit);
}

.numberInput:focus,
.unitInput:focus,
.stepper:focus-within {
  border-color: var(--accent);
}

.numberInput[aria-invalid='true'] {
  border-color: var(--color-danger);
}

.numberInput,
.stepInput {
  appearance: textfield;
}

.numberInput::-webkit-inner-spin-button,
.numberInput::-webkit-outer-spin-button,
.stepInput::-webkit-inner-spin-button,
.stepInput::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}

.stepper {
  display: inline-flex;
  align-items: stretch;
  overflow: hidden;
}

.stepBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
}

.stepBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.stepInput {
  width: var(--space-12);
  padding: 0;
  background: transparent;
  border: none;
  border-right: 1px solid var(--border-subtle);
  border-left: 1px solid var(--border-subtle);
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  text-align: center;
}

.aside,
.asideWrong {
  padding-left: var(--space-3);
  font-size: var(--text-sm);
}

.aside {
  color: var(--text-tertiary);
}

.asideWrong {
  color: var(--color-danger);
}

.explain {
  margin: 0 0 var(--space-1);
  padding-left: var(--project-label-width);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.switch {
  position: relative;
  flex-shrink: 0;
  width: var(--goal-switch-width);
  height: var(--goal-switch-height);
  margin: 0;
  appearance: none;
  background-color: var(--checkbox-border);
  border-radius: var(--radius-full);
  cursor: pointer;
}

.switch::after {
  position: absolute;
  top: var(--space-0-5);
  left: var(--space-0-5);
  width: calc(var(--goal-switch-height) - 2 * var(--space-0-5));
  height: calc(var(--goal-switch-height) - 2 * var(--space-0-5));
  background-color: var(--surface-overlay);
  border-radius: var(--radius-full);
  content: '';
  transition: transform var(--motion-fast) var(--ease-out);
}

.switch:checked {
  background-color: var(--accent-active);
}

.switch:checked::after {
  background-color: var(--text-on-accent);
  transform: translateX(calc(var(--goal-switch-width) - var(--goal-switch-height)));
}

.footer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--dialog-footer-padding-y) var(--dialog-footer-padding-x);
  border-top: 1px solid var(--border-subtle);
}

.hint,
.problem {
  margin-right: auto;
  font-size: var(--text-sm);
}

.hint {
  color: var(--text-tertiary);
}

.problem {
  color: var(--color-danger);
}

.cancelBtn,
.submitBtn {
  flex-shrink: 0;
  height: var(--dialog-button-height);
  padding: 0 var(--dialog-button-padding);
  border: none;
  border-radius: var(--dialog-button-radius);
  font-size: var(--text-base);
  cursor: pointer;
}

.cancelBtn {
  background: transparent;
  color: var(--text-primary);
  font-weight: var(--weight-medium);
}

.cancelBtn:hover {
  background-color: var(--surface-hover);
}

.submitBtn {
  background-color: var(--accent-active);
  color: var(--text-on-accent);
  font-weight: var(--weight-semibold);
}

.submitBtn:hover:not(:disabled) {
  opacity: 0.9;
}

.submitBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

### Step 7: the window

**Replace the whole file** `src/renderer/features/goals/KeyResultModal.tsx` with:

```tsx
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
              <span className={styles.aside}>days a week</span>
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
          <button type="submit" className={styles.submitBtn} disabled={isSaving || !title.trim()}>
            {isSaving ? 'Saving...' : isEditing ? 'Save changes' : 'Add key result'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default KeyResultModal;
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p38-after goal-krw
```

Expected: the same six `saved` lines as in step 1, then `12 pictures in docs\rebuild\shots\screens\p38-after`.

## Common mistakes to avoid

- Changing `handleSubmit` or `handleKindChange`. They are the same as before.
- Deleting `AddEditKeyResultInline.tsx`. It is not part of this plan.
- Removing `.menu.menu:focus-visible` because the class is written twice. It is on purpose.
- Writing a colour or size that is not a token.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M`, and the new test marked `??` |
| `git diff --numstat -- src tests` | `284  117` KeyResultModal.module.css, `170  143` KeyResultModal.tsx, `1  0` KeyResultRow.tsx, `5  0` ProjectMenuIcons.tsx, `4  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 232 files and 1881 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `goal-krw-menu-light.png` in `p38-after` with `add-light.png` | "Name the key result" large and grey with "New key result of Ship a calmer OS11" under it; a menu with three choices, each with a grey explanation, and a tick on "A number" |
| Open `goal-krw-work-light.png` in `p38-after` | "Measured by" says "Work I complete" and one grey sentence is under it |
| Compare `goal-krw-habit-light.png` in `p38-after` with `habit-light.png` | The name "Run three times a week"; "How often" with "-", 3, "+" and "days a week" |
| Compare `goal-krw-edit-light.png` in `p38-after` with `edit-light.png` | A square mark partly filled; rows "Start", "Target" with "Goes up from 0 to 12", "Unit"; a "Reset history" switch that is off; "Enter to save", "Cancel", "Save changes" |
| Compare `goal-krw-same-light.png` in `p38-after` with `same-light.png` | The "Target" box has a red border and "Start and target must differ" in red beside it |
| Open the six `-dark.png` pictures in `p38-after` | The same on dark grey; text, icons, boxes and lines can be seen |

# Plan 35: the New goal window and the period list

Follow `AGENTS.md` at the project root.

## Goal

Make the New goal window match the design, and with it the list of periods that this window and a goal's page share.

- The window: a square mark and a large name at the top, one quiet row for "Period" and one for "Rhythm", and along the bottom "Enter to create", "Cancel" and "Create goal".
- The period list: "This quarter", "Next quarter" and "Custom dates", with a tick on the chosen one. The "Starts" and "Ends" date fields show only for custom dates.

The goal is saved exactly as before.

## Design

All in `docs/rebuild/designs/35-new-goal/`.

| Picture | What it shows |
|---|---|
| `new-goal-light.png` and `-dark.png` | The window, with a name typed |
| `period-light.png` and `-dark.png` | The period list in the window, with custom dates |
| `wrong-dates-light.png` and `-dark.png` | An end date before the start date |
| `untitled-light.png` and `-dark.png` | "Create goal" pressed without a name |
| `goal-page-period-light.png` and `-dark.png` | The same list on a goal's page, with Cancel and Save |

Match the **window** and the **list**. The page behind them is another screen with other goals. Ignore that.

Where the app differs from the pictures **on purpose**:

- The pictures show "Why this matters", a choice of rhythm and "Add property". Those are new features and are **not** part of this plan. "Rhythm" is only a sentence: "Check in weekly".
- The date fields are the browser's own, so a date looks like `10/01/2026` or `01-10-2026` depending on the computer.
- On a goal's page, "Cancel" and "Save" show for every period, not only for custom dates.

Not part of this plan: the key results, the check-in window and the "Add key result" window.

## Files you may edit

1. `src/renderer/features/goals/periodChoice.ts` (new)
2. `src/renderer/features/goals/PeriodSelector.tsx`
3. `src/renderer/features/goals/PeriodSelector.module.css`
4. `src/renderer/features/goals/PeriodPopover.tsx`
5. `src/renderer/features/goals/PeriodPopover.module.css`
6. `src/renderer/features/goals/CreateGoalModal.tsx`
7. `src/renderer/features/goals/CreateGoalModal.module.css`
8. `src/renderer/features/projects/ProjectMenuIcons.tsx`
9. `src/renderer/styles/tokens.css`
10. `tests/unit/new-goal-look.test.ts` (new)

Nothing else.

## Steps

There are two kinds of change:

- **Replace** and **With** (or **Delete these lines**): the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p35-before new-goal goal-detail-period
```

Expected: the lines `saved goal-detail-period`, `saved new-goal`, then `4 pictures in docs\rebuild\shots\screens\p35-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/new-goal-look.test.ts` with exactly this content. It describes what must be built. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { periodChoice, quarterChoices } from '../../src/renderer/features/goals/periodChoice.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/goals', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The New goal window', () => {
  const modal = read('CreateGoalModal.tsx');

  it('is a bare window that draws its own header', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Name the goal"');
    expect(modal).toContain('Enter to create');
    expect(modal).toContain('Check in weekly');
  });

  it('opens its period menu above the window', () => {
    expect(modal).toContain('<PeriodSelector');
    expect(rule(read('CreateGoalModal.module.css'), '.periodMenu')).toContain(
      'calc(var(--z-modal) + 2)'
    );
  });
});

describe('The period list', () => {
  const selector = read('PeriodSelector.tsx');

  it('ticks one row and shows the date fields only for custom dates', () => {
    expect(selector).toContain('Custom dates');
    expect(selector).toContain("choice === 'custom' && (");
    expect(selector).not.toContain('tablist');
  });

  it('shows what is wrong under the date fields', () => {
    expect(selector).toContain('aria-invalid');
    expect(read('PeriodPopover.tsx')).not.toContain('validationError');
  });

  it('knows which row the dates belong to, over the turn of the year', () => {
    expect(quarterChoices('2026-12-08').next).toEqual({
      label: 'Q1 2027',
      start: '2027-01-01',
      end: '2027-03-31',
    });
    expect(periodChoice('2026-12-08', '2026-10-01', '2026-12-31', 'quarter')).toBe('this_quarter');
    expect(periodChoice('2026-12-08', '2027-01-01', '2027-03-31', 'quarter')).toBe('next_quarter');
    expect(periodChoice('2026-12-08', '2026-10-01', '2026-12-31', 'custom')).toBe('custom');
    expect(periodChoice('2026-12-08', '2026-04-01', '2026-06-30', 'quarter')).toBe('custom');
  });
});
```

### Step 3: two more icons

All of this step is in `src/renderer/features/projects/ProjectMenuIcons.tsx`.

Replace:

```tsx
  down: <path d="m6 9 6 6 6-6" />,
```

With:

```tsx
  down: <path d="m6 9 6 6 6-6" />,
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  repeat: <path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />,
```

### Step 4: one new size

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-menu-width: 212px;
```

With:

```css
  --goal-menu-width: 212px;
  --goal-period-width: 298px;       /* the list of periods */
```

### Step 5: which row the dates belong to

Create `src/renderer/features/goals/periodChoice.ts` with exactly this content.

```ts
import { currentQuarter, quarterRange } from '@shared/utils/okr.js';
import type { ObjectivePeriodKind } from '@shared/types/index.js';

export type PeriodChoice = 'this_quarter' | 'next_quarter' | 'custom';

/** This quarter and the one after it */
export function quarterChoices(today: string) {
  const current = currentQuarter(today);
  const quarter = ((current.quarter % 4) + 1) as 1 | 2 | 3 | 4;
  const year = current.quarter === 4 ? current.year + 1 : current.year;
  return {
    current,
    next: { label: `Q${quarter} ${year}`, ...quarterRange(year, quarter) },
  };
}

/** Which row of the period list these dates belong to */
export function periodChoice(
  today: string,
  start: string,
  end: string,
  kind: ObjectivePeriodKind
): PeriodChoice {
  if (kind !== 'quarter') return 'custom';
  const { current, next } = quarterChoices(today);
  if (start === current.start && end === current.end) return 'this_quarter';
  if (start === next.start && end === next.end) return 'next_quarter';
  return 'custom';
}
```

### Step 6: the period list's styles

**Replace the whole file** `src/renderer/features/goals/PeriodSelector.module.css` with:

```css
/* The list of periods, used on a goal's page and in the New goal window */

.periodControlWrapper {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.choice {
  display: flex;
  align-items: center;
  gap: var(--menu-item-gap);
  width: 100%;
  height: var(--space-8);
  padding: 0 var(--menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
}

.choice:hover,
.choice[aria-pressed='true'] {
  background-color: var(--surface-hover);
}

.tick {
  display: inline-flex;
  width: var(--menu-icon-size);
  color: var(--text-secondary);
}

.tick svg {
  display: block;
}

.name {
  flex: 1;
}

.note {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

/* The dates line up with the names above them */
.dateRow,
.error {
  padding: var(--space-1) var(--menu-item-padding);
  padding-left: calc(var(--menu-item-padding) + var(--menu-icon-size) + var(--menu-item-gap));
}

.dateRow {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}

.dateField {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.dateInput {
  width: 100%;
  min-width: 0;
  height: var(--space-8);
  padding: 0 var(--space-2);
  background: transparent;
  border: 1px solid var(--border-default);
  border-radius: var(--dialog-button-radius);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  outline: none;
}

.dateInput:focus {
  border-color: var(--accent);
}

.dateInput[aria-invalid='true'] {
  border-color: var(--color-danger);
}

.error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}
```

### Step 7: the period list

**Replace the whole file** `src/renderer/features/goals/PeriodSelector.tsx` with:

```tsx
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
```

### Step 8: the goal page's period menu

**Replace the whole file** `src/renderer/features/goals/PeriodPopover.module.css` with:

```css
/* The period menu on a goal's page */

.popoverSurface {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: var(--goal-period-width);
  max-width: 90vw;
  padding: var(--menu-padding);
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  box-shadow: var(--shadow-popover-glass);
  z-index: var(--z-dropdown);
  outline: none;
}

/* The ring belongs to the row you are on, not to the whole menu. Twice, to beat the app's rule */
.popoverSurface.popoverSurface:focus-visible {
  box-shadow: var(--shadow-popover-glass);
}

.popoverFooter {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.cancelBtn,
.saveBtn {
  height: var(--space-8);
  padding: 0 var(--space-3);
  border: none;
  border-radius: var(--dialog-button-radius);
  font-family: var(--font-body);
  font-size: var(--text-base);
  cursor: pointer;
}

.cancelBtn {
  background: transparent;
  color: var(--text-primary);
  font-weight: var(--weight-medium);
}

.cancelBtn:hover:not(:disabled) {
  background-color: var(--surface-hover);
}

.saveBtn {
  background-color: var(--accent-active);
  color: var(--text-on-accent);
  font-weight: var(--weight-semibold);
}

.saveBtn:hover:not(:disabled) {
  opacity: 0.9;
}

.saveBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

### Step 9: the list shows the mistake itself

All of this step is in `src/renderer/features/goals/PeriodPopover.tsx`. Two changes, in order.

#### 9a: hand the mistake to the list

Replace:

```tsx
          <PeriodSelector
            startDate={startDate}
            endDate={endDate}
            periodKind={periodKind}
            onChange={(newStart, newEnd, newKind) => {
```

With:

```tsx
          <PeriodSelector
            startDate={startDate}
            endDate={endDate}
            periodKind={periodKind}
            error={errorMessage}
            onChange={(newStart, newEnd, newKind) => {
```

#### 9b: do not show it a second time

Delete these lines:

```tsx
          {errorMessage && (
            <div className={styles.validationError} role="alert">
              {errorMessage}
            </div>
          )}

```

### Step 10: the window's styles

**Replace the whole file** `src/renderer/features/goals/CreateGoalModal.module.css` with:

```css
/* The New goal window */

.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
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

.nameInput {
  flex: 1;
  min-width: 0;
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

.properties {
  display: flex;
  flex-direction: column;
  padding: var(--space-2) var(--dialog-padding);
}

.row {
  display: flex;
  align-items: center;
  min-height: var(--space-10);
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

.value,
.plain {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--menu-item-height);
  padding: 0 var(--space-2);
  color: var(--text-primary);
  font-size: var(--text-base);
}

.value {
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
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

.aside {
  padding-left: var(--space-2);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

/* The menu opens outside the window, so it has to sit above it */
.periodMenu {
  z-index: calc(var(--z-modal) + 2);
  width: var(--goal-period-width);
  padding: var(--menu-padding);
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  box-shadow: var(--shadow-popover-glass);
}

/* The ring belongs to the row you are on, not to the whole menu. Twice, to beat the app's rule */
.periodMenu.periodMenu:focus-visible {
  box-shadow: var(--shadow-popover-glass);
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

.cancelBtn:hover:not(:disabled) {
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

### Step 11: the window

**Replace the whole file** `src/renderer/features/goals/CreateGoalModal.tsx` with:

```tsx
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
```

### Step 12: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p35-after new-goal goal-detail-period goal-new-wrong-dates goal-new-untitled
```

Expected: the lines `saved goal-detail-period`, `saved new-goal`, `saved goal-new-wrong-dates`, `saved goal-new-untitled`, then `8 pictures in docs\rebuild\shots\screens\p35-after`.

## Common mistakes to avoid

- Changing `handleSubmit` in `CreateGoalModal.tsx`. It must stay as it was.
- Adding "Why this matters", a rhythm menu or "Add property" because the design shows them.
- Removing a rule because its class is written twice, such as `.periodMenu.periodMenu:focus-visible`. It is on purpose.
- Building a date with `toISOString()`.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly ten lines: eight files marked `M`, and `periodChoice.ts` and the new test marked `??` |
| `git diff --numstat -- src tests` | `127  99` CreateGoalModal.module.css, `98  29` CreateGoalModal.tsx, `31  44` PeriodPopover.module.css, `1  6` PeriodPopover.tsx, `69  35` PeriodSelector.module.css, `56  92` PeriodSelector.tsx, `7  0` ProjectMenuIcons.tsx, `1  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 229 files and 1869 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `new-goal-light.png` in `p35-after` with `p35-before` and the design picture | No heading and no boxes; an empty square in a framed tile; "Name the goal" large and grey; a line; "Period" with "This quarter · Q4 2026" and a number of days left; "Rhythm" with "Check in weekly" and "You can change this on the goal"; a line; "Enter to create", "Cancel", "Create goal" in blue |
| Compare `goal-new-wrong-dates-light.png` in `p35-after` with `wrong-dates-light.png` | A list under "Custom dates": "This quarter", "Next quarter", "Custom dates" ticked; "Starts" and "Ends" fields, "Ends" with a red border; "End date must be on or after the start date." in red; "Create goal" pale |
| Open `goal-new-untitled-light.png` in `p35-after` | At the bottom left, "Goal title is required." in red in place of "Enter to create" |
| Compare `goal-detail-period-light.png` in `p35-after` with `goal-page-period-light.png` | Under the "Q4 2026" button, three rows with "This quarter" ticked and no date fields; a line; "Cancel" and a pale "Save" |
| Open the four `-dark.png` pictures in `p35-after` | The same on dark grey; text, icons and lines can be seen |

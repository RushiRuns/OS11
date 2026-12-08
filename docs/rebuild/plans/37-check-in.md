# Plan 37: the check-in window

Follow `AGENTS.md` at the project root.

## Goal

Make the check-in window match the design. It is one component, opened from a goal's page and from the Goals list.

- A wider window with the goal's name and today's date under "Check in".
- One line for each key result, under the headings "Key result", "Now", "On track", "At risk" and "Off track".
- "Now" is a number box for a number key result, and a percentage for work and habits.
- Each status is a round choice. A small button at the end of the line opens the note.
- Only the key results scroll. The top and the bottom of the window stay in place.

The check-in is saved exactly as before.

## Design

All in `docs/rebuild/designs/37-check-in/`.

| Picture | What it shows |
|---|---|
| `check-in-light.png` and `-dark.png` | The window |
| `note-light.png` and `-dark.png` | Two notes open |
| `long-light.png` and `-dark.png` | Long names |

Match the **window**. The page behind it and the made-up names and numbers are not part of this plan.

Where the app differs from the pictures **on purpose**:

- There are no "-" and "+" buttons beside a number. You type the number.
- A note is one line and does not grow taller.
- The date is written the way the computer writes dates.

Not part of this plan: the "Add key result" window.

## Files you may edit

1. `src/renderer/features/goals/CheckInSheet.tsx`
2. `src/renderer/features/goals/CheckInSheet.module.css`
3. `src/renderer/components/primitives/Dialog/Dialog.tsx`
4. `src/renderer/features/projects/ProjectMenuIcons.tsx`
5. `src/renderer/styles/tokens.css`
6. `tests/unit/check-in-look.test.ts` (new)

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
node scripts/rebuild/shot-screens.cjs p37-before goal-checkin
```

Expected: the lines `saved goal-checkin`, `saved goal-checkin-note`, `saved goal-checkin-long`, then `6 pictures in docs\rebuild\shots\screens\p37-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/check-in-look.test.ts` with exactly this content. It describes what must be built. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The check-in window', () => {
  const sheet = read('features/goals/CheckInSheet.tsx');
  const css = read('features/goals/CheckInSheet.module.css');

  it('is a wider window with one column for each status', () => {
    expect(sheet).toContain('className={styles.window}');
    expect(sheet).toContain('<span>Key result</span>');
    expect(sheet).not.toContain('segmentedStatus');
    expect(rule(css, '.window.window')).toContain('var(--goal-sheet-width)');
    expect(read('components/primitives/Dialog/Dialog.tsx')).toContain('className?: string;');
  });

  it('names each round choice and says whether the note is open', () => {
    expect(sheet).toContain('role="radiogroup"');
    expect(sheet).toContain('aria-label={option.label}');
    expect(sheet).toContain('aria-expanded={isNoteVisible}');
  });

  it('scrolls only the key results', () => {
    expect(rule(css, '.list')).toContain('overflow-y: auto');
    expect(rule(css, '.form')).toContain('min-height: 0');
  });

  it('still saves with Ctrl and Enter', () => {
    expect(sheet).toContain("(e.ctrlKey || e.metaKey) && e.key === 'Enter'");
    expect(sheet).toContain('Ctrl + Enter to save');
  });
});
```

### Step 3: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-sheet-width: 480px;
```

With:

```css
  --goal-sheet-width: 760px;        /* the check-in window */
  --goal-check-now: 146px;          /* its columns: the value now, */
  --goal-check-status: 78px;        /* each of the three statuses */
  --goal-check-note: 36px;          /* and the note button */
  --goal-check-radio: 14px;
```

### Step 4: a dialog can have a width of its own

All of this step is in `src/renderer/components/primitives/Dialog/Dialog.tsx`. Three changes, in order.

#### 4a

Replace:

```tsx
  bare?: boolean;
}
```

With:

```tsx
  bare?: boolean;
  /** For a window that needs a width of its own */
  className?: string;
}
```

#### 4b

Replace:

```tsx
  bare = false,
}: DialogProps): React.ReactElement {
```

With:

```tsx
  bare = false,
  className,
}: DialogProps): React.ReactElement {
```

#### 4c

Replace:

```tsx
          className={bare ? `${styles.content} ${styles.bare}` : styles.content}
```

With:

```tsx
          className={[styles.content, bare ? styles.bare : '', className].filter(Boolean).join(' ')}
```

### Step 5: one new icon

All of this step is in `src/renderer/features/projects/ProjectMenuIcons.tsx`.

Replace:

```tsx
  pause: <path d="M9 5v14M15 5v14" />,
```

With:

```tsx
  pause: <path d="M9 5v14M15 5v14" />,
  note: <path d="M4 7h16M4 12h16M4 17h10" />,
```

### Step 6: the window's styles

**Replace the whole file** `src/renderer/features/goals/CheckInSheet.module.css` with:

```css
/* The check-in window: one line for each key result */

/* Twice, to beat the width that every bare window gets */
.window.window {
  max-width: var(--goal-sheet-width);
}

.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.head {
  padding: var(--dialog-padding) var(--space-16) var(--space-3) var(--dialog-padding);
  border-bottom: 1px solid var(--border-subtle);
}

.heading {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--dialog-title-size);
  font-weight: var(--dialog-title-weight);
  line-height: var(--dialog-title-leading);
}

.about {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--dialog-text-size);
  line-height: var(--dialog-text-leading);
}

/* Only the key results scroll */
.list {
  min-height: 0;
  overflow-y: auto;
  padding: 0 var(--dialog-padding);
}

.columns,
.line {
  display: grid;
  grid-template-columns:
    minmax(0, 1fr) var(--goal-check-now) repeat(3, var(--goal-check-status))
    var(--goal-check-note);
  align-items: center;
}

.columns {
  position: sticky;
  top: 0;
  z-index: 1;
  height: var(--space-10);
  background-color: var(--surface-overlay);
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.centred {
  text-align: center;
  white-space: nowrap;
}

.item {
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--border-subtle);
}

.item:last-child {
  border-bottom: none;
}

.line {
  min-height: var(--space-10);
}

.name {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-right: var(--space-3);
  overflow-wrap: anywhere;
}

.title {
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
}

.last,
.unit {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.now {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--space-1);
}

.percent {
  color: var(--text-secondary);
  font-size: var(--text-base);
  font-variant-numeric: tabular-nums;
}

.numberInput {
  box-sizing: border-box;
  width: 100%;
  height: var(--space-8);
  padding: 0 var(--space-2);
  background: transparent;
  border: 1px solid var(--border-default);
  border-radius: var(--dialog-button-radius);
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  text-align: center;
  appearance: textfield;
}

.numberInput::-webkit-inner-spin-button,
.numberInput::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}

.numberInput:focus,
.noteInput:focus {
  border-color: var(--accent);
}

.unit {
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
}

.statuses {
  display: grid;
  grid-column: span 3;
  grid-template-columns: repeat(3, var(--goal-check-status));
  justify-items: center;
}

.statusBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;
}

.statusBtn:hover {
  background-color: var(--surface-hover);
}

.radio {
  box-sizing: border-box;
  width: var(--goal-check-radio);
  height: var(--goal-check-radio);
  border: var(--checkbox-border-width) solid var(--checkbox-border);
  border-radius: var(--radius-full);
}

.fillOnTrack {
  background-color: var(--color-success);
  border-color: var(--color-success);
}

.fillAtRisk {
  background-color: var(--goal-warning-text);
  border-color: var(--goal-warning-text);
}

.fillOffTrack {
  background-color: var(--color-danger);
  border-color: var(--color-danger);
}

.noteBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  justify-self: end;
  width: var(--dialog-close-size);
  height: var(--dialog-close-size);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--dialog-close-radius);
  color: var(--text-tertiary);
  cursor: pointer;
}

.noteBtn:hover,
.noteOpen {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

/* A note is written. Twice, so that pointing at it keeps it filled */
.noteFilled.noteFilled {
  background-color: var(--text-primary);
  color: var(--surface-overlay);
}

.noteInput {
  box-sizing: border-box;
  width: 100%;
  height: var(--space-10);
  margin-top: var(--space-2);
  padding: 0 var(--space-3);
  background: transparent;
  border: 1px solid var(--border-default);
  border-radius: var(--dialog-button-radius);
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
}

.noteInput::placeholder {
  color: var(--text-placeholder);
}

.footer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--dialog-footer-padding-y) var(--dialog-footer-padding-x);
  border-top: 1px solid var(--border-subtle);
}

.hint {
  margin-right: auto;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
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

### Step 7: the window

**Replace the whole file** `src/renderer/features/goals/CheckInSheet.tsx` with:

```tsx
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

  const [year, month, day] = todayStr.split('-').map(Number);
  const todayLabel = new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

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
            {objective.title} · {todayLabel}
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
                        <input
                          type="number"
                          className={styles.numberInput}
                          aria-label={`Value now: ${kr.title}`}
                          value={state.value}
                          onChange={(e) => handleChange(kr.id, { value: Number(e.target.value) })}
                          autoFocus={idx === 0}
                        />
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
                  <input
                    type="text"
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
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p37-after goal-checkin
```

Expected: the same three `saved` lines as in step 1, then `6 pictures in docs\rebuild\shots\screens\p37-after`.

## Common mistakes to avoid

- Changing `handleSubmit`, `handleChange` or the `useEffect`. They are the same as before, and the lint warning on the `useEffect` stays.
- Adding "-" and "+" buttons or a growing note because the design shows them.
- Removing a class that is written twice, such as `.window.window`. It is on purpose.
- Writing a colour or size that is not a token.
- Building a date with `toISOString()`.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M`, and the new test marked `??` |
| `git diff --numstat -- src tests` | `4  1` Dialog.tsx, `192  150` CheckInSheet.module.css, `165  118` CheckInSheet.tsx, `1  0` ProjectMenuIcons.tsx, `5  1` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 231 files and 1876 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `goal-checkin-light.png` in `p37-after` with `p37-before` and `check-in-light.png` | A wide window with no boxes around the key results; "Check in" with the goal's name and a date under it; the five headings; two lines; "0%" on the first; a box with 5 and "screens" under it on the second; a green dot under "On track"; a small button with three lines at the end of each line; "Ctrl + Enter to save", "Cancel" and a blue "Save check-in" |
| Compare `goal-checkin-note-light.png` in `p37-after` with `note-light.png` | On the first line the dot is amber under "At risk", the note button is dark, and a wide box under the line says "Waiting for the new icons." |
| Compare `goal-checkin-long-light.png` in `p37-after` with `long-light.png` | Long names run over several lines; the columns stay in line; the bottom bar is fully visible; the last key results are out of sight because the list scrolls |
| Open the three `-dark.png` pictures in `p37-after` | The same on dark grey; text, dots, boxes and lines can be seen |

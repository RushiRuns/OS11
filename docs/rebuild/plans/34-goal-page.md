# Plan 34: the top of a goal's page

Follow `AGENTS.md` at the project root.

## Goal

Make the page of one goal match the design from the top down to its key results.

- A small "‹ Goals" link, then the square progress mark beside a large title.
- "Why this matters" under the title. It grows as you write.
- The period, the check-in rhythm and the area as quiet text chips, with a line under the header.
- "Check in" and the three dots move to the right of that header.
- The "KEY RESULTS" label and "+ Add" go. An **"Add key result"** bar runs along the bottom.
- A goal with no key results shows a centred message.
- Icons in the three-dots menu, and a tick beside the chosen row of the rhythm and area menus.

The page now uses the full width, like the lists. The key result rows themselves do not change.

## Design

All in `docs/rebuild/designs/34-goal-page/`.

| Picture | What it shows |
|---|---|
| `page-light.png` and `-dark.png` | A goal's page |
| `why-...` | With a reason written |
| `empty-...` | With no key results |
| `menu-...` | The three-dots menu |
| `rhythm-...` | The check-in rhythm menu |

Match the **header**, the **bottom bar**, the **empty message** and the **menus**. The two columns with a chart below the header are **not** part of this plan.

Also different on purpose:

- "Why this matters" is always there, so it can be clicked and written in.
- The line "21% of 2 key results · On track" stays, under the header.
- No "C" at the right of the bottom bar.

Not part of this plan: the key result rows, the period pop-up, the New key result window and the check-in window.

## Files you may edit

1. `src/renderer/features/goals/GoalDetail.tsx`
2. `src/renderer/features/goals/GoalDetail.module.css`
3. `src/renderer/features/goals/GoalDropdownMenu.tsx`
4. `src/renderer/styles/tokens.css`
5. `tests/unit/goal-page-look.test.ts` (new)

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
node scripts/rebuild/shot-screens.cjs p34-before goal-detail
```

Expected: the lines `saved goal-detail`, `saved goal-detail-menu`, `saved goal-detail-rhythm`, `saved goal-detail-empty`, then `8 pictures in docs\rebuild\shots\screens\p34-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/goal-page-look.test.ts` with exactly this content. It describes what the page must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const page = read('features/goals/GoalDetail.tsx');
const css = read('features/goals/GoalDetail.module.css');
const tokens = read('styles/tokens.css');

describe("A goal's own page", () => {
  it('has the square mark beside the title and an "Add key result" bar', () => {
    expect(page).toContain('<ProgressMark');
    expect(page).toContain('styles.addKrBar');
    expect(page).not.toContain('KEY RESULTS');
    expect(page).not.toContain('+ Add');
  });

  it('shows quiet chips, not pills', () => {
    const start = css.indexOf('\n.metaPill {');
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('border: none');
    expect(rule).not.toContain('--radius-full');
  });

  it("ticks the chosen row in a chip's menu", () => {
    expect(read('features/goals/GoalDropdownMenu.tsx')).toContain('detailStyles.menuTick');
  });

  it('only uses names that tokens.css defines', () => {
    const used = [...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});
```

### Step 3: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-menu-width: 212px;
```

With:

```css
  --goal-menu-width: 212px;
  --goal-page-top: 26px;            /* above "Goals" on a goal's own page */
  --goal-why-width: 660px;
  --goal-why-height: 112px;         /* about five lines */
  --goal-chip-height: 26px;
  --goal-chip-radius: 7px;
  --goal-chip-icon: 14px;
  --goal-summary-size: calc(var(--text-base) * 2 + 4px);
```

### Step 4: a tick in the chip menus

All of this step is in `src/renderer/features/goals/GoalDropdownMenu.tsx`. Do the two changes in order.

Replace:

```tsx
import detailStyles from './GoalDetail.module.css';
```

With:

```tsx
import detailStyles from './GoalDetail.module.css';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
```

Replace:

```tsx
                    <span>{item.label}</span>
```

With:

```tsx
                    <span className={detailStyles.menuTick}>
                      {isSelected && <ProjectMenuIcon name="check" />}
                    </span>
                    <span>{item.label}</span>
```

### Step 5: the page's styles

**Replace the whole file** `src/renderer/features/goals/GoalDetail.module.css` with:

```css
.page {
  position: relative; /* Holds the "Add key result" bar */
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.header {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  margin: var(--goal-page-top) var(--view-padding-x) var(--view-header-padding-bottom);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.titleBlock {
  display: flex;
  flex: 1 1 var(--view-title-min-width);
  flex-direction: column;
  gap: var(--view-title-gap);
  min-width: 0;
}

.backBtn {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: var(--space-1);
  margin: 0 0 var(--space-0-5) calc(-1 * var(--space-1));
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-tertiary);
  font-family: inherit;
  font-size: var(--goal-small-size);
  cursor: pointer;
}

.backBtn:hover {
  color: var(--text-primary);
}

.titleRow {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.titleRow .mark {
  width: var(--goal-mark-width);
  height: var(--goal-mark-height);
  margin-left: calc(-1 * var(--goal-mark-nudge));
}

.titleRow .mark rect {
  stroke-width: 0.9;
}

.titleInput {
  flex: 1;
  min-width: 0;
  padding: 0 var(--space-0-5);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--view-tool-radius);
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
}

.notesInput {
  field-sizing: content;
  width: 100%;
  max-width: var(--goal-why-width);
  max-height: var(--goal-why-height); /* A long reason scrolls, so the key results stay in view */
  margin: var(--space-0-5) 0 var(--space-1) calc(-1 * var(--space-2) - 1px);
  padding: var(--space-0-5) var(--space-2);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--view-tool-radius);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--text-base);
  line-height: var(--leading-normal);
  resize: none;
}

.notesInput::placeholder {
  color: var(--text-tertiary);
}

.titleInput:focus,
.notesInput:focus {
  border-color: var(--accent);
  color: var(--text-primary);
}

/* The chips for the period, the rhythm and the area */
.metaRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin-left: calc(-1 * var(--space-2));
}

.metaPill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--goal-chip-height);
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--goal-chip-radius);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--goal-small-size);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}

.metaPill:hover:not(:disabled),
.metaPill[aria-expanded='true'] {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.metaPill:disabled {
  color: var(--text-tertiary);
  cursor: default;
}

.metaChipIcon,
.metaChipChevron {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.metaChipIcon svg {
  width: var(--goal-chip-icon);
  height: var(--goal-chip-icon);
}

.metaChipText {
  line-height: var(--leading-normal);
}

/* The tick beside the chosen row of a chip's menu */
.menuTick {
  display: inline-flex;
  flex-shrink: 0;
  width: var(--menu-icon-size);
}

.menuTick svg {
  display: block;
}

.actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

.checkInBtn {
  height: var(--view-tool-height);
  padding: 0 var(--space-4);
  background: var(--surface-base);
  border: 1px solid var(--border-default);
  border-radius: var(--view-tool-radius);
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--goal-small-size);
  font-weight: var(--weight-medium);
  cursor: pointer;
}

.checkInBtn:hover {
  background: var(--surface-hover);
}

.checkInBtnFilled,
.checkInBtnFilled:hover {
  background: var(--accent-active);
  border-color: var(--accent-active);
  color: var(--text-on-accent);
}

.checkInBtnFilled:hover {
  opacity: 0.9;
}

.menuBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--view-tool-width);
  height: var(--view-tool-height);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--view-tool-radius);
  color: var(--text-secondary);
  cursor: pointer;
}

.menuBtn:hover,
.menuBtn[data-state='open'] {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.menu {
  min-width: var(--goal-menu-width);
  box-shadow: var(--shadow-popover-glass);
}

.menu svg {
  display: block;
}

/* The ring belongs to the row you are on, not to the whole menu. Twice, to beat the app's rule */
.menu.menu:focus-visible {
  box-shadow: var(--shadow-popover-glass);
}

.body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin-bottom: var(--new-task-bar-height);
  padding: var(--space-3) var(--view-padding-x) var(--space-6);
  overflow-y: auto;
}

.empty {
  margin: auto 0;
}

.missing {
  margin: 0 var(--view-padding-x);
  color: var(--text-tertiary);
}

/* "21% of 2 key results · On track" */
.summary {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: baseline;
  gap: var(--space-2);
  padding-bottom: var(--space-4);
  color: var(--text-tertiary);
  font-size: var(--goal-small-size);
}

.percent {
  color: var(--text-primary);
  font-size: var(--goal-summary-size);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  font-variant-numeric: tabular-nums;
}

.onTrack {
  color: var(--color-success);
}

.atRisk {
  color: var(--goal-warning-text);
}

.offTrack {
  color: var(--color-danger);
}

.krList {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0 calc(-1 * var(--space-3));
}

/* The "Add key result" bar, drawn like the "New task" bar of a list */
.addKrBar {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--new-task-bar-height);
  padding: 0 var(--view-padding-x);
  background: var(--background-main);
  border: none;
  border-top: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--new-task-leading);
  cursor: pointer;
  user-select: none;
}

.addKrBar:hover {
  color: var(--text-primary);
}

/* The class is named twice to win over the app-wide focus ring, which would be cut off here. */
.addKrBar.addKrBar:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
}

.addKrPlus {
  display: inline-flex;
  flex: none;
  justify-content: center;
  width: var(--new-task-icon-width);
  color: var(--accent-active);
}
```

### Step 6: the page

**Replace the whole file** `src/renderer/features/goals/GoalDetail.tsx` with:

```tsx
import React, { useState, useEffect } from 'react';
import type { Objective, ObjectiveCadence, ObjectivePeriodKind, KeyResultKind } from '@shared/types/index.js';
import { KeyResultRow } from './KeyResultRow.js';
import { KeyResultModal } from './KeyResultModal.js';
import { CheckInSheet } from './CheckInSheet.js';
import { GoalDropdownMenu, type GoalDropdownOption } from './GoalDropdownMenu.js';
import { PeriodPopover } from './PeriodPopover.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import styles from './GoalDetail.module.css';

export interface GoalDetailProps {
  objectiveId: string;
  onBack: () => void;
}

export const GoalDetail: React.FC<GoalDetailProps> = ({ objectiveId, onBack }) => {
  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const objective = useOkrStore((s) => s.objectivesById[objectiveId]);
  const updateObjective = useOkrStore((s) => s.updateObjective);
  const deleteObjective = useOkrStore((s) => s.deleteObjective);
  const createKeyResult = useOkrStore((s) => s.createKeyResult);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);

  const areasById = useAreaStore((s) => s.areasById);
  const orderedAreaIds = useAreaStore((s) => s.orderedAreaIds);

  const [title, setTitle] = useState(objective?.title || '');
  const [notes, setNotes] = useState(objective?.notes || '');
  const [isAddingKr, setIsAddingKr] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);

  useEffect(() => {
    if (objective) {
      setTitle(objective.title);
      setNotes(objective.notes || '');
    }
  }, [objective?.title, objective?.notes]);

  const backButton = (
    <button type="button" className={styles.backBtn} onClick={onBack}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
      Goals
    </button>
  );

  if (!objective) {
    return (
      <div className={styles.page}>
        <header className={styles.header}>{backButton}</header>
        <p className={styles.missing}>Goal not found or has been deleted.</p>
      </div>
    );
  }

  const keyResults = Object.values(keyResultsById)
    .filter((kr) => kr.objective_id === objective.id)
    .sort((a, b) => a.title.localeCompare(b.title));

  const progress = metrics.objectiveProgressMap.get(objective.id) ?? 0;
  const due = metrics.objectiveDueMap.get(objective.id);

  const isCompleted = objective.status === 'completed';
  const isDueOrOverdue = due?.isDue || due?.isOverdue;

  const handleTitleBlur = async () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== objective.title) {
      await updateObjective(objective.id, { title: trimmed });
    } else {
      setTitle(objective.title);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  const handleNotesBlur = async () => {
    if (notes !== (objective.notes || '')) {
      await updateObjective(objective.id, { notes });
    }
  };

  const handlePeriodSave = async (payload: {
    period_start: string;
    period_end: string;
    period_kind: ObjectivePeriodKind;
  }) => {
    await updateObjective(objective.id, {
      period_start: payload.period_start,
      period_end: payload.period_end,
      period_kind: payload.period_kind,
    });
  };

  const handleStatusChange = async (newStatus: Objective['status']) => {
    await updateObjective(objective.id, { status: newStatus });
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete goal "${objective.title}"?`)) {
      await deleteObjective(objective.id);
      onBack();
    }
  };

  const handleSaveKr = async (payload: {
    objective_id: string;
    title: string;
    kind: KeyResultKind;
    unit?: string | null;
    start_value?: number;
    target_value?: number;
    resetHistory?: boolean;
  }) => {
    await createKeyResult(payload);
    setIsAddingKr(false);
  };

  const isChipsDisabled = objective.status === 'archived';

  const rhythmOptions: GoalDropdownOption[] = [
    { id: 'daily', label: 'Daily', value: 'daily' },
    { id: 'weekly', label: 'Weekly', value: 'weekly' },
    { id: 'biweekly', label: 'Every 2 weeks', value: 'biweekly' },
    { id: 'monthly', label: 'Monthly', value: 'monthly' },
  ];

  const rhythmChipText = (() => {
    switch (objective.cadence) {
      case 'daily':
        return 'Check in daily';
      case 'weekly':
        return 'Check in weekly';
      case 'biweekly':
        return 'Check in every 2 weeks';
      case 'monthly':
        return 'Check in monthly';
      default:
        return 'Check in weekly';
    }
  })();

  const areaOptions: GoalDropdownOption[] = [
    { id: 'none', label: 'No area', value: null },
    ...orderedAreaIds
      .map((aid) => areasById[aid])
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((a) => ({
        id: a.id,
        label: a.name,
        value: a.id,
      })),
  ];

  const currentArea = objective.area_id ? areasById[objective.area_id] : null;
  const areaChipText = currentArea?.name ?? 'No area';

  const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'toggle-complete',
      label: isCompleted ? 'Reopen goal' : 'Mark completed',
      icon: <ProjectMenuIcon name="done" />,
      onClick: () => handleStatusChange(isCompleted ? 'active' : 'completed'),
    },
    {
      id: 'toggle-pause',
      label: objective.status === 'paused' ? 'Resume goal' : 'Pause goal',
      icon: <ProjectMenuIcon name={objective.status === 'paused' ? 'play' : 'pause'} />,
      onClick: () => handleStatusChange(objective.status === 'paused' ? 'active' : 'paused'),
    },
    {
      id: 'toggle-archive',
      label: objective.status === 'archived' ? 'Unarchive' : 'Archive',
      icon: <ProjectMenuIcon name="archive" />,
      onClick: () => handleStatusChange(objective.status === 'archived' ? 'active' : 'archived'),
    },
    'separator',
    {
      id: 'delete-goal',
      label: 'Delete goal',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      onClick: handleDelete,
    },
  ];

  const health = metrics.objectiveHealthMap.get(objective.id);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          {backButton}

          <div className={styles.titleRow}>
            <ProgressMark progress={progress} className={styles.mark} />
            <input
              type="text"
              className={styles.titleInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
              placeholder="Goal title"
              aria-label="Goal title"
            />
          </div>

          <textarea
            className={styles.notesInput}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={handleNotesBlur}
            placeholder="Why this matters"
            aria-label="Why this matters"
            rows={1}
          />

          <div className={styles.metaRow}>
          {/* Period Pill (Editable Popover) */}
          <PeriodPopover
            objective={objective}
            onSave={handlePeriodSave}
            disabled={isChipsDisabled}
          />

          {/* Rhythm Dropdown */}
          <GoalDropdownMenu
            chipText={rhythmChipText}
            items={rhythmOptions}
            currentValue={objective.cadence}
            onSelect={async (val) => {
              if (val) await updateObjective(objective.id, { cadence: val as ObjectiveCadence });
            }}
            ariaLabel="Check-in rhythm"
            disabled={isChipsDisabled}
            icon={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            }
          />

          {/* Area Dropdown */}
          <GoalDropdownMenu
            chipText={areaChipText}
            items={areaOptions}
            currentValue={objective.area_id ?? null}
            onSelect={async (val) => {
              await updateObjective(objective.id, { area_id: val });
            }}
            ariaLabel="Goal area"
            disabled={isChipsDisabled}
            icon={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
            }
          />
          </div>
        </div>

        <div className={styles.actions}>
          {objective.status === 'active' && keyResults.length > 0 && (
            <button
              type="button"
              className={`${styles.checkInBtn} ${isDueOrOverdue ? styles.checkInBtnFilled : ''}`}
              onClick={() => setCheckInOpen(true)}
            >
              Check in
            </button>
          )}

          <DropdownMenu
            className={styles.menu}
            trigger={
              <button type="button" className={styles.menuBtn} aria-label="Goal options">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                  <circle cx="5" cy="12" r="1" />
                </svg>
              </button>
            }
            items={menuItems}
          />
        </div>
      </header>

      <div className={styles.body}>
        {keyResults.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                  <rect x="1" y="1" width="22" height="22" rx="3" />
                </svg>
              }
              title="No key results yet"
              description="Add one to measure progress toward this goal."
            />
          </div>
        ) : (
          <>
            <div className={styles.summary}>
              <span className={styles.percent}>{progress}%</span>
              <span>
                of {keyResults.length} {keyResults.length === 1 ? 'key result' : 'key results'}
              </span>
              <span>·</span>
              {health === null ? (
                <span>No check-in yet</span>
              ) : health === 'on_track' ? (
                <span className={styles.onTrack}>On track</span>
              ) : health === 'at_risk' ? (
                <span className={styles.atRisk}>At risk</span>
              ) : (
                <span className={styles.offTrack}>Off track</span>
              )}
              {due?.isOverdue && (
                <>
                  <span>·</span>
                  <span className={styles.offTrack}>Check-in overdue</span>
                </>
              )}
              {due?.isDue && !due?.isOverdue && (
                <>
                  <span>·</span>
                  <span className={styles.atRisk}>Check-in due</span>
                </>
              )}
            </div>

            <div className={styles.krList}>
              {keyResults.map((kr) => (
                <KeyResultRow key={kr.id} keyResult={kr} />
              ))}
            </div>
          </>
        )}
      </div>

      <button type="button" className={styles.addKrBar} onClick={() => setIsAddingKr(true)}>
        <span className={styles.addKrPlus}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </span>
        <span>Add key result</span>
      </button>

      {/* Add key result modal */}
      <KeyResultModal
        open={isAddingKr}
        onOpenChange={setIsAddingKr}
        objectiveId={objective.id}
        onSave={handleSaveKr}
      />

      {/* Check-In Sheet */}
      <CheckInSheet
        objective={objective}
        open={checkInOpen}
        onOpenChange={setCheckInOpen}
      />
    </div>
  );
};

export default GoalDetail;
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p34-after goal-detail
```

Expected: the same four `saved` lines as step 1, then `8 pictures in docs\rebuild\shots\screens\p34-after`.

## Common mistakes to avoid

- Renaming `metaPill`, `metaChipIcon`, `metaChipText` or `metaChipChevron`. The chips in two other files use these names.
- Removing the `.menu.menu:focus-visible` or `.addKrBar.addKrBar:focus-visible` rule because the class is written twice. It is on purpose.
- Changing `KeyResultRow` or `PeriodPopover`. They are not part of this plan.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `207  218` GoalDetail.module.css, `141  125` GoalDetail.tsx, `4  0` GoalDropdownMenu.tsx, `7  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 228 files and 1864 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `goal-detail-light.png` in `p34-after` with `p34-before` and `page-light.png` | At the top left "‹ Goals", a square mark and a large "Ship a calmer OS11", then "Fewer borders, clearer lists.", then three chips without borders; "Check in" and three dots at the right; a line; "21% of 2 key results"; the two key results; "Add key result" along the bottom |
| Open `goal-detail-menu-light.png` in `p34-after` | A menu under the three dots: "Mark completed", "Pause goal", "Archive", a line and "Delete goal" in red, each with an icon |
| Open `goal-detail-rhythm-light.png` in `p34-after` | A menu under "Check in weekly" with "Daily", "Weekly", "Every 2 weeks", "Monthly"; a tick beside "Weekly" |
| Open `goal-detail-empty-light.png` in `p34-after` | "Read twelve books", "Why this matters" in grey, the chips, a line; in the middle a square, "No key results yet" and one grey line; no "Check in"; the bottom bar |
| Open the four `-dark.png` pictures in `p34-after` | The same on dark grey; text, marks and lines can be seen |

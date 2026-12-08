# Plan 36: the key result rows

Follow `AGENTS.md` at the project root.

## Goal

Make the key results on a goal's page match the design. They stay as **rows that open in place**.

- A closed row: a square mark (a habit has a round tick), the name with a grey line under it, the status, the percentage and an arrow. A thin line separates the rows.
- An open row: "Update number" (only for a number), "Check-ins" and the linked work, side by side. "Link work" is blue text under the work.
- The "..." menu shows when the pointer is on the row, or while the row is open.

What the rows save is the same as before. Some words change: "5 screens now · from 0 to 12", "Check-ins" in place of "History", and "1 task" in place of "1 tasks".

## Design

Both in `docs/rebuild/designs/36-key-result-rows/`.

| Picture | What it shows |
|---|---|
| `rows-light.png` and `rows-dark.png` | Three rows, the first one open |

Match the **three rows** and the **opened part**. The sidebar, the top of the page and the made-up names and numbers are not part of this plan.

Where the app differs from the pictures **on purpose**:

- The big percentage line ("13% of 3 key results") stays above the rows.
- The number box shows the current value in grey. Typing a new number and pressing Enter saves it.
- The "C" at the bottom right of the pictures is not built.

Not part of this plan: the check-in window, the "Add key result" window and the window that asks before deleting.

## Files you may edit

1. `src/renderer/features/goals/KeyResultRow.tsx`
2. `src/renderer/features/goals/KeyResultRow.module.css`
3. `src/renderer/features/goals/GoalDetail.module.css`
4. `src/renderer/styles/tokens.css`
5. `tests/unit/key-result-rows-look.test.ts` (new)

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
node scripts/rebuild/shot-screens.cjs p36-before goal-kr
```

Expected: the lines `saved goal-kr-closed`, `saved goal-kr-open`, `saved goal-kr-habit`, `saved goal-kr-menu`, `saved goal-kr-work`, then `10 pictures in docs\rebuild\shots\screens\p36-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/key-result-rows-look.test.ts` with exactly this content. It describes what must be built. Do not change it later.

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

describe("A goal's key results", () => {
  const row = read('KeyResultRow.tsx');
  const css = read('KeyResultRow.module.css');

  it('shows each one as a row with a square mark and a button that opens it', () => {
    expect(row).toContain('<ProgressMark');
    expect(row).not.toContain('ProgressRing');
    expect(row).toContain('aria-expanded={expanded}');
    expect(row).toContain('now · from');
    expect(rule(css, '.krContainer')).toContain('border-bottom');
  });

  it('opens in place with the number, the check-ins and then the work', () => {
    expect(row).toContain('Update number');
    expect(row).toContain('Linked work');
    expect(row).toContain('Link work');
    expect(row.indexOf('Check-ins</h3>')).toBeGreaterThan(0);
    expect(row.indexOf('Check-ins</h3>')).toBeLessThan(row.indexOf("'Supporting work'"));
  });

  it('keeps its menu from opening the row', () => {
    expect(row).toContain('onClick={(e) => e.stopPropagation()}');
  });
});
```

### Step 3: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-ring-size: var(--checkbox-size);
```

With:

```css
  --goal-ring-size: var(--checkbox-size);
  --goal-kr-height: 58px;           /* a closed key result row */
  --goal-kr-mark-width: 22px;
  --goal-kr-mark-height: 17px;
  --goal-kr-tick: 18px;             /* a habit's "done today" circle */
  --goal-kr-chevron: 16px;
  --goal-kr-number-width: 200px;    /* the "Update number" part of an open row */
  --goal-kr-input-width: 150px;
  --goal-kr-column-width: 220px;    /* check-ins and work move under each other below this */
```

### Step 4: the rows sit flat on the page

All of this step is in `src/renderer/features/goals/GoalDetail.module.css`.

Replace:

```css
.krList {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0 calc(-1 * var(--space-3));
}
```

With:

```css
.krList {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
}
```

### Step 5: the row's styles

**Replace the whole file** `src/renderer/features/goals/KeyResultRow.module.css` with:

```css
/* One key result on a goal's page: a row that opens in place */

.krContainer {
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid var(--border-subtle);
}

.krHeader {
  display: grid;
  grid-template-columns:
    var(--goal-kr-mark-width) minmax(0, 1fr) var(--goal-col-menu) var(--goal-col-state)
    var(--goal-col-percent) var(--goal-kr-chevron);
  align-items: center;
  column-gap: var(--goal-row-gap);
  min-height: var(--goal-kr-height);
  margin: 0 calc(-1 * var(--goal-row-bleed));
  padding: var(--space-2) var(--goal-row-bleed);
  border-radius: var(--goal-row-radius);
  cursor: pointer;
  user-select: none;
}

.krHeader:hover,
.krHeader.open {
  background-color: var(--surface-hover);
}

.mark {
  display: flex;
  justify-content: center;
}

.mark > svg {
  width: var(--goal-kr-mark-width);
  height: var(--goal-kr-mark-height);
}

.habitCheckBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--goal-kr-tick);
  height: var(--goal-kr-tick);
  padding: 0;
  background: transparent;
  border: var(--checkbox-border-width) solid var(--checkbox-border);
  border-radius: var(--radius-full);
  color: var(--text-on-accent);
  cursor: pointer;
}

.habitCheckBtn:hover {
  border-color: var(--accent-active);
}

.habitChecked {
  background-color: var(--accent-active);
  border-color: var(--accent-active);
}

.habitCheckBtn svg,
.taskDot svg {
  width: var(--space-3);
  height: var(--space-3);
}

.krInfo {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.title,
.subtitle,
.linkedName {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title {
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
}

.subtitle {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.menu {
  display: flex;
  justify-content: center;
}

.menuTriggerBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--goal-col-menu);
  height: var(--goal-col-menu);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-secondary);
  cursor: pointer;
  opacity: 0;
}

.krHeader:hover .menuTriggerBtn,
.krHeader.open .menuTriggerBtn,
.menuTriggerBtn:focus-visible,
.menuTriggerBtn[data-state='open'] {
  opacity: 1;
}

.menuTriggerBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.status {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  text-align: right;
  white-space: nowrap;
}

.atRisk {
  color: var(--goal-warning-text);
}

.offTrack {
  color: var(--color-danger);
}

.percent {
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.chevron {
  display: flex;
  justify-content: center;
  width: var(--goal-kr-chevron);
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-tertiary);
  cursor: pointer;
}

/* The opened part */
.expandedWrapper {
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows var(--motion-slow) var(--ease-out),
    opacity var(--motion-default) var(--ease-out);
  opacity: 1;
}

.expandedWrapper[data-collapsed='true'] {
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: grid-template-rows var(--motion-slow) var(--ease-out),
    opacity var(--motion-default) var(--ease-out), visibility 0s var(--motion-slow);
}

.expandedInner {
  overflow: hidden;
  min-height: 0;
}

/* The parts sit side by side and move under each other in a narrow window */
.expandedContent {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-4) var(--space-6);
  padding: var(--space-3) 0 var(--space-4)
    calc(var(--goal-kr-mark-width) + var(--goal-row-gap));
}

.numberSection {
  flex: 0 0 var(--goal-kr-number-width);
}

.section {
  display: flex;
  flex: 1 1 var(--goal-kr-column-width);
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.headingRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  align-self: stretch;
  gap: var(--space-3);
}

.heading {
  margin: 0 0 var(--space-2);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}

.sparkline {
  flex-shrink: 0;
}

.numberBox {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: var(--goal-kr-input-width);
  height: var(--space-8);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--dialog-button-radius);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.numberBox:focus-within {
  border-color: var(--accent);
}

.numberInput {
  flex: 1;
  width: 100%;
  min-width: 0;
  padding: 0;
  background: transparent;
  border: none;
  outline: none;
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  appearance: textfield;
}

.numberInput::-webkit-inner-spin-button,
.numberInput::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}

.numberInput::placeholder {
  color: var(--text-tertiary);
}

.checkIn,
.quiet {
  margin: 0 0 var(--space-1);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.checkIn {
  color: var(--text-secondary);
}

.note,
.quiet {
  color: var(--text-tertiary);
}

.note {
  display: block;
}

.linkedRow {
  display: flex;
  align-items: center;
  align-self: stretch;
  gap: var(--space-2);
  min-height: var(--space-8);
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-primary);
  font-size: var(--text-base);
}

.linkedIcon {
  display: inline-flex;
  flex: none;
  justify-content: center;
  width: var(--space-4);
  color: var(--text-secondary);
}

.taskDot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--checkbox-size-sm);
  height: var(--checkbox-size-sm);
  box-sizing: border-box;
  border: var(--checkbox-border-width) solid var(--checkbox-border);
  border-radius: var(--radius-full);
  color: var(--text-on-accent);
}

.taskDone {
  background-color: var(--accent-active);
  border-color: var(--accent-active);
}

.linkedName {
  flex: 1;
  min-width: 0;
}

.linkedRowDone .linkedName {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

.linkedMeta {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.unlinkBtn {
  display: flex;
  align-items: center;
  padding: var(--space-0-5);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-tertiary);
  cursor: pointer;
  opacity: 0;
}

.linkedRow:hover .unlinkBtn,
.unlinkBtn:focus-visible {
  opacity: 1;
}

.unlinkBtn:hover {
  color: var(--color-danger);
}

.linkWorkBtn {
  margin-top: var(--space-1);
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-link);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
}

.linkWorkBtn:hover {
  text-decoration: underline;
}
```

### Step 6: the row

**Replace the whole file** `src/renderer/features/goals/KeyResultRow.tsx` with:

```tsx
import React, { useState } from 'react';
import type { KeyResult, KRCheckIn } from '@shared/types/KeyResult.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { WorkPickerPopover } from './WorkPickerPopover.js';
import { KeyResultModal } from './KeyResultModal.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import styles from './KeyResultRow.module.css';

const STATUS_TEXT = { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' };

function Sparkline({ entries }: { entries: KRCheckIn[] }) {
  if (entries.length < 2) return null;
  // Chronological order: oldest to newest
  const sorted = [...entries].sort((a, b) => a.checked_in_on.localeCompare(b.checked_in_on));
  const values = sorted
    .map((e) => e.value)
    .filter((v): v is number => v !== null && typeof v === 'number' && !isNaN(v));
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 120;
  const height = 24;
  const pad = 3;
  const points = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.sparkline}>
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export interface KeyResultRowProps {
  keyResult: KeyResult;
}

export const KeyResultRow: React.FC<KeyResultRowProps> = ({ keyResult }) => {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [quickValue, setQuickValue] = useState('');

  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const updateKeyResult = useOkrStore((s) => s.updateKeyResult);
  const deleteKeyResult = useOkrStore((s) => s.deleteKeyResult);
  const recordCheckIns = useOkrStore((s) => s.recordCheckIns);
  const toggleHabitLog = useOkrStore((s) => s.toggleHabitLog);
  const checkInsByKeyResultId = useOkrStore((s) => s.checkInsByKeyResultId);
  const habitLogsByKeyResultId = useOkrStore((s) => s.habitLogsByKeyResultId);

  const updateTask = useTaskStore((s) => s.updateTask);
  const updateProject = useProjectStore((s) => s.updateProject);

  const progress = metrics.krProgressMap.get(keyResult.id) ?? 0;
  const workRollup = metrics.workRollups.get(keyResult.id);
  const habitStat = metrics.habitStatsMap.get(keyResult.id);

  const checkIns = checkInsByKeyResultId[keyResult.id] || [];
  const habitLogs = habitLogsByKeyResultId[keyResult.id] || [];
  const isHabitDoneToday = habitLogs.some((l) => l.log_date === todayStr);
  const unit = keyResult.unit ? ` ${keyResult.unit}` : '';
  const linkedTasks = workRollup?.tasks ?? [];
  const linkedProjects = workRollup?.projects ?? [];

  const handleToggleHabitToday = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await toggleHabitLog(keyResult.id, todayStr);
  };

  const handleUnlinkTask = async (taskId: string) => {
    await updateTask({ id: taskId, key_result_id: null });
  };

  const handleUnlinkProject = async (projectId: string) => {
    await updateProject(projectId, { key_result_id: null });
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete key result "${keyResult.title}"?`)) {
      await deleteKeyResult(keyResult.id);
    }
  };

  const handleNumberKey = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const num = Number(quickValue);
    if (!isNaN(num) && quickValue.trim() !== '') {
      await recordCheckIns(
        [
          {
            keyResultId: keyResult.id,
            value: num,
            status: keyResult.status || 'on_track',
            note: null,
          },
        ],
        todayStr
      );
      setQuickValue('');
    }
  };

  const valueText = () => {
    if (keyResult.kind === 'metric') {
      return `${keyResult.current_value}${unit} now · from ${keyResult.start_value} to ${keyResult.target_value}`;
    }
    if (keyResult.kind === 'work') {
      const done = workRollup?.done ?? 0;
      const total = workRollup?.total ?? 0;
      return `${done} of ${total} ${total === 1 ? 'task' : 'tasks'} done`;
    }
    const streak = habitStat?.weekStreak ?? 0;
    const weekText = `${habitStat?.weekCount ?? 0} of ${keyResult.target_value} this week`;
    return streak > 0 ? `${weekText} · ${streak} week streak` : weekText;
  };

  const statusClass =
    keyResult.status === 'at_risk'
      ? styles.atRisk
      : keyResult.status === 'off_track'
        ? styles.offTrack
        : '';

  const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'edit-kr',
      label: 'Edit',
      icon: <ProjectMenuIcon name="edit" />,
      onClick: () => setIsEditing(true),
    },
    {
      id: 'delete-kr',
      label: 'Delete',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      onClick: handleDelete,
    },
  ];

  return (
    <div className={styles.krContainer}>
      <div
        className={`${styles.krHeader} ${expanded ? styles.open : ''}`}
        onClick={() => setExpanded(!expanded)}
      >
        <span className={styles.mark}>
          {keyResult.kind === 'habit' ? (
            <button
              type="button"
              className={`${styles.habitCheckBtn} ${isHabitDoneToday ? styles.habitChecked : ''}`}
              onClick={handleToggleHabitToday}
              title={isHabitDoneToday ? 'Completed today' : 'Mark completed today'}
              aria-label={`Done today: ${keyResult.title}`}
              aria-pressed={isHabitDoneToday}
            >
              {isHabitDoneToday && <ProjectMenuIcon name="check" />}
            </button>
          ) : (
            <ProgressMark progress={progress} />
          )}
        </span>

        <div className={styles.krInfo}>
          <span className={styles.title}>{keyResult.title}</span>
          <span className={styles.subtitle}>{valueText()}</span>
        </div>

        {/* A click in the menu must not also open the row */}
        <span className={styles.menu} onClick={(e) => e.stopPropagation()}>
          <DropdownMenu
            trigger={
              <button type="button" className={styles.menuTriggerBtn} aria-label="Key result options">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                  <circle cx="5" cy="12" r="1" />
                </svg>
              </button>
            }
            items={menuItems}
          />
        </span>

        <span className={`${styles.status} ${statusClass}`}>
          {keyResult.status ? STATUS_TEXT[keyResult.status] : 'No check-in yet'}
        </span>
        <span className={styles.percent}>{progress}%</span>

        {/* Its click reaches the row, which opens and closes */}
        <button
          type="button"
          className={styles.chevron}
          aria-expanded={expanded}
          aria-label={`Details of ${keyResult.title}`}
        >
          <ProjectMenuIcon name={expanded ? 'down' : 'chevron'} />
        </button>
      </div>

      <div className={styles.expandedWrapper} data-collapsed={!expanded} aria-hidden={!expanded}>
        <div className={styles.expandedInner}>
          <div className={styles.expandedContent}>
            {keyResult.kind === 'metric' && (
              <section className={styles.numberSection}>
                <h3 className={styles.heading}>Update number</h3>
                <label className={styles.numberBox}>
                  <input
                    type="number"
                    className={styles.numberInput}
                    aria-label="Update number"
                    placeholder={String(keyResult.current_value)}
                    value={quickValue}
                    onChange={(e) => setQuickValue(e.target.value)}
                    onKeyDown={handleNumberKey}
                  />
                  {keyResult.unit && <span>{keyResult.unit}</span>}
                </label>
              </section>
            )}

            <section className={styles.section}>
              <div className={styles.headingRow}>
                <h3 className={styles.heading}>Check-ins</h3>
                {checkIns.length >= 2 && <Sparkline entries={checkIns} />}
              </div>
              {checkIns.slice(0, 3).map((ci) => (
                <p key={ci.id} className={styles.checkIn}>
                  {[
                    formatDueLabel(ci.checked_in_on)?.label ?? ci.checked_in_on,
                    ci.value === null ? '' : `${ci.value}${unit}`,
                    STATUS_TEXT[ci.status],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {ci.note && <span className={styles.note}>{ci.note}</span>}
                </p>
              ))}
              {checkIns.length === 0 && <p className={styles.quiet}>No check-ins yet.</p>}
            </section>

            <section className={styles.section}>
              <h3 className={styles.heading}>
                {keyResult.kind === 'work' ? 'Linked work' : 'Supporting work'}
              </h3>

              {linkedProjects.map((p) => (
                <div key={p.id} className={styles.linkedRow}>
                  <span className={styles.linkedIcon}>
                    <ProjectMenuIcon name="folder" />
                  </span>
                  <span className={styles.linkedName}>{p.name}</span>
                  <span className={styles.linkedMeta}>Project</span>
                  <button
                    type="button"
                    className={styles.unlinkBtn}
                    onClick={() => handleUnlinkProject(p.id)}
                    title="Unlink project"
                    aria-label={`Unlink project ${p.name}`}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              ))}

              {linkedTasks.map((t) => {
                const isDone = Boolean(t.is_completed);
                return (
                  <div
                    key={t.id}
                    className={`${styles.linkedRow} ${isDone ? styles.linkedRowDone : ''}`}
                  >
                    <span className={styles.linkedIcon}>
                      <span className={`${styles.taskDot} ${isDone ? styles.taskDone : ''}`}>
                        {isDone && <ProjectMenuIcon name="check" />}
                      </span>
                    </span>
                    <span className={styles.linkedName}>{t.title}</span>
                    <button
                      type="button"
                      className={styles.unlinkBtn}
                      onClick={() => handleUnlinkTask(t.id)}
                      title="Unlink task"
                      aria-label={`Unlink task ${t.title}`}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                );
              })}

              {linkedTasks.length === 0 && linkedProjects.length === 0 && (
                <p className={styles.quiet}>No linked tasks or projects yet.</p>
              )}

              <WorkPickerPopover
                keyResultId={keyResult.id}
                trigger={
                  <button type="button" className={styles.linkWorkBtn}>
                    Link work
                  </button>
                }
              />
            </section>
          </div>
        </div>
      </div>

      {/* Edit key result modal */}
      <KeyResultModal
        open={isEditing}
        onOpenChange={setIsEditing}
        objectiveId={keyResult.objective_id}
        initialKeyResult={keyResult}
        onSave={async (fields) => {
          await updateKeyResult(keyResult.id, fields);
          setIsEditing(false);
        }}
      />
    </div>
  );
};

export default KeyResultRow;
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p36-after goal-kr
```

Expected: the same five `saved` lines as in step 1, then `10 pictures in docs\rebuild\shots\screens\p36-after`.

## Common mistakes to avoid

- Deleting `ProgressRing.tsx`. The row no longer uses it, but a test still does.
- Removing `onClick={(e) => e.stopPropagation()}` from around the menu. Without it, using the menu also opens or closes the row.
- Building the two-column page with a chart. The owner chose rows.
- Writing a colour or size that is not a token.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M`, and the new test marked `??` |
| `git diff --numstat -- src tests` | `0  2` GoalDetail.module.css, `216  229` KeyResultRow.module.css, `159  197` KeyResultRow.tsx, `8  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 230 files and 1872 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `goal-kr-closed-light.png` in `p36-after` with `p36-before` and `rows-light.png` | Flat rows with thin lines between them and no rings or boxes; a square mark (a round tick for a habit); the name with a grey line under it; on the right the status, the percentage and a small arrow |
| Compare `goal-kr-open-light.png` in `p36-after` with `rows-light.png` | The open row is grey, with "..." and a down arrow; under it "Update number", "Check-ins" and "Supporting work" side by side, and "Link work" in blue |
| Open `goal-kr-habit-light.png` in `p36-after` | An open habit has a round tick and no "Update number" |
| Open `goal-kr-menu-light.png` in `p36-after` | A menu with an edit item and a delete item, each with an icon |
| Open `goal-kr-work-light.png` in `p36-after` | Under "Linked work": a project line with a folder icon, then four task lines, two of them ticked and crossed through |
| Open the five `-dark.png` pictures in `p36-after` | The same on dark grey; text, icons and lines can be seen |

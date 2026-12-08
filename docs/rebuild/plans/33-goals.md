# Plan 33: the Goals list

Follow `AGENTS.md` at the project root.

## Goal

Make the list of goals match the design.

- A large "Goals" title with the "Goals" and "Habits" tabs under it, and search at the right. The grey tab bar goes.
- Goals are rows with a line between them, not boxes. Progress is a square mark, like the one beside a project in the sidebar.
- The state ("Behind pace", "Overdue by 3d", "Paused") is plain coloured text.
- A **"New goal"** bar across the bottom replaces the "New goal" button.
- Completed and archived goals are quieter and no longer struck out.
- The menu on a goal has an icon beside each choice.

Nothing about how goals are saved or counted changes.

## Design

All in `docs/rebuild/designs/33-goals/`.

| Picture | What it shows |
|---|---|
| `goals-light.png` and `-dark.png` | The list, with the pointer on the first goal |
| `sections-closed-...` | With "Completed" and "Archived" closed |
| `sections-open-...` | With them open |
| `row-menu-...` | The menu on a goal |
| `empty-...` | No goals yet |

The designs show things this plan does **not** build. Leave them out:

- A three-dots button at the top right.
- "next check-in 25 Nov" and "Completed 24 Sep" in the second line of a goal. The line keeps saying the number of key results, the period and how often to check in.
- "Check in" showing only under the pointer. It stays visible, and is blue when a check-in is due.

Not part of this plan: the Habits tab's contents, a goal's own page, the New goal window and the check-in window.

## Files you may edit

1. `src/renderer/features/goals/GoalsView.tsx`
2. `src/renderer/features/goals/GoalsView.module.css`
3. `src/renderer/features/goals/GoalRow.tsx`
4. `src/renderer/features/goals/GoalRow.module.css`
5. `src/renderer/features/projects/ProjectMenuIcons.tsx`
6. `src/renderer/styles/tokens.css`
7. `tests/unit/goals-list-look.test.ts` (new)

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
node scripts/rebuild/shot-screens.cjs p33-before goals habits new-goal
```

Expected: the lines `saved empty-goals`, `saved sidebar-collapsed-goals`, `saved goals`, `saved goals-row-menu`, `saved habits`, `saved new-goal`, `saved goals-sections`, then `14 pictures in docs\rebuild\shots\screens\p33-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/goals-list-look.test.ts` with exactly this content. It describes what the list must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const view = read('features/goals/GoalsView.tsx');
const row = read('features/goals/GoalRow.tsx');
const viewCss = read('features/goals/GoalsView.module.css');
const rowCss = read('features/goals/GoalRow.module.css');
const tokens = read('styles/tokens.css');

describe('The Goals list', () => {
  it('has its tabs under the title and a "New goal" bar at the bottom', () => {
    expect(view).toContain('styles.newGoalBar');
    expect(view).toContain('<header className={styles.header}>');
    expect(view).not.toContain('topTabBar');
    expect(view).not.toContain('createBtnQuiet');
    expect(view).not.toContain('style={{');
  });

  it('draws progress as the square mark of the sidebar', () => {
    expect(row).toContain('<ProgressMark');
    expect(row).not.toContain('ProgressRing');
  });

  it('separates rows with lines, not boxes or struck out titles', () => {
    expect(rowCss).toContain('.goalRow + .goalRow::before');
    expect(rowCss).not.toContain('line-through');
    expect(rowCss).not.toContain('statePill');
  });

  it('only uses names that tokens.css defines', () => {
    const used = [...`${viewCss}${rowCss}`.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});
```

### Step 3: three more icons

All of this step is in `src/renderer/features/projects/ProjectMenuIcons.tsx`.

Replace:

```tsx
  down: <path d="m6 9 6 6 6-6" />,
};
```

With:

```tsx
  down: <path d="m6 9 6 6 6-6" />,
  done: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  pause: <path d="M9 5v14M15 5v14" />,
  play: <path d="m8 5 11 7-11 7z" />,
};
```

### Step 4: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --goal-row-height: var(--task-height-cozy);
```

With:

```css
  --goal-row-height: 68px;
  --goal-row-past-height: 56px;     /* completed and archived goals */
  --goal-row-past-padding: 7px;
  --goal-row-bleed: 10px;           /* the hover background reaches past the text by this */
  --goal-row-radius: 9px;
  --goal-row-gap: 14px;
  --goal-col-mark: 30px;
  --goal-col-state: 110px;
  --goal-col-checkin: 120px;
  --goal-col-percent: 56px;
  --goal-col-menu: 30px;
  --goal-mark-width: 33px;          /* draws a square about as large as the title and details */
  --goal-mark-height: 26px;
  --goal-mark-nudge: 3px;           /* lines the square up with the page title */
  --goal-title-size: calc(var(--text-base) + 1.5px);
  --goal-percent-size: calc(var(--text-base) + 3px);
  --goal-small-size: calc(var(--text-base) - 1px);
  --goal-button-height: 30px;
  --goal-tab-height: 26px;
  --goal-tab-gap: 18px;
  --goal-menu-width: 212px;
  --goal-warning-text: color-mix(in srgb, var(--color-warning) 62%, var(--text-primary));
```

### Step 5: the rows' styles

**Replace the whole file** `src/renderer/features/goals/GoalRow.module.css` with:

```css
.goalRow {
  position: relative;
  display: grid;
  grid-template-columns:
    var(--goal-col-mark) minmax(0, 1fr) minmax(0, var(--goal-col-state))
    minmax(auto, var(--goal-col-checkin)) var(--goal-col-percent) var(--goal-col-menu);
  align-items: center;
  column-gap: var(--goal-row-gap);
  min-height: var(--goal-row-height);
  margin: 0 calc(-1 * var(--goal-row-bleed));
  padding: var(--goal-row-bleed);
  border-radius: var(--goal-row-radius);
  cursor: pointer;
  user-select: none;
}

.goalRow:hover,
.goalRow:has([data-state='open']) {
  background: var(--surface-hover);
}

/* The line between two rows, as wide as the page's other lines */
.goalRow + .goalRow::before {
  content: '';
  position: absolute;
  top: 0;
  right: var(--goal-row-bleed);
  left: var(--goal-row-bleed);
  border-top: 1px solid var(--border-subtle);
}

.goalRow .mark {
  width: var(--goal-mark-width);
  height: var(--goal-mark-height);
  margin-left: calc(-1 * var(--goal-mark-nudge));
}

.goalRow .mark rect {
  stroke-width: 0.9;
}

.info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.title,
.details {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title {
  color: var(--text-primary);
  font-size: var(--goal-title-size);
  font-weight: var(--weight-semibold);
}

.details {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.state {
  color: var(--goal-warning-text);
  font-size: var(--goal-small-size);
  text-align: right;
}

.stateDanger {
  color: var(--color-danger);
}

.stateQuiet {
  color: var(--text-tertiary);
}

.checkInSlot {
  display: flex;
  justify-content: flex-end;
}

.checkInBtn {
  height: var(--goal-button-height);
  padding: 0 var(--space-3);
  background: var(--surface-base);
  border: 1px solid var(--border-default);
  border-radius: var(--view-tool-radius);
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--goal-small-size);
  font-weight: var(--weight-medium);
  white-space: nowrap;
  cursor: pointer;
}

.checkInBtn:hover {
  background: var(--surface-hover);
}

.checkInDue,
.checkInDue:hover {
  background: var(--accent-active);
  border-color: var(--accent-active);
  color: var(--text-on-accent);
}

.checkInDue:hover {
  opacity: 0.9;
}

.percent {
  color: var(--text-primary);
  font-size: var(--goal-percent-size);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.menuSlot {
  display: flex;
  justify-content: flex-end;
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

.goalRow:hover .menuTriggerBtn,
.menuTriggerBtn:focus-visible,
.menuTriggerBtn[data-state='open'] {
  opacity: 1;
}

.menuTriggerBtn:hover,
.menuTriggerBtn[data-state='open'] {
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

/* Completed and archived goals stand back */
.past {
  min-height: var(--goal-row-past-height);
  padding-block: var(--goal-row-past-padding);
}

.past .title,
.past .percent {
  color: var(--text-secondary);
}

.past .mark {
  color: var(--text-tertiary);
}
```

### Step 6: a row

**Replace the whole file** `src/renderer/features/goals/GoalRow.tsx` with:

```tsx
import React from 'react';
import type { Objective } from '@shared/types/index.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { currentQuarter } from '@shared/utils/okr.js';
import styles from './GoalRow.module.css';

export interface GoalRowProps {
  objective: Objective;
  onClick: () => void;
  onCheckInClick: () => void;
}

export const GoalRow: React.FC<GoalRowProps> = ({
  objective,
  onClick,
  onCheckInClick,
}) => {
  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const updateObjective = useOkrStore((s) => s.updateObjective);
  const deleteObjective = useOkrStore((s) => s.deleteObjective);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);

  const keyResults = Object.values(keyResultsById).filter(
    (kr) => kr.objective_id === objective.id
  );

  const progress = metrics.objectiveProgressMap.get(objective.id) ?? 0;
  const state = metrics.objectiveStateMap.get(objective.id);
  const due = metrics.objectiveDueMap.get(objective.id);

  const isCompleted = objective.status === 'completed';
  const isPast = isCompleted || objective.status === 'archived';
  const isDueOrOverdue = due?.isDue || due?.isOverdue;

  const handleStatusChange = async (newStatus: Objective['status']) => {
    await updateObjective(objective.id, { status: newStatus });
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete goal "${objective.title}"?`)) {
      await deleteObjective(objective.id);
    }
  };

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
      onClick: () =>
        handleStatusChange(objective.status === 'paused' ? 'active' : 'paused'),
    },
    {
      id: 'toggle-archive',
      label: objective.status === 'archived' ? 'Unarchive goal' : 'Archive goal',
      icon: <ProjectMenuIcon name="archive" />,
      onClick: () =>
        handleStatusChange(objective.status === 'archived' ? 'active' : 'archived'),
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

  const renderState = () => {
    // A finished or archived goal has nothing left to warn about
    if (!state || isPast) return <span />;
    let className = styles.state;
    let label = '';

    switch (state) {
      case 'overdue':
        className += ` ${styles.stateDanger}`;
        label = `Overdue by ${due?.daysOverdue || 1}d`;
        break;
      case 'due':
        label = 'Check-in due';
        break;
      case 'off_track':
        className += ` ${styles.stateDanger}`;
        label = 'Off track';
        break;
      case 'at_risk':
        label = 'At risk';
        break;
      case 'behind_pace':
        label = 'Behind pace';
        break;
      case 'paused':
        className += ` ${styles.stateQuiet}`;
        label = 'Paused';
        break;
      case 'ended':
        className += ` ${styles.stateQuiet}`;
        label = 'Period ended';
        break;
    }

    return <span className={className}>{label}</span>;
  };

  const period =
    objective.period_kind === 'quarter'
      ? currentQuarter(objective.period_start).label
      : `${formatDueLabel(objective.period_start)?.label ?? objective.period_start} to ${formatDueLabel(objective.period_end)?.label ?? objective.period_end}`;

  const cadence =
    objective.cadence === 'daily'
      ? 'Check in daily'
      : objective.cadence === 'weekly'
        ? 'Check in weekly'
        : objective.cadence === 'biweekly'
          ? 'Check in every 2 weeks'
          : 'Check in monthly';

  const details = [
    `${keyResults.length} ${keyResults.length === 1 ? 'key result' : 'key results'}`,
    period,
    // Only a running goal asks for check-ins
    ...(objective.status === 'active' ? [cadence] : []),
  ].join(' · ');

  return (
    <div className={`${styles.goalRow} ${isPast ? styles.past : ''}`} onClick={onClick}>
      <ProgressMark progress={progress} className={styles.mark} />

      <div className={styles.info}>
        <span className={styles.title}>{objective.title}</span>
        <span className={styles.details}>{details}</span>
      </div>

      {renderState()}

      <span className={styles.checkInSlot}>
        {objective.status === 'active' && keyResults.length > 0 && (
          <button
            type="button"
            className={`${styles.checkInBtn} ${isDueOrOverdue ? styles.checkInDue : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onCheckInClick();
            }}
          >
            Check in
          </button>
        )}
      </span>

      <span className={styles.percent}>{progress}%</span>

      <span className={styles.menuSlot} onClick={(e) => e.stopPropagation()}>
        <DropdownMenu
          className={styles.menu}
          trigger={
            <button type="button" className={styles.menuTriggerBtn} aria-label="Goal options">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
                <circle cx="5" cy="12" r="1" />
              </svg>
            </button>
          }
          items={menuItems}
        />
      </span>
    </div>
  );
};

export default GoalRow;
```

### Step 7: the screen's styles

**Replace the whole file** `src/renderer/features/goals/GoalsView.module.css` with:

```css
.pageContainer {
  position: relative; /* Holds the "New goal" bar */
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  font-family: var(--font-body);
  color: var(--text-primary);
  background-color: var(--background-main);
}

.header {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  margin: var(--view-header-padding-top) var(--view-padding-x) var(--view-header-padding-bottom);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.titleArea {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
  /* The line stays put when the Habits tab is switched off */
  min-height: calc(var(--view-title-leading) + var(--view-title-gap) + var(--goal-tab-height));
}

.title {
  margin: 0;
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
}

.tabList {
  display: flex;
  gap: var(--goal-tab-gap);
}

.tabItem {
  height: var(--goal-tab-height);
  padding: 0;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--goal-small-size);
  cursor: pointer;
}

.tabItem:hover {
  color: var(--text-primary);
}

.tabItemActive {
  border-bottom-color: var(--text-primary);
  color: var(--text-primary);
  font-weight: var(--weight-medium);
}

.headerControls {
  display: flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

.habits {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}

.scrollArea {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin-bottom: var(--new-task-bar-height);
  padding: var(--goal-row-gap) var(--view-padding-x) var(--space-6);
  overflow-y: auto;
}

.goalList {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
}

.empty {
  margin: auto 0;
}

/* Completed and Archived */
.section {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  margin-top: var(--space-2);
}

.sectionToggle {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: var(--space-2);
  height: var(--space-8);
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
}

.sectionToggle:hover {
  color: var(--text-primary);
}

.sectionToggle svg {
  width: var(--space-3);
  height: var(--space-3);
}

/* The "New goal" bar, drawn like the "New task" bar of a list */
.newGoalBar {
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

.newGoalBar:hover {
  color: var(--text-primary);
}

/* The class is named twice to win over the app-wide focus ring, which would be cut off here. */
.newGoalBar.newGoalBar:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
}

.newGoalPlus {
  display: inline-flex;
  flex: none;
  justify-content: center;
  width: var(--new-task-icon-width);
  color: var(--accent-active);
}

.newGoalKey {
  min-width: var(--new-task-key-width);
  margin-left: auto;
  padding: 0 var(--new-task-key-padding);
  border: 1px solid var(--border-default);
  border-radius: var(--new-task-key-radius);
  color: var(--text-tertiary);
  font-family: var(--font-body);
  font-size: var(--new-task-key-size);
  font-weight: var(--weight-medium);
  line-height: var(--new-task-key-leading);
  text-align: center;
}
```

### Step 8: the screen

**Replace the whole file** `src/renderer/features/goals/GoalsView.tsx` with:

```tsx
import React, { useState, useEffect, useMemo } from 'react';
import type { Objective } from '@shared/types/index.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { GoalRow } from './GoalRow.js';
import { GoalDetail } from './GoalDetail.js';
import { CreateGoalModal } from './CreateGoalModal.js';
import { CheckInSheet } from './CheckInSheet.js';
import { HabitTracker } from './HabitTracker.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import styles from './GoalsView.module.css';

export function GoalsView(): React.ReactElement {
  const isHabitsEnabled = useModuleStore((state) => state.isEnabled('habit_tracker'));
  const [activeTab, setActiveTab] = useState<'goals' | 'habits'>('goals');
  const effectiveTab = isHabitsEnabled && activeTab === 'habits' ? 'habits' : 'goals';

  const objectivesById = useOkrStore((s) => s.objectivesById);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);
  const loadAll = useOkrStore((s) => s.loadAll);

  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [checkInObjective, setCheckInObjective] = useState<Objective | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allObjectives = useMemo(() => Object.values(objectivesById), [objectivesById]);

  // Search items setup
  const searchTasks = useMemo(
    () => allObjectives.map((o) => ({ id: o.id, title: o.title })),
    [allObjectives]
  );

  const getChildren = useMemo(() => {
    return (objectiveId: string) =>
      Object.values(keyResultsById)
        .filter((kr) => kr.objective_id === objectiveId)
        .map((kr) => ({ id: kr.id, title: kr.title }));
  }, [keyResultsById]);

  const search = useViewSearch({
    tasks: searchTasks,
    getChildren,
    viewKey: 'goals-view',
    viewName: 'Goals',
    enabled: effectiveTab === 'goals' && !selectedObjectiveId,
    onOpenTaskDetail: (id) => setSelectedObjectiveId(id),
  });

  const visibleObjectives = useMemo(() => {
    if (!search.query.trim()) return allObjectives;
    return allObjectives.filter((o) => search.isRowVisible(o.id));
  }, [allObjectives, search]);

  const activeGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'active' || o.status === 'paused'),
    [visibleObjectives]
  );

  const completedGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'completed'),
    [visibleObjectives]
  );

  const archivedGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'archived'),
    [visibleObjectives]
  );

  // Keyboard shortcut 'c' to create a goal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.key === 'c' || e.key === 'C') && !isInput && !e.metaKey && !e.ctrlKey && !isCreateOpen && !selectedObjectiveId) {
        e.preventDefault();
        setIsCreateOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, selectedObjectiveId]);

  // If a goal is selected, render GoalDetail full pane
  if (selectedObjectiveId) {
    return (
      <div className={styles.pageContainer}>
        <GoalDetail
          objectiveId={selectedObjectiveId}
          onBack={() => setSelectedObjectiveId(null)}
        />
      </div>
    );
  }

  const renderRows = (goals: Objective[]) => (
    <div className={styles.goalList}>
      {goals.map((obj) => (
        <GoalRow
          key={obj.id}
          objective={obj}
          onClick={() => setSelectedObjectiveId(obj.id)}
          onCheckInClick={() => setCheckInObjective(obj)}
        />
      ))}
    </div>
  );

  const renderPastSection = (
    label: string,
    goals: Objective[],
    isOpen: boolean,
    toggle: () => void
  ) =>
    goals.length > 0 && (
      <div className={styles.section}>
        <button type="button" className={styles.sectionToggle} aria-expanded={isOpen} onClick={toggle}>
          <ProjectMenuIcon name={isOpen ? 'down' : 'chevron'} />
          {label} ({goals.length})
        </button>
        {isOpen && renderRows(goals)}
      </div>
    );

  const hasPastGoals = completedGoals.length > 0 || archivedGoals.length > 0;

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.pageContainer}>
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>Goals</h1>
            {isHabitsEnabled && (
              <div className={styles.tabList}>
                <button
                  type="button"
                  className={`${styles.tabItem} ${effectiveTab === 'goals' ? styles.tabItemActive : ''}`}
                  onClick={() => setActiveTab('goals')}
                >
                  Goals
                </button>
                <button
                  type="button"
                  className={`${styles.tabItem} ${effectiveTab === 'habits' ? styles.tabItemActive : ''}`}
                  onClick={() => setActiveTab('habits')}
                >
                  Habits
                </button>
              </div>
            )}
          </div>

          {effectiveTab === 'goals' && (
            <div className={styles.headerControls}>
              <ViewSearch searchState={search} />
            </div>
          )}
        </header>

        {effectiveTab === 'habits' ? (
          <div className={styles.habits}>
            <HabitTracker />
          </div>
        ) : (
          <>
            <div className={styles.scrollArea}>
              {activeGoals.length > 0 ? (
                renderRows(activeGoals)
              ) : (
                <div className={hasPastGoals ? undefined : styles.empty}>
                  {!search.query.trim() ? (
                    <EmptyState
                      icon={
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                          <rect x="1" y="1" width="22" height="22" rx="3" />
                        </svg>
                      }
                      title="No goals yet"
                      description="Set one for this quarter, then add two or three key results."
                    />
                  ) : (
                    <EmptyState
                      icon={
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                          <circle cx="11" cy="11" r="7" />
                          <path d="m20 20-4-4" />
                        </svg>
                      }
                      title="No matching goals"
                      description="Try a different search term."
                    />
                  )}
                </div>
              )}

              {renderPastSection('Completed', completedGoals, showCompleted, () =>
                setShowCompleted((v) => !v)
              )}
              {renderPastSection('Archived', archivedGoals, showArchived, () =>
                setShowArchived((v) => !v)
              )}
            </div>

            <button type="button" className={styles.newGoalBar} onClick={() => setIsCreateOpen(true)}>
              <span className={styles.newGoalPlus}>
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
              <span>New goal</span>
              <kbd className={styles.newGoalKey} aria-hidden="true">
                C
              </kbd>
            </button>
          </>
        )}

        {/* Create Goal Modal */}
        <CreateGoalModal
          open={isCreateOpen}
          onOpenChange={setIsCreateOpen}
          onCreated={(newObj) => setSelectedObjectiveId(newObj.id)}
        />

        {/* Check-In Sheet */}
        {checkInObjective && (
          <CheckInSheet
            objective={checkInObjective}
            open={!!checkInObjective}
            onOpenChange={(open) => {
              if (!open) setCheckInObjective(null);
            }}
          />
        )}
      </div>
    </ViewSearchContext.Provider>
  );
}

export default GoalsView;
```

### Step 9: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p33-after goals habits new-goal
```

Expected: the same seven `saved` lines as step 1, then `14 pictures in docs\rebuild\shots\screens\p33-after`.

## Common mistakes to avoid

- Removing a `stopPropagation()` call. Without it, "Check in" and the three dots would also open the goal.
- Removing the `.menu.menu:focus-visible` or `.newGoalBar.newGoalBar:focus-visible` rule because the class is written twice. It is on purpose.
- Deleting `ProgressRing.tsx`. Other goal screens still use it.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly seven lines: six files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `115  111` GoalRow.module.css, `57  52` GoalRow.tsx, `106  146` GoalsView.module.css, `119  160` GoalsView.tsx, `8  0` ProjectMenuIcons.tsx, `22  1` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 227 files and 1860 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `goals-light.png` in `p33-after` with `p33-before` and the design picture | "Goals" large at the top left, "Goals" and "Habits" under it, a search icon at the right, a line; two goals with a square mark, name and one grey line, the state in colour, "Check in", a large percent; a line between them and no boxes; "New goal" and "C" along the bottom |
| Open `goals-row-menu-light.png` in `p33-after` | The first goal has a grey background; a menu with "Mark completed", "Pause goal", "Archive goal", a line and "Delete goal" in red, each with an icon |
| Open `goals-sections-light.png` in `p33-after` | "Completed (1)" and "Archived (1)" open, each with one quieter goal that is not struck out and has no "Check in" |
| Open `empty-goals-light.png` in `p33-after` | A square outline, "No goals yet", two lines of grey text, no button in the middle; the "New goal" bar below |
| Open `habits-light.png` in `p33-after` | "Goals" and the tabs with "Habits" underlined, then the habit tracker as before; no "New goal" bar |
| Open the `-dark.png` versions of those five pictures | The same on dark grey; text, marks and lines can be seen |

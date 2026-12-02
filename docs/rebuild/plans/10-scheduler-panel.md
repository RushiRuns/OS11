# Plan 10: the scheduler panel

Follow `AGENTS.md` at the project root. This is the fourth plan for the My Day screen.

## Goal

Make the scheduler panel (the "Today" panel that opens at the right of My Day) look like the design: a white panel, the same header as the list beside it, quiet hour labels, a flat grey block for each task with the priority as a small flag, and a blue "now" line with its time.

This changes how the panel looks only. It adds nothing new.

## Design

All in `docs/rebuild/designs/10-scheduler-panel/`.

| Picture | What it shows |
|---|---|
| `scheduler-light.png` and `scheduler-dark.png` | The whole panel: header, hours, "now" line, blocks, the dashed place where a dragged task lands |

Match the panel's **colour, header, hour labels, blocks, flags and "now" line**.

Where the app must differ from the pictures:

- The pictures have a round tick mark at the left of each block and a "To place (3)" bar at the bottom. Both are new behaviour and are **not** part of this plan. Draw neither.
- The header's second line reads `2h 30m planned • 2 not placed` in the app. **Keep the app's words.**
- The blocks start 8px nearer the hour labels than in the pictures, because the hour labels' width is also used by the dragging code. **Do not change it.**
- The app has a small remove mark in the top right of a block while the pointer is on it, and handles to change its length. **Keep both.** The flag disappears while the remove mark shows.

Not part of this plan: the suggestions panel (plan 11) and the task details panel. The column behind the suggestions panel is made white too, but the panel has its own grey background that covers it, so the suggestions panel does not change until plan 11.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/styles/layout.module.css`
3. `src/renderer/App.tsx`
4. `src/renderer/features/lists/scheduler/NowLine.tsx`
5. `src/renderer/features/lists/scheduler/TimeBlock.tsx`
6. `src/renderer/features/lists/scheduler/SchedulerHeader.tsx`
7. `src/renderer/features/lists/scheduler/SchedulerPanel.module.css`
8. `tests/unit/scheduler-panel-look.test.tsx` (new)

Nothing else.

## Steps

In steps 3 to 9:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- **Find the one line**: add the lines directly above that line.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p10-before my-day
```

Expected: four lines starting `saved `, then `8 pictures in docs\rebuild\shots\screens\p10-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/scheduler-panel-look.test.tsx` with exactly this content. It describes what the scheduler must draw. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TimeBlock } from '../../src/renderer/features/lists/scheduler/TimeBlock.js';
import { NowLine } from '../../src/renderer/features/lists/scheduler/NowLine.js';
import type { Task } from '../../src/shared/types/task.js';

const block = (priority: number): string =>
  renderToStaticMarkup(
    <TimeBlock
      task={
        {
          id: 'task-1',
          title: 'Design the sync pairing screen',
          priority,
          is_completed: 0,
          scheduled_start_min: 570,
          scheduled_duration_min: 60,
        } as Task
      }
    />
  );

describe('A block in the scheduler', () => {
  it.each([1, 2, 3, 4])('shows a flag for priority %i', (priority) => {
    const html = block(priority);

    expect(html).toContain(`data-priority="${priority}"`);
    expect(html).toContain('M5 3v18');
  });

  it('shows no flag without a priority', () => {
    expect(block(0)).not.toContain('M5 3v18');
  });

  it('still has its remove button', () => {
    expect(block(3)).toContain('aria-label="Remove time block: Design the sync pairing screen"');
  });
});

describe('The line for the time now', () => {
  it('names the time, without AM or PM', () => {
    const html = renderToStaticMarkup(<NowLine />);

    expect(html).toMatch(/>(1[0-2]|[1-9]):[0-5]\d</);
    expect(html).not.toMatch(/[AP]M/);
  });
});
```

### Step 3: the tokens

All of this step is in `src/renderer/styles/tokens.css`.

#### 3a: side panel sizes

Find the one line that reads `/* Task row */`.

Add these lines directly above it, followed by one empty line. Change no other line.

```css
  /* Side panels */
  --panel-title-size: calc(var(--text-base) + 6px);
  --scheduler-label-size: calc(var(--text-base) - 2.5px);
  --scheduler-now-height: 1.5px;
  --scheduler-dash-width: 1.5px;
```

### Step 4: a white column for the scheduler and suggestions

All of this step is in `src/renderer/styles/layout.module.css`.

#### 4a: the column's colour

Replace:

```css
.detailCol {
  background-color: var(--surface-raised);
  border-left: 1px solid var(--border-subtle);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
```

With:

```css
.detailCol {
  background-color: var(--surface-raised);
  border-left: 1px solid var(--border-subtle);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* The scheduler and the suggestions sit on the page's own colour; the task details stay grey. */
.detailCol[data-slot='scheduler'],
.detailCol[data-slot='suggestions'] {
  background-color: var(--surface-base);
}
```

### Step 5: say which panel the column holds

All of this step is in `src/renderer/App.tsx`.

#### 5a: the column

Replace:

```tsx
            <div className={layoutStyles.detailCol}>
```

With:

```tsx
            <div className={layoutStyles.detailCol} data-slot={rightSlotActive}>
```

### Step 6: the line for the time now

All of this step is in `src/renderer/features/lists/scheduler/NowLine.tsx`.

#### 6a: the label's text

Replace:

```tsx
  const top = currentMinutes * PIXELS_PER_MINUTE;
```

With:

```tsx
  const top = currentMinutes * PIXELS_PER_MINUTE;
  const hours = Math.floor(currentMinutes / 60) % 12 || 12;
  const label = `${hours}:${String(currentMinutes % 60).padStart(2, '0')}`;
```

#### 6b: draw the label

Replace:

```tsx
      <div className={styles.nowLineDot} />
```

With:

```tsx
      <span className={styles.nowLineLabel}>{label}</span>
      <div className={styles.nowLineDot} />
```

### Step 7: the flag on a block

All of this step is in `src/renderer/features/lists/scheduler/TimeBlock.tsx`.

#### 7a: the flag drawing

Replace:

```tsx
import styles from './SchedulerPanel.module.css';
```

With:

```tsx
import { CardGlyph } from '../../tasks/card-glyphs.js';
import styles from './SchedulerPanel.module.css';
```

#### 7b: the flag in the block

Replace:

```tsx
      {/* Remove button */}
```

With:

```tsx
      {task.priority > 0 && (
        <span className={styles.timeBlockFlag} aria-hidden="true">
          <CardGlyph name="flag" />
        </span>
      )}

      {/* Remove button */}
```

### Step 8: the header text

All of this step is in `src/renderer/features/lists/scheduler/SchedulerHeader.tsx`.

#### 8a: the planned time

Replace:

```tsx
            <span className={styles.plannedSummary}>{formatPlannedTime(plannedMinutes)}</span>
```

With:

```tsx
            <span>{formatPlannedTime(plannedMinutes)}</span>
```

#### 8b: the count of blocks not placed

Replace:

```tsx
              <span className={styles.unplacedCount}>• {unplacedCount} not placed</span>
```

With:

```tsx
              <span>• {unplacedCount} not placed</span>
```

### Step 9: the scheduler styles

All of this step is in `src/renderer/features/lists/scheduler/SchedulerPanel.module.css`.

#### 9a: the header

Replace:

```css
/* Header */
.header {
  height: var(--toolbar-height);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  z-index: var(--z-sticky);
  flex-shrink: 0;
}

.headerTitleRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}

.headerLeft {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-0-5);
}

.title {
  font-family: var(--font-body);
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  color: var(--text-primary);
  margin: 0;
}

.metaRow {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.plannedSummary {
  color: var(--accent);
  font-weight: var(--weight-medium);
}

.unplacedCount {
  color: var(--text-secondary);
}

.allPlaced {
  color: var(--color-success);
}

.closeButton {
  width: var(--space-7);
  height: var(--space-7);
  border-radius: var(--radius-sm);
  background: transparent;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color var(--transition-fast), background-color var(--transition-fast);
}

.closeButton:hover {
  color: var(--text-primary);
  background-color: var(--surface-hover);
}

.closeIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  stroke: currentColor;
}
```

With:

```css
/* Header */
.header {
  padding: var(--view-header-padding-top) var(--space-6) 0;
  flex-shrink: 0;
  z-index: var(--z-sticky);
}

.headerTitleRow {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.headerLeft {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
}

.title {
  font-family: var(--font-body);
  font-size: var(--panel-title-size);
  font-weight: var(--weight-bold);
  line-height: var(--view-title-leading);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
  margin: 0;
}

.metaRow {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-family: var(--font-body);
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.allPlaced {
  color: var(--color-success);
}

.closeButton {
  width: var(--view-tool-height);
  height: var(--view-tool-height);
  margin: var(--space-0-5) calc(-1 * var(--space-2)) 0 0;
  border-radius: var(--view-tool-radius);
  background: transparent;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color var(--transition-fast), background-color var(--transition-fast);
}

.closeButton:hover {
  color: var(--text-primary);
  background-color: var(--surface-hover);
}

.closeIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  stroke: currentColor;
}
```

#### 9b: the hour labels

Replace:

```css
.gutterLabel {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--text-secondary);
  letter-spacing: var(--tracking-wide);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
  user-select: none;
  transform: translateY(-50%);
  position: absolute;
  top: 0;
  right: var(--space-2);
}
```

With:

```css
.gutterLabel {
  font-family: var(--font-body);
  font-size: var(--scheduler-label-size);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
  user-select: none;
  transform: translateY(-50%);
  position: absolute;
  top: 0;
  right: var(--space-2);
}
```

#### 9c: no half-hour lines

Replace:

```css
.halfHourLine {
  position: absolute;
  top: var(--space-10);
  left: 0;
  right: var(--space-3);
  border-top: 1px dashed var(--border-subtle);
  opacity: 0.35;
}
```

With:

```css
.halfHourLine {
  display: none;
}
```

#### 9d: the line for the time now

Replace:

```css
/* NowLine */
.nowLineContainer {
  position: absolute;
  left: calc(var(--scheduler-gutter-width) + var(--space-2));
  right: var(--space-3);
  z-index: 18;
  pointer-events: none;
}

.nowLineDot {
  position: absolute;
  left: calc(var(--size-pill-dot) / -2);
  top: calc(var(--size-pill-dot) / -2 + var(--space-px) / 2);
  width: var(--size-pill-dot);
  height: var(--size-pill-dot);
  border-radius: var(--radius-full);
  background-color: var(--card-time);
}

.nowLineBar {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: var(--space-px);
  background-color: var(--card-time);
}
```

With:

```css
/* NowLine */
.nowLineContainer {
  position: absolute;
  left: calc(var(--scheduler-gutter-width) + var(--space-2));
  right: var(--space-3);
  z-index: 18;
  pointer-events: none;
}

.nowLineDot {
  position: absolute;
  left: calc(var(--size-pill-dot) / -2);
  top: calc(var(--size-pill-dot) / -2 + var(--scheduler-now-height) / 2);
  width: var(--size-pill-dot);
  height: var(--size-pill-dot);
  border-radius: var(--radius-full);
  background-color: var(--accent);
}

.nowLineBar {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: var(--scheduler-now-height);
  background-color: var(--accent);
}

.nowLineLabel {
  position: absolute;
  right: calc(100% + var(--space-2));
  top: calc(var(--scheduler-label-size) / -2);
  font-family: var(--font-body);
  font-size: var(--scheduler-label-size);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-none);
  color: var(--accent-active);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
```

#### 9e: the preview of a drop

Replace:

```css
  border: 1px dashed var(--accent);
  background-color: var(--accent-muted);
  pointer-events: none;
```

With:

```css
  border: var(--scheduler-dash-width) dashed var(--accent);
  pointer-events: none;
```

#### 9f: the time in the preview

Replace:

```css
  font-size: var(--text-xs);
  color: var(--card-time);
```

With:

```css
  font-size: var(--text-xs);
  color: var(--accent-active);
```

#### 9g: the block's colour

Replace:

```css
  background-color: var(--accent-muted);
  border: 1px solid var(--accent-border);
  z-index: 12;
```

With:

```css
  background-color: var(--surface-raised);
  z-index: 12;
```

#### 9h: the flag, hover and selected look

Replace:

```css
/* Priority Left Border Mapping */
.timeBlock[data-priority="1"] {
  border-left: var(--priority-border-width) solid var(--priority-low);
}

.timeBlock[data-priority="2"] {
  border-left: var(--priority-border-width) solid var(--priority-medium);
}

.timeBlock[data-priority="3"] {
  border-left: var(--priority-border-width) solid var(--priority-high);
}

.timeBlock[data-priority="4"] {
  border-left: var(--priority-border-width) solid var(--priority-critical);
}

/* When no priority, text is aligned identically via left padding on content */
.timeBlock:not([data-priority]) .timeBlockContent,
.timeBlock[data-priority="0"] .timeBlockContent {
  padding-left: calc(var(--priority-border-width) - var(--space-px));
}

/* Hover State */
.timeBlock:hover {
  border-top-color: var(--accent);
  border-right-color: var(--accent);
  border-bottom-color: var(--accent);
}

.timeBlock:not([data-priority]):hover,
.timeBlock[data-priority="0"]:hover {
  border-left-color: var(--accent);
}

/* Selected State */
.timeBlockSelected {
  border-top-color: var(--accent);
  border-right-color: var(--accent);
  border-bottom-color: var(--accent);
  box-shadow: var(--shadow-focus);
  z-index: var(--z-raised);
}

.timeBlockSelected:not([data-priority]),
.timeBlockSelected[data-priority="0"] {
  border-left-color: var(--accent);
}
```

With:

```css
/* The priority shows as a flag at the right of the block, hidden while the remove button is shown. */
.timeBlockFlag {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  display: inline-flex;
  transition: opacity var(--transition-fast);
}

.timeBlock[data-size="compact"] .timeBlockFlag {
  top: 50%;
  transform: translateY(-50%);
}

.timeBlock[data-priority="1"] .timeBlockFlag {
  color: var(--priority-low);
}

.timeBlock[data-priority="2"] .timeBlockFlag {
  color: var(--priority-medium);
}

.timeBlock[data-priority="3"] .timeBlockFlag {
  color: var(--priority-high);
}

.timeBlock[data-priority="4"] .timeBlockFlag {
  color: var(--priority-critical);
}

.timeBlock:hover .timeBlockFlag,
.timeBlock:focus-within .timeBlockFlag,
.timeBlockSelected .timeBlockFlag {
  opacity: 0;
}

/* Hover State */
.timeBlock:hover {
  box-shadow: inset 0 0 0 1px var(--border-default);
}

/* Selected State */
.timeBlock.timeBlockSelected {
  box-shadow: var(--shadow-focus);
  z-index: var(--z-raised);
}
```

#### 9i: the compact block keeps no room for a left edge

Replace:

```css
.timeBlock[data-size="compact"]:not([data-priority]) .timeBlockContent,
.timeBlock[data-size="compact"][data-priority="0"] .timeBlockContent {
  padding-left: calc(var(--space-2) + var(--priority-border-width) - var(--space-px));
}

.timeBlock[data-size="compact"] .timeBlockTitle {
```

With:

```css
.timeBlock[data-size="compact"] .timeBlockTitle {
```

#### 9j: the tight block keeps no room for a left edge

Replace:

```css
.timeBlock[data-size="tight"]:not([data-priority]) .timeBlockContent,
.timeBlock[data-size="tight"][data-priority="0"] .timeBlockContent {
  padding-left: calc(var(--space-2) + var(--priority-border-width) - var(--space-px));
}

.timeBlock[data-size="tight"] .timeBlockTitle {
```

With:

```css
.timeBlock[data-size="tight"] .timeBlockTitle {
```

#### 9k: the regular block keeps no room for a left edge

Replace:

```css
.timeBlock[data-size="regular"]:not([data-priority]) .timeBlockContent,
.timeBlock[data-size="regular"][data-priority="0"] .timeBlockContent {
  padding-left: calc(var(--space-2) + var(--priority-border-width) - var(--space-px));
}

.timeBlock[data-size="regular"] .timeBlockTitle {
```

With:

```css
.timeBlock[data-size="regular"] .timeBlockTitle {
```

#### 9l: the roomy block keeps no room for a left edge

Replace:

```css
.timeBlock[data-size="roomy"]:not([data-priority]) .timeBlockContent,
.timeBlock[data-size="roomy"][data-priority="0"] .timeBlockContent {
  padding-left: calc(var(--space-2) + var(--priority-border-width) - var(--space-px));
}

.timeBlock[data-size="roomy"] .timeBlockTitle {
```

With:

```css
.timeBlock[data-size="roomy"] .timeBlockTitle {
```

#### 9m: the time in a block

Replace:

```css
.timeBlockRange {
  color: var(--card-time);
```

With:

```css
.timeBlockRange {
  color: var(--text-tertiary);
```

### Step 10: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p10-after my-day
```

Expected: the same lines as step 1, ending `8 pictures in docs\rebuild\shots\screens\p10-after`.

## Common mistakes to avoid

- Drawing the round tick mark or the "To place" bar from the pictures. They are new behaviour.
- Changing `--scheduler-gutter-width` or anything in `useSchedulerLayout.ts`. The dragging code uses the same width.
- Putting the colour on `.detailCol` itself. The task details panel stays grey; only the scheduler and suggestions panels turn white.
- Leaving the old coloured left edge on a block. The priority is now the flag.
- Keeping the dashed half-hour lines. The design has only the hour lines.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly eight lines: seven files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `1  1` App.tsx, `3  0` NowLine.tsx, `2  2` SchedulerHeader.tsx, `71  98` SchedulerPanel.module.css, `7  0` TimeBlock.tsx, `6  0` layout.module.css, `6  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e "priority-border-width" -e "card-time" -e "plannedSummary" -- src/renderer/features/lists/scheduler` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 202 files and 1756 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-scheduler-light.png` in `p10-after` with `p10-before` and with `scheduler-light.png` | A white panel. The header has a bigger bold "Today", a grey second line and a thin line under it. Hours are small and grey, with no dashed lines between them. Each block is flat grey without a coloured edge or border, and a small coloured flag at the right when the task has a priority. The blue line shows its time (10:30) at the left |
| Open `my-day-scheduler-dark.png` in `p10-after` | The same, on dark grey: the blocks are a little lighter than the panel and all text can be read |
| Compare `my-day-light.png`, `empty-my-day-light.png` and `my-day-suggestions-light.png` in `p10-after` with `p10-before` | The list and its header are unchanged. The suggestions panel looks the same as before |

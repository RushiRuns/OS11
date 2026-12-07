# Plan 28: the project timeline

Follow `AGENTS.md` at the project root.

## Goal

Make a project's Timeline view match the design: no box around it; one quiet line with the hint and the zoom; day numbers with the month above; shorter rows; thin bars without words, empty when a task has no due date. What the timeline does stays the same: dragging a bar changes the due date, a name or bar opens the task, a diamond ticks a milestone, and there are four zooms.

## Design

Both in `docs/rebuild/designs/28-timeline/`.

| Picture | What it shows |
|---|---|
| `project-timeline-light.png` and `project-timeline-dark.png` | A project's Timeline view |

Match the **line above the chart**, the **days along the top**, the **names**, the **rows** and the **bars**.

Where the app differs from the pictures, on purpose:

- The pictures write "25 Dec →" at the right edge for a task that is further on. **Do not add it.** It is new behaviour. Our chart scrolls sideways to reach such a task.
- An **overdue** task's bar stays **red**. A finished **milestone** stays **green**.
- Our days are a little wider than in the pictures, so fewer fit across.

Not part of this plan: the other project views, the project header, and the Milestones window.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/projects/ProjectTimelineView.tsx`
3. `src/renderer/features/projects/ProjectTimelineView.module.css`
4. `tests/features/local-date-timeline.test.tsx` (six lines, step 4)
5. `tests/unit/timeline-look.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 6, there are two kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p28-before project-timeline
```

Expected: the line `saved project-timeline`, then `2 pictures in docs\rebuild\shots\screens\p28-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/timeline-look.test.ts` with exactly this content. It describes what the timeline must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const tsx = read('features/projects/ProjectTimelineView.tsx');
const css = read('features/projects/ProjectTimelineView.module.css');
const tokens = read('styles/tokens.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project timeline', () => {
  it('has one quiet line above the chart', () => {
    expect(tsx).toContain('<span>Drag a bar to change its due date</span>');
    expect(tsx).not.toContain('Gantt Timeline');
    expect(tsx).not.toContain('Zoom:');
  });

  it('is not boxed in', () => {
    expect(rule('.timelineContainer')).not.toContain('border');
    expect(rule('.timelineContainer')).not.toContain('box-shadow');
  });

  it('draws bars without words, empty when there is no due date', () => {
    expect(tsx).not.toContain('<span>{capitalizeFirstLetter(task.title)}</span>');
    expect(tsx).toContain('styles.taskBarUndated');
  });

  it('keeps the sizes in the code and in the styles the same', () => {
    const size = (name: string): string | undefined =>
      tsx.match(new RegExp(`const ${name} = ([0-9]+);`))?.[1];
    expect(tokens).toContain(`--timeline-row-height: ${size('ROW_HEIGHT')}px;`);
    expect(tokens).toContain(`--timeline-names-width: ${size('NAMES_WIDTH')}px;`);
  });
});
```

### Step 3: what the timeline shows

All of this step is in `src/renderer/features/projects/ProjectTimelineView.tsx`. Do the parts in order.

#### 3a: the two sizes

Replace:

```tsx
type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';
```

With:

```tsx
type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';

// Keep these equal to --timeline-row-height and --timeline-names-width in tokens.css
const ROW_HEIGHT = 38;
const NAMES_WIDTH = 262;
```

#### 3b: day numbers, with the month above

Replace:

```tsx
    const ticks: { dateStr: string; label: string; isToday: boolean; left: number }[] = [];
```

With:

```tsx
    const ticks: { dateStr: string; month: string; label: string; isToday: boolean; left: number }[] = [];
```

#### 3c: what each day says

Replace:

```tsx
      let label = `${curr.getMonth() + 1}/${curr.getDate()}`;
```

With:

```tsx
      let label = `${curr.getDate()}`;
      let month = '';
      if ((zoom === 'day' || zoom === 'week') && (i === 0 || curr.getDate() === 1)) {
        month = curr.toLocaleDateString('default', { month: 'short' });
      }
```

#### 3d: keep the month with the day

Replace:

```tsx
      ticks.push({
        dateStr,
        label,
```

With:

```tsx
      ticks.push({
        dateStr,
        month,
        label,
```

#### 3e: where the bars sit

Replace:

```tsx
      const width = Math.max(40, spanDays * dayWidth);
      const top = idx * 44;
```

With:

```tsx
      const width = Math.max(12, spanDays * dayWidth);
      const top = idx * ROW_HEIGHT;
```

#### 3f: where the dependency curves start and end

Replace:

```tsx
          y1: source.top + 22,
          x2: target.left,
          y2: target.top + 22,
```

With:

```tsx
          y1: source.top + ROW_HEIGHT / 2,
          x2: target.left,
          y2: target.top + ROW_HEIGHT / 2,
```

#### 3g: the line above the chart

Replace:

```tsx
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'bold', color: 'var(--text-secondary)' }}>
            Gantt Timeline
          </span>
          <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
            (Drag task bars horizontally to reschedule due dates)
          </span>
        </div>

        <div className={styles.zoomButtons}>
          <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginRight: '4px' }}>
            Zoom:
          </span>
          {(['day', 'week', 'month', 'quarter'] as ZoomLevel[]).map((level) => (
```

With:

```tsx
        <span>Drag a bar to change its due date</span>

        <div className={styles.zoomButtons} role="group" aria-label="Zoom">
          {(['day', 'week', 'month', 'quarter'] as ZoomLevel[]).map((level) => (
```

#### 3h: say which zoom is on

Replace:

```tsx
              onClick={() => setZoom(level)}
```

With:

```tsx
              onClick={() => setZoom(level)}
              aria-pressed={zoom === level}
```

#### 3i: the days along the top

Replace:

```tsx
        <div className={styles.headerRow} style={{ width: canvasWidth + 200 }}>
```

With:

```tsx
        <div className={styles.headerRow} style={{ width: canvasWidth + NAMES_WIDTH }}>
```

#### 3j: the month inside a day

Replace:

```tsx
                {tick.label}
```

With:

```tsx
                {tick.month && <span className={styles.tickMonth}>{tick.month}</span>}
                {tick.label}
```

#### 3k: the milestones row

Replace:

```tsx
          <div className={styles.milestoneRow} style={{ width: canvasWidth + 200 }}>
            <div
              className={styles.leftGutterHeader}
              style={{ height: '100%', display: 'flex', alignItems: 'center' }}
            >
              Milestones (◆)
            </div>
```

With:

```tsx
          <div className={styles.milestoneRow} style={{ width: canvasWidth + NAMES_WIDTH }}>
            <div className={styles.milestoneLabel}>Milestones</div>
```

#### 3l: the task names

Replace:

```tsx
        <div className={styles.chartBody} style={{ width: canvasWidth + 200 }}>
```

With:

```tsx
        <div className={styles.chartBody} style={{ width: canvasWidth + NAMES_WIDTH }}>
```

#### 3m: finished and chosen names

Replace:

```tsx
                className={styles.taskLabelCell}
                onClick={() => onSelectTask(task)}
                style={{
                  cursor: 'pointer',
                  backgroundColor:
                    selectedTaskId === task.id ? 'var(--surface-selected)' : undefined,
                }}
```

With:

```tsx
                className={`${styles.taskLabelCell} ${task.is_completed === 1 ? styles.taskLabelDone : ''} ${
                  selectedTaskId === task.id ? styles.taskLabelSelected : ''
                }`}
                onClick={() => onSelectTask(task)}
```

#### 3n: the height behind the curves

Replace:

```tsx
            <svg className={styles.dependencySvgOverlay} style={{ width: canvasWidth, height: tasks.length * 44 }}>
```

With:

```tsx
            <svg className={styles.dependencySvgOverlay} style={{ width: canvasWidth, height: tasks.length * ROW_HEIGHT }}>
```

#### 3o: a bar with no words, outlined when there is no due date

Replace:

```tsx
                      isOverdue ? styles.taskBarOverdue : ''
                    }`}
```

With:

```tsx
                      isOverdue ? styles.taskBarOverdue : ''
                    } ${task.due_date ? '' : styles.taskBarUndated}`}
```

#### 3p: take the words out of the bar

Replace:

```tsx
                    title={`${capitalizeFirstLetter(task.title)} (Due: ${task.due_date || 'None'})`}
                  >
                    <span>{capitalizeFirstLetter(task.title)}</span>
                  </div>
```

With:

```tsx
                    title={`${capitalizeFirstLetter(task.title)} (Due: ${task.due_date || 'None'})`}
                  />
```

### Step 4: the new day labels in an old test

The days along the top now say "25" instead of "11/25", on purpose, so one old test must expect that. This is the only change to an old test.

All of this step is in `tests/features/local-date-timeline.test.tsx`.

Replace:

```tsx
  /** Where the column labelled "month/day" starts. */
```

With:

```tsx
  /** Where the column labelled with this day of the month starts. */
```

Replace:

```tsx
  it('highlights the column for today', () => {
    useIndiaTime(MID_MORNING);

    expect(todayTicks(render([]).tree)).toEqual(['11/25']);
```

With:

```tsx
  it('highlights the column for today', () => {
    useIndiaTime(MID_MORNING);

    expect(todayTicks(render([]).tree)).toEqual(['25']);
```

Replace:

```tsx
    expect(line!.props.style.left).toBe(tickLeft(view.tree, '11/25') + 16);
```

With:

```tsx
    expect(line!.props.style.left).toBe(tickLeft(view.tree, '25') + 16);
```

Replace:

```tsx
    expect(todayTicks(view.tree)).toEqual(['11/25']);

    vi.advanceTimersByTime(2 * 60 * 1000);

    expect(todayTicks(view.tree)).toEqual(['11/26']);
```

With:

```tsx
    expect(todayTicks(view.tree)).toEqual(['25']);

    vi.advanceTimersByTime(2 * 60 * 1000);

    expect(todayTicks(view.tree)).toEqual(['26']);
```

Replace:

```tsx
    expect(barFor(view.tree).props.style.left).toBe(tickLeft(view.tree, '11/28'));
```

With:

```tsx
    expect(barFor(view.tree).props.style.left).toBe(tickLeft(view.tree, '28'));
```

### Step 5: the styles

**Replace the whole file** `src/renderer/features/projects/ProjectTimelineView.module.css` with:

```css
.timelineContainer {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 220px);
  min-height: 500px;
}

/* The line above the chart: a hint, then the zoom */
.toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  height: var(--timeline-row-height);
  margin-top: calc(-1 * var(--space-2));
  font-size: var(--text-sm);
  color: var(--text-tertiary);
}

/* The hint gives way before the zoom buttons do */
.toolbar > span {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.zoomButtons {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-0-5);
}

.zoomBtn {
  height: var(--space-6);
  padding: 0 var(--space-2);
  font-size: var(--text-sm);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-tertiary);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.zoomBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.zoomBtn.zoomBtnActive {
  background-color: var(--surface-hover);
  color: var(--text-primary);
  font-weight: var(--weight-semibold);
}

.scrollCanvas {
  flex: 1;
  overflow: auto;
  position: relative;
  display: flex;
  flex-direction: column;
}

.headerRow {
  flex-shrink: 0;
  display: flex;
  height: var(--space-10);
  border-bottom: 1px solid var(--border-default);
  position: sticky;
  top: 0;
  background-color: var(--surface-base);
  z-index: 10;
  user-select: none;
}

.leftGutterHeader,
.milestoneLabel {
  width: min(var(--timeline-names-width), 24vw);
  min-width: min(var(--timeline-names-width), 24vw);
  box-sizing: border-box;
  border-right: 1px solid var(--border-subtle);
  background-color: var(--surface-base);
  color: var(--text-tertiary);
  position: sticky;
  left: 0;
  z-index: 15;
}

.leftGutterHeader {
  display: flex;
  align-items: flex-end;
  padding-bottom: var(--space-2);
  font-size: var(--text-sm);
}

.dateTicksHeader {
  display: flex;
  position: relative;
}

.dateTick {
  flex-shrink: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: var(--space-2);
  font-size: var(--text-sm);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.dateTickToday {
  color: var(--accent-active);
  font-weight: var(--weight-bold);
}

.tickMonth {
  font-size: var(--text-xs);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
}

.chartBody {
  flex-shrink: 0;
  display: flex;
  position: relative;
}

.leftGutterColumn {
  width: min(var(--timeline-names-width), 24vw);
  min-width: min(var(--timeline-names-width), 24vw);
  box-sizing: border-box;
  border-right: 1px solid var(--border-subtle);
  background-color: var(--surface-base);
  position: sticky;
  left: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
}

.taskLabelCell {
  flex-shrink: 0;
  box-sizing: border-box;
  height: var(--timeline-row-height);
  padding-right: var(--space-2);
  line-height: var(--timeline-row-height);
  font-size: var(--text-base);
  color: var(--text-primary);
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.taskLabelDone {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

.taskLabelSelected {
  color: var(--accent-active);
  font-weight: var(--weight-semibold);
}

.gridArea {
  position: relative;
  flex: 1;
}

.todayLine {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1.5px;
  background-color: var(--accent);
  opacity: 0.55;
  z-index: 4;
  pointer-events: none;
}

.taskRow {
  box-sizing: border-box;
  height: var(--timeline-row-height);
  position: relative;
  border-bottom: 1px solid var(--border-subtle);
}

.taskBar {
  position: absolute;
  top: var(--space-3);
  height: var(--space-3);
  box-sizing: border-box;
  border-radius: var(--radius-sm);
  background-color: var(--accent);
  cursor: grab;
  user-select: none;
  z-index: 3;
  transition: opacity var(--transition-fast);
}

.taskBar:active {
  cursor: grabbing;
}

.taskBarCompleted {
  background-color: var(--text-tertiary);
  opacity: 0.55;
}

.taskBarOverdue {
  background-color: var(--color-danger);
}

/* No due date: an empty bar at today */
.taskBar.taskBarUndated {
  background-color: var(--surface-base);
  border: 1.5px solid var(--checkbox-border);
}

.milestoneRow {
  flex-shrink: 0;
  box-sizing: border-box;
  height: var(--timeline-row-height);
  position: relative;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
}

.milestoneLabel {
  font-size: var(--text-base);
  line-height: var(--timeline-row-height);
}

.milestoneMarker {
  position: absolute;
  top: 50%;
  font-size: var(--text-base);
  line-height: 1;
  color: var(--text-primary);
  cursor: pointer;
  z-index: 6;
  user-select: none;
  transform: translate(-50%, -50%);
  transition: transform var(--transition-fast);
}

.milestoneMarker:hover {
  transform: translate(-50%, -50%) scale(1.3);
}

.milestoneMarkerCompleted {
  color: var(--color-success);
}

/* SVG Dependency Overlay */
.dependencySvgOverlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
}

.dependencyArrow {
  fill: none;
  stroke: var(--accent-border);
  stroke-width: 2;
  stroke-dasharray: 4 2;
}
```

### Step 6: two new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --board-card-radius: 10px;
```

With:

```css
  --board-card-radius: 10px;
  --timeline-row-height: 38px; /* ProjectTimelineView.tsx uses the same two numbers */
  --timeline-names-width: 262px;
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p28-after project-timeline
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p28-after`.

## Common mistakes to avoid

- Adding the "25 Dec →" text from the pictures.
- Changing the day widths (48, 32, 16 and 8) or the dragging code.
- Changing any other line of an old test, or changing the new test to fit the code.
- Putting words back inside the bars.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `115  72` ProjectTimelineView.module.css, `29  38` ProjectTimelineView.tsx, `2  0` tokens.css, `6  6` local-date-timeline.test.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 222 files and 1840 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-timeline-light.png` in `p28-after` with `p28-before` and the design picture | No box around the chart; "Drag a bar to change its due date" and the four zooms on one line, "Week" shaded; day numbers with "Nov" or "Dec" above the first of a month and above the first day; today's number blue; finished names struck through; thin bars with no words, empty ones for tasks without a due date; two diamonds in the "Milestones" row |
| Open `project-timeline-dark.png` in `p28-after` | The same on dark grey; the lines, empty bars, diamonds and today line can be seen |
